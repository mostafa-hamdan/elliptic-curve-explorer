/**
 * The attacks of the tampering lab, as plain functions on ciphertext pairs {C1, C2}. None
 * of them uses Bob's private key: they only add and subtract curve points, which anyone
 * can do. That is the lab's point: EC ElGamal hides the message but does not stop anyone
 * from changing it. All arithmetic is the engine's (exact, mod p).
 */
import {
  add,
  decryptPoint,
  negate,
  symbolsToText,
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
