/**
 * A heading button that opens and closes a block of working. The block is only built
 * while it is open, so long working (a 256-row double-and-add table) costs nothing until
 * someone asks for it.
 */
import { useId, useState, type ReactNode } from 'react';
import { cx } from '../../lib/cx.ts';
import { Icon } from './Icon.tsx';

interface CollapsibleProps {
  /** The always-visible line, for example "C1 = kG". */
  title: ReactNode;
  /** Open at first. */
  defaultOpen?: boolean;
  /** The content, built only while open. */
  children: () => ReactNode;
  className?: string;
  /** Hook for browser tests. */
  testId?: string;
}

/** A section that opens on click. */
export function Collapsible({
  title,
  defaultOpen = false,
  children,
  className,
  testId,
}: CollapsibleProps) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <div className={cx('rounded-lg border border-line', className)} data-testid={testId}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-3.5 py-2.5 text-left text-sm font-medium text-ink hover:bg-sunken"
      >
        <span className="min-w-0 wrap-anywhere">{title}</span>
        <Icon
          name="chevronDown"
          size={16}
          className={cx('shrink-0 text-muted transition-transform', open && 'rotate-180')}
        />
      </button>
      {open && (
        <div id={id} className="border-t border-line px-3.5 py-3">
          {children()}
        </div>
      )}
    </div>
  );
}
