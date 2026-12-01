/**
 * The sections of Help, one page each: Getting started, questions and answers,
 * troubleshooting, keyboard shortcuts, how the app works and who made it. Security design
 * and Limitations are their own pages, shown in the same Help layout.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { LIST_POINTS_MAX_P, MAX_FIELD_BITS } from '@shared/ecc/index.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Card } from '../../components/ui/Card.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { grouped } from '../../lib/format.ts';
import { ISSUES_URL, REPO_URL } from '../../lib/paths.ts';
import { usePageTitle } from '../../lib/usePageTitle.ts';
import { ShortcutsTable } from '../preferences/ShortcutsDialog.tsx';
import { useShell } from '../shell/ShellContext.tsx';
import { useTutorial } from '../tutorial/TutorialContext.tsx';

/** The people who made OnCurve, in this order. */
export const TEAM: readonly string[] = [
  'Mostafa Hamdan',
  'Maroune El Hage',
  'Dimitri Antypas',
  'Maher Karam',
];

/** The course the project was made for, written the same way wherever the team appears. */
export const COURSE =
  'EECE 455/632 Cryptography and Network Security, Fall 2026, American University of Beirut';

/** Two initials for a name's badge: the first letters of its first two words. */
const initials = (name: string) =>
  name
    .split(' ')
    .slice(0, 2)
    .map((word) => word.charAt(0))
    .join('');

/** The heading and short introduction every Help section starts with. */
function SectionIntro({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header>
      <h1 className="text-2xl font-semibold tracking-tight text-ink">{title}</h1>
      {children && <p className="mt-1 max-w-prose text-muted">{children}</p>}
    </header>
  );
}

/* ---------- Getting started ---------- */

/** One task with its steps. */
const HOW_TO: ReadonlyArray<{ title: string; steps: ReactNode[] }> = [
  {
    title: 'Set up a curve',
    steps: [
      'In the Explorer, pick an example from the list, or type p, a and b.',
      'Wait for the green box: it confirms that p is prime and the curve is not singular.',
      'Values outside 0 … p − 1 are allowed; the app reduces them mod p and shows the result.',
    ],
  },
  {
    title: 'Find all points',
    steps: [
      'Open the All points tab and press Find all points.',
      'Read the count N and the Hasse bound check, then browse the table page by page.',
      'Click a dot in the plot, or P or Q in the table, to use that point in the other tabs.',
    ],
  },
  {
    title: 'Add two points',
    steps: [
      'Open the Add points tab and type P and Q, or pick them from the list.',
      'Press Calculate P + Q (or Enter in any box). Press Double P to compute 2P.',
      'Read the steps below the result: the slope, the inverse, then x₃ and y₃.',
    ],
  },
  {
    title: 'Multiply a point',
    steps: [
      'Open the Multiply tab, type P and the scalar k, and press Calculate kP.',
      'The table has one row per bit of k. Press Show on any row to see its working.',
      'Open Going backwards, below the table, to find k from P and Q by trying and to time both directions.',
    ],
  },
  {
    title: 'See the curve over the real numbers',
    steps: [
      'In All points, after the list appears, set Picture to Real numbers.',
      'Drag P and Q along the curve. The chord meets the curve at −R; its mirror image is R.',
      'Press Lecture example for y² = x³ + 73, then Double R.',
    ],
  },
  {
    title: 'Encrypt and decrypt a message',
    steps: [
      'Open Encrypt, choose a curve and press Generate for Bob’s keys.',
      'Type a message and press Encrypt. Copy or download the ciphertext, or send it to Bob.',
      'On the Decrypt tab, paste a ciphertext and the private key nB, then press Decrypt.',
    ],
  },
  {
    title: 'Manipulate a ciphertext',
    steps: [
      'Open the Manipulate tab, then load the ciphertext just made or paste any other.',
      'Edit a pair, add a point D, replace known text, or drop, repeat and reorder pairs.',
      'Press Decrypt both to compare the original and the changed message.',
    ],
  },
];

/** Getting started: what each part does, the tour and the assistant. */
export function GettingStarted() {
  usePageTitle('Help');
  const tutorial = useTutorial();
  const { openPanel } = useShell();
  return (
    <div className="space-y-6">
      <SectionIntro title="Getting started">
        How to use each part of OnCurve. The guided tour shows where everything is, and the
        assistant answers questions as you work.
      </SectionIntro>
      <div className="flex flex-wrap gap-2">
        <Button icon="play" onClick={tutorial.start}>
          Take the guided tour
        </Button>
        <Button icon="sparkle" variant="primary" onClick={() => openPanel('assistant')}>
          Ask the assistant
        </Button>
      </div>
      <ol className="grid gap-4 md:grid-cols-2" data-testid="how-to">
        {HOW_TO.map((item, index) => (
          <li key={item.title} className="min-w-0">
            <Card className="h-full p-5">
              <p className="font-mono text-xs font-semibold text-primary">
                {String(index + 1).padStart(2, '0')}
              </p>
              <h2 className="mt-1 text-base font-semibold text-ink">{item.title}</h2>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-ink-soft marker:text-muted">
                {item.steps.map((step, stepIndex) => (
                  <li key={stepIndex}>{step}</li>
                ))}
              </ul>
            </Card>
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ---------- Questions and answers ---------- */

/** The questions, grouped by subject. */
const QUESTIONS: ReadonlyArray<{
  group: string;
  items: ReadonlyArray<{ question: string; answer: ReactNode }>;
}> = [
  {
    group: 'Using the app',
    items: [
      {
        question: 'Do I need an account?',
        answer:
          'No. Every calculation, Learn and Test yourself work without one. An account only keeps your saved curves, points and history.',
      },
      {
        question: 'Is my work saved?',
        answer:
          'As a guest, your theme, text size and test record are remembered in this browser; calculations stay on the page until you reload it. Sign in to save curves and points and keep a history of every calculation.',
      },
      {
        question: 'Does it work offline?',
        answer:
          'Yes, apart from the assistant’s AI mode, which needs the internet. The built-in offline helper is always available.',
      },
      {
        question: 'Can I type numbers in hexadecimal?',
        answer:
          'Yes: start the number with 0x, as in 0xFF. Real curves publish their constants in hexadecimal. Spaces, commas and underscores between digits are ignored.',
      },
      {
        question: 'What does "has changed since this result was calculated" mean?',
        answer:
          'Results are calculated when you press the button, not while you type. If you edit P, Q or k afterwards, the old result stays with this note, so you never mistake it for the answer to the new values.',
      },
      {
        question: 'Which browsers does it support?',
        answer: 'It is built and tested with current versions of Chrome and Edge.',
      },
    ],
  },
  {
    group: 'Curves and points',
    items: [
      {
        question: 'Which curves are supported?',
        answer:
          'Curves y² = x³ + ax + b over a prime field, written Ep(a, b). Curves over binary fields and other curve shapes, such as Curve25519, are not covered.',
      },
      {
        question: 'Why must p be a prime greater than 3?',
        answer:
          'Dividing is part of every addition (the slope is a fraction), and division mod p always works when p is prime. For p = 2 and p = 3 the equation y² = x³ + ax + b does not cover all elliptic curves, so the course formulas do not apply.',
      },
      {
        question: 'What does "singular" mean?',
        answer:
          'When 4a³ + 27b² ≡ 0 (mod p), the cubic has a repeated root and the curve has a sharp point or crosses itself. There the tangent is not defined, so the addition rule breaks.',
      },
      {
        question: 'What is the point at infinity O?',
        answer:
          'O is the extra point that makes addition work in every case. It is the identity: P + O = P. It is also the answer whenever the line through two points is vertical, for example P + (−P) = O.',
      },
      {
        question: 'Why does the point count include O?',
        answer:
          'The group always contains O, so N counts it. Hasse’s theorem says |N − (p + 1)| ≤ 2√p, and the app checks this for every curve it lists.',
      },
      {
        question: 'How large can p be?',
        answer: (
          <>
            Adding and multiplying work for any prime up to {MAX_FIELD_BITS} bits, including the
            256-bit curves used on the internet. Listing every point stops at p ={' '}
            {grouped(LIST_POINTS_MAX_P)}: a 256-bit curve has about 10⁷⁷ points.
          </>
        ),
      },
    ],
  },
  {
    group: 'Encryption and safety',
    items: [
      {
        question: 'Can I use it to make real keys or encrypt real messages?',
        answer:
          'No. It is built to show the math clearly, not to resist attacks such as timing measurements, and EC ElGamal alone does not detect changes. Use a well-reviewed cryptography library for anything real.',
      },
      {
        question: 'Why could someone change my encrypted message?',
        answer:
          'EC ElGamal hides what a message says, but nothing in it shows a change: anyone can add a point to C2 or move pairs around, and the decryption still succeeds. Real systems add a signature (ECDSA) or authenticated encryption, as ECIES does. Try it in Encrypt → Manipulate.',
      },
      {
        question: 'Why must I know a whole chunk to replace text on P-256?',
        answer:
          'On large curves one point carries up to 31 bytes of text. Replacing text means taking that point out and putting another in, so the attacker must know everything the point holds.',
      },
      {
        question: 'I forgot my password. What now?',
        answer:
          'Use one of the ten recovery codes you saved when you created the account, on the "Forgot your password?" page. The app never sends email.',
      },
    ],
  },
];

/** Questions and answers, grouped, each opening on a click. */
export function FaqSection() {
  usePageTitle('Questions and answers');
  return (
    <div className="space-y-6">
      <SectionIntro title="Questions and answers" />
      <div className="space-y-6" data-testid="faq">
        {QUESTIONS.map((group) => (
          <section key={group.group} aria-label={group.group}>
            <h2 className="text-base font-semibold text-ink">{group.group}</h2>
            <Card className="mt-2 divide-y divide-line px-5">
              {group.items.map((item) => (
                <details key={item.question} className="group py-1">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg py-2.5 text-sm font-medium text-ink [&::-webkit-details-marker]:hidden">
                    {item.question}
                    <Icon
                      name="chevronDown"
                      size={16}
                      className="shrink-0 text-muted transition-transform group-open:rotate-180"
                    />
                  </summary>
                  <p className="max-w-prose pb-3 text-sm text-ink-soft">{item.answer}</p>
                </details>
              ))}
            </Card>
          </section>
        ))}
      </div>
    </div>
  );
}

/* ---------- Troubleshooting ---------- */

const TROUBLESHOOTING: ReadonlyArray<{ problem: string; fix: string }> = [
  {
    problem: 'The page stays blank.',
    fix: 'Use a current version of Chrome or Edge, and make sure the window that runs the app is still open.',
  },
  {
    problem: 'The address http://localhost:3000 does not open.',
    fix: 'The window where you started the app prints the address it really uses. If port 3000 was busy, it moved to 3001 or the next free one.',
  },
  {
    problem: 'The Copy button says "Copy failed".',
    fix: 'The browser blocked the clipboard. Select the result with the mouse and copy it with Ctrl+C instead.',
  },
  {
    problem: 'Find all points does not appear.',
    fix: 'The curve must be valid (green box) and p must be at most 200,000. For larger p the tab explains why.',
  },
];

/** What to do when something does not work. */
export function TroubleshootingSection() {
  usePageTitle('Troubleshooting');
  return (
    <div className="space-y-6">
      <SectionIntro title="Troubleshooting">If something does not work.</SectionIntro>
      <Card className="p-5">
        <dl className="max-w-prose space-y-4 text-sm">
          {TROUBLESHOOTING.map((item) => (
            <div key={item.problem}>
              <dt className="font-medium text-ink">{item.problem}</dt>
              <dd className="mt-0.5 text-ink-soft">{item.fix}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <p className="max-w-prose text-sm text-ink-soft">
        Some things are limits rather than faults; they are listed under{' '}
        <Link to="/help/limitations" className="font-medium text-primary hover:underline">
          Limitations
        </Link>
        .
      </p>
    </div>
  );
}

/* ---------- Keyboard shortcuts ---------- */

/** The keyboard shortcuts. */
export function ShortcutsSection() {
  usePageTitle('Keyboard shortcuts');
  return (
    <div className="space-y-6">
      <SectionIntro title="Keyboard shortcuts">
        Press ? anywhere to see these in a window.
      </SectionIntro>
      <Card className="max-w-xl p-5">
        <ShortcutsTable />
      </Card>
    </div>
  );
}

/* ---------- How it works ---------- */

/** How OnCurve works, from a curve to a worked answer. */
export function HowItWorksSection() {
  usePageTitle('How it works');
  const steps = [
    {
      title: 'Choose a curve',
      text: 'Type p, a and b, or pick an example. The curve is checked as you type: p must be prime and 4a³ + 27b² must not be 0 mod p.',
    },
    {
      title: 'Pick an operation',
      text: 'List the points, add P and Q, multiply P by k, or encrypt a message. Choose points from the list, from the plot, or type them in.',
    },
    {
      title: 'Read the working',
      text: 'Every result comes with its steps. Export them as CSV, print a report, or ask the assistant to explain a step.',
    },
  ];
  return (
    <div className="space-y-6">
      <SectionIntro title="How it works">
        From a curve to a worked answer, all in your browser.
      </SectionIntro>
      <ol className="grid gap-4 md:grid-cols-3">
        {steps.map((step, index) => (
          <li key={step.title} className="min-w-0">
            <Card className="h-full p-5">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary font-mono text-sm font-semibold text-primary-ink">
                {index + 1}
              </span>
              <h2 className="mt-3 text-base font-semibold text-ink">{step.title}</h2>
              <p className="mt-1 text-sm text-ink-soft">{step.text}</p>
            </Card>
          </li>
        ))}
      </ol>
      <p className="max-w-prose text-sm text-ink-soft">
        Under the hood one small engine, written for this project, does all the math with exact
        whole numbers. The same engine runs in the browser and on the server, and its results are
        checked against an exhaustive search on small curves and against an independent, well-known
        library on secp256k1 and P-256.
      </p>
    </div>
  );
}

/* ---------- About ---------- */

/** Who made OnCurve, and how to reach them. */
export function AboutSection() {
  usePageTitle('About');
  return (
    <div className="space-y-6">
      <SectionIntro title="About">
        OnCurve is a student project at the American University of Beirut (AUB). It is not a company
        or a commercial product.
      </SectionIntro>
      <TeamList />
      <Card className="max-w-prose p-5" id="contact">
        <h2 className="text-base font-semibold text-ink">Contact</h2>
        <p className="mt-1 text-sm text-ink-soft">
          Found a mistake, or have a question about the app? Open an issue in the project’s public
          GitHub repository. There is no contact form and no mailing list.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <a
            href={ISSUES_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-ink shadow-card hover:bg-primary-hover"
          >
            <Icon name="message" size={16} />
            Open an issue on GitHub
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-line-strong bg-surface px-4 text-sm font-medium text-ink hover:bg-sunken"
          >
            View the source code
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </div>
      </Card>
    </div>
  );
}

/** The team, one card per person. Also shown on the home page. */
export function TeamList() {
  return (
    <div className="max-w-xl">
      <ul className="grid gap-3 sm:grid-cols-2" data-testid="team">
        {TEAM.map((name) => (
          <li
            key={name}
            className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3"
          >
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-soft font-display text-sm font-semibold text-primary"
            >
              {initials(name)}
            </span>
            <span className="min-w-0 font-medium text-ink">{name}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-muted" data-testid="course">
        {COURSE}
      </p>
    </div>
  );
}
