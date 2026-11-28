/**
 * The ciphertext as a block of text that can be copied, pasted and downloaded, and read
 * back. It carries everything needed to decrypt it elsewhere except the private key: the
 * curve, the base point G and its order n, the receiver's public key, how the message was
 * encoded, and the pairs {C1, C2}. Example:
 *
 *   OnCurve EC ElGamal ciphertext v1
 *   curve: p=67 a=2 b=3
 *   base: G=(2,22) n=14
 *   public key: PB=(13,45)
 *   encoding: point
 *   pairs: 1
 *   1: C1=(35,1) C2=(21,44)
 *
 * Small curves write points as (x,y); large curves use compressed hexadecimal (02/03 + x).
 */
import { curveName, type Curve } from './curve.ts';
import type { TableAlphabet } from './encoding.ts';
import { EccError } from './errors.ts';
import type { MessageEncoding } from './message.ts';
import { parseInteger } from './parse.ts';
import type { AffinePoint, Point } from './point.ts';
import { curveFromText, numberToText, pointToText, textToPoint } from './pointText.ts';

/** The first line of every ciphertext. */
export const CIPHERTEXT_HEADER = 'OnCurve EC ElGamal ciphertext v1';

/** The most pairs one ciphertext may hold (well above the longest message). */
export const MAX_PAIRS = 5000;

/** A ciphertext in memory. */
export interface Ciphertext {
  curve: Curve;
  G: AffinePoint;
  n: bigint | null;
  PB: AffinePoint;
  encoding: MessageEncoding;
  pairs: Array<{ C1: Point; C2: Point }>;
}

/** Write the encoding line. */
function encodingToText(encoding: MessageEncoding): string {
  switch (encoding.method) {
    case 'koblitz':
      return `koblitz K=${encoding.K} chunk=${encoding.chunk} bytes=${encoding.bytes}`;
    case 'table':
      return `table ${encoding.alphabet}`;
    case 'number':
      return `number K=${encoding.K}`;
    case 'point':
      return 'point';
  }
}

/**
 * Write a ciphertext as text.
 *
 * @param ciphertext - the ciphertext.
 * @returns the text block, lines separated by "\n".
 */
export function formatCiphertext(ciphertext: Ciphertext): string {
  const { curve } = ciphertext;
  const point = (value: Point) => pointToText(curve, value);
  const number = (value: bigint) => numberToText(curve, value);
  return [
    CIPHERTEXT_HEADER,
    `curve: p=${number(curve.p)} a=${number(curve.a)} b=${number(curve.b)}`,
    `base: G=${point(ciphertext.G)} n=${ciphertext.n === null ? 'unknown' : number(ciphertext.n)}`,
    `public key: PB=${point(ciphertext.PB)}`,
    `encoding: ${encodingToText(ciphertext.encoding)}`,
    `pairs: ${ciphertext.pairs.length}`,
    ...ciphertext.pairs.map(
      (pair, index) => `${index + 1}: C1=${point(pair.C1)} C2=${point(pair.C2)}`,
    ),
  ].join('\n');
}

/** Read "key=value" fields from a line. */
function fields(line: string): Map<string, string> {
  const result = new Map<string, string>();
  for (const match of line.matchAll(/([A-Za-z0-9]+)\s*=\s*(\([^)]*\)|\S+)/g)) {
    result.set(match[1]!.toLowerCase(), match[2]!);
  }
  return result;
}

/** A required field, with a clear message when it is missing. */
function need(values: Map<string, string>, key: string, where: string): string {
  const value = values.get(key);
  if (value === undefined) throw new EccError('CIPHERTEXT', `The ${where} line has no "${key}=".`);
  return value;
}

/** Read the encoding line. */
function encodingFromText(text: string): MessageEncoding {
  const [method] = text.trim().split(/\s+/);
  const values = fields(text);
  const number = (key: string) => {
    try {
      return parseInteger(need(values, key, 'encoding'), key);
    } catch (error) {
      if (error instanceof EccError && error.code === 'CIPHERTEXT') throw error;
      throw new EccError('CIPHERTEXT', `The encoding line has a bad ${key}.`);
    }
  };
  switch (method?.toLowerCase()) {
    case 'koblitz': {
      const chunk = Number(number('chunk'));
      const bytes = Number(number('bytes'));
      if (!Number.isSafeInteger(chunk) || chunk < 1 || !Number.isSafeInteger(bytes) || bytes < 0) {
        throw new EccError('CIPHERTEXT', 'The encoding line has a bad chunk or byte count.');
      }
      return { method: 'koblitz', K: number('k'), chunk, bytes };
    }
    case 'table': {
      const alphabet = text.trim().split(/\s+/)[1]?.toLowerCase();
      if (alphabet !== 'bytes' && alphabet !== 'ascii' && alphabet !== 'letters') {
        throw new EccError('CIPHERTEXT', 'The table alphabet must be bytes, ascii or letters.');
      }
      return { method: 'table', alphabet: alphabet as TableAlphabet };
    }
    case 'number':
      return { method: 'number', K: number('k') };
    case 'point':
      return { method: 'point' };
    default:
      throw new EccError('CIPHERTEXT', `Unknown encoding "${method ?? ''}".`);
  }
}

/**
 * Read a ciphertext written by {@link formatCiphertext}. Blank lines, extra spaces and
 * Windows line endings are fine; anything else wrong gives a clear message.
 *
 * @param text - the pasted text.
 * @returns the ciphertext, with every point checked to be on the curve.
 * @throws EccError('CIPHERTEXT') naming what is wrong.
 */
export function parseCiphertext(text: string): Ciphertext {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '');
  if (lines.length === 0) throw new EccError('CIPHERTEXT', 'Paste a ciphertext first.');
  if (lines[0] !== CIPHERTEXT_HEADER) {
    throw new EccError(
      'CIPHERTEXT',
      `This is not an OnCurve ciphertext: the first line should be "${CIPHERTEXT_HEADER}".`,
    );
  }
  const header = new Map<string, string>();
  const pairLines: string[] = [];
  for (const line of lines.slice(1)) {
    const pair = line.match(/^(\d+)\s*:\s*(.*)$/);
    if (pair) {
      pairLines.push(line);
      continue;
    }
    const field = line.match(/^([a-z ]+):\s*(.*)$/i);
    if (!field) throw new EccError('CIPHERTEXT', `Cannot read this line: "${line.slice(0, 60)}".`);
    header.set(field[1]!.trim().toLowerCase(), field[2]!);
  }
  for (const key of ['curve', 'base', 'public key', 'encoding', 'pairs']) {
    if (!header.has(key)) throw new EccError('CIPHERTEXT', `The "${key}:" line is missing.`);
  }

  const curveFields = fields(header.get('curve')!);
  const curve = curveFromText(
    need(curveFields, 'p', 'curve'),
    need(curveFields, 'a', 'curve'),
    need(curveFields, 'b', 'curve'),
  );
  const base = fields(header.get('base')!);
  const G = textToPoint(curve, need(base, 'g', 'base'), 'G');
  if (G === null) throw new EccError('CIPHERTEXT', 'G cannot be the point at infinity O.');
  const nText = need(base, 'n', 'base');
  let n: bigint | null = null;
  if (nText.toLowerCase() !== 'unknown') {
    try {
      n = parseInteger(nText, 'n');
    } catch {
      throw new EccError('CIPHERTEXT', 'The order n on the base line is not a number.');
    }
  }
  const PB = textToPoint(curve, need(fields(header.get('public key')!), 'pb', 'public key'), 'PB');
  if (PB === null) throw new EccError('CIPHERTEXT', 'The public key cannot be O.');
  const encoding = encodingFromText(header.get('encoding')!);

  const count = Number(header.get('pairs')!.trim());
  if (!Number.isSafeInteger(count) || count < 1 || count > MAX_PAIRS) {
    throw new EccError('CIPHERTEXT', `The pairs line must give a number from 1 to ${MAX_PAIRS}.`);
  }
  if (pairLines.length !== count) {
    throw new EccError(
      'CIPHERTEXT',
      `The ciphertext says it has ${count} pairs, but ${pairLines.length} were found.`,
    );
  }
  const pairs = pairLines.map((line, index) => {
    const values = fields(line.replace(/^\d+\s*:/, ''));
    const where = `pair ${index + 1}`;
    return {
      C1: textToPoint(curve, need(values, 'c1', where), `C1 of ${where}`),
      C2: textToPoint(curve, need(values, 'c2', where), `C2 of ${where}`),
    };
  });
  return { curve, G, n, PB, encoding, pairs };
}

/**
 * A short label for a ciphertext's curve, for messages such as "made for another curve".
 *
 * @param ciphertext - the ciphertext.
 * @returns for example "E67(2, 3)", or "a 256-bit curve".
 */
export function ciphertextCurveLabel(ciphertext: Ciphertext): string {
  const bits = ciphertext.curve.p.toString(2).length;
  return bits > 32 ? `a ${bits}-bit curve` : curveName(ciphertext.curve);
}
