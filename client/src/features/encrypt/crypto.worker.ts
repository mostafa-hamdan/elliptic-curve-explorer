/**
 * Background worker of the Encrypt page: encrypts or decrypts every point of a message
 * with the engine, reporting progress after each point so the page stays responsive on
 * 256-bit curves. Runs entirely inside the browser.
 */
import { createCurve, decryptPoint, encryptPoints, isEccError } from '@shared/ecc/index.ts';
import type { CryptoRequest, CryptoResponse, DecryptedPoint } from './cryptoProtocol.ts';

/** Send a message to the page. */
function send(message: CryptoResponse): void {
  self.postMessage(message);
}

self.onmessage = (event: MessageEvent<CryptoRequest>) => {
  const request = event.data;
  try {
    const curve = createCurve(request.curve.p, request.curve.a, request.curve.b);
    if (request.type === 'encrypt') {
      const total = request.points.length;
      const results = encryptPoints(
        { curve, G: request.G, n: request.n },
        request.PB,
        request.points,
        {
          ...(request.k !== undefined ? { k: request.k } : {}),
          onProgress: (done) => send({ type: 'progress', done, total }),
        },
      );
      send({ type: 'encrypted', results });
      return;
    }
    const total = request.pairs.length;
    const results: DecryptedPoint[] = request.pairs.map((pair, index) => {
      const result = decryptPoint(curve, request.nB, pair.C1, pair.C2);
      send({ type: 'progress', done: index + 1, total });
      return result;
    });
    send({ type: 'decrypted', results });
  } catch (error) {
    send({
      type: 'error',
      message: isEccError(error)
        ? error.message
        : 'Something went wrong in the background calculation. Please try again.',
    });
  }
};
