/**
 * Writing points as text and reading them back, for ciphertexts and keys that are copied,
 * pasted and downloaded. Small curves use the classroom form "(x, y)". Large curves use
 * the compressed form of the SEC 1 standard: 02 or 03 (y even or odd) followed by x in
 * hexadecimal, which is half as long; y is recovered with a square root mod p.
 */
import { createCurve, rightHandSide, type Curve } from './curve.ts';
import { EccError } from './errors.ts';
import { bitLength, mod, sqrtMod } from './modular.ts';
import { parseInteger } from './parse.ts';
import { isOnCurve, type Point } from './point.ts';

/** Curves with a p of more bits than this use the compressed hexadecimal form. */
export const COMPACT_ABOVE_BITS = 32;

/** Does this curve write its points in the compressed form? */
export function usesCompactPoints(curve: Curve): boolean {
  return bitLength(curve.p) > COMPACT_ABOVE_BITS;
}

/** Number of hexadecimal digits needed for any value mod p. */
function hexDigits(p: bigint): number {
  return Math.ceil(bitLength(p - 1n) / 8) * 2;
}

/**
 * Write a point.
 *
 * @param curve - the curve the point is on.
 * @param point - the point; null is the point at infinity.
 * @returns "O", "(x,y)" on small curves, or "02…"/"03…" (compressed) on large ones.
 */
export function pointToText(curve: Curve, point: Point): string {
  if (point === null) return 'O';
  if (!usesCompactPoints(curve)) return `(${point.x},${point.y})`;
  const prefix = point.y % 2n === 0n ? '02' : '03';
  return prefix + point.x.toString(16).padStart(hexDigits(curve.p), '0');
}

/**
 * Read a point written by {@link pointToText}, or in the uncompressed SEC 1 form
 * (04 followed by x and y), and check that it is on the curve.
 *
 * @param curve - the curve the point must be on.
 * @param text - the written point.
 * @param label - what the point is, for messages (for example "C1 of pair 3").
 * @returns the point (null for O).
 * @throws EccError('CIPHERTEXT') when the text is not a point of this curve.
 */
export function textToPoint(curve: Curve, text: string, label: string): Point {
  const value = text.trim();
  if (/^o$/i.test(value)) return null;

  const pair = value.match(/^\(\s*([^,()]+?)\s*,\s*([^,()]+?)\s*\)$/);
  if (pair) {
    let x: bigint;
    let y: bigint;
    try {
      x = parseInteger(pair[1]!, `x of ${label}`);
      y = parseInteger(pair[2]!, `y of ${label}`);
    } catch {
      throw new EccError('CIPHERTEXT', `${label} is not a point: "${shorten(value)}".`);
    }
    const point = { x, y };
    if (x < 0n || y < 0n || x >= curve.p || y >= curve.p || !isOnCurve(curve, point)) {
      throw new EccError('CIPHERTEXT', `${label} ${shorten(value)} is not a point of this curve.`);
    }
    return point;
  }

  const hex = value.replace(/^0x/i, '');
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length < 4) {
    throw new EccError('CIPHERTEXT', `${label} is not a point: "${shorten(value)}".`);
  }
  const digits = hexDigits(curve.p);
  const prefix = hex.slice(0, 2);
  if ((prefix === '02' || prefix === '03') && hex.length === 2 + digits) {
    const x = BigInt(`0x${hex.slice(2)}`);
    const y = x < curve.p ? sqrtMod(rightHandSide(curve, x), curve.p) : null;
    if (y === null) {
      throw new EccError('CIPHERTEXT', `${label} is not a point of this curve (no y for its x).`);
    }
    // Choose the root whose parity matches the prefix: 02 even, 03 odd.
    const wantOdd = prefix === '03';
    const point = { x, y: (y % 2n === 1n) === wantOdd ? y : mod(-y, curve.p) };
    return point;
  }
  if (prefix === '04' && hex.length === 2 + 2 * digits) {
    const point = {
      x: BigInt(`0x${hex.slice(2, 2 + digits)}`),
      y: BigInt(`0x${hex.slice(2 + digits)}`),
    };
    if (point.x >= curve.p || point.y >= curve.p || !isOnCurve(curve, point)) {
      throw new EccError('CIPHERTEXT', `${label} is not a point of this curve.`);
    }
    return point;
  }
  throw new EccError(
    'CIPHERTEXT',
    `${label} has the wrong length or prefix for this curve: "${shorten(value)}".`,
  );
}

/** Cut a long value for a message. */
function shorten(text: string): string {
  return text.length > 40 ? `${text.slice(0, 18)}…${text.slice(-18)}` : text;
}

/**
 * Write a whole number: decimal on small curves, hexadecimal with 0x on large ones.
 *
 * @param curve - decides the style.
 * @param value - the number.
 * @returns the text.
 */
export function numberToText(curve: Curve, value: bigint): string {
  return usesCompactPoints(curve) ? `0x${value.toString(16)}` : value.toString();
}

/**
 * Build a curve from the three numbers of a ciphertext header.
 *
 * @throws EccError('CIPHERTEXT') when they are not a valid curve.
 */
export function curveFromText(p: string, a: string, b: string): Curve {
  try {
    return createCurve(parseInteger(p, 'p'), parseInteger(a, 'a'), parseInteger(b, 'b'));
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'invalid values';
    throw new EccError('CIPHERTEXT', `The curve in the ciphertext is not valid: ${reason}`);
  }
}
