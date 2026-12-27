/// <reference types="node" />

import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';

import { fakeBrowser } from '@webext-core/fake-browser';

import {
  apiAccessToken,
  apiAddBookmark,
  apiDeleteBookmark,
  apiGetCollections,
  apiSearch,
  apiUpdateBookmark,
} from '../src/background/api';

const { sync } = fakeBrowser.storage;
Object.assign(globalThis, { browser: { storage: { sync } } });

const fetchMock = mock.method(globalThis, 'fetch', () =>
  Promise.resolve(Response.json({ result: true })),
);

const API_URL = 'https://api.raindrop.io/rest/v1';

beforeEach(async () => {
  await sync.clear();
  await sync.set({ accessToken: { token: 'secret' } });
  fetchMock.mock.resetCalls();
});

for (const { name, call, method, url, body } of [
  {
    name: 'searches for an escaped URL',
    call: () => apiSearch(-1, 'https://example.com/?a=1&b=2'),
    method: 'GET',
    url: `${API_URL}/raindrops/-1?search=https%3A%2F%2Fexample.com%2F%3Fa%3D1%26b%3D2`,
    body: undefined,
  },
  {
    name: 'adds a bookmark with a title',
    call: () => apiAddBookmark('https://example.com/', 'Example', 5),
    method: 'POST',
    url: `${API_URL}/raindrop`,
    body: '{"collection":{"$id":5},"link":"https://example.com/","title":"Example"}',
  },
  {
    name: 'adds a bookmark without a title',
    call: () => apiAddBookmark('https://example.com/', undefined, 5),
    method: 'POST',
    url: `${API_URL}/raindrop`,
    body: '{"collection":{"$id":5},"link":"https://example.com/"}',
  },
  {
    name: 'moves a bookmark',
    call: () => apiUpdateBookmark(123, 5),
    method: 'PUT',
    url: `${API_URL}/raindrop/123`,
    body: '{"collection":{"$id":5}}',
  },
  {
    name: 'deletes a bookmark',
    call: () => apiDeleteBookmark(123),
    method: 'DELETE',
    url: `${API_URL}/raindrop/123`,
    body: undefined,
  },
]) {
  test(name, async () => {
    await call();

    assert.deepEqual(
      fetchMock.mock.calls.map((fetchCall) => fetchCall.arguments),
      [
        [
          url,
          {
            method,
            body,
            headers: {
              'Content-Type': 'application/json',
              Authorization: 'Bearer secret',
            },
          },
        ],
      ],
    );
  });
}

test('lists the root and nested collections once', async () => {
  const root = { _id: 1, title: 'Root' };
  const nested = { _id: 2, title: 'Nested' };
  fetchMock.mock.mockImplementationOnce(
    () => Promise.resolve(Response.json({ result: true, items: [root] })),
    0,
  );
  fetchMock.mock.mockImplementationOnce(
    () =>
      Promise.resolve(Response.json({ result: true, items: [root, nested] })),
    1,
  );

  assert.deepEqual(await apiGetCollections(), {
    result: true,
    items: [root, nested],
  });
  assert.deepEqual(
    fetchMock.mock.calls.map((fetchCall): unknown => fetchCall.arguments.at(0)),
    [`${API_URL}/collections`, `${API_URL}/collections/childrens`],
  );
});

test('requests an access token without sending the old one', async () => {
  const request = {
    grant_type: 'refresh_token',
    client_id: 'id',
    client_secret: 'client secret',
    refresh_token: 'refresh',
  } as const;
  await apiAccessToken(request);

  assert.deepEqual(
    fetchMock.mock.calls.map((fetchCall) => fetchCall.arguments),
    [
      [
        'https://raindrop.io/oauth/access_token',
        {
          method: 'POST',
          body: JSON.stringify(request),
          headers: { 'Content-Type': 'application/json' },
        },
      ],
    ],
  );
});

test('sends nothing when signed out', async () => {
  await sync.clear();

  await assert.rejects(apiGetCollections(), /without a valid access token/);
  assert.equal(fetchMock.mock.callCount(), 0);
});

test('rejects HTTP errors', async () => {
  fetchMock.mock.mockImplementationOnce(() =>
    Promise.resolve(
      new Response('', { status: 401, statusText: 'Unauthorized' }),
    ),
  );

  await assert.rejects(apiGetCollections(), /Unauthorized/);
});

test('rejects errors in the body of the response', async () => {
  fetchMock.mock.mockImplementationOnce(() =>
    Promise.resolve(
      Response.json({ result: false, status: 400, errorMessage: 'Bad link' }),
    ),
  );

  await assert.rejects(apiGetCollections(), /Bad link \(status: 400\)/);
});
