/**
 * React hook that runs one encryption or decryption in the background worker and exposes
 * its progress. A new job replaces a running one; leaving the page stops it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { EncryptedPoint } from '@shared/ecc/index.ts';
import type { CryptoRequest, CryptoResponse, DecryptedPoint } from './cryptoProtocol.ts';

/** What a job gives back. */
type JobResult<T extends CryptoRequest['type']> = T extends 'encrypt'
  ? EncryptedPoint[]
  : DecryptedPoint[];

/** The job runner and its progress (0 to 1, or null when idle). */
export interface CryptoJob {
  progress: number | null;
  run: <T extends CryptoRequest>(request: T) => Promise<JobResult<T['type']>>;
}

/** Hold the background job. */
export function useCryptoJob(): CryptoJob {
  const [progress, setProgress] = useState<number | null>(null);
  const workerRef = useRef<Worker | null>(null);

  const stop = useCallback(() => {
    workerRef.current?.terminate();
    workerRef.current = null;
  }, []);
  useEffect(() => stop, [stop]);

  const run = useCallback(
    <T extends CryptoRequest>(request: T) =>
      new Promise<JobResult<T['type']>>((resolve, reject) => {
        stop();
        const worker = new Worker(new URL('./crypto.worker.ts', import.meta.url), {
          type: 'module',
        });
        workerRef.current = worker;
        setProgress(0);
        const finish = () => {
          if (workerRef.current === worker) stop();
          setProgress(null);
        };
        worker.onmessage = (event: MessageEvent<CryptoResponse>) => {
          if (workerRef.current !== worker) return;
          const message = event.data;
          if (message.type === 'progress') {
            setProgress(message.done / message.total);
          } else if (message.type === 'error') {
            finish();
            reject(new Error(message.message));
          } else {
            finish();
            resolve(message.results as JobResult<T['type']>);
          }
        };
        worker.onerror = (event) => {
          event.preventDefault();
          if (workerRef.current !== worker) return;
          finish();
          reject(new Error('The background calculation could not run in this browser.'));
        };
        worker.postMessage(request);
      }),
    [stop],
  );

  return { progress, run };
}
