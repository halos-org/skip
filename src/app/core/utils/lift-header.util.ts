import { normalizeRadians } from './polar-overlay.util';

/** The Wind Steer lift/header corner readout: a small label above a large value. */
export interface LiftHeaderReadout {
  readonly label: 'LIFT' | 'HEADER' | 'SHIFT';
  readonly value: string;
}

const RAD_TO_DEG = 180 / Math.PI;
const MINUS = '−';

/**
 * The tack of a boat-relative true wind angle, rad: 1 for starboard (wind from the right), -1 for
 * port, null with the wind dead ahead or dead astern, where the boat is on neither.
 */
export function tackSign(twa: number): 1 | -1 | null {
  if (!Number.isFinite(twa)) return null;
  const signed = normalizeRadians(twa + Math.PI) - Math.PI;
  if (signed === 0 || signed === -Math.PI) return null;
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
