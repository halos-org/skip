import { normalizeRadians } from './polar-overlay.util';

/** The Wind Steer lift/header corner readout: a small label above a large value. */
export interface LiftHeaderReadout {
  readonly label: 'LIFT' | 'HEADER' | 'SHIFT';
  readonly value: string;
}

const RAD_TO_DEG = 180 / Math.PI;
const MINUS = '−';

/**
 * Half-width of the bands around dead ahead and dead astern where TWA noise must not change the
 * tack, rad: wider than a wind instrument's wobble at a steady heading, narrow enough that a
 * broad reach still has a tack.
 */
export const TACK_DEADBAND_RAD = 10 * Math.PI / 180;
// Wrapping a TWA into −π..π moves it by float noise, so a TWA exactly on a band edge counts as outside.
const BAND_EDGE_TOLERANCE_RAD = 1e-9;

/**
 * The tack after a boat-relative true wind angle, rad: 1 starboard (wind from the right), -1 port.
 * A new tack is taken only with the wind at least TACK_DEADBAND_RAD off the bow and the stern;
 * inside those bands the previous tack holds, so a run or a luff does not flip it on noise.
 * Null until a tack has been seen.
 */
export function nextTack(twa: number, previous: 1 | -1 | null): 1 | -1 | null {
  if (!Number.isFinite(twa)) return previous;
  const signed = normalizeRadians(twa + Math.PI) - Math.PI;
  const offBow = Math.abs(signed);
  const band = TACK_DEADBAND_RAD - BAND_EDGE_TOLERANCE_RAD;
  if (offBow < band || offBow > Math.PI - band) return previous;
  return signed > 0 ? 1 : -1;
}

/**
 * The readout for a tack-relative wind shift (shift × tack), rad: positive lifts, negative heads.
 * Whole degrees; a shift that rounds to zero reads SHIFT 0°, and no shift reads SHIFT --.
 */
export function liftHeaderReadout(lift: number | null): LiftHeaderReadout {
  if (lift === null || !Number.isFinite(lift)) return { label: 'SHIFT', value: '--' };
  const degrees = Math.round(lift * RAD_TO_DEG);
  if (degrees > 0) return { label: 'LIFT', value: `+${degrees}°` };
  if (degrees < 0) return { label: 'HEADER', value: `${MINUS}${-degrees}°` };
  return { label: 'SHIFT', value: '0°' };
}
