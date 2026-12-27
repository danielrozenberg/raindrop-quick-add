/// <reference types="node" />

import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';

import { fakeBrowser } from '@webext-core/fake-browser';

import {
  requestNewAccessToken,
  requestRefreshAccessToken,
} from '../src/background/access-token';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 0, 1);

const { sync, session } = fakeBrowser.storage;
const createAlarm = mock.fn(
  (name: string, info: { when?: number; delayInMinutes?: number }) =>
    Promise.resolve([name, info]),
);
const createTab = mock.fn((tab: { active: boolean; url: string }) =>
  Promise.resolve(tab),
);
Object.assign(globalThis, {
  browser: {
    alarms: { create: createAlarm },
    runtime: { getURL: (path: string) => `moz-extension://id/${path}` },
    storage: { sync, session },
    tabs: { create: createTab },
  },
});

const fetchMock = mock.method(globalThis, 'fetch', () =>
  Promise.resolve(
    Response.json({
      access_token: 'new',
      refresh_token: 'new refresh',
      expires_in: (14 * DAY_MS) / 1000,
    }),
  ),
);
const failOnce = () => {
  fetchMock.mock.mockImplementationOnce(() =>
    Promise.reject(new Error('offline')),
  );
};
mock.method(console, 'error', () => undefined);
mock.method(console, 'warn', () => undefined);
mock.timers.enable({ apis: ['Date'], now: NOW });

beforeEach(async () => {
  await sync.clear();
  await sync.set({ accessToken: { token: 'old' } });
  createAlarm.mock.resetCalls();
  createTab.mock.resetCalls();
});

for (const [name, request] of [
  ['new', requestNewAccessToken],
  ['refreshed', requestRefreshAccessToken],
] as const) {
  test(`stores a ${name} token and refreshes it a day before it expires`, async () => {
    await request('code');

    assert.deepEqual(await sync.get(null), {
      accessToken: {
        token: 'new',
        refreshToken: 'new refresh',
        expiresAt: NOW + 14 * DAY_MS,
      },
    });
    assert.deepEqual(
      createAlarm.mock.calls.map((call) => call.arguments),
      [['refreshAccessToken', { when: NOW + 13 * DAY_MS }]],
    );
    assert.equal(createTab.mock.callCount(), 0);
  });
}

test('keeps the old token and shows an error page when signing in fails', async () => {
  failOnce();

  await requestNewAccessToken('code');

  assert.deepEqual(await sync.get(null), { accessToken: { token: 'old' } });
  assert.deepEqual(
    createTab.mock.calls.map((call) => call.arguments),
    [[{ active: true, url: 'moz-extension://id/authentication-error.html' }]],
  );
});

test('keeps the old token and tries again later when refreshing fails', async () => {
  failOnce();

  await requestRefreshAccessToken('refresh');

  assert.deepEqual(await sync.get(null), { accessToken: { token: 'old' } });
  assert.deepEqual(
    createAlarm.mock.calls.map((call) => call.arguments),
    [['refreshAccessToken', { delayInMinutes: 60 }]],
  );
  assert.equal(createTab.mock.callCount(), 0);
});

test('forgets the state of all tabs after signing in', async () => {
  await session.set({ 7: { state: 0 } });

  await requestNewAccessToken('code');

  assert.deepEqual(await session.get(null), {});
});
