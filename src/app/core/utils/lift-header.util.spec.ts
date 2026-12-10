import { describe, expect, it } from 'vitest';
import { liftHeaderReadout, tackSign } from './lift-header.util';

const DEG = Math.PI / 180;

/** The readout for a shift and a TWA, both in degrees, as the widget composes them. */
const readoutFor = (shiftDeg: number, twaDeg: number) => {
  const tack = tackSign(twaDeg * DEG);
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

  it('reads SHIFT -- for wind dead ahead or dead astern, where there is no tack', () => {
    expect(tackSign(0)).toBeNull();
    expect(tackSign(Math.PI)).toBeNull();
    expect(tackSign(-Math.PI)).toBeNull();
    expect(readoutFor(5, 0)).toEqual({ label: 'SHIFT', value: '--' });
  });

  it('has no tack for a non-finite TWA', () => {
    expect(tackSign(Number.NaN)).toBeNull();
  });
});
