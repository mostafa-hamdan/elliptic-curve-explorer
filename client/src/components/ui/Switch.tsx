/**
 * An on/off switch with its label, for a setting that changes what a page shows (such as
 * "Show the steps" on the Encrypt page). It is a real checkbox with the switch role, so
 * the keyboard and screen readers treat it as one.
 */
import { cx } from '../../lib/cx.ts';

interface SwitchProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Hook for browser tests. */
  testId?: string;
  className?: string;
}

/** The switch: a track with a knob, then the label. */
export function Switch({ label, checked, onChange, testId, className }: SwitchProps) {
  return (
    <label
      className={cx(
        'inline-flex h-9 cursor-pointer items-center gap-2.5 text-sm font-medium text-ink select-none',
        className,
      )}
    >
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="peer sr-only"
        data-testid={testId}
      />
      <span
        aria-hidden="true"
        className={cx(
          'relative h-6 w-10 shrink-0 rounded-full border transition-colors',
          'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary',
          checked ? 'border-primary bg-primary' : 'border-line-strong bg-sunken',
        )}
      >
        <span
          className={cx(
            'absolute top-0.5 left-0.5 h-[1.125rem] w-[1.125rem] rounded-full shadow-card transition-transform',
            checked ? 'translate-x-4 bg-primary-ink' : 'bg-surface',
          )}
        />
      </span>
      {label}
    </label>
  );
}
