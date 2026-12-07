import { AfterViewInit, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { select, type Selection } from 'd3-selection';
import { getColors, resolveZoneAwareColor } from '../../core/utils/themeColors.utils';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { DataService } from '../../core/services/data.service';
import { UnitsService } from '../../core/services/units.service';
import type { ITheme } from '../../core/services/app-service';
import { States, TState } from '../../core/interfaces/signalk-interfaces';
import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import type { ElectricalCardModeConfig, ElectricalTrackedDevice, SolarChargerDisplayModel, SolarChargerSnapshot, SolarOptionConfig, SolarWidgetConfig } from './widget.solar-charger.types';
import { getElectricalWidgetFamilyDescriptor } from '../../core/contracts/electrical-widget-family.contract';
import type { ElectricalCardDisplayMode } from '../../core/contracts/electrical-topology-card.contract';
import { ELECTRICAL_DIRECT_CARD_GAP, ELECTRICAL_DIRECT_CARD_HEIGHT, ELECTRICAL_DIRECT_CARD_VIEWBOX_WIDTH, ELECTRICAL_DIRECT_CARD_FULL_LAYOUT, ELECTRICAL_NO_DATA_OPACITY } from '../shared/electrical-card-layout.constants';
import { normalizeOptionalString, normalizeStringList, normalizeTrackedDevices } from '../shared/electrical-config.util';
import { setValue, toNumber, resolveMostSevereState } from '../shared/electrical-apply.util';
import { ElectricalIngestScheduler } from '../shared/electrical-ingest-scheduler';
import type { ElectricalTopologyEntry } from '../shared/electrical-topology-store';
import { WidgetTitleComponent } from '../../core/components/widget-title/widget-title.component';

interface SolarRenderSnapshot {
  solarUnits: SolarChargerSnapshot[];
  displayModels: Record<string, SolarChargerDisplayModel>;
  widgetColors: ReturnType<typeof getColors>;
}

// normalizeSolarMetricKey strips 'controller.' and remaps solar.temperature -> panelTemperature,
// so the real SK path is not reconstructable from id + key; carry it through the ingest pipeline.
type SolarTopologyEntry = ElectricalTopologyEntry & { path: string };

@Component({
  selector: 'widget-solar-charger',
  templateUrl: './widget-solar-charger.component.html',
  styleUrl: './widget-solar-charger.component.scss',
  imports: [WidgetTitleComponent],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class WidgetSolarChargerComponent implements AfterViewInit {
  private static readonly SOLAR_DESCRIPTOR = getElectricalWidgetFamilyDescriptor('widget-solar-charger');
  private static readonly SELF_ROOT_PATH = (() => {
    const root = WidgetSolarChargerComponent.SOLAR_DESCRIPTOR?.selfRootPath;
    if (!root) throw new Error('[WidgetSolarChargerComponent] Descriptor missing or selfRootPath not set; check widget registration.');
    return root;
  })();
  private static readonly ROOT_PATTERN = `${WidgetSolarChargerComponent.SELF_ROOT_PATH}.*`;

  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme | null>();
  public renderMode = input<ElectricalCardDisplayMode | null>(null);

  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    color: 'contrast',
    ignoreZones: false,
    solarCharger: {
      trackedDevices: [],
      optionsById: {},
    }
  };

  private static readonly PLACEHOLDER_KEY = '__no-solar-data__';

  /** Dimmed all-'--' card shown while no charger has reported. */
  private static placeholderDisplayModel(): SolarChargerDisplayModel {
    const dim = 'var(--skip-contrast-dim-color)';
    return {
      id: '',
      titleText: '',
      panelPowerText: '--',
      panelPowerUnitText: 'W',
      panelPowerColor: 'var(--skip-contrast-dimmer-color)',
      panelPowerGlowEnabled: false,
      chargerCurrentTextColor: dim,
      chargerMetaTextColor: dim,
      panelValuesTextColor: dim,
      panelValuesGlowEnabled: false,
      gaugeProgress: 0,
      gaugeSectionText: '--',
      yieldTodayText: '--',
      yieldYesterdayText: '--',
      chargerMode: '--',
      chargerSectionCurrent: '--',
      chargerSectionMetadata: '--',
      relaySectionVisible: true,
      relaySectionText: '--',
      relayValuesTextColor: dim
    };
  }

  // Getters, not fields: read the shared layout constants at access time. A
  // class-def-time capture reads undefined in combined test bundles (#360).
  private static get VIEWBOX_WIDTH(): number { return ELECTRICAL_DIRECT_CARD_VIEWBOX_WIDTH; }
  private static get CARD_HEIGHT(): number { return ELECTRICAL_DIRECT_CARD_HEIGHT; }
  private static get CARD_GAP(): number { return ELECTRICAL_DIRECT_CARD_GAP; }
  private static readonly SOLAR_PANEL_SYMBOL_WIDTH = 158.90796;
  private static readonly SOLAR_PANEL_SYMBOL_HEIGHT = 94.949027;
  private static readonly SOLAR_PANEL_SCALE = 0.77;
  private static readonly SOLAR_PANEL_TRANSLATE_X = -36;
  private static readonly SOLAR_PANEL_TRANSLATE_Y = 0;
  private static readonly SOLAR_PANEL_X = (135 + WidgetSolarChargerComponent.SOLAR_PANEL_TRANSLATE_X) * WidgetSolarChargerComponent.SOLAR_PANEL_SCALE;
  private static readonly SOLAR_PANEL_Y = (0 + WidgetSolarChargerComponent.SOLAR_PANEL_TRANSLATE_Y) * WidgetSolarChargerComponent.SOLAR_PANEL_SCALE;
  private static readonly SOLAR_PANEL_WIDTH = WidgetSolarChargerComponent.SOLAR_PANEL_SYMBOL_WIDTH * WidgetSolarChargerComponent.SOLAR_PANEL_SCALE;
  private static readonly SOLAR_PANEL_HEIGHT = WidgetSolarChargerComponent.SOLAR_PANEL_SYMBOL_HEIGHT * WidgetSolarChargerComponent.SOLAR_PANEL_SCALE;
  private static readonly PATH_BATCH_WINDOW_MS = 500;

  protected readonly runtime = inject(WidgetRuntimeDirective);
  private readonly data = inject(DataService);
  private readonly units = inject(UnitsService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly displayLabel = computed(() => {
    const solarUnits = this.visibleSolarUnits();
    if (solarUnits.length !== 1) {
      return 'Solar Chargers';
    }

    return this.resolveTitleText(solarUnits[0]);
  });
  protected readonly labelColor = computed(() => {
    const theme = this.theme();
    return theme ? getColors(this.colorRole(), theme).dim : 'var(--skip-contrast-dim-color)';
  });

  private readonly svgRef = viewChild.required<ElementRef<SVGSVGElement>>('solarSvg');
  private svg?: Selection<SVGSVGElement, unknown, null, undefined>;
  private layer?: Selection<SVGGElement, unknown, null, undefined>;
  private glowFilterId = '';

  protected readonly discoveredSolarIds = signal<string[]>([]);
  protected readonly trackedDevices = signal<ElectricalTrackedDevice[]>([]);
  protected readonly optionsById = signal<Record<string, SolarOptionConfig>>({});
  protected readonly cardMode = signal<ElectricalCardModeConfig>({
    displayMode: 'full',
    metrics: ['panelVoltage', 'panelCurrent', 'voltage', 'current']
  });
  protected readonly chargersByKey = signal<Record<string, SolarChargerSnapshot>>({});
  private readonly metaVersion = signal(0);

  private readonly scheduler = new ElectricalIngestScheduler<SolarTopologyEntry, SolarRenderSnapshot>({
    data: this.data,
    destroyRef: this.destroyRef,
    rootPattern: WidgetSolarChargerComponent.ROOT_PATTERN,
    batchWindowMs: WidgetSolarChargerComponent.PATH_BATCH_WINDOW_MS,
    watchMeta: update => update.path.endsWith('.temperature'),
    onMetaChange: () => this.metaVersion.update(v => v + 1),
    parseUpdate: update => {
      const match = this.parseSolarPath(update.path);
      if (!match) return null;
      return {
        key: `${match.id}::${match.key}`,
        entry: {
          id: match.id,
          key: match.key,
          path: update.path,
          value: update.update?.data?.value ?? null,
          state: update.update?.state ?? null
        }
      };
    },
    onFlush: entries => this.processBatch(entries),
    resolveRenderSnapshot: explicit => {
      if (!this.svg) return null;
      return explicit ?? this.buildRenderSnapshot();
    },
    draw: snapshot => this.render(snapshot)
  });

  protected readonly visibleSolarKeys = computed(() => {
    const tracked = this.trackedDevices();
    if (tracked.length) return tracked.map(device => device.key);
    const map = this.chargersByKey();
    const ids = new Set(this.discoveredSolarIds());
    return Object.keys(map)
      .filter(key => {
        const snapshot = map[key];
        return !!snapshot && ids.has(snapshot.id);
      })
      .sort((left, right) => left.localeCompare(right));
  });

  protected readonly visibleSolarUnits = computed<SolarChargerSnapshot[]>(() => {
    const keys = this.visibleSolarKeys();
    const map = this.chargersByKey();
    return keys.map(key => map[key]).filter((item): item is SolarChargerSnapshot => !!item);
  });

  protected readonly activeDisplayMode = computed<ElectricalCardDisplayMode>(() => this.renderMode() ?? this.cardMode().displayMode ?? 'full');
  protected readonly isCompactCardMode = computed(() => this.activeDisplayMode() === 'compact');

  protected readonly colorRole = computed(() => this.runtime.options()?.color ?? 'contrast');
  protected readonly ignoreZones = computed(() => this.runtime.options()?.ignoreZones ?? false);

  protected readonly widgetColors = computed(() => {
    const theme = this.theme();
    if (!theme) return null;
    return getColors(this.colorRole(), theme);
  });

  protected readonly displayModels = computed<Record<string, SolarChargerDisplayModel>>(() => {
    this.metaVersion(); // re-resolve when a watched path's displayUnits meta lands late/changes
    const solarUnits = this.visibleSolarUnits();
    const options = this.optionsById();
    const theme = this.theme();
    const widgetColors = this.widgetColors();
    const ignoreZones = this.ignoreZones() ?? false;

    const models: Record<string, SolarChargerDisplayModel> = {};
    for (const solar of solarUnits) {
      const ratedPower = options[solar.id]?.arrayRatedPowerW ?? null;
      const panelPower = solar.panelPower ?? null;
      const panelPowerDisplay = this.formatPowerAuto(panelPower);
      const progress = ratedPower && ratedPower > 0 && panelPower != null
        ? Math.max(0, Math.min(1, panelPower / ratedPower))
        : 0;

      const panelPowerState = solar.panelPowerState ?? solar.panelCurrentState ?? null;
      const chargerCurrentState = solar.currentState ?? null;
      const panelPowerColor = resolveZoneAwareColor(
        panelPowerState,
        widgetColors?.dim ?? 'var(--skip-contrast-dim-color)',
        theme,
        ignoreZones
      );
      const panelPowerGlowEnabled = !ignoreZones && (
        panelPowerState === States.Warn
        || panelPowerState === States.Alarm
        || panelPowerState === States.Alert
      );
      const chargerCurrentTextColor = resolveZoneAwareColor(
        chargerCurrentState,
        'var(--skip-contrast-color)',
        theme,
        ignoreZones
      );
      const chargerMetaState = resolveMostSevereState(
        solar.voltageState ?? null,
        solar.temperatureState ?? null
      );
      const chargerMetaTextColor = resolveZoneAwareColor(
        chargerMetaState,
        'var(--skip-contrast-color)',
        theme,
        ignoreZones
      );
      const panelValuesState = resolveMostSevereState(
        solar.panelCurrentState ?? null,
        solar.panelVoltageState ?? null,
        solar.panelTemperatureState ?? null
      );
      const panelValuesTextColor = resolveZoneAwareColor(
        panelValuesState,
        'var(--skip-contrast-color)',
        theme,
        ignoreZones
      );
      const panelValuesGlowEnabled = !ignoreZones && (
        panelValuesState === States.Warn
        || panelValuesState === States.Alarm
        || panelValuesState === States.Alert
      );
      const relayValuesTextColor = resolveZoneAwareColor(
        solar.loadCurrentState ?? null,
        'var(--skip-contrast-color)',
        theme,
        ignoreZones
      );
      const relaySectionVisible = this.isRelayActive(solar.load);
      const relaySectionText = relaySectionVisible
        ? `${this.formatRelayState(solar.load)}\u00A0\u00A0\u00A0\u00A04.5A${this.formatCurrent(solar.loadCurrent)}`.trim()
        : '';
      const yieldTodayText = solar.yieldToday != null ? `${this.formatEnergyYield(solar.yieldToday)} Today` : '';
      const yieldYesterdayText = solar.yieldYesterday != null ? `${this.formatEnergyYield(solar.yieldYesterday)} Yesterday` : '';
      const modelKey = solar.deviceKey ?? solar.id;

      models[modelKey] = {
        id: solar.id,
        source: solar.source ?? null,
        deviceKey: solar.deviceKey,
        titleText: this.resolveTitleText(solar),
        panelPowerText: panelPowerDisplay.value,
        panelPowerUnitText: panelPowerDisplay.unit,
        panelPowerColor,
        panelPowerGlowEnabled,
        chargerCurrentTextColor,
        chargerMetaTextColor,
        panelValuesTextColor,
        panelValuesGlowEnabled,
        gaugeProgress: progress,
        gaugeSectionText: `${this.formatVoltage(solar.panelVoltage)}` + (solar.panelCurrent != null ? `, ${this.formatCurrent(solar.panelCurrent)}` : '') + (solar.panelTemperature != null ? `, ${this.formatTemperature(solar.panelTemperature, solar.panelTemperaturePath)}` : ''),
        yieldTodayText,
        yieldYesterdayText,
        chargerSectionCurrent: `${this.formatCurrent(solar.current)}`,
        chargerMode: this.formatChargerMode(solar),
        chargerSectionMetadata: `${solar.voltage != null ? this.formatVoltage(solar.voltage) : ''}\u00A0\u00A0\u00A0\u00A0${solar.temperature != null ? this.formatTemperature(solar.temperature, solar.temperaturePath) : ''}`.trim(),
        relaySectionVisible,
        relaySectionText,
        relayValuesTextColor
      };
    }

    return models;
  });

  protected readonly hasChargers = computed(() => this.visibleSolarUnits().length > 0);

  constructor() {
    effect(() => {
      const cfg = this.runtime.options();
      if (!cfg) return;
      untracked(() => {
        this.applyConfig(cfg);
      });
    });

    effect(() => {
      const models = this.displayModels();
      const solarUnits = this.visibleSolarUnits();
      const widgetColors = this.widgetColors();
      if (!this.svg || !widgetColors) return;
      this.scheduler.requestRender({ solarUnits, displayModels: models, widgetColors });
    });
  }

  ngAfterViewInit(): void {
    this.initializeSvg();
    this.scheduler.requestRender();
  }

  private initializeSvg(): void {
    this.svg = select(this.svgRef().nativeElement);
    this.svg
      .attr('viewBox', `0 0 ${WidgetSolarChargerComponent.VIEWBOX_WIDTH} ${WidgetSolarChargerComponent.CARD_HEIGHT}`)
      .attr('preserveAspectRatio', 'xMidYMid meet')
      .attr('role', 'img')
      .attr('aria-label', 'Solar Charger View');

    this.glowFilterId = `solar-panel-glow-${this.id()}`;

    const defs = this.svg.append('defs');
    const glowFilter = defs.append('filter')
      .attr('id', this.glowFilterId)
      .attr('x', '-30%').attr('y', '-30%')
      .attr('width', '160%').attr('height', '160%');
    glowFilter.append('feFlood')
      .attr('class', 'solar-panel-glow-flood')
      .attr('flood-color', 'var(--skip-widget-card-background-color)')
      .attr('flood-opacity', 0.9)
      .attr('result', 'color');
    glowFilter.append('feComposite')
      .attr('in', 'color')
      .attr('in2', 'SourceGraphic')
      .attr('operator', 'in')
      .attr('result', 'coloredGlow');
    glowFilter.append('feGaussianBlur')
      .attr('in', 'coloredGlow')
      .attr('stdDeviation', 2)
      .attr('result', 'blur');
    const merge = glowFilter.append('feMerge');
    merge.append('feMergeNode').attr('in', 'blur');
    merge.append('feMergeNode').attr('in', 'blur');
    merge.append('feMergeNode').attr('in', 'SourceGraphic');

    this.layer = this.svg.append('g').attr('class', 'solar-layer');
  }

  private applyConfig(cfg: IWidgetSvcConfig): void {
    const solarCfg = this.resolveSolarConfig(cfg);
    this.trackedDevices.set(solarCfg.trackedDevices ?? []);
    this.reprojectSnapshotsToDeviceKeys(solarCfg.trackedDevices ?? []);
    this.optionsById.set(solarCfg.optionsById ?? {});
    this.cardMode.set(this.normalizeCardMode(solarCfg.cardMode));
  }

  private resolveSolarConfig(cfg: IWidgetSvcConfig): SolarWidgetConfig {
    const solar = cfg.solarCharger;
    const trackedDevices = normalizeTrackedDevices(solar?.trackedDevices);
    const optionsById = this.normalizeOptionsById(solar?.optionsById);

    return {
      trackedDevices,
      optionsById,
      cardMode: this.normalizeCardMode(solar?.cardMode)
    };
  }

  private reprojectSnapshotsToDeviceKeys(devices: ElectricalTrackedDevice[]): void {
    const idToKeys = new Map<string, string[]>();
    devices.forEach(device => {
      const existing = idToKeys.get(device.id) ?? [];
      existing.push(device.key);
      idToKeys.set(device.id, existing);
    });
    const trackedKeys = new Set(devices.map(device => device.key));

    this.chargersByKey.update(current => {
      let next = current;
      let changed = false;
      const forkStore = (): void => {
        if (!changed) { next = { ...current }; changed = true; }
      };

      idToKeys.forEach((keys, id) => {
        const sourceSnapshot = current[id];
        if (!sourceSnapshot) return;

        for (const deviceKey of keys) {
          if (current[deviceKey]) continue;
          const trackedDevice = devices.find(device => device.key === deviceKey);
          forkStore();
          next[deviceKey] = { ...sourceSnapshot, source: trackedDevice?.source ?? null, deviceKey };
        }
      });

      for (const key of Object.keys(current)) {
        const snapshot = current[key];
        if (!snapshot) continue;

        if (snapshot.deviceKey === undefined) {
          if (idToKeys.has(snapshot.id)) {
            forkStore();
            delete next[key];
          }
          continue;
        }
        if (!trackedKeys.has(key)) {
          forkStore();
          delete next[key];
          if (!idToKeys.has(snapshot.id) && !next[snapshot.id]) {
            next[snapshot.id] = { ...snapshot, source: null, deviceKey: undefined };
          }
        }
      }

      return changed ? next : current;
    });
  }

  private normalizeCardMode(value: unknown): ElectricalCardModeConfig {
    const cardMode = (value && typeof value === 'object')
      ? value as { displayMode?: unknown; metrics?: unknown }
      : null;

    const metrics = normalizeStringList(cardMode?.metrics);
    return {
      displayMode: cardMode?.displayMode === 'compact' ? 'compact' : 'full',
      metrics: metrics.length ? metrics : ['panelVoltage', 'panelCurrent', 'voltage', 'current']
    };
  }

  private normalizeOptionsById(value: unknown): Record<string, SolarOptionConfig> {
    if (!value || typeof value !== 'object') {
      return {};
    }

    const entries = Object.entries(value as Record<string, unknown>);
    const next: Record<string, SolarOptionConfig> = {};

    entries.forEach(([id, rawOption]) => {
      const normalizedId = normalizeOptionalString(id);
      if (!normalizedId) {
        return;
      }

      const arrayRatedPowerW = (rawOption as { arrayRatedPowerW?: unknown })?.arrayRatedPowerW;
      next[normalizedId] = {
        arrayRatedPowerW: typeof arrayRatedPowerW === 'number' && Number.isFinite(arrayRatedPowerW)
          ? arrayRatedPowerW
          : null
      };
    });

    return next;
  }

  private processBatch(entries: SolarTopologyEntry[]): void {
    const uniqueIds = new Set(entries.map(update => update.id));
    uniqueIds.forEach(id => this.trackDiscoveredSolar(id));

    this.chargersByKey.update(current => {
      let nextState = current;
      let hasChanges = false;

      const tracked = this.trackedDevices();
      const hasTracked = tracked.length > 0;
      const idToTracked = new Map<string, string[]>();
      if (hasTracked) {
        tracked.forEach(device => {
          const existing = idToTracked.get(device.id) ?? [];
          existing.push(device.key);
          idToTracked.set(device.id, existing);
        });
      }

      for (const update of entries) {
        const targetKeys = hasTracked
          ? (idToTracked.get(update.id) ?? [])
          : [update.id];

        for (const targetKey of targetKeys) {
          const trackedDevice = tracked.find(device => device.key === targetKey);
          const existing = nextState[targetKey] ?? {
            id: update.id,
            source: trackedDevice?.source ?? null,
            deviceKey: hasTracked ? targetKey : undefined
          } as SolarChargerSnapshot;
          const next = { ...existing } as SolarChargerSnapshot;
          const changed = this.applyChargerValue(next, update.key, update.value, update.state, update.path);

          let derivedChanged = false;
          const batteryPower = this.resolvePowerValue(next.rawBatteryPower, next.voltage, next.current);
          if (!Object.is(next.power, batteryPower)) {
            next.power = batteryPower;
            derivedChanged = true;
          }

          const panelPower = this.resolvePowerValue(next.rawPanelPower, next.panelVoltage, next.panelCurrent);
          if (!Object.is(next.panelPower, panelPower)) {
            next.panelPower = panelPower;
            derivedChanged = true;
          }

          if (!changed && !derivedChanged) continue;

          if (!hasChanges) {
            nextState = { ...nextState };
            hasChanges = true;
          }

          nextState[targetKey] = next;
        }
      }

      return hasChanges ? nextState : current;
    });
  }

  private parseSolarPath(path: string): { id: string; key: string } | null {
    const match = path.match(/self\.electrical\.solar\.([^.]+)\.(.+)$/);
    if (!match) return null;
    const id = match[1];
    const rawKey = match[2];
    const key = this.normalizeSolarMetricKey(rawKey);
    return { id, key };
  }

  private normalizeSolarMetricKey(rawKey: string): string {
    // Transform Renogy to specs/Victron paths
    // Strip controller prefix if present
    if (rawKey.startsWith('controller.')) {
      return rawKey.slice('controller.'.length);
    }

    switch (rawKey) {
      // Transform Renogy to specs/Victron paths
      case 'solar.power':
        return 'panelPower';
      case 'solar.voltage':
        return 'panelVoltage';
      case 'solar.current':
        return 'panelCurrent';
      case 'solar.temperature':
        return 'panelTemperature';
      case 'charge.status':
        return 'controllerMode';
      default:
        return rawKey;
    }
  }

  private trackDiscoveredSolar(id: string): void {
    const ids = this.discoveredSolarIds();
    if (ids.includes(id)) return;
    this.discoveredSolarIds.set([...ids, id].sort());
  }

  private applyChargerValue(charger: SolarChargerSnapshot, key: string, value: unknown, state: TState | null, path: string): boolean {
    switch (key) {
      case 'name': return setValue(charger, 'name', this.toStringValue(value));
      case 'location': return setValue(charger, 'location', this.toStringValue(value));
      case 'associatedBus': return setValue(charger, 'associatedBus', this.toStringValue(value));
      case 'voltage': {
        const nextValue = toNumber(this.units, value, 'V');
        const stateChanged = !Object.is(charger.voltageState ?? null, state ?? null);
        if (Object.is(charger.voltage, nextValue) && !stateChanged) return false;
        charger.voltage = nextValue;
        charger.voltageState = state;
        return true;
      }
      case 'current': {
        const nextValue = toNumber(this.units, value, 'A');
        const stateChanged = !Object.is(charger.currentState ?? null, state ?? null);
        if (Object.is(charger.current, nextValue) && !stateChanged) return false;
        charger.current = nextValue;
        charger.currentState = state;
        return true;
      }
      case 'power': return this.setPowerPathValue(charger, 'rawBatteryPower', value);
      case 'temperature': {
        const nextValue = toNumber(this.units, value, 'K');
        const stateChanged = !Object.is(charger.temperatureState ?? null, state ?? null);
        charger.temperaturePath = path;
        if (Object.is(charger.temperature, nextValue) && !stateChanged) return false;
        charger.temperature = nextValue;
        charger.temperatureState = state;
        return true;
      }
      case 'chargingAlgorithm': return setValue(charger, 'chargingAlgorithm', this.toStringValue(value));
      case 'chargerRole': return setValue(charger, 'chargerRole', this.toStringValue(value));
      case 'chargingMode': return setValue(charger, 'chargingMode', this.toStringValue(value));
      case 'setpointVoltage': return setValue(charger, 'setpointVoltage', toNumber(this.units, value, 'V'));
      case 'setpointCurrent': return setValue(charger, 'setpointCurrent', toNumber(this.units, value, 'A'));
      case 'controllerMode': return setValue(charger, 'controllerMode', this.toStringValue(value));
      case 'panelVoltage': {
        const nextValue = toNumber(this.units, value, 'V');
        const stateChanged = !Object.is(charger.panelVoltageState ?? null, state ?? null);
        if (Object.is(charger.panelVoltage, nextValue) && !stateChanged) return false;
        charger.panelVoltage = nextValue;
        charger.panelVoltageState = state;
        return true;
      }
      case 'panelCurrent': {
        const nextValue = toNumber(this.units, value, 'A');
        const stateChanged = !Object.is(charger.panelCurrentState ?? null, state ?? null);
        if (Object.is(charger.panelCurrent, nextValue) && !stateChanged) return false;
        charger.panelCurrent = nextValue;
        charger.panelCurrentState = state;
        return true;
      }
      case 'panelPower': {
        const nextValue = toNumber(this.units, value, 'W');
        const stateChanged = !Object.is(charger.panelPowerState ?? null, state ?? null);
        if (Object.is(charger.rawPanelPower, nextValue) && !stateChanged) return false;
        charger.rawPanelPower = nextValue;
        charger.panelPowerState = state;
        return true;
      }
      case 'yieldToday': return setValue(charger, 'yieldToday', toNumber(this.units, value, 'kWh'));
      case 'yieldYesterday': return setValue(charger, 'yieldYesterday', toNumber(this.units, value, 'kWh'));
      case 'panelTemperature': {
        const nextValue = toNumber(this.units, value, 'K');
        const stateChanged = !Object.is(charger.panelTemperatureState ?? null, state ?? null);
        charger.panelTemperaturePath = path;
        if (Object.is(charger.panelTemperature, nextValue) && !stateChanged) return false;
        charger.panelTemperature = nextValue;
        charger.panelTemperatureState = state;
        return true;
      }
      case 'load':
      case 'loadState':
      case 'load.state':
        return setValue(charger, 'load', value as string | number | boolean | null);
      case 'loadCurrent': {
        const nextValue = toNumber(this.units, value, 'A');
        const stateChanged = !Object.is(charger.loadCurrentState ?? null, state ?? null);
        if (Object.is(charger.loadCurrent, nextValue) && !stateChanged) return false;
        charger.loadCurrent = nextValue;
        charger.loadCurrentState = state;
        return true;
      }
      default:
        return false;
    }
  }

  private setPowerPathValue(charger: SolarChargerSnapshot, key: 'rawBatteryPower' | 'rawPanelPower', value: unknown): boolean {
    const parsedValue = toNumber(this.units, value, 'W');
    return setValue(charger, key, parsedValue);
  }

  private resolvePowerValue(pathPower: number | null | undefined, voltage: number | null | undefined, current: number | null | undefined): number | undefined {
    if (pathPower != null) {
      return pathPower;
    }

    if (voltage != null && current != null) {
      return voltage * current;
    }

    return undefined;
  }

  private buildRenderSnapshot(): SolarRenderSnapshot | null {
    const widgetColors = this.widgetColors();
    if (!widgetColors) return null;

    return {
      solarUnits: this.visibleSolarUnits(),
      displayModels: this.displayModels(),
      widgetColors
    };
  }

  private render(snapshot: SolarRenderSnapshot): void {
    if (!this.layer || !this.svg) return;

    const compact = this.isCompactCardMode();
    // Compact mode is wired, but solar intentionally reuses the full-card geometry until a dedicated layout exists.
    const layout = compact ? ELECTRICAL_DIRECT_CARD_FULL_LAYOUT : ELECTRICAL_DIRECT_CARD_FULL_LAYOUT;
    // With nothing to show, draw one all-'--' card so the widget keeps its shape behind the
    // empty-state message instead of collapsing to a bare panel and a sentence.
    const isPlaceholder = snapshot.solarUnits.length === 0;
    const cards = isPlaceholder
      ? [{
          key: WidgetSolarChargerComponent.PLACEHOLDER_KEY,
          model: WidgetSolarChargerComponent.placeholderDisplayModel(),
          y: 0
        }]
      : snapshot.solarUnits.map((solar, index) => ({
          key: solar.deviceKey ?? solar.id,
          model: snapshot.displayModels[solar.deviceKey ?? solar.id],
          y: index * (WidgetSolarChargerComponent.CARD_HEIGHT + WidgetSolarChargerComponent.CARD_GAP)
        }));

    const contentHeight = cards.length
      ? cards[cards.length - 1].y + WidgetSolarChargerComponent.CARD_HEIGHT
      : WidgetSolarChargerComponent.CARD_HEIGHT;

    this.svg.attr('viewBox', `0 0 ${WidgetSolarChargerComponent.VIEWBOX_WIDTH} ${contentHeight}`);

    const selection = this.layer
      .selectAll<SVGGElement, { key: string; model: SolarChargerDisplayModel; y: number }>('g.solar-card')
      .data(cards, item => item.key);

    const enter = selection.enter().append('g').attr('class', 'solar-card');
    enter.append('text').attr('class', 'solar-charger-title');
    const chargerCurrent = enter.append('text').attr('class', 'solar-charger-current');
    chargerCurrent.append('tspan').attr('class', 'current-metric-value');
    chargerCurrent.append('tspan').attr('class', 'current-metric-unit');

    enter.append('text').attr('class', 'solar-charger');
    enter.append('text').attr('class', 'solar-charger-meta');
    enter.append('text').attr('class', 'solar-relay-label');
    enter.append('text').attr('class', 'solar-relay-values');
    enter.append('text').attr('class', 'solar-panel-values');
    enter.append('text').attr('class', 'solar-yield-label');
    enter.append('text').attr('class', 'solar-yield-today');
    enter.append('text').attr('class', 'solar-yield-yesterday');

    const solarPanelIconEnter = enter.append('g')
      .attr('class', 'solar-panel-icon')
      .attr('transform', `translate(${WidgetSolarChargerComponent.SOLAR_PANEL_X}, ${WidgetSolarChargerComponent.SOLAR_PANEL_Y})`);

    // Background layer
    solarPanelIconEnter.append('use')
      .attr('class', 'solar-panel-bg')
      .attr('href', 'assets/svg/symbols.svg#solar-panel-cells')
      .attr('x', 0)
      .attr('y', 0)
      .attr('width', WidgetSolarChargerComponent.SOLAR_PANEL_WIDTH)
      .attr('height', WidgetSolarChargerComponent.SOLAR_PANEL_HEIGHT);

    // Progress layer with clip path
    const progressGroup = solarPanelIconEnter.append('g').attr('class', 'solar-panel-progress');
    progressGroup.append('defs')
      .append('clipPath')
      .attr('clipPathUnits', 'objectBoundingBox')
      .attr('id', item => `solar-panel-clip-${this.id()}-${item.key}`)
      .append('rect')
      .attr('x', 0)
      .attr('y', 0)
      .attr('height', 1)
      .attr('width', 0);

    progressGroup.append('use')
      .attr('class', 'solar-panel-colored')
      .attr('href', 'assets/svg/symbols.svg#solar-panel-cells')
      .attr('x', 0)
      .attr('y', 0)
      .attr('width', WidgetSolarChargerComponent.SOLAR_PANEL_WIDTH)
      .attr('height', WidgetSolarChargerComponent.SOLAR_PANEL_HEIGHT)
      .attr('clip-path', item => `url(#solar-panel-clip-${this.id()}-${item.key})`);

    const panelPowerText = enter.append('text').attr('class', 'solar-panel-power');
    panelPowerText.append('tspan').attr('class', 'solar-panel-power-value');
    panelPowerText.append('tspan').attr('class', 'solar-panel-power-unit');

    const merged = enter.merge(selection as Selection<SVGGElement, { key: string; model: SolarChargerDisplayModel; y: number }, SVGGElement, unknown>);

    merged.attr('transform', item => `translate(0, ${item.y})`);
    merged.attr('opacity', isPlaceholder ? ELECTRICAL_NO_DATA_OPACITY : null);

    if (snapshot.solarUnits.length > 1) {
      merged.select('text.solar-charger-title')
        .attr('x', layout.titleX)
        .attr('y', layout.titleY)
        .attr('font-size', layout.titleFontSize)
        .attr('fill', 'var(--skip-contrast-dim-color)')
        .text(item => snapshot.displayModels[item.key]?.titleText ?? this.displayName(item.model));
    } else {
      merged.select('text.solar-charger-title').text('');
    }

    merged.select('text.solar-charger-current')
      .attr('x', layout.lineOneX)
      .attr('y', layout.lineOneY)
      .attr('font-size', layout.lineOneFontSize)
      .attr('fill', item => item.model.chargerCurrentTextColor);

    merged.select('tspan.current-metric-value')
      .text(item => item.model.chargerSectionCurrent);

    merged.select('tspan.current-metric-unit')
      .attr('dx', 1)
      .attr('font-size', 12)
      .attr('fill', 'var(--skip-contrast-color)')
      .text('A');

    merged.select('text.solar-charger')
      .attr('x', 5)
      .attr('y', 40)
      .attr('fill', 'var(--skip-contrast-color)')
      .attr('font-size', 8)
      .attr('opacity', 0.8)
      .text(item => item.model.chargerMode);

    merged.select('text.solar-charger-meta')
      .attr('x', layout.metaLeftX)
      .attr('y', 48)
      .attr('font-size', layout.metaFontSize)
      .attr('opacity', 0.8)
      .attr('fill', item => item.model.chargerMetaTextColor)
      .text(item => item.model.chargerSectionMetadata);

    merged.select('text.solar-relay-label')
      .attr('x', 5)
      .attr('y', 73)
      .attr('font-size', 10)
      .attr('fill', 'var(--skip-contrast-color)')
      .text(item => item.model.relaySectionVisible ? 'Load Output' : '');

    merged.select('text.solar-relay-values')
      .attr('x', 10)
      .attr('y', 83)
      .attr('font-size', layout.lineTwoFontSize)
      .attr('fill', item => item.model.relayValuesTextColor)
      .attr('opacity', item => item.model.relaySectionVisible ? 0.8 : 0)
      .text(item => item.model.relaySectionText);

    merged.select('g.solar-panel-icon')
      .attr('transform', `translate(${WidgetSolarChargerComponent.SOLAR_PANEL_X}, ${WidgetSolarChargerComponent.SOLAR_PANEL_Y})`);

    merged.select('use.solar-panel-bg')
      .attr('color', 'var(--skip-contrast-dimmer-color)');

    merged.select('g.solar-panel-progress')
      .each((item, index, nodes) => {
        const progressGroup = select(nodes[index]);
        progressGroup.select('rect')
          .attr('x', 0)
          .attr('y', 0)
          .attr('height', 1)
          .attr('width', Math.max(0, Math.min(1, item.model.gaugeProgress)));

        this.debugSolarLayout(item.key, item.model.gaugeProgress);
      });

    merged.select('use.solar-panel-colored')
      .attr('color', item => item.model.panelPowerColor);

    merged.select('text.solar-panel-power')
      .attr('x', 137.5)
      .attr('y', layout.primaryY)
      .attr('text-anchor', 'middle')
      .attr('font-size', layout.primaryFontSize)
      .attr('font-weight', layout.primaryFontWeight)
      .attr('filter', item => item.model.panelPowerGlowEnabled ? `url(#${this.glowFilterId})` : null)
      .attr('fill', 'var(--skip-contrast-color)');

    merged.select('tspan.solar-panel-power-value')
      .text(item => item.model.panelPowerText);

    merged.select('tspan.solar-panel-power-unit')
      .attr('dx', item => item.model.panelPowerUnitText ? 1 : 0)
      .attr('font-size', 20)
      .attr('font-weight', 500)
      .attr('fill', 'var(--skip-contrast-color)')
      .attr('opacity', item => item.model.panelPowerUnitText ? 1 : 0)
      .text(item => item.model.panelPowerUnitText);

    merged.select('text.solar-panel-values')
      .attr('x', 137.5)
      .attr('y', 60)
      .attr('text-anchor', 'middle')
      .attr('font-size', 10)
      .attr('font-weight', 500)
      .attr('opacity', 0.8)
      .attr('filter', item => item.model.panelValuesGlowEnabled ? `url(#${this.glowFilterId})` : null)
      .attr('fill', item => item.model.panelValuesTextColor)
      .text(item => item.model.gaugeSectionText)
      .raise();

    merged.select('text.solar-yield-label')
      .attr('x', 104)
      .attr('y', 88)
      .attr('text-anchor', 'middle')
      .attr('font-size', 8)
      .attr('fill', 'var(--skip-contrast-dim-color)')
      .attr('opacity', 0.8)
      .text('Yield (kWh):');

    merged.select('text.solar-yield-today')
      .attr('x', 130)
      .attr('y', 88)
      .attr('text-anchor', 'start')
      .attr('font-size', 8)
      .attr('fill', 'var(--skip-contrast-dim-color)')
      .attr('opacity', 0.8)
      .text(item => item.model.yieldTodayText);

    merged.select('text.solar-yield-yesterday')
      .attr('x', 130)
      .attr('y', 97.5)
      .attr('text-anchor', 'start')
      .attr('font-size', 8)
      .attr('fill', 'var(--skip-contrast-dim-color)')
      .attr('opacity', 0.8)
      .text(item => item.model.yieldYesterdayText);

    selection.exit().remove();
  }

  private displayName(solar: SolarChargerSnapshot): string {
    return solar.name?.trim() || solar.id;
  }

  private resolveTitleText(solar: SolarChargerSnapshot): string {
    return solar.name || `Solar ${solar.id}`;
  }

  private isRelayActive(value: string | number | boolean | null | undefined): boolean {
    if (value == null) return false;
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value > 0;

    const normalized = value.trim().toLowerCase();
    if (!normalized) return false;
    if (normalized === 'off' || normalized === 'false' || normalized === '0') return false;
    return true;
  }

  private toStringValue(value: unknown): string | null {
    if (typeof value === 'string') return value;
    if (value == null) return null;
    return `${value}`;
  }

  /**
   * Text of the charger mode line. Prefers controllerMode (off/idle/direct/PWM/MPPT)
   * and falls back to chargingMode (bulk/float/...), which is the only one some
   * sources publish (e.g. Victron chargers over BLE). With neither path the line
   * stays empty rather than showing a bare " mode".
   */
  private formatChargerMode(solar: SolarChargerSnapshot): string {
    const mode = [solar.controllerMode, solar.chargingMode]
      .map(value => (typeof value === 'string' ? value.trim() : ''))
      .find(value => value.length > 0);
    if (!mode) return '';
    return `${mode.charAt(0).toUpperCase() + mode.slice(1)} mode`;
  }

  private formatVoltage(value: number | null | undefined): string {
    if (value === null) return '--';
    if (value === undefined) return '';
    return `${value.toFixed(1)}V`;
  }

  private formatCurrent(value: number | null | undefined): string {
    if (value === null) return '--';
    if (value === undefined) return '';
    return `${value.toFixed(1)}`;
  }

  private formatTemperature(value: number | null | undefined, path: string | undefined): string {
    if (value === null) return '--';
    if (value === undefined) return '';
    const measure = this.units.resolvePathMeasure(path ?? '');
    const converted = this.units.convertToUnit(measure, value);
    if (converted == null || !Number.isFinite(converted)) return '--';
    return `${converted.toFixed(1)} ${this.units.getUnitDisplaySymbol(measure)}`;
  }

  private formatRelayState(value: string | number | boolean | null | undefined): string {
    if (value === null) return '--';
    if (value === undefined) return '';
    if (typeof value === 'boolean') return value ? 'On' : 'Off';
    if (typeof value === 'number') return value > 0 ? 'On' : 'Off';
    return value;
  }

  private formatPowerAuto(value: number | null | undefined): { value: string; unit: string } {
    if (value === null) return { value: '--', unit: '' };
    if (value === undefined) return { value: '', unit: '' };
    const absValue = Math.abs(value);
    if (absValue >= 1000) {
      return { value: (value / 1000).toFixed(2), unit: 'kW' };
    }
    return { value: value.toFixed(0), unit: 'W' };
  }

  private formatEnergyYield(value: number | null | undefined): string {
    if (value === null) return '--';
    if (value === undefined) return '';
    return `${value.toFixed(2)}`;
  }

  private debugSolarLayout(id: string, gaugeProgress: number): void {
    const debugEnabled = typeof window !== 'undefined' && (window as unknown as { __SKIP_DEBUG_SOLAR_LAYOUT?: boolean }).__SKIP_DEBUG_SOLAR_LAYOUT === true;
    if (!debugEnabled) return;

    // Optional troubleshooting hook: enable in devtools with window.__SKIP_DEBUG_SOLAR_LAYOUT = true
    console.debug('[solar-layout]', {
      id,
      gaugeProgress,
      panelX: WidgetSolarChargerComponent.SOLAR_PANEL_X,
      panelY: WidgetSolarChargerComponent.SOLAR_PANEL_Y,
      panelWidth: WidgetSolarChargerComponent.SOLAR_PANEL_WIDTH,
      panelHeight: WidgetSolarChargerComponent.SOLAR_PANEL_HEIGHT,
      clippedWidth: WidgetSolarChargerComponent.SOLAR_PANEL_WIDTH * gaugeProgress
    });
  }

}
