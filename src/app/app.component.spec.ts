import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, Subject, of } from 'rxjs';
import { signal, WritableSignal } from '@angular/core';
import { AppComponent } from './app.component';
import { ConnectionState, IConnectionStatus } from './core/services/connection-state-machine.service';
import { AppNetworkInitService, IBootstrapIssue } from './core/services/app-initNetwork.service';
import { DashboardService } from './core/services/dashboard.service';
import { uiEventService } from './core/services/uiEvent.service';
import { AppService } from './core/services/app-service';
import { ChromeVisibilityService } from './core/services/chrome-visibility.service';
import { EmbedModeService } from './core/services/embed-mode.service';
import { SettingsService } from './core/services/settings.service';
import { ConfigurationUpgradeService } from './core/services/configuration-upgrade.service';
import { StorageService } from './core/services/storage.service';
import { DialogService } from './core/services/dialog.service';
import { ToastService } from './core/services/toast.service';
import { ReloadService } from './core/services/reload.service';
import { ToolbarComponent } from './core/components/toolbar/toolbar.component';
import { RouterOverlayNavigationService } from './core/services/router-overlay-navigation.service';
import { Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { IConfig, ISiScaleReset } from './core/interfaces/app-settings.interfaces';
import { LATEST_APP_CONFIG_VERSION } from './core/constants/config-versions.const';

// A minimal stand-in for the KeyboardEvent fields the handler reads.
interface HotkeyTestEvent {
  ctrlKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  target?: EventTarget | null;
  preventDefault?: ReturnType<typeof vi.fn>;
}

// Access the component's private surface without widening the class API.
interface AppComponentHotkeyApi {
  dashboardVisible: { set: (v: boolean) => void };
  handleKeyDown: (key: string, event: HotkeyTestEvent) => void;
  onShellPointerDown: (event: { target: { closest: (sel: string) => unknown }; pointerType: string }) => void;
  onPointerActivity: (event: { pointerType: string }) => void;
}

interface AppComponentNotifyApi {
  displayConnectionsStatusNotification: (status: IConnectionStatus) => void;
}

describe('AppComponent', () => {
  const appNetworkInitServiceStub = {
    bootstrapStatus$: new BehaviorSubject<'starting' | 'ready' | 'degraded'>('ready'),
    bootstrapIssue$: new BehaviorSubject<IBootstrapIssue>({ reason: 'none' }),
  };

  let dashboard: {
    isDashboardStatic: ReturnType<typeof signal<boolean>>;
    activeDashboard: ReturnType<typeof signal<number | null>>;
    dashboards: ReturnType<typeof signal<unknown[]>>;
    navigateToNextDashboard: ReturnType<typeof vi.fn>;
    navigateToPreviousDashboard: ReturnType<typeof vi.fn>;
    setStaticDashboard: ReturnType<typeof vi.fn>;
    isReadOnlySession: ReturnType<typeof signal<boolean>>;
    widgetAction$: Subject<unknown>;
  };
  let uiEvent: {
    isDragging: ReturnType<typeof signal<boolean>>;
    addHotkeyListener: ReturnType<typeof vi.fn>;
    removeHotkeyListener: ReturnType<typeof vi.fn>;
    toggleFullScreen: ReturnType<typeof vi.fn>;
    setKeepAwake: ReturnType<typeof vi.fn>;
  };
  let appService: { toggleNightMode: ReturnType<typeof vi.fn> };
  let chrome: {
    revealed: ReturnType<typeof signal<boolean>>;
    pinned: ReturnType<typeof signal<boolean>>;
    reveal: ReturnType<typeof vi.fn>;
    revealAuto: ReturnType<typeof vi.fn>;
    setAutoReveal: ReturnType<typeof vi.fn>;
    setPinned: ReturnType<typeof vi.fn>;
    hide: ReturnType<typeof vi.fn>;
    pulsePeek: ReturnType<typeof vi.fn>;
  };
  let toast: { show: ReturnType<typeof vi.fn> };
  let reloadService: { reload: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    dashboard = {
      isDashboardStatic: signal(true),
      activeDashboard: signal<number | null>(null),
      dashboards: signal([]),
      navigateToNextDashboard: vi.fn(),
      navigateToPreviousDashboard: vi.fn(),
      setStaticDashboard: vi.fn(),
      isReadOnlySession: signal(false),
      widgetAction$: new Subject(),
    };
    uiEvent = {
      isDragging: signal(false),
      addHotkeyListener: vi.fn(),
      removeHotkeyListener: vi.fn(),
      toggleFullScreen: vi.fn(),
      setKeepAwake: vi.fn(),
    };
    appService = { toggleNightMode: vi.fn() };
    chrome = { revealed: signal(false), pinned: signal(false), reveal: vi.fn(), revealAuto: vi.fn(), setAutoReveal: vi.fn(), setPinned: vi.fn(), hide: vi.fn(), pulsePeek: vi.fn() };
    toast = { show: vi.fn().mockReturnValue({ onAction: () => new Subject() }) };
    reloadService = { reload: vi.fn() };
    appNetworkInitServiceStub.bootstrapIssue$.next({ reason: 'none' });
    appNetworkInitServiceStub.bootstrapStatus$.next('ready');

    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        { provide: AppNetworkInitService, useValue: appNetworkInitServiceStub },
        { provide: DashboardService, useValue: dashboard },
        { provide: uiEventService, useValue: uiEvent },
        { provide: AppService, useValue: appService },
        { provide: ChromeVisibilityService, useValue: chrome },
        { provide: ToastService, useValue: toast },
        { provide: ReloadService, useValue: reloadService },
      ],
    }).compileComponents();
  });

  function create(): AppComponentHotkeyApi {
    const fixture = TestBed.createComponent(AppComponent);
    return fixture.componentInstance as unknown as AppComponentHotkeyApi;
  }

  it('should create the app', () => {
    expect(create()).toBeTruthy();
  });

  describe('bootstrap recovery toast (#190)', () => {
    it('offers a persistent Retry toast when the server is unreachable at bootstrap', () => {
      create();
      toast.show.mockClear();
      appNetworkInitServiceStub.bootstrapIssue$.next({ reason: 'network-unreachable' });
      TestBed.tick();

      expect(toast.show).toHaveBeenCalledWith(expect.stringContaining('Cannot reach'), 0, true, 'warn', 'Retry');
    });

    it('offers a Retry toast on an unknown bootstrap failure', () => {
      create();
      toast.show.mockClear();
      appNetworkInitServiceStub.bootstrapIssue$.next({ reason: 'unknown' });
      TestBed.tick();

      expect(toast.show).toHaveBeenCalledWith(expect.any(String), 0, true, 'warn', 'Retry');
    });

    it('does not show the recovery toast on a clean bootstrap', () => {
      create();
      toast.show.mockClear();
      TestBed.tick();

      expect(toast.show).not.toHaveBeenCalledWith(expect.any(String), 0, true, 'warn', 'Retry');
    });

    it('routes Retry through the reachability-gated reload seam', () => {
      const action$ = new Subject<void>();
      toast.show.mockReturnValue({ onAction: () => action$ });
      create();
      appNetworkInitServiceStub.bootstrapIssue$.next({ reason: 'network-unreachable' });
      TestBed.tick();
      action$.next();

      expect(reloadService.reload).toHaveBeenCalledTimes(1);
    });
  });

  describe('connection status notifications', () => {
    // Exercised through the private handler directly: mapping IConnectionStatus.state to the right
    // toast is the behavior under test, and driving it through the real root ConnectionStateMachine
    // would hinge on its retry timers and debounce. bootstrapStatus is 'ready', and
    // sound.playConnectionSound defaults to off, so the toasts are silent.
    function notify(state: ConnectionState, message = 'status message'): void {
      const app = create() as unknown as AppComponentNotifyApi;
      toast.show.mockClear();
      app.displayConnectionsStatusNotification({ state, message, timestamp: new Date() });
    }

    /** Back the read with a real signal so the handler sees the opted-in value. */
    function withConnectionSound(enabled: boolean): void {
      const settings = TestBed.inject(SettingsService);
      const config = signal({
        ...settings.notificationConfig(),
        sound: { ...settings.notificationConfig().sound, playConnectionSound: enabled }
      });
      vi.spyOn(settings, 'notificationConfig').mockImplementation(() => config());
    }

    afterEach(() => vi.restoreAllMocks());

    it('shows a transient toast when disconnected', () => {
      notify(ConnectionState.Disconnected, 'Not connected');
      expect(toast.show).toHaveBeenCalledWith('Not connected', 5000, true);
    });

    it('warns while retrying the connection', () => {
      notify(ConnectionState.WebSocketRetrying, 'Retrying');
      expect(toast.show).toHaveBeenCalledWith('Retrying', 3000, true, 'warn');
    });

    it('shows a persistent toast on permanent failure', () => {
      notify(ConnectionState.PermanentFailure, 'Gave up');
      expect(toast.show).toHaveBeenCalledWith('Gave up', 0, true);
    });

    it('plays a sound on the retry and permanent-failure toasts once the user opts in', () => {
      withConnectionSound(true);
      const app = create() as unknown as AppComponentNotifyApi;
      toast.show.mockClear();

      app.displayConnectionsStatusNotification({ state: ConnectionState.WebSocketRetrying, message: 'Retrying', timestamp: new Date() });
      expect(toast.show).toHaveBeenCalledWith('Retrying', 3000, false, 'warn');

      toast.show.mockClear();
      app.displayConnectionsStatusNotification({ state: ConnectionState.PermanentFailure, message: 'Gave up', timestamp: new Date() });
      expect(toast.show).toHaveBeenCalledWith('Gave up', 0, false);
    });

    it('keeps the opted-in sound off while the app is still bootstrapping', () => {
      withConnectionSound(true);
      appNetworkInitServiceStub.bootstrapStatus$.next('starting');
      const app = create() as unknown as AppComponentNotifyApi;
      TestBed.tick();
      toast.show.mockClear();

      app.displayConnectionsStatusNotification({ state: ConnectionState.WebSocketRetrying, message: 'Retrying', timestamp: new Date() });
      expect(toast.show).toHaveBeenCalledWith('Retrying', 3000, true, 'warn');
    });

    it('stays silent while connecting or connected', () => {
      notify(ConnectionState.Connected, 'Connected');
      expect(toast.show).not.toHaveBeenCalled();
    });

    it('silences the warn and permanent-failure toasts while the app is still bootstrapping', () => {
      appNetworkInitServiceStub.bootstrapStatus$.next('starting');
      const app = create() as unknown as AppComponentNotifyApi;
      TestBed.tick();
      toast.show.mockClear();

      app.displayConnectionsStatusNotification({ state: ConnectionState.WebSocketRetrying, message: 'Retrying', timestamp: new Date() });
      expect(toast.show).toHaveBeenCalledWith('Retrying', 3000, true, 'warn');

      toast.show.mockClear();
      app.displayConnectionsStatusNotification({ state: ConnectionState.PermanentFailure, message: 'Gave up', timestamp: new Date() });
      expect(toast.show).toHaveBeenCalledWith('Gave up', 0, true);
    });

    it('reports an unrecognized state as an error toast', () => {
      const app = create() as unknown as AppComponentNotifyApi;
      toast.show.mockClear();
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      app.displayConnectionsStatusNotification({ state: 'Bogus' as ConnectionState, message: 'weird', timestamp: new Date() });
      expect(toast.show).toHaveBeenCalledWith(expect.stringContaining('Unknown connection status'), 0, true, 'error');
      expect(errorSpy).toHaveBeenCalled();
      errorSpy.mockRestore();
    });
  });

  describe('bare-key hotkeys', () => {
    function keyEvent(overrides: Partial<HotkeyTestEvent> = {}): HotkeyTestEvent {
      return {
        ctrlKey: false, altKey: false, metaKey: false, shiftKey: false,
        target: document.body, preventDefault: vi.fn(),
        ...overrides,
      };
    }

    it('bare arrows navigate pages when static, visible and not dragging, and preventDefault', () => {
      const app = create();
      app.dashboardVisible.set(true);
      const right = keyEvent();
      const left = keyEvent();
      app.handleKeyDown('arrowright', right);
      app.handleKeyDown('arrowleft', left);
      expect(dashboard.navigateToNextDashboard).toHaveBeenCalledTimes(1);
      expect(dashboard.navigateToPreviousDashboard).toHaveBeenCalledTimes(1);
      expect(right.preventDefault).toHaveBeenCalledTimes(1);
      expect(left.preventDefault).toHaveBeenCalledTimes(1);
    });

    it('any modifier suppresses the hotkey (bare keys only)', () => {
      const app = create();
      app.dashboardVisible.set(true);
      app.handleKeyDown('arrowright', keyEvent({ ctrlKey: true }));
      app.handleKeyDown('arrowright', keyEvent({ shiftKey: true }));
      app.handleKeyDown('n', keyEvent({ metaKey: true }));
      app.handleKeyDown('f', keyEvent({ altKey: true }));
      expect(dashboard.navigateToNextDashboard).not.toHaveBeenCalled();
      expect(appService.toggleNightMode).not.toHaveBeenCalled();
      expect(uiEvent.toggleFullScreen).not.toHaveBeenCalled();
    });

    it('an editable / interactive focus target suppresses the hotkey and does not preventDefault', () => {
      const app = create();
      app.dashboardVisible.set(true);
      const input = document.createElement('input');
      const nightEv = keyEvent({ target: input });
      const arrowEv = keyEvent({ target: input });
      app.handleKeyDown('n', nightEv);
      app.handleKeyDown('arrowright', arrowEv);
      expect(appService.toggleNightMode).not.toHaveBeenCalled();
      expect(dashboard.navigateToNextDashboard).not.toHaveBeenCalled();
      expect(nightEv.preventDefault).not.toHaveBeenCalled();
      expect(arrowEv.preventDefault).not.toHaveBeenCalled();
    });

    it('page nav is a no-op — and does not preventDefault — while the dashboard is unlocked', () => {
      const app = create();
      app.dashboardVisible.set(true);
      dashboard.isDashboardStatic.set(false);
      const ev = keyEvent();
      app.handleKeyDown('arrowright', ev);
      expect(dashboard.navigateToNextDashboard).not.toHaveBeenCalled();
      expect(ev.preventDefault).not.toHaveBeenCalled();
    });

    it('page nav is a no-op off a dashboard route', () => {
      const app = create();
      app.dashboardVisible.set(false);
      app.handleKeyDown('arrowright', keyEvent());
      expect(dashboard.navigateToNextDashboard).not.toHaveBeenCalled();
    });

    it('bare e/f/n enter edit / toggle fullscreen / toggle night, and preventDefault', () => {
      const app = create();
      app.dashboardVisible.set(true);
      const e = keyEvent();
      const f = keyEvent();
      const n = keyEvent();
      app.handleKeyDown('e', e);
      app.handleKeyDown('f', f);
      app.handleKeyDown('n', n);
      expect(dashboard.setStaticDashboard).toHaveBeenCalledWith(false);
      expect(uiEvent.toggleFullScreen).toHaveBeenCalledTimes(1);
      expect(appService.toggleNightMode).toHaveBeenCalledTimes(1);
      expect(e.preventDefault).toHaveBeenCalledTimes(1);
      expect(f.preventDefault).toHaveBeenCalledTimes(1);
      expect(n.preventDefault).toHaveBeenCalledTimes(1);
    });

    it('bare e does not enter edit off a dashboard route', () => {
      const app = create();
      app.dashboardVisible.set(false);
      const e = keyEvent();
      app.handleKeyDown('e', e);
      expect(dashboard.setStaticDashboard).not.toHaveBeenCalled();
      expect(e.preventDefault).not.toHaveBeenCalled();
    });

    it('suppresses hotkeys while a modal overlay (dialog/menu/select) is open', () => {
      const app = create();
      app.dashboardVisible.set(true);
      const backdrop = document.createElement('div');
      backdrop.className = 'cdk-overlay-backdrop';
      document.body.appendChild(backdrop);
      try {
        const n = keyEvent();
        const right = keyEvent();
        app.handleKeyDown('n', n);
        app.handleKeyDown('arrowright', right);
        expect(appService.toggleNightMode).not.toHaveBeenCalled();
        expect(dashboard.navigateToNextDashboard).not.toHaveBeenCalled();
        expect(n.preventDefault).not.toHaveBeenCalled();
      } finally {
        backdrop.remove();
      }
    });

    it('registers the bare hotkey set with no modifier filter', () => {
      const app = create() as unknown as { ngAfterViewInit: () => void };
      app.ngAfterViewInit();
      expect(uiEvent.addHotkeyListener).toHaveBeenCalledWith(
        expect.any(Function),
        { keys: ['arrowleft', 'arrowright', 'e', 'f', 'n'] }
      );
    });
  });

  describe('unsupported Signal K server notice', () => {
    async function renderUnsupported(serverVersion = '2.25.9'): Promise<ComponentFixture<AppComponent>> {
      appNetworkInitServiceStub.bootstrapIssue$.next({ reason: 'server-unsupported', serverVersion, requiredVersion: '2.26.0' });
      appNetworkInitServiceStub.bootstrapStatus$.next('degraded');
      const fixture = TestBed.createComponent(AppComponent);
      fixture.detectChanges();
      await fixture.whenStable();
      return fixture;
    }

    function notice(fixture: ComponentFixture<AppComponent>): HTMLElement | null {
      return (fixture.nativeElement as HTMLElement).querySelector('[role="alertdialog"]');
    }

    function retryButton(fixture: ComponentFixture<AppComponent>): HTMLButtonElement {
      return notice(fixture)!.querySelector('button') as HTMLButtonElement;
    }

    it('names the detected version, the minimum and where to update the server', async () => {
      const fixture = await renderUnsupported('2.25.9');
      const text = notice(fixture)?.textContent ?? '';
      expect(text).toContain('Signal K server too old');
      expect(text).toContain('2.25.9');
      expect(text).toContain('2.26.0');
      expect(text).toContain('Signal K Admin UI');
    });

    it('is a modal alert dialog labelled by its heading', async () => {
      const fixture = await renderUnsupported();
      const dialog = notice(fixture)!;
      const label = document.getElementById(dialog.getAttribute('aria-labelledby') ?? '');
      expect(dialog.getAttribute('aria-modal')).toBe('true');
      expect(label?.textContent).toContain('Signal K server too old');
    });

    it('offers Retry as its only control, focused on show', async () => {
      const fixture = await renderUnsupported();
      expect(notice(fixture)!.querySelectorAll('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])').length).toBe(1);
      expect(retryButton(fixture).textContent).toContain('Retry');
      expect(document.activeElement).toBe(retryButton(fixture));
    });

    it('traps focus inside the notice', async () => {
      const fixture = await renderUnsupported();
      const card = notice(fixture)!;
      // The CDK trap brackets the trapped region with tabbable anchors that bounce focus back in.
      expect(card.previousElementSibling?.classList.contains('cdk-focus-trap-anchor')).toBe(true);
      expect(card.nextElementSibling?.classList.contains('cdk-focus-trap-anchor')).toBe(true);
    });

    it('reloads through the reachability-gated seam on Retry', async () => {
      const fixture = await renderUnsupported();
      retryButton(fixture).click();
      expect(reloadService.reload).toHaveBeenCalledTimes(1);
    });

    it('keeps the dashboard hotkeys inert behind it', async () => {
      const fixture = await renderUnsupported();
      const app = fixture.componentInstance as unknown as AppComponentHotkeyApi;
      app.dashboardVisible.set(true);
      for (const key of ['e', 'f', 'n', 'arrowright', 'arrowleft']) {
        app.handleKeyDown(key, { ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, target: document.body, preventDefault: vi.fn() });
      }
      expect(dashboard.setStaticDashboard).not.toHaveBeenCalled();
      expect(uiEvent.toggleFullScreen).not.toHaveBeenCalled();
      expect(appService.toggleNightMode).not.toHaveBeenCalled();
      expect(dashboard.navigateToNextDashboard).not.toHaveBeenCalled();
      expect(dashboard.navigateToPreviousDashboard).not.toHaveBeenCalled();
    });

    it('raises no recovery toast of its own', async () => {
      await renderUnsupported();
      expect(toast.show).not.toHaveBeenCalledWith(expect.any(String), 0, true, 'warn', expect.anything());
    });

    it('is absent on a clean bootstrap', async () => {
      const fixture = TestBed.createComponent(AppComponent);
      fixture.detectChanges();
      await fixture.whenStable();
      expect(notice(fixture)).toBeNull();
    });
  });

  describe('automatic toolbar reveal opt-out (#495)', () => {
    // The setting lives on the real root SettingsService the component injects; driving it through
    // the setter would also queue a server write, so the read side is stubbed. The stub must be
    // backed by a real signal — a plain mockReturnValue leaves the effects with no reactive
    // dependency, which silently makes every assertion below unfalsifiable.
    function withAutoReveal(enabled: boolean): WritableSignal<boolean> {
      const flag = signal(enabled);
      const settings = TestBed.inject(SettingsService);
      vi.spyOn(settings, 'autoRevealToolbar').mockImplementation(() => flag());
      return flag;
    }

    afterEach(() => vi.restoreAllMocks());

    it('hands the stored setting to the visibility service at boot', () => {
      withAutoReveal(false);
      const fixture = TestBed.createComponent(AppComponent);
      fixture.detectChanges();

      expect(chrome.setAutoReveal).toHaveBeenCalledWith(false);
    });

    // Same reactive-signal requirement as withAutoReveal above: a plain mockReturnValue would leave
    // the effect with no dependency and make the runtime-change assertion unfalsifiable.
    function withPinToolbar(pinned: boolean): WritableSignal<boolean> {
      const flag = signal(pinned);
      const settings = TestBed.inject(SettingsService);
      vi.spyOn(settings, 'pinToolbar').mockImplementation(() => flag());
      return flag;
    }

    it('hands the stored pin setting to the visibility service at boot (#606)', () => {
      withPinToolbar(true);
      const fixture = TestBed.createComponent(AppComponent);
      fixture.detectChanges();

      expect(chrome.setPinned).toHaveBeenCalledWith(true);
    });

    it('hands a runtime change of the pin setting to the service (#606)', () => {
      const flag = withPinToolbar(false);
      const fixture = TestBed.createComponent(AppComponent);
      fixture.detectChanges();
      chrome.setPinned.mockClear();

      flag.set(true);
      fixture.detectChanges();

      expect(chrome.setPinned).toHaveBeenCalledWith(true);
    });

    it('hands a runtime change of the setting to the service', () => {
      const flag = withAutoReveal(true);
      const fixture = TestBed.createComponent(AppComponent);
      fixture.detectChanges();
      chrome.setAutoReveal.mockClear();

      flag.set(false);
      fixture.detectChanges();

      expect(chrome.setAutoReveal).toHaveBeenCalledWith(false);
    });

    // The gate lives in the service, so the page-change reveal is opt-out-able only for as long as
    // it goes through revealAuto(); routing it back to reveal() would silently ignore the setting.
    it('routes the page-change reveal through the service gate, not the unconditional reveal', () => {
      withAutoReveal(false);
      const fixture = TestBed.createComponent(AppComponent);
      fixture.detectChanges();
      chrome.reveal.mockClear();
      chrome.revealAuto.mockClear();

      dashboard.activeDashboard.set(1);
      fixture.detectChanges();

      expect(chrome.revealAuto).toHaveBeenCalledTimes(1);
      expect(chrome.reveal).not.toHaveBeenCalled();
    });

    // Explicit intents stay ungated: they are the routes a user takes to bring the toolbar back
    // once automatic reveal is off.
    it('leaves an explicit reveal intent unconditional while the setting is off', () => {
      withAutoReveal(false);
      const fixture = TestBed.createComponent(AppComponent);
      const app = fixture.componentInstance as unknown as { onChromeIntent: (i: 'reveal' | 'hide') => void };
      fixture.detectChanges();
      chrome.reveal.mockClear();

      app.onChromeIntent('reveal');

      expect(chrome.reveal).toHaveBeenCalledTimes(1);
      expect(chrome.revealAuto).not.toHaveBeenCalled();
    });
  });

  describe('page-change toolbar reveal', () => {
    it('reveals the toolbar when the active page changes', () => {
      const fixture = TestBed.createComponent(AppComponent);
      fixture.detectChanges();
      chrome.revealAuto.mockClear();

      dashboard.activeDashboard.set(1);
      fixture.detectChanges();

      expect(chrome.revealAuto).toHaveBeenCalledTimes(1);
    });

    it('reveals again on each subsequent page change', () => {
      const fixture = TestBed.createComponent(AppComponent);
      fixture.detectChanges();
      dashboard.activeDashboard.set(1);
      fixture.detectChanges();
      chrome.revealAuto.mockClear();

      dashboard.activeDashboard.set(2);
      fixture.detectChanges();

      expect(chrome.revealAuto).toHaveBeenCalledTimes(1);
    });

    it('does not reveal on a transition to no active page', () => {
      const fixture = TestBed.createComponent(AppComponent);
      fixture.detectChanges();
      dashboard.activeDashboard.set(1);
      fixture.detectChanges();
      chrome.revealAuto.mockClear();

      dashboard.activeDashboard.set(null);
      fixture.detectChanges();

      expect(chrome.revealAuto).not.toHaveBeenCalled();
    });
  });

  describe('press-outside dismissal', () => {
    const outside = { target: { closest: () => null }, pointerType: 'mouse' };
    const touchOutside = { ...outside, pointerType: 'touch' };
    const penOutside = { ...outside, pointerType: 'pen' };
    const onToolbar = { target: { closest: (sel: string) => (sel === 'app-toolbar' ? {} : null) }, pointerType: 'mouse' };

    it('dismisses the shown toolbar on a press outside it', () => {
      const app = create();
      chrome.revealed.set(true);
      app.onShellPointerDown(outside);
      expect(chrome.hide).toHaveBeenCalledTimes(1);
      expect(chrome.pulsePeek).not.toHaveBeenCalled();
    });

    it('flashes the peek on a press outside while the toolbar is hidden', () => {
      const app = create();
      chrome.revealed.set(false);
      app.onShellPointerDown(outside);
      expect(chrome.pulsePeek).toHaveBeenCalledTimes(1);
      expect(chrome.hide).not.toHaveBeenCalled();
    });

    it('ignores presses on the toolbar itself', () => {
      const app = create();
      chrome.revealed.set(true);
      app.onShellPointerDown(onToolbar);
      expect(chrome.hide).not.toHaveBeenCalled();
      expect(chrome.pulsePeek).not.toHaveBeenCalled();
    });

    it('does not flash the peek on a touch press while the toolbar is hidden (#755)', () => {
      const app = create();
      chrome.revealed.set(false);
      app.onShellPointerDown(touchOutside);
      expect(chrome.pulsePeek).not.toHaveBeenCalled();
      expect(chrome.hide).not.toHaveBeenCalled();
    });

    it('flashes the peek on a pen press while the toolbar is hidden', () => {
      const app = create();
      chrome.revealed.set(false);
      app.onShellPointerDown(penOutside);
      expect(chrome.pulsePeek).toHaveBeenCalledTimes(1);
    });

    it('dismisses the shown toolbar on a touch press outside it', () => {
      const app = create();
      chrome.revealed.set(true);
      app.onShellPointerDown(touchOutside);
      expect(chrome.hide).toHaveBeenCalledTimes(1);
      expect(chrome.pulsePeek).not.toHaveBeenCalled();
    });
  });

  describe('pointer-movement peek', () => {
    function shellEvent(type: string, pointerType?: string): Event {
      const event = new Event(type, { bubbles: true });
      if (pointerType !== undefined) Object.defineProperty(event, 'pointerType', { value: pointerType });
      return event;
    }

    it('flashes the peek on mouse movement', () => {
      create().onPointerActivity({ pointerType: 'mouse' });
      expect(chrome.pulsePeek).toHaveBeenCalledTimes(1);
    });

    it('flashes the peek on pen movement', () => {
      create().onPointerActivity({ pointerType: 'pen' });
      expect(chrome.pulsePeek).toHaveBeenCalledTimes(1);
    });

    it('does not flash the peek on touch movement (#755)', () => {
      create().onPointerActivity({ pointerType: 'touch' });
      expect(chrome.pulsePeek).not.toHaveBeenCalled();
    });

    it('throttles repeated movement', () => {
      const app = create();
      app.onPointerActivity({ pointerType: 'mouse' });
      app.onPointerActivity({ pointerType: 'mouse' });
      expect(chrome.pulsePeek).toHaveBeenCalledTimes(1);
    });

    // Browsers follow a touch tap with a compatibility mousemove, which carries no pointer type;
    // the shell must listen to pointer events so that mousemove cannot flash the peek.
    it('ignores the compatibility mousemove that follows a tap, and reacts to a mouse pointermove', () => {
      const fixture = TestBed.createComponent(AppComponent);
      fixture.detectChanges();
      const shell = (fixture.nativeElement as HTMLElement).querySelector('.skip-app-shell') as HTMLElement;

      shell.dispatchEvent(shellEvent('mousemove'));
      shell.dispatchEvent(shellEvent('pointermove', 'touch'));
      expect(chrome.pulsePeek).not.toHaveBeenCalled();

      shell.dispatchEvent(shellEvent('pointermove', 'mouse'));
      expect(chrome.pulsePeek).toHaveBeenCalledTimes(1);
    });
  });
});

// Self-contained, and deliberately WITHOUT a ChromeVisibilityService stub: every other AppComponent
// block mocks it, so the effect that pushes both toolbar settings is asserted only as "was called
// with". The interaction between the two calls is what regressed (#606 undid #495), and it is only
// observable against the real service.
describe('AppComponent — toolbar settings effect against the real visibility service', () => {
  async function render(autoReveal: boolean, pinned: boolean): Promise<ChromeVisibilityService> {
    const appNetworkInitServiceStub = {
      bootstrapStatus$: new BehaviorSubject<'starting' | 'ready' | 'degraded'>('ready'),
      bootstrapIssue$: new BehaviorSubject({ reason: 'none' }),
    };
    const dashboard = {
      isDashboardStatic: signal(true),
      activeDashboard: signal<number | null>(null),
      dashboards: signal<unknown[]>([]),
      navigateToNextDashboard: vi.fn(),
      navigateToPreviousDashboard: vi.fn(),
      setStaticDashboard: vi.fn(),
      isReadOnlySession: signal(false),
      widgetAction$: new Subject(),
    };
    const uiEvent = {
      isDragging: signal(false),
      addHotkeyListener: vi.fn(),
      removeHotkeyListener: vi.fn(),
      toggleFullScreen: vi.fn(),
      setKeepAwake: vi.fn(),
    };

    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        { provide: AppNetworkInitService, useValue: appNetworkInitServiceStub },
        { provide: DashboardService, useValue: dashboard },
        { provide: uiEventService, useValue: uiEvent },
        { provide: AppService, useValue: { toggleNightMode: vi.fn() } },
        { provide: ToastService, useValue: { show: vi.fn().mockReturnValue({ onAction: () => new Subject() }) } },
        { provide: ReloadService, useValue: { reload: vi.fn() } },
        { provide: EmbedModeService, useValue: { embed: () => false, profile: () => null } },
      ],
    });
    TestBed.overrideComponent(ToolbarComponent, { set: { template: '<span class="stub-toolbar"></span>', imports: [] } });
    await TestBed.compileComponents();

    const settings = TestBed.inject(SettingsService);
    vi.spyOn(settings, 'autoRevealToolbar').mockImplementation(() => autoReveal);
    vi.spyOn(settings, 'pinToolbar').mockImplementation(() => pinned);

    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    return TestBed.inject(ChromeVisibilityService);
  }

  afterEach(() => vi.restoreAllMocks());

  it('leaves the toolbar hidden at boot when automatic reveal is off and pinning is off (#495)', async () => {
    const chrome = await render(false, false);

    expect(chrome.revealed()).toBe(false);
  });

  it('holds the toolbar open at boot when pinned, even with automatic reveal off (#606)', async () => {
    const chrome = await render(false, true);

    expect(chrome.revealed()).toBe(true);
    expect(chrome.pinned()).toBe(true);
  });
});

// Self-contained (no shared beforeEach): the toolbar mount gate depends on the injected
// EmbedModeService, which the main suite does not stub. Under embed the toolbar is unmounted from
// the DOM entirely (not CSS-hidden). (#216 E6)
describe('AppComponent — embed mode chrome', () => {
  async function render(embed: boolean, issue: IBootstrapIssue = { reason: 'none' }, pinned = false): Promise<ComponentFixture<AppComponent>> {
    const appNetworkInitServiceStub = {
      bootstrapStatus$: new BehaviorSubject<'starting' | 'ready' | 'degraded'>('ready'),
      bootstrapIssue$: new BehaviorSubject<IBootstrapIssue>(issue),
    };
    const dashboard = {
      isDashboardStatic: signal(true),
      activeDashboard: signal<number | null>(null),
      dashboards: signal<unknown[]>([]),
      navigateToNextDashboard: vi.fn(),
      navigateToPreviousDashboard: vi.fn(),
      setStaticDashboard: vi.fn(),
      isReadOnlySession: signal(false),
      widgetAction$: new Subject(),
    };
    const uiEvent = {
      isDragging: signal(false),
      addHotkeyListener: vi.fn(),
      removeHotkeyListener: vi.fn(),
      toggleFullScreen: vi.fn(),
      setKeepAwake: vi.fn(),
    };

    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        { provide: AppNetworkInitService, useValue: appNetworkInitServiceStub },
        { provide: DashboardService, useValue: dashboard },
        { provide: uiEventService, useValue: uiEvent },
        { provide: AppService, useValue: { toggleNightMode: vi.fn() } },
        { provide: ChromeVisibilityService, useValue: { revealed: signal(false), pinned: signal(false), reveal: vi.fn(), revealAuto: vi.fn(), setAutoReveal: vi.fn(), setPinned: vi.fn(), hide: vi.fn(), pulsePeek: vi.fn() } },
        { provide: ToastService, useValue: { show: vi.fn().mockReturnValue({ onAction: () => new Subject() }) } },
        { provide: ReloadService, useValue: { reload: vi.fn() } },
        { provide: EmbedModeService, useValue: { embed: () => embed, profile: () => null } },
      ],
    });
    // Stub the toolbar's template so the mount/unmount gate can be asserted without wiring the
    // toolbar's own heavy dependency tree; the `app-toolbar` host element still marks its presence.
    TestBed.overrideComponent(ToolbarComponent, { set: { template: '<span class="stub-toolbar"></span>', imports: [] } });
    await TestBed.compileComponents();
    vi.spyOn(TestBed.inject(SettingsService), 'pinToolbar').mockImplementation(() => pinned);

    const fixture = TestBed.createComponent(AppComponent);
    (fixture.componentInstance as unknown as { dashboardVisible: { set: (v: boolean) => void } }).dashboardVisible.set(true);
    fixture.detectChanges();
    return fixture;
  }

  afterEach(() => vi.restoreAllMocks());

  it('unmounts the toolbar from the DOM under embed even on a visible dashboard', async () => {
    const fixture = await render(true);
    expect((fixture.nativeElement as HTMLElement).querySelector('app-toolbar')).toBeNull();
  });

  // The Freeboard side panel embeds the whole app; a pinned toolbar is how its pages are switched.
  it('mounts the toolbar under embed when it is pinned', async () => {
    const fixture = await render(true, { reason: 'none' }, true);
    expect((fixture.nativeElement as HTMLElement).querySelector('app-toolbar')).not.toBeNull();
  });

  it('mounts the toolbar on a visible dashboard when not embedded', async () => {
    const fixture = await render(false);
    expect((fixture.nativeElement as HTMLElement).querySelector('app-toolbar')).not.toBeNull();
  });

  it('shows the unsupported-server notice under embed too', async () => {
    const fixture = await render(true, { reason: 'server-unsupported', serverVersion: '2.25.9', requiredVersion: '2.26.0' });
    const dialog = (fixture.nativeElement as HTMLElement).querySelector('[role="alertdialog"]');
    expect(dialog?.textContent).toContain('2.25.9');
  });
});

// Self-contained: exercises the two constructor effects that must stand down under embed — the
// automatic config migration (writes every user slot + reloadApp), and the
// missing-shared-config 'Create' prompt (its action calls settings.resetSettings, a write). Wires the
// real root SettingsService / ConfigurationUpgradeService (spied) like the chrome suite, plus a
// toggleable EmbedModeService. (#216 E6)
describe('AppComponent — embed read-only invariants (#216 E6)', () => {
  async function render(opts: { embed: boolean; configUpgrade?: boolean; configVersion?: number; canPersist?: boolean }) {
    const bootstrapIssue$ = new BehaviorSubject<{ reason: string; sharedConfigName?: string; unreadableConfigFile?: boolean }>({ reason: 'none' });
    const appNetworkInitServiceStub = {
      bootstrapStatus$: new BehaviorSubject<'starting' | 'ready' | 'degraded'>('ready'),
      bootstrapIssue$,
    };
    const dashboard = {
      isDashboardStatic: signal(true),
      activeDashboard: signal<number | null>(null),
      dashboards: signal<unknown[]>([]),
      navigateToNextDashboard: vi.fn(),
      navigateToPreviousDashboard: vi.fn(),
      setStaticDashboard: vi.fn(),
      isReadOnlySession: signal(false),
      widgetAction$: new Subject(),
    };
    const uiEvent = {
      isDragging: signal(false),
      addHotkeyListener: vi.fn(),
      removeHotkeyListener: vi.fn(),
      toggleFullScreen: vi.fn(),
      setKeepAwake: vi.fn(),
    };
    const toast = { show: vi.fn().mockReturnValue({ onAction: () => new Subject() }) };

    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        { provide: AppNetworkInitService, useValue: appNetworkInitServiceStub },
        { provide: DashboardService, useValue: dashboard },
        { provide: uiEventService, useValue: uiEvent },
        { provide: AppService, useValue: { toggleNightMode: vi.fn() } },
        { provide: ChromeVisibilityService, useValue: { revealed: signal(false), pinned: signal(false), reveal: vi.fn(), revealAuto: vi.fn(), setAutoReveal: vi.fn(), setPinned: vi.fn(), hide: vi.fn(), pulsePeek: vi.fn() } },
        { provide: ToastService, useValue: toast },
        { provide: ReloadService, useValue: { reload: vi.fn() } },
        { provide: EmbedModeService, useValue: { embed: () => opts.embed, profile: () => null } },
      ],
    });
    TestBed.overrideComponent(ToolbarComponent, { set: { template: '<span class="stub-toolbar"></span>', imports: [] } });
    await TestBed.compileComponents();

    // Drive the constructor effects deterministically through the real root services the component
    // injects: force an upgradeable version and spy the write actions so nothing actually persists.
    const settings = TestBed.inject(SettingsService);
    // The migration gate asks storage whether this session can write at all; the default here is a
    // writable session, so the embed cases keep testing embed rather than an incidental read-only.
    vi.spyOn(TestBed.inject(StorageService), 'canPersist').mockReturnValue(opts.canPersist ?? true);
    const upgrade = TestBed.inject(ConfigurationUpgradeService);
    const runUpgradeSpy = vi.spyOn(upgrade, 'runUpgrade').mockResolvedValue(undefined);
    vi.spyOn(settings, 'getConfigVersion').mockReturnValue(opts.configVersion);
    vi.spyOn(settings, 'resetSettings').mockImplementation(() => undefined);
    const dialogSpy = vi.spyOn(TestBed.inject(DialogService), 'openFrameDialog').mockReturnValue(new Subject());
    settings.configUpgrade.set(opts.configUpgrade ?? false);

    const fixture = TestBed.createComponent(AppComponent);
    (fixture.componentInstance as unknown as { dashboardVisible: { set: (v: boolean) => void } }).dashboardVisible.set(true);
    fixture.detectChanges();
    return { toast, runUpgradeSpy, dialogSpy, bootstrapIssue$ };
  }

  afterEach(() => vi.restoreAllMocks());

  // A session that cannot write is in embed's position: it can neither run the migration nor act on
  // the manual instructions, so neither may be raised at it (#552).
  it('does NOT run the config migration in a session that cannot write', async () => {
    const { runUpgradeSpy } = await render({ embed: false, canPersist: false, configUpgrade: true, configVersion: 12 });
    expect(runUpgradeSpy).not.toHaveBeenCalled();
  });

  it('does NOT raise the upgrade-instructions dialog in a session that cannot write', async () => {
    const { dialogSpy } = await render({ embed: false, canPersist: false, configUpgrade: true, configVersion: undefined });
    expect(dialogSpy).not.toHaveBeenCalled();
  });

  it('DOES raise the upgrade-instructions dialog for a writable session with an unversioned config', async () => {
    const { dialogSpy } = await render({ embed: false, configUpgrade: true, configVersion: undefined });
    expect(dialogSpy).toHaveBeenCalled();
  });

  it('does NOT run the config migration under embed even with an upgradeable v12 config', async () => {
    const { runUpgradeSpy } = await render({ embed: true, configUpgrade: true, configVersion: 12 });
    expect(runUpgradeSpy).not.toHaveBeenCalled();
  });

  // Skip's own config namespace started at v12, so no Skip wrote a v11 slot.
  it('does NOT run the config migration for a v11 config', async () => {
    const { runUpgradeSpy } = await render({ embed: false, configUpgrade: true, configVersion: 11 });
    expect(runUpgradeSpy).not.toHaveBeenCalled();
  });

  it('runs the config migration in the full app (not embed) for an upgradeable v12 config', async () => {
    const { runUpgradeSpy } = await render({ embed: false, configUpgrade: true, configVersion: 12 });
    expect(runUpgradeSpy).toHaveBeenCalledWith(12);
  });

  it('runs the config migration in the full app for an upgradeable v13 config (the S2-0 gate)', async () => {
    const { runUpgradeSpy } = await render({ embed: false, configUpgrade: true, configVersion: 13 });
    expect(runUpgradeSpy).toHaveBeenCalledWith(13);
  });

  it('runs the config migration in the full app for an upgradeable v14 config (the position-collapse gate)', async () => {
    const { runUpgradeSpy } = await render({ embed: false, configUpgrade: true, configVersion: 14 });
    expect(runUpgradeSpy).toHaveBeenCalledWith(14);
  });

  it('runs the config migration in the full app for an upgradeable v15 config (the attitude-path gate)', async () => {
    const { runUpgradeSpy } = await render({ embed: false, configUpgrade: true, configVersion: 15 });
    expect(runUpgradeSpy).toHaveBeenCalledWith(15);
  });

  it('runs the config migration in the full app for an upgradeable v16 config (the update-interval gate)', async () => {
    const { runUpgradeSpy } = await render({ embed: false, configUpgrade: true, configVersion: 16 });
    expect(runUpgradeSpy).toHaveBeenCalledWith(16);
  });

  it('runs the config migration in the full app for an upgradeable v17 config (the wind-family path gate)', async () => {
    const { runUpgradeSpy } = await render({ embed: false, configUpgrade: true, configVersion: 17 });
    expect(runUpgradeSpy).toHaveBeenCalledWith(17);
  });

  it('runs the config migration in the full app for an upgradeable v18 config (the autopilot path gate)', async () => {
    const { runUpgradeSpy } = await render({ embed: false, configUpgrade: true, configVersion: 18 });
    expect(runUpgradeSpy).toHaveBeenCalledWith(18);
  });

  it('runs the config migration in the full app for an upgradeable v19 config (the first SI step)', async () => {
    const { runUpgradeSpy } = await render({ embed: false, configUpgrade: true, configVersion: 19 });
    expect(runUpgradeSpy).toHaveBeenCalledWith(19);
  });

  it('runs the config migration in the full app for an upgradeable v20 config', async () => {
    const { runUpgradeSpy } = await render({ embed: false, configUpgrade: true, configVersion: 20 });
    expect(runUpgradeSpy).toHaveBeenCalledWith(20);
  });

  it('runs the config migration in the full app for an upgradeable v21 config', async () => {
    const { runUpgradeSpy } = await render({ embed: false, configUpgrade: true, configVersion: 21 });
    expect(runUpgradeSpy).toHaveBeenCalledWith(21);
  });

  it('runs the config migration in the full app for an upgradeable v22 config (the pointer-path gate)', async () => {
    const { runUpgradeSpy } = await render({ embed: false, configUpgrade: true, configVersion: 22 });
    expect(runUpgradeSpy).toHaveBeenCalledWith(22);
  });

  it('runs the config migration in the full app for an upgradeable v24 config (the rudder angle path gate)', async () => {
    const { runUpgradeSpy } = await render({ embed: false, configUpgrade: true, configVersion: 24 });
    expect(runUpgradeSpy).toHaveBeenCalledWith(24);
  });

  it('runs the config migration in the full app for an upgradeable v23 config (the heel-gauge path gate)', async () => {
    const { runUpgradeSpy } = await render({ embed: false, configUpgrade: true, configVersion: 23 });
    expect(runUpgradeSpy).toHaveBeenCalledWith(23);
  });

  it('does NOT show the missing-shared-config create prompt under embed', async () => {
    const { toast, bootstrapIssue$ } = await render({ embed: true });
    toast.show.mockClear();
    bootstrapIssue$.next({ reason: 'missing-shared-config', sharedConfigName: 'default' });
    TestBed.tick();
    expect(toast.show).not.toHaveBeenCalled();
  });

  // Create writes the slot, which a session that cannot write is refused; it is told why the
  // dashboard is the default one instead.
  it('tells a session that cannot write why it sees the defaults, without offering Create', async () => {
    const { toast, bootstrapIssue$ } = await render({ embed: false, canPersist: false });
    toast.show.mockClear();
    bootstrapIssue$.next({ reason: 'missing-shared-config', sharedConfigName: 'default' });
    TestBed.tick();
    expect(toast.show).toHaveBeenCalledTimes(1);
    expect(toast.show).toHaveBeenCalledWith(expect.stringContaining('cannot save a configuration'), 0, true, 'warn');
  });

  // Create would make the server replace the whole file it could not read.
  it('does not offer Create for a config file the server could not read', async () => {
    const { toast, bootstrapIssue$ } = await render({ embed: false });
    toast.show.mockClear();
    bootstrapIssue$.next({ reason: 'missing-shared-config', sharedConfigName: 'default', unreadableConfigFile: true });
    TestBed.tick();
    expect(toast.show).toHaveBeenCalledTimes(1);
    expect(toast.show).toHaveBeenCalledWith(expect.stringContaining('could not read'), 0, true, 'warn');
  });

  it('shows the missing-shared-config create prompt in the full app (not embed)', async () => {
    const { toast, bootstrapIssue$ } = await render({ embed: false });
    toast.show.mockClear();
    bootstrapIssue$.next({ reason: 'missing-shared-config', sharedConfigName: 'default' });
    TestBed.tick();
    expect(toast.show).toHaveBeenCalledWith(expect.stringContaining('no shared configuration'), 0, true, 'warn', 'Create');
  });
});

// The whole-boot read-only invariant: an embed boot must issue ZERO server-config writes, even from a
// config that would normally self-heal. Drives the real root SettingsService + DashboardService +
// StorageService (only EmbedModeService and the component's UI collaborators are faked), boots a config
// that triggers BOTH boot-time self-heals (empty dashboards → DefaultDashboard seed + write-back;
// missing night-mode fields → pushSettings persist-on-missing), and counts patchConfig/setConfig. (#216 E6)
describe('AppComponent — embed boot performs zero server-config writes (#216 E6)', () => {
  async function bootAndCountWrites(embed: boolean) {
    const appNetworkInitServiceStub = {
      bootstrapStatus$: new BehaviorSubject<'starting' | 'ready' | 'degraded'>('ready'),
      bootstrapIssue$: new BehaviorSubject({ reason: 'none' }),
    };
    const uiEvent = {
      isDragging: signal(false),
      addHotkeyListener: vi.fn(),
      removeHotkeyListener: vi.fn(),
      toggleFullScreen: vi.fn(),
      setKeepAwake: vi.fn(),
    };

    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        { provide: AppNetworkInitService, useValue: appNetworkInitServiceStub },
        { provide: uiEventService, useValue: uiEvent },
        { provide: AppService, useValue: { toggleNightMode: vi.fn() } },
        { provide: ChromeVisibilityService, useValue: { revealed: signal(false), pinned: signal(false), reveal: vi.fn(), revealAuto: vi.fn(), setAutoReveal: vi.fn(), setPinned: vi.fn(), hide: vi.fn(), pulsePeek: vi.fn() } },
        { provide: ToastService, useValue: { show: vi.fn().mockReturnValue({ onAction: () => new Subject() }) } },
        { provide: ReloadService, useValue: { reload: vi.fn() } },
        { provide: EmbedModeService, useValue: { embed: () => embed, profile: () => null } },
        // DashboardService, SettingsService, StorageService and ConfigurationUpgradeService are left as
        // their real root instances so the boot self-heals actually run (or are gated) end to end.
      ],
    });
    TestBed.overrideComponent(ToolbarComponent, { set: { template: '<span class="stub-toolbar"></span>', imports: [] } });
    await TestBed.compileComponents();

    // Bootstrap a config that would trigger both self-heals: empty dashboards AND missing night-mode
    // fields. configVersion is the latest so no config-upgrade write path is dragged in.
    const storage = TestBed.inject(StorageService);
    storage.bootstrapRemoteContext({
      sharedConfigName: 'profileA',
      configFileVersion: 11,
      initConfig: {
        app: {
          configVersion: LATEST_APP_CONFIG_VERSION,
          notificationConfig: {
            disableNotifications: false,
            menuGrouping: true,
            security: { disableSecurity: false },
            devices: { disableDevices: false, showNormalState: false, showNominalState: false },
            sound: { disableSound: false, muteNormal: false, muteNominal: false, muteWarn: false, muteAlert: false, muteAlarm: false, muteEmergency: false },
          },
        },
        theme: null,
        dashboards: []
      } as unknown as IConfig
    });
    storage.storageServiceReady$.next(true); // saveDashboards gates its write on readiness

    // Installed AFTER bootstrap so only the boot self-heal writes are counted, never the bootstrap.
    const patchSpy = vi.spyOn(storage, 'patchConfig').mockImplementation(() => undefined);
    const setSpy = vi.spyOn(storage, 'setConfig').mockResolvedValue(null);

    const fixture = TestBed.createComponent(AppComponent);
    (fixture.componentInstance as unknown as { dashboardVisible: { set: (v: boolean) => void } }).dashboardVisible.set(true);
    fixture.detectChanges();
    TestBed.tick();
    return { patchSpy, setSpy };
  }

  afterEach(() => vi.restoreAllMocks());

  it('writes NOTHING to the server config during an embed boot (both self-heals suppressed)', async () => {
    const { patchSpy, setSpy } = await bootAndCountWrites(true);
    expect(patchSpy).not.toHaveBeenCalled();
    expect(setSpy).not.toHaveBeenCalled();
  });

  it('the same boot NOT under embed DOES fire the self-heal writes (the guard is embed-specific)', async () => {
    const { patchSpy } = await bootAndCountWrites(false);
    expect(patchSpy).toHaveBeenCalled();
  });
});

describe('AppComponent — SI scale reset notice', () => {
  const RESETS: ISiScaleReset[] = [
    { dashboardId: 'id-helm', dashboard: 'Helm', widget: 'Engine RPM' }
  ];

  async function render(opts: { embed?: boolean; canPersist?: boolean; resets?: ISiScaleReset[]; dialogResult?: boolean | undefined; upgrading?: boolean; configUpgrade?: boolean; navigate?: boolean; realDialog?: boolean }) {
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        { provide: AppNetworkInitService, useValue: { bootstrapStatus$: new BehaviorSubject('ready'), bootstrapIssue$: new BehaviorSubject({ reason: 'none' }) } },
        { provide: DashboardService, useValue: { isDashboardStatic: signal(true), activeDashboard: signal<number | null>(null), dashboards: signal<unknown[]>([]), navigateToNextDashboard: vi.fn(), navigateToPreviousDashboard: vi.fn(), setStaticDashboard: vi.fn(), isReadOnlySession: signal(false), widgetAction$: new Subject() } },
        { provide: uiEventService, useValue: { isDragging: signal(false), addHotkeyListener: vi.fn(), removeHotkeyListener: vi.fn(), toggleFullScreen: vi.fn(), setKeepAwake: vi.fn() } },
        { provide: AppService, useValue: { toggleNightMode: vi.fn() } },
        { provide: ChromeVisibilityService, useValue: { revealed: signal(false), pinned: signal(false), reveal: vi.fn(), revealAuto: vi.fn(), setAutoReveal: vi.fn(), setPinned: vi.fn(), hide: vi.fn(), pulsePeek: vi.fn() } },
        { provide: ToastService, useValue: { show: vi.fn().mockReturnValue({ onAction: () => new Subject() }) } },
        { provide: ReloadService, useValue: { reload: vi.fn() } },
        { provide: EmbedModeService, useValue: { embed: () => opts.embed ?? false, profile: () => null } },
      ],
    });
    TestBed.overrideComponent(ToolbarComponent, { set: { template: '<span class="stub-toolbar"></span>', imports: [] } });
    await TestBed.compileComponents();

    const settings = TestBed.inject(SettingsService);
    vi.spyOn(TestBed.inject(StorageService), 'canPersist').mockReturnValue(opts.canPersist ?? true);
    const resets = signal<ISiScaleReset[]>(opts.resets ?? RESETS);
    vi.spyOn(settings, 'siScaleResets').mockImplementation(() => resets());
    vi.spyOn(settings, 'getConfigVersion').mockReturnValue(LATEST_APP_CONFIG_VERSION);
    settings.configUpgrade.set(opts.configUpgrade ?? false);
    const dismissSpy = vi.spyOn(settings, 'dismissSiScaleResets').mockImplementation(() => undefined);
    const upgrade = TestBed.inject(ConfigurationUpgradeService);
    vi.spyOn(upgrade, 'runUpgrade').mockResolvedValue(undefined);
    upgrade.upgrading.set(opts.upgrading ?? false);
    const dialogService = TestBed.inject(DialogService);
    const dialogSpy = opts.realDialog
      ? vi.spyOn(dialogService, 'openSiScaleResetsDialog')
      : vi.spyOn(dialogService, 'openSiScaleResetsDialog').mockReturnValue(of(opts.dialogResult));
    // Constructed by an app initializer in main.ts, so it is listening before the first navigation.
    TestBed.inject(RouterOverlayNavigationService);

    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    TestBed.tick();
    const router = TestBed.inject(Router);
    if (opts.navigate ?? true) {
      await router.navigateByUrl('/');
      TestBed.tick();
    }
    return { dialogSpy, dismissSpy, resets, upgrade, router };
  }

  afterEach(() => vi.restoreAllMocks());

  it('shows the list to a writable session whose profile holds resets', async () => {
    const { dialogSpy } = await render({});
    expect(dialogSpy).toHaveBeenCalledTimes(1);
    expect(dialogSpy).toHaveBeenCalledWith(RESETS);
  });

  it('waits for the first navigation to end', async () => {
    const { dialogSpy, router } = await render({ navigate: false });
    expect(dialogSpy).not.toHaveBeenCalled();

    await router.navigateByUrl('/');
    TestBed.tick();
    expect(dialogSpy).toHaveBeenCalledTimes(1);
  });

  it('is still open after the first navigation, which closes every open dialog', async () => {
    await render({ realDialog: true });
    expect(TestBed.inject(MatDialog).openDialogs.length).toBe(1);
  });

  it('does not show it under embed', async () => {
    const { dialogSpy } = await render({ embed: true });
    expect(dialogSpy).not.toHaveBeenCalled();
  });

  it('does not show it to a session that cannot write', async () => {
    const { dialogSpy } = await render({ canPersist: false });
    expect(dialogSpy).not.toHaveBeenCalled();
  });

  it('does not show an empty list', async () => {
    const { dialogSpy } = await render({ resets: [] });
    expect(dialogSpy).not.toHaveBeenCalled();
  });

  it('waits for a running persistent upgrade to finish', async () => {
    const { dialogSpy, upgrade } = await render({ upgrading: true });
    expect(dialogSpy).not.toHaveBeenCalled();

    upgrade.upgrading.set(false);
    TestBed.tick();
    expect(dialogSpy).toHaveBeenCalledTimes(1);
  });

  it('does not show it while the profile still awaits its persistent upgrade', async () => {
    const { dialogSpy } = await render({ configUpgrade: true });
    expect(dialogSpy).not.toHaveBeenCalled();
  });

  it('shows a list that arrives with a profile loaded later', async () => {
    const { dialogSpy, resets } = await render({ resets: [] });
    expect(dialogSpy).not.toHaveBeenCalled();

    resets.set(RESETS);
    TestBed.tick();
    expect(dialogSpy).toHaveBeenCalledWith(RESETS);
  });

  it('forgets the list when the user dismisses it', async () => {
    const { dismissSpy } = await render({ dialogResult: true });
    expect(dismissSpy).toHaveBeenCalledTimes(1);
  });

  it('keeps the list when the user closes it without dismissing', async () => {
    const { dismissSpy } = await render({ dialogResult: false });
    expect(dismissSpy).not.toHaveBeenCalled();
  });

  it('keeps the list when the dialog closes from the backdrop', async () => {
    const { dismissSpy } = await render({ dialogResult: undefined });
    expect(dismissSpy).not.toHaveBeenCalled();
  });
});
