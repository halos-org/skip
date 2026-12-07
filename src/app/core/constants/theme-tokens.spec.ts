import { beforeAll, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { execPath } from 'node:process';
import { THEME_TOKENS, ThemeTokenName } from './theme-tokens.const';

/**
 * jsdom resolves neither `var()` nor theme classes, so these checks run on the compiled stylesheet:
 * each theme block's declarations, with `var()` references followed within the block.
 */

const THEME_BLOCKS = { dark: ':root', light: 'body.light-theme', night: 'body.night-theme' } as const;
type Theme = keyof typeof THEME_BLOCKS;

// The public contract. Changing this list is a deliberate, versioned change to the plugin API.
const EXPECTED_STABLE = [
  '--skip-background',
  '--skip-surface',
  '--skip-outline',
  '--skip-on-surface',
  '--skip-accent',
  '--skip-on-accent',
  '--skip-palette-blue',
  '--skip-on-palette-blue',
  '--skip-palette-green',
  '--skip-on-palette-green',
  '--skip-palette-orange',
  '--skip-on-palette-orange',
  '--skip-palette-yellow',
  '--skip-on-palette-yellow',
  '--skip-palette-purple',
  '--skip-on-palette-purple',
  '--skip-palette-pink',
  '--skip-on-palette-pink',
  '--skip-palette-grey',
  '--skip-on-palette-grey',
  '--skip-zone-nominal',
  '--skip-on-zone-nominal',
  '--skip-zone-alert',
  '--skip-on-zone-alert',
  '--skip-zone-warn',
  '--skip-on-zone-warn',
  '--skip-zone-alarm',
  '--skip-on-zone-alarm',
  '--skip-zone-emergency',
  '--skip-on-zone-emergency',
  '--skip-port',
  '--skip-on-port',
  '--skip-starboard',
  '--skip-on-starboard',
];

/** Skip custom properties that are not colours, set by the night-mode code in AppService. */
const NON_COLOUR_PROPERTIES = ['--skip-nightModeBrightness', '--skip-nightModeFilters'];

/** WCAG 2.2 SC 1.4.3 minimum for normal text, promised for every stable fill and its ink. */
const WCAG_AA_TEXT_CONTRAST = 4.5;
/** Themes the contrast promise covers; the red night theme trades contrast for dark adaptation. */
const CONTRAST_THEMES: Theme[] = ['dark', 'light'];

/**
 * Each old colour name and the token that carries the same value in every theme. The old names
 * are emitted as `var(<token>)` until the built-in widgets move to the tokens.
 */
const OLD_TO_NEW: Record<string, ThemeTokenName> = {
  '--skip-widget-card-background-color': '--skip-surface',
  '--skip-widget-card-border-color': '--skip-outline',
  '--skip-contrast-color': '--skip-on-surface',
  '--skip-contrast-dim-color': '--skip-on-surface-dim',
  '--skip-contrast-dimmer-color': '--skip-on-surface-dimmer',
  '--skip-blue-color': '--skip-palette-blue',
  '--skip-blue-dim-color': '--skip-palette-blue-dim',
  '--skip-blue-dimmer-color': '--skip-palette-blue-dimmer',
  '--skip-on-blue-color': '--skip-on-palette-blue',
  '--skip-on-blue-dim-color': '--skip-on-palette-blue-dim',
  '--skip-green-color': '--skip-palette-green',
  '--skip-green-dim-color': '--skip-palette-green-dim',
  '--skip-green-dimmer-color': '--skip-palette-green-dimmer',
  '--skip-purple-color': '--skip-palette-purple',
  '--skip-purple-dim-color': '--skip-palette-purple-dim',
  '--skip-purple-dimmer-color': '--skip-palette-purple-dimmer',
  '--skip-yellow-color': '--skip-palette-yellow',
  '--skip-yellow-dim-color': '--skip-palette-yellow-dim',
  '--skip-yellow-dimmer-color': '--skip-palette-yellow-dimmer',
  '--skip-pink-color': '--skip-palette-pink',
  '--skip-pink-dim-color': '--skip-palette-pink-dim',
  '--skip-pink-dimmer-color': '--skip-palette-pink-dimmer',
  '--skip-orange-color': '--skip-palette-orange',
  '--skip-orange-dim-color': '--skip-palette-orange-dim',
  '--skip-orange-dimmer-color': '--skip-palette-orange-dimmer',
  '--skip-on-orange-color': '--skip-on-palette-orange',
  '--skip-grey-color': '--skip-palette-grey',
  '--skip-grey-dim-color': '--skip-palette-grey-dim',
  '--skip-grey-dimmer-color': '--skip-palette-grey-dimmer',
  '--skip-on-grey-color': '--skip-on-palette-grey',
  '--skip-port-color': '--skip-port',
  '--skip-on-port-color': '--skip-on-port',
  '--skip-starboard-color': '--skip-starboard',
  '--skip-on-starboard-color': '--skip-on-starboard',
  '--skip-zone-nominal-color': '--skip-zone-nominal',
  '--skip-zone-alert-color': '--skip-zone-alert',
  '--skip-zone-warn-color': '--skip-zone-warn',
  '--skip-zone-alarm-color': '--skip-zone-alarm',
  '--skip-zone-emergency-color': '--skip-zone-emergency',
};

/**
 * Runs the installed Sass CLI in a child process: Sass's JS API refuses to compile when it sees
 * jsdom's window, and the global test setup needs jsdom.
 */
function sass(args: string[], input?: string): string {
  return execFileSync(
    execPath,
    ['node_modules/sass/sass.js', '--load-path=.', '--load-path=node_modules', '--quiet', '--no-source-map', ...args],
    { input, encoding: 'utf8', stdio: 'pipe' },
  );
}
const VAR_REFERENCE = /^var\((--[\w-]+)\)$/;
const OPAQUE_HEX = /^#[0-9a-fA-F]{6}$/;

/** Custom-property declarations of every rule whose selector is exactly `selector`, in source order. */
function declarationsOf(css: string, selector: string): Map<string, string> {
  const declarations = new Map<string, string>();
  for (const [, ruleSelector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (ruleSelector.trim() !== selector) { continue; }
    for (const [, name, value] of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
      declarations.set(name, value.trim());
    }
  }
  return declarations;
}

function resolve(block: Map<string, string>, name: string, seen: string[] = []): string | undefined {
  const value = block.get(name);
  const reference = value?.match(VAR_REFERENCE);
  if (!reference) { return value; }
  if (seen.includes(name)) { return undefined; }
  return resolve(block, reference[1], [...seen, name]);
}

function relativeLuminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  const channel = (c: number): number => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

function contrastRatio(a: string, b: string): number {
  const [lighter, darker] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
}

const onPartner = (fill: string): string => `--skip-on-${fill.slice('--skip-'.length)}`;
const tokenNames: string[] = THEME_TOKENS.map(token => token.name);
const stableNames = THEME_TOKENS.filter(token => token.tier === 'stable').map(token => token.name);
const stableFills = THEME_TOKENS.filter(token => token.tier === 'stable' && token.fill).map(token => token.name);

describe('theme tokens', () => {
  let css = '';
  let blocks: Record<Theme, Map<string, string>>;

  beforeAll(() => {
    css = sass(['src/styles.scss']);
    blocks = {
      dark: declarationsOf(css, THEME_BLOCKS.dark),
      light: declarationsOf(css, THEME_BLOCKS.light),
      night: declarationsOf(css, THEME_BLOCKS.night),
    };
  }, 60_000);

  it('pins the stable tier', () => {
    expect([...stableNames].sort()).toEqual([...EXPECTED_STABLE].sort());
  });

  it('lists each token once', () => {
    expect(new Set(tokenNames).size).toBe(tokenNames.length);
  });

  it('pairs every stable fill with a stable on-* token', () => {
    for (const fill of stableFills) {
      expect(stableNames, `${fill} has no stable ink`).toContain(onPartner(fill));
    }
  });

  it('declares every token with a non-empty value in every theme block', () => {
    for (const [theme, block] of Object.entries(blocks)) {
      for (const name of tokenNames) {
        expect(resolve(block, name), `${name} in ${theme}`).toBeTruthy();
      }
    }
  });

  it('declares every var() reference in every theme block, resolving within the block', () => {
    const references = [...blocks.dark].filter(([, value]) => VAR_REFERENCE.test(value));
    expect(references.length).toBeGreaterThan(0);
    for (const [theme, block] of Object.entries(blocks)) {
      for (const [name, value] of references) {
        expect(block.get(name), `${name} in ${theme}`).toBe(value);
        expect(resolve(block, name), `${name} resolves in ${theme}`).toBeTruthy();
      }
    }
  });

  it('compiles every stable token to an opaque 6-digit hex in every theme', () => {
    for (const [theme, block] of Object.entries(blocks)) {
      for (const name of stableNames) {
        expect(resolve(block, name), `${name} in ${theme}`).toMatch(OPAQUE_HEX);
      }
    }
  });

  it('gives every stable fill and its ink AA text contrast in the dark and light themes', () => {
    for (const theme of CONTRAST_THEMES) {
      for (const fill of stableFills) {
        const ratio = contrastRatio(resolve(blocks[theme], fill)!, resolve(blocks[theme], onPartner(fill))!);
        expect(ratio, `${fill} in ${theme}`).toBeGreaterThanOrEqual(WCAG_AA_TEXT_CONTRAST);
      }
    }
  });

  it('emits each old colour name as a reference to its token', () => {
    for (const [theme, block] of Object.entries(blocks)) {
      for (const [oldName, token] of Object.entries(OLD_TO_NEW)) {
        expect(block.get(oldName), `${oldName} in ${theme}`).toBe(`var(${token})`);
      }
    }
  });

  it('emits no --skip-* property outside the token list, the old-name table and the non-colour list', () => {
    const known = new Set([...tokenNames, ...Object.keys(OLD_TO_NEW), ...NON_COLOUR_PROPERTIES]);
    const emitted = new Set([...css.matchAll(/(--skip-[\w-]+)\s*:/g)].map(match => match[1]));
    expect([...emitted].filter(name => !known.has(name))).toEqual([]);
  });

  it('fails the build when a theme map lacks a token key', () => {
    const source = `
      @use 'sass:map';
      @use 'src/themes/m3dark' as dark;
      @use 'src/themes/tokens';
      :root { @include tokens.emit(map.remove(dark.$skip-dark-color, on-zone-alarm)); }
    `;
    expect(() => sass(['--stdin'], source)).toThrow(/no "on-zone-alarm" entry for --skip-on-zone-alarm/);
  });
});
