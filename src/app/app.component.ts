import { ChangeDetectionStrategy, Component, OnDestroy, inject, AfterViewInit, effect, Signal, DestroyRef, signal, untracked, viewChild, ElementRef, computed } from '@angular/core';
import { Router, NavigationEnd, RouterModule } from '@angular/router';
import { filter } from 'rxjs/operators';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { OverlayModule } from '@angular/cdk/overlay';
import { Title } from '@angular/platform-browser';
import { AuthenticationService } from './core/services/authentication.service';
import { SettingsService } from './core/services/settings.service';
import { SignalKDeltaService } from './core/services/signalk-delta.service';
import { ConnectionState, ConnectionStateMachine, IConnectionStatus } from './core/services/connection-state-machine.service';
import { GestureDirective } from './core/directives/gesture.directive';
import { ChromeIntent, PageNavDirection, ScrollNavDirective } from './core/directives/scroll-nav.directive';
import { ToolbarComponent } from './core/components/toolbar/toolbar.component';
import { DashboardService } from './core/services/dashboard.service';
import { AppService } from './core/services/app-service';
import { uiEventService } from './core/services/uiEvent.service';
import { ChromeVisibilityService } from './core/services/chrome-visibility.service';
import { EmbedModeService } from './core/services/embed-mode.service';
import { StorageService } from './core/services/storage.service';
import { NotificationsService } from './core/services/notifications.service';
import { ConfigurationUpgradeService, MIN_UPGRADABLE_SLOT_VERSION } from './core/services/configuration-upgrade.service';
import { RemoteDashboardsService } from './core/services/remote-dashboards.service';
import { PageSwitchService } from './core/services/page-switch.service';
import { ToastService } from './core/services/toast.service';
import { ReloadService } from './core/services/reload.service';
import { AppNetworkInitService, IBootstrapIssue } from './core/services/app-initNetwork.service';
import { SsoRedirectService } from './core/services/sso-redirect.service';
import { NotificationOverlayService } from './core/services/notification-overlay.service';
import { DialogService } from './core/services/dialog.service';
import { resolveBrowserTabTitle } from './core/utils/browser-tab-title.util';
import { HOTKEY_KEYS, isInteractiveKeyTarget, isBlockingOverlayOpen } from './core/utils/hotkey-target.util';
import { cannotWriteProfile } from './core/utils/config-migration.util';
import { LATEST_APP_CONFIG_VERSION } from './core/constants/config-versions.const';

const MOUSE_PEEK_THROTTLE_MS = 250;

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss'],
  imports: [RouterModule, MatIconModule, MatButtonModule, MatProgressSpinnerModule, OverlayModule, CdkTrapFocus, GestureDirective, ScrollNavDirective, ToolbarComponent]
})
export class AppComponent implements AfterViewInit, OnDestroy {
  // Services pre-initialized via APP_INITIALIZER; injected here for their lifecycle.
  private readonly _deltaService = inject(SignalKDeltaService);
  private readonly _connectionStateMachine = inject(ConnectionStateMachine);
  private readonly _appNetworkInit = inject(AppNetworkInitService);
  private readonly _ssoRedirect = inject(SsoRedirectService);
  public readonly authenticationService = inject(AuthenticationService);

  private readonly _dashboard = inject(DashboardService);
  private readonly _remoteControl = inject(RemoteDashboardsService);
  private readonly _pageSwitch = inject(PageSwitchService);
  private readonly toast = inject(ToastService);
  private readonly _reload = inject(ReloadService);
  private readonly _notifications = inject(NotificationsService);
  private readonly _uiEvent = inject(uiEventService);
  private readonly _app = inject(AppService);
  protected readonly chrome = inject(ChromeVisibilityService);
  private readonly _embedMode = inject(EmbedModeService);
  private readonly _storage = inject(StorageService);
  /** True in the chromeless embed render mode; the shell template unmounts the toolbar unless it is pinned. */
  protected readonly embed = this._embedMode.embed;
  private readonly _dialog = inject(DialogService);
  public readonly settings = inject(SettingsService);
  private readonly _titleService = inject(Title);
  private readonly _browserTabTitle = this.settings.browserTabTitle;
  private readonly _destroyRef = inject(DestroyRef);
  private readonly _notificationOverlay = inject(NotificationOverlayService);
  private readonly _router = inject(Router);
  protected readonly upgrade = inject(ConfigurationUpgradeService); // expose for template overlay

  private upgradeMessagesRef = viewChild<ElementRef<HTMLUListElement> | undefined>('upgradeMessages');
  private _upgradeShown = false;
  private _siScaleResetsShown = false;
  /** RouterOverlayNavigationService closes every dialog when a navigation starts, the first one included. */
  private readonly _firstNavigationEnded = signal(false);

  // Exposed for the shell template.
  protected readonly dashboardStatic = this._dashboard.isDashboardStatic;
  protected readonly isDragging = this._uiEvent.isDragging;

  protected readonly notificationsInfo = toSignal(this._notifications.observerNotificationsInfo());
  protected readonly bootstrapStatus = toSignal(this._appNetworkInit.bootstrapStatus$, { initialValue: 'starting' });
  protected readonly bootstrapIssue: Signal<IBootstrapIssue> = toSignal(this._appNetworkInit.bootstrapIssue$, { initialValue: { reason: 'none' } as IBootstrapIssue });
  protected dashboardVisible = signal<boolean>(false);
  protected readonly serverUnsupported = computed(() => this.bootstrapIssue().reason === 'server-unsupported');
  private readonly serverRetryButton = viewChild('serverRetry', { read: ElementRef<HTMLButtonElement> });
  private missingConfigPromptShown = false;
  private authBlockedPromptShown = false;
  private connectionErrorPromptShown = false;

  private readonly _hotkeyHandler = (key: string, event: KeyboardEvent) => this.handleKeyDown(key, event);
  private _lastPeekAt = Number.NEGATIVE_INFINITY;

  constructor() {
    // Keep the browser tab title (document.title) in sync with the user setting (#1055).
    effect(() => {
      this._titleService.setTitle(resolveBrowserTabTitle(this._browserTabTitle()));
    });

    // Hold the screen wake lock per the keepScreenAwake setting, regardless of install/PWA context (#359).
    effect(() => {
      this._uiEvent.setKeepAwake(this.settings.keepScreenAwake());
    });

    effect(() => {
      // Embed is strictly read-only: never run the config migration (it writes every user slot and
      // reloads the app), nor surface the manual upgrade-instructions dialog. Defer both to a
      // full-app session. Any session storage refuses writes from is in the same position — it
      // cannot rewrite the config, and the instructions ask for actions it cannot take.
      if (cannotWriteProfile(this._embedMode, this._storage)) {
        return;
      }
      if (this.settings.configUpgrade()) {
        const liveVersion = this.settings.getConfigVersion();

        if (liveVersion !== undefined && liveVersion >= MIN_UPGRADABLE_SLOT_VERSION && liveVersion < LATEST_APP_CONFIG_VERSION) {
          this.upgrade.runUpgrade(liveVersion);
        }

        if (!liveVersion) {
          if (!this._upgradeShown) {
            this._upgradeShown = true;
            this._dialog.openFrameDialog({
              title: 'Upgrade Instructions',
              component: 'upgrade-config',
            }, true)
              .pipe(takeUntilDestroyed(this._destroyRef))
              .subscribe();
          }
        }
      }
    });

    // The SI migration's list of widgets whose scale range it reset. Only a session that can clear it
    // shows it, and not before the persistent upgrade that may still add to it has finished.
    effect(() => {
      const resets = this.settings.siScaleResets();
      if (!resets.length || this._siScaleResetsShown || !this._firstNavigationEnded()) return;
      if (cannotWriteProfile(this._embedMode, this._storage) || this.settings.configUpgrade() || this.upgrade.upgrading()) return;
      this._siScaleResetsShown = true;
      untracked(() => this._dialog.openSiScaleResetsDialog(resets))
        .pipe(takeUntilDestroyed(this._destroyRef))
        .subscribe(dismissed => {
          if (dismissed) this.settings.dismissSiScaleResets();
        });
    });

    effect(() => {
      this.serverRetryButton()?.nativeElement.focus();
    });

    effect(() => {
      const msg = this.upgrade.messages();
      const messagesEl = this.upgradeMessagesRef();
      if (this.upgrade.upgrading() && msg.length && messagesEl) {
        const ul = messagesEl.nativeElement;
        ul.scrollTop = ul.scrollHeight;
      }
    });

    // Hand the toolbar visibility settings to the service that owns chrome visibility. Auto-reveal
    // gates its boot dwell and every revealAuto() below (#495); pinning holds it open and outranks
    // auto-reveal, for a page whose widget swallows every reveal gesture (#606).
    effect(() => {
      const autoReveal = this.settings.autoRevealToolbar();
      const pinned = this.settings.pinToolbar();
      // Untracked: the service holds its pinned state in a signal that its own guards read, so a
      // tracked call would put the effect's write back among its dependencies.
      untracked(() => {
        this.chrome.setAutoReveal(autoReveal);
        this.chrome.setPinned(pinned);
      });
    });

    // Reveal the auto-hiding toolbar on every page change: its page-icon strip
    // is the transient page-position indicator. Fires for swipe, hotkey, tap and
    // remote navigation alike, since all route through the activeDashboard signal.
    effect(() => {
      if (this._dashboard.activeDashboard() === null) return;
      this.chrome.revealAuto();
    });

    // initialize dashboardVisible from current URL
    try {
      this.dashboardVisible.set(this.isUrlDashboard(this._router.url));
    } catch { /* ignore */ }

    // update dashboardVisible on navigation (auto-unsubscribes via DestroyRef)
    this._router.events
      .pipe(filter(e => e instanceof NavigationEnd), takeUntilDestroyed(this._destroyRef))
      .subscribe((e: NavigationEnd) => {
        this._firstNavigationEnded.set(true);
        try {
          this.dashboardVisible.set(this.isUrlDashboard((e as NavigationEnd).urlAfterRedirects || (e as NavigationEnd).url));
        } catch { /* ignore */ }
      });

    // Persistent alarm badge: shown whenever an alarm is active on a locked
    // dashboard, independent of the (removed) sidenav and the auto-hiding
    // toolbar. This is the one piece of always-visible chrome, for safety.
    effect(() => {
      const shouldShowBadge = this.dashboardVisible() && this._dashboard.isDashboardStatic() && (this.notificationsInfo()?.alarmCount ?? 0) > 0;
      try {
        if (shouldShowBadge) this._notificationOverlay.open();
        else this._notificationOverlay.close();
      } catch { /* ignore */ }
    });

    this._connectionStateMachine.status$
      .pipe(takeUntilDestroyed(this._destroyRef))
      .subscribe((status: IConnectionStatus) => this.displayConnectionsStatusNotification(status));

    effect(() => {
      const issue = this.bootstrapIssue();
      // The bootstrap creates the slot itself on a first run, so this is reached when the user's
      // config file exists without the slot (a profile deleted or renamed on another device, or a
      // file the server cannot parse), or when the create failed. Under embed nothing is shown.
      if (issue.reason !== 'missing-shared-config' || this.missingConfigPromptShown || this.embed()) {
        return;
      }

      this.missingConfigPromptShown = true;
      // 'Create' writes a default config (settings.resetSettings()). The server would rebuild a file
      // it cannot read around that one slot and drop every other profile in it, and a session that
      // cannot write is refused, so neither is offered Create; each is told why it sees the defaults.
      if (issue.unreadableConfigFile) {
        this.toast.show('Skip could not read any profile from your stored configuration on the server, so it is showing the default dashboards and will not overwrite the file. Repair or remove the file on the server, then reload.', 0, true, 'warn');
        return;
      }
      if (cannotWriteProfile(this._embedMode, this._storage)) {
        this.toast.show('This account cannot save a configuration, so Skip is showing the default dashboards.', 0, true, 'warn');
        return;
      }
      const cfgName = issue.sharedConfigName || 'default';
      const ref = this.toast.show(
        `Server is reachable, but no shared configuration '${cfgName}' exists for this user. Create a default configuration now?`,
        0,
        true,
        'warn',
        'Create'
      );

      ref.onAction()
        .pipe(takeUntilDestroyed(this._destroyRef))
        .subscribe(() => this.settings.resetSettings());
    });

    // Cookie-mode auth blocked (SSO auto-login looped out of budget, or sign-in required): offer an
    // explicit Sign in that resets the budget and disables auto-login so it is not auto-bounced.
    effect(() => {
      const issue = this.bootstrapIssue();
      if (issue.reason !== 'auth-blocked' || this.authBlockedPromptShown) {
        return;
      }
      this.authBlockedPromptShown = true;
      const message = issue.cause === 'budget-exhausted'
        ? 'Automatic sign-in did not complete. Sign in to Signal K to continue.'
        : 'Sign in to Signal K to access your configuration.';
      const ref = this.toast.show(message, 0, true, 'warn', 'Sign in');
      ref.onAction()
        .pipe(takeUntilDestroyed(this._destroyRef))
        .subscribe(() => this._ssoRedirect.manualSignIn());
    });

    // Bootstrap could not reach or load from the Signal K server: keep the user in place (no
    // redirect to the legacy connectivity page, #190) and offer a persistent Retry. The reload is
    // reachability-gated so retrying against a still-down server keeps the degraded shell instead
    // of navigating into the browser's error page (#272).
    effect(() => {
      const issue = this.bootstrapIssue();
      if ((issue.reason !== 'network-unreachable' && issue.reason !== 'unknown') || this.connectionErrorPromptShown) {
        return;
      }
      this.connectionErrorPromptShown = true;
      const message = issue.reason === 'network-unreachable'
        ? 'Cannot reach the Signal K server. Check the connection, then retry.'
        : 'Signal K server startup failed. Retry to reload the app.';
      const ref = this.toast.show(message, 0, true, 'warn', 'Retry');
      ref.onAction()
        .pipe(takeUntilDestroyed(this._destroyRef))
        .subscribe(() => { void this._reload.reload(); });
    });
  }

  private isUrlDashboard(url: string | null | undefined): boolean {
    if (!url) return false;
    const path = url.split('?')[0].replace(/\/+$/, '');
    return (
      path === '/' ||
      /^\/page(\/\d+)?$/.test(path)
    );
  }

  ngAfterViewInit(): void {
    // Single hotkey registration for the whole shell (always mounted).
    // Bare keys guarded by focus (see handleKeyDown): ←/→ page nav,
    // e/f/n edit/fullscreen/night. No modifiers, so nothing clashes with a
    // browser shortcut.
    this._uiEvent.addHotkeyListener(
      this._hotkeyHandler,
      { keys: HOTKEY_KEYS.map((key) => key.toLowerCase()) }
    );
  }

  private handleKeyDown(key: string, event: KeyboardEvent): void {
    // Bare keys only: a modifier means the user is invoking a browser/OS
    // shortcut, not a Skip hotkey.
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    // Yield to a focused control that consumes the keystroke, or to an open
    // modal (dialog/menu/select) that owns the keyboard.
    if (isInteractiveKeyTarget(event.target) || isBlockingOverlayOpen() || this.serverUnsupported()) return;
    switch (key) {
      case 'arrowright':
        if (this.pageNav('next')) event.preventDefault();
        break;
      case 'arrowleft':
        if (this.pageNav('prev')) event.preventDefault();
        break;
      case 'e':
        // Edit is dashboard-scoped: don't unlock a dashboard that isn't showing.
        if (this.dashboardVisible()) {
          this._dashboard.setStaticDashboard(false);
          event.preventDefault();
        }
        break;
      case 'f':
        this._uiEvent.toggleFullScreen();
        event.preventDefault();
        break;
      case 'n':
        this._app.toggleNightMode();
        event.preventDefault();
        break;
    }
  }

  /**
   * Navigate pages, honoring locked mode and suppressing during a drag.
   * Returns whether the key was consumed, so the caller can preventDefault
   * only when a page actually changed (bare arrows otherwise scroll).
   */
  protected pageNav(direction: PageNavDirection): boolean {
    if (!this.dashboardVisible() || !this._dashboard.isDashboardStatic() || this._uiEvent.isDragging()) return false;
    if (direction === 'next') this._dashboard.navigateToNextDashboard();
    else this._dashboard.navigateToPreviousDashboard();
    return true;
  }

  protected retryUnsupportedServer(): void {
    void this._reload.reload();
  }

  protected onChromeIntent(intent: ChromeIntent): void {
    if (intent === 'reveal') this.chrome.reveal();
    else this.chrome.hide();
  }

  /**
   * A press anywhere outside the toolbar dismisses it when shown, or flashes the
   * edge-peek cue when hidden. Presses on the toolbar itself do neither. Touch
   * presses never flash the cue: touch reveals by swiping down, and an 8 px strip
   * is too small to tap.
   */
  protected onShellPointerDown(event: PointerEvent): void {
    if ((event.target as Element | null)?.closest('app-toolbar')) return;
    if (this.chrome.revealed()) this.chrome.hide();
    else if (event.pointerType !== 'touch') this.chrome.pulsePeek();
  }

  /**
   * Throttled edge-peek cue on mouse or pen movement. Bound to pointermove rather
   * than mousemove because browsers follow a touch tap with a compatibility
   * mousemove that carries no pointer type.
   */
  protected onPointerActivity(event: PointerEvent): void {
    if (event.pointerType === 'touch') return;
    const now = performance.now();
    if (now - this._lastPeekAt < MOUSE_PEEK_THROTTLE_MS) return;
    this._lastPeekAt = now;
    this.chrome.pulsePeek();
  }

  private displayConnectionsStatusNotification(connectionStatus: IConnectionStatus) {
    const message = connectionStatus.message;
    // Connection toasts are silent unless the user opts in, and always silent during bootstrap.
    const silent = !this.settings.notificationConfig().sound.playConnectionSound || this.bootstrapStatus() !== 'ready';
    switch (connectionStatus.state) {
      case ConnectionState.Disconnected:
        this.toast.show(message, 5000, true);
        break;
      case ConnectionState.HTTPDiscovering:
      case ConnectionState.WebSocketConnecting:
      case ConnectionState.HTTPConnected:
      case ConnectionState.Connected:
        // Transient/steady connecting states — no user-facing toast.
        break;
      case ConnectionState.HTTPError:
      case ConnectionState.WebSocketError:
      case ConnectionState.HTTPRetrying:
      case ConnectionState.WebSocketRetrying:
        this.toast.show(message, 3000, silent, 'warn');
        break;
      case ConnectionState.PermanentFailure:
        this.toast.show(message, 0, silent);
        break;
      default:
        console.error('[AppComponent] Unknown connection state:', connectionStatus.state);
        this.toast.show(`Unknown connection status: ${connectionStatus.state}`, 0, silent, 'error');
    }
  }

  ngOnDestroy() {
    this._uiEvent.removeHotkeyListener(this._hotkeyHandler);
  }
}
