/**
 * Tests for encryption with EC ElGamal: the lecture example exactly, Koblitz's lecture
 * example, keys and k on a base point whose order is not prime, unbiased random values,
 * the point table alphabets, round trips of random messages on every example curve and
 * every encoding, and clear errors for wrong keys, malformed and tampered ciphertexts.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  add,
  createCurve,
  CURVE_PRESETS,
  decodeMessage,
  decryptPoint,
  EccError,
  encodeText,
  encryptPoint,
  encryptPoints,
  findPreset,
  formatCiphertext,
  gcd,
  koblitzDecode,
  koblitzEncode,
  listPoints,
  multiply,
  parseCiphertext,
  parseInteger,
  pointToText,
  publicKeyOf,
  publicKeyWarning,
  randomBelow,
  randomK,
  randomPrivateKey,
  randomUnit,
  scalarWarning,
  tableAlphabetFor,
  tableOrder,
  textMethods,
  textToPoint,
  type AffinePoint,
  type Ciphertext,
  type Curve,
  type ElGamalDomain,
  type Point,
} from '@shared/ecc/index.ts';

const show = (point: Point) => (point === null ? 'O' : `(${point.x}, ${point.y})`);

/** The encryption setting of a preset: its curve, base point and order. */
function domainOf(id: string): ElGamalDomain {
  const preset = findPreset(id)!;
  const curve = createCurve(
    parseInteger(preset.p, 'p'),
    parseInteger(preset.a, 'a'),
    parseInteger(preset.b, 'b'),
  );
  const [gx, gy] = preset.base?.G ?? preset.pointP;
  const G = { x: parseInteger(gx, 'x'), y: parseInteger(gy, 'y') };
  let n = preset.base ? parseInteger(preset.base.n, 'n') : null;
  if (n === null) {
    // Small curves: the order of G by repeated addition.
    n = 1n;
    for (let R: Point = G; R !== null; R = add(curve, R, G)) n += 1n;
  }
  return { curve, G, n };
}

const E67 = domainOf('lecture-e67-2-3');

describe('the lecture’s encryption example (E67(2, 3), G = (2, 22))', () => {
  it('gives the slide values exactly', () => {
    const PB = publicKeyOf(E67, 4n);
    expect(show(PB)).toBe('(13, 45)');
    const result = encryptPoint(E67, PB, { x: 24n, y: 26n }, 2n);
    expect(show(result.C1)).toBe('(35, 1)');
    expect(show(result.kPB)).toBe('(23, 25)');
    expect(show(result.C2)).toBe('(21, 44)');
    expect(result.exposed).toBe(false);
    const back = decryptPoint(E67.curve, 4n, result.C1, result.C2);
    expect(show(back.mask)).toBe('(23, 25)');
    expect(show(back.Pm)).toBe('(24, 26)');
  });
});

describe('Koblitz’s lecture example (E179(2, 7), K = 10, m = 5)', () => {
  const curve = createCurve(179n, 2n, 7n);

  it('tries x = 50, then finds x = 51 and the point (51, 11)', () => {
    const result = koblitzEncode(curve, 5n, 10n);
    expect(result.tries.map((entry) => [entry.x, entry.square])).toEqual([
      [50n, false],
      [51n, true],
    ]);
    expect(show(result.point)).toBe('(51, 11)');
    expect(koblitzDecode(result.point, 10n)).toBe(5n);
  });

  it('refuses an m that does not fit: (m + 1)·K must stay below p', () => {
    expect(() => koblitzEncode(curve, 17n, 10n)).toThrow(/must stay below p/);
    expect(() => koblitzEncode(curve, 16n, 10n)).not.toThrow();
  });
});

describe('a base point whose order is not prime (n = 14)', () => {
  it('sends a point unencrypted when kPB = O, and says so', () => {
    // The lecture key nB = 4 with k = 7: PB = 4G has order 7, so 7·PB = O.
    const PB = publicKeyOf(E67, 4n);
    const leaked = encryptPoint(E67, PB, { x: 24n, y: 26n }, 7n);
    expect(leaked.exposed).toBe(true);
    expect(show(leaked.C2)).toBe('(24, 26)');
    // nB = 7 makes PB of order 2: every even k leaks.
    const PB7 = publicKeyOf(E67, 7n);
    for (const k of [2n, 4n, 6n, 8n, 10n, 12n]) {
      expect(encryptPoint(E67, PB7, { x: 24n, y: 26n }, k).exposed, `k = ${k}`).toBe(true);
    }
  });

  it('warns about typed keys and k that share a factor with n, and explains why', () => {
    expect(scalarWarning(E67, 4n, 'key')).toMatch(/shares the factor 2 with n = 14.*order only 7/);
    expect(scalarWarning(E67, 7n, 'key')).toMatch(/order only 2/);
    expect(scalarWarning(E67, 3n, 'key')).toBeNull();
    expect(scalarWarning(E67, 7n, 'k')).toMatch(/sent unencrypted/);
    expect(() => scalarWarning(E67, 0n, 'key')).toThrow(EccError);
    expect(() => scalarWarning(E67, 14n, 'k')).toThrow(/smaller than the order of G/);
  });

  it('only ever generates keys and k that share no factor with n, so nothing leaks', () => {
    for (let round = 0; round < 300; round += 1) {
      const nB = randomPrivateKey(E67);
      expect(gcd(nB, 14n)).toBe(1n);
      const PB = publicKeyOf(E67, nB);
      const k = randomK(E67, PB);
      expect(k).toBeGreaterThan(0n);
      expect(k).toBeLessThan(14n);
      expect(gcd(k, 14n)).toBe(1n);
      expect(encryptPoint(E67, PB, { x: 24n, y: 26n }, k).exposed).toBe(false);
    }
  });
});

describe('random values', () => {
  it('reject draws that are too large instead of reducing them (no modulo bias)', () => {
    // n = 6 needs 3 bits; the bytes give 7, 6, then 5: the first two are rejected.
    const queue = [7, 6, 5];
    const source = (bytes: Uint8Array) => {
      bytes[0] = queue.shift()!;
    };
    expect(randomBelow(6n, source)).toBe(5n);
    expect(queue).toEqual([]);
  });

  it('are spread evenly over the range', () => {
    const counts = new Array<number>(6).fill(0);
    for (let draw = 0; draw < 60_000; draw += 1) counts[Number(randomBelow(6n))]! += 1;
    for (const count of counts) expect(count / 60_000).toBeGreaterThan(0.155);
  });

  it('never give 0, and differ from point to point', () => {
    const P256 = domainOf('p256');
    const PB = publicKeyOf(P256, randomPrivateKey(P256));
    const encrypted = encryptPoints(
      P256,
      PB,
      Array.from({ length: 8 }, () => P256.G),
    );
    const ks = encrypted.map((entry) => entry.k);
    expect(new Set(ks).size).toBe(8);
    for (const k of ks) expect(k).toBeGreaterThan(0n);
    expect(randomUnit(2n)).toBe(1n);
  });
});

describe('the point table', () => {
  it('chooses the alphabet by the number of points other than O', () => {
    const count = (id: string) => listPoints(domainOf(id).curve).length;
    expect(count('e23-1-1')).toBe(27);
    expect(tableAlphabetFor(count('e23-1-1'))).toBe('letters');
    expect(tableAlphabetFor(count('lecture-e67-2-3'))).toBe('letters');
    expect(tableAlphabetFor(count('lecture-e179-2-7'))).toBe('ascii');
    expect(tableAlphabetFor(count('e751-m1-188'))).toBe('bytes');
    expect(tableAlphabetFor(count('e17-2-2'))).toBeNull();
  });

  it('uppercases letters and names the characters it cannot write', () => {
    const curve = domainOf('e23-1-1').curve;
    const table = tableOrder(listPoints(curve));
    const encoded = encodeText(curve, 'Hello World', 'table', table);
    expect(decodeMessage(encoded.encoding, encoded.points, table)).toBe('HELLO WORLD');
    expect(() => encodeText(curve, 'PAY 10!', 'table', table)).toThrow(/"1", "0", "!"/);
  });
});

/** Encrypt a message, write and read the ciphertext, and decrypt it again. */
function roundTrip(domain: ElGamalDomain, text: string, method: 'koblitz' | 'table') {
  const table = method === 'table' ? tableOrder(listPoints(domain.curve)) : null;
  const nB = randomPrivateKey(domain);
  const PB = publicKeyOf(domain, nB);
  const encoded = encodeText(domain.curve, text, method, table);
  const encrypted = encryptPoints(domain, PB, encoded.points);
  const ciphertext: Ciphertext = {
    curve: domain.curve,
    G: domain.G,
    n: domain.n,
    PB,
    encoding: encoded.encoding,
    pairs: encrypted.map(({ C1, C2 }) => ({ C1, C2 })),
  };
  const parsed = parseCiphertext(formatCiphertext(ciphertext));
  const points = parsed.pairs.map((pair) => decryptPoint(parsed.curve, nB, pair.C1, pair.C2).Pm);
  return { decoded: decodeMessage(parsed.encoding, points, table), ciphertext, nB, table };
}

/** Random text in the alphabet a small curve can write. */
const lettersText = fc.stringMatching(/^[A-Z ]{1,40}$/);
const asciiText = fc.stringMatching(/^[ -~]{1,40}$/);

describe('round trips: decrypt(encrypt(m)) = m', () => {
  it('on every listable example curve with the point table', () => {
    for (const preset of CURVE_PRESETS) {
      const domain = domainOf(preset.id);
      if (domain.curve.p > 2000n) continue;
      const alphabet = tableAlphabetFor(listPoints(domain.curve).length);
      if (alphabet === null) continue;
      const text =
        alphabet === 'letters'
          ? lettersText
          : alphabet === 'ascii'
            ? asciiText
            : fc.string({ unit: 'grapheme', minLength: 1, maxLength: 30 });
      fc.assert(
        fc.property(text, (message) => {
          expect(roundTrip(domain, message, 'table').decoded).toBe(message);
        }),
        { numRuns: 15 },
      );
    }
  });

  it('on secp256k1 and P-256 with Koblitz, including text in any language', () => {
    for (const id of ['secp256k1', 'p256']) {
      const domain = domainOf(id);
      // 256^31 · 128 = 2^255 < p, so 31 bytes of text fit in one point.
      expect(textMethods(domain.curve, null).koblitz).toEqual({ K: 128n, chunk: 31 });
      fc.assert(
        fc.property(fc.string({ unit: 'grapheme', minLength: 1, maxLength: 70 }), (message) => {
          expect(roundTrip(domain, message, 'koblitz').decoded).toBe(message);
        }),
        { numRuns: 4 },
      );
      for (const message of [
        'Bonjour, ça va ?',
        'مرحبا بالعالم',
        '日本語のテキスト',
        'x'.repeat(61),
      ]) {
        expect(roundTrip(domain, message, 'koblitz').decoded).toBe(message);
      }
    }
  });

  it('keeps leading zero bytes and a single point exactly', () => {
    const P256 = domainOf('p256');
    expect(roundTrip(P256, '\u0000\u0000A', 'koblitz').decoded).toBe('\u0000\u0000A');
  });
});

describe('wrong keys and damaged ciphertexts', () => {
  const E751 = domainOf('e751-m1-188');

  it('a wrong private key gives an error or different text, never the message', () => {
    for (let round = 0; round < 20; round += 1) {
      const { ciphertext, nB, table } = roundTrip(E751, 'PAY 10', 'table');
      const wrong = nB === 1n ? 2n : nB - 1n;
      const points = ciphertext.pairs.map(
        (pair) => decryptPoint(E751.curve, wrong, pair.C1, pair.C2).Pm,
      );
      let decoded: string | null = null;
      try {
        decoded = decodeMessage(ciphertext.encoding, points, table);
      } catch (error) {
        expect(error).toBeInstanceOf(EccError);
      }
      expect(decoded).not.toBe('PAY 10');
    }
  });

  it('explains malformed ciphertexts instead of crashing', () => {
    const { ciphertext } = roundTrip(E67, 'HELLO', 'table');
    const good = formatCiphertext(ciphertext);
    const cases: Array<[string, RegExp]> = [
      ['', /Paste a ciphertext/],
      ['hello', /not an OnCurve ciphertext/],
      [good.replace(/^pairs: \d+$/m, 'pairs: 9'), /says it has 9 pairs/],
      [good.replace(/^curve: .*$/m, 'curve: p=21 a=2 b=3'), /curve in the ciphertext is not valid/],
      [good.replace(/C2=\(\d+,\d+\)/, 'C2=(1,1)'), /not a point of this curve/],
      [good.replace(/C1=\(\d+,\d+\)/, 'C1=banana'), /not a point/],
      [good.replace(/^encoding: .*$/m, 'encoding: rot13'), /Unknown encoding/],
      [good.replace(/^base: .*\n/m, ''), /"base:" line is missing/],
    ];
    for (const [text, message] of cases) {
      expect(() => parseCiphertext(text), text.slice(0, 40)).toThrow(message);
    }
    // Windows line endings and extra blank lines are fine.
    expect(parseCiphertext(`\r\n${good.replaceAll('\n', '\r\n\r\n')}\r\n`).pairs).toHaveLength(5);
  });

  it('a tampered C2 changes the decrypted point (there is no integrity check)', () => {
    const PB = publicKeyOf(E751, 5n);
    const Pm = { x: 0n, y: 376n };
    const pair = encryptPoint(E751, PB, Pm, 9n);
    const D = { x: 1n, y: 376n };
    const changed = add(E751.curve, pair.C2, D);
    const decrypted = decryptPoint(E751.curve, 5n, pair.C1, changed).Pm;
    expect(show(decrypted)).toBe(show(add(E751.curve, Pm, D)));
  });
});

describe('writing points', () => {
  it('uses (x,y) on small curves and compressed hex on large ones, both read back', () => {
    const P256 = domainOf('p256');
    for (let k = 1n; k < 40n; k += 1n) {
      const point = multiply(P256.curve, k, P256.G) as AffinePoint;
      const text = pointToText(P256.curve, point);
      expect(text).toMatch(/^0[23][0-9a-f]{64}$/);
      expect(textToPoint(P256.curve, text, 'P')).toEqual(point);
    }
    expect(pointToText(E67.curve, { x: 13n, y: 45n })).toBe('(13,45)');
    expect(textToPoint(E67.curve, ' ( 13 , 45 ) ', 'P')).toEqual({ x: 13n, y: 45n });
    expect(pointToText(E67.curve, null)).toBe('O');
  });

  it('flags a public key that is not a multiple of G', () => {
    const curve: Curve = E67.curve;
    const outside = listPoints(curve).find((point) => multiply(curve, 14n, point) !== null)!;
    expect(publicKeyWarning(E67, outside)).toMatch(/not a multiple of G/);
    expect(publicKeyWarning(E67, publicKeyOf(E67, 3n))).toBeNull();
  });
});

describe('a single number with Koblitz (the lecture’s K = 10)', () => {
  it('round-trips every m that fits on E179(2, 7)', () => {
    const domain = domainOf('lecture-e179-2-7');
    const nB = randomPrivateKey(domain);
    const PB = publicKeyOf(domain, nB);
    for (let m = 0n; (m + 1n) * 10n < 179n; m += 1n) {
      const Pm = koblitzEncode(domain.curve, m, 10n).point;
      const [pair] = encryptPoints(domain, PB, [Pm]);
      const back = decryptPoint(domain.curve, nB, pair!.C1, pair!.C2).Pm;
      expect(decodeMessage({ method: 'number', K: 10n }, [back])).toBe(m.toString());
    }
  });
});
