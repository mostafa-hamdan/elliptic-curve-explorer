/**
 * Small building blocks shared by the Learn topics: a formula on its own line, a heading
 * inside a topic, lines of working with a label in front of each, and a plain table. They
 * keep every topic page looking the same.
 */
import type { ReactNode } from 'react';

/**
 * A formula or a line of working on its own row, in the number font. It is a div, not a
 * paragraph, so the topic page's line-length limit for running text does not narrow it.
 */
export function Formula({ children }: { children: ReactNode }) {
  return (
    <div className="my-3 max-w-3xl overflow-x-auto rounded-lg bg-sunken px-3.5 py-2 font-mono text-sm text-ink">
      {children}
    </div>
  );
}

/** A heading inside a topic page. */
export function Sub({ children }: { children: ReactNode }) {
  return <h2 className="mt-8 mb-2 text-xl font-semibold text-ink">{children}</h2>;
}

/**
 * Lines of working, one per row, with a short label in front of each.
 *
 * @param rows - pairs of [label, value]; labels must be unique within one block.
 */
export function Working({ rows }: { rows: Array<[string, ReactNode]> }) {
  return (
    <dl className="my-3 max-w-3xl divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="grid gap-1 px-3.5 py-2 sm:grid-cols-[11rem_minmax(0,1fr)]">
          <dt className="text-muted">{label}</dt>
          <dd className="m-0 font-mono wrap-anywhere text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

interface TableProps {
  /** What the table shows, read out by screen readers. */
  caption: string;
  headers: string[];
  rows: ReactNode[][];
  /** Index of a row to highlight, such as the answer. */
  highlight?: number;
  testId?: string;
}

/**
 * A small table of worked values. The first column is ordinary text; the others use the
 * number font.
 */
export function Table({ caption, headers, rows, highlight, testId }: TableProps) {
  return (
    <div
      className="my-3 max-w-3xl overflow-x-auto rounded-lg border border-line"
      data-testid={testId}
    >
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          {/* Not in capitals: the headers name variables such as k and kP. */}
          <tr className="bg-sunken text-left text-xs font-medium text-muted">
            {headers.map((header) => (
              <th key={header} scope="col" className="px-3 py-2">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="font-mono text-ink">
          {rows.map((cells, rowIndex) => (
            <tr
              key={rowIndex}
              className={
                rowIndex === highlight
                  ? 'border-t border-line bg-point-r-soft'
                  : 'border-t border-line'
              }
            >
              {cells.map((cell, cellIndex) => (
                <td
                  key={cellIndex}
                  className={cellIndex === 0 ? 'px-3 py-2 font-sans text-ink-soft' : 'px-3 py-2'}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
