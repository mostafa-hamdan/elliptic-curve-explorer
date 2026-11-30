/**
 * The home page: what OnCurve is, three large cards leading to the three parts of the app
 * (Explorer, Encrypt, Learn), and the team. It only introduces and links: everything it
 * mentions lives on its own page, under one menu item.
 */
import { useEffect } from 'react';
import { Link } from 'react-router';
import { Icon, type IconName } from '../components/ui/Icon.tsx';
import { useAuth } from '../features/auth/AuthContext.tsx';
import { TeamList } from '../features/help/HelpSections.tsx';
import { CurveHero } from '../features/landing/CurveHero.tsx';
import { cx } from '../lib/cx.ts';
import { ENCRYPT_PATH, EXPLORER_PATH } from '../lib/paths.ts';

/**
 * A screenshot of the app, in the light or dark version to match the current theme.
 *
 * @param name - file name stem in /screens, for example "points".
 * @param alt - what the picture shows.
 */
function Screenshot({ name, alt }: { name: string; alt: string }) {
  const frame = 'block h-auto w-full rounded-lg border border-line bg-surface';
  return (
    <>
      <img
        src={`/screens/${name}-light.jpg`}
        alt={alt}
        width={1280}
        height={800}
        loading="lazy"
        decoding="async"
        className={cx(frame, 'dark:hidden')}
      />
      <img
        src={`/screens/${name}-dark.jpg`}
        alt={alt}
        width={1280}
        height={800}
        loading="lazy"
        decoding="async"
        className={cx(frame, 'hidden dark:block')}
      />
    </>
  );
}

/** The three ways into the app. */
const DOORS: ReadonlyArray<{
  title: string;
  icon: IconName;
  to: string;
  button: string;
  shot: string;
  alt: string;
  text: string;
  points: string[];
}> = [
  {
    title: 'Explore a curve',
    icon: 'grid',
    to: EXPLORER_PATH,
    button: 'Open the Explorer',
    shot: 'points',
    alt: 'The Explorer listing every point of E23(1, 1) with a plot and a table',
    text: 'Set up Ep(a, b), list its points, add two points and multiply a point by a scalar.',
    points: [
      'Every result with the steps you write by hand',
      'From E23(1, 1) to 256-bit curves',
      'The same addition over the real numbers',
    ],
  },
  {
    title: 'Encrypt a message',
    icon: 'lock',
    to: ENCRYPT_PATH,
    button: 'Open Encrypt',
    shot: 'encrypt',
    alt: 'A ciphertext changed without the key: PAY 10 decrypts as PAY 90',
    text: 'Encrypt and decrypt text with EC ElGamal, then change a ciphertext without the key.',
    points: [
      'Keys, encoding, encryption and decryption',
      'Manipulate any ciphertext and compare',
      'Key exchange (ECDH)',
    ],
  },
  {
    title: 'Learn ECC',
    icon: 'book',
    to: '/learn',
    button: 'Start learning',
    shot: 'learn',
    alt: 'A Learn topic with the chord-and-reflect picture',
    text: 'One short topic at a time, from the curve itself to encryption, then test yourself.',
    points: [
      'Live pictures over the reals and mod p',
      'Worked examples computed by the app',
      'Test yourself, with the first wrong step pointed out',
    ],
  },
];

/** The home page. */
export function LandingPage() {
  const { user, status } = useAuth();

  useEffect(() => {
    document.title = 'OnCurve · Elliptic Curve Explorer';
  }, []);

  const accountLink =
    status === 'ready' && user
      ? { to: '/account', label: 'Go to your account' }
      : { to: '/signin', label: 'Sign in / Create account' };

  return (
    <div data-testid="landing">
      {/* ---------- Introduction ---------- */}
      <section aria-labelledby="hero-title" className="bg-bg">
        <div className="mx-auto grid w-full max-w-[1200px] items-center gap-10 px-4 pt-12 pb-14 sm:px-6 lg:grid-cols-[minmax(0,6fr)_minmax(0,6fr)] lg:pt-16 lg:pb-16">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-note font-medium text-ink-soft">
              <span className="h-2 w-2 rounded-full bg-accent-bright" aria-hidden="true" />A student
              project for EECE 632 at AUB
            </p>
            <h1
              id="hero-title"
              className="mt-5 text-5xl leading-[1.05] font-semibold tracking-tight text-ink sm:text-6xl"
            >
              OnCurve
            </h1>
            <p className="mt-4 max-w-xl font-display text-2xl leading-snug text-ink-soft sm:text-[1.75rem]">
              Elliptic curves, worked out step by step, the way you solve them by hand.
            </p>
            <p className="mt-4 max-w-prose text-ink-soft">
              Compute with curves from the classroom to the 256-bit ones behind HTTPS and Bitcoin,
              encrypt messages with them, and learn why it all works.
            </p>
            {status !== 'unavailable' && (
              <p className="mt-6">
                <Link
                  to={accountLink.to}
                  className="inline-flex h-11 items-center gap-2 rounded-lg border border-line-strong bg-surface px-4 text-sm font-medium text-ink transition-colors hover:bg-sunken"
                >
                  <Icon name="user" size={17} />
                  {accountLink.label}
                </Link>
              </p>
            )}
            <p className="mt-3 text-note text-muted">
              No account needed. An account only adds saving and history.
            </p>
          </div>
          <div className="min-w-0 rounded-2xl border border-line bg-surface p-3 shadow-pop sm:p-5">
            <CurveHero />
          </div>
        </div>
      </section>

      {/* ---------- The three parts of the app ---------- */}
      <section aria-labelledby="doors-title" className="border-y border-line bg-surface">
        <div className="mx-auto w-full max-w-[1200px] px-4 py-14 sm:px-6">
          <h2
            id="doors-title"
            className="text-3xl font-semibold tracking-tight text-ink sm:text-4xl"
          >
            Where would you like to start?
          </h2>
          <ul className="mt-8 grid gap-5 lg:grid-cols-3" data-testid="doors">
            {DOORS.map((door) => (
              <li
                key={door.title}
                className="flex min-w-0 flex-col rounded-xl border border-line bg-bg p-5 shadow-card"
              >
                <Screenshot name={door.shot} alt={door.alt} />
                <div className="mt-5 flex items-center gap-3">
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                    <Icon name={door.icon} size={20} />
                  </span>
                  <h3 className="font-display text-2xl font-semibold tracking-tight text-ink">
                    {door.title}
                  </h3>
                </div>
                <p className="mt-3 text-ink-soft">{door.text}</p>
                <ul className="mt-3 flex-1 space-y-1.5">
                  {door.points.map((point) => (
                    <li key={point} className="flex gap-2 text-sm text-ink-soft">
                      <Icon name="check" size={16} className="mt-0.5 shrink-0 text-primary" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
                <Link
                  to={door.to}
                  className="mt-5 inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 font-medium text-primary-ink shadow-card transition-colors hover:bg-primary-hover"
                >
                  {door.button}
                  <Icon name="chevronRight" size={18} />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ---------- The team ---------- */}
      <section aria-labelledby="team-title" className="bg-bg">
        <div className="mx-auto grid w-full max-w-[1200px] gap-8 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:items-center">
          <div className="min-w-0">
            <h2 id="team-title" className="text-3xl font-semibold tracking-tight text-ink">
              Who made OnCurve
            </h2>
            <p className="mt-3 max-w-prose text-ink-soft">
              A student project for EECE 632, Cryptography and Network Security, at the American
              University of Beirut. More about the project, its design and its limits is in{' '}
              <Link to="/help" className="font-medium text-primary hover:underline">
                Help
              </Link>
              .
            </p>
          </div>
          <TeamList />
        </div>
      </section>
    </div>
  );
}
