/**
 * The addresses of the main pages, kept in one place so links, redirects and the guided
 * tour always agree. The site opens on the landing page; the calculator lives at
 * /explorer and works without an account.
 */

/** The landing page with the product overview. */
export const HOME_PATH = '/';

/** The Explorer: curve setup, points, addition and multiplication. */
export const EXPLORER_PATH = '/explorer';

/** Encrypting and decrypting text with EC ElGamal. */
export const ENCRYPT_PATH = '/encrypt';

/** The public source code repository. */
export const REPO_URL = 'https://github.com/mostafa-hamdan/elliptic-curve-explorer';

/** Where to report a problem or ask a question (the project has no contact form). */
export const ISSUES_URL = `${REPO_URL}/issues`;
