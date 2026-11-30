/**
 * The tampering example shared by the Learn topic's lab and the Encrypt page: the lecture
 * curve E179(2, 7), whose point table writes ASCII text, with Bob's private key shown
 * openly because this is a demonstration. "Try it in the tool" uses it to load "PAY 10"
 * into Manipulate.
 */
import { encodeText, encryptPoints, formatCiphertext, publicKeyOf } from '@shared/ecc/index.ts';
import { settingFor } from './setting.ts';

/** The curve of the example, as an Encrypt page setting id. */
export const LAB_SETTING_ID = 'lecture-e179-2-7';

/** Bob's private key in the example. */
export const LAB_KEY = 37n;

/** The message Alice sends in the example. */
export const LAB_MESSAGE = 'PAY 10';

/**
 * Encrypt a message for Bob in the example setting, one character per point, each with
 * its own random k.
 *
 * @param text - the message; every character must be in the curve's point table.
 * @returns the ciphertext as the text block the Encrypt page reads and writes.
 * @throws EccError when the text has a character the table cannot write.
 */
export function labCiphertext(text: string = LAB_MESSAGE): string {
  const setting = settingFor(LAB_SETTING_ID, { curve: null, P: undefined }, null)!;
  const domain = { curve: setting.curve, G: setting.G, n: setting.n };
  const PB = publicKeyOf(domain, LAB_KEY);
  const { encoding, points } = encodeText(setting.curve, text, 'table', setting.table);
  const pairs = encryptPoints(domain, PB, points).map(({ C1, C2 }) => ({ C1, C2 }));
  return formatCiphertext({ ...domain, PB, encoding, pairs });
}
