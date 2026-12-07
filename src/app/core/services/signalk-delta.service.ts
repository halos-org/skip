import { DestroyRef, inject, Injectable, OnDestroy } from '@angular/core';
import { BehaviorSubject, Observable, Subject, fromEvent } from 'rxjs';
import { distinctUntilChanged } from 'rxjs/operators';
import { webSocket, WebSocketSubject } from 'rxjs/webSocket';

import { ISignalKDataValueUpdate, ISignalKDeltaMessage, ISignalKMeta, ISignalKUpdateMessage } from '../interfaces/signalk-interfaces';
import { IMeta, IPathValueData } from "../interfaces/app-interfaces";
import { SignalKConnectionService, IEndpointStatus, EndpointStatus } from './signalk-connection.service'
import { AuthenticationService } from './authentication.service';
import { ConnectionStateMachine, ConnectionState } from './connection-state-machine.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';


/**
 * WebSocket delta-stream connection status.
 */
export enum StreamStatus {
  Disconnected = 'Disconnected',
  Connecting = 'Connecting',
  Connected = 'Connected',
  Error = 'Error',
  Closing = 'Closing'
}

export interface IStreamStatus {
  state: StreamStatus;
  message: string;
}

/**
 * Narrows a raw WebSocket frame to ISignalKDeltaMessage by checking the
 * discriminator fields of the frame types the stream can carry: data/meta
 * updates, request/response, server hello and stream errors.
 */
function isDeltaFrame(frame: unknown): frame is ISignalKDeltaMessage {
  if (typeof frame !== 'object' || frame === null) {
    return false;
  }
  const msg = frame as Record<string, unknown>;
  return Array.isArray(msg.updates)
    || typeof msg.requestId === 'string'
    || typeof msg.self === 'string'
    || typeof msg.errorMessage === 'string';
}

@Injectable({
    providedIn: 'root'
  })
export class SignalKDeltaService implements OnDestroy {
  private readonly _destroyRef = inject(DestroyRef); // Inject DestroyRef

  // Signal K Requests message stream Observable
  private _skRequests$ = new Subject<ISignalKDeltaMessage>();
  // Signal K Notifications message stream Observable
  private _skNotificationsMsg$ = new Subject<ISignalKDataValueUpdate>();
  // Signal K data path message stream Observable
  private _skValue$ = new Subject<IPathValueData>();
  // Signal K Metadata message stream Observer
  private _skMetadata$ = new Subject<IMeta>();
  // Self URN message stream Observer
  private _vesselSelfUrn$ = new Subject<string>();
  // local self URN to filter data based on root node (self or others)
  private _selfUrn: string | undefined = undefined;

  // Delta Service Endpoint status publishing
  public streamEndpoint: IStreamStatus = {
    state: StreamStatus.Disconnected,
    message: "Not connected",
  }
  public streamEndpoint$: BehaviorSubject<IStreamStatus> = new BehaviorSubject<IStreamStatus>(this.streamEndpoint);

  // Websocket config.
  // The stream opens a single coarse subscription (self or all) and receives the server's
  // full delta firehose; path selection happens in DataService and per-widget rate limiting in
  // WidgetStreamsDirective (sampleTime). We intentionally do not emit per-path SK subscribe/unsubscribe deltas or use
  // SK subscription policies (policy/format/minPeriod), so no such controls exist in widget config.
  private endpointWS: string | null = null;
  private SubscriptionType = "self";
  private readonly WS_CONNECTION_SUBSCRIBE = "?subscribe=";
  private readonly WS_CONNECTION_META = "&sendMeta=all"; // default but we could use none + specific paths in the future
  private socketWS$: WebSocketSubject<object> | null = null;
  private socketScope = this.SubscriptionType;

  private server = inject(SignalKConnectionService);
  private auth = inject(AuthenticationService);
  private connectionStateMachine = inject(ConnectionStateMachine);

  constructor() {
    // Register WebSocket retry callback with ConnectionStateMachine
    this.connectionStateMachine.setWebSocketRetryCallback(() => {
      console.log('[Delta Service] Executing WebSocket retry via callback');
      this.retryWebSocketConnection();
    });

    // Monitor Connection Service Endpoint Status for WebSocket URL
    this.server.serverServiceEndpoint$
      .pipe(takeUntilDestroyed(this._destroyRef))
      .subscribe((endpointStatus: IEndpointStatus) => {
        if (endpointStatus.state === EndpointStatus.Connected) {
          this.endpointWS = endpointStatus.WsServiceUrl;

          // Set subscription type
          if (endpointStatus.subscribeAll) {
            this.SubscriptionType = "all";
          } else {
            this.SubscriptionType = "self";
          }
        }
      });

    // Monitor ConnectionStateMachine state changes
    this.connectionStateMachine.state$
      .pipe(takeUntilDestroyed(this._destroyRef))
      .subscribe((state: ConnectionState) => {
        switch (state) {
          case ConnectionState.WebSocketConnecting:
            this.handleWebSocketConnecting();
            break;
          case ConnectionState.Connected:
            // Connection handled by WebSocket open event
            break;
          case ConnectionState.Disconnected:
          case ConnectionState.WebSocketError:
          case ConnectionState.PermanentFailure:
            this.handleDisconnection();
            break;
        }
      });

    // The same-origin session cookie authenticates the WS upgrade, so drive the (re)connect off the
    // session signal, reusing checkAndReconnect's isFullyConnected guard so we do not double-connect
    // with the bootstrap's startWebSocketConnection().
    this.auth.isLoggedIn$
      .pipe(distinctUntilChanged(), takeUntilDestroyed(this._destroyRef))
      .subscribe((loggedIn: boolean) => {
        if (loggedIn) {
          this.checkAndReconnect('Cookie session established');
        }
      });

    // Listen for visibility (app suspend, background or screenlock) change events
    fromEvent(document, 'visibilitychange')
      .pipe(takeUntilDestroyed(this._destroyRef))
      .subscribe(() => {
        if (document.visibilityState === 'visible') {
          console.log('[Delta Service] App resumed, checking WebSocket connection...');
          this.checkAndReconnect('App resumed');
        } else if (document.visibilityState === 'hidden') {
          console.log('[Delta Service] App suspended');
          // Optional: Handle app suspension logic here if needed
        }
    });
  }

  /**
   * Connect WebSocket to server. Called by ConnectionStateMachine.
   * No retry logic - that's handled by ConnectionStateMachine.
   */
  public connectWS(reason: string): void {
    this.streamEndpoint.message = "Connecting";
    this.streamEndpoint.state = StreamStatus.Connecting;
    console.log(`[Delta Service] ${reason}: WebSocket opening...`);
    this.streamEndpoint$.next(this.streamEndpoint);

    const socket = this.getNewWebSocket();
    this.socketWS$ = socket;
    this.socketScope = this.SubscriptionType;

    socket.pipe(takeUntilDestroyed(this._destroyRef))
      .subscribe({
        next: msgWS => this.handleStreamFrame(msgWS),
        error: err => {
          console.error('[Delta Service] WebSocket error:', err);
          // Note: ConnectionStateMachine error reporting is handled in the close event handler
          // to avoid duplicate error reports for the same connection failure
        }
      });
  }

  /**
   * Widens the stream to every context when it is narrower. The scope is part of the socket URL, so
   * an open or opening socket is reopened through the state machine; otherwise the next connect picks
   * the scope up. Never narrows: a session that learns of a remote-context consumer keeps it until reload.
   */
  public widenToAllContexts(): void {
    if (this.SubscriptionType === 'all') return;
    this.server.setSubscribeAll(true);
    // Not while WebSocketRetrying: startWebSocketConnection() leaves the scheduled retry armed, and it
    // would replace the widened socket. The retry builds its URL from the new scope, and a retry
    // socket already opening with the old one is replaced when it opens (onSocketOpen).
    const state = this.connectionStateMachine.currentState;
    if (state === ConnectionState.Connected || state === ConnectionState.WebSocketConnecting) {
      console.log('[Delta Service] Widening the stream to every context: reconnecting...');
      this.connectionStateMachine.startWebSocketConnection();
    }
  }

  /**
   * Retry WebSocket connection without changing ConnectionStateMachine state
   */
  private retryWebSocketConnection(): void {
    console.log('[Delta Service] Retrying WebSocket connection');
    if (!this.endpointWS) {
      console.warn('[Delta Service] No WebSocket endpoint available for retry');
      this.connectionStateMachine.onWebSocketError('No WebSocket endpoint available');
      return;
    }

    // Close existing connection if any
    if (this.socketWS$) {
      this.closeWS('Retrying connection');
    }

    // Start new WebSocket connection
    this.connectWS('WebSocket retry attempt');
  }

  private handleWebSocketConnecting(): void {
    if (!this.endpointWS) {
      console.warn('[Delta Service] No WebSocket endpoint available');
      this.connectionStateMachine.onWebSocketError('No WebSocket endpoint available');
      return;
    }

    // Close existing connection if any
    if (this.socketWS$) {
      this.closeWS('Starting new connection');
    }

    // Start new WebSocket connection
    this.connectWS('ConnectionStateMachine request');
  }

  /**
   * Handle disconnection states from ConnectionStateMachine
   */
  private handleDisconnection(): void {
    if (this.socketWS$) {
      this.closeWS('ConnectionStateMachine disconnection');
    }

    this.streamEndpoint.message = "Not connected";
    this.streamEndpoint.state = StreamStatus.Disconnected;
    this.streamEndpoint$.next(this.streamEndpoint);
  }

  /**
   * Builds the WebSocket URL from the subscription/meta args. The same-origin session cookie
   * authenticates the WS upgrade, so no auth token is ever appended.
   */
  private buildWebSocketUrl(): string {
    if (!this.endpointWS) {
      throw new Error('[Delta Service] No WebSocket endpoint available to build URL from');
    }
    const args = this.WS_CONNECTION_SUBSCRIBE + this.SubscriptionType + this.WS_CONNECTION_META;
    return this.endpointWS + args;
  }

  /**
   * Handles connection arguments and links the socket's Open/Close Observers. rxjs reports every
   * open and close, including those of a socket Skip has already replaced or closed, so each
   * observer acts only while its own socket is still the current one.
   */
  private getNewWebSocket(): WebSocketSubject<object> {
    const socket: WebSocketSubject<object> = webSocket({
      url: this.buildWebSocketUrl(),
      openObserver: {
        next: () => {
          if (socket === this.socketWS$) {
            this.onSocketOpen();
          }
        }
      },
      closeObserver: {
        next: (event: CloseEvent) => {
          if (socket === this.socketWS$) {
            this.onSocketClose(event);
          }
        }
      }
    });
    return socket;
  }

  private onSocketOpen(): void {
    this.streamEndpoint.message = "Connected";
    this.streamEndpoint.state = StreamStatus.Connected;
    console.log("[Delta Service] WebSocket connected");
    this.streamEndpoint$.next(this.streamEndpoint);

    // Notify ConnectionStateMachine of successful WebSocket connection
    this.connectionStateMachine.onWebSocketConnected();

    // The reconnected upgrade re-authenticated with the same session cookie; re-probe loginStatus
    // so a session left stale by a failed probe during the drop self-heals without a page reload.
    void this.auth.refreshLoginStatus();

    if (this.socketScope !== this.SubscriptionType) {
      console.log('[Delta Service] Socket opened with a stale subscription scope: reconnecting...');
      this.connectionStateMachine.startWebSocketConnection();
    }
  }

  private onSocketClose(event: CloseEvent): void {
    if (event.wasClean) {
      console.log('[Delta Service] WebSocket closed cleanly');
      this.streamEndpoint.message = "WebSocket closed";
      this.streamEndpoint.state = StreamStatus.Disconnected;
    } else {
      console.log('[Delta Service] WebSocket terminated due to socket error');
      this.streamEndpoint.message = "WebSocket error";
      this.streamEndpoint.state = StreamStatus.Error;
    }

    // Skip's own closes never get here, so this one is a connection loss even when clean: Signal K
    // server closes cleanly on a missed heartbeat, e.g. after the device slept.
    this.connectionStateMachine.onWebSocketError('WebSocket connection lost');

    // A drop may mean the session cookie expired; re-check loginStatus so session state (and
    // the UI) reflect a server-side logout. WS reconnect attempts are driven separately by the
    // connection state machine.
    void this.auth.refreshLoginStatus();
    this.streamEndpoint$.next(this.streamEndpoint);
  }

  /**
  * Close Signal K server data stream WebSocket
  */
  public closeWS(reason: string) {
    const socket = this.socketWS$;
    if (socket) {
      this.streamEndpoint.state = StreamStatus.Closing; // internal - no need to push to Observers
      console.log("[Delta Service] " + reason + ": WebSocket closing...");
      // Dropping the reference first marks the close as intentional: the socket stops being
      // current, so its own late open and close events are ignored.
      this.socketWS$ = null;
      socket.complete();
    }
  }

  /**
  * Send message to WebSocket stream recipient (SignalK server).
  * @param msg JSON formatted message to be sent. If the WebSocket is not
  * available, the message will be dropped. The socket parser will automatically
  * stringify the message.
  *
  * `*** Do not pre-stringify the msg param ***`
  */
  public publishDelta(msg: object): void {
    if (this.socketWS$) {
      this.socketWS$.next(msg);
    } else {
      console.log("[Delta Service] No WebSocket present to send message - dropping message");
    }
  }

  private handleStreamFrame(frame: unknown): void {
    if (!isDeltaFrame(frame)) {
      console.warn("[Delta Service] Dropping malformed stream frame:", frame);
      return;
    }
    this.processWebsocketMessage(frame);
  }

  private processWebsocketMessage(message: ISignalKDeltaMessage) {
    if (message.updates) {
      this.parseUpdates(message.updates, message.context);
      return;
    }

    if (message.requestId) {
      this._skRequests$.next(message);
      return;
    }

    if (message.errorMessage) {
      console.warn("[Delta Service] Service received stream error message: " + message.errorMessage);
      return;
    }

    if (message.self) {
      this._selfUrn = message.self;
      this._vesselSelfUrn$.next(message.self);
      this.server.setServerInfo(message.name, message.version, message.roles);
      return;
    }

    console.warn("[Delta Service] Unknown message type. Message content:" + message);
  }

  private parseUpdates(updates: ISignalKUpdateMessage[], context: string | undefined): void {
    updates.forEach(update => {
      if (Array.isArray(update?.meta)) {
        update.meta.forEach(meta => this.parseSkMeta(meta, context));
      }

      if (Array.isArray(update?.values)) {
        const hasValidSource = typeof update.$source === 'string' && typeof update.timestamp === 'string';
        let sourceWarned = false;
        update.values.forEach(item => {
          if (typeof item?.path !== 'string') {
            console.warn("[Delta Service] Dropping value update without a string path:", item);
            return;
          }
          if (item.path.startsWith("notifications.")) {  // It's a notification message, pass to notification service
            this._skNotificationsMsg$.next(item);
          } else {
            // It's a path value source update.
            if (!hasValidSource) {
              if (!sourceWarned) {
                console.warn("[Delta Service] Dropping value update without a valid $source or timestamp:", update);
                sourceWarned = true;
              }
              return;
            }
            // Emit every value whole at its canonical Signal K path. Object and array values are
            // no longer flattened into fabricated dotted child paths (SK-02 / #21) — consumers that
            // need a single sub-field of a compound leaf read it off the whole value. This also
            // stops the array index-explosion and the size/depth-dependent non-determinism, and
            // fixes the empty-object ({}) case that previously emitted nothing.
            const dataPath: IPathValueData = {
              context: context,
              path: item.path,
              source: update.$source,
              timestamp: update.timestamp,
              value: item.value,
            };
            this._skValue$.next(dataPath);
          }
        });
      }
    });
  }

  private parseSkMeta(metadata: ISignalKMeta, context: string | undefined) {
    if (metadata?.value == null) {
      console.warn("[Delta Service] Dropping metadata update without a value:", metadata);
      return;
    }
    if (typeof metadata.path !== 'string') {
      console.warn("[Delta Service] Dropping metadata update without a path:", metadata);
      return;
    }
    // Emit meta whole at its canonical path, mirroring whole-value emission (SK-02 / #21). A
    // compound leaf's per-sub-field meta stays nested in metadata.value.properties rather than
    // being fanned out to fabricated child paths, so value and meta stay coherent.
    this._skMetadata$.next({
      context: context,
      path: metadata.path,
      meta: metadata.value,
    });
  }

  // WebSocket Stream Status observable
  public getDataStreamStatusAsO() {
    return this.streamEndpoint$.asObservable();
  }

  public subscribeRequestUpdates(): Observable<ISignalKDeltaMessage> {
    return this._skRequests$.asObservable();
  }

  public subscribeNotificationsUpdates(): Observable<ISignalKDataValueUpdate> {
    return this._skNotificationsMsg$.asObservable();
  }

  public subscribeDataPathsUpdates() : Observable<IPathValueData> {
    return this._skValue$.asObservable();
  }

  public subscribeMetadataUpdates() : Observable<IMeta> {
    return this._skMetadata$.asObservable();
  }

  public subscribeSelfUpdates(): Observable<string> {
    return this._vesselSelfUrn$.asObservable();
  }

  /**
   * Check the WebSocket connection status and reconnect if necessary.
   * @param reason Reason for triggering the reconnection logic.
   */
  private checkAndReconnect(reason: string): void {
    if (!this.connectionStateMachine.isFullyConnected()) {
      // Do not start a second connect while one is already in flight (WebSocketConnecting) or being
      // retried — that would close and reopen the in-flight socket. This matters for the cookie-mode
      // isLoggedIn$ reconnect, which can race the bootstrap's own startWebSocketConnection().
      if (this.connectionStateMachine.isHTTPConnected()
          && this.connectionStateMachine.currentState !== ConnectionState.WebSocketRetrying
          && this.connectionStateMachine.currentState !== ConnectionState.WebSocketConnecting) {
        console.log(`[Delta Service] ${reason}: WebSocket disconnected, requesting reconnection...`);
        this.connectionStateMachine.startWebSocketConnection();
      } else {
        console.log(`[Delta Service] ${reason}: HTTP not connected, cannot start WebSocket`);
      }
    } else {
      console.log(`[Delta Service] ${reason}: Connection is active.`);
    }
  }

  /**
  * Close the WebSocket on app termination. This send a Close to the server for
  * a clean disconnect. Else the server keeps buffering the messages that creates
  * an overflow.
  *
  * @memberof SignalKDeltaService
  */
  ngOnDestroy(): void {
    this.closeWS("App terminated");

    // Complete all the Observables
    this._skRequests$.complete();
    this._skNotificationsMsg$.complete();
    this._skValue$.complete();
    this._skMetadata$.complete();

    this._vesselSelfUrn$.complete();
    this.streamEndpoint$.complete();
  }
}
