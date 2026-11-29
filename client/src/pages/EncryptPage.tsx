/**
 * The Encrypt page: type text, encrypt it with EC ElGamal (the lecture's scheme) for Bob's
 * public key, get a ciphertext to copy or download, and decrypt it with his private key.
 * Quick mode shows only what is needed; Learn mode lays it out as Bob and Alice with every
 * step. Everything runs in this browser: keys, messages and decrypted text are never sent
 * to the server, saved in the history, or given to the assistant.
 */
import { useMemo, useState, type FormEvent } from 'react';
import {
  decodeMessage,
  encodeText,
  formatCiphertext,
  isEccError,
  koblitzEncode,
  makePoint,
  multiply,
  parseCiphertext,
  parseInteger,
  pointsEqual,
  pointToText,
  publicKeyOf,
  publicKeyWarning,
  randomPrivateKey,
  scalarWarning,
  tableOrder,
  listPoints,
  textMethods,
  textToPoint,
  ALPHABET_NAME,
  MAX_MESSAGE_LENGTH,
  type AffinePoint,
  type MessageEncoding,
} from '@shared/ecc/index.ts';
import { Button } from '../components/ui/Button.tsx';
import { Callout } from '../components/ui/Callout.tsx';
import { Card, CardHeader } from '../components/ui/Card.tsx';
import { ChoiceGroup } from '../components/ui/ChoiceGroup.tsx';
import { CopyButton } from '../components/ui/CopyButton.tsx';
import { ProgressBar } from '../components/ui/ProgressBar.tsx';
import { SelectField } from '../components/ui/SelectField.tsx';
import { TextField } from '../components/ui/TextField.tsx';
import {
  Badge,
  DecryptionSteps,
  EncryptionSteps,
  type DecryptionResult,
  type EncryptionResult,
} from '../features/encrypt/EncryptSteps.tsx';
import { KeyExchangeCard } from '../features/encrypt/KeyExchangeCard.tsx';
import { ManipulateTool } from '../features/encrypt/ManipulateTool.tsx';
import { TamperLab } from '../features/encrypt/TamperLab.tsx';
import {
  DEFAULT_SETTING,
  EXPLORER_SETTING,
  SETTING_GROUPS,
  settingFor,
  TABLE_MAX_P,
  type EncryptSetting,
} from '../features/encrypt/setting.ts';
import { useCryptoJob } from '../features/encrypt/useCryptoJob.ts';
import { useExplorer } from '../features/explorer/ExplorerContext.tsx';
import { checkPoint } from '../features/explorer/validation.ts';
import { TextArea } from '../components/ui/TextArea.tsx';
import { downloadText } from '../lib/download.ts';
import { pointText, shortNumber } from '../lib/format.ts';
import { usePageTitle } from '../lib/usePageTitle.ts';

type Mode = 'quick' | 'learn' | 'lab';
type MessageKind = 'text' | 'point';
type PointKind = 'typed' | 'number';

/** Read a whole number from a box, or explain why it is not one. */
function readNumber(text: string, label: string): bigint {
  return parseInteger(text, label);
}

/** The message of any error, for a callout. */
function messageOf(error: unknown): string {
  if (isEccError(error)) return error.message;
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please check the values and try again.';
}

/** The Encrypt page. */
export function EncryptPage() {
  usePageTitle('Encrypt');
  const explorer = useExplorer();
  const job = useCryptoJob();

  const [mode, setMode] = useState<Mode>('quick');
  const [settingId, setSettingId] = useState(DEFAULT_SETTING);
  const [chosenG, setChosenG] = useState<AffinePoint | null>(null);

  // Bob's keys, or a public key received from someone else.
  const [nBText, setNBText] = useState('');
  const [useOtherKey, setUseOtherKey] = useState(false);
  const [otherKeyText, setOtherKeyText] = useState('');

  // Alice's message.
  const [messageKind, setMessageKind] = useState<MessageKind>('text');
  const [text, setText] = useState('');
  const [method, setMethod] = useState<'koblitz' | 'table' | null>(null);
  const [pointKind, setPointKind] = useState<PointKind>('typed');
  const [pmX, setPmX] = useState('');
  const [pmY, setPmY] = useState('');
  const [mText, setMText] = useState('');
  const [kForNumber, setKForNumber] = useState('10');
  const [fixedK, setFixedK] = useState(false);
  const [kText, setKText] = useState('');

  const [encryption, setEncryption] = useState<EncryptionResult | null>(null);
  const [encryptError, setEncryptError] = useState<string | null>(null);

  // Bob decrypting.
  const [cipherText, setCipherText] = useState('');
  const [decryptKeyText, setDecryptKeyText] = useState('');
  const [decryption, setDecryption] = useState<DecryptionResult | null>(null);
  const [decryptError, setDecryptError] = useState<string | null>(null);

  // The Manipulate card starts afresh (with this block loaded) each time "Manipulate it"
  // is pressed; the version number is its key.
  const [manipulate, setManipulate] = useState({ block: '', version: 0 });

  /** Scroll to a card and move the keyboard focus to its heading. */
  function jumpTo(headingId: string) {
    // After a state change the card may render a moment later, so wait one frame.
    window.requestAnimationFrame(() => {
      const heading = document.getElementById(headingId);
      if (!heading) return;
      heading.scrollIntoView({ behavior: 'smooth', block: 'start' });
      heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    });
  }

  const explorerP = checkPoint(explorer.curveCheck.curve, explorer.state.pointP, 'P').point;
  const setting = useMemo<EncryptSetting | null>(() => {
    try {
      return settingFor(settingId, { curve: explorer.curveCheck.curve, P: explorerP }, chosenG);
    } catch {
      return null;
    }
  }, [settingId, explorer.curveCheck.curve, explorerP, chosenG]);

  const methods = setting
    ? textMethods(setting.curve, setting.table === null ? null : setting.table.length)
    : { koblitz: null, table: null };
  // Small curves write one character per point; large ones use Koblitz. Either can be
  // picked when both work.
  const autoMethod = methods.table ? 'table' : methods.koblitz ? 'koblitz' : null;
  const activeMethod = method && methods[method] ? method : autoMethod;

  // Bob's key, checked as it is typed.
  let keyWarning: string | null = null;
  let keyError: string | null = null;
  let PB: AffinePoint | null = null;
  if (setting && !setting.problem) {
    try {
      if (useOtherKey) {
        if (otherKeyText.trim()) {
          const point = textToPoint(setting.curve, otherKeyText, 'The public key');
          keyWarning = publicKeyWarning(setting, point);
          PB = point as AffinePoint;
        }
      } else if (nBText.trim()) {
        const nB = readNumber(nBText, 'nB');
        const domain = { curve: setting.curve, G: setting.G, n: setting.n };
        keyWarning = scalarWarning(domain, nB, 'key');
        PB = publicKeyOf(domain, nB);
      }
    } catch (error) {
      keyError = messageOf(error);
      PB = null;
    }
  }

  // A k typed by hand, checked as it is typed. With the key known, the page can say exactly
  // whether this k sends the message unencrypted (kPB = O); otherwise it explains the risk.
  let kWarning: string | null = null;
  let kError: string | null = null;
  if (setting && fixedK && kText.trim()) {
    try {
      const k = readNumber(kText, 'k');
      const general = scalarWarning({ curve: setting.curve, G: setting.G, n: setting.n }, k, 'k');
      if (PB) {
        if (multiply(setting.curve, k, PB) === null) {
          kWarning = `With this key, kPB = O for k = ${k}, so C2 = Pm: the message point would be sent unencrypted. This happens because k is a multiple of the order of PB.`;
        }
      } else {
        kWarning = general;
      }
    } catch (error) {
      kError = messageOf(error);
    }
  }

  /** Change the curve: everything that belongs to the old one is cleared. */
  function chooseSetting(id: string) {
    setSettingId(id);
    setChosenG(null);
    setNBText('');
    setOtherKeyText('');
    setMethod(null);
    setEncryption(null);
    setEncryptError(null);
  }

  /** A fresh random private key. */
  function generateKey() {
    if (!setting || setting.problem) return;
    setUseOtherKey(false);
    setNBText(randomPrivateKey({ curve: setting.curve, G: setting.G, n: setting.n }).toString());
  }

  /**
   * Encrypt: turn the message into points, then encrypt each in the background.
   *
   * @param overrides - values to use instead of the boxes (for the lecture example, which
   *        fills the boxes and encrypts in the same click).
   */
  async function encrypt(overrides?: {
    setting: EncryptSetting;
    nB: bigint;
    Pm: AffinePoint;
    k: bigint;
  }) {
    setEncryptError(null);
    setEncryption(null);
    const active = overrides?.setting ?? setting;
    try {
      if (!active || active.problem) throw new Error(active?.problem ?? 'Choose a curve first.');
      const domain = { curve: active.curve, G: active.G, n: active.n };
      let nB: bigint | null = null;
      let key: AffinePoint;
      if (overrides) {
        nB = overrides.nB;
        key = publicKeyOf(domain, nB);
      } else if (useOtherKey) {
        if (!otherKeyText.trim()) throw new Error('Paste Bob’s public key first.');
        key = textToPoint(active.curve, otherKeyText, 'The public key') as AffinePoint;
        publicKeyWarning(domain, key);
      } else {
        if (!nBText.trim()) throw new Error('Generate or type Bob’s private key first.');
        nB = readNumber(nBText, 'nB');
        key = publicKeyOf(domain, nB);
      }

      // The message as points.
      let encoding: MessageEncoding;
      let points: AffinePoint[];
      let koblitz: EncryptionResult['koblitz'];
      let symbols: number[] | undefined;
      let messageText: string | null = null;
      if (overrides) {
        encoding = { method: 'point' };
        points = [overrides.Pm];
      } else if (messageKind === 'text') {
        if (!activeMethod) {
          throw new Error(
            'This curve is too small to write text: it needs at least 27 points other than O. Encrypt a single point instead.',
          );
        }
        const encoded = encodeText(active.curve, text, activeMethod, active.table);
        ({ encoding, points } = encoded);
        koblitz = encoded.koblitz;
        symbols = encoded.symbols;
        messageText = text;
      } else if (pointKind === 'typed') {
        const point = makePoint(
          active.curve,
          readNumber(pmX, 'x of Pm'),
          readNumber(pmY, 'y of Pm'),
        );
        encoding = { method: 'point' };
        points = [point];
      } else {
        const K = readNumber(kForNumber, 'K');
        const encoded = koblitzEncode(active.curve, readNumber(mText, 'm'), K);
        encoding = { method: 'number', K };
        points = [encoded.point];
        koblitz = [encoded];
      }

      const k = overrides?.k ?? (fixedK ? readNumber(kText, 'k') : undefined);
      if (k !== undefined) scalarWarning(domain, k, 'k');
      const encrypted = await job.run({
        type: 'encrypt',
        curve: { p: active.curve.p, a: active.curve.a, b: active.curve.b },
        G: active.G,
        n: active.n,
        PB: key,
        points,
        ...(k !== undefined ? { k } : {}),
      });
      const ciphertext = {
        curve: active.curve,
        G: active.G,
        n: active.n,
        PB: key,
        encoding,
        pairs: encrypted.map(({ C1, C2 }) => ({ C1, C2 })),
      };
      const result: EncryptionResult = {
        setting: active,
        nB,
        PB: key,
        encoding,
        points,
        text: messageText,
        ...(koblitz ? { koblitz } : {}),
        ...(symbols ? { symbols } : {}),
        encrypted,
        ciphertext,
        block: formatCiphertext(ciphertext),
        fixedK: k !== undefined,
      };
      setEncryption(result);
      return result;
    } catch (error) {
      setEncryptError(messageOf(error));
      return null;
    }
  }

  /** Decrypt the ciphertext in the box with the private key in the box. */
  async function decrypt(values?: { block: string; nB: string }) {
    setDecryptError(null);
    setDecryption(null);
    try {
      const block = values?.block ?? cipherText;
      const keyText = values?.nB ?? decryptKeyText;
      const ciphertext = parseCiphertext(block);
      if (!keyText.trim()) throw new Error('Type Bob’s private key nB to decrypt.');
      const nB = readNumber(keyText, 'nB');
      if (nB < 1n) throw new Error('The private key must be at least 1.');
      const keyMatches = pointsEqual(multiply(ciphertext.curve, nB, ciphertext.G), ciphertext.PB);
      const decrypted = await job.run({
        type: 'decrypt',
        curve: { p: ciphertext.curve.p, a: ciphertext.curve.a, b: ciphertext.curve.b },
        nB,
        pairs: ciphertext.pairs,
      });
      let message: string | null = null;
      let problem: string | null = null;
      try {
        let table: AffinePoint[] | null = null;
        if (ciphertext.encoding.method === 'table') {
          if (ciphertext.curve.p > TABLE_MAX_P) {
            throw new Error('This ciphertext uses the point table on a curve too large to list.');
          }
          table = tableOrder(listPoints(ciphertext.curve));
        }
        message = decodeMessage(
          ciphertext.encoding,
          decrypted.map((entry) => entry.Pm),
          table,
        );
      } catch (error) {
        problem = messageOf(error);
      }
      setDecryption({ ciphertext, nB, keyMatches, decrypted, message, problem });
    } catch (error) {
      setDecryptError(messageOf(error));
    }
  }

  /** Hand the ciphertext (and, as Bob is on this page, his key) to the decrypt form. */
  function sendToBob() {
    if (!encryption) return;
    setCipherText(encryption.block);
    if (encryption.nB !== null) setDecryptKeyText(encryption.nB.toString());
    setDecryption(null);
    setDecryptError(null);
  }

  /** The lecture example, exactly: E67(2, 3), G = (2, 22), nB = 4, Pm = (24, 26), k = 2. */
  async function lectureExample() {
    const lecture = settingFor('lecture-e67-2-3', { curve: null, P: undefined }, null)!;
    setMode('learn');
    setSettingId('lecture-e67-2-3');
    setChosenG(null);
    setUseOtherKey(false);
    setNBText('4');
    setMessageKind('point');
    setPointKind('typed');
    setPmX('24');
    setPmY('26');
    setFixedK(true);
    setKText('2');
    const result = await encrypt({
      setting: lecture,
      nB: 4n,
      Pm: { x: 24n, y: 26n },
      k: 2n,
    });
    if (result) {
      setCipherText(result.block);
      setDecryptKeyText('4');
      await decrypt({ block: result.block, nB: '4' });
    }
  }

  function handleEncrypt(event: FormEvent) {
    event.preventDefault();
    void encrypt();
  }

  function handleDecrypt(event: FormEvent) {
    event.preventDefault();
    void decrypt();
  }

  const busy = job.progress !== null;
  const learn = mode === 'learn';
  const exposed = encryption?.encrypted.some((entry) => entry.exposed) ?? false;

  return (
    <div className="space-y-5" data-testid="encrypt-page">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Encrypt and decrypt</h1>
        <p className="mt-1 max-w-3xl text-muted">
          EC ElGamal, as in the lecture: Bob has a private key nB and a public key PB = nB·G. Alice
          encrypts each message point Pm with a fresh random k as {'{kG, Pm + kPB}'}, and Bob
          decrypts with Pm = C2 − nB·C1.
        </p>
      </div>

      <Callout tone="info" title="Everything stays in this browser" data-testid="privacy-note">
        Keys, messages and decrypted text are computed here and never sent to the server, saved in
        your history or given to the assistant. This is a teaching tool: do not use it for real
        secrets.
      </Callout>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <ChoiceGroup<Mode>
          legend="Mode"
          value={mode}
          onChange={setMode}
          options={[
            { id: 'quick', label: 'Tool' },
            { id: 'learn', label: 'Learn' },
            { id: 'lab', label: 'Guided lab' },
          ]}
          testId="encrypt-mode"
        />
        <Button icon="book" onClick={() => void lectureExample()} data-testid="lecture-example">
          Lecture example
        </Button>
      </div>

      {/* The three jobs of the page, each one click away. */}
      {mode !== 'lab' && (
        <nav aria-label="Jump to" className="flex flex-wrap gap-2" data-testid="encrypt-jump">
          {(
            [
              ['encrypt-heading', 'Encrypt'],
              ['manipulate-heading', 'Manipulate'],
              ['decrypt-heading', 'Decrypt'],
              ['ecdh-heading', 'Key exchange'],
            ] as const
          ).map(([target, label]) => (
            <Button
              key={target}
              size="sm"
              aria-label={`Jump to ${label}`}
              onClick={() => jumpTo(target)}
            >
              {label}
            </Button>
          ))}
        </nav>
      )}

      {mode === 'lab' ? (
        <TamperLab />
      ) : (
        <>
          {/* ---------- The public setting ---------- */}
          <Card as="section" aria-labelledby="setting-heading" className="p-5">
            <CardHeader
              id="setting-heading"
              title="1. Curve and base point"
              description="Public: both sides agree on the curve, the base point G and its order n."
            />
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <SelectField
                id="encrypt-curve"
                label="Curve"
                value={settingId}
                onChange={chooseSetting}
              >
                {SETTING_GROUPS.map((group) => (
                  <optgroup key={group.label} label={group.label}>
                    {group.choices.map((choice) => (
                      <option key={choice.id} value={choice.id}>
                        {choice.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
                <optgroup label="Your own">
                  <option value={EXPLORER_SETTING} disabled={explorer.curveCheck.curve === null}>
                    The Explorer's current curve
                  </option>
                </optgroup>
              </SelectField>
              {setting && !setting.fixedBase && setting.table && setting.table.length <= 2000 && (
                <SelectField
                  id="encrypt-base"
                  label="Base point G"
                  value={`${setting.G.x},${setting.G.y}`}
                  onChange={(value) => {
                    const [x, y] = value.split(',');
                    setChosenG({ x: BigInt(x!), y: BigInt(y!) });
                    setNBText('');
                    setEncryption(null);
                  }}
                >
                  {setting.table.map((point) => (
                    <option key={`${point.x},${point.y}`} value={`${point.x},${point.y}`}>
                      ({point.x.toString()}, {point.y.toString()})
                    </option>
                  ))}
                </SelectField>
              )}
            </div>
            {setting === null ? (
              <Callout tone="warning" className="mt-4">
                The Explorer's curve is not valid yet. Set it up on the Explorer page first.
              </Callout>
            ) : (
              <div className="mt-4 space-y-3">
                <dl className="grid gap-2 text-sm sm:grid-cols-[8rem_minmax(0,1fr)]">
                  <dt className="text-muted">Base point G</dt>
                  <dd
                    className="m-0 font-mono text-note wrap-anywhere text-ink"
                    data-testid="encrypt-G"
                  >
                    {pointText(setting.G)}
                    <Badge kind="public" />
                  </dd>
                  <dt className="text-muted">Order n of G</dt>
                  <dd
                    className="m-0 font-mono text-note wrap-anywhere text-ink"
                    data-testid="encrypt-n"
                  >
                    {setting.n === null ? 'unknown' : shortNumber(setting.n, 30)}
                    <Badge kind="public" />
                  </dd>
                </dl>
                {setting.problem && (
                  <Callout tone="danger" role="alert">
                    {setting.problem}
                  </Callout>
                )}
                {setting.warnings.map((warning) => (
                  <Callout key={warning} tone="warning" data-testid="setting-warning">
                    {warning}
                  </Callout>
                ))}
              </div>
            )}
          </Card>

          <div className="grid items-start gap-5 xl:grid-cols-2">
            {/* ---------- Bob's keys ---------- */}
            <Card as="section" aria-labelledby="keys-heading" className="p-5">
              <CardHeader
                id="keys-heading"
                title={learn ? '2. Bob makes his keys' : '2. Keys'}
                description="The private key nB stays with Bob; the public key PB = nB·G is given to anyone who wants to write to him."
              />
              <div className="mt-4 space-y-4">
                <label className="flex cursor-pointer items-start gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={useOtherKey}
                    onChange={(event) => setUseOtherKey(event.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-primary"
                  />
                  I only have someone else's public key (encrypt for them; I cannot decrypt)
                </label>
                {useOtherKey ? (
                  <TextArea
                    id="encrypt-other-key"
                    label="Their public key PB"
                    value={otherKeyText}
                    onChange={setOtherKeyText}
                    rows={2}
                    mono
                    hint="As written on this page: (x,y) on small curves, 02… or 03… on large ones."
                  />
                ) : (
                  <div className="flex flex-wrap items-end gap-2">
                    <TextField
                      id="encrypt-nB"
                      label={
                        <>
                          Bob's private key nB
                          <Badge kind="secret" />
                        </>
                      }
                      value={nBText}
                      onChange={setNBText}
                      placeholder={
                        setting?.n ? `1 to ${shortNumber(setting.n - 1n)}` : 'a whole number'
                      }
                      className="min-w-0 flex-1"
                    />
                    <Button
                      icon="sparkle"
                      onClick={generateKey}
                      disabled={!setting || Boolean(setting.problem)}
                    >
                      Generate
                    </Button>
                  </div>
                )}
                {keyError && (
                  <Callout tone="danger" role="alert" data-testid="key-error">
                    {keyError}
                  </Callout>
                )}
                {keyWarning && (
                  <Callout tone="warning" data-testid="key-warning">
                    {keyWarning}
                  </Callout>
                )}
                {PB && setting && (
                  <div className="space-y-2 rounded-lg bg-sunken p-3">
                    <p className="text-note text-muted">
                      Public key PB = nB·G
                      <Badge kind="public" />
                    </p>
                    <p
                      className="font-mono text-note wrap-anywhere text-ink"
                      data-testid="encrypt-PB"
                    >
                      {pointToText(setting.curve, PB)}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <CopyButton text={pointToText(setting.curve, PB)} label="Copy public key" />
                      {!useOtherKey && (
                        <Button
                          size="sm"
                          variant="ghost"
                          icon="download"
                          onClick={() =>
                            downloadText(
                              [
                                'OnCurve private key: KEEP THIS SECRET. Anyone with it can read messages sent to this key.',
                                `curve: ${setting.label}`,
                                `G: ${pointToText(setting.curve, setting.G)}`,
                                `public key PB: ${pointToText(setting.curve, PB)}`,
                                `private key nB: ${nBText.trim()}`,
                                '',
                              ].join('\n'),
                              'oncurve-private-key.txt',
                              'text/plain',
                            )
                          }
                        >
                          Download private key
                        </Button>
                      )}
                    </div>
                    {!useOtherKey && (
                      <p className="text-note text-warning">
                        The downloaded file holds the private key in plain text. Keep it safe, or do
                        not download it at all.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </Card>

            {/* ---------- Alice encrypts ---------- */}
            <Card as="section" aria-labelledby="encrypt-heading" className="p-5">
              <CardHeader
                id="encrypt-heading"
                title={learn ? '3. Alice encrypts a message for Bob' : '3. Encrypt'}
                description="Each message point gets its own random k."
              />
              <form onSubmit={handleEncrypt} noValidate className="mt-4 space-y-4">
                <ChoiceGroup<MessageKind>
                  legend="Message"
                  value={messageKind}
                  onChange={setMessageKind}
                  options={[
                    { id: 'text', label: 'Text' },
                    { id: 'point', label: 'One point' },
                  ]}
                  testId="message-kind"
                />
                {messageKind === 'text' ? (
                  <>
                    <TextArea
                      id="encrypt-text"
                      label="Message"
                      value={text}
                      onChange={setText}
                      rows={4}
                      maxLength={MAX_MESSAGE_LENGTH}
                      hint={`${[...text].length} / ${MAX_MESSAGE_LENGTH} characters`}
                    />
                    {methods.koblitz && methods.table && (
                      <ChoiceGroup<'koblitz' | 'table'>
                        legend="Encoding"
                        value={activeMethod ?? 'table'}
                        onChange={setMethod}
                        options={[
                          { id: 'table', label: 'Point table' },
                          { id: 'koblitz', label: 'Koblitz' },
                        ]}
                      />
                    )}
                    <p className="text-note text-muted" data-testid="encoding-note">
                      {activeMethod === 'table' && methods.table
                        ? `Point table: one character per point. This curve can write ${ALPHABET_NAME[methods.table]}.`
                        : activeMethod === 'koblitz' && methods.koblitz
                          ? `Koblitz encoding with K = ${methods.koblitz.K}: up to ${methods.koblitz.chunk} bytes of text per point.`
                          : 'This curve is too small to write text (it needs at least 27 points other than O). Encrypt a single point instead.'}
                    </p>
                  </>
                ) : (
                  <>
                    <ChoiceGroup<PointKind>
                      legend="The point"
                      value={pointKind}
                      onChange={setPointKind}
                      options={[
                        { id: 'typed', label: 'Type Pm' },
                        { id: 'number', label: 'A number m (Koblitz)' },
                      ]}
                    />
                    {pointKind === 'typed' ? (
                      <div className="grid grid-cols-2 gap-3">
                        <TextField
                          id="encrypt-pm-x"
                          label="x of Pm"
                          value={pmX}
                          onChange={setPmX}
                        />
                        <TextField
                          id="encrypt-pm-y"
                          label="y of Pm"
                          value={pmY}
                          onChange={setPmY}
                        />
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-3">
                        <TextField id="encrypt-m" label="m" value={mText} onChange={setMText} />
                        <TextField
                          id="encrypt-K"
                          label="K (tries)"
                          value={kForNumber}
                          onChange={setKForNumber}
                          hint="(m + 1)·K must stay below p."
                        />
                      </div>
                    )}
                  </>
                )}

                <label className="flex cursor-pointer items-start gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={fixedK}
                    onChange={(event) => setFixedK(event.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-primary"
                  />
                  Choose k myself, to reproduce a class example (the same k for every point)
                </label>
                {fixedK && (
                  <>
                    <TextField id="encrypt-k" label="k" value={kText} onChange={setKText} />
                    <Callout tone="warning">
                      Reusing one k is insecure: whoever learns one message point can work out kPB
                      and read all the others. Leave this off for real use.
                    </Callout>
                    {kError && (
                      <Callout tone="danger" role="alert">
                        {kError}
                      </Callout>
                    )}
                    {kWarning && (
                      <Callout tone="warning" data-testid="k-warning">
                        {kWarning}
                      </Callout>
                    )}
                  </>
                )}

                <Button type="submit" variant="primary" icon="lock" disabled={busy}>
                  Encrypt
                </Button>
                {busy && job.progress !== null && (
                  <ProgressBar value={job.progress} label="Encrypting in the background" />
                )}
              </form>

              {encryptError && (
                <Callout tone="danger" role="alert" className="mt-4" data-testid="encrypt-error">
                  {encryptError}
                </Callout>
              )}
              {encryption && (
                <div className="mt-5 space-y-3" data-testid="encrypt-result">
                  {exposed && (
                    <Callout tone="danger" title="Sent unencrypted" data-testid="exposed-warning">
                      For at least one point kPB = O, so C2 = Pm: that part of the message is
                      readable by anyone. This happens only with a k or a key that shares a factor
                      with n.
                    </Callout>
                  )}
                  <TextArea
                    id="ciphertext-out"
                    label={`Ciphertext: ${encryption.encrypted.length} ${encryption.encrypted.length === 1 ? 'pair' : 'pairs'} {C1, C2}`}
                    value={encryption.block}
                    readOnly
                    rows={Math.min(10, 7 + encryption.encrypted.length)}
                    mono
                    testId="ciphertext"
                  />
                  <div className="flex flex-wrap gap-2">
                    <CopyButton text={encryption.block} label="Copy ciphertext" />
                    <Button
                      size="sm"
                      variant="ghost"
                      icon="download"
                      onClick={() =>
                        downloadText(encryption.block, 'oncurve-ciphertext.txt', 'text/plain')
                      }
                    >
                      Download
                    </Button>
                    <Button size="sm" icon="send" onClick={sendToBob} data-testid="send-to-bob">
                      Send to Bob
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => {
                        setManipulate((current) => ({
                          block: encryption.block,
                          version: current.version + 1,
                        }));
                        jumpTo('manipulate-heading');
                      }}
                      data-testid="manipulate-this"
                    >
                      Manipulate it
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          </div>

          {learn && encryption && (
            <Card as="section" aria-labelledby="encrypt-steps-heading" className="p-5">
              <CardHeader
                id="encrypt-steps-heading"
                title="How Alice encrypted it"
                description="Open any line to see its working, as in the Explorer."
              />
              <div className="mt-5">
                <EncryptionSteps result={encryption} />
              </div>
            </Card>
          )}

          {/* ---------- Anyone changes the ciphertext ---------- */}
          <Card as="section" aria-labelledby="manipulate-heading" className="p-5">
            <CardHeader
              id="manipulate-heading"
              title={learn ? '4. Eve changes the ciphertext' : '4. Manipulate'}
              description="Change any ciphertext without the private key, then decrypt both versions to compare."
            />
            <div className="mt-4">
              <ManipulateTool
                key={manipulate.version}
                initialBlock={manipulate.block}
                keyText={useOtherKey ? '' : nBText}
                onGuidedLab={() => setMode('lab')}
              />
            </div>
          </Card>

          {/* ---------- Bob decrypts ---------- */}
          <Card as="section" aria-labelledby="decrypt-heading" className="p-5">
            <CardHeader
              id="decrypt-heading"
              title={learn ? '5. Bob decrypts' : '5. Decrypt'}
              description="Paste a ciphertext and the matching private key."
            />
            <form onSubmit={handleDecrypt} noValidate className="mt-4 space-y-4">
              <TextArea
                id="ciphertext-in"
                label="Ciphertext"
                value={cipherText}
                onChange={setCipherText}
                rows={6}
                mono
                testId="ciphertext-in"
              />
              <TextField
                id="decrypt-nB"
                label={
                  <>
                    Private key nB
                    <Badge kind="secret" />
                  </>
                }
                value={decryptKeyText}
                onChange={setDecryptKeyText}
              />
              <Button type="submit" variant="primary" icon="lock" disabled={busy}>
                Decrypt
              </Button>
            </form>
            {decryptError && (
              <Callout tone="danger" role="alert" className="mt-4" data-testid="decrypt-error">
                {decryptError}
              </Callout>
            )}
            {decryption && (
              <div className="mt-5 space-y-3" data-testid="decrypt-result">
                {!decryption.keyMatches && (
                  <Callout
                    tone="warning"
                    title="This is not the key the message was encrypted for"
                    data-testid="wrong-key"
                  >
                    nB·G is not the public key PB written in the ciphertext, so the result below is
                    not the message.
                  </Callout>
                )}
                {decryption.message !== null ? (
                  <div className="rounded-lg border border-success/30 bg-success-soft p-3">
                    <p className="text-note text-muted">Decrypted message</p>
                    <p
                      className="mt-1 font-mono wrap-anywhere whitespace-pre-wrap text-ink"
                      data-testid="decrypted-text"
                    >
                      {decryption.message}
                    </p>
                  </div>
                ) : (
                  <Callout tone="danger" title="Not readable" data-testid="decode-problem">
                    {decryption.problem}
                  </Callout>
                )}
              </div>
            )}
          </Card>

          {learn && decryption && (
            <Card as="section" aria-labelledby="decrypt-steps-heading" className="p-5">
              <CardHeader id="decrypt-steps-heading" title="How Bob decrypted it" />
              <div className="mt-5">
                <DecryptionSteps result={decryption} />
              </div>
            </Card>
          )}

          {/* ---------- Key exchange ---------- */}
          <Card as="section" aria-labelledby="ecdh-heading" className="p-5">
            <CardHeader
              id="ecdh-heading"
              title="6. Key exchange (ECDH)"
              description="Agree on a shared secret point over an open channel, on the same curve and base point."
            />
            <div className="mt-4">
              {setting && !setting.problem ? (
                <KeyExchangeCard key={setting.id} setting={setting} />
              ) : (
                <p className="text-sm text-ink-soft">Choose a valid curve in card 1 first.</p>
              )}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
