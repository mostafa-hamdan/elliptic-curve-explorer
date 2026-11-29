/**
 * The chord-and-reflect picture mod p for one addition: the curve's points, the "line"
 * y ≡ λx + c (mod p) through P and Q (it leaves the top of the square and comes back at
 * the bottom), the third point −R where it meets the curve, and the reflection to R.
 * Shown on the Add tab and on the Learn page. Every number comes from the engine's trace;
 * the picture only draws it. Large curves get a note instead, because their points cannot
 * be drawn one by one.
 */
import { useId, useMemo, useState, type ReactNode } from 'react';
import {
  listPoints,
  mod,
  negate,
  type AdditionTrace,
  type AffinePoint,
  type Curve,
} from '@shared/ecc/index.ts';
import { Callout } from '../../components/ui/Callout.tsx';
import { pointText } from '../../lib/format.ts';

/** Largest p drawn dot by dot (the same limit as the scatter plot of all points). */
export const MOD_LINE_MAX_P = 400n;

/** Width of the drawing in screen pixels, used to size dots and text in field units. */
const PIXELS = 480;

/**
 * The pieces of the line y ≡ λx + c (mod p) inside the p × p square. With the slope taken
 * between −p/2 and p/2 the line wraps as few times as possible; each wrap is one segment.
 *
 * Formula: piece k is y = λ·x + c − k·p, kept where 0 ≤ y ≤ p (centres of cells at +0.5).
 *
 * @param lambda - the slope, 0 … p − 1.
 * @param c - the intercept, 0 … p − 1.
 * @param p - the prime.
 * @returns segments in field units, ready for SVG (y grows upwards here).
 */
export function wrappedSegments(
  lambda: bigint,
  c: bigint,
  p: bigint,
): Array<{ x1: number; y1: number; x2: number; y2: number }> {
  const size = Number(p);
  const slope = Number(lambda > p / 2n ? lambda - p : lambda);
  const at = (x: number, k: number) => slope * (x - 0.5) + Number(c) + 0.5 - k * size;
  if (slope === 0) return [{ x1: 0, y1: at(0, 0), x2: size, y2: at(0, 0) }];
  const segments: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  // k runs over every copy of the line that crosses the square.
  const low = Math.floor(Math.min(at(0, 0), at(size, 0)) / size) - 1;
  const high = Math.ceil(Math.max(at(0, 0), at(size, 0)) / size) + 1;
  for (let k = low; k <= high; k += 1) {
    // Where this copy enters and leaves the band 0 ≤ y ≤ size.
    const xAtBottom = (0 - (Number(c) + 0.5 - k * size)) / slope + 0.5;
    const xAtTop = (size - (Number(c) + 0.5 - k * size)) / slope + 0.5;
    const x1 = Math.max(0, Math.min(xAtBottom, xAtTop));
    const x2 = Math.min(size, Math.max(xAtBottom, xAtTop));
    if (x2 > x1) segments.push({ x1, y1: at(x1, k), x2, y2: at(x2, k) });
  }
  return segments;
}

interface ModLineViewProps {
  curve: Curve;
  /** The engine's working for P + Q (or 2P). */
  trace: AdditionTrace;
  /** Hook for browser tests. */
  testId?: string;
  /** Controls shown beside the picture, for example point pickers on the Learn page. */
  controls?: ReactNode;
  /** Names for the two inputs and the sum, for example Pm, kPB and C2 when encrypting. */
  labels?: { p: string; q: string; r: string };
}

/** The picture mod p with a "Show the line" switch and the numbers that go with it. */
export function ModLineView({
  curve,
  trace,
  testId = 'mod-line',
  controls,
  labels = { p: 'P', q: 'Q', r: 'R' },
}: ModLineViewProps) {
  const [showLine, setShowLine] = useState(true);
  const switchId = useId();
  const small = curve.p <= MOD_LINE_MAX_P;
  const points = useMemo(() => (small ? listPoints(curve) : []), [curve, small]);

  if (!small) {
    return (
      <Callout
        tone="info"
        title="No picture mod p for a curve this large"
        data-testid={`${testId}-off`}
      >
        The picture mod p draws every point, so it is shown for p up to {MOD_LINE_MAX_P.toString()}.
        This curve has about p points, far too many to draw. The All points tab still shows its
        shape over the real numbers (rescaled, not to scale), and the steps below are exact.
      </Callout>
    );
  }

  const size = Number(curve.p);
  const unit = size / PIXELS; // one screen pixel in field units
  const P = trace.p;
  const Q = trace.q;
  const R = trace.result;
  const minusR = R === null ? null : (negate(curve, R) as AffinePoint);
  const lambda = trace.slope?.lambda ?? null;
  const c = lambda !== null && P !== null ? mod(P.y - lambda * P.x, curve.p) : null;
  const vertical = lambda === null && P !== null && Q !== null && R === null;

  // Centre of the cell for a point; y is flipped because SVG grows downwards.
  const cx = (x: bigint | number) => Number(x) + 0.5;
  const cy = (y: bigint | number) => size - (Number(y) + 0.5);
  const segments = lambda !== null && c !== null ? wrappedSegments(lambda, c, curve.p) : [];
  const ring = (x: number) =>
    lambda !== null && c !== null ? Number(mod(lambda * BigInt(x) + c, curve.p)) : 0;
  const doubling = trace.kind === 'doubling' || trace.kind === 'vertical-tangent';
  const name = doubling ? `2${labels.p}` : `${labels.p} + ${labels.q}`;

  return (
    <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,250px)]" data-testid={testId}>
      <svg
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={`The points of the curve mod ${curve.p.toString()}${showLine && lambda !== null ? `, the line y ≡ ${lambda.toString()}x + ${c?.toString() ?? ''}` : ''}, and ${name} = ${pointText(R)}`}
        className="aspect-square w-full max-w-[480px] rounded-lg border border-line bg-sunken"
      >
        {showLine &&
          segments.map((segment, index) => (
            <line
              key={`s${index}`}
              x1={segment.x1}
              y1={size - segment.y1}
              x2={segment.x2}
              y2={size - segment.y2}
              className="stroke-primary"
              strokeWidth={1.2 * unit}
              opacity={0.45}
            />
          ))}
        {showLine &&
          lambda !== null &&
          Array.from({ length: size }, (_, x) => (
            <circle
              key={`l${x}`}
              cx={cx(x)}
              cy={cy(ring(x))}
              r={4.5 * unit}
              className="fill-none stroke-primary"
              strokeWidth={1.3 * unit}
              opacity={0.7}
            />
          ))}
        {showLine && vertical && P !== null && (
          <line
            x1={cx(P.x)}
            y1={0}
            x2={cx(P.x)}
            y2={size}
            className="stroke-primary"
            strokeWidth={1.6 * unit}
          />
        )}
        {points.map((point) => (
          <circle
            key={`${point.x},${point.y}`}
            cx={cx(point.x)}
            cy={cy(point.y)}
            r={3 * unit}
            className="fill-ink-soft"
          />
        ))}
        {R !== null && minusR !== null && (
          <>
            <line
              x1={cx(minusR.x)}
              y1={cy(minusR.y)}
              x2={cx(R.x)}
              y2={cy(R.y)}
              className="stroke-point-r"
              strokeWidth={1.6 * unit}
              strokeDasharray={`${5 * unit} ${4 * unit}`}
            />
            <circle
              cx={cx(minusR.x)}
              cy={cy(minusR.y)}
              r={7 * unit}
              className="fill-surface stroke-muted"
              strokeWidth={2 * unit}
            />
            <circle cx={cx(R.x)} cy={cy(R.y)} r={7 * unit} className="fill-point-r" />
          </>
        )}
        {Q !== null && <circle cx={cx(Q.x)} cy={cy(Q.y)} r={7 * unit} className="fill-point-q" />}
        {P !== null && <circle cx={cx(P.x)} cy={cy(P.y)} r={7 * unit} className="fill-point-p" />}
        {/* Labels, right of each point or left of it near the right edge */}
        {(
          [
            [P, labels.p, 'fill-point-p'],
            // When doubling, Q is P itself, so only one label is drawn.
            [Q, doubling ? '' : labels.q, 'fill-point-q'],
            [minusR, `−${labels.r}`, 'fill-muted'],
            [R, labels.r, 'fill-point-r'],
          ] as const
        ).map(([point, text, tone]) =>
          point === null || text === '' ? null : (
            <text
              key={text}
              x={cx(point.x) + (Number(point.x) > size - 3 ? -22 * unit : 10 * unit)}
              y={cy(point.y) - 8 * unit}
              fontSize={13 * unit}
              className={`${tone} font-semibold`}
            >
              {text}
            </text>
          ),
        )}
      </svg>

      <div className="min-w-0 space-y-4">
        {controls}
        <label
          htmlFor={switchId}
          className="flex cursor-pointer items-center gap-2 text-sm text-ink"
        >
          <input
            id={switchId}
            type="checkbox"
            checked={showLine}
            onChange={(event) => setShowLine(event.target.checked)}
            className="h-4 w-4 accent-primary"
            data-testid={`${testId}-toggle`}
          />
          Show the line
        </label>
        <dl className="space-y-1 rounded-lg border border-line bg-surface p-3 font-mono text-note">
          <div className="flex justify-between gap-2">
            <dt className="text-muted">line</dt>
            <dd data-testid={`${testId}-equation`}>
              {lambda !== null && c !== null
                ? `y ≡ ${lambda.toString()}x + ${c.toString()}`
                : vertical && P !== null
                  ? `x = ${P.x.toString()}`
                  : '—'}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-muted">−{labels.r}</dt>
            <dd>{pointText(minusR)}</dd>
          </div>
          <div className="flex justify-between gap-2 font-semibold">
            <dt className="text-point-r">
              {labels.r} = {name}
            </dt>
            <dd data-testid="mod-sum">{pointText(R)}</dd>
          </div>
        </dl>
        <p className="text-note text-ink-soft">
          {vertical
            ? 'The line is vertical, so it meets the curve only at P, Q and the point at infinity: the sum is O.'
            : P === null || Q === null
              ? 'One of the points is O, the identity, so the sum is simply the other point and no line is needed.'
              : `Hollow rings: the line mod ${curve.p.toString()}. It leaves the top and comes back at the bottom, yet it meets the curve in exactly one more point, −R; reflecting it gives R.`}
        </p>
      </div>
    </div>
  );
}
