/**
 * The Learn page's mod p picture: on E23(1, 1), pick P and Q and see the "line"
 * y ≡ λx + c (mod 23) through them wrap around the square, meet the curve in −R, and
 * reflect to R = P + Q. The drawing itself is the same one the Add tab uses.
 */
import { useMemo, useState } from 'react';
import { addWithSteps, createCurve, listPoints, type AffinePoint } from '@shared/ecc/index.ts';
import { SelectField } from '../../components/ui/SelectField.tsx';
import { pointText } from '../../lib/format.ts';
import { ModLineView } from '../add/ModLineView.tsx';

/** The classroom curve used for the picture. */
const CURVE = createCurve(23n, 1n, 1n);
const POINTS = listPoints(CURVE);

/** Encode a point for a <select> value. */
const keyOf = (point: AffinePoint) => `${point.x},${point.y}`;

/** The mod p picture with two point pickers. */
export function ModLinePlot() {
  const [pKey, setPKey] = useState('3,10');
  const [qKey, setQKey] = useState('9,7');
  const P = POINTS.find((point) => keyOf(point) === pKey) ?? POINTS[0]!;
  const Q = POINTS.find((point) => keyOf(point) === qKey) ?? POINTS[1]!;
  const trace = useMemo(() => addWithSteps(CURVE, P, Q), [P, Q]);

  const picker = (
    id: string,
    label: string,
    value: AffinePoint,
    onChange: (key: string) => void,
  ) => (
    <SelectField id={id} label={label} value={keyOf(value)} onChange={onChange}>
      {POINTS.map((point) => (
        <option key={keyOf(point)} value={keyOf(point)}>
          {pointText(point)}
        </option>
      ))}
    </SelectField>
  );

  return (
    <ModLineView
      curve={CURVE}
      trace={trace}
      controls={
        <div className="grid grid-cols-2 gap-3">
          {picker('learn-mod-p', 'P', P, setPKey)}
          {picker('learn-mod-q', 'Q', Q, setQKey)}
        </div>
      }
    />
  );
}
