/**
 * Tests for the discrete logarithm search and ECDH: the lecture example on E23(9, 17),
 * agreement with double-and-add for every k up to the order, points outside the subgroup,
 * the step limit, and both sides of a key exchange reaching the same point.
 */
import { describe, expect, it } from 'vitest';
import {
  createCurve,
  discreteLog,
  keyExchange,
  listPoints,
  multiply,
  type AffinePoint,
} from '@shared/ecc/index.ts';

const E23 = createCurve(23n, 9n, 17n);
const P: AffinePoint = { x: 16n, y: 5n };

describe('discrete logarithm by trying', () => {
  it('finds the lecture example: Q = (4, 5) is 9P for P = (16, 5)', () => {
    const result = discreteLog(E23, P, { x: 4n, y: 5n }, 1000);
    expect(result).toEqual({ k: 9n, tries: 9, order: null, gaveUp: false });
  });

  it('agrees with double-and-add for every k below the order of P', () => {
    const E17 = createCurve(17n, 2n, 2n);
    const G: AffinePoint = { x: 5n, y: 1n };
    for (let k = 1n; k < 19n; k += 1n) {
      expect(discreteLog(E17, G, multiply(E17, k, G), 100).k).toBe(k);
    }
    // 19G = O: the search ends at O, which is the order.
    expect(discreteLog(E17, G, null, 100)).toMatchObject({ k: 19n, tries: 19 });
  });

  it('reports the order when Q is not a multiple of P', () => {
    const points = listPoints(E23);
    const multiples = new Set<string>();
    for (let k = 1n; k <= 40n; k += 1n) {
      const point = multiply(E23, k, P);
      if (point !== null) multiples.add(`${point.x},${point.y}`);
    }
    const outside = points.find((point) => !multiples.has(`${point.x},${point.y}`));
    if (outside) {
      const result = discreteLog(E23, P, outside, 1000);
      expect(result.k).toBeNull();
      expect(result.order).not.toBeNull();
    }
  });

  it('gives up at the step limit', () => {
    expect(discreteLog(E23, P, { x: 4n, y: 5n }, 5)).toEqual({
      k: null,
      tries: 5,
      order: null,
      gaveUp: true,
    });
  });
});

describe('ECDH key exchange', () => {
  it('gives both sides the same point', () => {
    const E17 = createCurve(17n, 2n, 2n);
    const G: AffinePoint = { x: 5n, y: 1n };
    const exchange = keyExchange(E17, G, 3n, 7n);
    expect(exchange.A).toEqual(multiply(E17, 3n, G));
    expect(exchange.B).toEqual(multiply(E17, 7n, G));
    expect(exchange.aliceShared).toEqual(exchange.bobShared);
    expect(exchange.aliceShared).toEqual(multiply(E17, 21n, G));
    expect(() => keyExchange(E17, G, 0n, 7n)).toThrow(/at least 1/);
  });
});
