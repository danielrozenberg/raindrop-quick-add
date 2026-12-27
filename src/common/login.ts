import { AUTHORIZATION_URL } from './constants';

import type { Browser } from 'webextension-polyfill';

declare const browser: Browser;

const LOGIN_STATE_KEY = 'loginState';

/**
 * Starts a login and returns the URL of its authorization page. Raindrop sends
 * the random state in the URL back, which proves that a code is for this login.
 */
export async function startLogin(): Promise<string> {
  const state = crypto.randomUUID();
  await browser.storage.session.set({ [LOGIN_STATE_KEY]: state });
  return `${AUTHORIZATION_URL}&state=${state}`;
}

/** Returns whether the state is from the last started login, and ends it if so. */
export async function finishLogin(state: string): Promise<boolean> {
  const result = await browser.storage.session.get(LOGIN_STATE_KEY);
  if (!state || result[LOGIN_STATE_KEY] !== state) {
    return false;
  }
  await browser.storage.session.remove(LOGIN_STATE_KEY);
  return true;
}
