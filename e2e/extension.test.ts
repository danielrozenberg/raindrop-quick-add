/// <reference types="node" />

import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import {
  after,
  afterEach,
  before,
  beforeEach,
  describe,
  test,
} from 'node:test';

import { By, until } from 'selenium-webdriver';

import {
  getAddressBarButtonTitle,
  openExtensionPage,
  startFirefox,
} from './firefox';

import type { AddressInfo } from 'node:net';
import type { Driver } from 'selenium-webdriver/firefox';
import type { Browser } from 'webextension-polyfill';

// Only exists in the pages of the extension.
declare const browser: Browser;

// 142 is the strict_min_version in the manifest.
const FIREFOX_VERSIONS = process.env.FIREFOX_VERSION
  ? [process.env.FIREFOX_VERSION]
  : ['142', 'esr', 'stable'];

const TIMEOUT_MS = 10_000;

// The extension only runs on http(s) pages, so the page cannot be opened from a file.
const server = createServer((_request, response) => {
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  response.end('<!doctype html><article><p>duck</p></article>');
});

before(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
});

after(() => {
  server.close();
});

for (const version of FIREFOX_VERSIONS) {
  describe(`Firefox ${version}`, () => {
    let driver: Driver;

    beforeEach(async () => {
      driver = await startFirefox(version);
      // Installing the extension opens the welcome page in a new tab.
      const originalTab = await driver.getWindowHandle();
      await driver.wait(
        async () => (await driver.getAllWindowHandles()).length === 2,
        TIMEOUT_MS,
      );
      const [welcomeTab] = (await driver.getAllWindowHandles()).filter(
        (tab) => tab !== originalTab,
      );
      await driver.close();
      await driver.switchTo().window(welcomeTab);
    });

    afterEach(async () => {
      await driver.quit();
    });

    async function openArticle() {
      const { port } = server.address() as AddressInfo;
      await driver.get(`http://127.0.0.1:${String(port)}/`);
    }

    async function waitForStep(id: string) {
      await driver.wait(async () => {
        const sections = await driver.findElements(
          By.css('section:not([inert])'),
        );
        return (
          sections.length === 1 && (await sections[0].getAttribute('id')) === id
        );
      }, TIMEOUT_MS);
    }

    // These tests stay signed out, since signing in needs a Raindrop account.
    test('goes through the steps of the welcome page', async () => {
      // Firefox grants the permission when it installs the extension.
      await waitForStep('raindrop-permission-section');

      await driver.executeScript(() =>
        browser.permissions.remove({ origins: ['*://*/*'] }),
      );
      await waitForStep('tabs-permission-section');

      await driver.findElement(By.id('grant-tabs-permission')).click();
      await waitForStep('raindrop-permission-section');
    });

    test('asks to log in from the address bar button', async () => {
      await openArticle();
      await driver.wait(
        async () =>
          (await getAddressBarButtonTitle(driver)) ===
          'Log in to this extension via Raindrop.',
        TIMEOUT_MS,
      );
    });

    test('offers the setup page from the options page', async () => {
      await openExtensionPage(driver, 'options.html');
      const button = await driver.wait(
        until.elementLocated(By.css('#error-panel:not(.hidden) #open-setup')),
        TIMEOUT_MS,
      );
      assert.deepEqual(
        await driver.findElements(By.css('#settings-panel:not(.hidden)')),
        [],
      );
      await button.click();
      await driver.wait(
        async () => (await driver.getAllWindowHandles()).length === 2,
        TIMEOUT_MS,
      );
    });

    test('explains authentication errors', async () => {
      await openExtensionPage(driver, 'authentication-error.html');
      await driver.wait(until.elementLocated(By.css('h1')), TIMEOUT_MS);
      assert.equal(
        await driver.findElement(By.css('body')).getText(),
        'Raindrop Quick Add\nThere was an error while trying to authenticate with Raindrop. Please try again later.',
      );
    });
  });
}
