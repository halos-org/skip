import type { ITheme } from "../services/app-service";
import { States, TState } from '../interfaces/signalk-interfaces';
import { THEME_TOKENS, ThemeTokenMap, ThemeTokenName } from '../constants/theme-tokens.const';

/** The `ITheme` field each theme token fills; `ITheme` is derived from the token map through it. */
export const ITHEME_FIELD_TOKENS = {
  background: '--skip-background',
  cardColor: '--skip-surface',
  contrast: '--skip-on-surface',
  contrastDim: '--skip-on-surface-dim',
  contrastDimmer: '--skip-on-surface-dimmer',
  blue: '--skip-palette-blue',
  blueDim: '--skip-palette-blue-dim',
  blueDimmer: '--skip-palette-blue-dimmer',
  green: '--skip-palette-green',
  greenDim: '--skip-palette-green-dim',
  greenDimmer: '--skip-palette-green-dimmer',
  orange: '--skip-palette-orange',
  orangeDim: '--skip-palette-orange-dim',
  orangeDimmer: '--skip-palette-orange-dimmer',
  yellow: '--skip-palette-yellow',
  yellowDim: '--skip-palette-yellow-dim',
  yellowDimmer: '--skip-palette-yellow-dimmer',
  purple: '--skip-palette-purple',
  purpleDim: '--skip-palette-purple-dim',
  purpleDimmer: '--skip-palette-purple-dimmer',
  pink: '--skip-palette-pink',
  pinkDim: '--skip-palette-pink-dim',
  pinkDimmer: '--skip-palette-pink-dimmer',
  grey: '--skip-palette-grey',
  greyDim: '--skip-palette-grey-dim',
  greyDimmer: '--skip-palette-grey-dimmer',
  port: '--skip-port',
  starboard: '--skip-starboard',
  zoneNominal: '--skip-zone-nominal',
  zoneAlert: '--skip-zone-alert',
  zoneWarn: '--skip-zone-warn',
  zoneAlarm: '--skip-zone-alarm',
  zoneEmergency: '--skip-zone-emergency',
} as const satisfies Record<keyof ITheme, ThemeTokenName>;

type IThemeTokenName = (typeof ITHEME_FIELD_TOKENS)[keyof ITheme];

const ITHEME_FIELD_OF_TOKEN = Object.fromEntries(
  Object.entries(ITHEME_FIELD_TOKENS).map(([field, token]) => [token, field])
) as Record<IThemeTokenName, keyof ITheme>;

/** The accent tokens a widget host sets on each widget element, by role. */
const ACCENT_TOKENS = {
  accent: '--skip-accent',
  dim: '--skip-accent-dim',
  dimmer: '--skip-accent-dimmer',
  onAccent: '--skip-on-accent',
} as const satisfies Record<string, ThemeTokenName>;

type AccentRole = keyof typeof ACCENT_TOKENS;
export type AccentTokenName = (typeof ACCENT_TOKENS)[AccentRole];
export type PageTokenName = Exclude<ThemeTokenName, AccentTokenName>;
/** The resolved tokens of the page: every token except the per-widget accent. */
export type PageThemeTokenMap = Omit<ThemeTokenMap, AccentTokenName>;

const ACCENT_TOKEN_NAMES: readonly string[] = Object.values(ACCENT_TOKENS);

/** Every theme token except the accent, which only a widget host resolves. */
export const PAGE_TOKEN_NAMES: readonly PageTokenName[] = THEME_TOKENS
  .map(token => token.name)
  .filter((name): name is PageTokenName => !ACCENT_TOKEN_NAMES.includes(name));

/** Builds the `ITheme` handed to built-in widgets from the page's resolved tokens. */
export function themeFromTokens(tokens: PageThemeTokenMap): ITheme {
  return Object.fromEntries(
    Object.entries(ITHEME_FIELD_TOKENS).map(([field, token]) => [field, tokens[token]])
  ) as unknown as ITheme;
}

interface ColorOptionTokens {
  accent: IThemeTokenName;
  dim: IThemeTokenName;
  dimmer: IThemeTokenName;
  onAccent: PageTokenName;
}

/**
 * The palette tokens each widget `color` option names. `getColors()`, the widget accent and the
 * history graph read this one table, so a widget's TS colours and its CSS accent cannot disagree.
 */
export const COLOR_OPTION_TOKENS = {
  contrast: { accent: '--skip-on-surface', dim: '--skip-on-surface-dim', dimmer: '--skip-on-surface-dimmer', onAccent: '--skip-surface' },
  blue: { accent: '--skip-palette-blue', dim: '--skip-palette-blue-dim', dimmer: '--skip-palette-blue-dimmer', onAccent: '--skip-on-palette-blue' },
  green: { accent: '--skip-palette-green', dim: '--skip-palette-green-dim', dimmer: '--skip-palette-green-dimmer', onAccent: '--skip-on-palette-green' },
  pink: { accent: '--skip-palette-pink', dim: '--skip-palette-pink-dim', dimmer: '--skip-palette-pink-dimmer', onAccent: '--skip-on-palette-pink' },
  orange: { accent: '--skip-palette-orange', dim: '--skip-palette-orange-dim', dimmer: '--skip-palette-orange-dimmer', onAccent: '--skip-on-palette-orange' },
  purple: { accent: '--skip-palette-purple', dim: '--skip-palette-purple-dim', dimmer: '--skip-palette-purple-dimmer', onAccent: '--skip-on-palette-purple' },
  yellow: { accent: '--skip-palette-yellow', dim: '--skip-palette-yellow-dim', dimmer: '--skip-palette-yellow-dimmer', onAccent: '--skip-on-palette-yellow' },
  grey: { accent: '--skip-palette-grey', dim: '--skip-palette-grey-dim', dimmer: '--skip-palette-grey-dimmer', onAccent: '--skip-on-palette-grey' },
} as const satisfies Record<string, ColorOptionTokens>;

export type ColorOption = keyof typeof COLOR_OPTION_TOKENS;

/** The tokens a colour option names, or undefined when the value is not one of the options. */
export function colorOptionTokens(color: string | null | undefined): ColorOptionTokens | undefined {
  return color && Object.hasOwn(COLOR_OPTION_TOKENS, color) ? COLOR_OPTION_TOKENS[color as ColorOption] : undefined;
}

// An unknown or missing option falls back to contrast, the default colour of every widget.
function tokensWithFallback(color: string | null | undefined): ColorOptionTokens {
  return colorOptionTokens(color) ?? COLOR_OPTION_TOKENS.contrast;
}

function accentSources(color: string | null | undefined): [AccentTokenName, PageTokenName][] {
  const source = tokensWithFallback(color);
  return (Object.keys(ACCENT_TOKENS) as AccentRole[]).map(role => [ACCENT_TOKENS[role], source[role]]);
}

/** A widget's accent as inline custom properties, e.g. `--skip-accent: var(--skip-palette-blue)`. */
export function widgetAccentProperties(color: string | null | undefined): Record<AccentTokenName, string> {
  return Object.fromEntries(
    accentSources(color).map(([accent, source]) => [accent, `var(${source})`])
  ) as Record<AccentTokenName, string>;
}

/**
 * A widget's resolved tokens: the page's tokens plus the widget's own accent. Keyed only by token
 * names, so it can be handed to plugin code as its theme.
 */
export function widgetThemeTokens(color: string | null | undefined, pageTokens: PageThemeTokenMap): ThemeTokenMap {
  const accent = Object.fromEntries(
    accentSources(color).map(([accent, source]) => [accent, pageTokens[source]])
  ) as Record<AccentTokenName, string>;
  return { ...pageTokens, ...accent };
}

/** Sets a widget's accent tokens on the element a widget host created for it. */
export function applyWidgetAccent(element: HTMLElement, color: string | null | undefined): void {
  for (const [token, value] of Object.entries(widgetAccentProperties(color))) {
    element.style.setProperty(token, value);
  }
}

/**
 * Returns a set of color values (main, dim, and dimmer) from the theme palette
 * based on the provided color key.
 *
 * @param {string} color - The color key to retrieve from the theme palette.
 *   Supported keys: "contrast", "blue", "green", "pink", "orange", "purple", "yellow", "grey".
 * @param {ITheme} theme - The Skip theme object containing color definitions. ie.: this.theme() from a widget.
 * @returns {{ color: string, dim: string, dimmer: string }} An object with the main Skip theme color hex value,
 *   a dimmed version, and a dimmer version for the specified color key.
 *
 * palette = { color: '#2196f3', dim: '#90caf9', dimmer: '#e3f2fd' }
 *
 * @example
 * ```typescript
 * // As part of a widget theme signal object. Get the dim value for blue color::
 * const hexColor = getColors('blue', this.theme()).dim;
 * // or get the widget config's primary color hex value:
 * const hexColor = getColors(this.widgetProperties.config.color, this.theme()).color;
 * ```
 */
export function getColors(color: string, theme: ITheme): { color: string; dim: string; dimmer: string } {
  const tokens = tokensWithFallback(color);
  return {
    color: theme[ITHEME_FIELD_OF_TOKEN[tokens.accent]],
    dim: theme[ITHEME_FIELD_OF_TOKEN[tokens.dim]],
    dimmer: theme[ITHEME_FIELD_OF_TOKEN[tokens.dimmer]],
  };
}

/**
 * Maps a SignalK state to a Skip theme color, respecting zone-aware semantics.
 *
 * Resolves state-based colors (Nominal, Alarm, Warn, Alert) from the theme.
 * Returns a fallback color when:
 * - `ignoreZones` flag is true (zones disabled in widget config)
 * - `state` is null or undefined (no state data available)
 * - `theme` is null (theme not yet loaded)
 *
 * Use this for UI elements that should reflect Signal K alarm zones
 * (e.g., battery charge bar color, power output text color).
 *
 * @param {TState | null | undefined} state - The SignalK state (e.g., States.Warn, States.Alarm).
 *   Passed as-is; null/undefined treated as "no state info available".
 * @param {string} defaultColor - Fallback color hex from theme (e.g. 'getColors('blue', theme).color') or CSS variable (e.g., 'var(--skip-contrast-color)').
 *   Returned when state is not available or zones are ignored.
 * @param {ITheme | null} theme - The Skip theme object containing zone colors (zoneNominal, zoneAlarm, etc.).
 *   Can be null if theme loads asynchronously; returns defaultColor in that case.
 * @param {boolean} ignoreZones - If true, skip zone mapping and return defaultColor.
 *   Typically set from widget config `ignoreZones` option.
 * @returns {string} A hex color or CSS variable string ready for SVG/CSS fill/stroke attributes.
 *
 * @example
 * ```typescript
 * // In a widget computed signal
 * protected readonly chargeBarColor = computed(() => {
 *   const pathData = this.path.data();
 *   const theme = this.theme();
 *   const cfg = this.runtime.options();
 *   return resolveZoneAwareColor(
 *     pathData.state,
 *     getColors(cfg.color, theme).dim,
 *     theme,
 *     cfg.ignoreZones
 *   );
 * });
 * ```
 */
export function resolveZoneAwareColor(state: TState | null | undefined, defaultColor: string, theme: ITheme | null, ignoreZones: boolean): string {
  if (ignoreZones) return defaultColor;
  if (!state) return defaultColor;
  if (!theme) return defaultColor;

  switch (state) {
    case States.Nominal:
      return theme.zoneNominal;
    case States.Alarm:
      return theme.zoneAlarm;
    case States.Warn:
      return theme.zoneWarn;
    case States.Alert:
      return theme.zoneAlert;
    default:
      return defaultColor;
  }
}
