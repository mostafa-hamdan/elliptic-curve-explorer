/**
 * The tampering lab, shown in the Learn topic of the same name: Alice encrypts a short
 * message to Bob with EC ElGamal, and the visitor plays Eve, who sits between them without
 * Bob's private key.
 * Eve edits, shifts, swaps, drops, duplicates and forges ciphertext pairs, and exploits a
 * reused k; Bob's screen shows what he reads after each change. The lesson: ElGamal hides
 * the content but does nothing to stop changes. The attacks live in tamper.ts.
 */
import { useMemo, useState } from 'react';
import {
  encodeText,
  encryptPoints,
  publicKeyOf,
  randomK,
  type AffinePoint,
  type Point,
} from '@shared/ecc/index.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Callout } from '../../components/ui/Callout.tsx';
import { Card, CardHeader } from '../../components/ui/Card.tsx';
import { InputField } from '../../components/ui/InputField.tsx';
import { SelectField } from '../../components/ui/SelectField.tsx';
import { pointText } from '../../lib/format.ts';
import { PairsTable, rowsOf, type PairRow } from './PairsTable.tsx';
import { LAB_KEY, LAB_MESSAGE, LAB_SETTING_ID } from './examples.ts';
import { settingFor } from './setting.ts';
import {
  decryptPairs,
  readWithTable,
  recoverWithReusedK,
  sharesOneK,
  shiftPair,
  substitutePair,
  type CipherPair,
} from './tamper.ts';

/** The lab's fixed setting: the lecture curve E179(2, 7), whose table writes ASCII text. */
const SETTING = settingFor(LAB_SETTING_ID, { curve: null, P: undefined }, null)!;
const CURVE = SETTING.curve;
const TABLE = SETTING.table!;
const DOMAIN = { curve: CURVE, G: SETTING.G, n: SETTING.n };
/** Bob's private key in the lab (shown openly: this is a demonstration). */
const NB = LAB_KEY;
const PB = publicKeyOf(DOMAIN, NB);

/**
 * Encrypt text for Bob with his public key: anyone can do this, Eve included.
 *
 * @param text - the message.
 * @param oneK - true to use one k for every character (the mistake behind attack E5).
 * @throws EccError when the text has characters the table cannot write.
 */
function encryptText(text: string, oneK: boolean): CipherPair[] {
  const points = encodeText(CURVE, text, 'table', TABLE).points;
  const options = oneK ? { k: randomK(DOMAIN, PB) } : {};
  return encryptPoints(DOMAIN, PB, points, options).map(({ C1, C2 }) => ({ C1, C2 }));
}

/** The table point of one character, or null when the table cannot write it. */
function pointOfCharacter(character: string): AffinePoint | null {
  try {
    return encodeText(CURVE, character, 'table', TABLE).points[0] ?? null;
  } catch {
    return null;
  }
}

/** Bob's reading of a list of pairs. */
const bobReads = (rows: readonly PairRow[]) =>
  readWithTable(
    decryptPairs(
      CURVE,
      NB,
      rows.map((row) => row.pair),
    ),
    TABLE,
    'ascii',
  );

/** The whole lab. */
export function TamperLab() {
  const [message, setMessage] = useState(LAB_MESSAGE);
  const [sent, setSent] = useState<{ text: string; rows: PairRow[] } | null>(null);
  const [rows, setRows] = useState<PairRow[]>([]);
  const [log, setLog] = useState<string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);

  // Eve's tools.
  const [shiftIndex, setShiftIndex] = useState('0');
  const [shiftD, setShiftD] = useState('0');
  const [swapIndex, setSwapIndex] = useState('4');
  const [swapOld, setSwapOld] = useState('1');
  const [swapNew, setSwapNew] = useState('9');
  const [knownChar, setKnownChar] = useState('P');
  const [recovered, setRecovered] = useState<string | null>(null);
  const [forgery, setForgery] = useState('PAY 99');

  const reading = useMemo(() => bobReads(rows), [rows]);
  const oneK = sharesOneK(rows.map((row) => row.pair));

  /** Alice encrypts and sends; Eve's earlier changes are forgotten. */
  function send(sameK: boolean) {
    setProblem(null);
    setRecovered(null);
    try {
      const fresh = rowsOf(encryptText(message, sameK));
      setSent({ text: message, rows: fresh });
      setRows(fresh);
      setLog(
        sameK
          ? ['Alice encrypted every character with the same k (a mistake).']
          : ['Alice encrypted each character with its own random k.'],
      );
      if (message === 'PAY 10') {
        setSwapIndex('4');
        setSwapOld('1');
      }
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'That message cannot be encrypted.');
    }
  }

  /** Record what Eve did and show the new pairs. */
  function change(next: PairRow[], note: string) {
    setRows(next);
    setLog((current) => [...current, note]);
    setRecovered(null);
  }

  function replace(index: number, pair: CipherPair, note: string) {
    change(
      rows.map((row, position) => (position === index ? { ...row, pair, changed: true } : row)),
      note,
    );
  }

  function applyShift() {
    const index = Number(shiftIndex);
    const D = TABLE[Number(shiftD)] as Point;
    const row = rows[index];
    if (!row) return;
    replace(
      index,
      shiftPair(CURVE, row.pair, D),
      `Added D = ${pointText(D)} to C2 of pair ${index + 1}.`,
    );
  }

  function applySwap() {
    const index = Number(swapIndex);
    const row = rows[index];
    const oldPoint = pointOfCharacter(swapOld);
    const newPoint = pointOfCharacter(swapNew);
    if (!row || [...swapOld].length !== 1 || [...swapNew].length !== 1 || !oldPoint || !newPoint) {
      setProblem('Type one ASCII character in each box (letters, digits, punctuation or a space).');
      return;
    }
    setProblem(null);
    replace(
      index,
      substitutePair(CURVE, row.pair, oldPoint, newPoint),
      `Changed pair ${index + 1} from “${swapOld}” to “${swapNew}”: C2 − M(“${swapOld}”) + M(“${swapNew}”).`,
    );
  }

  function recover() {
    const known = pointOfCharacter(knownChar);
    if ([...knownChar].length !== 1 || !known) {
      setProblem('Type the one character Eve knows.');
      return;
    }
    setProblem(null);
    const points = recoverWithReusedK(
      CURVE,
      rows.map((row) => row.pair),
      0,
      known,
    );
    setRecovered(readWithTable(points, TABLE, 'ascii'));
    setLog((current) => [
      ...current,
      `Knowing the first character is “${knownChar}”, Eve found kPB = C2₁ − M(“${knownChar}”) and subtracted it from every C2.`,
    ]);
  }

  function forge() {
    setProblem(null);
    try {
      change(
        rowsOf(encryptText(forgery, false), true),
        `Threw the pairs away and encrypted “${forgery}” to Bob with his public key.`,
      );
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'That message cannot be encrypted.');
    }
  }

  const pairOptions = rows.map((_, index) => (
    <option key={index} value={String(index)}>
      Pair {index + 1}
    </option>
  ));
  const tampered = sent !== null && reading !== sent.text;

  return (
    <div className="space-y-5" data-testid="tamper-lab">
      <Callout tone="warning" title="The lesson" data-testid="tamper-lesson">
        EC ElGamal hides what a message says, but not whether it was changed. Without the private
        key, anyone on the way can alter, drop, repeat, reorder or replace the pairs, and Bob
        decrypts the result without any warning. Real systems add integrity: a digital signature
        such as ECDSA over the message, or authenticated encryption as in ECIES (an ECDH shared key
        with AES-GCM, whose tag rejects any change).
      </Callout>

      <Card as="section" aria-labelledby="lab-alice-heading" className="p-5">
        <CardHeader
          id="lab-alice-heading"
          title="1. Alice sends a message"
          description={`Curve ${SETTING.label}, G = ${pointText(SETTING.G)}. Bob's private key nB = ${NB} (shown here only for the lab), public key PB = ${pointText(PB)}. One character per point, from the curve's point table.`}
        />
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <InputField
            label="Alice's message"
            value={message}
            onChange={setMessage}
            maxLength={24}
            className="w-56"
            testId="lab-message"
          />
          <Button variant="primary" icon="send" onClick={() => send(false)} data-testid="lab-send">
            Encrypt and send
          </Button>
          <Button onClick={() => send(true)} data-testid="lab-send-one-k">
            Send with one k for every character
          </Button>
        </div>
        {problem && (
          <Callout tone="danger" role="alert" className="mt-3" data-testid="lab-problem">
            {problem}
          </Callout>
        )}
      </Card>

      {sent && (
        <>
          <Card as="section" aria-labelledby="lab-pairs-heading" className="p-5">
            <CardHeader
              id="lab-pairs-heading"
              title="2. What travels to Bob, and what he reads"
              description="Change the pairs with the buttons in each row or with Eve's tools below. Changed rows are marked."
              actions={
                <Button
                  variant="ghost"
                  icon="reset"
                  onClick={() => {
                    setRows(sent.rows);
                    setLog((current) => [...current, 'Undid every change.']);
                    setRecovered(null);
                  }}
                >
                  Undo Eve’s changes
                </Button>
              }
            />
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-line bg-sunken p-3">
                <p className="text-note text-muted">Alice sent</p>
                <p className="font-mono text-lg text-ink" data-testid="lab-sent">
                  {sent.text}
                </p>
              </div>
              <div
                className={`rounded-lg border p-3 ${tampered ? 'border-danger bg-danger-soft' : 'border-line bg-sunken'}`}
              >
                <p className="text-note text-muted">Bob decrypts with nB and reads</p>
                <p
                  className="font-mono text-lg whitespace-pre text-ink"
                  data-testid="lab-bob-reads"
                >
                  {reading === '' ? '(nothing)' : reading}
                </p>
              </div>
            </div>
            {tampered && (
              <p className="mt-2 text-note text-danger" data-testid="lab-no-warning">
                Nothing in the decryption tells Bob that this is not what Alice sent.
              </p>
            )}

            <div className="mt-4">
              <PairsTable
                curve={CURVE}
                rows={rows}
                onChange={change}
                extra={{ title: 'Bob reads', render: (row) => bobReads([row]) }}
                testId="lab-pairs"
              />
            </div>
          </Card>

          <Card as="section" aria-labelledby="lab-eve-heading" className="p-5">
            <CardHeader
              id="lab-eve-heading"
              title="3. Eve’s tools (no private key needed)"
              description="Each tool only adds or subtracts curve points, which anyone can do."
            />
            <div className="mt-4 grid gap-5 lg:grid-cols-2">
              <section aria-labelledby="lab-swap-heading" className="space-y-3">
                <h3 id="lab-swap-heading" className="text-sm font-semibold text-ink">
                  Change a character she knows
                </h3>
                <p className="text-note text-ink-soft">
                  If Eve knows a pair hides “1”, she can make it hide “9”: C2′ = C2 − M(“1”) +
                  M(“9”). Bob then decrypts M(“9”).
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <SelectField
                    id="lab-swap-pair"
                    label="Pair"
                    value={swapIndex}
                    onChange={setSwapIndex}
                  >
                    {pairOptions}
                  </SelectField>
                  <InputField
                    label="It hides"
                    value={swapOld}
                    onChange={setSwapOld}
                    maxLength={2}
                  />
                  <InputField label="Make it" value={swapNew} onChange={setSwapNew} maxLength={2} />
                </div>
                <Button onClick={applySwap} data-testid="lab-swap">
                  Change the character
                </Button>
              </section>

              <section aria-labelledby="lab-shift-heading" className="space-y-3">
                <h3 id="lab-shift-heading" className="text-sm font-semibold text-ink">
                  Add a point D to C2
                </h3>
                <p className="text-note text-ink-soft">
                  C2′ = C2 + D, so Bob decrypts Pm + D: a different character, or a point that is no
                  character at all (shown as �).
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <SelectField
                    id="lab-shift-pair"
                    label="Pair"
                    value={shiftIndex}
                    onChange={setShiftIndex}
                  >
                    {pairOptions}
                  </SelectField>
                  <SelectField id="lab-shift-d" label="D" value={shiftD} onChange={setShiftD}>
                    {TABLE.slice(0, 40).map((point, index) => (
                      <option key={index} value={String(index)}>
                        {pointText(point)}
                      </option>
                    ))}
                  </SelectField>
                </div>
                <Button onClick={applyShift} data-testid="lab-shift">
                  Add D
                </Button>
              </section>

              <section aria-labelledby="lab-k-heading" className="space-y-3">
                <h3 id="lab-k-heading" className="text-sm font-semibold text-ink">
                  Read everything when k was reused
                </h3>
                {oneK ? (
                  <>
                    <p className="text-note text-ink-soft" data-testid="lab-one-k">
                      Every C1 is the same, so Alice used one k, and every mask kPB is the same. One
                      known character gives the mask away: kPB = C2₁ − M₁, then Mᵢ = C2ᵢ − kPB.
                    </p>
                    <div className="flex flex-wrap items-end gap-2">
                      <InputField
                        label="Eve knows character 1 is"
                        value={knownChar}
                        onChange={setKnownChar}
                        maxLength={2}
                        className="w-44"
                      />
                      <Button onClick={recover} data-testid="lab-recover">
                        Recover the message
                      </Button>
                    </div>
                    {recovered !== null && (
                      <p className="font-mono text-ink" data-testid="lab-recovered">
                        Eve reads: <strong className="font-semibold">{recovered}</strong>
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-note text-ink-soft">
                    Each pair has its own C1 here, so this attack does not apply. Press{' '}
                    <strong className="font-semibold">Send with one k for every character</strong>{' '}
                    to see what goes wrong when k is reused.
                  </p>
                )}
              </section>

              <section aria-labelledby="lab-forge-heading" className="space-y-3">
                <h3 id="lab-forge-heading" className="text-sm font-semibold text-ink">
                  Send a message of her own
                </h3>
                <p className="text-note text-ink-soft">
                  Encrypting needs only Bob’s public key, so Eve can replace the whole message and
                  Bob cannot tell who wrote it.
                </p>
                <div className="flex flex-wrap items-end gap-2">
                  <InputField
                    label="Eve’s message"
                    value={forgery}
                    onChange={setForgery}
                    maxLength={24}
                    className="w-44"
                  />
                  <Button onClick={forge} data-testid="lab-forge">
                    Replace the message
                  </Button>
                </div>
              </section>
            </div>
          </Card>

          <Card as="section" aria-labelledby="lab-log-heading" className="p-5">
            <CardHeader id="lab-log-heading" title="What happened" />
            <ol
              className="mt-3 list-decimal space-y-1 pl-5 text-sm text-ink-soft"
              data-testid="lab-log"
            >
              {log.map((entry, index) => (
                <li key={index}>{entry}</li>
              ))}
            </ol>
          </Card>
        </>
      )}
    </div>
  );
}
