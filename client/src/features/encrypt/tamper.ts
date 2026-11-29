/**
 * The attacks of the tampering lab and the Manipulate tool, as plain functions on
 * ciphertext pairs {C1, C2}, plus reading damaged messages and marking what changed. None
 * of them uses Bob's private key: they only add and subtract curve points, which anyone
 * can do. That is the point: EC ElGamal hides the message but does not stop anyone from
 * changing it. All arithmetic is the engine's (exact, mod p).
 */
import {
  add,
  bytesToNumbers,
  decodeMessage,
  decryptPoint,
  koblitzDecode,
  koblitzEncode,
  negate,
  numbersToBytes,
  parseInteger,
  symbolsToText,
  textToPoint,
  textToSymbols,
  type MessageEncoding,
  type AffinePoint,
  type Curve,
  type Point,
  type TableAlphabet,
} from '@shared/ecc/index.ts';

/** One ciphertext pair, as sent from Alice to Bob. */
export interface CipherPair {
  C1: Point;
  C2: Point;
}

/**
 * Add a point D to C2. Bob then decrypts Pm + D instead of Pm.
 *
 * Formula: C2′ = C2 + D, so C2′ − nB·C1 = Pm + D.
 *
 * @param curve - the curve.
 * @param pair - the pair to change.
 * @param D - any point of the curve.
 * @returns the changed pair.
 */
export function shiftPair(curve: Curve, pair: CipherPair, D: Point): CipherPair {
  return { C1: pair.C1, C2: add(curve, pair.C2, D) };
}

/**
 * Known-plaintext substitution: someone who knows (or guesses) that a pair hides the point
 * M_old can make it decrypt to any M_new of their choice, without the key.
 *
 * Formula: C2′ = C2 − M_old + M_new, so C2′ − nB·C1 = Pm − M_old + M_new = M_new.
 *
 * @param curve - the curve.
 * @param pair - the pair to change.
 * @param oldPoint - the message point it hides now.
 * @param newPoint - the message point it should hide.
 * @returns the changed pair.
 */
export function substitutePair(
  curve: Curve,
  pair: CipherPair,
  oldPoint: Point,
  newPoint: Point,
): CipherPair {
  return { C1: pair.C1, C2: add(curve, add(curve, pair.C2, negate(curve, oldPoint)), newPoint) };
}

/**
 * When the same k was used for every pair, every mask kPB is the same, so one known
 * message point reveals the mask and with it every other message point.
 *
 * Formula: kPB = C2ᵢ − Mᵢ for the known pair i; then Mⱼ = C2ⱼ − kPB for every j.
 *
 * @param curve - the curve.
 * @param pairs - pairs that all share one C1 (one k).
 * @param knownIndex - the pair whose message point is known.
 * @param knownPoint - that message point.
 * @returns every message point, recovered without the private key.
 */
export function recoverWithReusedK(
  curve: Curve,
  pairs: readonly CipherPair[],
  knownIndex: number,
  knownPoint: Point,
): Point[] {
  const known = pairs[knownIndex];
  if (!known) throw new Error('There is no pair at that position.');
  const mask = add(curve, known.C2, negate(curve, knownPoint));
  return pairs.map((pair) => add(curve, pair.C2, negate(curve, mask)));
}

/**
 * True when every pair has the same C1, which means the same k was used for all of them.
 *
 * @param pairs - the pairs.
 */
export function sharesOneK(pairs: readonly CipherPair[]): boolean {
  const first = pairs[0];
  if (!first || pairs.length < 2) return false;
  const key = (point: Point) => (point === null ? 'O' : `${point.x},${point.y}`);
  return pairs.every((pair) => key(pair.C1) === key(first.C1));
}

/**
 * Bob's side: decrypt every pair with his private key.
 *
 * Formula: Pm = C2 − nB·C1 for each pair.
 *
 * @param curve - the curve.
 * @param nB - Bob's private key.
 * @param pairs - the pairs he received.
 * @returns the message points.
 */
export function decryptPairs(curve: Curve, nB: bigint, pairs: readonly CipherPair[]): Point[] {
  return pairs.map((pair) => decryptPoint(curve, nB, pair.C1, pair.C2).Pm);
}

/**
 * Read message points with a point table, one character per point. A point that is not in
 * the table (a changed pair usually lands on such a point) is shown as "�", and O as "∅",
 * so the reader sees exactly where the text broke.
 *
 * @param points - the decrypted points.
 * @param table - the curve's points in table order.
 * @param alphabet - which characters the table writes.
 * @returns one character per point.
 */
export function readWithTable(
  points: readonly Point[],
  table: readonly AffinePoint[],
  alphabet: TableAlphabet,
): string {
  const index = new Map(table.map((point, position) => [`${point.x},${point.y}`, position]));
  return points
    .map((point) => {
      if (point === null) return '∅';
      const symbol = index.get(`${point.x},${point.y}`);
      if (symbol === undefined) return '�';
      try {
        return symbolsToText([symbol], alphabet);
      } catch {
        return '�';
      }
    })
    .join('');
}

/**
 * The message point that a piece of known content becomes, under the ciphertext's own
 * encoding. This is what an attacker needs for a substitution: the point to take out and
 * the point to put in. No key is involved, because encoding is public.
 *
 * - Point table: exactly one character.
 * - Koblitz (text cut into chunks): the whole chunk one point holds, as text.
 * - Number: the number m.
 * - Point: the point itself, written as (x, y) or in hexadecimal.
 *
 * @param curve - the curve.
 * @param encoding - the ciphertext's encoding.
 * @param table - the curve's point table (needed for table encodings only).
 * @param content - what the attacker knows or wants, as typed.
 * @returns the message point.
 * @throws Error with a readable message when the content does not fit the encoding.
 */
export function contentPoint(
  curve: Curve,
  encoding: MessageEncoding,
  table: readonly AffinePoint[] | null,
  content: string,
): AffinePoint {
  switch (encoding.method) {
    case 'table': {
      if (!table) throw new Error('This curve is too large for its point table.');
      const symbols = textToSymbols(content, encoding.alphabet);
      if (symbols.length !== 1) {
        throw new Error('A point of this ciphertext holds one character: type exactly one.');
      }
      return table[symbols[0]!]!;
    }
    case 'koblitz': {
      const bytes = new TextEncoder().encode(content);
      if (bytes.length === 0 || bytes.length > encoding.chunk) {
        throw new Error(
          `A point of this ciphertext holds up to ${encoding.chunk} bytes of text: type the whole chunk, no more.`,
        );
      }
      return koblitzEncode(curve, bytesToNumbers(bytes, encoding.chunk)[0]!, encoding.K).point;
    }
    case 'number':
      return koblitzEncode(curve, parseInteger(content.trim(), 'm'), encoding.K).point;
    case 'point': {
      const point = textToPoint(curve, content, 'The point');
      if (point === null) throw new Error('O is not a message point.');
      return point;
    }
  }
}

/**
 * Replace known content with chosen content in one pair, without the key.
 *
 * Formula: C2′ = C2 − M(known) + M(chosen) (see {@link substitutePair}).
 *
 * @param curve - the curve.
 * @param encoding - the ciphertext's encoding.
 * @param table - the point table, for table encodings.
 * @param pair - the pair to change.
 * @param known - what the pair is known to hold.
 * @param chosen - what it should hold.
 * @returns the changed pair.
 * @throws Error when either content does not fit, or (for Koblitz chunks) the two do not
 *         have the same number of bytes, which the message length in the header requires.
 */
export function replaceKnown(
  curve: Curve,
  encoding: MessageEncoding,
  table: readonly AffinePoint[] | null,
  pair: CipherPair,
  known: string,
  chosen: string,
): CipherPair {
  if (encoding.method === 'koblitz') {
    const before = new TextEncoder().encode(known).length;
    const after = new TextEncoder().encode(chosen).length;
    if (before !== after) {
      throw new Error(
        `The new text must have the same number of bytes as the known chunk (${before}), because the ciphertext states the message length.`,
      );
    }
  }
  return substitutePair(
    curve,
    pair,
    contentPoint(curve, encoding, table, known),
    contentPoint(curve, encoding, table, chosen),
  );
}

/**
 * Read decrypted points as far as possible. A clean message decodes normally; a damaged
 * one is read piece by piece, with "�" where a point is not part of any message and "∅"
 * for O, so the reader sees exactly where it changed.
 *
 * @param encoding - the ciphertext's encoding.
 * @param points - the decrypted points.
 * @param table - the point table, for table encodings.
 * @returns the text.
 */
export function readLeniently(
  encoding: MessageEncoding,
  points: readonly Point[],
  table: readonly AffinePoint[] | null,
): string {
  try {
    return decodeMessage(encoding, points, table);
  } catch {
    // Damaged: read it piece by piece below.
  }
  switch (encoding.method) {
    case 'table':
      return table ? readWithTable(points, table, encoding.alphabet) : '�'.repeat(points.length);
    case 'koblitz':
      return points
        .map((point, index) => {
          if (point === null) return '∅';
          const size = Math.max(
            1,
            Math.min(encoding.chunk, encoding.bytes - index * encoding.chunk),
          );
          try {
            const bytes = numbersToBytes([koblitzDecode(point, encoding.K)], size, size);
            // Not fatal: broken bytes show as "�" instead of hiding the whole chunk.
            return new TextDecoder().decode(bytes);
          } catch {
            return '�'.repeat(size);
          }
        })
        .join('');
    case 'number':
      return points
        .map((point) => (point === null ? '∅' : koblitzDecode(point, encoding.K).toString()))
        .join(' ');
    case 'point':
      return points.map((point) => (point === null ? 'O' : `(${point.x}, ${point.y})`)).join(' ');
  }
}

/** A run of text that is the same in both versions, or changed. */
export interface Segment {
  text: string;
  changed: boolean;
}

/**
 * Compare two texts character by character (longest common subsequence), for showing
 * the original and the tampered message side by side with the changes marked.
 *
 * @param before - the original text.
 * @param after - the changed text.
 * @returns the segments of each text, with the characters that differ marked.
 */
export function diffText(before: string, after: string): { before: Segment[]; after: Segment[] } {
  const a = [...before];
  const b = [...after];
  // Messages are at most a few thousand characters; beyond that, compare by position.
  if (a.length * b.length > 4_000_000) {
    const mark = (own: string[], other: string[]) =>
      group(own.map((char, index) => ({ text: char, changed: char !== other[index] })));
    return { before: mark(a, b), after: mark(b, a) };
  }
  // common[i][j]: length of the longest common subsequence of a[i…] and b[j…].
  const common = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      common[i]![j] =
        a[i] === b[j]
          ? common[i + 1]![j + 1]! + 1
          : Math.max(common[i + 1]![j]!, common[i]![j + 1]!);
    }
  }
  const left: Segment[] = [];
  const right: Segment[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      left.push({ text: a[i]!, changed: false });
      right.push({ text: b[j]!, changed: false });
      i += 1;
      j += 1;
    } else if (j < b.length && (i === a.length || common[i]![j + 1]! >= common[i + 1]![j]!)) {
      right.push({ text: b[j]!, changed: true });
      j += 1;
    } else {
      left.push({ text: a[i]!, changed: true });
      i += 1;
    }
  }
  return { before: group(left), after: group(right) };
}

/** Join neighbouring characters with the same mark into one segment. */
function group(characters: Segment[]): Segment[] {
  const segments: Segment[] = [];
  for (const character of characters) {
    const last = segments[segments.length - 1];
    if (last && last.changed === character.changed) last.text += character.text;
    else segments.push({ ...character });
  }
  return segments;
}
