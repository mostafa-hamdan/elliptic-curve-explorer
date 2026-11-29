/**
 * "Confirm it's you" for the Security center. Sensitive changes (password, two-factor
 * authentication, recovery codes, deleting the account) go through `runSensitive`, which
 * first asks for the password, and a code when 2FA is on, unless this browser confirmed
 * in the last 10 minutes. The server decides; the page only mirrors its answer so it knows
 * when to ask.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { Button } from '../../components/ui/Button.tsx';
import { Callout } from '../../components/ui/Callout.tsx';
import { Dialog } from '../../components/ui/Dialog.tsx';
import { InputField } from '../../components/ui/InputField.tsx';
import { api, ApiError, errorMessage } from '../../lib/api.ts';
import { useAuth } from '../auth/AuthContext.tsx';

/** The server's answer to a sensitive request without a recent confirmation. */
const CONFIRM_STATUS = 428;

/** How long a confirmation lasts, as the server sets it (for the explanations). */
export const CONFIRM_MINUTES = 10;

/**
 * A confirmation that runs out within this many milliseconds is treated as already over,
 * so a request never leaves just before the deadline and gets refused on arrival.
 */
const SAFETY_MARGIN_MS = 5_000;

interface ConfirmContextValue {
  /** When the current confirmation runs out, or null when there is none. */
  confirmedUntil: number | null;
  /**
   * Run a sensitive request, asking "Confirm it's you" first when needed. If the server
   * still says a confirmation is needed (it ran out meanwhile), ask and try once more.
   *
   * @param reason - what the change is, for the dialog ("Changing your password").
   * @param action - the request.
   * @returns the request's answer, or undefined when the user closed the dialog.
   * @throws whatever the request throws, other than the "confirm first" refusal.
   */
  runSensitive: <T>(reason: string, action: () => Promise<T>) => Promise<T | undefined>;
  /** End the confirmation now ("Ask again now"). */
  endNow: () => Promise<void>;
  /** Forget the confirmation because the server ended it (after a password change). */
  forget: () => void;
}

const ConfirmContext = createContext<ConfirmContextValue | null>(null);

/** What the dialog is waiting for: the reason shown, and who to tell the outcome. */
interface PendingConfirmation {
  reason: string;
  settle: (confirmed: boolean) => void;
}

/** Provides `runSensitive` to the Security center and draws the dialog when it is needed. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const { confirmedUntil, setConfirmedUntil } = useAuth();
  const [pending, setPending] = useState<PendingConfirmation | null>(null);
  // Read inside runSensitive, so a confirmation that just happened counts at once.
  const untilRef = useRef(confirmedUntil);
  useEffect(() => {
    untilRef.current = confirmedUntil;
  }, [confirmedUntil]);

  // When the 10 minutes are up, the page forgets the confirmation too.
  useEffect(() => {
    if (confirmedUntil === null) return;
    const wait = confirmedUntil - Date.now();
    if (wait <= 0) {
      setConfirmedUntil(null);
      return;
    }
    const timer = window.setTimeout(() => setConfirmedUntil(null), wait);
    return () => window.clearTimeout(timer);
  }, [confirmedUntil, setConfirmedUntil]);

  /** Open the dialog and wait until the user confirms (true) or closes it (false). */
  const ask = useCallback(
    (reason: string) => new Promise<boolean>((settle) => setPending({ reason, settle })),
    [],
  );

  const runSensitive = useCallback(
    async <T,>(reason: string, action: () => Promise<T>): Promise<T | undefined> => {
      const until = untilRef.current;
      if (until === null || until - SAFETY_MARGIN_MS <= Date.now()) {
        if (!(await ask(reason))) return undefined;
      }
      try {
        return await action();
      } catch (caught) {
        if (!(caught instanceof ApiError) || caught.status !== CONFIRM_STATUS) throw caught;
        untilRef.current = null;
        setConfirmedUntil(null);
        if (!(await ask(reason))) return undefined;
        return await action();
      }
    },
    [ask, setConfirmedUntil],
  );

  const forget = useCallback(() => {
    untilRef.current = null;
    setConfirmedUntil(null);
  }, [setConfirmedUntil]);

  const endNow = useCallback(async () => {
    await api('POST', '/api/auth/confirm/end');
    forget();
  }, [forget]);

  const finish = useCallback(
    (confirmed: boolean, until?: number) => {
      if (confirmed && until !== undefined) {
        untilRef.current = until;
        setConfirmedUntil(until);
      }
      pending?.settle(confirmed);
      setPending(null);
    },
    [pending, setConfirmedUntil],
  );

  const value = useMemo(
    () => ({ confirmedUntil, runSensitive, endNow, forget }),
    [confirmedUntil, runSensitive, endNow, forget],
  );
  return (
    <ConfirmContext.Provider value={value}>
      {children}
      <ConfirmDialog
        reason={pending?.reason ?? null}
        onConfirmed={(until) => finish(true, until)}
        onCancel={() => finish(false)}
      />
    </ConfirmContext.Provider>
  );
}

/**
 * Read `runSensitive` and the confirmation state.
 *
 * @throws when used outside {@link ConfirmProvider}, which is a programming mistake.
 */
export function useConfirm(): ConfirmContextValue {
  const value = useContext(ConfirmContext);
  if (value === null) throw new Error('useConfirm must be used inside ConfirmProvider.');
  return value;
}

/**
 * The "Confirm it's you" dialog. The password box starts empty and masked, has no Show
 * button, and asks browsers not to fill it in, so a browser that remembers the password
 * cannot confirm for whoever is at the computer. Leaving the tab empties both boxes.
 *
 * @param reason - the change waiting for the confirmation; null keeps the dialog closed.
 * @param onConfirmed - called with the server's new deadline after a good confirmation.
 * @param onCancel - called when the dialog is closed without confirming.
 */
function ConfirmDialog({
  reason,
  onConfirmed,
  onCancel,
}: {
  reason: string | null;
  onConfirmed: (until: number) => void;
  onCancel: () => void;
}) {
  const { user } = useAuth();
  const formId = useId();
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const open = reason !== null;
  const twoFactor = user?.twoFactor ?? false;

  /** Forget everything typed, so nothing stays on screen or in memory. */
  const clear = useCallback(() => {
    setPassword('');
    setCode('');
    setError(null);
  }, []);

  // Each time the dialog opens it starts empty; switching to another tab empties it too.
  useEffect(() => {
    if (!open) return;
    clear();
    const onHidden = () => {
      if (document.visibilityState === 'hidden') clear();
    };
    document.addEventListener('visibilitychange', onHidden);
    return () => document.removeEventListener('visibilitychange', onHidden);
  }, [open, clear]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (password === '') return setError('Type your password.');
    if (twoFactor && code.trim() === '') {
      return setError('Type the code from your authenticator app, or a recovery code.');
    }
    setBusy(true);
    try {
      const result = await api<{ confirmedUntil: number }>('POST', '/api/auth/confirm', {
        password,
        ...(twoFactor ? { code: code.trim() } : {}),
      });
      clear();
      onConfirmed(result.confirmedUntil);
    } catch (caught) {
      // A wrong password is typed again from scratch, as on a sign-in page.
      setPassword('');
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => {
        clear();
        onCancel();
      }}
      title="Confirm it’s you"
      description={reason ? `${reason} needs your password again.` : undefined}
      widthClass="max-w-md"
      testId="confirm-dialog"
      footer={
        <>
          <Button
            variant="ghost"
            onClick={() => {
              clear();
              onCancel();
            }}
          >
            Cancel
          </Button>
          <Button type="submit" form={formId} variant="primary" disabled={busy}>
            Confirm
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-3">
        <p className="text-sm text-ink-soft">
          {twoFactor
            ? 'Type your password and a code from your authenticator app (or a recovery code).'
            : 'Type your password.'}{' '}
          This browser can then make security changes for {CONFIRM_MINUTES} minutes without asking
          again.
        </p>
        <InputField
          label="Password"
          type="password"
          noAutofill
          revealable={false}
          value={password}
          onChange={setPassword}
          maxLength={256}
          testId="confirm-password"
        />
        {twoFactor && (
          <InputField
            label="Code from your app, or a recovery code"
            autoComplete="one-time-code"
            value={code}
            onChange={setCode}
            maxLength={20}
            testId="confirm-code"
          />
        )}
        {error && (
          <Callout tone="danger" role="alert" data-testid="confirm-error">
            {error}
          </Callout>
        )}
      </form>
    </Dialog>
  );
}

/** "14:05" in the user's own time zone. */
function clockTime(time: number): string {
  return new Date(time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

/**
 * The Security center card that explains why the page asks for the password again, shows
 * whether this browser is confirmed right now, and lets the user end it early.
 */
export function ConfirmStatusCard() {
  const { confirmedUntil, endNow } = useConfirm();
  const [error, setError] = useState<string | null>(null);
  return (
    <section
      aria-labelledby="confirm-heading"
      className="rounded-xl border border-line bg-surface p-5 shadow-card"
      data-testid="confirm-status"
    >
      <h2 id="confirm-heading" className="text-base font-semibold tracking-tight text-ink">
        Why this page asks for your password again
      </h2>
      <p className="mt-1 text-sm text-ink-soft">
        Being signed in is not enough to change your password, turn two-factor authentication on or
        off, make new recovery codes or delete the account. Each needs a fresh “Confirm it’s you”
        with your password <span className="whitespace-nowrap">(and a code when 2FA is on)</span>,
        so someone at a computer you left signed in cannot take over the account. The server checks
        this, not only the page. A confirmation lasts {CONFIRM_MINUTES} minutes in this browser
        only; changing the password ends it.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {confirmedUntil ? (
          <>
            <p className="text-sm font-medium text-success" data-testid="confirmed-until">
              Confirmed until {clockTime(confirmedUntil)}.
            </p>
            <Button
              size="sm"
              variant="ghost"
              icon="lock"
              onClick={() => {
                setError(null);
                endNow().catch((caught: unknown) => setError(errorMessage(caught)));
              }}
            >
              Ask again now
            </Button>
          </>
        ) : (
          <p className="text-sm text-muted" data-testid="not-confirmed">
            Not confirmed: the next security change will ask for your password.
          </p>
        )}
      </div>
      {error && (
        <Callout tone="danger" role="alert" className="mt-3">
          {error}
        </Callout>
      )}
    </section>
  );
}
