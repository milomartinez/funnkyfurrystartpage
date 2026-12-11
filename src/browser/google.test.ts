/**
 * The browser adapter's Google sign-in (ADR 0005), with a fake `browser`: renewals keep
 * the sign-in unless Google says the user is needed, and name the remembered account.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => {
  const local = new Map<string, unknown>();
  return {
    local,
    launchWebAuthFlow: vi.fn<(d: { url: string; interactive: boolean }) => Promise<string>>(),
    browser: {
      storage: {
        local: {
          get: async (key: string) => (local.has(key) ? { [key]: structuredClone(local.get(key)) } : {}),
          set: async (items: Record<string, unknown>) => {
            for (const [k, v] of Object.entries(items)) local.set(k, structuredClone(v));
          },
          remove: async (key: string) => void local.delete(key),
        },
        onChanged: { addListener: () => undefined, removeListener: () => undefined },
      },
      identity: {
        getRedirectURL: () => 'https://abc.extensions.allizom.org/',
        launchWebAuthFlow: (d: { url: string; interactive: boolean }) => fake.launchWebAuthFlow(d),
      },
    },
  };
});

vi.mock('webextension-polyfill', () => ({ default: fake.browser }));

import { adapter } from './index';

const KEY = 'startPage:google';
const CONFIG = { clientId: 'id', scopes: ['scope'] };
const URL_ = 'https://www.googleapis.com/calendar/v3/x';

/** Google's answer: sends back to the redirect URL with these fragment values. */
function answer(values: Record<string, string>) {
  fake.launchWebAuthFlow.mockImplementation(async ({ url }) => {
    const state = new URL(url).searchParams.get('state')!;
    return `https://abc.extensions.allizom.org/#${new URLSearchParams({ state, ...values })}`;
  });
}

const expired = (account?: string) => ({ accessToken: 'old', expiresAt: Date.now() - 1, ...(account ? { account } : {}) });

beforeEach(() => {
  fake.local.clear();
  fake.launchWebAuthFlow.mockReset();
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{"ok":1}', { status: 200 })));
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Google sign-in renewal', () => {
  it('renews silently, naming the remembered account', async () => {
    fake.local.set(KEY, expired('me@example.com'));
    answer({ access_token: 'new', expires_in: '3600' });
    expect(await adapter.google.get(CONFIG, URL_)).toEqual({ ok: true, json: { ok: 1 } });
    const { url, interactive } = fake.launchWebAuthFlow.mock.calls[0]![0];
    expect(interactive).toBe(false);
    expect(new URL(url).searchParams.get('prompt')).toBe('none');
    expect(new URL(url).searchParams.get('login_hint')).toBe('me@example.com');
    expect(fake.local.get(KEY)).toMatchObject({ accessToken: 'new', account: 'me@example.com' });
  });

  it('keeps the sign-in when renewal fails for another reason (network)', async () => {
    fake.local.set(KEY, expired());
    fake.launchWebAuthFlow.mockRejectedValue(new Error('NetworkError'));
    expect(await adapter.google.get(CONFIG, URL_)).toEqual({ ok: false, reason: 'failed' });
    expect(fake.local.has(KEY)).toBe(true);
  });

  it("doesn't even try while offline", async () => {
    fake.local.set(KEY, expired());
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(await adapter.google.get(CONFIG, URL_)).toEqual({ ok: false, reason: 'failed' });
    expect(fake.launchWebAuthFlow).not.toHaveBeenCalled();
    expect(fake.local.has(KEY)).toBe(true);
  });

  it('keeps the sign-in on a temporary Google error', async () => {
    fake.local.set(KEY, expired());
    answer({ error: 'temporarily_unavailable' });
    expect(await adapter.google.get(CONFIG, URL_)).toEqual({ ok: false, reason: 'failed' });
    expect(fake.local.has(KEY)).toBe(true);
  });

  it.each(['login_required', 'interaction_required', 'consent_required'])('signs out when Google says %s', async (error) => {
    fake.local.set(KEY, expired());
    answer({ error });
    expect(await adapter.google.get(CONFIG, URL_)).toEqual({ ok: false, reason: 'signed-out' });
    expect(fake.local.has(KEY)).toBe(false);
  });

  it('signs out when Firefox says the user is needed', async () => {
    fake.local.set(KEY, expired());
    fake.launchWebAuthFlow.mockRejectedValue(new Error('Requires user interaction'));
    expect(await adapter.google.get(CONFIG, URL_)).toEqual({ ok: false, reason: 'signed-out' });
    expect(fake.local.has(KEY)).toBe(false);
  });

  it('rememberAccount stores the account with the token', async () => {
    fake.local.set(KEY, { accessToken: 't', expiresAt: Date.now() + 60_000 });
    await adapter.google.rememberAccount('me@example.com');
    expect(fake.local.get(KEY)).toMatchObject({ accessToken: 't', account: 'me@example.com' });
  });

  it('rememberAccount does nothing when signed out', async () => {
    await adapter.google.rememberAccount('me@example.com');
    expect(fake.local.has(KEY)).toBe(false);
  });
});
