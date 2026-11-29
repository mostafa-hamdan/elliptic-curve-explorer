/**
 * Tests for the tampering lab: on the lecture curve E179(2, 7) with the message "PAY 10",
 * every attack changes what Bob reads without ever using his private key, and a reused k
 * gives the whole message away from one known character. Also the Manipulate tool's
 * helpers: replacing known content under every encoding, reading damaged messages and
 * marking what changed.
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
  contentPoint,
  decryptPairs,
  diffText,
  readLeniently,
  replaceKnown,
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

describe('Manipulate on any ciphertext', () => {
  it('replaces a whole Koblitz chunk on P-256 without the key, and only a whole chunk', () => {
    const p256 = settingFor('p256', { curve: null, P: undefined }, null)!;
    const domain256 = { curve: p256.curve, G: p256.G, n: p256.n };
    const key = 123456789n;
    const PB256 = publicKeyOf(domain256, key);
    const text = 'Transfer 10 euros to Alice, please. Thanks!';
    const encoded = encodeText(p256.curve, text, 'koblitz');
    const pairs = encryptPoints(domain256, PB256, encoded.points).map(({ C1, C2 }) => ({ C1, C2 }));
    expect(encoded.encoding).toMatchObject({ method: 'koblitz', chunk: 31 });
    expect(pairs).toHaveLength(2);
    const firstChunk = 'Transfer 10 euros to Alice, ple';
    const changed = [...pairs];
    changed[0] = replaceKnown(
      p256.curve,
      encoded.encoding,
      null,
      pairs[0]!,
      firstChunk,
      'Transfer 90 euros to Alice, ple',
    );
    const read = readLeniently(encoded.encoding, decryptPairs(p256.curve, key, changed), null);
    expect(read).toBe('Transfer 90 euros to Alice, please. Thanks!');
    // A different length would break the stated message length, so it is refused.
    expect(() =>
      replaceKnown(p256.curve, encoded.encoding, null, pairs[0]!, firstChunk, 'Transfer 900'),
    ).toThrow(/same number of bytes/);
    // More than one chunk is not one point's content.
    expect(() => contentPoint(p256.curve, encoded.encoding, null, text)).toThrow(/31 bytes/);
  });

  it('replaces a number or a typed point', () => {
    const numberEncoding = { method: 'number', K: 10n } as const;
    const M5 = contentPoint(curve, numberEncoding, null, '5');
    expect(M5).toEqual({ x: 51n, y: 11n });
    const pair = send([M5])[0]!;
    const changed = replaceKnown(curve, numberEncoding, null, pair, '5', '7');
    expect(readLeniently(numberEncoding, decryptPairs(curve, nB, [changed]), null)).toBe('7');

    const pointEncoding = { method: 'point' } as const;
    const typed = table[3]!;
    const typedPair = send([typed])[0]!;
    const swapped = replaceKnown(
      curve,
      pointEncoding,
      null,
      typedPair,
      `(${typed.x}, ${typed.y})`,
      `(${table[8]!.x}, ${table[8]!.y})`,
    );
    expect(decryptPairs(curve, nB, [swapped])[0]).toEqual(table[8]);
  });

  it('reads a damaged message piece by piece instead of failing', () => {
    const pairs = send(message.points);
    const broken = [shiftPair(curve, pairs[0]!, table[150]!), ...pairs.slice(1)];
    const read = readLeniently(message.encoding, decryptPairs(curve, nB, broken), table);
    expect(read).toHaveLength(6);
    expect(read.slice(1)).toBe('AY 10');
  });

  it('marks what changed between two messages', () => {
    expect(diffText('PAY 10', 'PAY 90')).toEqual({
      before: [
        { text: 'PAY ', changed: false },
        { text: '1', changed: true },
        { text: '0', changed: false },
      ],
      after: [
        { text: 'PAY ', changed: false },
        { text: '9', changed: true },
        { text: '0', changed: false },
      ],
    });
    // A dropped character shows on the original side only.
    expect(diffText('PAY 10', 'PAY 0').before).toContainEqual({ text: '1', changed: true });
    expect(diffText('PAY 10', 'PAY 0').after.every((segment) => !segment.changed)).toBe(true);
    expect(diffText('same', 'same').after).toEqual([{ text: 'same', changed: false }]);
  });
});
