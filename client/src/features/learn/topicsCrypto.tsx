/**
 * The Learn topics about cryptography: why kP is hard to reverse (the discrete logarithm),
 * key exchange (ECDH), encryption with EC ElGamal, the tampering lab, and ECC in real life.
 * Every worked example is computed by the engine when the page loads, never typed in by
 * hand.
 */
import {
  createCurve,
  decryptPoint,
  discreteLog,
  encryptPoint,
  findPreset,
  koblitzEncode,
  multiply,
  publicKeyOf,
  type AffinePoint,
} from '@shared/ecc/index.ts';
import { plain, pointText } from '../../lib/format.ts';
import { TamperLab } from '../encrypt/TamperLab.tsx';
import { describeDuration } from '../multiply/BackwardsPanel.tsx';
import { Formula, Sub, Table, Working } from './blocks.tsx';
import type { LearnTopic } from './types.ts';

/* ---------- Worked examples, computed once by the engine ---------- */

// The lecture's discrete logarithm example: on E23(9, 17), Q = (4, 5) is kP for P = (16, 5).
const E23B = createCurve(23n, 9n, 17n);
const P_DLOG: AffinePoint = { x: 16n, y: 5n };
const Q_DLOG: AffinePoint = { x: 4n, y: 5n };
const DLOG = discreteLog(E23B, P_DLOG, Q_DLOG, 1000);
const DLOG_K = DLOG.k ?? 0n;
const DLOG_ROWS = Array.from({ length: Number(DLOG_K) }, (_, index) =>
  multiply(E23B, BigInt(index + 1), P_DLOG),
);
// How long trying takes on a 256-bit curve at a billion tries a second: all 2²⁵⁶ multiples
// by brute force, or about √n = 2¹²⁸ steps with the best known methods.
const TRIES_PER_MS = 1e6;
/** A duration as the Explorer words it, with "10^60" written as 10⁶⁰. */
const inYears = (ms: number) =>
  describeDuration(ms).replace(
    /10\^(\d+)/,
    (_, power: string) => '10' + [...power].map((digit) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(digit)]).join(''),
  );
const BRUTE_FORCE = inYears(2 ** 256 / TRIES_PER_MS);
const BEST_KNOWN = inYears(2 ** 128 / TRIES_PER_MS);

// Key exchange on E17(2, 2) with G = (5, 1).
const E17 = createCurve(17n, 2n, 2n);
const G17: AffinePoint = { x: 5n, y: 1n };
const ORDER_17 = 19n;
const ALICE = 3n;
const BOB = 7n;
const ALICE_PUBLIC = multiply(E17, ALICE, G17);
const BOB_PUBLIC = multiply(E17, BOB, G17);
const SHARED_A = multiply(E17, ALICE, BOB_PUBLIC);
const SHARED_B = multiply(E17, BOB, ALICE_PUBLIC);

// The lecture's EC ElGamal example: E67(2, 3), G = (2, 22) of order 14, nB = 4, Pm = (24, 26), k = 2.
const E67 = createCurve(67n, 2n, 3n);
const G67: AffinePoint = { x: 2n, y: 22n };
const N67 = 14n;
const NB67 = 4n;
const PM67: AffinePoint = { x: 24n, y: 26n };
const K67 = 2n;
const DOMAIN67 = { curve: E67, G: G67, n: N67 };
const PB67 = publicKeyOf(DOMAIN67, NB67);
const ENCRYPTED67 = encryptPoint(DOMAIN67, PB67, PM67, K67);
const DECRYPTED67 = decryptPoint(E67, NB67, ENCRYPTED67.C1, ENCRYPTED67.C2);

// Koblitz's lecture example: m = 5 with K = 10 on E179(2, 7).
const M_KOBLITZ = 5n;
const K_KOBLITZ = 10n;
const KOBLITZ = koblitzEncode(createCurve(179n, 2n, 7n), M_KOBLITZ, K_KOBLITZ);

const SECP = findPreset('secp256k1');
const P256 = findPreset('p256');

/* ---------- The topics ---------- */

export const CRYPTO_TOPICS: readonly LearnTopic[] = [
  {
    slug: 'hard-to-reverse',
    title: 'Why it is hard to reverse',
    short: 'Hard to reverse',
    group: 'Cryptography',
    summary:
      'Computing Q = kP is fast. Finding k from P and Q, the discrete logarithm, means trying multiples one by one, which no computer can finish on a 256-bit curve.',
    tryIt: {
      kind: 'explorer',
      preset: 'lecture-e23-9-17',
      tab: 'multiply',
      anchor: 'backwards',
      note: 'Opens E23(9, 17) on the Multiply tab at “Going backwards”: find k by trying, then race double-and-add against repeated addition in your browser.',
      button: 'Open Find k',
    },
    body: () => (
      <>
        <p>
          Scalar multiplication goes one way easily: given k and P, double-and-add finds Q = kP in a
          few hundred steps. The other way is the problem cryptography rests on:
        </p>
        <Formula>Given P and Q = kP, find k.</Formula>
        <p>
          This is the elliptic curve discrete logarithm problem (ECDLP). On a curve chosen with
          care, nobody knows a method much better than trying.
        </p>

        <Sub>Finding k by trying</Sub>
        <p>
          The lecture example: on E23(9, 17), P = {pointText(P_DLOG)} and Q = {pointText(Q_DLOG)}.
          Work out P, 2P, 3P, … until one of them equals Q:
        </p>
        <Table
          caption="Multiples of P on E23(9, 17) until one equals Q"
          headers={['k', 'kP', 'Equal to Q?']}
          rows={DLOG_ROWS.map((point, index) => [
            String(index + 1),
            pointText(point),
            index === DLOG_ROWS.length - 1 ? 'yes' : 'no',
          ])}
          highlight={DLOG_ROWS.length - 1}
          testId="dlog-table"
        />
        <p>
          So k = {plain(DLOG_K)}, found after {DLOG.tries} tries. On a classroom curve the search
          ends at once, because P has only a few dozen multiples.
        </p>

        <Sub>Why trying does not scale</Sub>
        <p>
          The number of tries grows with the order of P, which on the curves used in practice is
          about as large as p. On a 256-bit curve P has about 2²⁵⁶ ≈ 10⁷⁷ multiples. At a billion
          tries a second:
        </p>
        <Working
          rows={[
            ['Trying every k', BRUTE_FORCE],
            ['Best known methods', `about √n ≈ 2¹²⁸ steps: ${BEST_KNOWN}`],
          ]}
        />
        <p>
          The best known methods (baby-step giant-step and Pollard’s rho) need about √n steps
          instead of n, which is why a 256-bit curve is said to give 128-bit security. Either way
          the universe is about 10¹⁰ years old.
        </p>

        <Sub>The forward direction stays fast</Sub>
        <p>
          For the same 256-bit k, double-and-add needs at most 256 doublings and 256 additions. So
          the person who knows k computes kP in a moment, while someone who only sees kP cannot get
          k back. That gap is the one-way street behind every scheme in the next topics: a private
          key is a number k, and the public key kG can be shown to everyone.
        </p>
        <p>
          The Explorer’s Multiply tab measures both ways of computing kP in your browser,
          double-and-add against adding P again and again, and runs the search for k on any curve
          small enough to list.
        </p>
      </>
    ),
  },
  {
    slug: 'key-exchange',
    title: 'Key exchange (ECDH)',
    short: 'Key exchange (ECDH)',
    group: 'Cryptography',
    summary:
      'Two people who have never met agree on a secret point over an open line. Each keeps one number to themselves; a listener would have to solve the discrete logarithm.',
    tryIt: {
      kind: 'link',
      to: '/encrypt/key-exchange',
      note: 'Opens the key exchange on the Encrypt page: pick the two secrets and see Alice and Bob reach the same point.',
      button: 'Open Key exchange',
    },
    body: () => (
      <>
        <p>
          Alice and Bob agree in public on a curve and a base point G. Each picks a secret number,
          sends their secret times G, and multiplies the point they receive by their own secret.
          Here it is on E17(2, 2) with G = {pointText(G17)}:
        </p>
        <Table
          caption="Key exchange on E17(2, 2) with G = (5, 1)"
          headers={['Step', 'Alice', 'Bob']}
          rows={[
            [
              'Agree on the curve E17(2, 2) and G',
              `G = ${pointText(G17)}`,
              `G = ${pointText(G17)}`,
            ],
            ['Pick a secret number', `a = ${plain(ALICE)}`, `b = ${plain(BOB)}`],
            [
              'Send the public point',
              `A = aG = ${pointText(ALICE_PUBLIC)}`,
              `B = bG = ${pointText(BOB_PUBLIC)}`,
            ],
            [
              'Compute the shared secret',
              `aB = ${pointText(SHARED_A)}`,
              `bA = ${pointText(SHARED_B)}`,
            ],
          ]}
          highlight={3}
          testId="ecdh-example"
        />
        <p>Both arrive at the same point, because</p>
        <Formula>aB = a(bG) = (ab)G = b(aG) = bA</Formula>

        <Sub>What a listener sees</Sub>
        <p>
          Someone on the line sees G, A and B, but not a or b. To get the shared point they would
          need a from A = aG, which is the discrete logarithm of the previous topic. On this toy
          curve they could try all {plain(ORDER_17)} multiples; on a 256-bit curve there are about
          10⁷⁷.
        </p>

        <Sub>Where it is used</Sub>
        <p>
          Almost every HTTPS connection today starts with a key exchange like this one, with fresh
          secrets for each connection. The shared point is not used directly: its x-coordinate is
          fed through a key derivation function to make the keys of a fast cipher such as AES, which
          then encrypts the actual traffic.
        </p>

        <Sub>What it does not do</Sub>
        <p>
          ECDH alone does not prove who is on the other end. Someone in the middle could run one
          exchange with Alice and another with Bob and read everything in between. Real protocols
          therefore sign the exchange, for example with ECDSA and a certificate, so each side knows
          whose public point it received.
        </p>
      </>
    ),
  },
  {
    slug: 'encryption-with-ecc',
    title: 'Encryption with ECC',
    short: 'Encryption',
    group: 'Cryptography',
    summary:
      'EC ElGamal, as in the lecture: Bob publishes PB = nB·G, Alice sends {kG, Pm + kPB}, and only Bob can remove the mask. Plus how text becomes points.',
    tryIt: {
      kind: 'link',
      to: '/encrypt',
      example: 'lecture',
      note: 'Opens the Encrypt page with this lecture example worked out, every step shown.',
      button: 'Open the Encrypt page',
    },
    body: () => (
      <>
        <Sub>Keys</Sub>
        <p>
          Everyone agrees on a curve and a base point G of order n. Bob picks a private key nB, a
          secret number with 1 ≤ nB &lt; n, and publishes PB = nB·G. The lecture example uses E67(2,
          3) with G = {pointText(G67)} of order {plain(N67)}:
        </p>
        <Working
          rows={[
            ['Private key', `nB = ${plain(NB67)}`],
            ['Public key', `PB = nB·G = ${pointText(PB67)}`],
          ]}
        />

        <Sub>Encrypting a message point</Sub>
        <p>
          To send a point Pm, Alice picks a fresh random k and sends the pair {'{C1, C2}'}. C1 lets
          Bob rebuild the mask; C2 is the message with the mask added:
        </p>
        <Formula>C1 = kG, C2 = Pm + kPB</Formula>
        <Working
          rows={[
            ['Message point', `Pm = ${pointText(PM67)}, k = ${plain(K67)}`],
            ['C1 = kG', pointText(ENCRYPTED67.C1)],
            ['Mask kPB', pointText(ENCRYPTED67.kPB)],
            ['C2 = Pm + kPB', pointText(ENCRYPTED67.C2)],
          ]}
        />

        <Sub>Decrypting</Sub>
        <p>
          Bob multiplies C1 by his key: nB·C1 = nB·kG = k·PB, exactly the mask Alice added. He
          subtracts it, which means adding its negative, (x, p − y):
        </p>
        <Formula>Pm = C2 − nB·C1</Formula>
        <Working
          rows={[
            ['nB·C1', pointText(DECRYPTED67.mask)],
            ['−(nB·C1)', pointText(DECRYPTED67.negMask)],
            ['Pm = C2 − nB·C1', pointText(DECRYPTED67.Pm)],
          ]}
        />
        <p>
          Someone who sees PB, C1 and C2 would need nB or k to remove the mask, which is the
          discrete logarithm problem again.
        </p>

        <Sub>Turning text into points</Sub>
        <p>
          ElGamal encrypts points, so text must become points first. Koblitz’s method turns a number
          m into x = mK + j, trying j = 0, 1, 2, … until x³ + ax + b is a square mod p. The lecture
          example on E179(2, 7) with m = {plain(M_KOBLITZ)} and K = {plain(K_KOBLITZ)}:
        </p>
        <Working
          rows={KOBLITZ.tries.map((attempt) => [
            `j = ${attempt.j}`,
            `x = ${plain(attempt.x)}: ${attempt.square ? 'a square, so the point is ' + pointText(KOBLITZ.point) : 'not a square'}`,
          ])}
        />
        <p>
          Bob reads m back as ⌊x / K⌋. On large curves a whole chunk of text (31 bytes on a 256-bit
          curve) becomes one number; on classroom curves the app can instead give each character its
          own point from the sorted list of points.
        </p>

        <Sub>A fresh k every time</Sub>
        <p>
          With one k for every point, every mask kPB is the same, and one known character reveals
          all the others. And ElGamal hides what a message says, but not whether it was changed: the
          next topic, the tampering lab, lets you change a ciphertext without the key.
        </p>
      </>
    ),
  },
  {
    slug: 'tampering-lab',
    title: 'The tampering lab',
    short: 'The tampering lab',
    group: 'Cryptography',
    summary:
      'Alice sends “PAY 10” to Bob with EC ElGamal. You play Eve, who sits on the line without Bob’s key, and turn it into “PAY 90” without Bob noticing.',
    tryIt: {
      kind: 'link',
      to: '/encrypt/manipulate',
      example: 'pay-10',
      note: 'Opens Manipulate on the Encrypt page with “PAY 10” already encrypted: the full tool works on any curve and any ciphertext, with copy and download.',
      button: 'Try it in the tool',
    },
    body: () => (
      <>
        <p>
          Each character of Alice’s message is one point Mᵢ of the curve’s public point table, and
          each travels as a pair {'{C1, C2}'} with C2 = Mᵢ + kPB. Eve cannot remove the mask, but
          she does not need to. To turn a known “1” into a “9”, she changes only C2:
        </p>
        <Formula>C2′ = C2 − M(“1”) + M(“9”)</Formula>
        <p>
          Bob subtracts the same mask as before and reads M(“9”). Try it below, then the other
          tools: shift a pair by a point D, drop or repeat pairs, forge a whole new message with
          Bob’s public key, or read every character when Alice reuses one k.
        </p>
        <div className="mt-6">
          <TamperLab />
        </div>
      </>
    ),
  },
  {
    slug: 'ecc-in-real-life',
    title: 'ECC in real life',
    short: 'ECC in real life',
    group: 'Cryptography',
    summary:
      'The same addition and multiplication protect web traffic (TLS with P-256) and Bitcoin (secp256k1), with 256-bit numbers.',
    tryIt: {
      kind: 'explorer',
      preset: 'secp256k1',
      tab: 'multiply',
      note: 'Opens secp256k1 in the Explorer: multiply its base point by a 256-bit k, with every step shown.',
      button: 'Open in the Explorer',
    },
    body: () => (
      <>
        <p>
          The key exchange, encryption and signatures of the previous topics run every day on curves
          whose numbers are 256 bits long. Two of the best known:
        </p>

        <Sub>HTTPS and TLS: P-256</Sub>
        <p>
          When a browser opens an https:// page, TLS runs an ECDH key exchange to agree on fresh
          keys for that connection. One of the most widely used curves for this, and for signing
          certificates with ECDSA, is NIST P-256:
        </p>
        <Working
          rows={[
            ['p', '2²⁵⁶ − 2²²⁴ + 2¹⁹² + 2⁹⁶ − 1'],
            ['a', '−3 (the Explorer shows it reduced, as p − 3)'],
            ['b', P256 ? P256.b : ''],
          ]}
        />
        <p>
          Many connections also use Curve25519, a curve of a different shape (Montgomery form) that
          this app does not cover.
        </p>

        <Sub>Bitcoin: secp256k1</Sub>
        <p>
          A Bitcoin private key is a random 256-bit number k, and the public key is the point kG on
          secp256k1. Transactions are signed with ECDSA, and since 2021 also with Schnorr
          signatures, both built on the same point multiplication.
        </p>
        <Working
          rows={[
            ['p', '2²⁵⁶ − 2³² − 977'],
            ['a, b', `${SECP ? SECP.a : ''}, ${SECP ? SECP.b : ''}  (the curve y² = x³ + 7)`],
            ['G', SECP ? `(${SECP.pointP[0]}, ${SECP.pointP[1]})` : ''],
          ]}
        />
        <p>
          Both curves are in the Explorer’s example list, under “Real-world curves”. Adding and
          multiplying work there with full 256-bit numbers, 78 digits long; only listing every point
          is limited to small p.
        </p>
      </>
    ),
  },
];
