/**
 * Elliptic curves over the real numbers, for the pictures on the Learn page.
 * Ordinary floating point is fine here: these numbers only draw a picture, they are
 * never used for a result. All results elsewhere use the exact engine in `shared/ecc`.
 */

/** A point of the real curve, or null for the point at infinity. */
export type RealPoint = { x: number; y: number } | null;

/** Two numbers closer than this count as equal (the pictures need no more precision). */
const EPSILON = 1e-9;

/**
 * Right-hand side of the curve equation.
 *
 * Formula: x³ + ax + b.
 *
 * @param a - coefficient a.
 * @param b - coefficient b.
 * @param x - the x value.
 * @returns x³ + ax + b.
 */
export function rhs(a: number, b: number, x: number): number {
  return x * x * x + a * x + b;
}

/**
 * Is the real curve singular?
 *
 * Formula: 4a³ + 27b² = 0, the same test as mod p, here with ordinary numbers.
 *
 * @param a - coefficient a.
 * @param b - coefficient b.
 * @returns true when the curve has a cusp or crosses itself.
 */
export function isSingularReal(a: number, b: number): boolean {
  return Math.abs(4 * a ** 3 + 27 * b ** 2) < 1e-9;
}

/**
 * Find x³ + ax + b = 0 between two x values where the sign changes, by halving the
 * interval 50 times (far more precise than a screen pixel).
 *
 * @param a - coefficient a.
 * @param b - coefficient b.
 * @param low - an x where the cubic has one sign.
 * @param high - an x where it has the other sign.
 * @returns the root between them.
 */
export function bisectRoot(a: number, b: number, low: number, high: number): number {
  let lo = low;
  let hi = high;
  const loSign = Math.sign(rhs(a, b, lo));
  for (let round = 0; round < 50; round += 1) {
    const mid = (lo + hi) / 2;
    if (Math.sign(rhs(a, b, mid)) === loSign) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * The curve as drawable pieces: for each x interval where x³ + ax + b ≥ 0, the closed
 * outline running along the upper half (y = +√…) and back along the lower half. The ends
 * of each interval are found exactly, so the outline has no gap where y = 0.
 *
 * @param a - coefficient a.
 * @param b - coefficient b.
 * @param xMin - left edge of the picture.
 * @param xMax - right edge of the picture.
 * @param samples - number of x steps (more means smoother).
 * @returns one list of [x, y] pairs per piece, ready to join into a path.
 */
export function curvePieces(
  a: number,
  b: number,
  xMin: number,
  xMax: number,
  samples = 600,
): Array<Array<[number, number]>> {
  const step = (xMax - xMin) / samples;
  const pieces: Array<Array<[number, number]>> = [];
  let xs: number[] = [];

  const closePiece = () => {
    if (xs.length < 2) {
      xs = [];
      return;
    }
    const upper = xs.map((x): [number, number] => [x, Math.sqrt(Math.max(0, rhs(a, b, x)))]);
    const lower = [...xs]
      .reverse()
      .map((x): [number, number] => [x, -Math.sqrt(Math.max(0, rhs(a, b, x)))]);
    pieces.push([...upper, ...lower]);
    xs = [];
  };

  for (let index = 0; index <= samples; index += 1) {
    const x = xMin + index * step;
    const inside = rhs(a, b, x) >= 0;
    const previous = x - step;
    if (inside) {
      // Entering the curve between two samples: start exactly at the root.
      if (xs.length === 0 && index > 0 && rhs(a, b, previous) < 0) {
        xs.push(bisectRoot(a, b, previous, x));
      }
      xs.push(x);
    } else if (xs.length > 0) {
      // Leaving the curve: end exactly at the root, then close this piece.
      xs.push(bisectRoot(a, b, previous, x));
      closePiece();
    }
  }
  closePiece();
  return pieces;
}

/**
 * Add two points of the real curve with the chord-and-tangent rule.
 *
 * Formulas: λ = (y₂ − y₁)/(x₂ − x₁), or (3x₁² + a)/(2y₁) for P = Q;
 * x₃ = λ² − x₁ − x₂; y₃ = λ(x₁ − x₃) − y₁. A vertical line gives O.
 *
 * @param a - coefficient a.
 * @param p - first point.
 * @param q - second point.
 * @returns the sum, the slope λ (null for a vertical line) and the third point where the
 *          line meets the curve, −R, before reflecting.
 */
export function realAdd(
  a: number,
  p: RealPoint,
  q: RealPoint,
): { sum: RealPoint; lambda: number | null; third: RealPoint } {
  if (p === null) return { sum: q, lambda: null, third: null };
  if (q === null) return { sum: p, lambda: null, third: null };

  let lambda: number;
  if (Math.abs(p.x - q.x) < EPSILON) {
    // Same x: either mirror images (vertical chord) or the same point (tangent).
    if (Math.abs(p.y + q.y) < EPSILON) return { sum: null, lambda: null, third: null };
    lambda = (3 * p.x * p.x + a) / (2 * p.y);
  } else {
    lambda = (q.y - p.y) / (q.x - p.x);
  }
  const x3 = lambda * lambda - p.x - q.x;
  const y3 = lambda * (p.x - x3) - p.y;
  return { sum: { x: x3, y: y3 }, lambda, third: { x: x3, y: -y3 } };
}

/**
 * The point of the curve at a given x on the upper or lower half, moving x to the
 * nearest place where the curve exists when there is no point at that x.
 *
 * @param a - coefficient a.
 * @param b - coefficient b.
 * @param x - the wanted x.
 * @param upper - true for y ≥ 0, false for y ≤ 0.
 * @param xMin - smallest x allowed.
 * @param xMax - largest x allowed.
 * @returns the point, or null when the curve has no point in the range at all.
 */
export function pointNear(
  a: number,
  b: number,
  x: number,
  upper: boolean,
  xMin: number,
  xMax: number,
): RealPoint {
  let best: number | null = null;
  const step = (xMax - xMin) / 2000;
  for (let candidate = xMin; candidate <= xMax; candidate += step) {
    if (
      rhs(a, b, candidate) >= 0 &&
      (best === null || Math.abs(candidate - x) < Math.abs(best - x))
    ) {
      best = candidate;
    }
  }
  if (best === null) return null;
  const chosen = rhs(a, b, x) >= 0 && x >= xMin && x <= xMax ? x : best;
  const y = Math.sqrt(Math.max(0, rhs(a, b, chosen)));
  return { x: chosen, y: upper ? y : -y };
}

/** A window onto the real plane: the x and y ranges that are visible. */
export interface RealView {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

/**
 * The leftmost x where the curve exists: the smallest real root of x³ + ax + b (every
 * cubic has at least one). Left of it x³ + ax + b < 0, so the curve has no points there.
 *
 * Bound used: every root satisfies |x| ≤ 1 + max(|a|, |b|) (Cauchy's bound).
 *
 * @param a - coefficient a.
 * @param b - coefficient b.
 * @returns the root.
 */
export function leftmostRoot(a: number, b: number): number {
  const bound = 1 + Math.max(Math.abs(a), Math.abs(b));
  const steps = 4000;
  const step = (2 * bound) / steps;
  let previous = -bound;
  for (let index = 1; index <= steps; index += 1) {
    const x = -bound + index * step;
    if (rhs(a, b, x) >= 0) return bisectRoot(a, b, previous, x);
    previous = x;
  }
  return bound;
}

/**
 * Coefficients small enough to draw. A curve with huge a or b (a 256-bit curve, say) has
 * the same shape as y² = x³ + (a/t²)x + b/t³ for any t > 0: put x = t·u and y = t^1.5·v
 * and divide by t³. So the picture keeps the shape and only the axes are rescaled.
 *
 * Formula: t = max(√(|a|/4), ∛(|b|/4)), used only when |a| or |b| is above 1000.
 *
 * @param a - coefficient a (any size).
 * @param b - coefficient b (any size).
 * @returns the coefficients to draw, and whether they were rescaled.
 */
export function drawableCoefficients(
  a: number,
  b: number,
): { a: number; b: number; rescaled: boolean } {
  if (Math.abs(a) <= 1000 && Math.abs(b) <= 1000) return { a, b, rescaled: false };
  const t = Math.max(Math.sqrt(Math.abs(a) / 4), Math.cbrt(Math.abs(b) / 4));
  // Rounded so the boxes show tidy numbers; the shape does not change visibly.
  const round = (value: number) => Math.round(value * 1000) / 1000;
  return { a: round(a / (t * t)), b: round(b / (t * t * t)), rescaled: true };
}

/**
 * A window that shows the start of the curve and every given point, with a margin.
 *
 * @param a - coefficient a.
 * @param b - coefficient b.
 * @param points - points that must be visible (the point at infinity is skipped).
 * @returns the window.
 */
export function fitView(a: number, b: number, points: RealPoint[]): RealView {
  const root = leftmostRoot(a, b);
  const shown = points.filter((point): point is { x: number; y: number } => point !== null);
  let xMin = Math.min(root, ...shown.map((point) => point.x));
  let xMax = Math.max(root + 3, ...shown.map((point) => point.x));
  const width = xMax - xMin;
  xMin -= width * 0.12;
  xMax += width * 0.12;
  // Tall enough for the curve at the right edge and for every point.
  const reach = Math.max(
    Math.sqrt(Math.max(0, rhs(a, b, xMax))) * 0.9,
    ...shown.map((point) => Math.abs(point.y) * 1.15),
    1,
  );
  return { xMin, xMax, yMin: -reach, yMax: reach };
}

/**
 * A number for the screen: whole numbers exactly (2, 9, −4, 611), others with up to three
 * decimals, and very large or small ones in scientific notation.
 *
 * @param value - the number.
 * @returns the text, with a real minus sign.
 */
export function formatReal(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const rounded = Math.round(value);
  const text =
    Math.abs(value - rounded) < 1e-9 * Math.max(1, Math.abs(value))
      ? String(rounded)
      : Math.abs(value) >= 1e6 || Math.abs(value) < 1e-3
        ? value.toExponential(3)
        : String(Number(value.toFixed(3)));
  return text.replace('-', '−');
}

/**
 * A round step between axis numbers, so there are about five across a range.
 *
 * @param range - the length of the visible axis (any positive size).
 * @returns 1, 2 or 5 times a power of ten.
 */
export function realTickStep(range: number): number {
  const raw = range / 5;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const scaled = raw / magnitude;
  return (scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10) * magnitude;
}

/**
 * The signed version of a coefficient mod p, for the real picture: b = p − 1 is drawn as
 * −1, which is what the lecture writes (E5(2, −1) is the same curve as E5(2, 4)).
 *
 * @param value - the reduced coefficient, 0 … p − 1.
 * @param p - the prime.
 * @returns value, or value − p when that is closer to zero.
 */
export function signedCoefficient(value: bigint, p: bigint): bigint {
  return value > p / 2n ? value - p : value;
}

/**
 * The real roots of a depressed cubic t³ + pt + q = 0 (one or three of them).
 *
 * Formula: with D = (q/2)² + (p/3)³, Cardano's formula when D ≥ 0, and the trigonometric
 * form t = 2√(−p/3)·cos(φ/3 − 2πk/3), cos φ = (3q/2p)·√(−3/p), when D < 0.
 *
 * @param p - the coefficient of t.
 * @param q - the constant.
 * @returns the real roots, in no particular order.
 */
export function cubicRealRoots(p: number, q: number): number[] {
  if (Math.abs(p) < 1e-12) return [Math.cbrt(-q)];
  const D = (q / 2) ** 2 + (p / 3) ** 3;
  if (D > 1e-14) {
    const s = Math.sqrt(D);
    return [Math.cbrt(-q / 2 + s) + Math.cbrt(-q / 2 - s)];
  }
  if (D > -1e-14) return [(3 * q) / p, (-3 * q) / (2 * p)];
  const r = 2 * Math.sqrt(-p / 3);
  const phi = Math.acos(Math.max(-1, Math.min(1, ((3 * q) / (2 * p)) * Math.sqrt(-3 / p))));
  return [0, 1, 2].map((k) => r * Math.cos(phi / 3 - (2 * Math.PI * k) / 3));
}

/**
 * The point of the curve closest to a point of the picture, measured as the eye sees it
 * (in screen pixels, since the two axes usually have different scales). Used for dragging:
 * the dragged point then follows the cursor smoothly around the place where the curve
 * turns vertical, from the upper half to the lower one, and onto the closed loop when the
 * curve has two parts.
 *
 * The curve is sampled twice: along x (y = ±√(x³ + ax + b)) and along y (the real roots of
 * x³ + ax + (b − y²) = 0). Each sampling is dense where the other is sparse, so together
 * they leave no gaps larger than about a pixel.
 *
 * @param a - coefficient a.
 * @param b - coefficient b.
 * @param view - the visible window (points slightly outside it count too).
 * @param target - the cursor, in plane coordinates.
 * @param scale - screen pixels per unit along x and along y.
 * @returns the nearest point, or null when no part of the curve is near the window.
 */
export function nearestCurvePoint(
  a: number,
  b: number,
  view: RealView,
  target: { x: number; y: number },
  scale: { x: number; y: number },
): { x: number; y: number } | null {
  const width = view.xMax - view.xMin;
  const height = view.yMax - view.yMin;
  let best: { x: number; y: number } | null = null;
  let bestDistance = Infinity;
  const consider = (x: number, y: number) => {
    const distance = ((x - target.x) * scale.x) ** 2 + ((y - target.y) * scale.y) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = { x, y };
    }
  };
  for (const piece of curvePieces(a, b, view.xMin - width * 0.1, view.xMax + width * 0.1, 900)) {
    for (const [x, y] of piece) consider(x, y);
  }
  const steps = 700;
  for (let index = 0; index <= steps; index += 1) {
    const y = view.yMin - height * 0.1 + (index / steps) * height * 1.2;
    for (const x of cubicRealRoots(a, b - y * y)) consider(x, y);
  }
  return best;
}
