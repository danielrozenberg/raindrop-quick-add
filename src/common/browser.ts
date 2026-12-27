import type { Browser } from 'webextension-polyfill';

declare const browser: Browser;

/** Returns the translated message with the given name. */
export const _ = browser.i18n.getMessage.bind(browser.i18n);
