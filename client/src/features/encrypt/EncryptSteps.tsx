/**
 * The learning steps of the Encrypt page, laid out as in the lecture: the curve with G and
 * the message and cipher points, Bob's keys, text to points, then for each point
 * k, C1 = kG, kPB and C2 = Pm + kPB, and the ciphertext; and for decryption nB·C1, its
 * negative, C2 − nB·C1 and the point back to text. Long messages show the first five
 * points in full. The working reuses the Explorer's addition and double-and-add views.
 */
import { useMemo, type ReactNode } from 'react';
import {
  addWithSteps,
  ALPHABET_NAME,
  multiplyWithSteps,
  type AffinePoint,
  type Ciphertext,
  type Curve,
  type EncryptedPoint,
  type KoblitzEncoding,
  type MessageEncoding,
  type Point,
} from '@shared/ecc/index.ts';
import { Collapsible } from '../../components/ui/Collapsible.tsx';
import { cx } from '../../lib/cx.ts';
import { pointText, shortNumber } from '../../lib/format.ts';
import { AdditionSteps } from '../add/AdditionSteps.tsx';
import { MOD_LINE_MAX_P, ModLineView } from '../add/ModLineView.tsx';
import { MultiplyTable } from '../multiply/MultiplyTab.tsx';
import { PointsPlot, type PlotHighlight } from '../points/PointsPlot.tsx';
import type { PointList } from '../points/usePointListing.ts';
import type { DecryptedPoint } from './cryptoProtocol.ts';
import type { EncryptSetting } from './setting.ts';

/** How many points are shown in full before the rest is summarized. */
export const POINTS_IN_FULL = 5;

/** What an encryption produced, kept for the steps and for Manipulate. */
export interface EncryptionResult {
  setting: EncryptSetting;
  /** Bob's private key, when he is on this page (null when encrypting for someone else). */
  nB: bigint | null;
  PB: AffinePoint;
  encoding: MessageEncoding;
  /** The message points, in order. */
  points: AffinePoint[];
  /** The text, for text messages. */
  text: string | null;
  koblitz?: KoblitzEncoding[];
  symbols?: number[];
  encrypted: EncryptedPoint[];
  ciphertext: Ciphertext;
  /** The ciphertext as text. */
  block: string;
  /** True when k was chosen by hand (the same k for every point). */
  fixedK: boolean;
}

/** What a decryption produced. */
export interface DecryptionResult {
  ciphertext: Ciphertext;
  nB: bigint;
  /** True when nB·G equals the public key the message was encrypted for. */
  keyMatches: boolean;
  decrypted: DecryptedPoint[];
  /** The message, when the points decode. */
  message: string | null;
  /** Why the points do not decode, if they do not. */
  problem: string | null;
}

/** One numbered step. */
function Step({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <li className="relative pl-10">
      <span className="absolute top-0 left-0 flex h-7 w-7 items-center justify-center rounded-full bg-primary-soft font-mono text-note font-semibold text-primary">
        {number}
      </span>
      <h3 className="text-base font-semibold text-ink">{title}</h3>
      <div className="mt-2 space-y-3 text-sm text-ink-soft">{children}</div>
    </li>
  );
}

/** A value in the number font, wrapped anywhere so 256-bit numbers fit. */
function Mono({ children }: { children: ReactNode }) {
  return <span className="font-mono text-note wrap-anywhere text-ink">{children}</span>;
}

/** "Secret" or "Public" next to a value. */
export function Badge({ kind }: { kind: 'secret' | 'public' }) {
  return (
    <span
      className={cx(
        'ml-2 inline-flex items-center rounded-md px-1.5 py-0.5 align-middle text-xs font-semibold',
        kind === 'secret' ? 'bg-danger-soft text-danger' : 'bg-success-soft text-success',
      )}
    >
      {kind === 'secret' ? 'Secret' : 'Public'}
    </span>
  );
}

/** The double-and-add working of k·point, built when opened. */
function MultiplyWorking({
  curve,
  k,
  point,
  base,
}: {
  curve: Curve;
  k: bigint;
  point: Point;
  base: string;
}) {
  const trace = useMemo(() => multiplyWithSteps(curve, k, point), [curve, k, point]);
  return <MultiplyTable curve={curve} trace={trace} base={base} />;
}

/** The addition working of first + second, built when opened. */
function AddWorking({
  curve,
  first,
  second,
  labels,
}: {
  curve: Curve;
  first: Point;
  second: Point;
  labels: { p: string; q: string; r: string };
}) {
  const trace = useMemo(() => addWithSteps(curve, first, second), [curve, first, second]);
  return (
    <div className="space-y-4">
      {/* On a classroom-size curve the chord-and-reflect picture comes first. */}
      {curve.p <= MOD_LINE_MAX_P && (
        <ModLineView curve={curve} trace={trace} labels={labels} testId="encrypt-mod-line" />
      )}
      <AdditionSteps curve={curve} trace={trace} labels={labels} />
    </div>
  );
}

/** The curve's points with G, the message points and the cipher points marked. */
function CurvePicture({
  setting,
  messages,
  ciphers,
}: {
  setting: EncryptSetting;
  messages: Point[];
  ciphers: Point[];
}) {
  const list = useMemo<PointList | null>(() => {
    const table = setting.table;
    if (table === null || setting.curve.p > 400n) return null;
    return {
      curve: setting.curve,
      xs: Uint32Array.from(table, (point) => Number(point.x)),
      ys: Uint32Array.from(table, (point) => Number(point.y)),
      count: table.length,
      elapsedMs: 0,
    };
  }, [setting]);
  if (list === null) {
    return (
      <p>
        This curve is too large to draw its points one by one. On a curve with p up to 400 the plot
        marks G, the message points and the cipher points.
      </p>
    );
  }
  const highlights: PlotHighlight[] = [
    { label: 'G', point: setting.G, role: 'p' },
    ...messages.slice(0, POINTS_IN_FULL).map((point, index) => ({
      label: `M${index + 1}`,
      point,
      role: 'q' as const,
    })),
    ...ciphers.slice(0, POINTS_IN_FULL).map((point, index) => ({
      label: `M${index + 1}′`,
      point,
      role: 'r' as const,
    })),
  ];
  return (
    <div className="max-w-xl">
      <PointsPlot list={list} highlights={highlights} />
      <p className="mt-2 text-note text-muted">
        G is the base point; M1, M2, … are the message points and M1′, M2′, … their encrypted forms,
        the second halves C2 of the ciphertext pairs.
      </p>
    </div>
  );
}

/** How the text became points: the table, or Koblitz's tries. */
function EncodingStep({ result }: { result: EncryptionResult }) {
  const { encoding, points } = result;
  if (encoding.method === 'point') {
    return (
      <p>
        The message is the point Pm = <Mono>{pointText(points[0]!)}</Mono>, typed by hand.
      </p>
    );
  }
  if (encoding.method === 'table') {
    const characters = [...(result.text ?? '')];
    const bytes = encoding.alphabet === 'bytes';
    return (
      <>
        <p>
          Point table: every point other than O, sorted by x and then y, is numbered from 0. This
          curve has enough points for {ALPHABET_NAME[encoding.alphabet]}.{' '}
          {encoding.alphabet === 'letters'
            ? 'The space is 0 and A to Z are 1 to 26.'
            : encoding.alphabet === 'ascii'
              ? 'A character with code c is number c − 32.'
              : 'The text is written as UTF-8 bytes; byte b is number b.'}
        </p>
        <div className="relative max-h-64 overflow-auto rounded-lg border border-line">
          <table className="w-full border-collapse text-sm" data-testid="encoding-table">
            <caption className="sr-only">Each symbol of the message and its point</caption>
            <thead className="sticky top-0">
              <tr className="bg-sunken text-left text-xs font-medium tracking-wide text-muted uppercase">
                <th scope="col" className="px-3 py-1.5">
                  {bytes ? 'Byte' : 'Character'}
                </th>
                <th scope="col" className="px-3 py-1.5">
                  Number
                </th>
                <th scope="col" className="px-3 py-1.5">
                  Point Pm
                </th>
              </tr>
            </thead>
            <tbody className="font-mono text-note text-ink">
              {(result.symbols ?? []).slice(0, 40).map((symbol, index) => (
                <tr key={index} className="border-t border-line">
                  <td className="px-3 py-1.5">
                    {bytes
                      ? `0x${symbol.toString(16).padStart(2, '0')}`
                      : `“${characters[index] === ' ' ? ' ' : characters[index]?.toUpperCase()}”`}
                  </td>
                  <td className="px-3 py-1.5">{symbol}</td>
                  <td className="px-3 py-1.5">{pointText(points[index]!)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {points.length > 40 && <p>… and {points.length - 40} more symbols the same way.</p>}
      </>
    );
  }
  const encodings = result.koblitz ?? [];
  const K = encoding.K;
  return (
    <>
      <p>
        Koblitz’s method with K = {K.toString()}: the number m becomes the first x = m·K + j (j = 0,
        1, …) for which x³ + ax + b is a square mod p (Euler’s criterion), and y is its square root.
        Decoding is m = ⌊x / K⌋.
        {encoding.method === 'koblitz' &&
          ` The text is ${encoding.bytes} UTF-8 bytes, cut into chunks of up to ${encoding.chunk} bytes; each chunk read as one big number m.`}
      </p>
      {encodings.slice(0, POINTS_IN_FULL).map((entry, index) => (
        <Collapsible
          key={index}
          defaultOpen={index === 0}
          title={
            <>
              Point {index + 1}: m = <Mono>{shortNumber(entry.m)}</Mono>, found after{' '}
              {entry.tries.length} {entry.tries.length === 1 ? 'try' : 'tries'}
            </>
          }
          testId="koblitz-point"
        >
          {() => (
            <ul className="space-y-1 font-mono text-note text-ink" data-testid="koblitz-tries">
              {entry.tries.map((attempt) => (
                <li key={attempt.j.toString()} className="wrap-anywhere">
                  j = {attempt.j.toString()}: x = {shortNumber(attempt.x)}, x³ + ax + b ≡{' '}
                  {shortNumber(attempt.rhs)}{' '}
                  {attempt.square ? '→ a square ✓' : '→ not a square, try the next j'}
                </li>
              ))}
              <li className="wrap-anywhere font-semibold">Pm = {pointText(entry.point, true)}</li>
            </ul>
          )}
        </Collapsible>
      ))}
      {encodings.length > POINTS_IN_FULL && (
        <p>… and {encodings.length - POINTS_IN_FULL} more points the same way.</p>
      )}
    </>
  );
}

/** The encryption steps. */
export function EncryptionSteps({ result }: { result: EncryptionResult }) {
  const { setting, encrypted, PB } = result;
  const curve = setting.curve;
  return (
    <ol className="space-y-6" data-testid="encryption-steps">
      <Step number={1} title="The curve, G and the points">
        <p>
          Curve {setting.label}, base point G = <Mono>{pointText(setting.G, true)}</Mono>
          <Badge kind="public" /> of order n ={' '}
          <Mono>{setting.n === null ? 'unknown' : shortNumber(setting.n)}</Mono>.
        </p>
        <CurvePicture
          setting={setting}
          messages={result.points}
          ciphers={encrypted.map((entry) => entry.C2)}
        />
      </Step>
      <Step number={2} title="Bob’s keys">
        {result.nB !== null ? (
          <p>
            Private key nB = <Mono>{shortNumber(result.nB)}</Mono>
            <Badge kind="secret" />, public key PB = nB·G = <Mono>{pointText(PB, true)}</Mono>
            <Badge kind="public" />.
          </p>
        ) : (
          <p>
            Alice only has Bob’s public key PB = <Mono>{pointText(PB, true)}</Mono>
            <Badge kind="public" />; his private key stays with him.
          </p>
        )}
        {result.nB !== null && (
          <Collapsible title={<>The working of PB = nB·G (double-and-add)</>}>
            {() => <MultiplyWorking curve={curve} k={result.nB!} point={setting.G} base="G" />}
          </Collapsible>
        )}
      </Step>
      <Step number={3} title="Text to points">
        <EncodingStep result={result} />
      </Step>
      <Step number={4} title="Each point: C1 = kG and C2 = Pm + kPB">
        {result.fixedK && (
          <p className="text-warning">
            k was chosen by hand and is the same for every point. Real encryption uses a fresh
            random k each time: reusing k leaks the other points (see the tampering lab in Learn).
          </p>
        )}
        {encrypted.slice(0, POINTS_IN_FULL).map((entry, index) => (
          <div
            key={index}
            className="space-y-2 rounded-lg bg-sunken p-3"
            data-testid="encrypted-point"
          >
            <p className="font-medium text-ink">
              Point {index + 1}: Pm = <Mono>{pointText(entry.Pm, true)}</Mono>, k ={' '}
              <Mono>{shortNumber(entry.k)}</Mono>
              <Badge kind="secret" />
            </p>
            <Collapsible
              title={
                <>
                  C1 = kG = <Mono>{pointText(entry.C1, true)}</Mono>
                </>
              }
            >
              {() => <MultiplyWorking curve={curve} k={entry.k} point={setting.G} base="G" />}
            </Collapsible>
            <Collapsible
              title={
                <>
                  kPB = <Mono>{pointText(entry.kPB, true)}</Mono>
                </>
              }
            >
              {() => <MultiplyWorking curve={curve} k={entry.k} point={PB} base="PB" />}
            </Collapsible>
            <Collapsible
              title={
                <>
                  C2 = Pm + kPB = <Mono>{pointText(entry.C2, true)}</Mono>
                </>
              }
            >
              {() => (
                <AddWorking
                  curve={curve}
                  first={entry.Pm}
                  second={entry.kPB}
                  labels={{ p: 'Pm', q: 'kPB', r: 'C2' }}
                />
              )}
            </Collapsible>
            {entry.exposed && (
              <p className="font-medium text-danger">
                kPB = O here, so C2 = Pm: this point was sent unencrypted.
              </p>
            )}
          </div>
        ))}
        {encrypted.length > POINTS_IN_FULL && (
          <p>… and {encrypted.length - POINTS_IN_FULL} more points, each with its own k.</p>
        )}
      </Step>
      <Step number={5} title="The ciphertext">
        <p>
          The pairs {'{C1, C2}'} are the ciphertext, sent with the public setting (curve, G, n, PB)
          and the encoding, so Bob knows how to read it. k is thrown away.
        </p>
      </Step>
    </ol>
  );
}

/** The decryption steps. */
export function DecryptionSteps({ result }: { result: DecryptionResult }) {
  const { ciphertext, decrypted, nB } = result;
  const curve = ciphertext.curve;
  return (
    <ol className="space-y-6" data-testid="decryption-steps">
      <Step number={1} title="For each pair: nB·C1, its negative, then C2 − nB·C1">
        <p>nB·C1 = nB·k·G = k·nB·G = k·PB, the same mask Alice added. Subtracting it leaves Pm.</p>
        {decrypted.slice(0, POINTS_IN_FULL).map((entry, index) => {
          const pair = ciphertext.pairs[index]!;
          return (
            <div
              key={index}
              className="space-y-2 rounded-lg bg-sunken p-3"
              data-testid="decrypted-point"
            >
              <p className="font-medium text-ink">
                Pair {index + 1}: C1 = <Mono>{pointText(pair.C1, true)}</Mono>, C2 ={' '}
                <Mono>{pointText(pair.C2, true)}</Mono>
              </p>
              <Collapsible
                title={
                  <>
                    nB·C1 = <Mono>{pointText(entry.mask, true)}</Mono>
                  </>
                }
              >
                {() => <MultiplyWorking curve={curve} k={nB} point={pair.C1} base="C1" />}
              </Collapsible>
              <p>
                −(nB·C1) = <Mono>{pointText(entry.negMask, true)}</Mono> (same x, y → p − y)
              </p>
              <Collapsible
                title={
                  <>
                    Pm = C2 − nB·C1 = <Mono>{pointText(entry.Pm, true)}</Mono>
                  </>
                }
              >
                {() => (
                  <AddWorking
                    curve={curve}
                    first={pair.C2}
                    second={entry.negMask}
                    labels={{ p: 'C2', q: '−nB·C1', r: 'Pm' }}
                  />
                )}
              </Collapsible>
            </div>
          );
        })}
        {decrypted.length > POINTS_IN_FULL && (
          <p>… and {decrypted.length - POINTS_IN_FULL} more pairs the same way.</p>
        )}
      </Step>
      <Step number={2} title="Points to the message">
        <p>
          {ciphertext.encoding.method === 'table'
            ? 'Each point is looked up in the sorted list of points; its position is the character.'
            : ciphertext.encoding.method === 'point'
              ? 'The message was a point, so there is nothing to decode.'
              : 'Each point gives back m = ⌊x / K⌋, and the numbers give back the bytes of the text.'}
        </p>
      </Step>
    </ol>
  );
}
