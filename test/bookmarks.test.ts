/// <reference types="node" />

import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';

import { fakeBrowser } from '@webext-core/fake-browser';

import { addBookmark, removeBookmark } from '../src/background/bookmarks';
import { checkIfBookmarked } from '../src/background/page-actions';
import { PageState } from '../src/common/page-state';

const TAB_ID = 7;
const URL = 'https://example.com/';
const TITLE = 'Example';

const { sync, session } = fakeBrowser.storage;
const getTab = mock.fn(() => Promise.resolve({ url: URL }));
const button = {
  enable: () => Promise.resolve(),
  disable: () => Promise.resolve(),
  show: () => Promise.resolve(),
  hide: () => Promise.resolve(),
  setIcon: () => Promise.resolve(),
  setTitle: () => Promise.resolve(),
  getUserSettings: () => Promise.resolve({ isOnToolbar: false }),
};
Object.assign(globalThis, {
  browser: {
    action: button,
    pageAction: button,
    i18n: { getMessage: (name: string) => name },
    storage: { sync, session },
    tabs: { get: getTab },
  },
});

const respond: typeof fetch = () =>
  Promise.resolve(Response.json({ result: true }));
const fetchMock = mock.method(globalThis, 'fetch', respond);
const respondOnce = (body: object) => {
  fetchMock.mock.mockImplementationOnce(() =>
    Promise.resolve(Response.json(body)),
  );
};
for (const method of ['log', 'warn', 'error'] as const) {
  mock.method(console, method, () => undefined);
}

const canAdd = { state: PageState.AddBookmark, url: URL };
const canRemove = {
  state: PageState.RemoveBookmark,
  url: URL,
  bookmarkId: 123,
};
const failed = { state: PageState.Error };

async function assertPageState(expected: object) {
  assert.deepEqual(await session.get(null), { [TAB_ID]: expected });
}

beforeEach(async () => {
  await sync.clear();
  await sync.set({ accessToken: { token: 'secret' } });
  await session.clear();
  fetchMock.mock.resetCalls();
});

for (const { name, response, expected } of [
  {
    name: 'offers to remove a page that is bookmarked',
    response: {
      count: 2,
      items: [
        { _id: 456, link: `${URL}other` },
        { _id: 123, link: URL },
      ],
    },
    expected: canRemove,
  },
  {
    name: 'recognizes a bookmark whose link is written differently',
    response: { count: 1, items: [{ _id: 123, link: 'HTTPS://Example.com' }] },
    expected: canRemove,
  },
  {
    name: 'offers to add a page when only a similar page is bookmarked',
    response: { count: 1, items: [{ _id: 456, link: `${URL}other` }] },
    expected: canAdd,
  },
  {
    name: 'offers to add a page that is not bookmarked',
    response: { count: 0, items: [] },
    expected: canAdd,
  },
  {
    name: 'shows an error when the search fails',
    response: { errorMessage: 'Oops', status: 500 },
    expected: failed,
  },
]) {
  test(name, async () => {
    respondOnce(response);

    await checkIfBookmarked(TAB_ID, URL);

    await assertPageState(expected);
  });
}

test('asks to log in without searching when signed out', async () => {
  await sync.clear();

  await checkIfBookmarked(TAB_ID, URL);

  await assertPageState({ state: PageState.NotAuthorized });
  assert.equal(fetchMock.mock.callCount(), 0);
});

test('offers to remove a bookmark after adding it', async () => {
  respondOnce({ result: true, item: { _id: 123 } });

  await addBookmark(TAB_ID, URL, TITLE);

  await assertPageState(canRemove);
});

test('shows an error when adding fails', async () => {
  respondOnce({ result: false });

  await addBookmark(TAB_ID, URL, TITLE);

  await assertPageState(failed);
});

for (const { name, collectionIdForRemoval, method } of [
  {
    name: 'deletes removed bookmarks by default',
    collectionIdForRemoval: 0,
    method: 'DELETE',
  },
  {
    name: 'moves removed bookmarks to the chosen collection',
    collectionIdForRemoval: 5,
    method: 'PUT',
  },
]) {
  test(name, async () => {
    await sync.set({ collectionIdForRemoval });

    await removeBookmark(TAB_ID, URL, 123);

    assert.deepEqual(
      fetchMock.mock.calls.map((call) => call.arguments[1]?.method),
      [method],
    );
    await assertPageState(canAdd);
  });
}

test('shows an error when removing fails', async () => {
  respondOnce({ result: false });

  await removeBookmark(TAB_ID, URL, 123);

  await assertPageState(failed);
});

for (const { action, run } of [
  { action: 'checking', run: () => checkIfBookmarked(TAB_ID, URL) },
  { action: 'adding', run: () => addBookmark(TAB_ID, URL, TITLE) },
  { action: 'removing', run: () => removeBookmark(TAB_ID, URL, 123) },
]) {
  test(`shows an error when ${action} while offline`, async () => {
    fetchMock.mock.mockImplementationOnce(() =>
      Promise.reject(new TypeError('offline')),
    );

    await run();

    await assertPageState(failed);
  });

  test(`asks to log in when ${action} with a rejected token`, async () => {
    fetchMock.mock.mockImplementationOnce(() =>
      Promise.resolve(new Response('', { status: 401 })),
    );

    await run();

    await assertPageState({ state: PageState.NotAuthorized });
  });

  test(`ignores the result of ${action} after the tab moved on`, async () => {
    getTab.mock.mockImplementationOnce(() =>
      Promise.resolve({ url: `${URL}next` }),
    );

    await run();

    await assertPageState({ state: PageState.Pending });
  });
}
