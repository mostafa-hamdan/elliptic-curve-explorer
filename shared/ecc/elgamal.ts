/**
 * EC ElGamal, the encryption scheme of the lecture (Stallings, chapter 10):
 *   Bob's private key nB (1 ≤ nB < n), public key PB = nB·G.
 *   Alice encrypts a message point Pm with a fresh random k: Cm = {C1, C2} = {kG, Pm + kPB}.
 *   Bob decrypts: Pm = C2 − nB·C1, because nB·C1 = nB·k·G = k·PB.
 * Here G is the base point and n its order (the smallest n ≥ 1 with nG = O). When n is not
 * prime, a key or a k sharing a factor with n can make kPB = O, and then C2 = Pm: the
 * message would travel unencrypted. Random values avoid this; typed ones are warned about.
 */
import type { Curve } from './curve.ts';
import { EccError } from './errors.ts';
import { add, isOnCurve, multiply, negate, type AffinePoint, type Point } from './point.ts';
import { gcd, randomBelow, randomUnit, secureRandom, type RandomSource } from './random.ts';

/** The public setting both sides agree on: the curve, the base point and its order. */
export interface ElGamalDomain {
  curve: Curve;
  G: AffinePoint;
  /** The order of G, or null when it is unknown (a large curve typed by hand). */
  n: bigint | null;
}

/** One encrypted message point, with what was used to make it. */
export interface EncryptedPoint {
  /** The one-time random value. */
  k: bigint;
  /** The message point. */
  Pm: Point;
  /** C1 = kG. */
  C1: Point;
  /** kPB, the mask added to Pm. */
  kPB: Point;
  /** C2 = Pm + kPB. */
  C2: Point;
  /** True when kPB = O, so C2 = Pm: this point was sent unencrypted. */
  exposed: boolean;
}

/**
 * Check a private key or a k typed by hand, and explain any weakness.
 *
 * @param domain - the curve, G and n.
 * @param value - the number.
 * @param role - "key" for nB, "k" for the one-time value.
 * @returns a warning to show, or null when the value is fine.
 * @throws EccError('KEY') when the value is out of range: 1 ≤ value < n (or ≥ 1 when n is
 *         unknown).
 */
export function scalarWarning(
  domain: ElGamalDomain,
  value: bigint,
  role: 'key' | 'k',
): string | null {
  const name = role === 'key' ? 'The private key nB' : 'k';
  if (value < 1n) throw new EccError('KEY', `${name} must be at least 1.`);
  const { n } = domain;
  if (n === null) return null;
  if (value >= n) {
    throw new EccError('KEY', `${name} must be smaller than the order of G, n = ${n}.`);
  }
  const shared = gcd(value, n);
  if (shared === 1n) return null;
  const order = n / shared;
  return role === 'key'
    ? `nB = ${value} shares the factor ${shared} with n = ${n}, so PB = nB·G has order only ${order}. Then every k that is a multiple of ${order} gives kPB = O and C2 = Pm: that message point would be sent unencrypted. Generated keys never share a factor with n.`
    : `k = ${value} shares the factor ${shared} with n = ${n}. If the order of PB divides k, then kPB = O and C2 = Pm: the message point is sent unencrypted. Generated values of k never share a factor with n.`;
}

/**
 * Bob's public key.
 *
 * Formula: PB = nB·G (double-and-add).
 *
 * @param domain - the curve, G and n.
 * @param nB - the private key.
 * @returns PB.
 * @throws EccError('KEY') when nB is out of range or PB = O.
 */
export function publicKeyOf(domain: ElGamalDomain, nB: bigint): AffinePoint {
  scalarWarning(domain, nB, 'key');
  const PB = multiply(domain.curve, nB, domain.G);
  if (PB === null) {
    throw new EccError('KEY', `nB·G = O for nB = ${nB}, which is not usable as a public key.`);
  }
  return PB;
}

/**
 * Check a public key received from someone else.
 *
 * @param domain - the curve, G and n.
 * @param PB - the key.
 * @returns a warning when PB is not a multiple of G, or null.
 * @throws EccError('KEY') when PB is O or not on the curve.
 */
export function publicKeyWarning(domain: ElGamalDomain, PB: Point): string | null {
  if (PB === null) throw new EccError('KEY', 'The public key cannot be the point at infinity O.');
  if (!isOnCurve(domain.curve, PB))
    throw new EccError('KEY', 'The public key is not on the curve.');
  if (domain.n !== null && multiply(domain.curve, domain.n, PB) !== null) {
    return 'This public key is not a multiple of G (n·PB ≠ O). Only someone who knows the matching private key for these exact values can decrypt.';
  }
  return null;
}

/**
 * A random private key: uniform in 1 … n − 1 and sharing no factor with n. When n is
 * unknown (a large curve typed by hand), uniform in 1 … p − 1 instead.
 *
 * @param domain - the curve, G and n.
 * @param source - random bytes (the secure generator by default).
 * @returns nB.
 */
export function randomPrivateKey(
  domain: ElGamalDomain,
  source: RandomSource = secureRandom,
): bigint {
  for (;;) {
    const nB =
      domain.n !== null
        ? randomUnit(domain.n, source)
        : randomBelow(domain.curve.p - 1n, source) + 1n;
    if (multiply(domain.curve, nB, domain.G) !== null) return nB;
  }
}

/**
 * A fresh random k for one message point, such that neither kG nor kPB is O (otherwise
 * C1 would be O, or C2 would equal the message point).
 *
 * @param domain - the curve, G and n.
 * @param PB - the receiver's public key.
 * @param source - random bytes.
 * @returns k.
 */
export function randomK(
  domain: ElGamalDomain,
  PB: Point,
  source: RandomSource = secureRandom,
): bigint {
  for (;;) {
    const k =
      domain.n !== null
        ? randomUnit(domain.n, source)
        : randomBelow(domain.curve.p - 1n, source) + 1n;
    if (multiply(domain.curve, k, domain.G) !== null && multiply(domain.curve, k, PB) !== null) {
      return k;
    }
  }
}

/**
 * Encrypt one message point.
 *
 * Formula: C1 = kG, C2 = Pm + kPB.
 *
 * @param domain - the curve, G and n.
 * @param PB - the receiver's public key.
 * @param Pm - the message point.
 * @param k - the one-time value, 1 ≤ k < n.
 * @returns the pair and the values used; `exposed` is true when kPB = O (C2 = Pm).
 * @throws EccError('KEY') when k is out of range or kG = O.
 */
export function encryptPoint(
  domain: ElGamalDomain,
  PB: Point,
  Pm: Point,
  k: bigint,
): EncryptedPoint {
  scalarWarning(domain, k, 'k');
  const C1 = multiply(domain.curve, k, domain.G);
  if (C1 === null) {
    throw new EccError('KEY', `kG = O for k = ${k}: k must not be a multiple of the order of G.`);
  }
  const kPB = multiply(domain.curve, k, PB);
  const C2 = add(domain.curve, Pm, kPB);
  return { k, Pm, C1, kPB, C2, exposed: kPB === null };
}

/**
 * Encrypt several message points.
 *
 * @param domain - the curve, G and n.
 * @param PB - the receiver's public key.
 * @param points - the message points.
 * @param options - `k` to use the same value for every point (insecure, for class examples
 *        and the manipulation lab); `source` for random bytes; `onProgress` after each point.
 * @returns one encrypted point per message point.
 */
export function encryptPoints(
  domain: ElGamalDomain,
  PB: Point,
  points: readonly Point[],
  options: { k?: bigint; source?: RandomSource; onProgress?: (done: number) => void } = {},
): EncryptedPoint[] {
  return points.map((Pm, index) => {
    let result: EncryptedPoint | null = null;
    if (options.k !== undefined) {
      result = encryptPoint(domain, PB, Pm, options.k);
    } else {
      // Draw k until neither kG nor kPB is O. The check costs nothing extra: both products
      // are needed for the encryption anyway. (With a prime n it never repeats.)
      while (result === null || result.C1 === null || result.exposed) {
        const k =
          domain.n !== null
            ? randomUnit(domain.n, options.source)
            : randomBelow(domain.curve.p - 1n, options.source) + 1n;
        const C1 = multiply(domain.curve, k, domain.G);
        if (C1 === null) continue;
        const kPB = multiply(domain.curve, k, PB);
        result = { k, Pm, C1, kPB, C2: add(domain.curve, Pm, kPB), exposed: kPB === null };
      }
    }
    options.onProgress?.(index + 1);
    return result;
  });
}

/**
 * Decrypt one pair.
 *
 * Formula: Pm = C2 − nB·C1, because nB·C1 = nB·k·G = k·nB·G = k·PB.
 *
 * @param curve - the curve.
 * @param nB - the private key.
 * @param C1 - kG.
 * @param C2 - Pm + kPB.
 * @returns the message point and the intermediate values, for the learning steps.
 */
export function decryptPoint(
  curve: Curve,
  nB: bigint,
  C1: Point,
  C2: Point,
): { mask: Point; negMask: Point; Pm: Point } {
  const mask = multiply(curve, nB, C1);
  const negMask = negate(curve, mask);
  return { mask, negMask, Pm: add(curve, C2, negMask) };
}
