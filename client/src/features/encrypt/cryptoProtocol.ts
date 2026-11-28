/**
 * The messages exchanged between the Encrypt page and its background worker, which does
 * the heavy part of encrypting and decrypting (two scalar multiplications per point, which
 * take a while on 256-bit curves). Both sides import these types. Numbers travel as BigInt,
 * which the browser copies between threads as it is. Nothing here ever leaves the browser.
 */
import type { AffinePoint, EncryptedPoint, Point } from '@shared/ecc/index.ts';

/** The curve as plain numbers. */
export interface CurveNumbers {
  p: bigint;
  a: bigint;
  b: bigint;
}

/** Page → worker. */
export type CryptoRequest =
  | {
      type: 'encrypt';
      curve: CurveNumbers;
      G: AffinePoint;
      n: bigint | null;
      PB: AffinePoint;
      points: AffinePoint[];
      /** The same k for every point (chosen by hand), or undefined for fresh random values. */
      k?: bigint;
    }
  | {
      type: 'decrypt';
      curve: CurveNumbers;
      nB: bigint;
      pairs: Array<{ C1: Point; C2: Point }>;
    };

/** One decrypted pair with its intermediate values. */
export interface DecryptedPoint {
  mask: Point;
  negMask: Point;
  Pm: Point;
}

/** Worker → page. */
export type CryptoResponse =
  | { type: 'progress'; done: number; total: number }
  | { type: 'encrypted'; results: EncryptedPoint[] }
  | { type: 'decrypted'; results: DecryptedPoint[] }
  /** Something went wrong; the message is safe to show. */
  | { type: 'error'; message: string };
