/**
 * Tests for the math behind the pictures: the real-number curve and its chord rule (with
 * the lecture example), rescaling large curves, the wrapped line mod p, the plot's zoom
 * limits and tick spacing, and the list of multiples used by the animation.
 */
import { describe, expect, it } from 'vitest';
import { createCurve, multiply } from '@shared/ecc/index.ts';
import {
  bisectRoot,
  cubicRealRoots,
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
} from '../../client/src/features/learn/realCurve.ts';
import { wrappedSegments } from '../../client/src/features/add/ModLineView.tsx';
import {
  MAX_MULTIPLES,
  multiplesOf,
  placeLabels,
} from '../../client/src/features/multiply/MultiplesAnimation.tsx';
import { clampView, tickStep } from '../../client/src/features/points/PointsPlot.tsx';

describe('real-number curve', () => {
  it('evaluates the right-hand side and spots singular curves', () => {
    expect(rhs(-1, 1, 2)).toBe(7);
    expect(isSingularReal(-3, 2)).toBe(true);
    expect(isSingularReal(0, 0)).toBe(true);
    expect(isSingularReal(-1, 1)).toBe(false);
  });

  it('finds the root of the cubic precisely', () => {
    // y² = x³ − x + 1 crosses y = 0 near x = −1.3247 (the plastic number, negated).
    const root = bisectRoot(-1, 1, -2, -1);
    expect(rhs(-1, 1, root)).toBeCloseTo(0, 9);
    expect(root).toBeCloseTo(-1.324718, 5);
  });

  it('draws one closed piece for y² = x³ − x + 1 and two for y² = x³ − 2x', () => {
    expect(curvePieces(-1, 1, -3, 3.5)).toHaveLength(1);
    // x³ − 2x has three real roots, so the curve has an oval and an open branch.
    expect(curvePieces(-2, 0, -3, 3.5)).toHaveLength(2);
    for (const piece of curvePieces(-2, 0, -3, 3.5)) {
      for (const [x, y] of piece) expect(y * y).toBeCloseTo(Math.max(0, rhs(-2, 0, x)), 6);
    }
  });

  it('adds points with the chord rule and agrees with the formulas', () => {
    const P = { x: -1, y: 1 };
    const Q = { x: 0, y: 1 };
    const { sum, lambda, third } = realAdd(-1, P, Q);
    expect(lambda).toBe(0);
    // λ = 0: x₃ = 0 − (−1) − 0 = 1, y₃ = 0 − 1 = −1.
    expect(sum).toEqual({ x: 1, y: -1 });
    expect(third).toEqual({ x: 1, y: 1 });
    // The answer lies on the curve.
    expect(sum!.y ** 2).toBeCloseTo(rhs(-1, 1, sum!.x), 9);
  });

  it('gives O for a vertical line, and handles O as the identity', () => {
    expect(realAdd(-1, { x: 0, y: 1 }, { x: 0, y: -1 }).sum).toBeNull();
    expect(realAdd(-1, null, { x: 0, y: 1 }).sum).toEqual({ x: 0, y: 1 });
    expect(realAdd(-1, { x: 0, y: 1 }, null).sum).toEqual({ x: 0, y: 1 });
  });

  it('doubles with the tangent rule', () => {
    const P = { x: 0, y: 1 };
    const { sum, lambda } = realAdd(-1, P, P);
    expect(lambda).toBeCloseTo(-0.5, 9);
    expect(sum!.y ** 2).toBeCloseTo(rhs(-1, 1, sum!.x), 9);
  });

  it('moves a point to where the curve exists', () => {
    // y² = x³ − 2x has no points for 0 < x < √2.
    const point = pointNear(-2, 0, 0.8, true, -3, 3.5);
    expect(point).not.toBeNull();
    expect(rhs(-2, 0, point!.x)).toBeGreaterThanOrEqual(0);
    expect(pointNear(-1, 1, 1, false, -3, 3.5)!.y).toBeLessThan(0);
  });
});

describe('plot view', () => {
  it('chooses round tick steps', () => {
    expect(tickStep(23)).toBe(5);
    expect(tickStep(97)).toBe(20);
    expect(tickStep(751)).toBe(200);
    expect(tickStep(4)).toBe(1);
  });

  it('keeps the view inside the field', () => {
    expect(clampView({ x0: -5, y0: 30, span: 10 }, 23)).toEqual({ x0: 0, y0: 13, span: 10 });
    expect(clampView({ x0: 0, y0: 0, span: 2 }, 23)).toEqual({ x0: 0, y0: 0, span: 8 });
    expect(clampView({ x0: 0, y0: 0, span: 1000 }, 23)).toEqual({ x0: 0, y0: 0, span: 23 });
    // A field smaller than the minimum zoom shows the whole field.
    expect(clampView({ x0: 0, y0: 0, span: 1 }, 5)).toEqual({ x0: 0, y0: 0, span: 5 });
  });
});

describe('multiples of a point', () => {
  const E17 = createCurve(17n, 2n, 2n);

  it('walks P, 2P, … until O; the length is the order', () => {
    const { multiples, reachedInfinity } = multiplesOf(E17, { x: 5n, y: 1n });
    expect(reachedInfinity).toBe(true);
    expect(multiples).toHaveLength(19);
    expect(multiples[1]).toEqual({ x: 6n, y: 3n });
    expect(multiples[18]).toBeNull();
    multiples.forEach((value, index) => {
      expect(value).toEqual(multiply(E17, BigInt(index + 1), { x: 5n, y: 1n }));
    });
  });

  it('stops at the limit on a huge curve and says O was not reached', () => {
    const secp = createCurve(2n ** 256n - 2n ** 32n - 977n, 0n, 7n);
    const G = {
      x: 0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n,
      y: 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n,
    };
    const { multiples, reachedInfinity } = multiplesOf(secp, G);
    expect(multiples).toHaveLength(MAX_MULTIPLES);
    expect(reachedInfinity).toBe(false);
  });

  it('gives order 1 for O itself', () => {
    expect(multiplesOf(E17, null)).toEqual({ multiples: [null], reachedInfinity: true });
  });
});

describe('labels of the multiples', () => {
  /** The box a placed label covers, the same way the placement measures it. */
  function boxOf(label: { x: number; y: number; anchor: 'start' | 'end'; multiple: number }) {
    const width = `${label.multiple}P`.length * 0.9 * 0.62;
    return {
      left: label.anchor === 'start' ? label.x : label.x - width,
      right: label.anchor === 'start' ? label.x + width : label.x,
      top: label.y - 0.9 * 0.8,
      bottom: label.y + 0.9 * 0.2,
    };
  }

  it('never lets two labels overlap, even for neighboring dots such as 6P and 7P on E23(1, 1)', () => {
    const E23 = createCurve(23n, 1n, 1n);
    const { multiples } = multiplesOf(E23, { x: 3n, y: 10n });
    const dots = multiples
      .filter((value) => value !== null)
      .map((value) => ({ cx: Number(value!.x) + 0.5, cy: 23 - Number(value!.y) - 0.5 }));
    for (let shown = 1; shown <= dots.length; shown += 1) {
      const labels = placeLabels(dots.slice(0, shown), shown - 1, 23, 0.35, 0.9);
      // The current multiple always has its label.
      expect(labels.some((label) => label.multiple === shown)).toBe(true);
      const boxes = labels.map(boxOf);
      for (let i = 0; i < boxes.length; i += 1) {
        const a = boxes[i]!;
        expect(a.left).toBeGreaterThanOrEqual(0);
        expect(a.right).toBeLessThanOrEqual(23);
        for (let j = i + 1; j < boxes.length; j += 1) {
          const b = boxes[j]!;
          const overlap =
            a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
          expect(overlap, `${labels[i]!.multiple}P and ${labels[j]!.multiple}P`).toBe(false);
        }
      }
    }
  });
});

describe('real-number view (C)', () => {
  it('reproduces the lecture example y² = x³ + 73 exactly', () => {
    const P = { x: 2, y: 9 };
    const Q = { x: 3, y: 10 };
    const sum = realAdd(0, P, Q);
    expect(sum.lambda).toBe(1);
    expect(sum.sum).toEqual({ x: -4, y: -3 });
    expect(sum.third).toEqual({ x: -4, y: 3 });
    // Doubling (−4, −3): the tangent has slope −8 and 2P = (72, 611).
    const doubled = realAdd(0, sum.sum, sum.sum);
    expect(doubled.lambda).toBe(-8);
    expect(doubled.sum).toEqual({ x: 72, y: 611 });
  });

  it('finds where the curve starts', () => {
    expect(leftmostRoot(0, 73)).toBeCloseTo(-Math.cbrt(73), 9);
    // x³ − 2x has three roots; the leftmost is −√2.
    expect(leftmostRoot(-2, 0)).toBeCloseTo(-Math.SQRT2, 9);
  });

  it('rescales huge coefficients without changing the shape', () => {
    expect(drawableCoefficients(-1, 1)).toEqual({ a: -1, b: 1, rescaled: false });
    // P-256: a = −3 and a 77-digit b.
    const b = 4.105836372515214e76;
    const drawn = drawableCoefficients(-3, b);
    expect(drawn.rescaled).toBe(true);
    expect(Math.abs(drawn.b)).toBeCloseTo(4, 2);
    // Same shape: the invariant a³/b² is unchanged by x → t·x, y → t^1.5·y.
    const t = Math.cbrt(b / drawn.b);
    expect(drawn.a).toBeCloseTo(-3 / (t * t), 9);
  });

  it('fits a window around the curve and every point', () => {
    const view = fitView(0, 73, [{ x: -4, y: -3 }, { x: 72, y: 611 }, null]);
    expect(view.xMin).toBeLessThan(-4);
    expect(view.xMax).toBeGreaterThan(72);
    expect(view.yMax).toBeGreaterThan(611);
    expect(view.yMin).toBeLessThan(-611);
  });

  it('formats numbers for the screen', () => {
    expect(formatReal(611)).toBe('611');
    expect(formatReal(-4)).toBe('−4');
    expect(formatReal(1.0483)).toBe('1.048');
    expect(formatReal(2.0000000000001)).toBe('2');
    expect(formatReal(1234567.5)).toBe('1.235e+6');
    expect(realTickStep(10)).toBe(2);
    expect(realTickStep(700)).toBe(200);
    expect(realTickStep(0.5)).toBeCloseTo(0.1, 12);
  });

  it('reads a coefficient mod p as a signed number', () => {
    expect(signedCoefficient(4n, 5n)).toBe(-1n);
    expect(signedCoefficient(2n, 5n)).toBe(2n);
    expect(signedCoefficient(0n, 23n)).toBe(0n);
  });
});

describe('the wrapped line mod p (C)', () => {
  for (const [p, lambda, c] of [
    [23n, 11n, 0n],
    [23n, 12n, 5n],
    [97n, 1n, 96n],
    [17n, 0n, 3n],
  ] as const) {
    it(`tiles the square exactly for p = ${p}, λ = ${lambda}, c = ${c}`, () => {
      const segments = wrappedSegments(lambda, c, p);
      const size = Number(p);
      const slope = Number(lambda > p / 2n ? lambda - p : lambda);
      let covered = 0;
      for (const segment of segments) {
        covered += segment.x2 - segment.x1;
        for (const [x, y] of [
          [segment.x1, segment.y1],
          [segment.x2, segment.y2],
        ] as const) {
          // Inside the square, and on a copy of y = λ(x − ½) + c + ½ shifted by a multiple of p.
          expect(x).toBeGreaterThanOrEqual(0);
          expect(x).toBeLessThanOrEqual(size);
          expect(y).toBeGreaterThanOrEqual(-1e-9);
          expect(y).toBeLessThanOrEqual(size + 1e-9);
          const shift = (slope * (x - 0.5) + Number(c) + 0.5 - y) / size;
          expect(Math.abs(shift - Math.round(shift))).toBeLessThan(1e-9);
        }
      }
      // Each x has exactly one point of the line mod p, so the pieces cover the width once.
      expect(covered).toBeCloseTo(size, 9);
    });
  }
});

describe('dragging along the real curve', () => {
  const VIEW = { xMin: -3, xMax: 3, yMin: -4, yMax: 4 };
  const SCALE = { x: 100, y: 50 };

  it('solves x³ + px + q = 0 for one or three real roots', () => {
    for (const [p, q] of [
      [-1, 1],
      [-2, 0],
      [0, -8],
      [-3, 2],
      [5, 1],
    ] as const) {
      const roots = cubicRealRoots(p, q);
      expect(roots.length === 1 || roots.length === 2 || roots.length === 3).toBe(true);
      for (const x of roots) expect(x ** 3 + p * x + q).toBeCloseTo(0, 6);
    }
    expect(cubicRealRoots(-2, 0)).toHaveLength(3);
    expect(cubicRealRoots(-1, 1)).toHaveLength(1);
  });

  it('follows the cursor around the vertical turn of y² = x³ − x + 1', () => {
    const root = leftmostRoot(-1, 1);
    // Left of the curve, level with the axis: the turning point itself.
    const turn = nearestCurvePoint(-1, 1, VIEW, { x: root - 0.4, y: 0 }, SCALE)!;
    expect(turn.x).toBeCloseTo(root, 2);
    expect(Math.abs(turn.y)).toBeLessThan(0.05);
    // A little above and below: the upper and the lower half, close to the turn.
    const above = nearestCurvePoint(-1, 1, VIEW, { x: root - 0.2, y: 0.3 }, SCALE)!;
    const below = nearestCurvePoint(-1, 1, VIEW, { x: root - 0.2, y: -0.3 }, SCALE)!;
    expect(above.y).toBeGreaterThan(0);
    expect(below.y).toBeLessThan(0);
    expect(Math.abs(above.x - root)).toBeLessThan(0.1);
    expect(Math.abs(below.x - root)).toBeLessThan(0.1);
    // Every sample is on the curve.
    for (const point of [turn, above, below]) {
      expect(point.y ** 2).toBeCloseTo(rhs(-1, 1, point.x), 4);
    }
  });

  it('moves smoothly: a small cursor step never makes the point jump', () => {
    const root = leftmostRoot(-1, 1);
    let previous = nearestCurvePoint(-1, 1, VIEW, { x: root - 0.3, y: 1.5 }, SCALE)!;
    for (let step = 1; step <= 60; step += 1) {
      const y = 1.5 - step * 0.05; // from above the axis to below it, left of the curve
      const point = nearestCurvePoint(-1, 1, VIEW, { x: root - 0.3, y }, SCALE)!;
      const jump = Math.hypot((point.x - previous.x) * SCALE.x, (point.y - previous.y) * SCALE.y);
      expect(jump, `step ${step}`).toBeLessThan(12);
      previous = point;
    }
    expect(previous.y).toBeLessThan(0);
  });

  it('reaches the closed loop when the curve has two parts', () => {
    // y² = x³ − 2x has a loop for −√2 ≤ x ≤ 0 and an open branch from x = √2.
    const onLoop = nearestCurvePoint(-2, 0, VIEW, { x: -0.7, y: 0.9 }, SCALE)!;
    expect(onLoop.x).toBeGreaterThan(-Math.SQRT2 - 1e-6);
    expect(onLoop.x).toBeLessThan(1e-6);
    expect(onLoop.y ** 2).toBeCloseTo(rhs(-2, 0, onLoop.x), 4);
    const onBranch = nearestCurvePoint(-2, 0, VIEW, { x: 2, y: 1.5 }, SCALE)!;
    expect(onBranch.x).toBeGreaterThan(Math.SQRT2 - 1e-6);
  });
});
