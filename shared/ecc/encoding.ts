/**
 * Turning a message into points of the curve and back, the step before EC ElGamal can
 * encrypt it. Two methods from the lecture:
 * - Koblitz: a number m becomes the point whose x is m·K + j, for the first j in 0 … K − 1
 *   that makes x³ + ax + b a square; decoding is m = ⌊x / K⌋. Text is cut into chunks of
 *   bytes, one number per chunk. This needs a large p.
 * - Point table: each character is one point, chosen by its position in the sorted list of
 *   all points. This works on small classroom curves, with an alphabet that fits.
 */
import { rightHandSide, type Curve } from './curve.ts';
import { EccError } from './errors.ts';
import { legendreSymbol, sqrtMod } from './modular.ts';
import type { AffinePoint } from './point.ts';

/* ---------- Koblitz ---------- */

/** One try of Koblitz's method: x = m·K + j, and whether x³ + ax + b is a square there. */
export interface KoblitzTry {
  j: bigint;
  x: bigint;
  /** x³ + ax + b mod p. */
  rhs: bigint;
  /** Euler's criterion: rhs^((p − 1)/2) ≡ 1 (or rhs = 0). */
  square: boolean;
}

/** A number encoded with Koblitz's method, with every try along the way. */
export interface KoblitzEncoding {
  m: bigint;
  K: bigint;
  point: AffinePoint;
  tries: KoblitzTry[];
}

/** K used for text on large curves: all K tries fail with probability about 2⁻¹²⁸. */
export const TEXT_K = 128n;

/** The smallest K accepted for text: below it, a chunk fails too often (2⁻²⁰ ≈ one in a million). */
export const MIN_TEXT_K = 20n;

/**
 * Encode a number as a point with Koblitz's method.
 *
 * Formula: for j = 0, 1, …, K − 1 let x = m·K + j; the first x for which x³ + ax + b is a
 * square mod p (Euler's criterion) gives y = √(x³ + ax + b) mod p. Since x < (m + 1)·K, the
 * whole range must stay below p: (m + 1)·K < p.
 *
 * @param curve - a validated curve.
 * @param m - the number, 0 ≤ m.
 * @param K - the number of tries allowed, at least 1.
 * @returns the point and every try made.
 * @throws EccError('ENCODING') when m is out of range or no try works.
 */
export function koblitzEncode(curve: Curve, m: bigint, K: bigint): KoblitzEncoding {
  if (K < 1n) throw new EccError('ENCODING', 'K must be at least 1.');
  if (m < 0n) throw new EccError('ENCODING', 'The number m must not be negative.');
  if ((m + 1n) * K >= curve.p) {
    throw new EccError(
      'ENCODING',
      `m = ${m} is too large for K = ${K} on this curve: (m + 1)·K must stay below p = ${curve.p}.`,
    );
  }
  const tries: KoblitzTry[] = [];
  for (let j = 0n; j < K; j += 1n) {
    const x = m * K + j;
    const rhs = rightHandSide(curve, x);
    const square = rhs === 0n || legendreSymbol(rhs, curve.p) === 1;
    tries.push({ j, x, rhs, square });
    if (square) return { m, K, point: { x, y: sqrtMod(rhs, curve.p)! }, tries };
  }
  throw new EccError(
    'ENCODING',
    `None of the ${K} tries for m = ${m} gave a point. Choose a larger K or another m.`,
  );
}

/**
 * Decode a Koblitz point.
 *
 * Formula: m = ⌊x / K⌋.
 *
 * @param point - the point.
 * @param K - the K used to encode it.
 * @returns m.
 */
export function koblitzDecode(point: AffinePoint, K: bigint): bigint {
  return point.x / K;
}

/**
 * The K to use for text on this curve, or null when the curve is too small for Koblitz
 * text (a whole byte must fit with at least {@link MIN_TEXT_K} tries).
 *
 * @param p - the prime.
 * @returns K (at most {@link TEXT_K}) or null.
 */
export function textK(p: bigint): bigint | null {
  // One byte per chunk needs 256·K < p.
  const largest = (p - 1n) / 256n;
  const K = largest < TEXT_K ? largest : TEXT_K;
  return K >= MIN_TEXT_K ? K : null;
}

/**
 * How many bytes of text fit in one point.
 *
 * Formula: the largest L with 256^L · K < p, so every L-byte number m has (m + 1)·K < p.
 *
 * @param p - the prime.
 * @param K - the K in use.
 * @returns L, possibly 0.
 */
export function chunkBytes(p: bigint, K: bigint): number {
  let L = 0;
  while (256n ** BigInt(L + 1) * K < p) L += 1;
  return L;
}

/**
 * Cut bytes into numbers of L bytes each (the last one may be shorter), big-endian.
 *
 * @param bytes - the message bytes.
 * @param L - bytes per number, at least 1.
 * @returns one number per chunk.
 */
export function bytesToNumbers(bytes: Uint8Array, L: number): bigint[] {
  const numbers: bigint[] = [];
  for (let start = 0; start < bytes.length; start += L) {
    let value = 0n;
    for (const byte of bytes.subarray(start, start + L)) value = (value << 8n) | BigInt(byte);
    numbers.push(value);
  }
  return numbers;
}

/**
 * Turn the numbers back into bytes. The total length is needed, because a chunk that
 * starts with zero bytes gives a smaller number.
 *
 * @param numbers - one number per chunk.
 * @param L - bytes per chunk.
 * @param total - the number of bytes of the whole message.
 * @returns the bytes.
 * @throws EccError('ENCODING') when a number does not fit its chunk (wrong key, or the
 *         ciphertext was changed).
 */
export function numbersToBytes(numbers: bigint[], L: number, total: number): Uint8Array {
  if (total !== 0 && numbers.length !== Math.ceil(total / L)) {
    throw new EccError('ENCODING', 'The number of points does not match the message length.');
  }
  const bytes = new Uint8Array(total);
  numbers.forEach((value, index) => {
    const size = Math.min(L, total - index * L);
    if (value >= 256n ** BigInt(size)) {
      throw new EccError(
        'ENCODING',
        `Point ${index + 1} does not decode to text. The key is probably wrong, or the ciphertext was changed.`,
      );
    }
    let rest = value;
    for (let position = size - 1; position >= 0; position -= 1) {
      bytes[index * L + position] = Number(rest & 0xffn);
      rest >>= 8n;
    }
  });
  return bytes;
}

/* ---------- Point table ---------- */

/** The alphabets of the point table, from the largest to the smallest. */
export type TableAlphabet = 'bytes' | 'ascii' | 'letters';

/** How many points each alphabet needs, not counting O (no character ever maps to O). */
export const ALPHABET_SIZE: Record<TableAlphabet, number> = {
  bytes: 256,
  ascii: 95,
  letters: 27,
};

/** A short description of each alphabet, for the page and the ciphertext. */
export const ALPHABET_NAME: Record<TableAlphabet, string> = {
  bytes: 'any text (one byte of UTF-8 per point)',
  ascii: 'printable ASCII: letters, digits, space and punctuation',
  letters: 'the capital letters A to Z and the space',
};

/**
 * The largest alphabet a curve with this many points can carry.
 *
 * @param ordinaryPoints - the number of points other than O.
 * @returns the alphabet, or null when the curve is too small (fewer than 27 points).
 */
export function tableAlphabetFor(ordinaryPoints: number): TableAlphabet | null {
  if (ordinaryPoints >= ALPHABET_SIZE.bytes) return 'bytes';
  if (ordinaryPoints >= ALPHABET_SIZE.ascii) return 'ascii';
  if (ordinaryPoints >= ALPHABET_SIZE.letters) return 'letters';
  return null;
}

/**
 * The points in table order: by x, then by y.
 *
 * @param points - the points other than O, in any order.
 * @returns a sorted copy.
 */
export function tableOrder(points: readonly AffinePoint[]): AffinePoint[] {
  return [...points].sort((a, b) => (a.x === b.x ? (a.y < b.y ? -1 : 1) : a.x < b.x ? -1 : 1));
}

/**
 * Turn text into table positions.
 *
 * Alphabets: "letters" puts the space at 0 and A to Z at 1 to 26 (text is uppercased);
 * "ascii" puts the character with code c at c − 32; "bytes" uses the UTF-8 bytes 0 to 255.
 *
 * @param text - the message.
 * @param alphabet - the alphabet.
 * @returns one position per symbol.
 * @throws EccError('ENCODING') listing the characters the alphabet cannot write.
 */
export function textToSymbols(text: string, alphabet: TableAlphabet): number[] {
  if (alphabet === 'bytes') return [...new TextEncoder().encode(text)];
  const source = alphabet === 'letters' ? text.toUpperCase() : text;
  const refused = new Set<string>();
  const symbols: number[] = [];
  for (const character of source) {
    const code = character.codePointAt(0)!;
    if (alphabet === 'letters') {
      if (character === ' ') symbols.push(0);
      else if (code >= 65 && code <= 90) symbols.push(code - 64);
      else refused.add(character);
    } else if (code >= 32 && code <= 126) {
      symbols.push(code - 32);
    } else {
      refused.add(character);
    }
  }
  if (refused.size > 0) {
    const shown = [...refused]
      .slice(0, 8)
      .map((character) => (character === '\n' ? 'line break' : `"${character}"`))
      .join(', ');
    throw new EccError(
      'ENCODING',
      `This curve can only write ${ALPHABET_NAME[alphabet]}. Not allowed: ${shown}${refused.size > 8 ? ', …' : ''}.`,
    );
  }
  return symbols;
}

/**
 * Turn table positions back into text.
 *
 * @param symbols - the positions.
 * @param alphabet - the alphabet used to encode.
 * @returns the text.
 * @throws EccError('ENCODING') when a position is outside the alphabet or the bytes are not
 *         valid UTF-8: the key is probably wrong, or the ciphertext was changed.
 */
export function symbolsToText(symbols: number[], alphabet: TableAlphabet): string {
  const outside = symbols.findIndex((symbol) => symbol < 0 || symbol >= ALPHABET_SIZE[alphabet]);
  if (outside >= 0) {
    throw new EccError(
      'ENCODING',
      `Point ${outside + 1} is not one of the message points. The key is probably wrong, or the ciphertext was changed.`,
    );
  }
  if (alphabet === 'letters') {
    return symbols
      .map((symbol) => (symbol === 0 ? ' ' : String.fromCharCode(64 + symbol)))
      .join('');
  }
  if (alphabet === 'ascii')
    return symbols.map((symbol) => String.fromCharCode(symbol + 32)).join('');
  return decodeUtf8(Uint8Array.from(symbols));
}

/**
 * Read bytes as UTF-8, refusing anything that is not valid UTF-8.
 *
 * @throws EccError('ENCODING') when the bytes are not valid UTF-8.
 */
export function decodeUtf8(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new EccError(
      'ENCODING',
      'The decrypted bytes are not readable text. The key is probably wrong, or the ciphertext was changed.',
    );
  }
}
