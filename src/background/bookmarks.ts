import { PageState } from '../common/page-state';
import { getSettings } from '../common/settings';
import { apiAddBookmark, apiDeleteBookmark, apiUpdateBookmark } from './api';
import { setPageActionFromRequest } from './page-actions';

export async function addBookmark(
  tabId: number,
  url: string,
  title: string | undefined,
): Promise<void> {
  console.log('Adding bookmark for URL', url, 'for tab', tabId);

  await setPageActionFromRequest(tabId, url, async () => {
    const { collectionIdForBookmarks } = await getSettings();
    const response = await apiAddBookmark(url, title, collectionIdForBookmarks);
    if (!response.result) {
      throw new Error('Failed to add bookmark');
    }
    const bookmarkId = response.item._id;

    console.log(`Bookmark added with ID: ${bookmarkId.toFixed(0)}`);
    return { state: PageState.RemoveBookmark, url, bookmarkId };
  });
}

export async function removeBookmark(
  tabId: number,
  url: string,
  bookmarkId: number,
): Promise<void> {
  console.log('Removing bookmark with ID', bookmarkId, 'for tab', tabId);

  await setPageActionFromRequest(tabId, url, async () => {
    const { collectionIdForRemoval } = await getSettings();
    const response = collectionIdForRemoval
      ? await apiUpdateBookmark(bookmarkId, collectionIdForRemoval)
      : await apiDeleteBookmark(bookmarkId);
    if (!response.result) {
      throw new Error('Failed to remove bookmark');
    }

    console.log(`Bookmark removed with ID: ${bookmarkId.toFixed(0)}`);
    return { state: PageState.AddBookmark, url };
  });
}
