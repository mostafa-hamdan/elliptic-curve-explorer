/**
 * A whole message as points, and back: which encoding a curve can use, turning text (or a
 * single number, or a point typed by hand) into message points, and decoding decrypted
 * points into the original message. Encryption itself is in elgamal.ts.
 */
import type { Curve } from './curve.ts';
import {
  bytesToNumbers,
  chunkBytes,
  decodeUtf8,
  koblitzDecode,
  koblitzEncode,
  numbersToBytes,
  symbolsToText,
  tableAlphabetFor,
  textK,
  textToSymbols,
  type KoblitzEncoding,
  type TableAlphabet,
} from './encoding.ts';
import { EccError } from './errors.ts';
import type { AffinePoint, Point } from './point.ts';

/** The longest message accepted, in characters. */
export const MAX_MESSAGE_LENGTH = 1000;

/** How a message was turned into points; stored in the ciphertext so it can be decoded. */
export type MessageEncoding =
  /** Text, cut into chunks of `chunk` bytes, each encoded with Koblitz's method. */
  | { method: 'koblitz'; K: bigint; chunk: number; bytes: number }
  /** Text, one character per point, by position in the sorted list of points. */
  | { method: 'table'; alphabet: TableAlphabet }
  /** A single number m, encoded with Koblitz's method (the lecture example). */
  | { method: 'number'; K: bigint }
  /** Points typed by hand, encrypted as they are. */
  | { method: 'point' };

/** The text methods a curve supports. */
export interface TextMethods {
  /** Koblitz for text: K and bytes per point, or null when p is too small. */
  koblitz: { K: bigint; chunk: number } | null;
  /** Point table: the alphabet, or null when the curve has too few points or cannot be listed. */
  table: TableAlphabet | null;
}

/**
 * Which ways of writing text a curve allows.
 *
 * @param curve - the curve.
 * @param ordinaryPoints - the number of points other than O, or null when unknown (the
 *        curve is too large to list).
 * @returns the possible methods.
 */
export function textMethods(curve: Curve, ordinaryPoints: number | null): TextMethods {
  const K = textK(curve.p);
  const chunk = K === null ? 0 : chunkBytes(curve.p, K);
  return {
    koblitz: K !== null && chunk >= 1 ? { K, chunk } : null,
    table: ordinaryPoints === null ? null : tableAlphabetFor(ordinaryPoints),
  };
}

/** Text turned into points, with the working for the learning steps. */
export interface EncodedMessage {
  encoding: MessageEncoding;
  points: AffinePoint[];
  /** Koblitz: one entry per point, with every try. */
  koblitz?: KoblitzEncoding[];
  /** Point table: the position of each character. */
  symbols?: number[];
}

/** A key for a point in a lookup table. */
const keyOf = (point: AffinePoint) => `${point.x},${point.y}`;

/**
 * Turn text into message points.
 *
 * @param curve - the curve.
 * @param text - the message, at most {@link MAX_MESSAGE_LENGTH} characters.
 * @param method - "koblitz" or "table".
 * @param table - for "table": every point other than O, in table order.
 * @returns the points and the working.
 * @throws EccError('ENCODING') when the text is empty or too long, the curve cannot use
 *         the method, or the alphabet cannot write a character.
 */
export function encodeText(
  curve: Curve,
  text: string,
  method: 'koblitz' | 'table',
  table: readonly AffinePoint[] | null = null,
): EncodedMessage {
  if (text.length === 0) throw new EccError('ENCODING', 'Type a message first.');
  if ([...text].length > MAX_MESSAGE_LENGTH) {
    throw new EccError('ENCODING', `A message can have at most ${MAX_MESSAGE_LENGTH} characters.`);
  }
  if (method === 'table') {
    const alphabet = table === null ? null : tableAlphabetFor(table.length);
    if (table === null || alphabet === null) {
      throw new EccError(
        'ENCODING',
        'This curve has fewer than 27 points other than O, too few for even the letters A to Z and the space. Choose a larger curve, or encrypt a single point.',
      );
    }
    const symbols = textToSymbols(text, alphabet);
    return {
      encoding: { method: 'table', alphabet },
      points: symbols.map((symbol) => table[symbol]!),
      symbols,
    };
  }
  const methods = textMethods(curve, null);
  if (methods.koblitz === null) {
    throw new EccError(
      'ENCODING',
      'This curve is too small for Koblitz encoding of text: one byte needs 256·K < p. Use the point table instead.',
    );
  }
  const { K, chunk } = methods.koblitz;
  const bytes = new TextEncoder().encode(text);
  const encodings = bytesToNumbers(bytes, chunk).map((m) => koblitzEncode(curve, m, K));
  return {
    encoding: { method: 'koblitz', K, chunk, bytes: bytes.length },
    points: encodings.map((entry) => entry.point),
    koblitz: encodings,
  };
}

/**
 * Decode decrypted message points into the message.
 *
 * @param encoding - how the message was encoded (from the ciphertext).
 * @param points - the decrypted points.
 * @param table - for "table": every point other than O, in table order.
 * @returns the text, the number (method "number") or the points written as text (method
 *          "point").
 * @throws EccError('ENCODING') when the points are not a valid encoding: the key is
 *         probably wrong, or the ciphertext was changed.
 */
export function decodeMessage(
  encoding: MessageEncoding,
  points: readonly Point[],
  table: readonly AffinePoint[] | null = null,
): string {
  const wrong = () =>
    new EccError(
      'ENCODING',
      'A decrypted point is the point at infinity O, which no message uses. The key is probably wrong, or the ciphertext was changed.',
    );
  if (points.some((point) => point === null)) throw wrong();
  const affine = points as AffinePoint[];
  switch (encoding.method) {
    case 'point':
      return affine.map((point) => `(${point.x}, ${point.y})`).join(' ');
    case 'number':
      return affine.map((point) => koblitzDecode(point, encoding.K).toString()).join(' ');
    case 'koblitz': {
      const numbers = affine.map((point) => koblitzDecode(point, encoding.K));
      return decodeUtf8(numbersToBytes(numbers, encoding.chunk, encoding.bytes));
    }
    case 'table': {
      if (table === null) throw new EccError('ENCODING', 'The list of points is needed to decode.');
      const position = new Map(table.map((point, index) => [keyOf(point), index]));
      return symbolsToText(
        affine.map((point) => position.get(keyOf(point)) ?? -1),
        encoding.alphabet,
      );
    }
  }
}
