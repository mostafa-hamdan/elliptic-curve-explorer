/**
 * The Encrypt page: type text, encrypt it with EC ElGamal (the lecture's scheme) for Bob's
 * public key, get a ciphertext to copy or download, and decrypt it with his private key.
 * A compact bar holds the curve and Bob's keys; below it, four tabs: Encrypt, Manipulate,
 * Decrypt and Key exchange, each with its own address (/encrypt/manipulate and so on).
 * "Show the steps" adds the full working. A Learn topic can hand over a worked example to
 * load. Everything runs in this browser: keys, messages and decrypted text are never sent
 * to the server, saved in the history, or given to the assistant.
 */
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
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
import { Collapsible } from '../components/ui/Collapsible.tsx';
import { CopyButton } from '../components/ui/CopyButton.tsx';
import { Icon } from '../components/ui/Icon.tsx';
import { ProgressBar } from '../components/ui/ProgressBar.tsx';
import { SelectField } from '../components/ui/SelectField.tsx';
import { Switch } from '../components/ui/Switch.tsx';
import { TabPanel, Tabs, type TabItem } from '../components/ui/Tabs.tsx';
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
import { LAB_KEY, LAB_SETTING_ID, labCiphertext } from '../features/encrypt/examples.ts';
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
import { shortNumber } from '../lib/format.ts';
import { ENCRYPT_PATH } from '../lib/paths.ts';
import { usePageTitle } from '../lib/usePageTitle.ts';
import { NotFoundPage } from './NotFoundPage.tsx';

/** The four parts of the page, one tab each. */
type Part = 'encrypt' | 'manipulate' | 'decrypt' | 'key-exchange';

const PARTS: ReadonlyArray<TabItem<Part>> = [
  { id: 'encrypt', label: 'Encrypt', icon: 'lock' },
  { id: 'manipulate', label: 'Manipulate', icon: 'sliders' },
  { id: 'decrypt', label: 'Decrypt', icon: 'message' },
  { id: 'key-exchange', label: 'Key exchange', shortLabel: 'ECDH', icon: 'swap' },
];

/**
 * The part an address names: /encrypt is the Encrypt tab, /encrypt/manipulate the
 * Manipulate tab, and so on.
 *
 * @param tab - the last part of the address, if any.
 * @returns the part, or null for an address that names none.
 */
function partOf(tab: string | undefined): Part | null {
  if (tab === undefined) return 'encrypt';
  const part = PARTS.find((item) => item.id === tab && item.id !== 'encrypt');
  return part ? part.id : null;
}

/** The browser tab title of each part. */
const PAGE_TITLES: Record<Part, string> = {
  encrypt: 'Encrypt',
  manipulate: 'Manipulate · Encrypt',
  decrypt: 'Decrypt · Encrypt',
  'key-exchange': 'Key exchange · Encrypt',
};

/** The address of a part. */
const pathOf = (part: Part) => (part === 'encrypt' ? ENCRYPT_PATH : `${ENCRYPT_PATH}/${part}`);

/** A worked example a Learn topic asks the page to load. */
type Example = 'lecture' | 'pay-10';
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
  const explorer = useExplorer();
  const job = useCryptoJob();
  const { tab } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const part = partOf(tab);
  // The tab title names the part, so each tab is recognizable in the history.
  usePageTitle(part === null ? 'Page not found' : PAGE_TITLES[part]);

  // Off by default: the page is a working tool first; the steps are there when wanted.
  const [showSteps, setShowSteps] = useState(false);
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

  // The Manipulate tab starts afresh (with this block loaded) each time "Manipulate it"
  // is pressed; the version number is its key.
  const [manipulate, setManipulate] = useState({ block: '', version: 0 });

  /**
   * Show one part of the page. Its address changes too, so Back returns to the part before.
   * When the tabs have scrolled out of sight (after a long ciphertext), they come back
   * into view, so the new part is seen from its top.
   */
  function openPart(next: Part) {
    if (next !== part) navigate(pathOf(next));
    window.requestAnimationFrame(() => {
      const tabs = document.getElementById('encrypt-parts');
      if (tabs && tabs.getBoundingClientRect().top < 0) tabs.scrollIntoView({ block: 'start' });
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
    openPart('decrypt');
  }

  /** The lecture example, exactly: E67(2, 3), G = (2, 22), nB = 4, Pm = (24, 26), k = 2. */
  async function lectureExample() {
    const lecture = settingFor('lecture-e67-2-3', { curve: null, P: undefined }, null)!;
    setShowSteps(true);
    openPart('encrypt');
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

  /** The tampering lab's example: "PAY 10" encrypted for Bob, loaded into Manipulate. */
  function payTenExample() {
    setSettingId(LAB_SETTING_ID);
    setChosenG(null);
    setUseOtherKey(false);
    setNBText(LAB_KEY.toString());
    setEncryption(null);
    setManipulate((current) => ({ block: labCiphertext(), version: current.version + 1 }));
    openPart('manipulate');
  }

  // Load the example a Learn topic handed over, once: the address keeps no trace of it, so
  // reloading the page does not load it again.
  const handledExample = useRef<string | null>(null);
  useEffect(() => {
    const example = (location.state as { example?: Example } | null)?.example;
    if (!example || handledExample.current === location.key) return;
    handledExample.current = location.key;
    navigate(location.pathname, { replace: true, state: null });
    if (example === 'lecture') void lectureExample();
    else payTenExample();
    // The helpers above only set state; running again for the same visit is what the ref stops.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);

  function handleEncrypt(event: FormEvent) {
    event.preventDefault();
    void encrypt();
  }

  function handleDecrypt(event: FormEvent) {
    event.preventDefault();
    void decrypt();
  }

  if (part === null) return <NotFoundPage />;

  const busy = job.progress !== null;
  const exposed = encryption?.encrypted.some((entry) => entry.exposed) ?? false;

  return (
    <div className="space-y-5" data-testid="encrypt-page">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Encrypt and decrypt</h1>
          <p className="mt-1 max-w-prose text-muted">
            EC ElGamal, as in the lecture: Bob publishes PB = nB·G, Alice sends each message point
            Pm as {'{kG, Pm + kPB}'} with a fresh random k, and Bob decrypts with Pm = C2 − nB·C1.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Switch
            label="Show the steps"
            checked={showSteps}
            onChange={setShowSteps}
            testId="show-steps"
          />
          <Button icon="book" onClick={() => void lectureExample()} data-testid="lecture-example">
            Lecture example
          </Button>
        </div>
      </div>

      <p
        className="flex max-w-prose items-start gap-2 text-note text-ink-soft"
        data-testid="privacy-note"
      >
        <Icon name="shield" size={16} className="mt-0.5 shrink-0 text-primary" />
        <span>
          Everything stays in this browser: keys, messages and decrypted text are never sent to the
          server, saved in your history or given to the assistant. This is a teaching tool, not for
          real secrets.
        </span>
      </p>

      {/* ---------- The curve and Bob's keys, shared by every part ---------- */}
      <Card as="section" aria-labelledby="setting-heading" className="p-4 sm:p-5">
        <h2 id="setting-heading" className="text-base font-semibold text-ink">
          Curve and keys
        </h2>
        <div className="mt-3 grid items-start gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)]">
          <SelectField id="encrypt-curve" label="Curve" value={settingId} onChange={chooseSetting}>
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
                The Explorer’s current curve
              </option>
            </optgroup>
          </SelectField>
          {setting && !setting.fixedBase && setting.table && setting.table.length <= 2000 ? (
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
          ) : (
            <div className="min-w-0">
              <p className="mb-1.5 text-note font-medium text-ink-soft">Base point G</p>
              <p className="text-note text-muted">
                {setting === null
                  ? '—'
                  : setting.fixedBase
                    ? settingId.startsWith('lecture-')
                      ? 'Set by the lecture example.'
                      : 'Set by the standard that defines this curve.'
                    : settingId === EXPLORER_SETTING
                      ? 'The Explorer’s point P.'
                      : 'The first point of the curve.'}
              </p>
            </div>
          )}
          <div className="min-w-0 md:col-span-2 xl:col-span-1">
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
              <div className="flex items-end gap-2">
                <TextField
                  id="encrypt-nB"
                  label={
                    <>
                      Bob’s private key nB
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
          </div>
        </div>

        {setting === null ? (
          <Callout tone="warning" className="mt-4">
            The Explorer’s curve is not valid yet. Set it up on the Explorer page first.
          </Callout>
        ) : (
          <dl className="mt-4 grid gap-x-4 gap-y-1.5 rounded-lg bg-sunken px-3.5 py-3 text-note sm:grid-cols-[11rem_minmax(0,1fr)]">
            <dt className="text-muted">
              Base point G<Badge kind="public" />
            </dt>
            <dd className="m-0 font-mono wrap-anywhere text-ink" data-testid="encrypt-G">
              {pointToText(setting.curve, setting.G)}
            </dd>
            <dt className="text-muted">
              Order n of G<Badge kind="public" />
            </dt>
            <dd className="m-0 font-mono wrap-anywhere text-ink" data-testid="encrypt-n">
              {setting.n === null ? 'unknown' : shortNumber(setting.n, 30)}
            </dd>
            <dt className="text-muted">
              Public key PB = nB·G
              <Badge kind="public" />
            </dt>
            <dd className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1">
              {PB ? (
                <>
                  <span className="font-mono wrap-anywhere text-ink" data-testid="encrypt-PB">
                    {pointToText(setting.curve, PB)}
                  </span>
                  <CopyButton text={pointToText(setting.curve, PB)} label="Copy public key" />
                </>
              ) : (
                <span className="text-muted">
                  {useOtherKey
                    ? 'Paste their public key above.'
                    : 'Generate a private key, or type one, to get it.'}
                </span>
              )}
            </dd>
          </dl>
        )}

        {setting?.problem && (
          <Callout tone="danger" role="alert" className="mt-3">
            {setting.problem}
          </Callout>
        )}
        {setting?.warnings.map((warning) => (
          <Callout key={warning} tone="warning" className="mt-3" data-testid="setting-warning">
            {warning}
          </Callout>
        ))}
        {keyError && (
          <Callout tone="danger" role="alert" className="mt-3" data-testid="key-error">
            {keyError}
          </Callout>
        )}
        {keyWarning && (
          <Callout tone="warning" className="mt-3" data-testid="key-warning">
            {keyWarning}
          </Callout>
        )}

        <Collapsible title="More key options" className="mt-4" testId="key-options">
          {() => (
            <div className="space-y-3">
              <label className="flex cursor-pointer items-start gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={useOtherKey}
                  onChange={(event) => setUseOtherKey(event.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-primary"
                />
                I only have someone else’s public key (encrypt for them; I cannot decrypt)
              </label>
              {!useOtherKey && PB && setting && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <Button
                    size="sm"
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
                  <p className="text-note text-warning">
                    The file holds the private key in plain text. Keep it safe, or do not download
                    it at all.
                  </p>
                </div>
              )}
            </div>
          )}
        </Collapsible>
      </Card>

      {/* ---------- The four parts ---------- */}
      <div id="encrypt-parts" className="scroll-mt-20">
        <Tabs
          items={PARTS}
          active={part}
          onChange={openPart}
          idPrefix="encrypt"
          label="Parts of the page"
        />
      </div>

      {/* Every panel stays built while hidden, so work in one part survives a visit to another. */}
      <TabPanel idPrefix="encrypt" id="encrypt" active={part === 'encrypt'} keepMounted>
        <div className="space-y-5">
          <Card as="section" aria-labelledby="encrypt-heading" className="p-5">
            <CardHeader
              id="encrypt-heading"
              title="Encrypt a message"
              description="Alice encrypts for Bob’s public key PB above. Each message point gets its own random k."
            />
            <div className="mt-4 grid items-start gap-6 xl:grid-cols-2">
              <form onSubmit={handleEncrypt} noValidate className="min-w-0 space-y-4">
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

              <div className="min-w-0">
                {encryptError && (
                  <Callout tone="danger" role="alert" data-testid="encrypt-error">
                    {encryptError}
                  </Callout>
                )}
                {encryption ? (
                  <div className="space-y-3" data-testid="encrypt-result">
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
                        icon="sliders"
                        onClick={() => {
                          setManipulate((current) => ({
                            block: encryption.block,
                            version: current.version + 1,
                          }));
                          openPart('manipulate');
                        }}
                        data-testid="manipulate-this"
                      >
                        Manipulate it
                      </Button>
                    </div>
                  </div>
                ) : (
                  !encryptError && (
                    <p
                      className="rounded-lg border border-dashed border-line-strong px-4 py-8 text-center text-sm text-muted"
                      data-testid="encrypt-empty"
                    >
                      The ciphertext appears here, ready to copy, download, send to Bob or
                      manipulate.
                    </p>
                  )
                )}
              </div>
            </div>
          </Card>

          {showSteps && encryption && (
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
        </div>
      </TabPanel>

      <TabPanel idPrefix="encrypt" id="manipulate" active={part === 'manipulate'} keepMounted>
        <Card as="section" aria-labelledby="manipulate-heading" className="p-5">
          <CardHeader
            id="manipulate-heading"
            title="Manipulate a ciphertext"
            description="Change any ciphertext without the private key, then decrypt both versions to compare."
          />
          <div className="mt-4">
            <ManipulateTool
              key={manipulate.version}
              initialBlock={manipulate.block}
              keyText={useOtherKey ? '' : nBText}
              onGuidedLab={() => navigate('/learn/tampering-lab')}
            />
          </div>
        </Card>
      </TabPanel>

      <TabPanel idPrefix="encrypt" id="decrypt" active={part === 'decrypt'} keepMounted>
        <div className="space-y-5">
          <Card as="section" aria-labelledby="decrypt-heading" className="p-5">
            <CardHeader
              id="decrypt-heading"
              title="Decrypt"
              description="Bob pastes a ciphertext and uses his private key: Pm = C2 − nB·C1 for every pair."
            />
            <div className="mt-4 grid items-start gap-6 xl:grid-cols-2">
              <form onSubmit={handleDecrypt} noValidate className="min-w-0 space-y-4">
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

              <div className="min-w-0">
                {decryptError && (
                  <Callout tone="danger" role="alert" data-testid="decrypt-error">
                    {decryptError}
                  </Callout>
                )}
                {decryption ? (
                  <div className="space-y-3" data-testid="decrypt-result">
                    {!decryption.keyMatches && (
                      <Callout
                        tone="warning"
                        title="This is not the key the message was encrypted for"
                        data-testid="wrong-key"
                      >
                        nB·G is not the public key PB written in the ciphertext, so the result below
                        is not the message.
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
                ) : (
                  !decryptError && (
                    <p className="rounded-lg border border-dashed border-line-strong px-4 py-8 text-center text-sm text-muted">
                      The decrypted message appears here. “Send to Bob” on the Encrypt tab fills in
                      the ciphertext and the key.
                    </p>
                  )
                )}
              </div>
            </div>
          </Card>

          {showSteps && decryption && (
            <Card as="section" aria-labelledby="decrypt-steps-heading" className="p-5">
              <CardHeader id="decrypt-steps-heading" title="How Bob decrypted it" />
              <div className="mt-5">
                <DecryptionSteps result={decryption} />
              </div>
            </Card>
          )}
        </div>
      </TabPanel>

      <TabPanel idPrefix="encrypt" id="key-exchange" active={part === 'key-exchange'} keepMounted>
        <Card as="section" aria-labelledby="ecdh-heading" className="p-5">
          <CardHeader
            id="ecdh-heading"
            title="Key exchange (ECDH)"
            description="Agree on a shared secret point over an open channel, on the curve and base point above."
          />
          <div className="mt-4">
            {setting && !setting.problem ? (
              <KeyExchangeCard key={setting.id} setting={setting} />
            ) : (
              <p className="text-sm text-ink-soft">Choose a valid curve above first.</p>
            )}
          </div>
        </Card>
      </TabPanel>
    </div>
  );
}
