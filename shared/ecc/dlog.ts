/**
 * The discrete logarithm problem, the hard problem behind ECC, and the key exchange built on
 * it. Given P and Q = kP, finding k is easy on a classroom curve by trying k = 1, 2, 3, …,
 * and hopeless on a 256-bit curve; this module does the trying (with a step limit), so the
 * app can show both. ECDH is here too: two scalar multiplications per person.
 */
import { EccError } from './errors.ts';
import { add, multiply, pointsEqual, type AffinePoint, type Point } from './point.ts';
import type { Curve } from './curve.ts';

/** The outcome of a search for k with Q = kP. */
export interface DiscreteLogResult {
  /** The smallest k ≥ 1 with kP = Q, or null when there is none or the limit was reached. */
  k: bigint | null;
  /** How many multiples of P were computed. */
  tries: number;
  /** The order of P, when the search went all the way round to O. */
  order: bigint | null;
  /** True when the search stopped at the step limit without an answer. */
  gaveUp: boolean;
}

/**
 * Find k with kP = Q by computing P, 2P, 3P, … (each by one addition).
 *
 * Formula: (k + 1)P = kP + P; stop when kP = Q, or when kP = O (then k is the order of P,
 * and Q is not a multiple of P unless Q = O).
 *
 * @param curve - the curve.
 * @param P - the base point.
 * @param Q - the point whose logarithm is wanted.
 * @param limit - the most multiples to try (protects the page on large curves).
 * @returns k (or null), the number of tries, and the order of P when it was reached.
 * @throws EccError('BAD_ARGUMENT') when P is O.
 */
export function discreteLog(
  curve: Curve,
  P: AffinePoint,
  Q: Point,
  limit: number,
): DiscreteLogResult {
  if (P === null) throw new EccError('BAD_ARGUMENT', 'P must not be O.');
  let multiple: Point = P;
  for (let k = 1; k <= limit; k += 1) {
    if (pointsEqual(multiple, Q)) return { k: BigInt(k), tries: k, order: null, gaveUp: false };
    if (multiple === null) {
      // Back at O: every multiple of P has been seen.
      return { k: null, tries: k, order: BigInt(k), gaveUp: false };
    }
    multiple = add(curve, multiple, P);
  }
  return { k: null, tries: limit, order: null, gaveUp: true };
}

/** Both sides of an elliptic curve Diffie–Hellman key exchange. */
export interface KeyExchange {
  /** Alice's public point A = aG. */
  A: Point;
  /** Bob's public point B = bG. */
  B: Point;
  /** What Alice computes: aB. */
  aliceShared: Point;
  /** What Bob computes: bA. */
  bobShared: Point;
}

/**
 * Elliptic curve Diffie–Hellman.
 *
 * Formula: A = aG, B = bG; Alice computes aB = abG and Bob computes bA = baG, the same point.
 *
 * @param curve - the curve.
 * @param G - the agreed base point.
 * @param a - Alice's secret.
 * @param b - Bob's secret.
 * @returns the public points and both computations of the shared point.
 * @throws EccError('KEY') when a secret is below 1.
 */
export function keyExchange(curve: Curve, G: AffinePoint, a: bigint, b: bigint): KeyExchange {
  if (a < 1n || b < 1n) throw new EccError('KEY', 'Both secrets must be at least 1.');
  const A = multiply(curve, a, G);
  const B = multiply(curve, b, G);
  return { A, B, aliceShared: multiply(curve, a, B), bobShared: multiply(curve, b, A) };
}
