/**
 * The curve setup panel: choose an example or type p, a and b, and see at once whether
 * they describe a valid elliptic curve. Everything else on the Explorer page works on
 * the curve defined here.
 */
import {
  createCurve,
  CURVE_PRESETS,
  curveName,
  findPreset,
  parseInteger,
  type Curve,
} from '@shared/ecc/index.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Callout } from '../../components/ui/Callout.tsx';
import { Card, CardHeader } from '../../components/ui/Card.tsx';
import { SelectField } from '../../components/ui/SelectField.tsx';
import { TextField } from '../../components/ui/TextField.tsx';
import { equationText, shortNumber } from '../../lib/format.ts';
import { SaveButton } from '../account/SaveButton.tsx';
import { useExplorer } from '../explorer/ExplorerContext.tsx';
import type { CurveCheck, FieldCheck } from '../explorer/validation.ts';

/** Error text for a box: only real errors, never the "please enter a value" prompt. */
function errorOf(field: FieldCheck): string | null {
  return field.status === 'error' ? field.message : null;
}

/**
 * Note under a or b when the typed value was reduced mod p.
 *
 * @param name - "a" or "b".
 * @param field - the check of that box.
 * @param reduced - the value reduced mod p, if known.
 * @returns for example "a ≡ 1 (mod p)", or undefined when nothing changed.
 */
function reducedNote(name: string, field: FieldCheck, reduced: bigint | null) {
  if (field.value === null || reduced === null || field.value === reduced) return undefined;
  return `${name} ≡ ${shortNumber(reduced)} (mod p)`;
}

/** Every preset's curve, built once, to recognize an example from typed values. */
const PRESET_CURVES = CURVE_PRESETS.map((preset) => ({
  id: preset.id,
  curve: createCurve(
    parseInteger(preset.p, 'p'),
    parseInteger(preset.a, 'a'),
    parseInteger(preset.b, 'b'),
  ),
}));

/**
 * The example whose curve the boxes describe, if any. Values are compared after reduction
 * mod p, so typing 23, 1, 24 still matches E23(1, 1).
 *
 * @param curve - the current curve, or null when the boxes are not a valid curve.
 * @param preferred - the example chosen last; it wins when two examples share a curve.
 * @returns the matching preset id, or '' for a custom curve.
 */
export function matchingPreset(curve: Curve | null, preferred: string): string {
  if (curve === null) return '';
  const same = PRESET_CURVES.filter(
    (entry) => entry.curve.p === curve.p && entry.curve.a === curve.a && entry.curve.b === curve.b,
  );
  return (same.find((entry) => entry.id === preferred) ?? same[0])?.id ?? '';
}

/** The three groups of the examples menu, in order. */
const GROUPS = [
  { group: 'lecture', label: 'From the lecture' },
  { group: 'textbook', label: 'From the textbook' },
  { group: 'real', label: 'Real-world curves' },
] as const;

/** Short name for the status message: "E23(1, 1)", or "This 256-bit curve" for huge p. */
function curveLabel(curve: Curve, bits: number | null): string {
  return equationText(curve) === null ? `This ${bits ?? ''}-bit curve` : curveName(curve);
}

/** The colored box under the inputs that says whether the curve is usable, and why. */
function CurveStatus({ check }: { check: CurveCheck }) {
  if (check.curve) {
    const equation = equationText(check.curve);
    return (
      <Callout
        tone="success"
        title={`${curveLabel(check.curve, check.bits)} is a valid curve`}
        data-testid="curve-status"
      >
        {equation && <p className="font-mono text-note text-ink">{equation}</p>}
        <p className="mt-1">
          4a³ + 27b² ≡{' '}
          <span className="font-mono wrap-anywhere">{shortNumber(check.singularity ?? 0n)}</span>{' '}
          (mod p), which is not 0, so the curve is non-singular.
        </p>
      </Callout>
    );
  }

  if (check.singular) {
    return (
      <Callout tone="danger" title="This curve is singular" data-testid="curve-status">
        4a³ + 27b² ≡ 0 (mod p). The curve has a cusp or crosses itself, so its points do not form a
        group. Change a or b.
      </Callout>
    );
  }

  const hasError = [check.p, check.a, check.b].some((field) => field.status === 'error');
  if (hasError) {
    return (
      <Callout tone="warning" title="Not a valid curve yet" data-testid="curve-status">
        Fix the value marked in red to continue.
      </Callout>
    );
  }

  return (
    <Callout tone="info" title="Define a curve" data-testid="curve-status">
      Enter p, a and b, or pick an example from the list above.
    </Callout>
  );
}

/** The curve setup card shown on the left of the Explorer page. */
export function CurvePanel() {
  const { state, curveCheck, setCurveField, applyPreset, clearAll, reset } = useExplorer();
  const matched = matchingPreset(curveCheck.curve, state.exampleId);
  const activePreset = findPreset(matched);
  const resetTo = findPreset(state.exampleId)?.label ?? 'the example';

  return (
    <Card as="section" aria-labelledby="curve-heading" className="p-5" data-tour="curve">
      <CardHeader
        id="curve-heading"
        title="Curve"
        description={
          <>
            E<sub>p</sub>(a, b): <span className="font-mono">y² ≡ x³ + ax + b (mod p)</span>
          </>
        }
      />

      <div className="mt-4 space-y-4">
        <div data-tour="presets">
          <SelectField
            id="curve-preset"
            label="Example curves"
            value={matched}
            onChange={(id) => {
              if (id !== '') applyPreset(id);
            }}
          >
            {/* Only a label: shown when the boxes match no example, never chosen. */}
            <option value="" disabled hidden>
              Custom curve
            </option>
            {GROUPS.map(({ group, label }) => (
              <optgroup key={group} label={label}>
                {CURVE_PRESETS.filter((preset) => preset.group === group).map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </SelectField>
          {activePreset && (
            <p className="mt-1 text-note leading-snug text-muted" data-testid="preset-note">
              {activePreset.note}
            </p>
          )}
        </div>

        <TextField
          id="curve-p"
          label="Prime p"
          value={state.p}
          onChange={(value) => setCurveField('p', value)}
          placeholder="23"
          error={errorOf(curveCheck.p)}
          note={
            curveCheck.p.status === 'ok' && curveCheck.bits !== null
              ? `Prime, ${curveCheck.bits} bits`
              : undefined
          }
          hint="A prime greater than 3. Decimal, or hex starting with 0x."
        />

        <div className="grid grid-cols-2 gap-3">
          <TextField
            id="curve-a"
            label="Coefficient a"
            value={state.a}
            onChange={(value) => setCurveField('a', value)}
            placeholder="1"
            error={errorOf(curveCheck.a)}
            note={reducedNote('a', curveCheck.a, curveCheck.aReduced)}
          />
          <TextField
            id="curve-b"
            label="Coefficient b"
            value={state.b}
            onChange={(value) => setCurveField('b', value)}
            placeholder="1"
            error={errorOf(curveCheck.b)}
            note={reducedNote('b', curveCheck.b, curveCheck.bReduced)}
          />
        </div>

        <CurveStatus check={curveCheck} />

        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
          {curveCheck.curve && (
            <SaveButton
              kind="curve"
              label="Save curve"
              data={{ p: state.p.trim(), a: state.a.trim(), b: state.b.trim() }}
              defaultName={curveLabel(curveCheck.curve, curveCheck.bits)}
            />
          )}
          <Button
            variant="ghost"
            size="sm"
            icon="reset"
            onClick={reset}
            title={`Go back to ${resetTo} with its sample points, and remove every result`}
            data-testid="reset-example"
          >
            Reset to example
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon="trash"
            onClick={clearAll}
            title="Empty every box and remove every result"
          >
            Clear all
          </Button>
        </div>
      </div>
    </Card>
  );
}
