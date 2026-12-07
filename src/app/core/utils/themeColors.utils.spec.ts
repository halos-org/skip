import { describe, expect, it } from 'vitest';
import type { ITheme } from '../services/app-service';
import { THEME_TOKENS } from '../constants/theme-tokens.const';
import {
  ITHEME_FIELD_TOKENS,
  PAGE_TOKEN_NAMES,
  PageThemeTokenMap,
  applyWidgetAccent,
  getColors,
  themeFromTokens,
  widgetAccentProperties,
  widgetThemeTokens,
} from './themeColors.utils';

const COLOR_OPTIONS = ['contrast', 'blue', 'green', 'orange', 'yellow', 'pink', 'purple', 'grey'];
const HEX_RADIX = 16;
const HEX_DIGITS = 6;

// A distinct value per token, so a lookup through the wrong token shows up as a wrong value.
function pageTokens(): PageThemeTokenMap {
  return Object.fromEntries(
    PAGE_TOKEN_NAMES.map((name, index) => [name, `#${(index + 1).toString(HEX_RADIX).padStart(HEX_DIGITS, '0')}`])
  ) as PageThemeTokenMap;
}

// The ITheme fields getColors() returned for each option before it read the shared table.
const LEGACY_GET_COLORS_FIELDS: Record<string, [keyof ITheme, keyof ITheme, keyof ITheme]> = {
  contrast: ['contrast', 'contrastDim', 'contrastDimmer'],
  blue: ['blue', 'blueDim', 'blueDimmer'],
  green: ['green', 'greenDim', 'greenDimmer'],
  pink: ['pink', 'pinkDim', 'pinkDimmer'],
  orange: ['orange', 'orangeDim', 'orangeDimmer'],
  purple: ['purple', 'purpleDim', 'purpleDimmer'],
  yellow: ['yellow', 'yellowDim', 'yellowDimmer'],
  grey: ['grey', 'greyDim', 'greyDimmer'],
};

describe('themeFromTokens', () => {
  it('fills every ITheme field from its token', () => {
    const tokens = pageTokens();
    const theme = themeFromTokens(tokens);
    for (const [field, token] of Object.entries(ITHEME_FIELD_TOKENS)) {
      expect(theme[field as keyof ITheme]).toBe(tokens[token]);
    }
  });

  it('maps every ITheme field to a distinct token', () => {
    const tokens = Object.values(ITHEME_FIELD_TOKENS);
    expect(new Set(tokens).size).toBe(tokens.length);
  });
});

describe('getColors', () => {
  const theme = themeFromTokens(pageTokens());

  it.each(COLOR_OPTIONS)('returns the same ITheme fields for %s as before', option => {
    const [color, dim, dimmer] = LEGACY_GET_COLORS_FIELDS[option];
    expect(getColors(option, theme)).toEqual({ color: theme[color], dim: theme[dim], dimmer: theme[dimmer] });
  });

  it.each(['red', '', 'toString', 'constructor'])('falls back to contrast for the unknown value %j', option => {
    expect(getColors(option, theme)).toEqual(getColors('contrast', theme));
  });
});

describe('widgetAccentProperties', () => {
  it('points the accent of a blue widget at the blue palette tokens', () => {
    expect(widgetAccentProperties('blue')).toEqual({
      '--skip-accent': 'var(--skip-palette-blue)',
      '--skip-accent-dim': 'var(--skip-palette-blue-dim)',
      '--skip-accent-dimmer': 'var(--skip-palette-blue-dimmer)',
      '--skip-on-accent': 'var(--skip-on-palette-blue)',
    });
  });

  it('maps contrast to the surface ink, and on-accent to the surface', () => {
    expect(widgetAccentProperties('contrast')).toEqual({
      '--skip-accent': 'var(--skip-on-surface)',
      '--skip-accent-dim': 'var(--skip-on-surface-dim)',
      '--skip-accent-dimmer': 'var(--skip-on-surface-dimmer)',
      '--skip-on-accent': 'var(--skip-surface)',
    });
  });

  it.each([undefined, null, '', 'red', 'hasOwnProperty'])('falls back to contrast for %j', color => {
    expect(widgetAccentProperties(color)).toEqual(widgetAccentProperties('contrast'));
  });
});

describe('applyWidgetAccent', () => {
  it('sets the accent tokens as inline custom properties, replacing earlier ones', () => {
    const element = document.createElement('div');
    applyWidgetAccent(element, 'blue');
    applyWidgetAccent(element, 'green');
    expect(element.style.getPropertyValue('--skip-accent')).toBe('var(--skip-palette-green)');
    expect(element.style.getPropertyValue('--skip-on-accent')).toBe('var(--skip-on-palette-green)');
  });
});

describe('widgetThemeTokens', () => {
  it('resolves the accent of a blue widget to the page blue', () => {
    const page = pageTokens();
    const tokens = widgetThemeTokens('blue', page);
    expect(tokens['--skip-accent']).toBe(page['--skip-palette-blue']);
    expect(tokens['--skip-accent-dim']).toBe(page['--skip-palette-blue-dim']);
    expect(tokens['--skip-accent-dimmer']).toBe(page['--skip-palette-blue-dimmer']);
    expect(tokens['--skip-on-accent']).toBe(page['--skip-on-palette-blue']);
  });

  it('resolves an unknown colour to the contrast accent', () => {
    const page = pageTokens();
    const tokens = widgetThemeTokens(undefined, page);
    expect(tokens['--skip-accent']).toBe(page['--skip-on-surface']);
    expect(tokens['--skip-on-accent']).toBe(page['--skip-surface']);
  });

  it('keeps every page token and holds only token-name keys', () => {
    const page = pageTokens();
    const tokens = widgetThemeTokens('green', page);
    expect(Object.keys(tokens).sort()).toEqual(THEME_TOKENS.map(token => token.name).sort());
    expect(tokens).toMatchObject(page);
    for (const field of Object.keys(ITHEME_FIELD_TOKENS)) {
      expect(tokens).not.toHaveProperty(field);
    }
  });

  it.each(COLOR_OPTIONS)('names the same colours as getColors() for %s', option => {
    const page = pageTokens();
    const tokens = widgetThemeTokens(option, page);
    expect(getColors(option, themeFromTokens(page))).toEqual({
      color: tokens['--skip-accent'],
      dim: tokens['--skip-accent-dim'],
      dimmer: tokens['--skip-accent-dimmer'],
    });
  });
});
