/**
 * Elliptic curve Diffie–Hellman (ECDH) on the Encrypt page's curve: Alice and Bob each pick
 * a secret, publish their secret times G, and multiply the other's point by their own
 * secret. Both reach the same point, which an eavesdropper could only find by solving the
 * discrete logarithm problem. The arithmetic is the engine's keyExchange.
 */
import { useState } from 'react';
import {
  keyExchange,
  parseInteger,
  pointsEqual,
  pointToText,
  randomPrivateKey,
} from '@shared/ecc/index.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Callout } from '../../components/ui/Callout.tsx';
import { InputField } from '../../components/ui/InputField.tsx';
import type { EncryptSetting } from './setting.ts';

/** The card's content, for the page's chosen curve and base point. */
export function KeyExchangeCard({ setting }: { setting: EncryptSetting }) {
  const domain = { curve: setting.curve, G: setting.G, n: setting.n };
  const [aText, setAText] = useState('');
  const [bText, setBText] = useState('');

  let exchange: ReturnType<typeof keyExchange> | null = null;
  let problem: string | null = null;
  if (aText.trim() && bText.trim()) {
    try {
      exchange = keyExchange(
        setting.curve,
        setting.G,
        parseInteger(aText, 'a'),
        parseInteger(bText, 'b'),
      );
    } catch (error) {
      problem = error instanceof Error ? error.message : 'Check the two secrets.';
    }
  }
  const show = (point: Parameters<typeof pointToText>[1]) => pointToText(setting.curve, point);

  return (
    <div className="space-y-4" data-testid="ecdh">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex items-end gap-2">
          <InputField
            label="Alice’s secret a"
            value={aText}
            onChange={setAText}
            inputMode="numeric"
            className="min-w-0 flex-1"
            testId="ecdh-a"
          />
          <Button
            aria-label="Random secret for Alice"
            onClick={() => setAText(randomPrivateKey(domain).toString())}
          >
            Random
          </Button>
        </div>
        <div className="flex items-end gap-2">
          <InputField
            label="Bob’s secret b"
            value={bText}
            onChange={setBText}
            inputMode="numeric"
            className="min-w-0 flex-1"
            testId="ecdh-b"
          />
          <Button
            aria-label="Random secret for Bob"
            onClick={() => setBText(randomPrivateKey(domain).toString())}
          >
            Random
          </Button>
        </div>
      </div>
      {problem && (
        <Callout tone="danger" role="alert">
          {problem}
        </Callout>
      )}
      {exchange && (
        <dl className="space-y-1 rounded-lg border border-line bg-sunken p-3 font-mono text-note wrap-anywhere">
          <div>
            <dt className="inline text-muted">Alice sends A = aG = </dt>
            <dd className="inline text-ink">{show(exchange.A)}</dd>
          </div>
          <div>
            <dt className="inline text-muted">Bob sends B = bG = </dt>
            <dd className="inline text-ink">{show(exchange.B)}</dd>
          </div>
          <div>
            <dt className="inline text-muted">Alice computes aB = </dt>
            <dd className="inline text-ink" data-testid="ecdh-alice">
              {show(exchange.aliceShared)}
            </dd>
          </div>
          <div>
            <dt className="inline text-muted">Bob computes bA = </dt>
            <dd className="inline text-ink" data-testid="ecdh-bob">
              {show(exchange.bobShared)}
            </dd>
          </div>
        </dl>
      )}
      {exchange && (
        <p className="text-note text-ink-soft" data-testid="ecdh-verdict">
          {pointsEqual(exchange.aliceShared, exchange.bobShared)
            ? 'Both reach the same point, abG, without ever sending a or b. Someone listening sees G, A and B, and would have to find a or b: the discrete logarithm problem.'
            : 'The two results differ, which should never happen.'}
        </p>
      )}
    </div>
  );
}
