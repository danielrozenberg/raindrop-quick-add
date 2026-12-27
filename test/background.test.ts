/// <reference types="node" />

import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';

import { fakeBrowser } from '@webext-core/fake-browser';

import { AUTHORIZATION_URL } from '../src/common/constants';
import { PageState } from '../src/common/page-state';

const TAB_ID = 7;
const STATE = '01234567-89ab-cdef-0123-456789abcdef';
const URL = 'https://example.com/';
const API_URL = 'https://api.raindrop.io/rest/v1';
const SEARCH = `GET ${API_URL}/raindrops/-1?search=https%3A%2F%2Fexample.com%2F`;
const TAB = { id: TAB_ID, url: URL, title: 'Example' };

const { sync, session } = fakeBrowser.storage;

type Listener = (...args: unknown[]) => Promise<unknown>;
const listeners = new Map<string, Listener>();
const event = (name: string) => ({
  addListener: (listener: Listener) => listeners.set(name, listener),
});
const emit = (name: string, ...args: unknown[]) =>
  listeners.get(name)?.(...args);

const createTab = mock.fn((tab: { active: boolean; url: string }) =>
  Promise.resolve(tab),
);
const removeTab = mock.fn((id: number) => Promise.resolve(id));
const setTitle = mock.fn((details: { title: string; tabId: number }) =>
  Promise.resolve(details),
);
const createButton = (name: string) => ({
  onClicked: event(`${name}.onClicked`),
  onUserSettingsChanged: event(`${name}.onUserSettingsChanged`),
  enable: () => Promise.resolve(),
  disable: () => Promise.resolve(),
  show: () => Promise.resolve(),
  hide: () => Promise.resolve(),
  setIcon: () => Promise.resolve(),
  setTitle,
  getUserSettings: () => Promise.resolve({ isOnToolbar: true }),
});
Object.assign(globalThis, {
  browser: {
    action: createButton('action'),
    pageAction: createButton('pageAction'),
    alarms: {
      create: () => Promise.resolve(),
      onAlarm: event('alarms.onAlarm'),
    },
    i18n: { getMessage: (name: string) => name },
    menus: { create: () => 0, onClicked: event('menus.onClicked') },
    runtime: {
      onInstalled: event('runtime.onInstalled'),
      onMessage: event('runtime.onMessage'),
      onStartup: event('runtime.onStartup'),
    },
    storage: { sync, session },
    tabs: {
      create: createTab,
      get: () => Promise.resolve(TAB),
      query: () => Promise.resolve([TAB]),
      remove: removeTab,
      onActivated: event('tabs.onActivated'),
      onRemoved: event('tabs.onRemoved'),
      onUpdated: event('tabs.onUpdated'),
    },
  },
});

const respond: typeof fetch = () =>
  Promise.resolve(
    Response.json({
      result: true,
      item: { _id: 123 },
      items: [],
      access_token: 'new',
      refresh_token: 'new refresh',
      expires_in: 1209599,
    }),
  );
const fetchMock = mock.method(globalThis, 'fetch', respond);
const getRequests = () =>
  fetchMock.mock.calls.map(
    ({ arguments: [url, init] }) => `${init?.method ?? ''} ${url as string}`,
  );
mock.method(crypto, 'randomUUID', () => STATE);
for (const method of ['debug', 'log', 'warn', 'error'] as const) {
  mock.method(console, method, () => undefined);
}

// Adds its listeners as soon as it loads, so `browser` has to exist first.
await import('../src/background');

beforeEach(async () => {
  await sync.clear();
  await sync.set({ accessToken: { token: 'secret' } });
  await session.clear();
  for (const { mock: calls } of [fetchMock, createTab, removeTab, setTitle]) {
    calls.resetCalls();
  }
});

for (const { name, stored, requests, openedTabs } of [
  {
    name: 'adds the page',
    stored: { [TAB_ID]: { state: PageState.AddBookmark, url: URL } },
    requests: [`POST ${API_URL}/raindrop`],
    openedTabs: [],
  },
  {
    name: 'removes the bookmark',
    stored: {
      [TAB_ID]: { state: PageState.RemoveBookmark, url: URL, bookmarkId: 123 },
    },
    requests: [`DELETE ${API_URL}/raindrop/123`],
    openedTabs: [],
  },
  {
    name: 'opens the login page when not authorized',
    stored: { [TAB_ID]: { state: PageState.NotAuthorized } },
    requests: [],
    openedTabs: [`${AUTHORIZATION_URL}&state=${STATE}`],
  },
  {
    name: 'does nothing while pending',
    stored: { [TAB_ID]: { state: PageState.Pending } },
    requests: [],
    openedTabs: [],
  },
  {
    name: 'checks the page again after an error',
    stored: { [TAB_ID]: { state: PageState.Error } },
    requests: [SEARCH],
    openedTabs: [],
  },
  {
    name: 'checks the page when its state is unknown',
    stored: {},
    requests: [SEARCH],
    openedTabs: [],
  },
]) {
  test(`a click ${name}`, async () => {
    await session.set<object>(stored);

    await emit('action.onClicked', TAB);

    assert.deepEqual(getRequests(), requests);
    assert.deepEqual(
      createTab.mock.calls.map((call) => call.arguments[0].url),
      openedTabs,
    );
  });
}

const authenticate = (state: string) =>
  emit(
    'runtime.onMessage',
    { action: 'start-authentication', code: 'code', state },
    { tab: TAB },
  );

for (const state of ['', STATE]) {
  test(`ignores state "${state}" when the user did not log in`, async () => {
    await authenticate(state);

    assert.deepEqual(getRequests(), []);
    assert.equal(removeTab.mock.callCount(), 0);
  });
}

test('accepts only the state of the started login, and only once', async () => {
  await session.set({ [TAB_ID]: { state: PageState.NotAuthorized } });
  await emit('action.onClicked', TAB);

  await authenticate('forged');
  assert.deepEqual(getRequests(), []);

  await authenticate(STATE);
  await authenticate(STATE);
  assert.deepEqual(getRequests(), [
    'POST https://raindrop.io/oauth/access_token',
  ]);
});

for (const { url, requests } of [
  { url: URL, requests: [SEARCH] },
  { url: 'https://app.raindrop.io/my/0', requests: [] },
  { url: 'about:blank', requests: [] },
]) {
  test(`opening ${url} makes ${String(requests.length)} requests`, async () => {
    await emit('tabs.onUpdated', TAB_ID, { url });

    assert.deepEqual(getRequests(), requests);
  });
}

test('forgets the state of a tab that opens Raindrop', async () => {
  await session.set({ [TAB_ID]: { state: PageState.AddBookmark, url: URL } });

  await emit('tabs.onUpdated', TAB_ID, { url: 'https://app.raindrop.io/' });

  assert.deepEqual(await session.get(null), {});
});

test('labels the button after it moves to the toolbar', async () => {
  await session.set({
    [TAB_ID]: { state: PageState.RemoveBookmark, url: URL, bookmarkId: 123 },
  });

  await emit('action.onUserSettingsChanged', { isOnToolbar: true });

  assert.deepEqual(
    setTitle.mock.calls.map((call) => call.arguments),
    [[{ title: 'pageActionRemoveBookmark', tabId: TAB_ID }]],
  );
});
