/**
 * Tests for the tampering lab: on the lecture curve E179(2, 7) with the message "PAY 10",
 * every attack changes what Bob reads without ever using his private key, and a reused k
 * gives the whole message away from one known character.
 */
import { describe, expect, it } from 'vitest';
import {
  add,
  encodeText,
  encryptPoints,
  negate,
  publicKeyOf,
  type AffinePoint,
} from '@shared/ecc/index.ts';
import { settingFor } from '../../client/src/features/encrypt/setting.ts';
import {
  decryptPairs,
  readWithTable,
  recoverWithReusedK,
  sharesOneK,
  shiftPair,
  substitutePair,
  type CipherPair,
} from '../../client/src/features/encrypt/tamper.ts';

const setting = settingFor('lecture-e179-2-7', { curve: null, P: undefined }, null)!;
const { curve, G, n } = setting;
const table = setting.table!;
const domain = { curve, G, n };
const nB = 37n;
const PB = publicKeyOf(domain, nB);
const message = encodeText(curve, 'PAY 10', 'table', table);
const alphabet = 'ascii' as const;

/** Encrypt the message (random k unless one is given) and keep only what is sent. */
function send(points: readonly AffinePoint[], k?: bigint): CipherPair[] {
  return encryptPoints(domain, PB, points, k === undefined ? {} : { k }).map(({ C1, C2 }) => ({
    C1,
    C2,
  }));
}

/** What Bob reads. */
const bobReads = (pairs: readonly CipherPair[]) =>
  readWithTable(decryptPairs(curve, nB, pairs), table, alphabet);

/** The table point of one character. */
const pointOf = (character: string) => encodeText(curve, character, 'table', table).points[0]!;

describe('the tampering lab', () => {
  it('uses the ASCII table on E179(2, 7) and decrypts normally', () => {
    expect(message.encoding).toEqual({ method: 'table', alphabet: 'ascii' });
    expect(bobReads(send(message.points))).toBe('PAY 10');
  });

  it('turns PAY 10 into PAY 90 from the known text alone (E3)', () => {
    const pairs = send(message.points);
    const changed = [...pairs];
    changed[4] = substitutePair(curve, pairs[4]!, pointOf('1'), pointOf('9'));
    expect(bobReads(changed)).toBe('PAY 90');
    // C1 is untouched; only C2 changed.
    expect(changed[4]!.C1).toEqual(pairs[4]!.C1);
    expect(changed[4]!.C2).not.toEqual(pairs[4]!.C2);
  });

  it('adds a point D to what Bob decrypts (E2), down to O (∅)', () => {
    const pairs = send(message.points);
    const D = table[10]!;
    const shifted = shiftPair(curve, pairs[0]!, D);
    // Bob now decrypts Pm + D: the change goes straight through the decryption.
    const [Pm] = decryptPairs(curve, nB, [shifted]);
    expect(Pm).toEqual(add(curve, message.points[0]!, D));
    expect(bobReads([shifted])).not.toBe('P');
    // Adding −Pm leaves O, which no character uses.
    const erased = shiftPair(curve, pairs[0]!, negate(curve, message.points[0]!));
    expect(bobReads([erased])).toBe('∅');
  });

  it('deletes, duplicates and reorders pairs without anyone noticing (E4)', () => {
    const pairs = send(message.points);
    expect(bobReads([...pairs.slice(0, 4), pairs[5]!])).toBe('PAY 0');
    expect(bobReads([...pairs.slice(0, 5), pairs[4]!, pairs[5]!])).toBe('PAY 110');
    expect(bobReads([...pairs.slice(0, 4), pairs[5]!, pairs[4]!])).toBe('PAY 01');
  });

  it('reveals every character when one k is reused and one character is known (E5)', () => {
    const pairs = send(message.points, 7n);
    expect(sharesOneK(pairs)).toBe(true);
    expect(sharesOneK(send(message.points))).toBe(false);
    const recovered = recoverWithReusedK(curve, pairs, 0, pointOf('P'));
    expect(recovered).toEqual(message.points);
    expect(readWithTable(recovered, table, alphabet)).toBe('PAY 10');
  });

  it('lets anyone encrypt a message of their own to Bob (E6)', () => {
    const forged = send(encodeText(curve, 'PAY 99', 'table', table).points);
    expect(bobReads(forged)).toBe('PAY 99');
  });

  it('marks points that are not characters', () => {
    // Table positions past the 95 ASCII characters are points but not characters.
    expect(readWithTable([table[150]!], table, alphabet)).toBe('�');
    expect(readWithTable([{ x: 1n, y: 1n }], table, alphabet)).toBe('�');
  });
});
