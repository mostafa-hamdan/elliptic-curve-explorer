/**
 * The public setting of the Encrypt page: which curve, which base point G, and its order n.
 * Presets bring their own G and n where the lecture or a standard fixes them; otherwise G
 * is the preset's sample point (or the Explorer's P) and n is found by adding G to itself
 * until the sum is O, which is quick on classroom curves. On a large curve typed by hand
 * the order cannot be found that way, and encryption goes ahead with a warning.
 */
import {
  add,
  createCurve,
  CURVE_PRESETS,
  curveName,
  findPreset,
  listPoints,
  parseInteger,
  tableOrder,
  type AffinePoint,
  type Curve,
  type Point,
} from '@shared/ecc/index.ts';

/** Curves up to this p are listed for the point table and for choosing G. */
export const TABLE_MAX_P = 20_000n;

/** Below this order, keys can be found by trying them all; the page says so. */
const TINY_ORDER = 1n << 32n;

/** The id of the "use the Explorer's curve" choice. */
export const EXPLORER_SETTING = 'explorer';

/** The curve choice used when the page opens. */
export const DEFAULT_SETTING = 'p256';

/** Everything the page needs to know about the chosen setting. */
export interface EncryptSetting {
  id: string;
  /** For example "E67(2, 3)" or "NIST P-256". */
  label: string;
  curve: Curve;
  G: AffinePoint;
  /** Order of G, or null when it is unknown. */
  n: bigint | null;
  /** True when G and n come from the lecture or a standard and cannot be changed. */
  fixedBase: boolean;
  /** Every point other than O, in table order, on curves small enough to list. */
  table: AffinePoint[] | null;
  /** Notes to show: a tiny or unknown order. */
  warnings: string[];
  /** A reason the setting cannot be used at all, or null. */
  problem: string | null;
}

/**
 * The order of G by repeated addition: the smallest n ≥ 1 with nG = O.
 *
 * @param curve - a small curve.
 * @param G - a point on it.
 * @param limit - give up after this many additions.
 * @returns n, or null when it is larger than the limit.
 */
export function orderByAddition(curve: Curve, G: AffinePoint, limit: bigint): bigint | null {
  let n = 1n;
  for (let R: Point = G; R !== null; R = add(curve, R, G)) {
    n += 1n;
    if (n > limit) return null;
  }
  return n;
}

/** Build a curve from a preset. */
function presetCurve(id: string): Curve {
  const preset = findPreset(id)!;
  return createCurve(
    parseInteger(preset.p, 'p'),
    parseInteger(preset.a, 'a'),
    parseInteger(preset.b, 'b'),
  );
}

/**
 * Work out the setting for a curve and a base point.
 *
 * @param id - the choice id.
 * @param label - its name.
 * @param curve - the curve.
 * @param G - the base point, or null when none is usable.
 * @param fixed - G and n given by the lecture or a standard.
 * @returns the setting.
 */
function buildSetting(
  id: string,
  label: string,
  curve: Curve,
  G: AffinePoint | null,
  fixed: { n: bigint } | null,
): EncryptSetting {
  const small = curve.p <= TABLE_MAX_P;
  const table = small ? tableOrder(listPoints(curve)) : null;
  const base = G ?? table?.[0] ?? null;
  if (base === null) {
    return {
      id,
      label,
      curve,
      G: { x: 0n, y: 0n },
      n: null,
      fixedBase: false,
      table,
      warnings: [],
      problem:
        'There is no base point: set P on the Explorer page to a point of this curve to use it as G.',
    };
  }
  const n = fixed?.n ?? (small ? orderByAddition(curve, base, curve.p * 2n + 2n) : null);
  const warnings: string[] = [];
  let problem: string | null = null;
  if (n === null) {
    warnings.push(
      'The order n of G cannot be found on a large curve typed by hand. Encryption still works, but keys and k cannot be checked against n.',
    );
  } else if (n <= 2n) {
    problem = `G has order ${n}, too small to encrypt anything. Choose another base point.`;
  } else if (n < TINY_ORDER) {
    warnings.push(
      `G has order n = ${n}, so there are only ${n - 1n} possible private keys and anyone could try them all. Fine for learning; real curves use n of about 2²⁵⁶.`,
    );
  }
  return { id, label, curve, G: base, n, fixedBase: fixed !== null, table, warnings, problem };
}

/**
 * The setting for a curve choice.
 *
 * @param id - a preset id, or {@link EXPLORER_SETTING}.
 * @param explorer - the Explorer's curve and P, for the Explorer choice.
 * @param chosenG - a base point picked on the page, for curves without a fixed one.
 * @returns the setting, or null when the Explorer's curve is not valid.
 */
export function settingFor(
  id: string,
  explorer: { curve: Curve | null; P: Point | undefined },
  chosenG: AffinePoint | null,
): EncryptSetting | null {
  if (id === EXPLORER_SETTING) {
    if (explorer.curve === null) return null;
    const P = explorer.P === undefined || explorer.P === null ? null : explorer.P;
    return buildSetting(
      id,
      `The Explorer’s curve, ${explorer.curve.p.toString(2).length > 32 ? `a ${explorer.curve.p.toString(2).length}-bit curve` : curveName(explorer.curve)}`,
      explorer.curve,
      chosenG ?? P,
      null,
    );
  }
  const preset = findPreset(id);
  if (!preset) return null;
  const curve = presetCurve(id);
  if (preset.base) {
    const G = {
      x: parseInteger(preset.base.G[0], 'x'),
      y: parseInteger(preset.base.G[1], 'y'),
    };
    return buildSetting(id, preset.label, curve, G, { n: parseInteger(preset.base.n, 'n') });
  }
  const sample = {
    x: parseInteger(preset.pointP[0], 'x'),
    y: parseInteger(preset.pointP[1], 'y'),
  };
  return buildSetting(id, preset.label, curve, chosenG ?? sample, null);
}

/** The curve choices of the page, grouped like the Explorer's examples menu. */
export const SETTING_GROUPS = [
  { group: 'lecture', label: 'From the lecture' },
  { group: 'textbook', label: 'From the textbook' },
  { group: 'real', label: 'Real-world curves' },
].map(({ group, label }) => ({
  label,
  choices: CURVE_PRESETS.filter((preset) => preset.group === group).map((preset) => ({
    id: preset.id,
    label: preset.label,
  })),
}));
