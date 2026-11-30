/**
 * The Multiply tab's "going backwards" panel, closed until opened. Computing kP is fast;
 * finding k from P and Q = kP (the discrete logarithm) means trying k = 1, 2, 3, …, which
 * is quick on a classroom curve and hopeless on a 256-bit one. A second part measures
 * double-and-add against adding P again and again, in this browser, to show why the
 * forward direction is fast. The search and the multiplication are the engine's.
 */
import { useId, useState } from 'react';
import { useLocation } from 'react-router';
import {
  add,
  bitLength,
  discreteLog,
  LIST_POINTS_MAX_P,
  multiply,
  textToPoint,
  type AffinePoint,
  type Curve,
  type Point,
} from '@shared/ecc/index.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Callout } from '../../components/ui/Callout.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { InputField } from '../../components/ui/InputField.tsx';
import { cx } from '../../lib/cx.ts';
import { grouped, pointText } from '../../lib/format.ts';

/** The most multiples the search tries (enough for every curve the app can list). */
export const SEARCH_LIMIT = 250_000;

/** Above this k, the repeated additions are timed on a sample and scaled up. */
export const DIRECT_ADDITIONS = 100_000;

/** Time a piece of work in milliseconds, repeating very fast work so it can be measured. */
function timeIt(work: () => void): number {
  let runs = 0;
  const start = performance.now();
  do {
    work();
    runs += 1;
  } while (performance.now() - start < 20 && runs < 1000);
  return (performance.now() - start) / runs;
}

/** A duration for people: milliseconds, seconds, or years in powers of ten. */
export function describeDuration(ms: number): string {
  if (ms < 1) return `${ms.toFixed(3)} ms`;
  if (ms < 1000) return `${ms.toFixed(1)} ms`;
  const seconds = ms / 1000;
  if (seconds < 120) return `${seconds.toFixed(1)} s`;
  const years = seconds / (365.25 * 24 * 3600);
  if (years < 1) return `${(seconds / 3600).toFixed(1)} hours`;
  if (years < 1e6) return `${grouped(Math.round(years))} years`;
  const exponent = Math.floor(Math.log10(years));
  return `about 10^${exponent} years`;
}

interface BackwardsPanelProps {
  curve: Curve;
  /** The tab's P (affine). */
  P: AffinePoint;
  /** The tab's k, when it is valid. */
  k: bigint | null;
  /** The Q from the Add tab, as a starting value for the search. */
  initialQ: string;
}

/** The panel. */
export function BackwardsPanel({ curve, P, k, initialQ }: BackwardsPanelProps) {
  // Closed at first, to keep the tab short; open when the address points here
  // (/explorer#backwards, from the Learn topic). A click then decides.
  const { hash } = useLocation();
  const [toggled, setToggled] = useState<boolean | null>(null);
  const open = toggled ?? hash === '#backwards';
  const bodyId = useId();
  const [qText, setQText] = useState(initialQ);
  const [search, setSearch] = useState<{
    text: string;
    multiples: Array<[number, Point]>;
    found: boolean;
  } | null>(null);
  const [race, setRace] = useState<{ fast: string; slow: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // Trying every multiple makes sense only on curves small enough to list.
  const searchable = curve.p <= LIST_POINTS_MAX_P;

  function findK() {
    setProblem(null);
    try {
      const Q = textToPoint(curve, qText, 'Q');
      const started = performance.now();
      const result = discreteLog(curve, P, Q, SEARCH_LIMIT);
      const elapsed = performance.now() - started;
      // The first few multiples, as written by hand.
      const multiples: Array<[number, Point]> = [];
      let running: Point = P;
      for (let index = 1; index <= Math.min(result.tries, 12); index += 1) {
        multiples.push([index, running]);
        running = add(curve, running, P);
      }
      const text = result.k
        ? `k = ${result.k} found after ${grouped(result.tries)} tries in ${describeDuration(elapsed)}.`
        : result.gaveUp
          ? `No k up to ${grouped(SEARCH_LIMIT)}: the search stopped there.`
          : `Q is not a multiple of P: P has order ${result.order?.toString() ?? '?'}, and none of P, 2P, …, ${result.order?.toString() ?? '?'}P equals Q.`;
      setSearch({ text, multiples, found: result.k !== null });
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Q is not a point of this curve.');
    }
  }

  function measure() {
    if (k === null || k < 1n) {
      setProblem('Type a valid k above first.');
      return;
    }
    setProblem(null);
    const fast = timeIt(() => multiply(curve, k, P));
    const additions = k - 1n;
    let slowMs: number;
    let note: string;
    if (additions <= BigInt(DIRECT_ADDITIONS)) {
      const start = performance.now();
      let running: Point = P;
      for (let index = 0n; index < additions; index += 1n) running = add(curve, running, P);
      slowMs = performance.now() - start;
      note = `measured with all ${grouped(Number(additions))} additions`;
    } else {
      const sample = 20_000;
      const start = performance.now();
      let running: Point = P;
      for (let index = 0; index < sample; index += 1) running = add(curve, running, P);
      const perAddition = (performance.now() - start) / sample;
      slowMs = perAddition * Number(additions);
      note = `estimated from ${grouped(sample)} timed additions, scaled to the ${bitLength(k)}-bit k`;
    }
    const steps = bitLength(k);
    setRace({
      fast: `${describeDuration(fast)} (about ${steps} doublings and up to ${steps} additions)`,
      slow: `${describeDuration(slowMs)} (${note})`,
    });
  }

  return (
    <section
      // The Learn topic on the discrete logarithm links here as /explorer#backwards.
      id="backwards"
      aria-labelledby="backwards-heading"
      className="scroll-mt-20 rounded-xl border border-line"
      data-testid="backwards"
    >
      <h3 id="backwards-heading" className="m-0">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? bodyId : undefined}
          onClick={() => setToggled(!open)}
          className="flex w-full cursor-pointer items-start justify-between gap-3 rounded-xl px-4 py-3 text-left hover:bg-sunken"
        >
          <span className="min-w-0">
            <span className="block text-base font-semibold text-ink">
              Going backwards: find k from P and Q
            </span>
            <span className="mt-0.5 block text-note font-normal text-ink-soft">
              The discrete logarithm by trying, and a race between the two ways of computing kP.
            </span>
          </span>
          <Icon
            name="chevronDown"
            size={18}
            className={cx('mt-1 shrink-0 text-muted transition-transform', open && 'rotate-180')}
          />
        </button>
      </h3>
      {open && (
        <div id={bodyId} className="space-y-4 border-t border-line p-4">
          <p className="text-note text-ink-soft">
            Given P and Q = kP, the only general way on a curve like this is to try P, 2P, 3P, …
            until one equals Q: the discrete logarithm problem.
          </p>
          {searchable ? (
            <div className="flex flex-wrap items-end gap-2">
              <InputField
                label="Q"
                value={qText}
                onChange={setQText}
                placeholder="(x, y)"
                className="w-48"
                testId="dlog-q"
              />
              <Button onClick={findK} data-testid="dlog-find">
                Find k by trying
              </Button>
            </div>
          ) : (
            <p className="text-note text-ink-soft" data-testid="dlog-hopeless">
              On a curve this large there is nothing to try here: P has about p ≈ 2^
              {curve.p.toString(2).length} multiples, so even a billion tries a second would take{' '}
              {describeDuration((Number(curve.p) / 1e9) * 1000)}. The race below shows why the
              forward direction is fast all the same.
            </p>
          )}
          {search && (
            <div className="space-y-2" data-testid="dlog-result">
              <p className={`text-sm font-medium ${search.found ? 'text-success' : 'text-ink'}`}>
                {search.text}
              </p>
              <p className="font-mono text-note break-words text-ink-soft">
                {search.multiples
                  .map(([index, point]) => `${index}P = ${pointText(point)}`)
                  .join(' · ')}
                {search.multiples.length === 12 ? ' · …' : ''}
              </p>
            </div>
          )}

          <div className="border-t border-line pt-4">
            <h4 className="text-sm font-semibold text-ink">Why the forward direction is fast</h4>
            <p className="mt-1 text-note text-ink-soft">
              Measure kP for the k above both ways, in this browser: double-and-add, and adding P to
              itself k − 1 times.
            </p>
            <Button className="mt-2" onClick={measure} disabled={k === null} data-testid="race-run">
              Measure both
            </Button>
            {race && (
              <dl className="mt-3 grid gap-1 text-sm" data-testid="race-result">
                <div className="flex flex-wrap gap-x-2">
                  <dt className="font-medium text-ink">Double-and-add:</dt>
                  <dd className="text-ink-soft">{race.fast}</dd>
                </div>
                <div className="flex flex-wrap gap-x-2">
                  <dt className="font-medium text-ink">Repeated addition:</dt>
                  <dd className="text-ink-soft" data-testid="race-slow">
                    {race.slow}
                  </dd>
                </div>
              </dl>
            )}
          </div>
          {problem && (
            <Callout tone="danger" role="alert">
              {problem}
            </Callout>
          )}
        </div>
      )}
    </section>
  );
}
