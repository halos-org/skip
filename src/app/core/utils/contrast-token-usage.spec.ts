import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * `--skip-on-surface` is the ink that contrasts with a surface. Used as a `background-color` it
 * pairs a theme's foreground against that same foreground: the light theme resolves it to #000000,
 * so the element renders black on black and its text disappears. That shipped once, in the Racer
 * Timer's start-time field. jsdom resolves neither `var()` nor themes, so guard the source instead.
 * The dim and dimmer inks are translucent tints and stay allowed as backgrounds.
 */
const BACKGROUND_DECLARATION = /background(-color)?\s*:/;
const SURFACE_INK = /--skip-on-surface(?![\w-])/;

const scssFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap(entry => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) { return scssFiles(path); }
    return path.endsWith('.scss') ? [path] : [];
  });

/** 1-based line numbers of `source` that put the surface ink on a background. */
const inkBackgroundLines = (source: string): number[] =>
  source.split('\n').flatMap((text, i) =>
    BACKGROUND_DECLARATION.test(text) && SURFACE_INK.test(text) ? [i + 1] : []);

describe('contrast token usage', () => {
  it('flags the surface ink on a background line and nothing else', () => {
    const fixture = [
      '.field {',
      '  background-color: var(--skip-on-surface);',
      '  background: var(--skip-on-surface);',
      '  color: var(--skip-on-surface);',
      '  background-color: var(--skip-on-surface-dim);',
      '  background: var(--skip-on-surface-dimmer);',
      '  background-color: var(--skip-surface);',
      '}',
    ].join('\n');

    expect(inkBackgroundLines(fixture)).toEqual([2, 3]);
  });

  it('never uses the surface ink as a background', () => {
    const files = scssFiles('src');
    // Without this the scan can silently find nothing and the test passes on an empty list.
    expect(files.length, 'no SCSS files scanned — is the working directory the repo root?')
      .toBeGreaterThan(20);

    const offenders = files.flatMap(path =>
      inkBackgroundLines(readFileSync(path, 'utf8')).map(line => `${path}:${line}`));

    expect(offenders).toEqual([]);
  });
});
