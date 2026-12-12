import { ChangeDetectionStrategy, Component, OnDestroy, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatBadgeModule } from '@angular/material/badge';
import { MatMenuModule } from '@angular/material/menu';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { toSignal } from '@angular/core/rxjs-interop';
import { ChromeVisibilityService, CHROME_HOVER_DWELL_MS } from '../../services/chrome-visibility.service';
import { DashboardService } from '../../services/dashboard.service';
import { uiEventService } from '../../services/uiEvent.service';
import { AppService } from '../../services/app-service';
import { SettingsService } from '../../services/settings.service';
import { DialogService } from '../../services/dialog.service';
import { NotificationsService } from '../../services/notifications.service';
import { EmbedModeService } from '../../services/embed-mode.service';
import { RouterOverlayNavigationService } from '../../services/router-overlay-navigation.service';
import { PageNavControlComponent } from '../page-nav-control/page-nav-control.component';
import { PageManagerBottomSheetComponent } from '../page-manager-bottom-sheet/page-manager-bottom-sheet.component';

/** Top-edge band (px) whose cursor dwell exposes the toolbar; matches `--peek-height` in the SCSS. */
const PEEK_HOTZONE_PX = 8;

/**
 * The auto-hiding navigation toolbar. Overlays the top of the app, is shown/hidden via
 * {@link ChromeVisibilityService}, and
 * hosts the global controls migrated off the old sidenavs plus the page-icon
 * navigator. Hovering the bar suppresses auto-hide so it never disappears
 * mid-interaction. It is re-exposed either by clicking the transient peek strip
 * (also the keyboard/touch path) or, on a hover-capable pointer, by dwelling the
 * cursor in the top peek band; both routes call the same {@link reveal}, so the
 * existing idle-hide re-arms cleanly when the cursor leaves.
 *
 * Pinned is the other mode: the host stops being an overlay and becomes a row in the app shell's
 * flex column, so the routed content below is genuinely shorter rather than covered. The dashboard
 * grid needs no part in this — it already recomputes its cell height from its own host's height,
 * which the reserved row shrinks.
 */
@Component({
  selector: 'app-toolbar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule, MatBadgeModule, MatMenuModule, PageNavControlComponent],
  templateUrl: './toolbar.component.html',
  styleUrl: './toolbar.component.scss',
  host: { '[class.pinned]': 'pinned()' },
})
export class ToolbarComponent implements OnDestroy {
  protected readonly chrome = inject(ChromeVisibilityService);
  private readonly dashboard = inject(DashboardService);
  /** Hides the page-management and edit affordances in a session whose edits could never be saved. */
  protected readonly readOnly = this.dashboard.isReadOnlySession;
  /** Settings, Connection and Remote Control refuse to open under embed, so the menu is left out. */
  protected readonly embed = inject(EmbedModeService).embed;
  protected readonly uiEvent = inject(uiEventService);
  private readonly app = inject(AppService);
  private readonly settings = inject(SettingsService);
  private readonly dialog = inject(DialogService);
  private readonly router = inject(Router);
  private readonly notifications = inject(NotificationsService);
  private readonly bottomSheet = inject(MatBottomSheet);
  private readonly overlayNavigation = inject(RouterOverlayNavigationService);

  protected readonly isNightMode = this.app.isNightMode;
  protected readonly autoNightMode = this.settings.autoNightMode;
  protected readonly fullscreenSupported = this.uiEvent.fullscreenSupported;
  protected readonly fullscreenStatus = this.uiEvent.fullscreenStatus;
  protected readonly appVersion = this.app.appVersion;
  /** Serving host shown in the app-menu footer; the app is served same-origin by the SK server.
   *  hostname (not host) so the constant Traefik port is left off. */
  protected readonly host = window.location.hostname;

  /** While a layout edit is active the toolbar swaps its normal nav controls for edit contents. */
  protected readonly isEditing = computed(() => !this.dashboard.isDashboardStatic());
  /** Reserves a real row in the shell's flex column, instead of overlaying the page (#606). Read
   *  from the visibility service, not the setting, so the reserved row and the `revealed` state the
   *  template gates `inert` on cannot disagree. */
  protected readonly pinned = this.chrome.pinned;

  private readonly notificationsInfo = toSignal(this.notifications.observerNotificationsInfo());
  protected readonly alarmCount = computed(() => this.notificationsInfo()?.alarmCount ?? 0);

  private dwellTimer: ReturnType<typeof setTimeout> | null = null;
  private inPeekZone = false;

  /** Reveals the toolbar once the cursor dwells in the top peek band, on a hover-capable pointer. */
  private readonly onDocumentPointerMove = (event: PointerEvent): void => {
    if (this.pinned()) return; // nothing to reveal
    if (event.pointerType === 'touch') return; // touch has no hover; it reveals by swiping down
    const inZone = event.clientY <= PEEK_HOTZONE_PX;
    if (inZone && !this.inPeekZone && !this.chrome.revealed()) {
      this.armHoverDwell();
    } else if (!inZone && this.inPeekZone) {
      this.clearHoverDwell();
    }
    this.inPeekZone = inZone;
  };

  constructor() {
    // Passive so it never blocks scrolling; a document listener sees moves over the peek band even
    // though the strip is pointer-events:none until it peeks. Hover-reveal is gated per-event on a
    // hover-capable pointer; touch reveals by swiping down, and taps the strip only while a layout
    // edit keeps it visible.
    document.addEventListener('pointermove', this.onDocumentPointerMove, { passive: true });
  }

  private armHoverDwell(): void {
    this.clearHoverDwell();
    this.dwellTimer = setTimeout(() => {
      this.dwellTimer = null;
      this.reveal();
    }, CHROME_HOVER_DWELL_MS);
  }

  private clearHoverDwell(): void {
    if (this.dwellTimer !== null) {
      clearTimeout(this.dwellTimer);
      this.dwellTimer = null;
    }
  }

  protected toggleFullScreen(): void {
    this.uiEvent.toggleFullScreen();
  }

  protected toggleNightMode(): void {
    this.app.toggleNightMode();
  }

  protected openSettings(): void {
    this.router.navigate(['/settings']);
  }

  protected openConnection(): void {
    this.router.navigate(['/connection']);
  }

  protected openRemote(): void {
    this.router.navigate(['/remote']);
  }

  protected openHelp(): void {
    this.router.navigate(['/help']);
  }

  protected enterEdit(): void {
    this.dashboard.setStaticDashboard(false);
  }

  /** Open the page-manager sheet (add / reorder / rename / duplicate / delete pages). */
  protected openPageManager(): void {
    // A sheet page op (e.g. deleting a lower page) can reassign the active page without
    // navigating, leaving the URL on a now-stale index; re-sync the route on dismiss so the
    // page dots stay tappable.
    const sheet = this.bottomSheet.open(PageManagerBottomSheetComponent);
    // A bottom sheet is as blocking as a dialog, and MatBottomSheet publishes no opened stream for
    // the Back guard to pick it up on its own.
    this.overlayNavigation.guardOverlay(() => sheet.dismiss(), sheet.afterDismissed());
    sheet.afterDismissed().subscribe(() => this.dashboard.navigateToActive());
  }

  protected openNotifications(): void {
    this.dialog.openNotifications();
  }

  protected reveal(): void {
    this.chrome.reveal();
  }

  protected onPointerEnter(): void {
    if (this._hideSuppressed) return;
    this._hideSuppressed = true;
    this.chrome.suppressHide();
  }

  protected onPointerLeave(): void {
    if (!this._hideSuppressed) return;
    this._hideSuppressed = false;
    this.chrome.allowHide();
  }

  // Releasing on destroy matters: routing away from the toolbar (e.g. tapping
  // Settings) unmounts it mid-hover, so `mouseleave` never fires. Without this
  // the ref-count on the singleton service would leak and pin the toolbar open.
  ngOnDestroy(): void {
    this.onPointerLeave();
    document.removeEventListener('pointermove', this.onDocumentPointerMove);
    this.clearHoverDwell();
  }

  private _hideSuppressed = false;
}
