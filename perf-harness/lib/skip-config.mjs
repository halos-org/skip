/*
 * Builders for the Skip boot config. Skip (unlike upstream Kip) always persists
 * app/theme/dashboards config on the server's applicationData — localStorage holds
 * only the per-device connection config ('skip.connectionConfig'). So the harness
 * seeds one localStorage key and hands the mock server a full IConfig document to
 * answer the applicationData GET with. Shapes are taken verbatim from
 * src/default-config/* and the widget registry.
 *
 * Three distinct version spaces (all from src/app/core/constants/config-versions.const.ts):
 *  - applicationData URL path segment 11 (REMOTE_CONFIG_FILE_VERSION)
 *  - app.configVersion 25 (LATEST_APP_CONFIG_VERSION)
 *  - connectionConfig.configVersion 13 (CONNECTION_CONFIG_VERSION)
 */
export const SELF_URN = 'vessels.urn:mrn:signalk:uuid:11111111-1111-4111-8111-111111111111';

const DEFAULT_NOTIF = {
  disableNotifications: false, menuGrouping: true,
  security: { disableSecurity: true },
  devices: { disableDevices: false, showNormalState: false, showNominalState: false },
  sound: { disableSound: false, muteNormal: true, muteNominal: true, muteWarn: true,
    muteAlert: false, muteAlarm: false, muteEmergency: false },
};

export function appConfig(extra = {}) {
  // configVersion at LATEST (25): a genuine current config, so the boot skips
  // ConfigurationUpgradeService's migration toast/reload entirely inside the
  // measurement window. Bump this in lockstep with LATEST_APP_CONFIG_VERSION, or
  // the boot triggers an upgrade+reload and the boot-assert fails.
  return {
    configVersion: 25, autoNightMode: false, redNightMode: false, nightModeBrightness: 0.27,
    widgetHistoryDisabled: false,
    notificationConfig: DEFAULT_NOTIF, browserTabTitle: 'Skip', ...extra,
  };
}

export function connectionConfig(subscribeAll = false) {
  return {
    configVersion: 13, kipUUID: '00000000-0000-4000-8000-000000000001',
    signalKUrl: '__ORIGIN__', // replaced with the served origin at inject time
    proxyEnabled: false, signalKSubscribeAll: subscribeAll,
    sharedConfigName: 'default',
    isRemoteControl: false, instanceName: '',
  };
}

// --- widget factories (gridstack node wrapping widget-host2 + widgetProperties) ---
let seq = 0;
const uid = (p) => `${p}-0000-0000-0000-${String(++seq).padStart(12, '0')}`;

function node(w, h, x, y, widgetProperties) {
  const id = widgetProperties.uuid;
  return { x, y, w, h, id, selector: 'widget-host2', input: { widgetProperties } };
}

export function numericWidget({ path = 'self.navigation.speedOverGround', unit = 'knots', updateInterval = 500, miniChart = false, displayName = 'N', w = 4, h = 6, numDecimal = 1, ignoreZones = false } = {}) {
  const uuid = uid('num');
  return (x, y) => node(w, h, x, y, {
    type: 'widget-numeric', uuid,
    config: {
      displayName, filterSelfPaths: true, updateInterval,
      paths: { numericPath: { description: 'Numeric Data', path, source: 'default', pathType: 'number', isPathConfigurable: true, convertUnitTo: unit } },
      numDecimal, showMiniChart: miniChart, color: 'blue', enableTimeout: false, dataTimeout: 5, ignoreZones,
      siVersion: 22,
    },
  });
}

// Gauge `scale` bounds are SI, as stored since config v22.
export function steelGaugeWidget({ path = 'self.navigation.speedOverGround', unit = 'unitless', updateInterval = 500, displayName = 'Gauge', scale = { lower: 0, upper: 100 }, w = 4, h = 8, ignoreZones = true } = {}) {
  const uuid = uid('steel');
  return (x, y) => node(w, h, x, y, {
    type: 'widget-gauge-steel', uuid,
    config: {
      displayName, filterSelfPaths: true, updateInterval,
      paths: { gaugePath: { description: 'Numeric Data', path, source: 'default', pathType: 'number', isPathConfigurable: true, convertUnitTo: unit } },
      displayScale: { type: 'linear', ...scale },
      gauge: { type: 'steel', subType: 'radial', backgroundColor: 'carbon', faceColor: 'anthracite', radialSize: 'full', rotateFace: false, digitalMeter: false },
      numDecimal: 2, enableTimeout: false, dataTimeout: 5, ignoreZones,
      siVersion: 22,
    },
  });
}

export function simpleLinearWidget({ path = 'self.navigation.speedOverGround', unit = 'unitless', updateInterval = 500, displayName = 'Linear', scale = { lower: 0, upper: 100 }, w = 4, h = 8, ignoreZones = true } = {}) {
  const uuid = uid('linear');
  return (x, y) => node(w, h, x, y, {
    type: 'widget-simple-linear', uuid,
    config: {
      displayName, filterSelfPaths: true, updateInterval,
      paths: { gaugePath: { description: 'Numeric Data', path, source: 'default', pathType: 'number', isPathConfigurable: true, convertUnitTo: unit } },
      displayScale: { type: 'linear', ...scale },
      gauge: { type: 'simpleLinear', unitLabelFormat: 'full' },
      numDecimal: 1, color: 'blue', enableTimeout: false, dataTimeout: 5, ignoreZones,
      siVersion: 22,
    },
  });
}

export function radialGaugeWidget({ path = 'self.navigation.speedOverGround', unit = 'knots', updateInterval = 500 } = {}) {
  const uuid = uid('rad');
  return (x, y) => node(4, 6, x, y, {
    type: 'widget-gauge-ng-radial', uuid,
    config: {
      displayName: 'G', filterSelfPaths: true, updateInterval,
      paths: { gaugePath: { description: 'Gauge', path, source: 'default', pathType: 'number', isPathConfigurable: true, convertUnitTo: unit } },
      gauge: { type: 'ngRadial', subType: 'measuring' },
      // 0-30 kn, in m/s.
      displayScale: { lower: 0, upper: 30 * 1852 / 3600, type: 'linear' }, numInt: 2, numDecimal: 1,
      color: 'blue', enableTimeout: false, dataTimeout: 5, siVersion: 22,
    },
  });
}

export function aisRadarWidget() {
  const uuid = uid('ais');
  return (x, y) => node(12, 12, x, y, {
    type: 'widget-ais-radar', uuid,
    config: {
      filterSelfPaths: false, enableTimeout: false, dataTimeout: 5, color: 'grey',
      ais: {
        filters: { anchoredMoored: false, noCollisionRisk: false, allAton: false, allButSar: false, allVessels: false, vesselTypes: [] },
        viewMode: 'course-up', rangeRings: [1852, 5556, 11112, 22224, 44448, 88896], rangeIndex: '3',
        showCogVectors: true, cogVectorsSeconds: 600, showLostTargets: true, showUnconfirmedTargets: true, showSelf: true,
      },
      siVersion: 21,
    },
  });
}

/**
 * Wind Steer factory. The widget deep-merges its DEFAULT_CONFIG under this, so only the display
 * options are pinned here; every path keeps its default Signal K path.
 */
export function windsteerWidget({ w = 24, h = 24, compassModeEnabled = true, polarOverlayEnable = false, liftHeaderEnable } = {}) {
  const uuid = uid('windsteer');
  return (x, y) => node(w, h, x, y, {
    type: 'widget-wind-steer', uuid,
    config: {
      compassModeEnabled, windSectorEnable: false, closeHauledLineEnable: true, closeHauledLineAngle: Math.PI / 4,
      waypointEnable: true, courseOverGroundEnable: true, driftEnable: true,
      awsEnable: true, twsEnable: true, twaEnable: true, rudderEnable: true,
      polarOverlayEnable, updateInterval: 500, enableTimeout: false, siVersion: 20,
      // Left out unless set, so a saved config that predates the option is what the default run seeds.
      ...(liftHeaderEnable === undefined ? {} : { liftHeaderEnable }),
    },
  });
}

/**
 * Switch-panel (widget-boolean-switch) factory. Mirrors the persisted config
 * shape: multiChildCtrls holds the IDynamicControl list, paths holds one
 * IWidgetPath per control keyed by a matching pathID. Each control:
 *   { label, type ('1' switch | '2' button | '3' light), color, value, isNumeric, path }
 * Controls render from multiChildCtrls regardless of live data. Each path carries
 * suppressBootstrapNull so the widget keeps the control's configured on/off value
 * instead of being clobbered by DataService's synchronous bootstrap null (nothing
 * streams these paths here, so without it every control would render OFF).
 */
export function booleanControlWidget({ controls, w = 4, h = 6, displayName = 'Switch Panel', showLabel = true, color = 'contrast' } = {}) {
  const uuid = uid('bool');
  const multiChildCtrls = [];
  const paths = [];
  controls.forEach((c, i) => {
    const pathID = `bctrl-${String(++seq).padStart(4, '0')}`;
    multiChildCtrls.push({
      ctrlLabel: c.label, type: c.type ?? '1', pathID,
      value: c.value ?? false, color: c.color ?? color, isNumeric: c.isNumeric ?? false,
    });
    paths.push({
      description: c.label, path: c.path ?? `self.electrical.switches.bank.0.${i}.state`,
      source: 'default', pathType: 'boolean', isPathConfigurable: true, pathID,
      suppressBootstrapNull: true,
    });
  });
  return (x, y) => node(w, h, x, y, {
    type: 'widget-boolean-switch', uuid,
    config: {
      displayName, showLabel, filterSelfPaths: true, updateInterval: 500, paths,
      enableTimeout: false, dataTimeout: 5, color, zonesOnlyPaths: false,
      putEnable: true, putMomentary: false, multiChildCtrls,
    },
  });
}

/** Lay out widget factories in a grid and wrap them in one dashboard. */
export function buildDashboards(factories, cols = 12) {
  let x = 0, y = 0, rowH = 0;
  const configuration = factories.map((make) => {
    const probe = make(0, 0);
    const w = probe.w, h = probe.h;
    if (x + w > cols) { x = 0; y += rowH; rowH = 0; }
    const n = make(x, y);
    x += w; rowH = Math.max(rowH, h);
    return n;
  });
  return [{ id: uid('dash'), name: 'Perf', icon: 'dashboard-dashboard', configuration }];
}

/**
 * The only localStorage key Skip reads at boot. All other config (app/theme/
 * dashboards) lives server-side — see serverConfigDocument().
 */
export function localStorageBundle({ origin, subscribeAll }) {
  const cc = connectionConfig(subscribeAll);
  cc.signalKUrl = origin;
  return { 'skip.connectionConfig': JSON.stringify(cc) };
}

/**
 * Playwright addInitScript body: sets the boot-time test flag, then seeds the
 * localStorageBundle() keys before the app script runs. Pass the object from
 * localStorageBundle().
 */
export function initScriptContent(bundle) {
  return `window.__SKIP_TEST__=true;` +
    Object.entries(bundle).map(([k, v]) => `localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join('');
}

/** Full IConfig document the mock serves from applicationData/user/skip/<ver>/default. */
export function serverConfigDocument({ dashboards, app = appConfig(), themeName = '' }) {
  return { app, theme: { themeName }, dashboards };
}
