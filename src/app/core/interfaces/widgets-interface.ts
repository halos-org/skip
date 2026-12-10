import { ITheme } from '../services/app-service';
import { TValidSkUnits } from '../services/units.service';
import { TScaleType } from './signalk-interfaces';
import type { IElectricalCardModeConfig } from '../contracts/electrical-topology-card.contract';
import type { FormControl } from '@angular/forms';

/**
 * Ownership: Normalized widget app config interfaces.
 *
 * Keep widget-configuration form and runtime-normalized config object types centralized here
 * to simplify widget creation and maintenance.
 *
 * Do not move shared app/plugin boundary contracts here; keep those in `core/contracts`.
 */


/** Fallback display-update cadence (ms) applied when a widget declares no valid updateInterval. */
export const DEFAULT_WIDGET_UPDATE_INTERVAL_MS = 1000;

/** Minimum user-settable display-update cadence (ms); below this, repaint cost outweighs the benefit. */
export const MIN_UPDATE_INTERVAL_MS = 100;

export enum ControlType {
  toggle = 0,
  push = 1,
  indicator = 2,
}

/** Pixel dimensions of a widget's rendering area. */
export interface IDimensions {
  height: number;
  width: number;
}

/**
 * Allowed path types for Signal K data paths.
 * - 'number'
 * - 'string'
 * - 'boolean'
 * - 'object' (a whole compound leaf, e.g. navigation.position — the widget reads its sub-fields)
 * - 'Date'
 * - null
 */
export type TWidgetPathType = 'number' | 'string' | 'boolean' | 'object' | 'Date' | 'multiple' | null;

/**
 * Skip Dynamic Widgets interface.
 *
 * @export
 * @interface DynamicWidget
 */
export interface DynamicWidget {
  widgetProperties: IWidget;
  theme: ITheme;
  defaultConfig: IWidgetSvcConfig;
}

/**
 * This interface defines possible Widget properties.
 *
 * @export
 * @interface IWidget
 */
export interface IWidget {
  /** The Widget's unique identifier */
  uuid: string;
   /** The Widget's type. Value are defined in widget-list.service */
  type: string;
   /** The Widget's configuration Object */
  config: IWidgetSvcConfig;
  /** Transient flag to auto-open options once when a widget is first created. */
  autoOpenOptionsOnCreate?: boolean;
}

/**
 * Array of Signal K data path configuration.
 *
 * @export
 * @interface IPathArray
 */
export type IPathArray = Record<
  /** Key string use to name/identify the path IWidgetPath object. Used for Observable setup */
  string,
  IWidgetPath
>;

export type BmsBankConnectionMode = 'parallel' | 'series';

export interface BmsBankConfig {
  id: string;
  name: string;
  batteryIds: string[];
  connectionMode: BmsBankConnectionMode;
}

export interface ElectricalGroupConfig {
  id: string;
  name: string;
  memberIds?: string[];
  batteryIds?: string[];
  chargerIds?: string[];
  connectionMode: BmsBankConnectionMode;
}

export interface ElectricalCardModeConfig {
  displayMode?: IElectricalCardModeConfig['displayMode'];
  metrics: IElectricalCardModeConfig['metrics'];
}

export interface ElectricalTrackedDevice {
  id: string;
  source: string;
  key: string;
}

export interface ElectricalFamilyConfig<TOptions = Record<string, never>> {
  trackedDevices?: ElectricalTrackedDevice[];
  groups?: ElectricalGroupConfig[];
  optionsById: Record<string, TOptions>;
  cardMode?: ElectricalCardModeConfig;
}

export interface BmsWidgetConfig {
  trackedDevices?: ElectricalTrackedDevice[];
  groups?: ElectricalGroupConfig[];
  banks: BmsBankConfig[];
  cardMode?: ElectricalCardModeConfig;
}

export interface SolarOptionConfig {
  arrayRatedPowerW: number | null;
}



/** How the Video widget obtains its picture. */
export type TVideoSourceKind = 'url' | 'file' | 'manual' | 'scan' | 'camera';

/** How the `<video>` element fits its frame. */
export type TVideoObjectFit = 'contain' | 'cover' | 'fill';

/**
 * Video widget configuration: which source feeds the player and how it is displayed.
 *
 * Only the `url` source is wired up today; `file` (uploaded to the Signal K server), `manual`
 * (IP camera via the SK Video gateway) and `scan` (auto-discovery) are added in later updates.
 */
/** How the configured source is delivered. 'auto' detects HLS vs file from the URL. */
export type TVideoTransport = 'auto' | 'file' | 'hls' | 'mjpeg' | 'webrtc';

/** Quality-vs-latency preset. */
export type TVideoPreset = 'live' | 'balanced' | 'best';

export interface IVideoWidgetConfig {
  /** Which kind of source feeds the player. */
  sourceKind?: TVideoSourceKind;
  /** Direct URL to a browser-playable video (sourceKind 'url'). For 'webrtc' this is the WHEP endpoint. */
  url?: string | null;
  /** How the source is delivered (default 'auto'). */
  transport?: TVideoTransport;
  /** Quality-vs-latency preset for live streams (default 'balanced'). */
  preset?: TVideoPreset;
  /** Id of a video uploaded to the Signal K server (sourceKind 'file'; not yet wired). */
  fileAssetId?: string | null;
  /** Id of a saved camera served through the sk-video plugin gateway (sourceKind 'camera'). */
  cameraId?: string | null;
  /** Mute audio. Required for the browser to allow autoplay. */
  muted?: boolean;
  /** Start playing as soon as the source is available. */
  autoplay?: boolean;
  /** Loop playback when the source is a file. */
  loop?: boolean;
  /** object-fit applied to the `<video>` element. */
  objectFit?: TVideoObjectFit;
  /** Optional title shown on the video, to tell streams apart when several are on screen. */
  label?: string | null;
  /** Still-capture (snapshot) options. */
  snapshot?: IVideoSnapshotConfig;
}

/** Where a captured snapshot is sent. `signalk` (upload to server) is not wired up yet. */
export type TSnapshotDestination = 'download' | 'share' | 'signalk';

/** Video widget snapshot configuration. */
export interface IVideoSnapshotConfig {
  /** Embed telemetry (time, speed, heading, depth, wind …) in the image EXIF. Default true. */
  embedTelemetry?: boolean;
  /** Embed GPS location in the EXIF (location-privacy switch). Default true. */
  embedLocation?: boolean;
  /** Default destination for the snapshot button. Default 'download'. */
  defaultDestination?: TSnapshotDestination;
}

/**
 * Defines all possible Widget configuration properties.
 *
 * @export
 * @interface IWidgetSvcConfig
 *
 */
export interface IWidgetSvcConfig {
  /** The common display name for display. NOTE: This property can be overwritten by metadata. */
  displayName?: string;
  /** The short display name for display (AWS, DPT, SOG, etc.). NOTE: This property can be overwritten by metadata. */
  shortName?: string;
  /** The long display name for display. NOTE: This property can be overwritten by metadata. */
  longName?: string;
  /** Display widget displayName */
  showLabel?: boolean;
  //timeout?: number;     // NOT IMPLEMENTED:tells the consumer how long it should consider the value valid
  /** This object provides information regarding the recommended type and extent of the scale used for displaying values. NOTE: This property can be overwritten by metadata. */
  displayScale?: {
    /** The lower bound of the scale. This is the minimum value that can be represented on the display. NOTE: This property can be overwritten by metadata. */
    lower?: number | null;
    /** The upper bound of the scale. This is the maximum value that can be represented on the display. NOTE: This property can be overwritten by metadata. */
    upper?: number | null;
    /** The type of scale to use. This can be 'linear', 'logarithmic', 'squareRoot', 'power' or null if no scale is used (Skip only support linear for now). NOTE: This property can be overwritten by metadata. */
    type: TScaleType;
    /** If scale type is 'power', the power value to use of the display scale */
    power?: number;
  }

  /** Radar widget configuration */
  ais?: IAISRadarConfig;

  /** BMS widget configuration */
  bms?: BmsWidgetConfig;

  /** Solar charger widget configuration */
  solarCharger?: ElectricalFamilyConfig<SolarOptionConfig>;

  /** Charger widget configuration */
  charger?: ElectricalFamilyConfig;

  /** Inverter widget configuration */
  inverter?: ElectricalFamilyConfig;

  /** Alternator widget configuration */
  alternator?: ElectricalFamilyConfig;

  /** AC widget configuration */
  ac?: ElectricalFamilyConfig;

  /** Color from Skip selection tool to use as main display color */
  color?: string;
  /** Color from Skip selection tool to use as background color */
  bgColor?: string;
  /** Don't apply any display color */
  noColor?: boolean;
  /** Don't apply any background color */
  noBgColor?: boolean;

  /**
   * Enables data stream to emit null values (permitting Widgets to reset) after a given timeout smoothingPeriod. See dataTimeout.
   * When several sources feed the same path, a timeout blanks the widget only once every source has gone silent; while any source is still live the reading is kept.
   */
  enableTimeout?: boolean;
  /**
   * Inert: no longer read at runtime. The stale-data TTL is 5s, or two sample periods when the
   * sample period is at least 5s. Whether a widget applies it is the enableTimeout flag.
   * Retained on stored configs to avoid a config-shape change.
   */
  dataTimeout?: number;
  /**
   * The widget's display-update cadence, in milliseconds. This throttles how often the widget
   * re-emits and repaints (an RxJS output sample of the live stream) to bound change-detection
   * work — it does not affect how often Signal K sends data. One value applies to every path the
   * widget observes. Absent, non-finite, or non-positive falls back to 1000 ms.
   */
  updateInterval?: number;
  /** Used by multiple Widget: number of fixed decimal places to display */
  numDecimal?: number;
  /** Used by multiple Widget: number of fixed Integer places to display */
  numInt?: number;
  /** Display the mini graph or not flag */
  showMiniChart?: boolean;

  /** The widget's path configuration property used for Observable setup. This property can be either contain an object with one key:string per path with it's value as a IWidgetPath object, or an Array of IWidgetPaths. Array is used by multi-control widgets where key:strings Objects are not appropriate. The Key:string Object should be used for typical widgets. */
  paths?: IPathArray | IWidgetPath[];
  /** Set to True to limit all Widget's data paths selection of the configuration UI Paths panel to Self. ie. the user's vessel. Value of True will prevent listing of all Signal K known paths that come from buoy, towers, other vessels, etc. Else all Signal K know data will be listed for selection. Should be set to True unless you need non-self data paths such as monitoring remote vessels, etc. */
  filterSelfPaths?: boolean;
  /**
   * Controls automatic historical series generation (Skip plugin series data capture and storage) for this widget.
   *
   * - When set to `false`, Dashboard history sync excludes this widget from automatic path-based series generation.
   * - When `true` or `undefined`, Dashboard history sync includes eligible numeric paths from this widget.
   *
   * @example
   * ```typescript
   * const cfg: IWidgetSvcConfig = {
   *   supportAutomaticHistoricalSeries: false,
   *   updateInterval: 1000,
   *   paths: {
   *     numericPath: {
   *       description: 'Speed',
   *       path: 'navigation.speedOverGround',
   *       source: null,
   *       pathType: 'number',
   *       isPathConfigurable: true
   *     }
   *   }
   * };
   * ```
   */
  supportAutomaticHistoricalSeries?: boolean;

  /** Array of sub/child component setting */
  multiChildCtrls?: IDynamicControl[];

  /** Gauge type widget property bag */
  gauge?: {
    /** Optional. Gauge component type */
    type: string;
    /** Optional. Gauge subType or layout preset options */
    subType?: string;
    /** Optional. Should gauge ticks be enabled */
    enableTicks?: boolean;
    /** Optional. Should gauge show a progress bar */
    enableProgressbar?: boolean;
    /** Optional. Should gauge show a needle indicator */
    enableNeedle?: boolean;
    /** Optional. Units formatting rule name */
    unitLabelFormat?: string;
    /** Optional. Used ny ngGauge when in compass mode */
    compassUseNumbers?: boolean;
    /** Optional. Used ny ngGauge to show/hide value box */
    showValueBox?: boolean;
    /** Optional. Used by GaugeSteel to set face style */
    backgroundColor?: string;
    /** Optional. Used by GaugeSteel to set face style */
    faceColor?: string;
    /** Optional. Angle (1-360) the progress bar should start. 360 is same as 0 degrees */
    scaleStart?: number;
    /** Optional. Used by GaugeSteel to set radial faceplate size */
    radialSize?: string;
    /** Optional. Used by GaugeSteel to set faceplate rotation */
    rotateFace?: boolean;
    /** Optional. Used by the steel compass to print the degree scale on the card */
    degreeScale?: boolean;

    /** Optional. GaugeSteel digital or bar */
    digitalMeter?: boolean;
    /** Optional. Width of gauge highlights */
    highlightsWidth?: number;
    /** Optional. Used by ngRadial to set bar start position */
    barStartPosition?: "left" | "right" | "middle";
    /** Optional. Used by Horizon steelgauge to show or hide the frame */
    noFrameVisible?: boolean;
    /** Optional. Invert the pitch path data */
    invertPitch?: boolean;
    /** Optional. Invert the roll path data */
    invertRoll?: boolean;
    /** Optional. Invert the angle path data */
    invertAngle?: boolean;
    /** Optional. Show the side label on the gauge */
    sideLabel?: boolean;
    /** Optional. Used by Sea Horizon: heel angle (rad) where the scale turns from nominal to caution */
    heelCautionAngle?: number;
    /** Optional. Used by Sea Horizon: heel angle (rad) where the scale turns to alarm, and where the red limit index sits */
    heelAlarmAngle?: number;
    /** Optional. Used by Sea Horizon: smoothing time constant in seconds applied to attitude samples. 0 disables it */
    damping?: number;
  }
  /** Used by numeric data Widget: Display minimum registered value since started */
  showMin?: boolean;
  /** Used by numeric data Widget: Display maximum registered value since started */
  showMax?: boolean;

  /** Used by Widgets that support zones: Indicates if SK metadata zones should be applied or not */
  ignoreZones?: boolean;
  /** Used by Widgets that support zones: If true, only paths that have at least one zones array item defined in SK metadata will be listed for selection */
  zonesOnlyPaths?: boolean;
  /** Option for widget that supports Signal K PUT command */
  putEnable?: boolean;
  /** Option for widget that supports Signal K PUT command */
  putMomentary?: boolean;
  /** Option for widget that supports Signal K PUT command */
  putMomentaryValue?: boolean;

  /** Used by date Widget: configurable display format of the date/time value */
  dateFormat?: string;
  /** Used by date Widget: Time zone value to apply to the data/time value */
  dateTimezone?: string;

  /** Used by wind Widget: when true the compass dial rotates in relation to the vessel heading and all widget data is adjusted accordingly. If false the compass dial remains fixed and data is not adjusted */
  compassModeEnabled?: boolean;
  /** Used by wind Widgets: show the wind shifts (fading traces on the Wind Steer, sectors on the Race Steer) */
  windSectorEnable?: boolean;
  /** Used by wind Widgets: how long the wind shifts are kept, s (the traces fade out over it) */
  windSectorWindowSeconds?: number;
  /** Used by wind Widget: show the close-hauled lines, the headings at the close-hauled angle either side of the true wind */
  closeHauledLineEnable?: boolean;
  /** Used by wind Widget: the close-hauled angle off the true wind, rad; the fixed angle when the polar gives none */
  closeHauledLineAngle?: number;
  /** Used by wind Widget: take the close-hauled angle from the active polar's beat angle for the present TWS */
  closeHauledAngleFromPolar?: boolean;
  /** Used by wind Widget: show the run lines, the headings at the active polar's run angle either side of the true wind */
  runLineEnable?: boolean;
  /** Used by wind Widget: enable/disable Waypoint UI feature */
  waypointEnable?: boolean;
  /** Used by wind Widget: enable/disable COG UI feature */
  courseOverGroundEnable?: boolean;
  /** Used by wind Widget: enable/disable current UI feature */
  driftEnable?: boolean;
  /** Used by wind Widget: show the lift/header readout, the wind shift on the windShift path signed by the tack */
  liftHeaderEnable?: boolean;
  /** Used by Wind Trends widget: which wind the graph shows. 'true' pairs the direction slot's
   *  chosen north reference with true wind speed; 'apparent' graphs the bow-relative apparent angle
   *  against apparent wind speed, and the north reference does not apply. */
  windReference?: 'true' | 'apparent';
  /** Used by wind Widget: enable/disable Apparent Wind Speed UI feature */
  awsEnable?: boolean;
  /** Used by wind Widget: enable/disable True Wind Speed UI feature */
  twsEnable?: boolean;
  /** Used by wind Widget: enable/disable True Wind Angle UI indicator feature */
  twaEnable?: boolean;
  /** Used by wind Widget: enable/disable sailSetup UI feature */
  sailSetupEnable?: boolean;
  /** Used by wind Widget: enable/disable rudder-angle bar UI feature */
  rudderEnable?: boolean;
  /** Used by wind Widget: flip the rudder-angle bar so it grows toward the side the boat turns */
  invertRudder?: boolean;
  /** Used by wind Widget: draw the active polar's curve (or, with a waypoint in compass mode, its VMC curve) on the dial */
  polarOverlayEnable?: boolean;

  /** Used by autopilot Widget to configure autopilot settings */
  autopilot?: IAutopilotConfig,

  /** Used by historical data Widget: Set the data conversion format. */
  convertUnitTo?: string | null;

  /** Used to select a group for the convertUnitTo conversion. */
  convertUnitToGroup?: string;

  /** Data-graph widget option: Path for the series */
  datachartPath?: string | null,
  /** Data-graph widget option: Source for the series */
  datachartSource?: string | null,
  /** Data-graph widget option: how radian angles are displayed - 'signed' (-180..180) or 'direction' (0..360). Null/undefined uses the path default. */
  datachartAngleRange?: 'signed' | 'direction' | null,
  /** Specifies which average data points property the graph series will be built with. Values can be: avg, sma, ema, ema */
  datasetAverageArray?: string;
  /** Display graph series as data points */
  showDataPoints?: boolean;
  /** Used by the data-graph & wind-trends graph Widget to set datapoint configuration */
  timeScale?: string;
  /** Used by the data-graph & wind-trends graph Widget to set period configuration */
  period?: number;
  /** Specifies if the graph should track against the average series instead of the value (default setting) */
  trackAgainstAverage?: boolean;
  /** Specifies which average data points property (1=avg, 2=ema or 3=dema) the graph series will be built with */
  showAverageData?: boolean;
  /** Display graph series minimum value line */
  showDatasetMinimumValueLine?: boolean;
  /** Display graph series maximum value line */
  showDatasetMaximumValueLine?: boolean;
  /** Display graph series average value line */
  showDatasetAverageValueLine?: boolean;
  /** Display graph series angle average value line */
  showDatasetAngleAverageValueLine?: boolean;
  /** Used by historical data Widget */
  animateGraph?: boolean;
  /** Display graph time (x axis) scale */
  showTimeScale?: boolean;
  /** Display graph y scale */
  showYScale?: boolean;
  /** Graph y scale suggested minimum. Scale will extend beyond this number automatically if values are below */
  yScaleSuggestedMin?: number | null;
  /** Graph y scale suggested maximum. Scale will extend beyond this number automatically if values are above */
  yScaleSuggestedMax?: number | null;
  /** Graph y scale suggested minimum is zero */
  startScaleAtZero?: boolean;
  /** Limit graph value axis (y) scale to min and max value */
  enableMinMaxScaleLimit?: boolean;
  /** Graph y scale minimum */
  yScaleMin?: number | null;
  /** Graph y scale maximum */
  yScaleMax?: number | null;
  /** Inverse graph Y axis */
  inverseYAxis?: boolean;
  /** Graph data flow direction. True = vertical (top to bottom), False = horizontal (left to right) */
  verticalChart?: boolean;
  /** Graph scale minimum value */
  minValue?: number;
  /** Graph scale maximum value */
  maxValue?: number;

 /** Used by IFrame widget: URL lo load in the iframe */
  widgetUrl?: string | null;
  /** Used by IFrame widget: allow input on iframe or not */
  allowInput?: boolean;

  /** Used by the Video widget: source selection + display options. */
  video?: IVideoWidgetConfig;

  /** Use by racetimer widget */
  timerLength?: number;

  /**
   * Used by the racer-line and racer-timer widgets.
   * Seconds a racer widget stays in a control mode after the last button press before
   * dropping back to its default display. The control modes exist to be used and left,
   * and a widget silently stuck on one is a widget not showing the numbers. 0 disables
   * the revert and the mode stays until it is changed by hand.
   */
  modeTimeout?: number;

  /**
   * Used by the racer-line-view widget.
   * How far the start-line drawing may drift out of true, as a percentage of the
   * drawing's height, before it re-fits its view. Re-fitting on every position update
   * makes the line slide about under a boat that appears to stand still; holding the
   * view until it has actually gone stale keeps the line still and lets the boat close
   * on it. 0 re-fits on every update. The view is re-fitted regardless if the boat
   * would otherwise be clipped, or if the drawing is resized or the line is edited.
   */
  viewSmoothing?: number;


  /**
   * Used by the racer-line-view widget.
   * Show the time to sail to the line, and the time to burn before starting for it, in
   * the corner of the start-line drawing. Both are the plugin's own numbers; each is
   * independently optional because a crew that steers to one of them has no use for the
   * other taking up the frame.
   */
  showTimeToLine?: boolean;
  showTimeToBurn?: boolean;

  /**
   * Used by the racer-line-view widget.
   * Show the line's length and the heading sailed to cross it, above the line. It is
   * the largest text on the drawing and says nothing that changes during an approach,
   * so it is off by default and the space goes to the drawing instead. The editing
   * screens show it regardless: there it is the reading that says what the ends you are
   * moving have produced.
   */
  showLineLabel?: boolean;
  /** The next dashboard to display when the racer-timer-widget counts to 0 and the boat is not OCS*/
  nextDashboard?: number;
  /** If true, play beeps when the racer-timer-widget counts to through the minutes, 10s and each of the last 10s. */
  playBeeps?: boolean;
}

export interface IAISRadarConfig {
  /** Optional filter settings for AIS targets. */
  filters?: IAISRadarFilterConfig;
  /** Radar orientation: follow vessel course or keep north at the top. */
  viewMode: 'course-up' | 'north-up';
  /** List of selectable radar ranges in metres, each a whole number of nautical miles (the rings are labelled in nm). */
  rangeRings: number[];
  /** Zero-based index into rangeRings that selects the active range. */
  rangeIndex: string;
  /** Enable/disable drawing AIS motion vectors. */
  showCogVectors: boolean;
  /** COG projection vector duration in seconds. */
  cogVectorsSeconds: number;
  /** Show targets that are marked as lost. */
  showLostTargets: boolean;
  /** Show targets that are not yet confirmed. */
  showUnconfirmedTargets: boolean;
  /** Show own ship icon */
  showSelf: boolean;
}

export interface IAISRadarFilterConfig {
  /** Hide targets that are anchored or moored. */
  anchoredMoored?: boolean;
  /** Hide targets that have no collision risk. */
  noCollisionRisk?: boolean;
  /** Hide all AtoN targets. */
  allAton?: boolean;
  /** Hide all targets except SAR. */
  allButSar?: boolean;
  /** Hide all vessel targets. */
  allVessels?: boolean;
  /** Hide vessel targets matching the given vessel type keys. */
  vesselTypes?: string[];
}

export interface IAutopilotConfig {
  /** Set rudder angle inversion */
  invertRudder: boolean;
  /** Set bearing direction type is Magnetic or True */
  courseDirectionTrue: boolean,
  /** Set heading direction type is Magnetic or True */
  headingDirectionTrue: boolean,
  /** Set API version of the autopilot. v1 only supports Signal K autopilot plugin (also known as Raymarine autopilot) */
  apiVersion: "v1" | "v2" | null,
  /** The autopilot provider supports multiple autopilot
   * operating simultaneously. Set the autopilot instance ID to control
   * ('_default', 'pypilot-1', 'pypilot-2', 'raymarine-1', etc.). Use
   * default to control the primary instance selected by the provider -
   * see API for details.
   *
   * V2 only property. In V1 mode, this property is ignored */
  instanceId: string | null,
  /** Set autopilot plugin ID  ('pypilot-autopilot-provider', 'autopilot', etc.). autopilot is the v1 Signal K autopilot plugin ID. */
  pluginId: string | null,
  /** Set autopilot supported operational modes. This is defined by each autopilot plugin */
  modes: string[] | string | null,
}

/**
 * A configuration object that defines a sub/child component
 *
 * @export
 * @interface IDynamicControl
 */
export interface IDynamicControl {
  /** Display label of the control */
  ctrlLabel: string;
  /** The type of control: 1 = toggle, 2 = button, 3 = light */
  type: string;
  /** A unique UUID to match against the path key name to link the control/path */
  pathID: string;
  /** The value of the control */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  value?: any;

  /** Optional notification state when this control is driven by Signal K notifications. */
  notificationState?: string;
  /** Optional notification message when this control is driven by Signal K notifications. */
  notificationMessage?: string;
  /** The color of the control */
  color: string;
  /** If the control should use numeric path instead of boolean */
  isNumeric: boolean;
}

/**
 * Typed reactive-form control map for a single {@link IDynamicControl}, as produced by the
 * widget-config multi-control factory. Each leaf control type is derived from the matching
 * {@link IDynamicControl} field; controls are nullable because they are built by the untyped
 * FormBuilder.
 */
export interface IDynamicControlGroup {
  ctrlLabel: FormControl<IDynamicControl['ctrlLabel'] | null>;
  type: FormControl<IDynamicControl['type'] | null>;
  pathID: FormControl<IDynamicControl['pathID'] | null>;
  color: FormControl<IDynamicControl['color'] | null>;
  isNumeric: FormControl<IDynamicControl['isNumeric'] | null>;
  value: FormControl<IDynamicControl['value']>;
}

/**
 * IDataHighlight interface
 *
 * This interface represents a highlight zone on a gauge. Each highlight zone is
 * defined by a starting point, an ending point, and a color. Zones definitions
 * are defined in Signal K as part of metadata.
 *
 * @property from - The starting point of the highlight zone.
 * @property to - The ending point of the highlight zone.
 * @property color - The color of the highlight zone.
 */
export interface IDataHighlight {
  from: number;
  to: number;
  color: string;
}

/**
 * Defines all possible properties for data paths. Combines both
 * Skip and Signal K path features. Used for widget configuration, UI, and data binding.
 *
 * @example
 * ```typescript
 * // As part of a widget config object:
 * const widgetConfig: IWidgetSvcConfig = {
 *   updateInterval: 1000,
 *   paths: {
 *     main: {
 *       description: 'Apparent Wind Angle',
 *       path: 'self.environment.wind.angleApparent',
 *       source: null,
 *       pathType: 'number',
 *       isPathConfigurable: true
 *     },
 *     hidden: {
 *       description: 'Hidden Path',
 *       path: 'self.hidden.path',
 *       source: null,
 *       pathType: 'number',
 *       isPathConfigurable: false // Not shown in UI or validated
 *     }
 *   }
 * };
 * ```
 *
 * Notes:
 * - Only paths with isPathConfigurable: true are included in the widget configuration UI and form validation logic.
 * - Paths with isPathConfigurable: false are hidden from the UI and excluded from validation, allowing for hardcoded or system paths.
 * - See also: {@link TWidgetPathType}, {@link TValidSkUnits}, and unit conversion docs in units.service.
 *
 * @export
 * @interface IWidgetPath
 */
export interface IWidgetPath {
  /** Required: Path description label used in the Widget settings UI */
  description: string | null | '';
  /**
   * Required: Signal K path (ie. self.environment.wind.angleTrueWater) of the data to be received or null value.
   * See Skip's Data Browser or Signal K's Data Browser UI to identify possible available paths.
   * NOTE: Not all setups will have the same paths. Path availability depends on network components and Signal K configuration that exists on each vessel.
   */
  path: string | null;
  /**
   * Required: Enforce a preferred Signal K "data" Source for the path when/if multiple Sources are available (ie. the vessel has multiple depth thru hulls, wind vanes, engines, fuel tanks, etc.).
   * Use null value to use Signal K's default Source configuration. Source defaults and priorities are configured in Signal K.
   */
  source: string | null;
  /**
   * Required: Used by the Widget Options UI to filter the list of Signal K paths the user can select from.
   * Allowed values are defined in {@link TWidgetPathType}.
   * @see TWidgetPathType
   */
  pathType: TWidgetPathType;
  /** If true, only lists paths that have at least one metadata zones array item */
  zonesOnlyPaths?: boolean;
  /** Only lists paths that support PUT action. Defaults to false */
  supportsPut?: boolean;
  /**
   * When `false`, the path itself is fixed: the path field is removed from the Widget Options UI and
   * excluded from path validation. In the single-path (record) config form the slot still appears with
   * its Data Source control editable, so use this for a hardcoded path whose source the user may still
   * choose. (In the multi-control/array form a fixed path disables the whole slot, source included.) To
   * drop the slot from the settings entirely, pair with {@link hideFromConfig}.
   *
   * Example:
   *   isPathConfigurable: false // Path is hardcoded; Data Source stays editable (single-path form)
   */
  isPathConfigurable: boolean;

  /**
   * Set false to exempt this path from the widget's stale-data timeout.
   *
   * The timeout nulls a path that has gone quiet, which suits a reading that is fed
   * continuously and not a value that is published once and then left alone (a start
   * line, a configured name). Defaults to following the widget's own `enableTimeout`.
   */
  enableTimeout?: boolean;
  /**
   * When `true`, the slot's card is not rendered in the single-path Widget Options form (no path field,
   * no Data Source control, nothing) while the value still streams from its hardcoded `path`/`source`.
   * Use for an internal signal a widget needs but the user should never configure (e.g. a value used
   * only to gate another overlay's visibility, like the wind-steer SOG slot).
   *
   * This suppresses rendering only: the form still builds the slot's controls and still counts it toward
   * whether the Paths tab appears, so pair it with `isPathConfigurable: false` for a fully internal path.
   * Read from the form value, so it only takes effect where that control stays enabled (the single-path
   * form; a multi-control/array widget disables the whole fixed slot and would drop the flag).
   */
  hideFromConfig?: boolean;
  /**
   * Optional: a small closed set of alternative Signal K paths this slot may point at (e.g. true vs
   * magnetic heading, water- vs ground-referenced true wind). When present, the Widget settings show
   * a labelled choice control instead of the free path autocomplete, and selecting an option writes
   * its `path` into `path`. The chosen path is not validated against the live server list (the
   * alternatives are known-good), and the slot's Data Source stays user-selectable.
   */
  pathOptions?: { label: string; path: string }[];
  /**
   * Numeric path type filter to limit path search results based on SK Meta Units.
   * Allowed values are defined in {@link TValidSkUnits}.
   * Use 'unitless' for numeric paths with no meta units, or null to list all types of paths (no filter).
   * @see TValidSkUnits
   */
  pathSkUnitsFilter?: TValidSkUnits | null;
  /**
   * Show or hide the path form's filter dropdown control bound to
   * pathSkUnitsFilter path property visible in Widget Options UI.
   *
   * This filter is available to paths with number type values.
   */
  showPathSkUnitsFilter?: boolean;
  /**
   * The measure the slot presents its value in. A structural slot (`showConvertUnitTo: false`)
   * always presents in this measure; a display slot follows the server's resolved measure and uses
   * this one only until the path's unit meta arrives. `WidgetStreamsDirective` delivers the SI value
   * with the measure alongside, and the widget converts where it presents the value.
   * Allowed values are defined in {@link unitConversionFunctions}.
   * Also used as a source to identify conversion group.
   * Use null on a structural slot to present its value in SI; a display slot with null still follows
   * the server's resolved measure.
   *
   * @see units.service unitConversionFunctions()
   */
  convertUnitTo?: string | null;
  /**
   * Show or hide the path form's Format dropdown control bound to convertUnitTo
   * path property in Widget Options UI.
   *
   * Setting this property to "false" prevents users from seeing
   * and changing the Format for the path's values. Use this to hardcode a
   * format configuration.
   */
  showConvertUnitTo?: boolean;
  /**
   * Optional: Suppress leading bootstrap `null` emissions until the first
   * non-null datapoint is observed for this subscription.
   *
   * This is intended for widgets that should not animate or repaint from a
   * placeholder/default value before the first real path value arrives.
   * Later `null` values still emit normally after the stream has received its
   * first non-null datapoint.
   */
  suppressBootstrapNull?: boolean;
  /**
   * Optional: drop every null, undefined or non-finite numeric sample before sampling, so the
   * widget only ever receives real values and the last one holds, through a stale-data timeout too.
   * For a path that more than one source fills while one of them sends empty values, such as an RMC
   * sentence with blank variation fields: the per-tick sampling would otherwise keep whichever
   * sample came last and could hide every real one.
   *
   * This makes the stale-data timeout silent for the widget: the timeout's reset null is dropped
   * too, so the last valid value holds and the timeout only logs and resets the shared
   * registration. A live reading that opts in should run with `enableTimeout: false` or track its
   * own freshness.
   */
  dropInvalidSamples?: boolean;
  /**
   * Optional: key of another slot in the same `paths` record whose Data Source this slot reads with,
   * in place of its own `source`. For a hidden slot that must read the same sensor as a visible one,
   * such as an SI copy of a displayed value.
   */
  sourceFromPath?: string;
  /** Used as a reference ID when path is an Array and array index is not appropriate. */
  pathID?: string | null | '';
  /**
   * Optional: Indicates if the path control must have a path value or not.
   * - If true: The control is valid if the path is either a valid (non-empty) path or empty (null or '').
   *   - If the path is set but not valid (malformed), the control is invalid.
   * - If false or undefined: The control behaves as usual (no additional validation).
   *
   * Example:
   *   pathRequired: true // Path must be valid or empty
   */
  pathRequired?: boolean;
}
