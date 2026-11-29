/**
 * Test helpers for the server: a fresh app with its own in-memory database for every
 * test file, and a tiny "browser" that keeps cookies between requests and sends the CSRF
 * token the way the real page does.
 */
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { buildApp } from '../../server/app.ts';
import type { AssistantProvider } from '../../server/assistant/run.ts';
import type { ServerConfig } from '../../server/config.ts';
import { openDatabase, type Database } from '../../server/db/client.ts';

/** Settings used by every server test. */
export const TEST_CONFIG: ServerConfig = {
  sessionSecret: 'test-secret-that-is-long-enough-for-the-server-checks',
  hosted: false,
  aiProvider: 'openai',
  anthropicApiKey: undefined,
  openaiApiKey: undefined,
  openaiModel: 'gpt-6-luna',
  openaiReasoningEffort: 'low',
  aiDailyLimit: 50,
  demoLocked: false,
  signupsPerHour: 10,
  signinsPerWindow: 30,
};

/** A password that passes every rule. */
export const GOOD_PASSWORD = 'Tangent-chord-reflect-97';

/**
 * Build an app on a brand-new in-memory database.
 *
 * @param config - settings to use instead of the defaults.
 * @param aiProvider - a stand-in AI provider; by default none (offline helper only).
 * @returns the app and its database.
 */
export async function createTestApp(
  config: Partial<ServerConfig> = {},
  aiProvider?: AssistantProvider | null,
): Promise<{ app: FastifyInstance; db: Database }> {
  const { db } = await openDatabase(':memory:');
  const app = await buildApp({
    config: { ...TEST_CONFIG, ...config },
    db,
    clientDir: 'folder-that-does-not-exist',
    ...(aiProvider !== undefined ? { aiProvider } : {}),
  });
  return { app, db };
}

/** A pretend browser: remembers cookies and the CSRF token, like the real website. */
export class TestBrowser {
  private cookies = new Map<string, string>();
  csrfToken = '';
  /**
   * Send requests the way the website does (X-OnCurve-Client: web), so expected refusals
   * come back as 200 with the real status in X-OnCurve-Status.
   */
  web = false;

  constructor(
    private readonly app: FastifyInstance,
    /** Network address the requests come from, to test per-address limits. */
    readonly ip = '198.51.100.7',
    readonly userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0 Safari/537.36',
  ) {}

  /** The cookie header to send. */
  private cookieHeader(): string {
    return [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
  }

  /** Remember (or forget) the cookies the server set. */
  private keepCookies(response: LightMyRequestResponse): void {
    for (const cookie of response.cookies as Array<{
      name: string;
      value: string;
      maxAge?: number;
    }>) {
      if (cookie.value === '' || cookie.maxAge === 0) this.cookies.delete(cookie.name);
      else this.cookies.set(cookie.name, cookie.value);
    }
  }

  /**
   * Send a request.
   *
   * @param method - HTTP method.
   * @param url - path.
   * @param body - JSON body, if any.
   * @param options - `csrf: false` leaves the CSRF header out.
   * @returns the response.
   */
  async request(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    body?: unknown,
    options: { csrf?: boolean } = {},
  ): Promise<LightMyRequestResponse> {
    const headers: Record<string, string> = {
      'user-agent': this.userAgent,
      cookie: this.cookieHeader(),
    };
    if (options.csrf !== false && method !== 'GET') headers['x-csrf-token'] = this.csrfToken;
    if (this.web) headers['x-oncurve-client'] = 'web';
    const response = await this.app.inject({
      method,
      url,
      headers,
      remoteAddress: this.ip,
      ...(body === undefined ? {} : { payload: body as object }),
    });
    this.keepCookies(response);
    const json = response.headers['content-type']?.toString().includes('json')
      ? (response.json() as { csrfToken?: string })
      : {};
    if (json.csrfToken) this.csrfToken = json.csrfToken;
    return response;
  }

  /** Load the session the way the page does on start-up (also gets the CSRF token). */
  async start(): Promise<LightMyRequestResponse> {
    return this.request('GET', '/api/auth/session');
  }

  /** Create an account and stay signed in. */
  async signUp(email: string, password = GOOD_PASSWORD): Promise<string[]> {
    await this.start();
    const response = await this.request('POST', '/api/auth/signup', { email, password });
    if (response.statusCode !== 201) throw new Error(`Sign-up failed: ${response.body}`);
    return (response.json() as { recoveryCodes: string[] }).recoveryCodes;
  }

  /**
   * "Confirm it's you" for this browser's session, as the dialog does before a sensitive
   * change.
   *
   * @param password - the password (the test password unless given).
   * @param code - the authenticator or recovery code, when 2FA is on.
   * @returns the response.
   */
  async confirm(password = GOOD_PASSWORD, code?: string): Promise<LightMyRequestResponse> {
    return this.request('POST', '/api/auth/confirm', { password, ...(code ? { code } : {}) });
  }

  /**
   * Confirm with the password (2FA off), then send a sensitive request.
   *
   * @param method - HTTP method.
   * @param url - path.
   * @param body - JSON body; an empty object by default.
   * @returns the response to the sensitive request.
   */
  async confirmed(
    method: 'POST' | 'DELETE',
    url: string,
    body: unknown = {},
  ): Promise<LightMyRequestResponse> {
    const confirmation = await this.confirm();
    if (confirmation.statusCode !== 200) {
      throw new Error(`Confirmation failed: ${confirmation.body}`);
    }
    return this.request(method, url, body);
  }

  /** Forget every cookie, like closing a private window. */
  clear(): void {
    this.cookies.clear();
    this.csrfToken = '';
  }
}
