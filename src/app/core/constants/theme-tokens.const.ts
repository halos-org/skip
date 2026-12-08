/**
 * Skip's colour tokens, emitted as CSS custom properties by `src/themes/_tokens.scss` in every
 * theme. Stable tokens are a public contract for plugin widgets: removing or renaming one, or
 * making it translucent, is a breaking change. Provisional tokens may change in any release.
 * `fill` marks a stable fill colour, which always has an `--skip-on-*` partner for content on it.
 */
export const THEME_TOKENS = [
  { name: '--skip-background', tier: 'stable', fill: false },
  { name: '--skip-surface', tier: 'stable', fill: true },
  { name: '--skip-outline', tier: 'stable', fill: false },
  { name: '--skip-on-surface', tier: 'stable', fill: false },
  { name: '--skip-on-surface-dim', tier: 'provisional', fill: false },
  { name: '--skip-on-surface-dimmer', tier: 'provisional', fill: false },

  { name: '--skip-accent', tier: 'stable', fill: true },
  { name: '--skip-on-accent', tier: 'stable', fill: false },
  { name: '--skip-accent-dim', tier: 'provisional', fill: false },
  { name: '--skip-accent-dimmer', tier: 'provisional', fill: false },

  { name: '--skip-palette-blue', tier: 'stable', fill: true },
  { name: '--skip-on-palette-blue', tier: 'stable', fill: false },
  { name: '--skip-palette-blue-dim', tier: 'provisional', fill: false },
  { name: '--skip-palette-blue-dimmer', tier: 'provisional', fill: false },
  { name: '--skip-on-palette-blue-dim', tier: 'provisional', fill: false },
  { name: '--skip-palette-green', tier: 'stable', fill: true },
  { name: '--skip-on-palette-green', tier: 'stable', fill: false },
  { name: '--skip-palette-green-dim', tier: 'provisional', fill: false },
  { name: '--skip-palette-green-dimmer', tier: 'provisional', fill: false },
  { name: '--skip-palette-orange', tier: 'stable', fill: true },
  { name: '--skip-on-palette-orange', tier: 'stable', fill: false },
  { name: '--skip-palette-orange-dim', tier: 'provisional', fill: false },
  { name: '--skip-palette-orange-dimmer', tier: 'provisional', fill: false },
  { name: '--skip-palette-yellow', tier: 'stable', fill: true },
  { name: '--skip-on-palette-yellow', tier: 'stable', fill: false },
  { name: '--skip-palette-yellow-dim', tier: 'provisional', fill: false },
  { name: '--skip-palette-yellow-dimmer', tier: 'provisional', fill: false },
  { name: '--skip-palette-purple', tier: 'stable', fill: true },
  { name: '--skip-on-palette-purple', tier: 'stable', fill: false },
  { name: '--skip-palette-purple-dim', tier: 'provisional', fill: false },
  { name: '--skip-palette-purple-dimmer', tier: 'provisional', fill: false },
  { name: '--skip-palette-pink', tier: 'stable', fill: true },
  { name: '--skip-on-palette-pink', tier: 'stable', fill: false },
  { name: '--skip-palette-pink-dim', tier: 'provisional', fill: false },
  { name: '--skip-palette-pink-dimmer', tier: 'provisional', fill: false },
  { name: '--skip-palette-grey', tier: 'stable', fill: true },
  { name: '--skip-on-palette-grey', tier: 'stable', fill: false },
  { name: '--skip-palette-grey-dim', tier: 'provisional', fill: false },
  { name: '--skip-palette-grey-dimmer', tier: 'provisional', fill: false },

  { name: '--skip-zone-nominal', tier: 'stable', fill: true },
  { name: '--skip-on-zone-nominal', tier: 'stable', fill: false },
  { name: '--skip-zone-alert', tier: 'stable', fill: true },
  { name: '--skip-on-zone-alert', tier: 'stable', fill: false },
  { name: '--skip-zone-warn', tier: 'stable', fill: true },
  { name: '--skip-on-zone-warn', tier: 'stable', fill: false },
  { name: '--skip-zone-alarm', tier: 'stable', fill: true },
  { name: '--skip-on-zone-alarm', tier: 'stable', fill: false },
  { name: '--skip-zone-emergency', tier: 'stable', fill: true },
  { name: '--skip-on-zone-emergency', tier: 'stable', fill: false },

  { name: '--skip-port', tier: 'stable', fill: true },
  { name: '--skip-on-port', tier: 'stable', fill: false },
  { name: '--skip-starboard', tier: 'stable', fill: true },
  { name: '--skip-on-starboard', tier: 'stable', fill: false },
] as const;

export type ThemeTokenName = (typeof THEME_TOKENS)[number]['name'];

/** Resolved values of the theme tokens, keyed only by token name. */
export type ThemeTokenMap = Record<ThemeTokenName, string>;
