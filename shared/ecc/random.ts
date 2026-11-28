/**
 * Random numbers for keys and for the one-time value k of each encryption. They come from
 * the platform's cryptographically secure generator (crypto.getRandomValues, available in
 * browsers and in Node.js), and every range is sampled without bias. The source can be
 * replaced, so tests can check the sampling with known bytes.
 */
import { bitLength } from './modular.ts';
import { EccError } from './errors.ts';

/** Fills a byte array with random bytes. */
export type RandomSource = (bytes: Uint8Array<ArrayBuffer>) => void;

/** The platform's secure generator. */
export const secureRandom: RandomSource = (bytes) => {
  globalThis.crypto.getRandomValues(bytes);
};

/**
 * Greatest common divisor.
 *
 * Formula: Euclid's algorithm, gcd(a, b) = gcd(b, a mod b), with gcd(a, 0) = |a|.
 *
 * @param a - any integer.
 * @param b - any integer.
 * @returns gcd(a, b), never negative.
 */
export function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) [x, y] = [y, x % y];
  return x;
}

/**
 * A uniformly random integer in 0 … n − 1.
 *
 * Method: rejection sampling. Draw as many random bits as n has; if the number is n or
 * more, draw again. Taking the number "mod n" instead would make small values slightly
 * more likely (modulo bias), which matters for keys. On average fewer than two draws are
 * needed, because n is at least half of the largest number with that many bits.
 *
 * @param n - the size of the range, at least 1.
 * @param source - where random bytes come from (the secure generator by default).
 * @returns the random number.
 * @throws EccError('BAD_ARGUMENT') when n < 1.
 */
export function randomBelow(n: bigint, source: RandomSource = secureRandom): bigint {
  if (n < 1n) throw new EccError('BAD_ARGUMENT', 'The range for a random number must be positive.');
  if (n === 1n) return 0n;
  const bits = bitLength(n - 1n);
  const bytes = new Uint8Array(Math.ceil(bits / 8));
  // Keep only as many bits as n − 1 needs, so a draw is below n at least half of the time.
  const extra = bytes.length * 8 - bits;
  for (;;) {
    source(bytes);
    bytes[0] = bytes[0]! & (0xff >> extra);
    let value = 0n;
    for (const byte of bytes) value = (value << 8n) | BigInt(byte);
    if (value < n) return value;
  }
}

/**
 * A uniformly random integer in 1 … n − 1 that shares no factor with n.
 *
 * Why coprime: when the order n of the base point G is not prime, a key or a k that shares
 * a factor with n lands in a smaller subgroup, where kPB can be O and the message would be
 * sent unencrypted. For a prime n every value in range is coprime, so nothing is skipped.
 *
 * @param n - the order of the base point, at least 2.
 * @param source - where random bytes come from.
 * @returns the random value.
 * @throws EccError('BAD_ARGUMENT') when n < 2.
 */
export function randomUnit(n: bigint, source: RandomSource = secureRandom): bigint {
  if (n < 2n) throw new EccError('BAD_ARGUMENT', 'The order of the base point must be at least 2.');
  for (;;) {
    const value = randomBelow(n, source);
    if (value !== 0n && gcd(value, n) === 1n) return value;
  }
}
