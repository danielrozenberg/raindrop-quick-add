import { h } from 'jsx-dom/min';

import { apiGetCollections } from '../background/api';
import { _ } from '../common/browser';
import { getSettings, updateSettings } from '../common/settings';
import { flattenCollections } from './collections';

/**
 * Creates the dropdowns that show and change the collections that bookmarks are
 * moved to. They are disabled until `update` loads the collections.
 */
export function createCollectionSelects() {
  async function save() {
    await updateSettings({
      collectionIdForBookmarks: parseInt(bookmarksSelect.value, 10),
      collectionIdForRemoval: parseInt(removalSelect.value, 10),
    });
  }

  const bookmarksSelect = (
    <select id="bookmarks-collection-id" disabled onChange={save}>
      <option value="-1">{_('settingsBookmarkToUnsorted')}</option>
    </select>
  ) as HTMLSelectElement;
  const removalSelect = (
    <select id="removal-collection-id" disabled onChange={save}>
      <option value="0">{_('settingsRemoveToTrashOption')}</option>
    </select>
  ) as HTMLSelectElement;

  async function update() {
    const { collectionIdForBookmarks, collectionIdForRemoval } =
      await getSettings();
    const { items } = await apiGetCollections();
    let hasMissingCollection = false;
    for (const [select, collectionId] of [
      [bookmarksSelect, collectionIdForBookmarks],
      [removalSelect, collectionIdForRemoval],
    ] as const) {
      select.replaceChildren(
        select.options[0],
        ...flattenCollections(items).map(({ _id, title }) => (
          <option value={_id.toFixed(0)}>{title}</option>
        )),
      );
      select.value = String(collectionId);
      if (select.selectedIndex === -1) {
        select.selectedIndex = 0;
        hasMissingCollection = true;
      }
      select.disabled = false;
    }
    if (hasMissingCollection) {
      await save();
    }
  }

  return { bookmarksSelect, removalSelect, update };
}
