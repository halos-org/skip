# Theme tokens

Skip publishes its colours as CSS custom properties named `--skip-*`. Every token is defined in all three themes (dark, light and red night) and inherits into every widget element, so a widget that styles itself with the tokens follows the user's theme, night mode and colour choice without any code of its own.

```css
.reading {
  background: var(--skip-surface);
  color: var(--skip-on-surface);
  border: 1px solid var(--skip-outline);
}
.reading .value {
  color: var(--skip-accent);
}
```

## Tiers

| Tier | Promise |
| --- | --- |
| stable | A public contract. Opaque in every theme. Removed, renamed or made translucent only in a major release (see [Versioning](#versioning)). |
| provisional | Emitted under the same naming scheme for built-in widgets. May change or disappear in any release. |

Use stable tokens. Where you need what only a provisional token gives, derive it from stable tokens with `color-mix()` (see [Deriving colours](#deriving-colours)).

## Fills and inks

A fill is a colour you paint an area with and put content on. Every stable fill has an `on-*` ink for text and icons on it: `--skip-palette-green` pairs with `--skip-on-palette-green`, `--skip-zone-alarm` with `--skip-on-zone-alarm`. The stable fills are `surface`, `accent`, the seven palette hues, the five zones, `port` and `starboard`.

`--skip-background` and `--skip-outline` are not fills and have no ink. The dimmed tokens are not stable fills; `--skip-on-palette-blue-dim` is the one ink for a dimmed fill, and it is provisional.

## Tokens

The value columns are the compiled theme values. An 8-digit hex is translucent. Accent values are the defaults outside a widget; inside one they follow the widget's colour option (see [Accent](#per-widget-accent)).

### Surface and text

| Token | Tier | Role | Pair | Translucent | Dark | Light | Red night |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `--skip-background` | stable | The page behind the widget cards |  | no | `#191c1d` | `#e0e0e0` | `#101415` |
| `--skip-surface` | stable | Widget card fill | `--skip-on-surface` | no | `#000000` | `#ffffff` | `#000000` |
| `--skip-outline` | stable | Card border, dividers |  | no | `#252525` | `#252525` | `#252525` |
| `--skip-on-surface` | stable | Primary text and icons on the surface | `--skip-surface` | no | `#ffffff` | `#000000` | `#520000` |
| `--skip-on-surface-dim` | provisional | Secondary text on the surface |  | yes | `#ffffffb6` | `#000000b6` | `#520000b6` |
| `--skip-on-surface-dimmer` | provisional | Faint lines, inactive tracks, disabled content |  | yes | `#ffffff29` | `#00000029` | `#260000c5` |

### Accent

| Token | Tier | Role | Pair | Translucent | Dark | Light | Red night |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `--skip-accent` | stable | The widget's colour option; outside a widget, `--skip-on-surface` | `--skip-on-accent` | no | `#ffffff` | `#000000` | `#520000` |
| `--skip-on-accent` | stable | Text and icons on an accent fill; outside a widget, `--skip-surface` | `--skip-accent` | no | `#000000` | `#ffffff` | `#000000` |
| `--skip-accent-dim` | provisional | Dimmed accent; outside a widget, `--skip-on-surface-dim` |  | yes | `#ffffffb6` | `#000000b6` | `#520000b6` |
| `--skip-accent-dimmer` | provisional | Faint accent; outside a widget, `--skip-on-surface-dimmer` |  | yes | `#ffffff29` | `#00000029` | `#260000c5` |

### Palette

| Token | Tier | Role | Pair | Translucent | Dark | Light | Red night |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `--skip-palette-blue` | stable | Fixed blue hue, e.g. for one series of several | `--skip-on-palette-blue` | no | `#3298ff` | `#005bb5` | `#520000` |
| `--skip-on-palette-blue` | stable | Text and icons on `--skip-palette-blue` | `--skip-palette-blue` | no | `#000000` | `#ffffff` | `#e56c5b` |
| `--skip-palette-blue-dim` | provisional | Dimmed blue | `--skip-on-palette-blue-dim` | yes | `#359affc6` | `#005bb5b6` | `#520000b6` |
| `--skip-palette-blue-dimmer` | provisional | Faint blue |  | yes | `#063b7178` | `#005bb578` | `#260000c5` |
| `--skip-on-palette-blue-dim` | provisional | Text on a `--skip-palette-blue-dim` fill | `--skip-palette-blue-dim` | no | `#ffffff` | `#000000` | `#e56c5b` |
| `--skip-palette-green` | stable | Fixed green hue, e.g. for one series of several | `--skip-on-palette-green` | no | `#00d000` | `#007a00` | `#520000` |
| `--skip-on-palette-green` | stable | Text and icons on `--skip-palette-green` | `--skip-palette-green` | no | `#000000` | `#ffffff` | `#e56c5b` |
| `--skip-palette-green-dim` | provisional | Dimmed green |  | yes | `#00d000b6` | `#007a00b6` | `#520000b6` |
| `--skip-palette-green-dimmer` | provisional | Faint green |  | yes | `#00680078` | `#007a0078` | `#260000c5` |
| `--skip-palette-orange` | stable | Fixed orange hue, e.g. for one series of several | `--skip-on-palette-orange` | no | `#ff9100` | `#c56200` | `#520000` |
| `--skip-on-palette-orange` | stable | Text and icons on `--skip-palette-orange` | `--skip-palette-orange` | no | `#000000` | `#000000` | `#e56c5b` |
| `--skip-palette-orange-dim` | provisional | Dimmed orange |  | yes | `#ff9100b6` | `#c56200b6` | `#520000b6` |
| `--skip-palette-orange-dimmer` | provisional | Faint orange |  | yes | `#714a0078` | `#c5620078` | `#260000c5` |
| `--skip-palette-yellow` | stable | Fixed yellow hue, e.g. for one series of several | `--skip-on-palette-yellow` | no | `#ffdf00` | `#8a7600` | `#520000` |
| `--skip-on-palette-yellow` | stable | Text and icons on `--skip-palette-yellow` | `--skip-palette-yellow` | no | `#000000` | `#000000` | `#e56c5b` |
| `--skip-palette-yellow-dim` | provisional | Dimmed yellow |  | yes | `#ffdf00b6` | `#8a7600b6` | `#520000b6` |
| `--skip-palette-yellow-dimmer` | provisional | Faint yellow |  | yes | `#726e0078` | `#8a760078` | `#260000c5` |
| `--skip-palette-purple` | stable | Fixed purple hue, e.g. for one series of several | `--skip-on-palette-purple` | no | `#a020f0` | `#6a00a8` | `#520000` |
| `--skip-on-palette-purple` | stable | Text and icons on `--skip-palette-purple` | `--skip-palette-purple` | no | `#ffffff` | `#ffffff` | `#e56c5b` |
| `--skip-palette-purple-dim` | provisional | Dimmed purple |  | yes | `#a020f0b6` | `#6a00a8b6` | `#520000b6` |
| `--skip-palette-purple-dimmer` | provisional | Faint purple |  | yes | `#4a0f6e78` | `#6a00a878` | `#260000c5` |
| `--skip-palette-pink` | stable | Fixed pink hue, e.g. for one series of several | `--skip-on-palette-pink` | no | `#fc0fc0` | `#b00070` | `#520000` |
| `--skip-on-palette-pink` | stable | Text and icons on `--skip-palette-pink` | `--skip-palette-pink` | no | `#000000` | `#ffffff` | `#e56c5b` |
| `--skip-palette-pink-dim` | provisional | Dimmed pink |  | yes | `#fc0fc0b6` | `#b00070b6` | `#520000b6` |
| `--skip-palette-pink-dimmer` | provisional | Faint pink |  | yes | `#6d075378` | `#b0007078` | `#260000c5` |
| `--skip-palette-grey` | stable | Fixed grey hue, e.g. for one series of several | `--skip-on-palette-grey` | no | `#b5b5b5` | `#666666` | `#520000` |
| `--skip-on-palette-grey` | stable | Text and icons on `--skip-palette-grey` | `--skip-palette-grey` | no | `#000000` | `#ffffff` | `#e56c5b` |
| `--skip-palette-grey-dim` | provisional | Dimmed grey |  | yes | `#b5b5b5b6` | `#666666b6` | `#520000b6` |
| `--skip-palette-grey-dimmer` | provisional | Faint grey |  | light, red night | `#1a1a1a` | `#66666629` | `#260000c5` |

### Zones

| Token | Tier | Role | Pair | Translucent | Dark | Light | Red night |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `--skip-zone-nominal` | stable | Signal K state `nominal` | `--skip-on-zone-nominal` | no | `#0164fa` | `#0182fa` | `#001d49` |
| `--skip-on-zone-nominal` | stable | Text and icons on `--skip-zone-nominal` | `--skip-zone-nominal` | no | `#ffffff` | `#000000` | `#e56c5b` |
| `--skip-zone-alert` | stable | Signal K state `alert` | `--skip-on-zone-alert` | no | `#ffff60` | `#f0f032` | `#2c2c00` |
| `--skip-on-zone-alert` | stable | Text and icons on `--skip-zone-alert` | `--skip-zone-alert` | no | `#000000` | `#000000` | `#e56c5b` |
| `--skip-zone-warn` | stable | Signal K state `warn` | `--skip-on-zone-warn` | no | `#ff8d41` | `#ff8534` | `#441e00` |
| `--skip-on-zone-warn` | stable | Text and icons on `--skip-zone-warn` | `--skip-zone-warn` | no | `#000000` | `#000000` | `#e56c5b` |
| `--skip-zone-alarm` | stable | Signal K state `alarm` | `--skip-on-zone-alarm` | no | `#dd0000` | `#ff0000` | `#850000` |
| `--skip-on-zone-alarm` | stable | Text and icons on `--skip-zone-alarm` | `--skip-zone-alarm` | no | `#ffffff` | `#000000` | `#ff8a78` |
| `--skip-zone-emergency` | stable | Signal K state `emergency` | `--skip-on-zone-emergency` | no | `#ff0000` | `#741e1e` | `#bd0000` |
| `--skip-on-zone-emergency` | stable | Text and icons on `--skip-zone-emergency` | `--skip-zone-emergency` | no | `#000000` | `#ffffff` | `#ffb4a8` |

### Port and starboard

| Token | Tier | Role | Pair | Translucent | Dark | Light | Red night |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `--skip-port` | stable | Port side | `--skip-on-port` | no | `#8f0000` | `#b70000` | `#800000` |
| `--skip-on-port` | stable | Text and icons on `--skip-port` | `--skip-port` | no | `#ffffff` | `#ffffff` | `#ff8a78` |
| `--skip-starboard` | stable | Starboard side | `--skip-on-starboard` | no | `#008700` | `#008700` | `#005500` |
| `--skip-on-starboard` | stable | Text and icons on `--skip-starboard` | `--skip-starboard` | no | `#ffffff` | `#ffffff` | `#ffb4a8` |

## Per-widget accent

Each widget has a colour option (Contrast, Blue, Green, Orange, Yellow, Pink, Purple, Grey). The widget host sets the accent tokens on the widget's own element from that option, so `--skip-accent` inside a widget is that widget's colour. An embedded child widget gets its own colour, not its parent's, and a changed option takes effect without remounting.

| Colour option | `--skip-accent` | `--skip-on-accent` | `--skip-accent-dim` | `--skip-accent-dimmer` |
| --- | --- | --- | --- | --- |
| Contrast (default) | `--skip-on-surface` | `--skip-surface` | `--skip-on-surface-dim` | `--skip-on-surface-dimmer` |
| Blue | `--skip-palette-blue` | `--skip-on-palette-blue` | `--skip-palette-blue-dim` | `--skip-palette-blue-dimmer` |
| Green | `--skip-palette-green` | `--skip-on-palette-green` | `--skip-palette-green-dim` | `--skip-palette-green-dimmer` |
| Orange | `--skip-palette-orange` | `--skip-on-palette-orange` | `--skip-palette-orange-dim` | `--skip-palette-orange-dimmer` |
| Yellow | `--skip-palette-yellow` | `--skip-on-palette-yellow` | `--skip-palette-yellow-dim` | `--skip-palette-yellow-dimmer` |
| Pink | `--skip-palette-pink` | `--skip-on-palette-pink` | `--skip-palette-pink-dim` | `--skip-palette-pink-dimmer` |
| Purple | `--skip-palette-purple` | `--skip-on-palette-purple` | `--skip-palette-purple-dim` | `--skip-palette-purple-dimmer` |
| Grey | `--skip-palette-grey` | `--skip-on-palette-grey` | `--skip-palette-grey-dim` | `--skip-palette-grey-dimmer` |

An unknown or missing option behaves as Contrast. Outside a widget element the accent tokens take the Contrast values. That includes menus, dialogs and other overlays a widget opens, which render outside the widget element: pass the colour to them explicitly if they should follow it.

Use `--skip-accent` for the widget's main reading or mark. Use the palette tokens when you need fixed hues that do not follow the user's choice, such as one colour per series in a multi-series graph.

## Zone states

Signal K reports a value's state as nominal, normal, alert, warn, alarm or emergency. The zone tokens cover every state except `normal`: draw the normal state in `--skip-accent`, as built-in widgets do, so it follows the widget's colour.

## Canvas and chart drawing

Canvas and chart code, which cannot read `var()`, receives the same tokens as resolved values in a map keyed by token name (`ThemeTokenMap` in `src/app/core/constants/theme-tokens.const.ts`). The map is resolved for the widget it is handed to, so its accent entries are that widget's accent, not the page default. It is re-resolved when the theme or night mode changes; redraw when it does. The plugin widget host, tracked in https://github.com/halos-org/skip/issues/744, is what hands the map to widget code; until it lands, built-in canvas widgets read their colours from the `ITheme` object on their `theme` input.

Stable entries are `#rrggbb` strings. Provisional entries may be `rgba()` strings.

## Night mode

Night mode belongs to the host. A widget never dims itself for night.

- **Red night theme.** The tokens carry the red night values in the tables above. Every palette hue collapses to one dark red, and the zones become dark tones of their hues.
- **Plain night mode.** The tokens keep their dark-theme values, and the host applies a brightness filter (the user's night brightness), `sepia(0.5)` and `hue-rotate(-30deg)` to the whole page, plugin elements included. A canvas map in plain night mode holds the dark-theme values; the filter dims what you draw.

Palette and zone hues are not guaranteed to be distinguishable in either night mode. Do not encode state by hue alone: pair it with a label, icon, shape or position.

## Contrast

Every stable fill and its ink reach at least 4.5:1 (WCAG 2.2 SC 1.4.3, normal text) in the dark and light themes. The test suite checks this for every pair. The accent pair inherits the guarantee from the pair its colour option names.

The red night theme is exempt: it trades contrast for dark adaptation. Its inks are the dimmest night tone that clears 4.5:1 on the fill, or the lightest night tone where none does. Text on the surface is deliberately dim in red night.

Ratios, rounded down:

| Fill | Ink | Dark | Light | Red night |
| --- | --- | ---: | ---: | ---: |
| `--skip-surface` | `--skip-on-surface` | 21.00 | 21.00 | 1.35 |
| `--skip-accent` | `--skip-on-accent` | 21.00 | 21.00 | 1.35 |
| `--skip-palette-blue` | `--skip-on-palette-blue` | 7.07 | 6.63 | 4.87 |
| `--skip-palette-green` | `--skip-on-palette-green` | 10.02 | 5.54 | 4.87 |
| `--skip-palette-orange` | `--skip-on-palette-orange` | 9.30 | 5.12 | 4.87 |
| `--skip-palette-yellow` | `--skip-on-palette-yellow` | 15.80 | 4.67 | 4.87 |
| `--skip-palette-purple` | `--skip-on-palette-purple` | 5.30 | 9.64 | 4.87 |
| `--skip-palette-pink` | `--skip-on-palette-pink` | 5.96 | 6.81 | 4.87 |
| `--skip-palette-grey` | `--skip-on-palette-grey` | 10.24 | 5.74 | 4.87 |
| `--skip-zone-nominal` | `--skip-on-zone-nominal` | 4.99 | 5.57 | 5.21 |
| `--skip-zone-alert` | `--skip-on-zone-alert` | 19.72 | 17.21 | 4.51 |
| `--skip-zone-warn` | `--skip-on-zone-warn` | 9.13 | 8.65 | 4.62 |
| `--skip-zone-alarm` | `--skip-on-zone-alarm` | 5.15 | 5.25 | 4.58 |
| `--skip-zone-emergency` | `--skip-on-zone-emergency` | 5.25 | 10.78 | 3.90 |
| `--skip-port` | `--skip-on-port` | 9.68 | 6.96 | 4.77 |
| `--skip-starboard` | `--skip-on-starboard` | 4.70 | 4.70 | 5.36 |

The provisional dimmed tokens carry no contrast promise.

## Translucency

Every stable token is opaque in every theme, so it looks the same on any background. Most provisional dimmed tokens are translucent and blend with what is behind them; the Translucent column in the token tables says which. Whether they become opaque is not decided, which is why they are provisional.

## Deriving colours

Derive tints, shades and secondary colours from stable tokens with `color-mix()` instead of hard-coding a value. The result follows the theme and night mode like the token itself.

```css
.secondary-text {
  /* Opaque secondary text, in place of the provisional --skip-on-surface-dim. */
  color: color-mix(in srgb, var(--skip-on-surface) 70%, var(--skip-surface));
}
.inactive-track {
  stroke: color-mix(in srgb, var(--skip-on-surface) 20%, var(--skip-surface));
}
.port-bar {
  /* A darker red for the far end of a port gradient. */
  background: linear-gradient(to left, var(--skip-port), color-mix(in srgb, var(--skip-port) 60%, black));
}
.accent-wash {
  /* A see-through accent, when the blend with what is behind it is wanted. */
  background: color-mix(in srgb, var(--skip-accent) 25%, transparent);
}
```

Mixing toward `--skip-surface` gives an opaque colour that fades into the card; mixing toward `transparent` gives a translucent one. A derived colour has no contrast promise: check it against what it sits on.

## Versioning

The token set is versioned with the major version of `@halos-org/skip-widget-api`.

| Change | Release |
| --- | --- |
| Add a token | minor |
| Promote a provisional token to stable | minor |
| Change a stable token's value, keeping it opaque and its pair at 4.5:1 | minor or patch |
| Remove or rename a stable token, or change whether it is translucent | major; a renamed token keeps its old name as a `var()` alias for one major version |
| Any change to a provisional token | any release |

## Promotion candidates

Built-in widgets that still use provisional tokens show where the stable tier has gaps. The racer widgets use:

| Widget | Provisional tokens |
| --- | --- |
| Racer - Start Timer (`widget-racer-timer`) | `--skip-on-surface-dim` (secondary text), `--skip-on-surface-dimmer` (border), the dim of its colour option (label) |
| Racer - Start Line Setup (`widget-racer-line`) | the dim of its colour option (label) |
| Racer - Start Line Visualization (`widget-racer-line-view`, `racer-line-view`) | the dim of its colour option (line, marks and labels), with `--skip-on-surface-dim` and `--skip-on-surface-dimmer` until the theme resolves |

The dim of a colour option is the `--skip-accent-dim` column in the [Accent](#per-widget-accent) table; these widgets read it through their resolved theme rather than through the CSS token.
