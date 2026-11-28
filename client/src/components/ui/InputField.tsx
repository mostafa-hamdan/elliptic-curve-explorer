/**
 * A labeled one-line input for words rather than curve numbers: email addresses,
 * passwords (with a Show button), codes and names. Same look and messages as TextField.
 * A password is always masked at first; "Show" reveals only that box, and it is masked
 * again when the focus leaves it, when its form is sent, and after 30 seconds.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { cx } from '../../lib/cx.ts';
import { Icon } from './Icon.tsx';

/** How long a revealed password stays readable, in milliseconds. */
export const REVEAL_MS = 30_000;

interface InputFieldProps {
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  type?: 'text' | 'email' | 'password';
  /** Browser autofill hint, for example "email", "current-password", "one-time-code". */
  autoComplete?: string;
  inputMode?: 'text' | 'numeric' | 'email';
  placeholder?: string;
  hint?: ReactNode;
  error?: string | null;
  maxLength?: number;
  autoFocus?: boolean;
  className?: string;
  /** Hook for browser tests. */
  testId?: string;
  /**
   * Ask browsers and password managers not to fill this box by themselves: for
   * confirming the password on a page that is already signed in, where a filled-in
   * password would let anyone at the computer use it.
   */
  noAutofill?: boolean;
  /** Offer the Show button on a password box (default true). */
  revealable?: boolean;
}

/**
 * Attributes that ask the common password managers to leave a box alone. Browsers treat
 * autocomplete="off" on a password box only as a hint, so the box also starts read-only
 * (browsers never fill a read-only box when the page opens) and becomes editable on focus.
 */
const NO_AUTOFILL_ATTRIBUTES = {
  'data-1p-ignore': 'true',
  'data-lpignore': 'true',
  'data-bwignore': 'true',
  'data-form-type': 'other',
} as const;

/** The input. Password fields get a Show / Hide button. */
export function InputField({
  label,
  value,
  onChange,
  type = 'text',
  autoComplete,
  inputMode,
  placeholder,
  hint,
  error,
  maxLength,
  autoFocus,
  className,
  testId,
  noAutofill = false,
  revealable = true,
}: InputFieldProps) {
  const id = useId();
  const messageId = `${id}-message`;
  const [shown, setShown] = useState(false);
  const [locked, setLocked] = useState(noAutofill);
  const wrapper = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const isPassword = type === 'password';
  const hasMessage = Boolean(error) || Boolean(hint);

  // Once the box is emptied (for example after the form was sent), hide it again.
  useEffect(() => {
    if (value === '') setShown(false);
  }, [value]);

  // A revealed password is masked again after a short while, and when its form is sent.
  useEffect(() => {
    if (!shown) return;
    const timer = window.setTimeout(() => setShown(false), REVEAL_MS);
    const form = input.current?.form;
    const hide = () => setShown(false);
    form?.addEventListener('submit', hide);
    // Switching to another browser tab or window masks it too.
    const onHidden = () => {
      if (document.visibilityState === 'hidden') setShown(false);
    };
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      window.clearTimeout(timer);
      form?.removeEventListener('submit', hide);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, [shown]);

  return (
    <div className={cx('min-w-0', className)}>
      <label htmlFor={id} className="mb-1 block text-note font-medium text-ink-soft">
        {label}
      </label>
      <div
        ref={wrapper}
        className="relative"
        onBlur={(event) => {
          // Leaving the box and its Show button masks the password again.
          if (!wrapper.current?.contains(event.relatedTarget as Node | null)) setShown(false);
        }}
      >
        <input
          ref={input}
          id={id}
          type={isPassword && shown ? 'text' : type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={noAutofill ? 'off' : autoComplete}
          inputMode={inputMode}
          placeholder={placeholder}
          maxLength={maxLength}
          // The sign-in pages open with the cursor in the first box, which is expected there.
          autoFocus={autoFocus}
          readOnly={locked}
          onFocus={() => setLocked(false)}
          onPointerDown={() => setLocked(false)}
          spellCheck={false}
          autoCapitalize="off"
          aria-invalid={Boolean(error)}
          aria-describedby={hasMessage ? messageId : undefined}
          data-testid={testId}
          {...(noAutofill ? NO_AUTOFILL_ATTRIBUTES : {})}
          className={cx(
            'h-10 w-full rounded-lg border bg-surface px-3 text-sm text-ink placeholder:text-muted/70',
            isPassword && revealable && 'pr-16',
            error ? 'border-danger' : 'border-line-strong hover:border-muted',
          )}
        />
        {isPassword && revealable && (
          <button
            type="button"
            onClick={() => setShown((value) => !value)}
            aria-label={shown ? 'Hide password' : 'Show password'}
            aria-controls={id}
            className="absolute top-1/2 right-1.5 -translate-y-1/2 cursor-pointer rounded-md px-2 py-1 text-xs font-medium text-primary hover:bg-primary-soft"
          >
            {shown ? 'Hide' : 'Show'}
          </button>
        )}
      </div>
      {hasMessage && (
        <p
          id={messageId}
          className={cx(
            'mt-1 flex items-start gap-1 text-note leading-snug',
            error ? 'text-danger' : 'text-muted',
          )}
        >
          {error && <Icon name="alert" size={14} className="mt-0.5" />}
          <span className="min-w-0">{error ?? hint}</span>
        </p>
      )}
    </div>
  );
}
