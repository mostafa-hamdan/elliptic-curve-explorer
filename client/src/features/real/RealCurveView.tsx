/**
 * The curve over the real numbers, to see why the addition rule works: drag P and Q along
 * the curve, and the chord (or the tangent, for 2P) meets the curve in a third point −R,
 * whose mirror image is R = P + Q. A vertical line meets the curve only "at infinity", so
 * the sum is O. Zoom with the buttons (or Ctrl + mouse wheel) and drag the background to
 * move around. Used in the Explorer and on the Learn page. Floating point is fine here:
 * the picture only illustrates, and every real result in the app comes from the engine.
 */
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { Curve } from '@shared/ecc/index.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Callout } from '../../components/ui/Callout.tsx';
import { ChoiceGroup } from '../../components/ui/ChoiceGroup.tsx';
import { cx } from '../../lib/cx.ts';
import {
  curvePieces,
  drawableCoefficients,
  fitView,
  formatReal,
  isSingularReal,
  leftmostRoot,
  nearestCurvePoint,
  pointNear,
  realAdd,
  realTickStep,
  rhs,
  signedCoefficient,
  type RealPoint,
  type RealView,
} from '../learn/realCurve.ts';

/** Size of the drawing in SVG units; it scales to the width of its box. */
const WIDTH = 560;
const HEIGHT = 420;

/** A point of the picture: where it is along the x-axis, and on which half of the curve. */
interface Handle {
  x: number;
  upper: boolean;
}

/** The lecture example: y² = x³ + 73 with P = (2, 9) and Q = (3, 10), so P + Q = (−4, −3). */
const LECTURE = { a: 0, b: 73, P: { x: 2, upper: true }, Q: { x: 3, upper: true } };

/**
 * The point of the curve for a handle. When there is no point at that x (left of the
 * curve, or in the gap between its two pieces), the nearest x that has one is used.
 *
 * @param a - coefficient a.
 * @param b - coefficient b.
 * @param handle - where the point should be.
 * @returns the point, or null when the curve cannot be drawn.
 */
function pointOf(a: number, b: number, handle: Handle): RealPoint {
  // A hair below zero is rounding at the place where the curve turns vertical (y = 0).
  if (rhs(a, b, handle.x) >= -1e-9) {
    const y = Math.sqrt(Math.max(0, rhs(a, b, handle.x)));
    return { x: handle.x, y: handle.upper ? y : -y };
  }
  const root = leftmostRoot(a, b);
  return pointNear(a, b, handle.x, handle.upper, root, Math.max(root, handle.x) + 4);
}

/** Starting places for P and Q on a curve: well apart, both on the upper half. */
function startHandles(a: number, b: number): { P: Handle; Q: Handle } {
  const root = leftmostRoot(a, b);
  // Rounded to one decimal, so the boxes start with tidy numbers.
  const tidy = (x: number) => Math.round(x * 10) / 10;
  return { P: { x: tidy(root + 0.7), upper: true }, Q: { x: tidy(root + 2.4), upper: true } };
}

/** A number box for one value of the picture (a, b, the x of P or of Q). */
function NumberBox({
  label,
  value,
  onChange,
  step = 'any',
  testId,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  step?: string;
  testId?: string;
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-note font-medium text-ink-soft">
        {label}
      </label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        step={step}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        data-testid={testId}
        className="h-9 w-full rounded-lg border border-line-strong bg-surface px-2.5 font-mono text-sm text-ink hover:border-muted"
      />
    </div>
  );
}

/** A number for an input box: up to four decimals, no trailing zeros. */
function boxText(value: number): string {
  return String(Number(value.toFixed(4)));
}

interface RealCurveViewProps {
  /** Coefficients to start with (already small enough to draw). */
  initialA: number;
  initialB: number;
  /** A sentence shown when the coefficients were rescaled from a larger curve. */
  rescaledNote?: string | null;
  /** Offer the lecture example y² = x³ + 73 and "Double R". */
  showLecture?: boolean;
  /** Controls beside the drawing (wide boxes) or under it (narrow ones). */
  layout?: 'side' | 'stacked';
  /** Hook for browser tests. */
  testId?: string;
}

/** The interactive real-number picture with its controls and numbers. */
export function RealCurveView({
  initialA,
  initialB,
  rescaledNote = null,
  showLecture = true,
  layout = 'side',
  testId = 'real-curve',
}: RealCurveViewProps) {
  const [aText, setAText] = useState(boxText(initialA));
  const [bText, setBText] = useState(boxText(initialB));
  const [a, setA] = useState(initialA);
  const [b, setB] = useState(initialB);
  const [handles, setHandles] = useState(() => startHandles(initialA, initialB));
  const [pText, setPText] = useState(boxText(handles.P.x));
  const [qText, setQText] = useState(boxText(handles.Q.x));
  const [mode, setMode] = useState<'add' | 'double'>('add');
  const [view, setView] = useState<RealView>(() => {
    const start = startHandles(initialA, initialB);
    return fitView(initialA, initialB, [
      pointOf(initialA, initialB, start.P),
      pointOf(initialA, initialB, start.Q),
    ]);
  });
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<
    { kind: 'P' | 'Q' } | { kind: 'pan'; clientX: number; clientY: number; start: RealView } | null
  >(null);

  const P = pointOf(a, b, handles.P);
  const Q = mode === 'double' ? P : pointOf(a, b, handles.Q);
  const { sum, lambda, third } = realAdd(a, P, Q);
  const singular = isSingularReal(a, b);
  const pieces = useMemo(() => curvePieces(a, b, view.xMin, view.xMax), [a, b, view]);

  const sx = (x: number) => ((x - view.xMin) / (view.xMax - view.xMin)) * WIDTH;
  const sy = (y: number) => HEIGHT - ((y - view.yMin) / (view.yMax - view.yMin)) * HEIGHT;
  const inView = (point: RealPoint): point is { x: number; y: number } =>
    point !== null &&
    point.x >= view.xMin &&
    point.x <= view.xMax &&
    point.y >= view.yMin &&
    point.y <= view.yMax;

  /** Show the start of the curve and every point of the current sum. */
  const fit = useCallback(
    (na: number, nb: number, points: RealPoint[]) => setView(fitView(na, nb, points)),
    [],
  );

  /** Move P or Q (from a drag or a typed x), keeping the boxes in step. */
  function moveHandle(which: 'P' | 'Q', handle: Handle, updateBox = true) {
    setHandles((current) => ({ ...current, [which]: handle }));
    if (updateBox) (which === 'P' ? setPText : setQText)(boxText(handle.x));
  }

  /** Zoom by a factor around a point of the plane (the middle by default). */
  const zoom = useCallback((factor: number, at?: { x: number; y: number }) => {
    setView((current) => {
      const cx = at?.x ?? (current.xMin + current.xMax) / 2;
      const cy = at?.y ?? (current.yMin + current.yMax) / 2;
      const next = {
        xMin: cx - (cx - current.xMin) * factor,
        xMax: cx + (current.xMax - cx) * factor,
        yMin: cy - (cy - current.yMin) * factor,
        yMax: cy + (current.yMax - cy) * factor,
      };
      // Stop at sizes where floating point would make the picture meaningless.
      const width = next.xMax - next.xMin;
      return width < 1e-3 || width > 1e12 ? current : next;
    });
  }, []);

  /** The plane coordinates under a pointer event. */
  function planeAt(clientX: number, clientY: number): { x: number; y: number } | null {
    const box = svgRef.current?.getBoundingClientRect();
    if (!box || box.width === 0 || box.height === 0) return null;
    return {
      x: view.xMin + ((clientX - box.left) / box.width) * (view.xMax - view.xMin),
      y: view.yMax - ((clientY - box.top) / box.height) * (view.yMax - view.yMin),
    };
  }

  // Ctrl + wheel zooms around the pointer. The listener is added by hand because React's
  // wheel handler cannot stop the page from scrolling.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      const box = svg.getBoundingClientRect();
      const at = {
        x: view.xMin + ((event.clientX - box.left) / box.width) * (view.xMax - view.xMin),
        y: view.yMax - ((event.clientY - box.top) / box.height) * (view.yMax - view.yMin),
      };
      zoom(event.deltaY > 0 ? 1.25 : 0.8, at);
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [view, zoom]);

  function startPan(event: ReactPointerEvent<SVGSVGElement>) {
    drag.current = { kind: 'pan', clientX: event.clientX, clientY: event.clientY, start: view };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function startDrag(which: 'P' | 'Q', event: ReactPointerEvent<SVGElement>) {
    event.stopPropagation();
    drag.current = { kind: which };
    svgRef.current?.setPointerCapture(event.pointerId);
  }

  function handleMove(event: ReactPointerEvent<SVGSVGElement>) {
    const current = drag.current;
    if (!current) return;
    if (current.kind === 'pan') {
      const box = event.currentTarget.getBoundingClientRect();
      const dx =
        ((event.clientX - current.clientX) / box.width) * (current.start.xMax - current.start.xMin);
      const dy =
        ((event.clientY - current.clientY) / box.height) *
        (current.start.yMax - current.start.yMin);
      setView({
        xMin: current.start.xMin - dx,
        xMax: current.start.xMax - dx,
        yMin: current.start.yMin + dy,
        yMax: current.start.yMax + dy,
      });
      return;
    }
    const at = planeAt(event.clientX, event.clientY);
    if (!at) return;
    // The point of the curve nearest to the cursor on screen, so the dragged point follows
    // the curve around its vertical turn, between its halves, and onto the loop when the
    // curve has two parts. (Following only the cursor's x cannot do that.)
    const nearest = nearestCurvePoint(a, b, view, at, {
      x: WIDTH / (view.xMax - view.xMin),
      y: HEIGHT / (view.yMax - view.yMin),
    });
    if (nearest) moveHandle(current.kind, { x: nearest.x, upper: nearest.y >= 0 });
  }

  function endDrag() {
    drag.current = null;
  }

  /** New coefficients typed in a box. */
  function setCoefficient(which: 'a' | 'b', text: string) {
    (which === 'a' ? setAText : setBText)(text);
    const value = Number(text);
    if (text.trim() === '' || !Number.isFinite(value) || Math.abs(value) > 1000) return;
    if (which === 'a') setA(value);
    else setB(value);
  }

  /** The lecture example, ready to add. */
  function lectureExample() {
    setAText('0');
    setBText('73');
    setA(LECTURE.a);
    setB(LECTURE.b);
    setMode('add');
    moveHandle('P', LECTURE.P);
    moveHandle('Q', LECTURE.Q);
    const p = pointOf(LECTURE.a, LECTURE.b, LECTURE.P);
    const q = pointOf(LECTURE.a, LECTURE.b, LECTURE.Q);
    const result = realAdd(LECTURE.a, p, q);
    fit(LECTURE.a, LECTURE.b, [p, q, result.sum, result.third]);
  }

  /** Make R the new P and double it: (−4, −3) becomes 2P = (72, 611) in the lecture. */
  function doubleResult() {
    if (sum === null) return;
    const handle = { x: sum.x, upper: sum.y >= 0 };
    moveHandle('P', handle);
    setMode('double');
    const p = pointOf(a, b, handle);
    const result = realAdd(a, p, p);
    fit(a, b, [p, result.sum, result.third]);
  }

  // The chord or tangent, drawn across the whole picture; a vertical line for P + (−P).
  let line: { x1: number; y1: number; x2: number; y2: number } | null = null;
  const vertical = P !== null && Q !== null && sum === null;
  if (P && lambda !== null) {
    const at = (x: number) => P.y + lambda * (x - P.x);
    line = { x1: 0, y1: sy(at(view.xMin)), x2: WIDTH, y2: sy(at(view.xMax)) };
  } else if (vertical && P) {
    line = { x1: sx(P.x), y1: 0, x2: sx(P.x), y2: HEIGHT };
  }

  const path = (piece: Array<[number, number]>) =>
    piece
      .map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${sx(x).toFixed(1)},${sy(y).toFixed(1)}`)
      .join('') + 'Z';

  // Axis numbers: about five on each axis, at round values.
  const xStep = realTickStep(view.xMax - view.xMin);
  const yStep = realTickStep(view.yMax - view.yMin);
  const xTicks: number[] = [];
  for (let x = Math.ceil(view.xMin / xStep) * xStep; x <= view.xMax; x += xStep) xTicks.push(x);
  const yTicks: number[] = [];
  for (let y = Math.ceil(view.yMin / yStep) * yStep; y <= view.yMax; y += yStep) yTicks.push(y);
  const axisY = Math.min(Math.max(sy(0), 0), HEIGHT);
  const axisX = Math.min(Math.max(sx(0), 0), WIDTH);

  // A label goes right of its point, or left of it when it would run off the picture.
  const labelX = (x: number, gap: number, width: number) =>
    x + gap + width > WIDTH ? x - gap - width : x + gap;
  const label = (point: RealPoint) =>
    point === null ? 'O' : `(${formatReal(point.x)}, ${formatReal(point.y)})`;
  const outside = [P, Q, sum, third].some((point) => point !== null && !inView(point));

  return (
    <div
      className={cx(
        'grid gap-5',
        layout === 'side' && 'md:grid-cols-[minmax(0,1fr)_minmax(0,250px)]',
      )}
      data-testid={testId}
    >
      <div className="min-w-0 space-y-2">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label={`The curve y² = x³ + ${formatReal(a)}x + ${formatReal(b)} over the real numbers, with ${mode === 'double' ? '2P' : 'P + Q'} = ${label(sum)}`}
          className="w-full touch-none rounded-lg border border-line bg-sunken select-none"
          style={{ cursor: drag.current?.kind === 'pan' ? 'grabbing' : 'grab' }}
          onPointerDown={startPan}
          onPointerMove={handleMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          {/* Grid and axis numbers */}
          {xTicks.map((x) => (
            <g key={`x${x}`}>
              <line
                x1={sx(x)}
                y1={0}
                x2={sx(x)}
                y2={HEIGHT}
                className="stroke-line"
                strokeWidth={0.6}
              />
              <text
                x={sx(x) + 3}
                y={Math.min(axisY + 13, HEIGHT - 4)}
                className="fill-muted font-mono text-[11px]"
              >
                {formatReal(x)}
              </text>
            </g>
          ))}
          {yTicks.map((y) => (
            <g key={`y${y}`}>
              <line
                x1={0}
                y1={sy(y)}
                x2={WIDTH}
                y2={sy(y)}
                className="stroke-line"
                strokeWidth={0.6}
              />
              {Math.abs(y) > yStep / 2 && (
                <text
                  x={Math.min(axisX + 4, WIDTH - 40)}
                  y={sy(y) - 3}
                  className="fill-muted font-mono text-[11px]"
                >
                  {formatReal(y)}
                </text>
              )}
            </g>
          ))}
          <line
            x1={0}
            y1={axisY}
            x2={WIDTH}
            y2={axisY}
            className="stroke-line-strong"
            strokeWidth={1.2}
          />
          <line
            x1={axisX}
            y1={0}
            x2={axisX}
            y2={HEIGHT}
            className="stroke-line-strong"
            strokeWidth={1.2}
          />

          {/* The curve */}
          {pieces.map((piece, index) => (
            <path
              key={index}
              d={path(piece)}
              className="fill-none stroke-ink-soft"
              strokeWidth={2.4}
            />
          ))}

          {/* The chord, the tangent or the vertical line */}
          {line && (
            <line
              {...line}
              className="stroke-primary"
              strokeWidth={1.8}
              opacity={0.85}
              data-testid="real-line"
            />
          )}
          {vertical && P && (
            <text
              x={Math.min(sx(P.x) + 8, WIDTH - 150)}
              y={18}
              className="fill-primary text-[13px] font-semibold"
            >
              ↑ meets the curve again at O
            </text>
          )}

          {/* −R and the reflection to R */}
          {sum !== null && third !== null && (
            <>
              <line
                x1={sx(third.x)}
                y1={sy(third.y)}
                x2={sx(sum.x)}
                y2={sy(sum.y)}
                className="stroke-point-r"
                strokeWidth={1.6}
                strokeDasharray="5 4"
              />
              {inView(third) && (
                <>
                  <circle
                    cx={sx(third.x)}
                    cy={sy(third.y)}
                    r={6}
                    className="fill-surface stroke-muted"
                    strokeWidth={2}
                  />
                  <text
                    x={labelX(sx(third.x), 9, 26)}
                    y={sy(third.y) - 8}
                    className="fill-muted text-[13px] font-semibold"
                  >
                    −R
                  </text>
                </>
              )}
            </>
          )}
          {inView(sum) && (
            <>
              <circle cx={sx(sum.x)} cy={sy(sum.y)} r={7} className="fill-point-r" />
              <text
                x={labelX(sx(sum.x), 10, 96)}
                y={sy(sum.y) + 4}
                className="fill-point-r text-[14px] font-semibold"
              >
                {mode === 'double' ? 'R = 2P' : 'R = P + Q'}
              </text>
            </>
          )}

          {/* The draggable points, drawn last so they stay on top */}
          {mode === 'add' && inView(Q) && (
            <g
              className="cursor-pointer"
              onPointerDown={(event) => startDrag('Q', event)}
              data-testid="real-handle-q"
            >
              <circle cx={sx(Q.x)} cy={sy(Q.y)} r={14} className="fill-transparent" />
              <circle
                cx={sx(Q.x)}
                cy={sy(Q.y)}
                r={7.5}
                className="fill-point-q stroke-surface"
                strokeWidth={2}
              />
              <text
                x={labelX(sx(Q.x), 11, 16)}
                y={sy(Q.y) - 9}
                className="fill-point-q text-[14px] font-semibold"
              >
                Q
              </text>
            </g>
          )}
          {inView(P) && (
            <g
              className="cursor-pointer"
              onPointerDown={(event) => startDrag('P', event)}
              data-testid="real-handle-p"
            >
              <circle cx={sx(P.x)} cy={sy(P.y)} r={14} className="fill-transparent" />
              <circle
                cx={sx(P.x)}
                cy={sy(P.y)}
                r={7.5}
                className="fill-point-p stroke-surface"
                strokeWidth={2}
              />
              <text
                x={sx(P.x) - 24}
                y={sy(P.y) - 9}
                className="fill-point-p text-[14px] font-semibold"
              >
                {mode === 'double' ? 'P = Q' : 'P'}
              </text>
            </g>
          )}
        </svg>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" icon="zoomIn" aria-label="Zoom in" onClick={() => zoom(0.7)} />
          <Button size="sm" icon="zoomOut" aria-label="Zoom out" onClick={() => zoom(1 / 0.7)} />
          <Button
            size="sm"
            variant="ghost"
            onClick={() => fit(a, b, [P, Q, sum, third])}
            data-testid="real-fit"
          >
            Fit all points
          </Button>
          <span className="text-note text-muted">
            Drag P or Q along the curve; drag the background to move.
          </span>
        </div>
        {outside && (
          <p className="text-note text-ink-soft" data-testid="real-outside">
            Some points are outside the picture. Press{' '}
            <strong className="font-semibold">Fit all points</strong> to see them.
          </p>
        )}
      </div>

      <div className="min-w-0 space-y-4">
        {showLecture && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={lectureExample} data-testid="real-lecture">
              Lecture example: y² = x³ + 73
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={sum === null}
              onClick={doubleResult}
              data-testid="real-double-r"
            >
              Double R
            </Button>
          </div>
        )}
        <ChoiceGroup
          legend="Operation"
          options={[
            { id: 'add', label: 'P + Q' },
            { id: 'double', label: '2P' },
          ]}
          value={mode}
          onChange={setMode}
        />
        <div className="grid grid-cols-2 gap-3">
          <NumberBox
            label="a"
            value={aText}
            onChange={(text) => setCoefficient('a', text)}
            testId="real-a"
          />
          <NumberBox
            label="b"
            value={bText}
            onChange={(text) => setCoefficient('b', text)}
            testId="real-b"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <NumberBox
            label="x of P"
            value={pText}
            onChange={(text) => {
              setPText(text);
              const value = Number(text);
              if (text.trim() !== '' && Number.isFinite(value))
                moveHandle('P', { ...handles.P, x: value }, false);
            }}
          />
          {mode === 'add' && (
            <NumberBox
              label="x of Q"
              value={qText}
              onChange={(text) => {
                setQText(text);
                const value = Number(text);
                if (text.trim() !== '' && Number.isFinite(value))
                  moveHandle('Q', { ...handles.Q, x: value }, false);
              }}
            />
          )}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-note text-ink-soft">
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={!handles.P.upper}
              onChange={(event) => moveHandle('P', { ...handles.P, upper: !event.target.checked })}
              className="h-4 w-4 accent-primary"
            />
            P below the x-axis
          </label>
          {mode === 'add' && (
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={!handles.Q.upper}
                onChange={(event) =>
                  moveHandle('Q', { ...handles.Q, upper: !event.target.checked })
                }
                className="h-4 w-4 accent-primary"
              />
              Q below the x-axis
            </label>
          )}
        </div>

        <dl
          className="space-y-1 rounded-lg border border-line bg-surface p-3 font-mono text-note"
          data-testid="real-numbers"
        >
          <div className="flex justify-between gap-2">
            <dt className="text-point-p">P</dt>
            <dd data-testid="real-p">{label(P)}</dd>
          </div>
          {mode === 'add' && (
            <div className="flex justify-between gap-2">
              <dt className="text-point-q">Q</dt>
              <dd data-testid="real-q">{label(Q)}</dd>
            </div>
          )}
          <div className="flex justify-between gap-2">
            <dt className="text-muted">λ</dt>
            <dd data-testid="real-lambda">{lambda === null ? 'vertical' : formatReal(lambda)}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-muted">−R</dt>
            <dd>{label(third)}</dd>
          </div>
          <div className="flex justify-between gap-2 font-semibold">
            <dt className="text-point-r">{mode === 'double' ? '2P' : 'P + Q'}</dt>
            <dd data-testid="real-sum">{label(sum)}</dd>
          </div>
        </dl>
        {rescaledNote && (
          <Callout tone="info" title="Not to scale" data-testid="real-rescaled">
            {rescaledNote}
          </Callout>
        )}
        {singular && (
          <Callout tone="warning" title="Singular curve">
            4a³ + 27b² = 0: the curve has a sharp point or crosses itself, and the addition breaks
            there.
          </Callout>
        )}
        {vertical && (
          <p className="text-note text-ink-soft">
            The line is vertical, so it meets the curve again only “at infinity”: the sum is O.
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * The real picture for an Explorer curve: a and b are read as signed numbers (b = p − 1
 * becomes −1), and a large curve is drawn with the same shape at a smaller scale.
 *
 * @param curve - the curve chosen in the Explorer.
 */
export function RealViewOfCurve({ curve, testId }: { curve: Curve; testId?: string }) {
  const signedA = Number(signedCoefficient(curve.a, curve.p));
  const signedB = Number(signedCoefficient(curve.b, curve.p));
  const drawn = drawableCoefficients(signedA, signedB);
  return (
    <RealCurveView
      initialA={drawn.a}
      initialB={drawn.b}
      layout="stacked"
      testId={testId}
      rescaledNote={
        drawn.rescaled
          ? `This curve’s a and b are far too large to draw, so the picture shows the same shape with the axes rescaled: y² = x³ + ${formatReal(drawn.a)}x + ${formatReal(drawn.b)}. The numbers here are not the curve’s points.`
          : null
      }
    />
  );
}
