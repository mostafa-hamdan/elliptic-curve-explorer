/**
 * The example curves: every preset is a valid curve with its sample points on it, the
 * lecture examples give the slide values exactly, and every stored base point G has the
 * stated order n (for the real curves, the published constant, checked against the
 * reference library used in the other real-curve tests).
 */
import { p256 } from '@noble/curves/nist.js';
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { describe, expect, it } from 'vitest';
import {
  add,
  createCurve,
  CURVE_PRESETS,
  findPreset,
  isOnCurve,
  listPoints,
  multiply,
  parseInteger,
  START_PRESET_ID,
  type Curve,
} from '@shared/ecc/index.ts';

/** The curve of a preset. */
function curveOf(id: string): Curve {
  const preset = findPreset(id)!;
  return createCurve(
    parseInteger(preset.p, 'p'),
    parseInteger(preset.a, 'a'),
    parseInteger(preset.b, 'b'),
  );
}

/** A point written as text, from the engine's point. */
const show = (point: { x: bigint; y: bigint } | null) =>
  point === null ? 'O' : `(${point.x}, ${point.y})`;

describe('the example curves', () => {
  it('are valid, with their sample points on the curve, in three groups', () => {
    for (const preset of CURVE_PRESETS) {
      const curve = curveOf(preset.id);
      for (const [x, y] of [preset.pointP, preset.pointQ]) {
        const point = { x: parseInteger(x, 'x'), y: parseInteger(y, 'y') };
        expect(isOnCurve(curve, point), `${preset.label} ${x}, ${y}`).toBe(true);
      }
    }
    expect(new Set(CURVE_PRESETS.map((preset) => preset.group))).toEqual(
      new Set(['lecture', 'textbook', 'real']),
    );
    expect(findPreset(START_PRESET_ID)?.label).toBe('E23(1, 1)');
  });

  it('give the lecture’s discrete logarithm example: Q = 9P on E23(9, 17)', () => {
    const curve = curveOf('lecture-e23-9-17');
    const P = { x: 16n, y: 5n };
    const multiples = [2n, 3n, 4n, 5n, 6n, 7n, 8n, 9n].map((k) => show(multiply(curve, k, P)));
    expect(multiples).toEqual([
      '(20, 20)',
      '(14, 14)',
      '(19, 20)',
      '(13, 10)',
      '(7, 3)',
      '(8, 7)',
      '(12, 17)',
      '(4, 5)',
    ]);
  });

  it('give the lecture’s small curves mod 5', () => {
    expect(listPoints(curveOf('lecture-e5-2-4')).map(show)).toEqual([
      '(0, 2)',
      '(0, 3)',
      '(2, 1)',
      '(2, 4)',
      '(4, 1)',
      '(4, 4)',
    ]);
    const e5 = curveOf('lecture-e5-4-4');
    expect(listPoints(e5).map(show)).toEqual([
      '(0, 2)',
      '(0, 3)',
      '(1, 2)',
      '(1, 3)',
      '(2, 0)',
      '(4, 2)',
      '(4, 3)',
    ]);
    expect(show(add(e5, { x: 1n, y: 2n }, { x: 4n, y: 3n }))).toBe('(4, 2)');
  });

  it('store base points with the stated order', () => {
    for (const preset of CURVE_PRESETS) {
      if (!preset.base) continue;
      const curve = curveOf(preset.id);
      const G = { x: parseInteger(preset.base.G[0], 'x'), y: parseInteger(preset.base.G[1], 'y') };
      const n = parseInteger(preset.base.n, 'n');
      expect(isOnCurve(curve, G), preset.label).toBe(true);
      expect(multiply(curve, n, G), preset.label).toBeNull();
    }
    // The orders of the small base points are exact: no smaller multiple is O.
    const e67 = curveOf('lecture-e67-2-3');
    for (let k = 1n; k < 14n; k += 1n) expect(multiply(e67, k, { x: 2n, y: 22n })).not.toBeNull();
    expect(secp256k1.Point.CURVE().n).toBe(parseInteger(findPreset('secp256k1')!.base!.n, 'n'));
    expect(p256.Point.CURVE().n).toBe(parseInteger(findPreset('p256')!.base!.n, 'n'));
  });
});
