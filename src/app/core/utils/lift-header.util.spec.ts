import { describe, expect, it } from 'vitest';
import { TACK_DEADBAND_RAD, liftHeaderReadout, nextTack } from './lift-header.util';

const DEG = Math.PI / 180;

/** The readout for a shift and a TWA, both in degrees, as the widget composes them. */
const readoutFor = (shiftDeg: number, twaDeg: number) => {
  const tack = nextTack(twaDeg * DEG, null);
  return liftHeaderReadout(tack === null ? null : shiftDeg * DEG * tack);
};

describe('lift/header readout', () => {
  it.each([
    // A veer (positive shift) lifts on starboard and heads on port, upwind and downwind alike.
    [5, 45, 'LIFT', '+5°'],
    [5, 150, 'LIFT', '+5°'],
    [5, -45, 'HEADER', '−5°'],
    [5, -150, 'HEADER', '−5°'],
    [-5, 45, 'HEADER', '−5°'],
    [-5, 150, 'HEADER', '−5°'],
    [-5, -45, 'LIFT', '+5°'],
    [-5, -150, 'LIFT', '+5°']
  ])('shift %s° at TWA %s° reads %s %s', (shift, twa, label, value) => {
    expect(readoutFor(shift, twa)).toEqual({ label, value });
  });

  it('takes a TWA past 180° as port, as a wrapped 0..2π angle', () => {
    expect(readoutFor(5, 315)).toEqual({ label: 'HEADER', value: '−5°' });
  });

  it('rounds to whole degrees', () => {
    expect(readoutFor(4.6, 45)).toEqual({ label: 'LIFT', value: '+5°' });
    expect(readoutFor(6.4, -45)).toEqual({ label: 'HEADER', value: '−6°' });
  });

  it('reads SHIFT 0° for a shift that rounds to zero on either side', () => {
    expect(readoutFor(0.2, 45)).toEqual({ label: 'SHIFT', value: '0°' });
    expect(readoutFor(0.2, -45)).toEqual({ label: 'SHIFT', value: '0°' });
    expect(readoutFor(0, 45)).toEqual({ label: 'SHIFT', value: '0°' });
  });

  it('reads SHIFT -- without a shift', () => {
    expect(liftHeaderReadout(null)).toEqual({ label: 'SHIFT', value: '--' });
  });

  it('reads SHIFT -- for wind near dead ahead or dead astern before any tack has been seen', () => {
    expect(readoutFor(5, 0)).toEqual({ label: 'SHIFT', value: '--' });
    expect(readoutFor(5, 178)).toEqual({ label: 'SHIFT', value: '--' });
  });
});

describe('nextTack', () => {
  const tackAfter = (previous: 1 | -1 | null, ...twasDeg: number[]): 1 | -1 | null =>
    twasDeg.reduce<1 | -1 | null>((tack, twa) => nextTack(twa * DEG, tack), previous);

  it('is 10° either side of dead ahead and dead astern', () => {
    expect(TACK_DEADBAND_RAD).toBeCloseTo(10 * DEG, 12);
  });

  it('keeps starboard while TWA wobbles across dead astern', () => {
    expect(tackAfter(1, 179, -179, 179, -179)).toBe(1);
  });

  it('switches to port once a gybe takes TWA clear of dead astern', () => {
    expect(tackAfter(1, 175, -160)).toBe(-1);
  });

  it('keeps port while TWA wobbles across dead ahead', () => {
    expect(tackAfter(-1, 5, -5)).toBe(-1);
  });

  it('has no tack for a first sample near dead astern or dead ahead', () => {
    expect(tackAfter(null, 178)).toBeNull();
    expect(tackAfter(null, -3)).toBeNull();
  });

  it('takes a tack at exactly 10° and 170° off the bow, on either side', () => {
    expect(tackAfter(-1, 10)).toBe(1);
    expect(tackAfter(-1, 170)).toBe(1);
    expect(tackAfter(1, -10)).toBe(-1);
    expect(tackAfter(1, -170)).toBe(-1);
  });

  it('keeps the tack just inside the deadband', () => {
    expect(tackAfter(-1, 9.9)).toBe(-1);
    expect(tackAfter(-1, 170.1)).toBe(-1);
  });

  it('reads a wrapped 0..2π angle past 180° as port', () => {
    expect(tackAfter(1, 315)).toBe(-1);
    expect(tackAfter(1, 181)).toBe(1);
  });

  it('keeps the tack on a non-finite TWA', () => {
    expect(nextTack(Number.NaN, 1)).toBe(1);
    expect(nextTack(Number.NaN, null)).toBeNull();
  });
});
