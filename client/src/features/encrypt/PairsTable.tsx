/**
 * The ciphertext pairs as an editable table, for the Manipulate tool and the guided lab:
 * type a new C1 or C2 into any pair, move pairs up or down, repeat or drop them. Every
 * change is reported with a one-line note, so the page can keep a log. Points are shown
 * the way the ciphertext writes them: (x,y) on small curves, compressed hex on large ones.
 */
import { useState, type ReactNode } from 'react';
import { pointToText, textToPoint, type Curve } from '@shared/ecc/index.ts';
import { Button } from '../../components/ui/Button.tsx';
import { InputField } from '../../components/ui/InputField.tsx';
import type { CipherPair } from './tamper.ts';

/** One pair in the table, with whether it was changed. */
export interface PairRow {
  id: number;
  pair: CipherPair;
  changed: boolean;
}

let nextId = 1;

/**
 * Give pairs the ids the table needs.
 *
 * @param pairs - the pairs.
 * @param changed - mark them all as changed (for example a forged message).
 * @returns the rows.
 */
export function rowsOf(pairs: readonly CipherPair[], changed = false): PairRow[] {
  return pairs.map((pair) => ({ id: nextId++, pair, changed }));
}

/** A pair being edited: the typed C1 and C2, and why they were refused, if they were. */
interface Editing {
  id: number;
  c1: string;
  c2: string;
  error: string | null;
}

interface PairsTableProps {
  curve: Curve;
  rows: PairRow[];
  /** Called with the new rows and a note such as "Dropped pair 3." */
  onChange: (rows: PairRow[], note: string) => void;
  /** An extra column, for example what Bob reads from each pair. */
  extra?: { title: string; render: (row: PairRow) => ReactNode };
  /** Hook for browser tests. */
  testId?: string;
}

/** The table. */
export function PairsTable({ curve, rows, onChange, extra, testId }: PairsTableProps) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const columns = extra ? 5 : 4;

  function save() {
    if (!editing) return;
    const index = rows.findIndex((row) => row.id === editing.id);
    try {
      const C1 = textToPoint(curve, editing.c1, `C1 of pair ${index + 1}`);
      const C2 = textToPoint(curve, editing.c2, `C2 of pair ${index + 1}`);
      setEditing(null);
      onChange(
        rows.map((row) =>
          row.id === editing.id ? { ...row, pair: { C1, C2 }, changed: true } : row,
        ),
        `Typed a new C1 and C2 into pair ${index + 1}.`,
      );
    } catch (error) {
      setEditing({ ...editing, error: error instanceof Error ? error.message : 'Not a point.' });
    }
  }

  function move(index: number, by: -1 | 1) {
    const target = index + by;
    if (target < 0 || target >= rows.length) return;
    const next = [...rows];
    [next[index], next[target]] = [next[target]!, next[index]!];
    onChange(next, `Swapped pairs ${index + 1} and ${target + 1}.`);
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="w-full border-collapse text-sm" data-testid={testId}>
        <caption className="sr-only">The ciphertext pairs</caption>
        <thead>
          <tr className="bg-sunken text-left text-xs font-medium tracking-wide text-muted uppercase">
            <th className="px-3 py-2">#</th>
            <th className="px-3 py-2">C1</th>
            <th className="px-3 py-2">C2</th>
            {extra && <th className="px-3 py-2">{extra.title}</th>}
            <th className="px-3 py-2">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={columns} className="px-3 py-3 text-ink-soft">
                No pairs left: every pair was dropped.
              </td>
            </tr>
          )}
          {rows.map((row, index) => (
            <tr
              key={row.id}
              className={`border-t border-line ${row.changed ? 'bg-danger-soft/60' : ''}`}
            >
              <td className="px-3 py-2 align-top font-mono text-muted">
                {index + 1}
                {row.changed && <span className="sr-only"> (changed)</span>}
              </td>
              {editing?.id === row.id ? (
                <td colSpan={extra ? 3 : 2} className="px-3 py-2">
                  <div className="flex flex-wrap items-end gap-2">
                    <InputField
                      label="C1"
                      value={editing.c1}
                      onChange={(c1) => setEditing({ ...editing, c1 })}
                      className="min-w-36 flex-1"
                    />
                    <InputField
                      label="C2"
                      value={editing.c2}
                      onChange={(c2) => setEditing({ ...editing, c2 })}
                      className="min-w-36 flex-1"
                    />
                    <Button size="sm" variant="primary" onClick={save}>
                      Save
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                      Cancel
                    </Button>
                  </div>
                  {editing.error && (
                    <p role="alert" className="mt-1 text-note text-danger">
                      {editing.error}
                    </p>
                  )}
                </td>
              ) : (
                <>
                  <td className="px-3 py-2 align-top font-mono text-note wrap-anywhere">
                    {pointToText(curve, row.pair.C1)}
                  </td>
                  <td className="px-3 py-2 align-top font-mono text-note wrap-anywhere">
                    {pointToText(curve, row.pair.C2)}
                  </td>
                  {extra && (
                    <td className="px-3 py-2 align-top font-mono font-semibold whitespace-pre">
                      {extra.render(row)}
                    </td>
                  )}
                </>
              )}
              <td className="px-3 py-2 align-top">
                <div className="flex flex-nowrap justify-end gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Edit pair ${index + 1}`}
                    onClick={() =>
                      setEditing({
                        id: row.id,
                        c1: pointToText(curve, row.pair.C1),
                        c2: pointToText(curve, row.pair.C2),
                        error: null,
                      })
                    }
                  >
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Move pair ${index + 1} up`}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    ↑
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Move pair ${index + 1} down`}
                    disabled={index === rows.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    ↓
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Repeat pair ${index + 1}`}
                    onClick={() =>
                      onChange(
                        [
                          ...rows.slice(0, index + 1),
                          { ...row, id: nextId++, changed: true },
                          ...rows.slice(index + 1),
                        ],
                        `Repeated pair ${index + 1}.`,
                      )
                    }
                  >
                    Repeat
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon="trash"
                    aria-label={`Drop pair ${index + 1}`}
                    onClick={() =>
                      onChange(
                        rows.filter((other) => other.id !== row.id),
                        `Dropped pair ${index + 1}.`,
                      )
                    }
                  />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
