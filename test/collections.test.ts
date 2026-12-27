/// <reference types="node" />

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { flattenCollections } from '../src/document/collections';

test('lists collections after their parent without sorting them', () => {
  const collections = flattenCollections([
    { _id: 1, title: 'Work' },
    { _id: 2, title: 'Personal' },
    { _id: 3, title: 'Papers', parent: { $id: 5 } },
    { _id: 4, title: 'Reading', parent: { $id: 2 } },
    { _id: 5, title: 'Reading', parent: { $id: 1 } },
    { _id: 6, title: 'Archive', parent: { $id: 1 } },
    { _id: 7, title: 'Orphan', parent: { $id: 99 } },
  ]);

  assert.deepEqual(
    collections.map(({ _id, title }) => [_id, title]),
    [
      [1, 'Work'],
      [5, 'Work > Reading'],
      [3, 'Work > Reading > Papers'],
      [6, 'Work > Archive'],
      [2, 'Personal'],
      [4, 'Personal > Reading'],
      [7, 'Orphan'],
    ],
  );
});
