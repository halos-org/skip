import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject } from 'rxjs';
import { SignalKDeltaService } from './signalk-delta.service';
import { AuthenticationService } from './authentication.service';
import { EndpointStatus, SignalKConnectionService } from './signalk-connection.service';
import { ConnectionState, ConnectionStateMachine } from './connection-state-machine.service';
import { ISignalKDeltaMessage, ISignalKUpdateMessage, ISignalKDataValueUpdate, ISignalKMeta, ISkMetadata } from '../interfaces/signalk-interfaces';
import { IPathValueData, IMeta } from '../interfaces/app-interfaces';

class AuthStub {
  isLoggedIn$ = new BehaviorSubject<boolean>(false);
  refreshLoginStatus = vi.fn(async () => null);
}

class ConnStub {
  serverServiceEndpoint$ = new BehaviorSubject<{ state: EndpointStatus; WsServiceUrl?: string; subscribeAll?: boolean }>({ state: EndpointStatus.Disconnected });
  setServerInfo(): void { /* noop */ }
  // Mirrors the real service: the new scope is re-emitted on the endpoint the delta service follows.
  setSubscribeAll = vi.fn((subscribeAll: boolean) => {
    this.serverServiceEndpoint$.next({ ...this.serverServiceEndpoint$.getValue(), subscribeAll });
  });
}

class CsmStub {
  state$ = new BehaviorSubject<string>('Disconnected');
  setWebSocketRetryCallback = vi.fn();
  isFullyConnected = vi.fn(() => false);
  isHTTPConnected = vi.fn(() => true);
  startWebSocketConnection = vi.fn();
  onWebSocketConnected = vi.fn();
  onWebSocketError = vi.fn();
  currentState = 'HTTPConnected';
}

/**
 * Stands in for the browser WebSocket, which rxjs reads from the global scope when a
 * WebSocketSubject is constructed. Tests deliver the server side of the handshake by hand.
 */
class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  readyState = 0;
  closeRequested = false;
  onopen: ((event: Event) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;

  constructor(public url: string) {
    FakeWebSocket.instances.push(this);
  }

  send(): void { /* noop */ }

  close(): void {
    this.closeRequested = true;
    this.readyState = 2;
  }

  serverOpen(): void {
    this.readyState = 1;
    this.onopen?.(new Event('open'));
  }

  serverClose(wasClean: boolean, code = wasClean ? 1000 : 1006): void {
    this.readyState = 3;
    this.onclose?.(new CloseEvent('close', { wasClean, code }));
  }
}

interface DeltaInternals {
  buildWebSocketUrl(): string;
  processWebsocketMessage(message: ISignalKDeltaMessage): void;
  handleStreamFrame(frame: unknown): void;
}

const WS_URL = 'ws://host/signalk/v1/stream';

function setup() {
  const auth = new AuthStub();
  const conn = new ConnStub();
  const csm = new CsmStub();
  TestBed.configureTestingModule({
    providers: [
      SignalKDeltaService,
      { provide: AuthenticationService, useValue: auth },
      { provide: SignalKConnectionService, useValue: conn },
      { provide: ConnectionStateMachine, useValue: csm },
    ]
  });
  const service = TestBed.inject(SignalKDeltaService);
  return { service, auth, conn, csm };
}

/** Service with a known WebSocket endpoint and the call history of construction cleared. */
function setupWithEndpoint() {
  const ctx = setup();
  ctx.conn.serverServiceEndpoint$.next({ state: EndpointStatus.Connected, WsServiceUrl: WS_URL });
  ctx.auth.refreshLoginStatus.mockClear();
  ctx.csm.onWebSocketConnected.mockClear();
  ctx.csm.onWebSocketError.mockClear();
  return ctx;
}

describe('SignalKDeltaService', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    FakeWebSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeWebSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('should be created', () => {
    expect(setup().service).toBeTruthy();
  });

  describe('WebSocket URL', () => {
    it('never appends an auth token (the same-origin session cookie authenticates the upgrade)', () => {
      const { service, conn } = setup();
      conn.serverServiceEndpoint$.next({ state: EndpointStatus.Connected, WsServiceUrl: 'wss://host/signalk/v1/stream', subscribeAll: false });

      const url = (service as unknown as DeltaInternals).buildWebSocketUrl();
      expect(url).not.toContain('token=');
      expect(url.startsWith('wss://host/signalk/v1/stream')).toBe(true);
    });
  });

  describe('session-driven (re)connect', () => {
    it('a login transition triggers a WS (re)connect via the isFullyConnected guard', () => {
      const { auth, csm } = setup();
      csm.startWebSocketConnection.mockClear();

      auth.isLoggedIn$.next(true);

      expect(csm.startWebSocketConnection).toHaveBeenCalled();
    });

    it('does not start a WS connect when already fully connected (no double-connect)', () => {
      const { auth, csm } = setup();
      csm.isFullyConnected.mockReturnValue(true);
      csm.startWebSocketConnection.mockClear();

      auth.isLoggedIn$.next(true);

      expect(csm.startWebSocketConnection).not.toHaveBeenCalled();
    });

    it('does not start a second WS connect while one is already in flight (WebSocketConnecting)', () => {
      const { auth, csm } = setup();
      // Bootstrap already opened the socket: not yet Connected, but a connect is in flight.
      csm.isFullyConnected.mockReturnValue(false);
      csm.currentState = 'WebSocketConnecting';
      csm.startWebSocketConnection.mockClear();

      auth.isLoggedIn$.next(true);

      expect(csm.startWebSocketConnection).not.toHaveBeenCalled();
    });
  });

  describe('widening the subscription to every context', () => {
    it('re-scopes and reconnects an open self-scoped socket once', () => {
      const { service, conn, csm } = setupWithEndpoint();
      service.connectWS('test');
      csm.currentState = ConnectionState.Connected;
      csm.startWebSocketConnection.mockClear();

      service.widenToAllContexts();
      service.widenToAllContexts();

      expect(conn.setSubscribeAll).toHaveBeenCalledExactlyOnceWith(true);
      expect(csm.startWebSocketConnection).toHaveBeenCalledTimes(1);
      expect((service as unknown as DeltaInternals).buildWebSocketUrl()).toContain('subscribe=all');
    });

    it('does nothing when the stream already covers every context', () => {
      const { service, conn, csm } = setup();
      conn.serverServiceEndpoint$.next({ state: EndpointStatus.Connected, WsServiceUrl: WS_URL, subscribeAll: true });
      service.connectWS('test');
      csm.startWebSocketConnection.mockClear();

      service.widenToAllContexts();

      expect(conn.setSubscribeAll).not.toHaveBeenCalled();
      expect(csm.startWebSocketConnection).not.toHaveBeenCalled();
    });

    it('only re-scopes when no socket is open, leaving the next connect to pick it up', () => {
      const { service, conn, csm } = setupWithEndpoint();
      csm.startWebSocketConnection.mockClear();

      service.widenToAllContexts();

      expect(conn.setSubscribeAll).toHaveBeenCalledExactlyOnceWith(true);
      expect(csm.startWebSocketConnection).not.toHaveBeenCalled();

      service.connectWS('test');
      expect(FakeWebSocket.instances).toHaveLength(1);
      expect(FakeWebSocket.instances[0].url).toContain('subscribe=all');
    });
  });

  describe('current socket events', () => {
    it('reports an open of the current socket and re-probes loginStatus so a reconnected session self-heals', () => {
      const { service, auth, csm } = setupWithEndpoint();
      service.connectWS('test');

      FakeWebSocket.instances[0].serverOpen();

      expect(csm.onWebSocketConnected).toHaveBeenCalledTimes(1);
      expect(auth.refreshLoginStatus).toHaveBeenCalled();
      expect(service.streamEndpoint$.getValue().state).toBe('Connected');
    });

    it('reports an unclean close of the current socket and re-checks loginStatus', () => {
      const { service, auth, csm } = setupWithEndpoint();
      service.connectWS('test');
      FakeWebSocket.instances[0].serverOpen();
      auth.refreshLoginStatus.mockClear();

      FakeWebSocket.instances[0].serverClose(false);

      expect(csm.onWebSocketError).toHaveBeenCalledTimes(1);
      expect(auth.refreshLoginStatus).toHaveBeenCalled();
      expect(service.streamEndpoint$.getValue()).toEqual({ state: 'Error', message: 'WebSocket error' });
    });

    // Signal K server closes cleanly on a missed heartbeat; socket.close() without a code arrives
    // as 1005, an explicit normal close as 1000.
    it.each([1000, 1005])('treats a clean close (code %i) of the current socket as a connection loss', code => {
      const { service, auth, csm } = setupWithEndpoint();
      service.connectWS('test');
      FakeWebSocket.instances[0].serverOpen();
      auth.refreshLoginStatus.mockClear();

      FakeWebSocket.instances[0].serverClose(true, code);

      expect(csm.onWebSocketError).toHaveBeenCalledTimes(1);
      expect(auth.refreshLoginStatus).toHaveBeenCalled();
      expect(service.streamEndpoint$.getValue()).toEqual({ state: 'Disconnected', message: 'WebSocket closed' });
    });
  });

  describe('events from replaced or intentionally closed sockets', () => {
    it('ignores a clean close of a replaced socket that arrives after the new socket opened', () => {
      const { service, csm } = setupWithEndpoint();
      service.connectWS('test');
      const [a] = FakeWebSocket.instances;
      a.serverOpen();

      csm.state$.next(ConnectionState.WebSocketConnecting);
      const b = FakeWebSocket.instances[1];
      b.serverOpen();
      csm.onWebSocketConnected.mockClear();
      a.serverClose(true);

      expect(a.closeRequested).toBe(true);
      expect(service.streamEndpoint$.getValue().state).toBe('Connected');
      expect(csm.onWebSocketError).not.toHaveBeenCalled();
    });

    it('ignores the late open of a socket replaced while still connecting', () => {
      const { service, csm } = setupWithEndpoint();
      service.connectWS('test');
      const [a] = FakeWebSocket.instances;

      csm.state$.next(ConnectionState.WebSocketConnecting);
      a.serverOpen();

      expect(a.closeRequested).toBe(true);
      expect(csm.onWebSocketConnected).not.toHaveBeenCalled();
      expect(service.streamEndpoint$.getValue().state).toBe('Connecting');

      FakeWebSocket.instances[1].serverOpen();

      expect(csm.onWebSocketConnected).toHaveBeenCalledTimes(1);
      expect(service.streamEndpoint$.getValue().state).toBe('Connected');
    });

    it('ignores an unclean close of a replaced socket', () => {
      const { service, auth, csm } = setupWithEndpoint();
      service.connectWS('test');
      const [a] = FakeWebSocket.instances;
      a.serverOpen();

      csm.state$.next(ConnectionState.WebSocketConnecting);
      auth.refreshLoginStatus.mockClear();
      a.serverClose(false);

      expect(csm.onWebSocketError).not.toHaveBeenCalled();
      expect(auth.refreshLoginStatus).not.toHaveBeenCalled();
      expect(service.streamEndpoint$.getValue().state).toBe('Connecting');
    });

    it('ignores an unclean close of a socket closed by a disconnection', () => {
      const { service, csm } = setupWithEndpoint();
      service.connectWS('test');
      const [a] = FakeWebSocket.instances;
      a.serverOpen();

      csm.state$.next(ConnectionState.Disconnected);
      a.serverClose(false);

      expect(csm.onWebSocketError).not.toHaveBeenCalled();
      expect(service.streamEndpoint$.getValue()).toEqual({ state: 'Disconnected', message: 'Not connected' });
    });

    it('ignores a clean close of a socket closed by a disconnection', () => {
      const { service, auth, csm } = setupWithEndpoint();
      service.connectWS('test');
      const [a] = FakeWebSocket.instances;
      a.serverOpen();

      csm.state$.next(ConnectionState.Disconnected);
      auth.refreshLoginStatus.mockClear();
      a.serverClose(true);

      expect(csm.onWebSocketError).not.toHaveBeenCalled();
      expect(auth.refreshLoginStatus).not.toHaveBeenCalled();
      expect(FakeWebSocket.instances).toHaveLength(1);
    });

    it('ignores a clean close of a socket closed on destroy', () => {
      const { service, csm } = setupWithEndpoint();
      service.connectWS('test');
      const [a] = FakeWebSocket.instances;
      a.serverOpen();

      service.ngOnDestroy();
      a.serverClose(true);

      expect(a.closeRequested).toBe(true);
      expect(csm.onWebSocketError).not.toHaveBeenCalled();
    });
  });

  describe('reconnect after a clean close (real ConnectionStateMachine)', () => {
    const RETRY_DELAY_MS = 2000;

    function setupConnected() {
      const auth = new AuthStub();
      const conn = new ConnStub();
      conn.serverServiceEndpoint$.next({ state: EndpointStatus.Connected, WsServiceUrl: WS_URL });
      TestBed.configureTestingModule({
        providers: [
          SignalKDeltaService,
          { provide: AuthenticationService, useValue: auth },
          { provide: SignalKConnectionService, useValue: conn },
        ]
      });
      const service = TestBed.inject(SignalKDeltaService);
      const csm = TestBed.inject(ConnectionStateMachine);
      csm.enableWebSocketMode();
      csm.startHTTPDiscovery();
      csm.onHTTPDiscoverySuccess();
      FakeWebSocket.instances[0].serverOpen();
      return { service, csm };
    }

    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('moves to WebSocketRetrying and the scheduled retry opens exactly one new socket', () => {
      const { csm } = setupConnected();
      expect(csm.currentState).toBe(ConnectionState.Connected);

      FakeWebSocket.instances[0].serverClose(true, 1005);

      expect(csm.currentState).toBe(ConnectionState.WebSocketRetrying);
      expect(FakeWebSocket.instances).toHaveLength(1);

      vi.advanceTimersByTime(RETRY_DELAY_MS);
      expect(FakeWebSocket.instances).toHaveLength(2);

      FakeWebSocket.instances[1].serverOpen();
      expect(csm.currentState).toBe(ConnectionState.Connected);
      vi.advanceTimersByTime(RETRY_DELAY_MS * 10);
      expect(FakeWebSocket.instances).toHaveLength(2);
    });

    it('widening replaces the open self socket with one subscribed to every context', () => {
      const { service, csm } = setupConnected();
      expect(FakeWebSocket.instances[0].url).toContain('subscribe=self');

      service.widenToAllContexts();

      expect(FakeWebSocket.instances).toHaveLength(2);
      expect(FakeWebSocket.instances[0].closeRequested).toBe(true);
      expect(FakeWebSocket.instances[1].url).toContain('subscribe=all');
      FakeWebSocket.instances[1].serverOpen();
      expect(csm.currentState).toBe(ConnectionState.Connected);
    });

    it('does not open a second socket when the app resumes while the retry is pending', () => {
      const { csm } = setupConnected();
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');

      FakeWebSocket.instances[0].serverClose(true, 1005);
      document.dispatchEvent(new Event('visibilitychange'));

      expect(csm.currentState).toBe(ConnectionState.WebSocketRetrying);
      expect(FakeWebSocket.instances).toHaveLength(1);

      vi.advanceTimersByTime(RETRY_DELAY_MS);
      expect(FakeWebSocket.instances).toHaveLength(2);
    });

    it('widening while a retry is pending leaves the retry to open one socket subscribed to every context', () => {
      const { service, csm } = setupConnected();
      FakeWebSocket.instances[0].serverClose(true, 1005);
      expect(csm.currentState).toBe(ConnectionState.WebSocketRetrying);

      service.widenToAllContexts();
      expect(FakeWebSocket.instances).toHaveLength(1);

      vi.advanceTimersByTime(RETRY_DELAY_MS);
      expect(FakeWebSocket.instances).toHaveLength(2);
      expect(FakeWebSocket.instances[1].url).toContain('subscribe=all');

      FakeWebSocket.instances[1].serverOpen();
      vi.advanceTimersByTime(RETRY_DELAY_MS * 10);
      expect(FakeWebSocket.instances).toHaveLength(2);
      expect(csm.currentState).toBe(ConnectionState.Connected);
    });

    it('widening while a self-scoped retry socket is connecting replaces it once it opens', () => {
      const { service, csm } = setupConnected();
      FakeWebSocket.instances[0].serverClose(true, 1005);
      vi.advanceTimersByTime(RETRY_DELAY_MS);
      expect(FakeWebSocket.instances[1].url).toContain('subscribe=self');

      service.widenToAllContexts();
      FakeWebSocket.instances[1].serverOpen();

      expect(FakeWebSocket.instances).toHaveLength(3);
      expect(FakeWebSocket.instances[1].closeRequested).toBe(true);
      expect(FakeWebSocket.instances[2].url).toContain('subscribe=all');
      FakeWebSocket.instances[2].serverOpen();
      vi.advanceTimersByTime(RETRY_DELAY_MS * 10);
      expect(FakeWebSocket.instances).toHaveLength(3);
      expect(csm.currentState).toBe(ConnectionState.Connected);
    });
  });

  describe('delta parsing & flattening (characterization)', () => {
    const TS = '2024-01-01T00:00:00Z';
    const CTX = 'vessels.self';

    function parse(service: SignalKDeltaService, message: ISignalKDeltaMessage): void {
      (service as unknown as DeltaInternals).processWebsocketMessage(message);
    }

    function collectData(service: SignalKDeltaService): IPathValueData[] {
      const out: IPathValueData[] = [];
      service.subscribeDataPathsUpdates().subscribe(v => out.push(v));
      return out;
    }

    function update(values: ISignalKDataValueUpdate[], extra: Partial<ISignalKUpdateMessage> = {}): ISignalKUpdateMessage {
      return { $source: 'src.1', timestamp: TS, values, ...extra };
    }

    function skMeta(path: string, value: object): ISignalKMeta {
      return { path, value: value as ISkMetadata };
    }

    it('emits a scalar value once, propagating context, source and timestamp', () => {
      const { service } = setup();
      const out = collectData(service);
      parse(service, { context: CTX, updates: [update([{ path: 'navigation.speedOverGround', value: 3.2 }])] });
      expect(out).toEqual([
        { context: CTX, path: 'navigation.speedOverGround', source: 'src.1', timestamp: TS, value: 3.2 },
      ]);
    });

    it('passes a null value through untouched (typeof null === object is guarded)', () => {
      const { service } = setup();
      const out = collectData(service);
      parse(service, { context: CTX, updates: [update([{ path: 'navigation.speedOverGround', value: null }])] });
      expect(out).toEqual([
        { context: CTX, path: 'navigation.speedOverGround', source: 'src.1', timestamp: TS, value: null },
      ]);
    });

    it('emits an object value whole at its canonical path (no child-path fabrication)', () => {
      // SK-02 / #21: compound leaves emit whole; the delta service no longer fabricates dotted child paths.
      const { service } = setup();
      const out = collectData(service);
      const value = { latitude: 48.1, longitude: -4.5 };
      parse(service, { context: CTX, updates: [update([{ path: 'navigation.position', value }], { $source: 'gps.1' })] });
      expect(out).toEqual([
        { context: CTX, path: 'navigation.position', source: 'gps.1', timestamp: TS, value },
      ]);
    });

    it('emits a nested-object value whole (no recursive flattening)', () => {
      const { service } = setup();
      const out = collectData(service);
      const value = { layout: { rows: 2 }, name: 'main' };
      parse(service, { context: CTX, updates: [update([{ path: 'displays.chart.config', value }])] });
      expect(out).toEqual([
        { context: CTX, path: 'displays.chart.config', source: 'src.1', timestamp: TS, value },
      ]);
    });

    it('emits a deeply nested object whole (no depth-based splitting)', () => {
      const { service } = setup();
      const out = collectData(service);
      const value = { a: { b: { c: { d: 1 } } } };
      parse(service, { context: CTX, updates: [update([{ path: 'foo.bar', value }])] });
      expect(out).toEqual([
        { context: CTX, path: 'foo.bar', source: 'src.1', timestamp: TS, value },
      ]);
    });

    it('emits a large object whole (no size-based splitting)', () => {
      const { service } = setup();
      const out = collectData(service);
      const wide: Record<string, number> = {};
      for (let i = 0; i < 21; i++) { wide[`k${i}`] = i; }
      parse(service, { context: CTX, updates: [update([{ path: 'wide.obj', value: wide }])] });
      expect(out).toEqual([
        { context: CTX, path: 'wide.obj', source: 'src.1', timestamp: TS, value: wide },
      ]);
    });

    it('routes notifications.* items to the notifications stream, not the data stream', () => {
      const { service } = setup();
      const data = collectData(service);
      const notes: ISignalKDataValueUpdate[] = [];
      service.subscribeNotificationsUpdates().subscribe(v => notes.push(v));
      const item = { path: 'notifications.mob', value: { state: 'alarm', message: 'MOB' } };
      parse(service, { context: CTX, updates: [update([item])] });
      expect(notes).toEqual([item]);
      expect(data).toEqual([]);
    });

    it('propagates a foreign (non-self) context unchanged (the self-filter is disabled)', () => {
      // Pins finding SK-06: foreign-vessel data is not filtered out of the self stream.
      const { service } = setup();
      const out = collectData(service);
      const foreign = 'vessels.urn:mrn:imo:mmsi:123456789';
      parse(service, { context: foreign, updates: [update([{ path: 'navigation.speedOverGround', value: 5 }])] });
      expect(out[0].context).toBe(foreign);
    });

    it('emits metadata carrying a properties map whole at the canonical path', () => {
      // SK-02 / #21: meta mirrors whole-value emission — the per-sub-field properties map stays nested
      // rather than being fanned out to fabricated child paths.
      const { service } = setup();
      const out: IMeta[] = [];
      service.subscribeMetadataUpdates().subscribe(v => out.push(v));
      const latMeta = { units: 'rad', description: 'Latitude' };
      const lonMeta = { units: 'rad', description: 'Longitude' };
      const value = { description: 'Position', properties: { latitude: latMeta, longitude: lonMeta } };
      const meta = [skMeta('navigation.position', value)];
      parse(service, { context: CTX, updates: [update([], { meta })] });
      expect(out).toEqual([
        { context: CTX, path: 'navigation.position', meta: value },
      ]);
    });

    it('emits metadata without a properties map as a single path meta', () => {
      const { service } = setup();
      const out: IMeta[] = [];
      service.subscribeMetadataUpdates().subscribe(v => out.push(v));
      const sogMeta = { units: 'm/s', description: 'Speed over ground' };
      const meta = [skMeta('navigation.speedOverGround', sogMeta)];
      parse(service, { context: CTX, updates: [update([], { meta })] });
      expect(out).toEqual([
        { context: CTX, path: 'navigation.speedOverGround', meta: sogMeta },
      ]);
    });

    it('routes a requestId message to the requests stream', () => {
      const { service } = setup();
      const data = collectData(service);
      const reqs: ISignalKDeltaMessage[] = [];
      service.subscribeRequestUpdates().subscribe(v => reqs.push(v));
      const msg: ISignalKDeltaMessage = { requestId: 'req-1', state: 'COMPLETED', statusCode: 200 };
      parse(service, msg);
      expect(reqs).toEqual([msg]);
      expect(data).toEqual([]);
    });

    it('routes a hello/self message to the self stream and forwards server info', () => {
      const { service, conn } = setup();
      const setServerInfo = vi.spyOn(conn, 'setServerInfo');
      const selves: string[] = [];
      service.subscribeSelfUpdates().subscribe(v => selves.push(v));
      parse(service, { self: 'vessels.urn:mrn:signalk:uuid:self', name: 'sk', version: '2.0.0', roles: ['main', 'master'] });
      expect(selves).toEqual(['vessels.urn:mrn:signalk:uuid:self']);
      expect(setServerInfo).toHaveBeenCalledWith('sk', '2.0.0', ['main', 'master']);
    });

    it('emits an empty object value whole (fixes the former silent-drop data loss)', () => {
      // Previously canFlattenCompletely({}) was true and flattenObjectValue({}) returned [], dropping data.
      const { service } = setup();
      const out = collectData(service);
      parse(service, { context: CTX, updates: [update([{ path: 'some.path', value: {} }])] });
      expect(out).toEqual([
        { context: CTX, path: 'some.path', source: 'src.1', timestamp: TS, value: {} },
      ]);
    });

    it('emits an array value whole (no index-explosion into numeric child paths)', () => {
      const { service } = setup();
      const out = collectData(service);
      const value = [10, 20];
      parse(service, { context: CTX, updates: [update([{ path: 'foo.list', value }])] });
      expect(out).toEqual([
        { context: CTX, path: 'foo.list', source: 'src.1', timestamp: TS, value },
      ]);
    });

    it('processes updates and ignores requestId when a message carries both (updates win)', () => {
      const { service } = setup();
      const out = collectData(service);
      const reqs: ISignalKDeltaMessage[] = [];
      service.subscribeRequestUpdates().subscribe(v => reqs.push(v));
      parse(service, { requestId: 'req-1', updates: [update([{ path: 'navigation.speedOverGround', value: 1 }])] });
      expect(out).toHaveLength(1);
      // A message with no context field emits context: undefined (DataService folds it to self).
      // Pin it so a refactor coercing undefined -> '' or a literal URN is caught.
      expect(out[0].context).toBeUndefined();
      expect(reqs).toEqual([]);
    });

    it('treats an errorMessage as a no-op (no emissions on any stream)', () => {
      const { service } = setup();
      const out = collectData(service);
      const reqs: ISignalKDeltaMessage[] = [];
      service.subscribeRequestUpdates().subscribe(v => reqs.push(v));
      parse(service, { errorMessage: 'stream error' });
      expect(out).toEqual([]);
      expect(reqs).toEqual([]);
    });

    it('associates each update\'s own $source and timestamp with its values', () => {
      const { service } = setup();
      const out = collectData(service);
      parse(service, { context: CTX, updates: [
        { $source: 'gps.1', timestamp: '2024-01-01T00:00:00Z', values: [{ path: 'navigation.speedOverGround', value: 1 }] },
        { $source: 'wind.2', timestamp: '2024-01-02T00:00:00Z', values: [{ path: 'environment.wind.speedApparent', value: 2 }] },
      ] });
      expect(out).toEqual([
        { context: CTX, path: 'navigation.speedOverGround', source: 'gps.1', timestamp: '2024-01-01T00:00:00Z', value: 1 },
        { context: CTX, path: 'environment.wind.speedApparent', source: 'wind.2', timestamp: '2024-01-02T00:00:00Z', value: 2 },
      ]);
    });

    describe('malformed frames', () => {
      function handleFrame(service: SignalKDeltaService, frame: unknown): void {
        (service as unknown as DeltaInternals).handleStreamFrame(frame);
      }

      function collectAll(service: SignalKDeltaService) {
        const data = collectData(service);
        const metas: IMeta[] = [];
        const reqs: ISignalKDeltaMessage[] = [];
        const notes: ISignalKDataValueUpdate[] = [];
        const selves: string[] = [];
        service.subscribeMetadataUpdates().subscribe(v => metas.push(v));
        service.subscribeRequestUpdates().subscribe(v => reqs.push(v));
        service.subscribeNotificationsUpdates().subscribe(v => notes.push(v));
        service.subscribeSelfUpdates().subscribe(v => selves.push(v));
        return { data, metas, reqs, notes, selves };
      }

      it('drops and logs a junk frame without discriminator fields at the boundary', () => {
        const { service } = setup();
        const streams = collectAll(service);
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        expect(() => handleFrame(service, { foo: 'bar', baz: 42 })).not.toThrow();
        expect(warn).toHaveBeenCalled();
        expect(streams).toEqual({ data: [], metas: [], reqs: [], notes: [], selves: [] });
        warn.mockRestore();
      });

      it('drops non-object frames (string, number, null, array) without throwing', () => {
        const { service } = setup();
        const streams = collectAll(service);
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        for (const frame of ['junk', 42, null, undefined, [1, 2]]) {
          expect(() => handleFrame(service, frame)).not.toThrow();
        }
        expect(streams).toEqual({ data: [], metas: [], reqs: [], notes: [], selves: [] });
        warn.mockRestore();
      });

      it('passes a valid update frame through the boundary guard unchanged', () => {
        const { service } = setup();
        const out = collectData(service);
        handleFrame(service, { context: CTX, updates: [update([{ path: 'navigation.speedOverGround', value: 3.2 }])] });
        expect(out).toEqual([
          { context: CTX, path: 'navigation.speedOverGround', source: 'src.1', timestamp: TS, value: 3.2 },
        ]);
      });

      it('passes a valid hello/self frame through the boundary guard unchanged', () => {
        const { service } = setup();
        const selves: string[] = [];
        service.subscribeSelfUpdates().subscribe(v => selves.push(v));
        handleFrame(service, { self: 'vessels.urn:mrn:signalk:uuid:self', name: 'sk', version: '2.0.0' });
        expect(selves).toEqual(['vessels.urn:mrn:signalk:uuid:self']);
      });

      it('passes a valid request-response frame through the boundary guard unchanged', () => {
        const { service } = setup();
        const reqs: ISignalKDeltaMessage[] = [];
        service.subscribeRequestUpdates().subscribe(v => reqs.push(v));
        const msg: ISignalKDeltaMessage = { requestId: 'req-1', state: 'COMPLETED', statusCode: 200 };
        handleFrame(service, msg);
        expect(reqs).toEqual([msg]);
      });

      it('accepts an errorMessage frame at the boundary instead of dropping it', () => {
        const { service } = setup();
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        handleFrame(service, { errorMessage: 'stream error' });
        expect(warn).toHaveBeenCalledWith('[Delta Service] Service received stream error message: stream error');
        expect(warn).not.toHaveBeenCalledWith('[Delta Service] Dropping malformed stream frame:', expect.anything());
        warn.mockRestore();
      });

      it('drops a value item with a null path and keeps processing the rest of the update', () => {
        const { service } = setup();
        const out = collectData(service);
        const badItem = { path: null, value: 1 } as unknown as ISignalKDataValueUpdate;
        expect(() => parse(service, { context: CTX, updates: [update([badItem, { path: 'navigation.speedOverGround', value: 2 }])] })).not.toThrow();
        expect(out).toEqual([
          { context: CTX, path: 'navigation.speedOverGround', source: 'src.1', timestamp: TS, value: 2 },
        ]);
      });

      it('drops a value item with a missing path without throwing', () => {
        const { service } = setup();
        const out = collectData(service);
        const badItem = { value: 1 } as unknown as ISignalKDataValueUpdate;
        expect(() => parse(service, { context: CTX, updates: [update([badItem])] })).not.toThrow();
        expect(out).toEqual([]);
      });

      it('ignores a null update entry and non-array values without throwing', () => {
        const { service } = setup();
        const out = collectData(service);
        const badUpdates = [
          null as unknown as ISignalKUpdateMessage,
          { $source: 'src.1', timestamp: TS, values: 'junk' as unknown as ISignalKDataValueUpdate[] },
        ];
        expect(() => parse(service, { context: CTX, updates: badUpdates })).not.toThrow();
        expect(out).toEqual([]);
      });

      it('drops a meta item whose value is missing without throwing', () => {
        const { service } = setup();
        const metas: IMeta[] = [];
        service.subscribeMetadataUpdates().subscribe(v => metas.push(v));
        const meta = [{ path: 'navigation.position' } as unknown as ISignalKMeta];
        expect(() => parse(service, { context: CTX, updates: [update([], { meta })] })).not.toThrow();
        expect(metas).toEqual([]);
      });

      it('falls back to a single meta emission when properties is null', () => {
        const { service } = setup();
        const metas: IMeta[] = [];
        service.subscribeMetadataUpdates().subscribe(v => metas.push(v));
        const value = { units: 'm/s', description: 'Speed over ground', properties: null };
        parse(service, { context: CTX, updates: [update([], { meta: [skMeta('navigation.speedOverGround', value)] })] });
        expect(metas).toEqual([
          { context: CTX, path: 'navigation.speedOverGround', meta: value },
        ]);
      });

      it('drops a value whose update is missing $source without throwing', () => {
        const { service } = setup();
        const out = collectData(service);
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const noSource = { timestamp: TS, values: [{ path: 'navigation.speedOverGround', value: 1 }] } as unknown as ISignalKUpdateMessage;
        expect(() => parse(service, { context: CTX, updates: [noSource] })).not.toThrow();
        expect(out).toEqual([]);
        expect(warn).toHaveBeenCalled();
        warn.mockRestore();
      });

      it('drops a value whose update is missing timestamp without throwing', () => {
        const { service } = setup();
        const out = collectData(service);
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const noTs = { $source: 'src.1', values: [{ path: 'navigation.speedOverGround', value: 1 }] } as unknown as ISignalKUpdateMessage;
        expect(() => parse(service, { context: CTX, updates: [noTs] })).not.toThrow();
        expect(out).toEqual([]);
        expect(warn).toHaveBeenCalled();
        warn.mockRestore();
      });

      it('still emits a sibling update with a valid $source and timestamp when another update is invalid', () => {
        const { service } = setup();
        const out = collectData(service);
        const noSource = { timestamp: TS, values: [{ path: 'navigation.courseOverGround', value: 1 }] } as unknown as ISignalKUpdateMessage;
        parse(service, { context: CTX, updates: [noSource, update([{ path: 'navigation.speedOverGround', value: 2 }])] });
        expect(out).toEqual([
          { context: CTX, path: 'navigation.speedOverGround', source: 'src.1', timestamp: TS, value: 2 },
        ]);
      });

      it('warns once per update, not once per value, when a multi-value update lacks $source', () => {
        const { service } = setup();
        const out = collectData(service);
        const notes: ISignalKDataValueUpdate[] = [];
        service.subscribeNotificationsUpdates().subscribe(v => notes.push(v));
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const note = { path: 'notifications.mob', value: { state: 'alarm', message: 'MOB' } };
        const noSource = { timestamp: TS, values: [
          { path: 'navigation.speedOverGround', value: 1 },
          { path: 'navigation.courseOverGround', value: 2 },
          note,
        ] } as unknown as ISignalKUpdateMessage;
        parse(service, { context: CTX, updates: [noSource] });
        expect(out).toEqual([]);
        expect(warn).toHaveBeenCalledTimes(1);
        expect(notes).toEqual([note]);
        warn.mockRestore();
      });

      it('drops a meta item whose path is missing without throwing', () => {
        const { service } = setup();
        const metas: IMeta[] = [];
        service.subscribeMetadataUpdates().subscribe(v => metas.push(v));
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const meta = [{ value: { units: 'm/s', description: 'Speed over ground' } } as unknown as ISignalKMeta];
        expect(() => parse(service, { context: CTX, updates: [update([], { meta })] })).not.toThrow();
        expect(metas).toEqual([]);
        expect(warn).toHaveBeenCalled();
        warn.mockRestore();
      });

      it('still emits a sibling meta item with a valid path when another lacks one', () => {
        const { service } = setup();
        const metas: IMeta[] = [];
        service.subscribeMetadataUpdates().subscribe(v => metas.push(v));
        const sogMeta = { units: 'm/s', description: 'Speed over ground' };
        const meta = [
          { value: { units: 'rad', description: 'Latitude' } } as unknown as ISignalKMeta,
          skMeta('navigation.speedOverGround', sogMeta),
        ];
        parse(service, { context: CTX, updates: [update([], { meta })] });
        expect(metas).toEqual([
          { context: CTX, path: 'navigation.speedOverGround', meta: sogMeta },
        ]);
      });
    });
  });
});
