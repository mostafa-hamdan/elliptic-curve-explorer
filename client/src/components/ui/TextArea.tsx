/**
 * A labeled multi-line text box, for messages and ciphertext blocks. Same look as the
 * one-line fields; `mono` switches to the number font for ciphertexts and keys.
 */

interface TextAreaProps {
  id: string;
  label: string;
  value: string;
  onChange?: (value: string) => void;
  rows?: number;
  readOnly?: boolean;
  maxLength?: number;
  hint?: string;
  mono?: boolean;
  /** Hook for browser tests. */
  testId?: string;
}

/** A multi-line text box with a label. */
export function TextArea({
  id,
  label,
  value,
  onChange,
  rows = 5,
  readOnly = false,
  maxLength,
  hint,
  mono = false,
  testId,
}: TextAreaProps) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-note font-medium text-ink-soft">
        {label}
      </label>
      <textarea
        id={id}
        value={value}
        rows={rows}
        readOnly={readOnly}
        maxLength={maxLength}
        spellCheck={false}
        onChange={(event) => onChange?.(event.target.value)}
        data-testid={testId}
        className={
          'block w-full resize-y rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink ' +
          (mono ? 'font-mono text-note' : '')
        }
      />
      {hint && <p className="mt-1 text-note text-muted">{hint}</p>}
    </div>
  );
}
