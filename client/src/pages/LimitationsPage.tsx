/**
 * The Limitations page: an honest list of what the app cannot do or only does up to a
 * limit, each with the reason. A stated limit is better than a surprise.
 */
import type { ReactNode } from 'react';
import { LIST_POINTS_MAX_P, MAX_FIELD_BITS, MAX_MESSAGE_LENGTH } from '@shared/ecc/index.ts';
import { Callout } from '../components/ui/Callout.tsx';
import { Card } from '../components/ui/Card.tsx';
import { TABLE_MAX_P } from '../features/encrypt/setting.ts';
import { SCATTER_MAX_P } from '../features/points/PointsPlot.tsx';
import { grouped } from '../lib/format.ts';
import { usePageTitle } from '../lib/usePageTitle.ts';

/** The daily AI limit as shipped (the server's AI_DAILY_LIMIT setting can change it). */
const DEFAULT_DAILY_AI_QUESTIONS = 50;

interface Limitation {
  /** Short name of the limit. */
  title: string;
  /** What the limit is. */
  limit: ReactNode;
  /** Why it exists, and what still works. */
  reason: ReactNode;
}

/**
 * The limits, most relevant first. The numbers come from the same constants the engine
 * enforces, so this page can never disagree with what the app actually does.
 */
const LIMITATIONS: Limitation[] = [
  {
    title: 'Listing all points',
    limit: <>Works for primes up to p = {grouped(LIST_POINTS_MAX_P)}.</>,
    reason: (
      <>
        A curve has about p points, so the work and the size of the list grow with p. The limit
        keeps the search to roughly one or two seconds on a laptop. Adding and multiplying have no
        such limit and work for any prime, including 256-bit curves.
      </>
    ),
  },
  {
    title: 'The plot',
    limit: (
      <>Single dots are drawn up to p = {SCATTER_MAX_P}. Larger curves switch to a density view.</>
    ),
    reason: (
      <>
        Beyond that size the dots are closer together than one screen pixel, so the plot shades each
        small cell by the number of points inside it instead. Curves too large to list have no plot
        at all.
      </>
    ),
  },
  {
    title: 'Kinds of curve',
    limit: (
      <>
        Only curves E<sub>p</sub>(a, b) of the form y² = x³ + ax + b over a prime field with p &gt;
        3.
      </>
    ),
    reason: (
      <>
        Curves over binary fields GF(2ᵐ), and the Montgomery and Edwards forms (for example
        Curve25519), use different equations and formulas and are not supported.
      </>
    ),
  },
  {
    title: 'Checking that p is prime',
    limit: <>Proven correct for p below about 3.3 × 10²⁴; a probabilistic test above that.</>,
    reason: (
      <>
        The app uses the Miller-Rabin test with 24 fixed bases. For larger p a composite number
        would have to fool all 24 bases at once. No such number is known and the chance is below one
        in 10¹⁴ per number, but it is not a mathematical proof.
      </>
    ),
  },
  {
    title: 'Educational use only',
    limit: <>Do not use this app to create or protect real keys or secrets.</>,
    reason: (
      <>
        The calculations are written to be read and followed, not to resist attacks. In particular
        they are not constant-time, so the time a multiplication takes depends on the scalar, which
        a real attacker could measure.
      </>
    ),
  },
  {
    title: 'Encryption',
    limit: (
      <>
        EC ElGamal only, for messages up to {grouped(BigInt(MAX_MESSAGE_LENGTH))} characters. The
        one-character point table needs p ≤ {grouped(TABLE_MAX_P)}; larger curves use Koblitz
        chunks.
      </>
    ),
    reason: (
      <>
        It is the scheme from the lecture, shown as it is: it hides a message but does not detect
        changes, as the Manipulate tab and the tampering lab in Learn show. There are no signatures
        (ECDSA) or authenticated encryption (ECIES), and nothing here is hardened for real secrets.
      </>
    ),
  },
  {
    title: 'Email addresses',
    limit: (
      <>
        The email address of an account is only its sign-in name. OnCurve never checks that it is
        real and never sends it anything.
      </>
    ),
    reason: (
      <>
        The app sends no email at all, so a lost password is reset with one of the recovery codes
        shown at sign-up, not with a link by email. Anyone could sign up with an address that is not
        theirs; it gives them nothing but a sign-in name.
      </>
    ),
  },
  {
    title: 'AI mode of the assistant',
    limit: (
      <>
        Needs an internet connection, and allows {DEFAULT_DAILY_AI_QUESTIONS} questions a day for
        all users together (and 20 an hour per user).
      </>
    ),
    reason: (
      <>
        The daily count restarts at midnight UTC. Without internet, after the limit, or whenever the
        AI cannot answer, the built-in offline helper answers instead and says so. Every number in
        an AI answer is checked against the engine.
      </>
    ),
  },
];

/** The Limitations page. */
export function LimitationsPage() {
  usePageTitle('Limitations');
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight text-ink">Limitations</h1>
      <p className="mt-1 max-w-3xl text-muted">
        What OnCurve cannot do, or only does up to a limit, and why. Everything not listed here is
        expected to work; if it does not, that is a bug.
      </p>

      <Callout tone="info" title="What has no limit" className="mt-5">
        Adding two points and multiplying a point by a scalar work for every valid curve with p up
        to {MAX_FIELD_BITS} bits, from the smallest classroom example to the 256-bit curves used on
        the internet, and always show their steps.
      </Callout>

      <ul className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3" data-testid="limitations-list">
        {LIMITATIONS.map((item) => (
          <li key={item.title} className="min-w-0">
            <Card className="h-full p-5">
              <h2 className="text-base font-semibold text-ink">{item.title}</h2>
              <p className="mt-1.5 text-sm font-medium text-ink">{item.limit}</p>
              <p className="mt-1.5 text-sm text-ink-soft">{item.reason}</p>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
