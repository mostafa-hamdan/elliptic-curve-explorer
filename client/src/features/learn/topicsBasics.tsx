/**
 * The first four Learn topics, about the curve itself: what an elliptic curve is, adding
 * points, the point at infinity and inverses, and scalar multiplication. Every worked
 * example is computed by the engine when the page loads, never typed in by hand, so the
 * text and the Explorer always agree.
 */
import {
  add,
  addWithSteps,
  createCurve,
  hasseCheck,
  listPoints,
  mod,
  multiply,
  multiplyWithSteps,
  negate,
  rightHandSide,
  type AffinePoint,
} from '@shared/ecc/index.ts';
import { plain, pointText, signed } from '../../lib/format.ts';
import { RealCurveView } from '../real/RealCurveView.tsx';
import { Formula, Sub, Working } from './blocks.tsx';
import { ModLinePlot } from './ModLinePlot.tsx';
import { curvePieces } from './realCurve.ts';
import type { LearnTopic } from './types.ts';

/* ---------- Worked examples, computed once by the engine ---------- */

const E23 = createCurve(23n, 1n, 1n);
const E23_POINTS = listPoints(E23);
const E23_COUNT = BigInt(E23_POINTS.length + 1);
const E23_HASSE = hasseCheck(E23.p, E23_COUNT);
const P23: AffinePoint = { x: 3n, y: 10n };
const Q23: AffinePoint = { x: 9n, y: 7n };
const ADD_TRACE = addWithSteps(E23, P23, Q23);
const DOUBLE_TRACE = addWithSteps(E23, P23, P23);

// Inverses: −P, P + (−P) = O, P + O = P, and a point with y = 0, which doubles to O.
const NEG_P23 = negate(E23, P23) as AffinePoint;
const P_PLUS_NEG = add(E23, P23, NEG_P23);
const P_PLUS_O = add(E23, P23, null);
const FLAT = E23_POINTS.find((point) => point.y === 0n)!;
const FLAT_DOUBLE = add(E23, FLAT, FLAT);

const E17 = createCurve(17n, 2n, 2n);
const G17: AffinePoint = { x: 5n, y: 1n };
const K_EXAMPLE = 13n;
const MULTIPLY_TRACE = multiplyWithSteps(E17, K_EXAMPLE, G17);
const ORDER_17 = 19n;
const ORDER_CHECK = multiply(E17, ORDER_17, G17);

/* ---------- Pictures ---------- */

/** The real curve y² = x³ − x + 1 next to the dots of E23(1, 1). */
function TwoPictures() {
  // Upper and lower halves are separate strokes, so the open branch is not closed off by
  // a vertical line at the right edge.
  // The curve stops at x = 2.6, where y ≈ ±4, so it ends just inside the frame.
  const real = curvePieces(-1, 1, -2, 2.6, 300)
    .flatMap((piece) => [piece.slice(0, piece.length / 2), piece.slice(piece.length / 2)])
    .map((piece) =>
      piece
        .map(([x, y], index) => {
          const px = 10 + ((x + 2) / 5) * 180;
          const py = 100 - (y / 4) * 90;
          return `${index ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`;
        })
        .join(''),
    )
    .join('');
  return (
    <div className="my-4 grid max-w-3xl gap-4 sm:grid-cols-2">
      <figure className="m-0 rounded-xl border border-line bg-surface p-3">
        <svg
          viewBox="0 0 200 200"
          className="h-auto w-full"
          role="img"
          aria-label="The smooth real curve y² = x³ − x + 1"
        >
          <line x1="10" x2="190" y1="100" y2="100" className="stroke-line-strong" />
          <line x1="82" x2="82" y1="10" y2="190" className="stroke-line-strong" />
          <path d={real} fill="none" className="stroke-primary" strokeWidth="2.5" />
        </svg>
        <figcaption className="mt-2 text-note text-muted">
          Over the real numbers: y² = x³ − x + 1, a smooth curve.
        </figcaption>
      </figure>
      <figure className="m-0 rounded-xl border border-line bg-surface p-3">
        <svg
          viewBox="0 0 200 200"
          className="h-auto w-full"
          role="img"
          aria-label={`The ${E23_POINTS.length} points of E23(1, 1) as dots`}
        >
          <rect x="10" y="10" width="180" height="180" className="fill-sunken" rx="6" />
          {E23_POINTS.map((point) => (
            <circle
              key={`${point.x},${point.y}`}
              cx={14 + (Number(point.x) / 22) * 172}
              cy={186 - (Number(point.y) / 22) * 172}
              r="3.6"
              className="fill-primary"
            />
          ))}
        </svg>
        <figcaption className="mt-2 text-note text-muted">
          Mod 23: y² ≡ x³ + x + 1, a scatter of {E23_POINTS.length} dots (plus O).
        </figcaption>
      </figure>
    </div>
  );
}

/* ---------- The topics ---------- */

export const BASICS_TOPICS: readonly LearnTopic[] = [
  {
    slug: 'elliptic-curves',
    title: 'What is an elliptic curve?',
    short: 'Elliptic curves',
    group: 'Curves and points',
    summary:
      'The equation y² = x³ + ax + b, first as a smooth curve and then as the dots you get when the same equation is worked mod a prime.',
    tryIt: {
      kind: 'explorer',
      preset: 'e23-1-1',
      tab: 'points',
      note: 'Opens E23(1, 1) in the Explorer: list all 28 points, with the Hasse check and a plot.',
      button: 'Open in the Explorer',
    },
    body: () => (
      <>
        <p>An elliptic curve is the set of points (x, y) that satisfy</p>
        <Formula>y² = x³ + ax + b</Formula>
        <p>
          together with one extra point, O, called the point at infinity. O plays the part of zero
          when points are added, as the next topics show.
        </p>

        <Sub>Two views of the same equation</Sub>
        <p>
          With real numbers the curve is a smooth line, symmetric about the x-axis. Cryptography
          uses whole numbers mod a prime p instead: x and y run from 0 to p − 1 and both sides are
          compared mod p. The curve then becomes a scatter of dots, written Ep(a, b).
        </p>
        <TwoPictures />

        <Sub>Is a point on the curve?</Sub>
        <p>Work out both sides mod p and compare. For (3, 10) on E23(1, 1):</p>
        <Working
          rows={[
            ['Left side', `y² = 10² = 100 ≡ ${plain(mod(P23.y * P23.y, E23.p))} (mod 23)`],
            [
              'Right side',
              `x³ + x + 1 = 27 + 3 + 1 = 31 ≡ ${plain(rightHandSide(E23, P23.x))} (mod 23)`,
            ],
            ['Verdict', 'Both sides agree, so (3, 10) is on the curve.'],
          ]}
        />

        <Sub>The rule that a, b must follow</Sub>
        <p>The curve must not be singular, which means</p>
        <Formula>4a³ + 27b² ≢ 0 (mod p)</Formula>
        <p>
          A singular curve has a sharp point or crosses itself, and the addition rule breaks there.
          The Explorer checks this as you type.
        </p>

        <Sub>How many points?</Sub>
        <p>
          E23(1, 1) has {plain(E23_COUNT)} points including O. Hasse’s theorem says the count N is
          always close to p + 1:
        </p>
        <Formula>|N − (p + 1)| ≤ 2√p</Formula>
        <p>
          For p = 23 that allows {plain(E23_HASSE.lower)} to {plain(E23_HASSE.upper)} points, and{' '}
          {plain(E23_COUNT)} is inside. The Explorer shows this check every time it lists the points
          of a curve.
        </p>
      </>
    ),
  },
  {
    slug: 'point-addition',
    title: 'Adding points',
    short: 'Adding points',
    group: 'Curves and points',
    summary:
      'Draw a line through two points, find where it meets the curve again, and reflect. The same rule, written as formulas, works mod p.',
    tryIt: {
      kind: 'explorer',
      preset: 'e23-1-1',
      tab: 'add',
      note: 'Opens this example on the Explorer’s Add tab, with every step shown.',
      button: 'Open in the Explorer',
    },
    body: () => {
      const slope = ADD_TRACE.slope!;
      const dSlope = DOUBLE_TRACE.slope!;
      return (
        <>
          <p>
            To add two points P and Q, draw the line through them. It meets the curve in exactly one
            more point, called −R. Reflect −R in the x-axis to get R = P + Q. To double a point (P +
            P), use the tangent line at P instead.
          </p>
          <Formula>
            λ = (y₂ − y₁) / (x₂ − x₁) for a chord, λ = (3x₁² + a) / (2y₁) for a tangent
          </Formula>
          <Formula>x₃ = λ² − x₁ − x₂, y₃ = λ(x₁ − x₃) − y₁</Formula>
          <p>
            Mod p there is no ordinary division: dividing by d means multiplying by d⁻¹, the number
            with d · d⁻¹ ≡ 1 (mod p), found with the extended Euclidean algorithm.
          </p>

          <Sub>See it move</Sub>
          <p>
            Both pictures are live. Over the real numbers, drag P and Q or change a and b; mod 23,
            choose two points and follow the same line as it wraps around.
          </p>
          <div className="space-y-6" data-testid="learn-pictures">
            <div className="min-w-0">
              <h3 className="mb-3 text-base font-semibold text-ink">Over the real numbers</h3>
              <RealCurveView initialA={-1} initialB={1} />
            </div>
            <div className="min-w-0">
              <h3 className="mb-3 text-base font-semibold text-ink">Mod p, on E23(1, 1)</h3>
              <ModLinePlot />
            </div>
          </div>

          <Sub>Worked example: (3, 10) + (9, 7) on E23(1, 1)</Sub>
          <Working
            rows={[
              [
                'Slope λ',
                `(${plain(Q23.y)} − ${plain(P23.y)}) / (${plain(Q23.x)} − ${plain(P23.x)}) = ${signed(slope.numeratorRaw)} / ${signed(slope.denominatorRaw)} ≡ ${plain(slope.numerator)} · ${plain(slope.denominator)}⁻¹`,
              ],
              [
                'Inverse',
                `${plain(slope.denominator)}⁻¹ ≡ ${plain(slope.inverse.inverse ?? 0n)} (mod 23), since ${plain(slope.denominator)} · ${plain(slope.inverse.inverse ?? 0n)} = ${plain(slope.denominator * (slope.inverse.inverse ?? 0n))} ≡ 1`,
              ],
              [
                'λ',
                `${plain(slope.numerator)} · ${plain(slope.inverse.inverse ?? 0n)} = ${plain(slope.product)} ≡ ${plain(slope.lambda)}`,
              ],
              [
                'x₃',
                `${plain(slope.lambda)}² − ${plain(P23.x)} − ${plain(Q23.x)} = ${plain(ADD_TRACE.x3Raw!)} ≡ ${plain(ADD_TRACE.result!.x)}`,
              ],
              [
                'y₃',
                `${plain(slope.lambda)} · (${plain(P23.x)} − ${plain(ADD_TRACE.result!.x)}) − ${plain(P23.y)} = ${plain(ADD_TRACE.y3Raw!)} ≡ ${plain(ADD_TRACE.result!.y)}`,
              ],
              ['Answer', `P + Q = ${pointText(ADD_TRACE.result)}`],
            ]}
          />

          <Sub>Doubling: 2 · (3, 10)</Sub>
          <Working
            rows={[
              [
                'Slope λ',
                `(3 · ${plain(P23.x)}² + 1) / (2 · ${plain(P23.y)}) = ${plain(dSlope.numeratorRaw)} / ${plain(dSlope.denominatorRaw)} ≡ ${plain(dSlope.numerator)} · ${plain(dSlope.denominator)}⁻¹ ≡ ${plain(dSlope.lambda)}`,
              ],
              [
                'x₃',
                `${plain(dSlope.lambda)}² − 2 · ${plain(P23.x)} = ${plain(DOUBLE_TRACE.x3Raw!)} ≡ ${plain(DOUBLE_TRACE.result!.x)}`,
              ],
              [
                'y₃',
                `${plain(dSlope.lambda)} · (${plain(P23.x)} − ${plain(DOUBLE_TRACE.result!.x)}) − ${plain(P23.y)} = ${plain(DOUBLE_TRACE.y3Raw!)} ≡ ${plain(DOUBLE_TRACE.result!.y)}`,
              ],
              ['Answer', `2P = ${pointText(DOUBLE_TRACE.result)}`],
            ]}
          />
          <p>
            One case is missing: a vertical line, which meets the curve nowhere else. That is where
            the point at infinity comes in, in the next topic.
          </p>
        </>
      );
    },
  },
  {
    slug: 'infinity-and-inverses',
    title: 'The point at infinity and inverses',
    short: 'Infinity and inverses',
    group: 'Curves and points',
    summary:
      'A vertical line meets the curve at one extra point, O. It works like zero, every point has a mirror image that adds up to it, and with it the points form a group.',
    tryIt: {
      kind: 'explorer',
      preset: 'e23-1-1',
      tab: 'add',
      Q: [NEG_P23.x.toString(), NEG_P23.y.toString()],
      note: `Opens the Add tab with P = ${pointText(P23)} and Q = −P = ${pointText(NEG_P23)}, so the answer is O.`,
      button: 'Open in the Explorer',
    },
    body: () => (
      <>
        <p>
          If P and Q are mirror images, (x, y) and (x, −y), the line through them is vertical and
          never meets the curve a third time. We say it meets the curve at infinity, and call that
          point O. So P + (−P) = O.
        </p>

        <Sub>The inverse of a point</Sub>
        <p>Mod p, −y is written as p − y, so the mirror image of a point is</p>
        <Formula>−(x, y) = (x, p − y)</Formula>
        <p>For P = {pointText(P23)} on E23(1, 1):</p>
        <Working
          rows={[
            ['−P', `(${plain(P23.x)}, 23 − ${plain(P23.y)}) = ${pointText(NEG_P23)}`],
            [
              'On the curve?',
              `${plain(NEG_P23.y)}² = ${plain(NEG_P23.y * NEG_P23.y)} ≡ ${plain(mod(NEG_P23.y * NEG_P23.y, E23.p))} and ${plain(P23.x)}³ + ${plain(P23.x)} + 1 ≡ ${plain(rightHandSide(E23, P23.x))}: yes`,
            ],
            ['P + (−P)', `${pointText(P_PLUS_NEG)}: x₂ − x₁ = 0, so the slope has no inverse`],
          ]}
        />

        <Sub>O works like zero</Sub>
        <p>
          Adding O changes nothing: P + O = P, here {pointText(P23)} + O = {pointText(P_PLUS_O)}.
          And O is its own inverse, so O + O = O. That is why a calculation can start from O, as
          double-and-add does for k = 0.
        </p>

        <Sub>Doubling a point with y = 0</Sub>
        <p>
          A point with y = 0 sits on the x-axis, so its tangent is vertical and the doubling slope
          (3x² + a) / (2y) would divide by zero. On E23(1, 1) that point is {pointText(FLAT)},
          because {plain(FLAT.x)}³ + {plain(FLAT.x)} + 1 = {plain(FLAT.x ** 3n + FLAT.x + 1n)} ≡ 0
          (mod 23). It is its own mirror image, and
        </p>
        <Formula>
          2 · {pointText(FLAT)} = {pointText(FLAT_DOUBLE)}
        </Formula>

        <Sub>The points form a group</Sub>
        <p>With O included, adding points follows the same rules as adding whole numbers:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>the sum of two points of the curve is always a point of the curve;</li>
          <li>O is the identity: P + O = P;</li>
          <li>every point has an inverse: P + (−P) = O;</li>
          <li>the order does not matter: P + Q = Q + P;</li>
          <li>and neither does the grouping: (P + Q) + R = P + (Q + R).</li>
        </ul>
        <p>
          These rules are what make kP, P added to itself k times, well defined. The app’s tests
          check them on many small curves.
        </p>
      </>
    ),
  },
  {
    slug: 'scalar-multiplication',
    title: 'Scalar multiplication',
    short: 'Scalar multiplication',
    group: 'Curves and points',
    summary:
      'kP means adding P to itself k times. Double-and-add does it in about log₂ k steps, which is what makes 256-bit keys practical.',
    tryIt: {
      kind: 'explorer',
      preset: 'e17-2-2',
      tab: 'multiply',
      scalar: K_EXAMPLE.toString(),
      note: `Opens ${plain(K_EXAMPLE)}P on E17(2, 2) on the Multiply tab, with the double-and-add table.`,
      button: 'Open in the Explorer',
    },
    body: () => (
      <>
        <p>
          kP is P + P + … + P with k copies. Adding one copy at a time would take k − 1 additions:
          fine for k = 5, impossible for a 256-bit k, which has about 77 digits.
        </p>

        <Sub>Double-and-add</Sub>
        <p>
          Write k in binary and read it from the left. Start with R = P for the first 1. For each
          later bit, double R, and when the bit is 1 also add P.
        </p>
        <p>
          Example on E17(2, 2) with P = {pointText(G17)} and k = {plain(K_EXAMPLE)} ={' '}
          {MULTIPLY_TRACE.bits}₂:
        </p>
        <div className="my-3 max-w-3xl overflow-x-auto rounded-lg border border-line">
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">Double-and-add for 13P on E17(2, 2)</caption>
            <thead>
              <tr className="bg-sunken text-left text-xs font-medium tracking-wide text-muted uppercase">
                <th scope="col" className="px-3 py-2">
                  Bit
                </th>
                <th scope="col" className="px-3 py-2">
                  Operation
                </th>
                <th scope="col" className="px-3 py-2">
                  Running result
                </th>
              </tr>
            </thead>
            <tbody className="font-mono text-ink">
              {MULTIPLY_TRACE.rows.map((row) => (
                <tr key={row.index} className="border-t border-line">
                  <td className="px-3 py-2">{row.bit}</td>
                  <td className="px-3 py-2 font-sans text-ink-soft">
                    {row.operation === 'start'
                      ? 'Start: R = P'
                      : row.operation === 'double'
                        ? 'Double: R ← 2R'
                        : 'Double, then add P: R ← 2R + P'}
                  </td>
                  <td className="px-3 py-2">
                    {plain(row.multiple)}P = {pointText(row.result)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          That is {MULTIPLY_TRACE.doublings} doublings and {MULTIPLY_TRACE.additions} additions
          instead of {plain(K_EXAMPLE - 1n)} additions. A 256-bit k needs about 256 doublings and at
          most 256 additions.
        </p>

        <Sub>The order of a point</Sub>
        <p>
          Keep adding P and you eventually come back to O. The number of steps is the order of P.
          Here {plain(ORDER_17)}P = {pointText(ORDER_CHECK)}, so P has order {plain(ORDER_17)}, and
          every multiple of P repeats after that: (k + {plain(ORDER_17)})P = kP. The multiples
          animation on the Multiply tab walks this cycle dot by dot.
        </p>

        <Sub>Fast forward, slow back</Sub>
        <p>
          Going forward, from k to kP, takes a few hundred steps even for a 256-bit k. The next
          topic shows why going back, from P and kP to k, does not.
        </p>
      </>
    ),
  },
];
