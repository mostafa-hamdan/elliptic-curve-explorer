/**
 * Manipulate: change any EC ElGamal ciphertext without the private key, the one just
 * encrypted on this page or one pasted in. Edit a C1 or C2, add a point D to C2, replace
 * known content with chosen content, and drop, repeat or reorder pairs. The changed
 * ciphertext can be copied or downloaded, and one click decrypts the original and the
 * changed version with the key, side by side with the differences marked. Part of the
 * Encrypt page's working tool; the attacks themselves are in tamper.ts.
 */
import { useMemo, useState, type FormEvent } from 'react';
import {
  formatCiphertext,
  listPoints,
  multiply,
  parseCiphertext,
  parseInteger,
  pointsEqual,
  pointToText,
  randomK,
  tableOrder,
  textToPoint,
  type AffinePoint,
  type Ciphertext,
  type MessageEncoding,
} from '@shared/ecc/index.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Callout } from '../../components/ui/Callout.tsx';
import { CopyButton } from '../../components/ui/CopyButton.tsx';
import { InputField } from '../../components/ui/InputField.tsx';
import { SelectField } from '../../components/ui/SelectField.tsx';
import { TextArea } from '../../components/ui/TextArea.tsx';
import { downloadText } from '../../lib/download.ts';
import { PairsTable, rowsOf, type PairRow } from './PairsTable.tsx';
import { TABLE_MAX_P } from './setting.ts';
import { diffText, readLeniently, replaceKnown, shiftPair, type Segment } from './tamper.ts';
import { useCryptoJob } from './useCryptoJob.ts';

/** The message of any error, for a callout. */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Check the values.';
}

/** What one point of the ciphertext holds, for the "replace known content" note. */
function contentNote(encoding: MessageEncoding): string {
  switch (encoding.method) {
    case 'table':
      return 'Each point of this ciphertext holds one character, so knowing one character is enough to replace it.';
    case 'koblitz':
      return `Each point of this ciphertext holds a chunk of up to ${encoding.chunk} bytes of the text. To replace text, the attacker must know the whole chunk that pair holds (all ${encoding.chunk} bytes; the last pair holds the rest of the message), and the new text must have the same number of bytes.`;
    case 'number':
      return (
        'Each point holds one number m (Koblitz encoding with K = ' + encoding.K.toString() + ').'
      );
    case 'point':
      return 'Each point is a message point typed by hand: type the known point and the new one.';
  }
}

/** What the two boxes of the replacement ask for, by encoding. */
function contentLabels(encoding: MessageEncoding): { known: string; chosen: string } {
  switch (encoding.method) {
    case 'table':
      return { known: 'It holds the character', chosen: 'Make it' };
    case 'koblitz':
      return { known: 'It holds the whole chunk', chosen: 'Make it (same number of bytes)' };
    case 'number':
      return { known: 'It holds the number', chosen: 'Make it' };
    case 'point':
      return { known: 'It holds the point', chosen: 'Make it' };
  }
}

/** A text with its changed parts marked. */
function Marked({ segments, testId }: { segments: Segment[]; testId: string }) {
  return (
    <p className="font-mono text-sm break-all whitespace-pre-wrap text-ink" data-testid={testId}>
      {segments.length === 0 ? (
        <span className="text-muted">(nothing)</span>
      ) : (
        segments.map((segment, index) =>
          segment.changed ? (
            <mark key={index} className="rounded-sm bg-danger-soft px-0.5 text-danger">
              {segment.text}
            </mark>
          ) : (
            <span key={index}>{segment.text}</span>
          ),
        )
      )}
    </p>
  );
}

interface ManipulateToolProps {
  /** A ciphertext to start with (the one just encrypted), loaded at once. */
  initialBlock?: string;
  /** Bob's private key as typed on the page, to fill in the decryption. */
  keyText?: string;
  /** Opens the guided lab with the "PAY 10" story. */
  onGuidedLab?: () => void;
}

/** The Manipulate card's content. */
export function ManipulateTool({
  initialBlock = '',
  keyText = '',
  onGuidedLab,
}: ManipulateToolProps) {
  const job = useCryptoJob();
  const [source, setSource] = useState(initialBlock);
  const [loaded, setLoaded] = useState<{ ciphertext: Ciphertext; rows: PairRow[] } | null>(() => {
    if (!initialBlock) return null;
    try {
      const ciphertext = parseCiphertext(initialBlock);
      return { ciphertext, rows: rowsOf(ciphertext.pairs) };
    } catch {
      return null;
    }
  });
  const [rows, setRows] = useState<PairRow[]>(loaded?.rows ?? []);
  const [log, setLog] = useState<string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);

  const [shiftIndex, setShiftIndex] = useState('0');
  const [shiftD, setShiftD] = useState('');
  const [swapIndex, setSwapIndex] = useState('0');
  const [known, setKnown] = useState('');
  const [chosen, setChosen] = useState('');

  // The key follows the one on the page until the user types a different one here.
  const [typedKey, setNBText] = useState<string | null>(null);
  const nBText = typedKey ?? keyText;
  const [comparison, setComparison] = useState<{
    before: Segment[];
    after: Segment[];
    same: boolean;
    keyMatches: boolean;
  } | null>(null);

  const ciphertext = loaded?.ciphertext ?? null;
  const curve = ciphertext?.curve ?? null;
  // The point table, for table encodings (only small curves use it).
  const table = useMemo<AffinePoint[] | null>(() => {
    if (!ciphertext || ciphertext.encoding.method !== 'table') return null;
    if (ciphertext.curve.p > TABLE_MAX_P) return null;
    return tableOrder(listPoints(ciphertext.curve));
  }, [ciphertext]);

  const changedBlock = useMemo(
    () =>
      ciphertext ? formatCiphertext({ ...ciphertext, pairs: rows.map((row) => row.pair) }) : '',
    [ciphertext, rows],
  );

  function load(event?: FormEvent) {
    event?.preventDefault();
    setProblem(null);
    setComparison(null);
    try {
      const parsed = parseCiphertext(source);
      const fresh = rowsOf(parsed.pairs);
      setLoaded({ ciphertext: parsed, rows: fresh });
      setRows(fresh);
      setLog([`Loaded ${parsed.pairs.length} pair${parsed.pairs.length === 1 ? '' : 's'}.`]);
      setShiftIndex('0');
      setSwapIndex('0');
    } catch (error) {
      setLoaded(null);
      setRows([]);
      setProblem(messageOf(error));
    }
  }

  /** Record a change and show the new pairs. */
  function change(next: PairRow[], note: string) {
    setRows(next);
    setLog((current) => [...current, note]);
    setComparison(null);
  }

  function replaceRow(index: number, pair: PairRow['pair'], note: string) {
    change(
      rows.map((row, position) => (position === index ? { ...row, pair, changed: true } : row)),
      note,
    );
  }

  function addD() {
    if (!curve || !ciphertext) return;
    const index = Number(shiftIndex);
    const row = rows[index];
    if (!row) return;
    try {
      const D = textToPoint(curve, shiftD, 'D');
      setProblem(null);
      replaceRow(
        index,
        shiftPair(curve, row.pair, D),
        `Added D = ${shiftD.trim()} to C2 of pair ${index + 1}.`,
      );
    } catch (error) {
      setProblem(messageOf(error));
    }
  }

  /** A random point D = r·G (any multiple of the base point is a point of the curve). */
  function randomD() {
    if (!curve || !ciphertext) return;
    const D = multiply(
      curve,
      randomK({ curve, G: ciphertext.G, n: ciphertext.n }, ciphertext.PB),
      ciphertext.G,
    );
    if (D === null) return;
    setShiftD(pointToText(curve, D));
  }

  function replace() {
    if (!curve || !ciphertext) return;
    const index = Number(swapIndex);
    const row = rows[index];
    if (!row) return;
    try {
      const pair = replaceKnown(curve, ciphertext.encoding, table, row.pair, known, chosen);
      setProblem(null);
      replaceRow(
        index,
        pair,
        `Replaced “${known}” with “${chosen}” in pair ${index + 1}, without the key.`,
      );
    } catch (error) {
      setProblem(messageOf(error));
    }
  }

  async function decryptBoth() {
    if (!ciphertext || !loaded) return;
    setProblem(null);
    try {
      if (!nBText.trim()) throw new Error('Type Bob’s private key nB to decrypt.');
      const nB = parseInteger(nBText, 'nB');
      if (nB < 1n) throw new Error('The private key must be at least 1.');
      const numbers = { p: ciphertext.curve.p, a: ciphertext.curve.a, b: ciphertext.curve.b };
      const original = await job.run({
        type: 'decrypt',
        curve: numbers,
        nB,
        pairs: ciphertext.pairs,
      });
      const changed = await job.run({
        type: 'decrypt',
        curve: numbers,
        nB,
        pairs: rows.map((row) => row.pair),
      });
      const before = readLeniently(
        ciphertext.encoding,
        original.map((entry) => entry.Pm),
        table,
      );
      const after = readLeniently(
        ciphertext.encoding,
        changed.map((entry) => entry.Pm),
        table,
      );
      const diff = diffText(before, after);
      setComparison({
        ...diff,
        same: before === after,
        keyMatches: pointsEqual(multiply(ciphertext.curve, nB, ciphertext.G), ciphertext.PB),
      });
    } catch (error) {
      setProblem(messageOf(error));
    }
  }

  const pairOptions = rows.map((_, index) => (
    <option key={index} value={String(index)}>
      Pair {index + 1}
    </option>
  ));
  const labels = ciphertext ? contentLabels(ciphertext.encoding) : null;

  return (
    <div className="space-y-5" data-testid="manipulate">
      <form onSubmit={load} noValidate className="space-y-3">
        <TextArea
          id="manipulate-source"
          label="Ciphertext to change (the one just encrypted, or paste one)"
          value={source}
          onChange={setSource}
          rows={4}
          mono
          testId="manipulate-source"
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="primary" data-testid="manipulate-load">
            Load the ciphertext
          </Button>
          {onGuidedLab && (
            <Button
              variant="ghost"
              icon="book"
              onClick={onGuidedLab}
              data-testid="manipulate-guided"
            >
              Guided example: PAY 10 → PAY 90
            </Button>
          )}
        </div>
      </form>

      {problem && (
        <Callout tone="danger" role="alert" data-testid="manipulate-problem">
          {problem}
        </Callout>
      )}

      {ciphertext && curve && labels && (
        <>
          <PairsTable curve={curve} rows={rows} onChange={change} testId="manipulate-pairs" />

          <div className="grid gap-5 lg:grid-cols-2">
            <section aria-labelledby="manipulate-replace-heading" className="space-y-3">
              <h3 id="manipulate-replace-heading" className="text-sm font-semibold text-ink">
                Replace known content (no key needed)
              </h3>
              <p className="text-note text-ink-soft" data-testid="manipulate-content-note">
                {contentNote(ciphertext.encoding)} The new C2 is C2 − M(known) + M(chosen).
              </p>
              <div className="grid gap-2 sm:grid-cols-[minmax(0,7rem)_minmax(0,1fr)_minmax(0,1fr)]">
                <SelectField
                  id="manipulate-swap-pair"
                  label="Pair"
                  value={swapIndex}
                  onChange={setSwapIndex}
                >
                  {pairOptions}
                </SelectField>
                <InputField
                  label={labels.known}
                  value={known}
                  onChange={setKnown}
                  testId="manipulate-known"
                />
                <InputField
                  label={labels.chosen}
                  value={chosen}
                  onChange={setChosen}
                  testId="manipulate-chosen"
                />
              </div>
              <Button
                onClick={replace}
                disabled={rows.length === 0}
                data-testid="manipulate-replace"
              >
                Replace
              </Button>
            </section>

            <section aria-labelledby="manipulate-shift-heading" className="space-y-3">
              <h3 id="manipulate-shift-heading" className="text-sm font-semibold text-ink">
                Add a point D to C2
              </h3>
              <p className="text-note text-ink-soft">
                C2′ = C2 + D, so Bob decrypts Pm + D instead of Pm.
              </p>
              <div className="grid gap-2 sm:grid-cols-[minmax(0,7rem)_minmax(0,1fr)]">
                <SelectField
                  id="manipulate-shift-pair"
                  label="Pair"
                  value={shiftIndex}
                  onChange={setShiftIndex}
                >
                  {pairOptions}
                </SelectField>
                <InputField
                  label="D, a point of the curve"
                  value={shiftD}
                  onChange={setShiftD}
                  placeholder={curve.p > 2n ** 32n ? '02… or 03…' : '(x, y)'}
                  testId="manipulate-d"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="ghost" onClick={randomD}>
                  Random D
                </Button>
                <Button
                  onClick={addD}
                  disabled={rows.length === 0 || shiftD.trim() === ''}
                  data-testid="manipulate-add-d"
                >
                  Add D
                </Button>
              </div>
            </section>
          </div>

          <div className="space-y-2">
            <TextArea
              id="manipulate-output"
              label="The changed ciphertext"
              value={changedBlock}
              readOnly
              rows={4}
              mono
              testId="manipulate-output"
            />
            <div className="flex flex-wrap gap-2">
              <CopyButton text={changedBlock} label="Copy" />
              <Button
                size="sm"
                icon="download"
                onClick={() =>
                  downloadText(changedBlock, 'oncurve-changed-ciphertext.txt', 'text/plain')
                }
              >
                Download
              </Button>
            </div>
            {log.length > 1 && (
              <ol
                className="list-decimal space-y-0.5 pl-5 text-note text-ink-soft"
                data-testid="manipulate-log"
              >
                {log.map((entry, index) => (
                  <li key={index}>{entry}</li>
                ))}
              </ol>
            )}
          </div>

          <section aria-labelledby="manipulate-decrypt-heading" className="space-y-3">
            <h3 id="manipulate-decrypt-heading" className="text-sm font-semibold text-ink">
              Decrypt the original and the changed ciphertext
            </h3>
            <div className="flex flex-wrap items-end gap-2">
              <InputField
                label="Key for decrypting both (nB)"
                value={nBText}
                onChange={setNBText}
                inputMode="numeric"
                className="w-56"
                testId="manipulate-key"
              />
              <Button
                variant="primary"
                onClick={() => void decryptBoth()}
                disabled={job.progress !== null}
                data-testid="manipulate-decrypt"
              >
                Decrypt both
              </Button>
            </div>
            {comparison && (
              <div className="space-y-2" data-testid="manipulate-comparison">
                {!comparison.keyMatches && (
                  <Callout tone="warning" title="This is not the key the message was encrypted for">
                    Both sides below are what this key gives, not the real message.
                  </Callout>
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-line bg-sunken p-3">
                    <p className="mb-1 text-note text-muted">Original</p>
                    <Marked segments={comparison.before} testId="manipulate-before" />
                  </div>
                  <div
                    className={`rounded-lg border p-3 ${comparison.same ? 'border-line bg-sunken' : 'border-danger bg-danger-soft/40'}`}
                  >
                    <p className="mb-1 text-note text-muted">After the changes</p>
                    <Marked segments={comparison.after} testId="manipulate-after" />
                  </div>
                </div>
                <p className="text-note text-ink-soft" data-testid="manipulate-verdict">
                  {comparison.same
                    ? 'Both decrypt to the same message.'
                    : 'The decryption gave no warning: EC ElGamal does not detect changes. Real systems add a signature (ECDSA) or authenticated encryption (as in ECIES).'}
                </p>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
