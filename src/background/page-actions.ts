import { isAuthenticated } from '../common/access-token';
import { PageState, setPageState } from '../common/page-state';
import { getSettings } from '../common/settings';
import { PageStateInfo } from '../common/storage';
import { UnauthorizedError, apiSearch } from './api';

import type { Browser } from 'webextension-polyfill';

declare const browser: Browser;

const ICON_PATHS = new Map([
  [PageState.Pending, 'icons/button-pending.svg'],
  [PageState.AddBookmark, 'icons/button-add.svg'],
  [PageState.RemoveBookmark, 'icons/button-remove.svg'],
  [PageState.NotAuthorized, 'icons/button-error.svg'],
  [PageState.Error, 'icons/button-error.svg'],
]);
const TITLE_MESSAGE_IDS = new Map<PageState, string>([
  [PageState.NotAuthorized, 'pageActionNotAuthorized'],
  [PageState.Pending, 'pageActionPending'],
  [PageState.AddBookmark, 'pageActionAddBookmark'],
  [PageState.RemoveBookmark, 'pageActionRemoveBookmark'],
  [PageState.Error, 'pageActionApiError'],
]);

export async function setPageActionNotAuthorized(tabId: number): Promise<void> {
  await setPageAction(tabId, { state: PageState.NotAuthorized });
}

export async function checkIfBookmarked(
  tabId: number,
  url: string,
): Promise<void> {
  if (!(await isAuthenticated())) {
    console.warn(
      'No access token found while checking whether a page is bookmarked',
    );
    return setPageActionNotAuthorized(tabId);
  }

  await setPageActionFromRequest(tabId, url, async () => {
    const { collectionIdForBookmarks } = await getSettings();
    const { items } = await apiSearch(collectionIdForBookmarks, url);
    // The search also finds bookmarks that only resemble the URL.
    const bookmark = items.find(({ link }) => URL.parse(link)?.href === url);
    return bookmark
      ? { state: PageState.RemoveBookmark, url, bookmarkId: bookmark._id }
      : { state: PageState.AddBookmark, url };
  });
}

/**
 * Shows the pending state during the request and its resulting state afterwards,
 * unless the tab has moved on to another URL by then.
 */
export async function setPageActionFromRequest(
  tabId: number,
  url: string,
  request: () => Promise<PageStateInfo>,
): Promise<void> {
  await setPageAction(tabId, { state: PageState.Pending });

  let pageStateInfo: PageStateInfo;
  try {
    pageStateInfo = await request();
  } catch (error) {
    console.error('Error while communicating with Raindrop', error);
    pageStateInfo = {
      state:
        error instanceof UnauthorizedError
          ? PageState.NotAuthorized
          : PageState.Error,
    };
  }

  const tab = await browser.tabs.get(tabId);
  if (tab.url === url) {
    await setPageAction(tabId, pageStateInfo);
  }
}

export async function setPageAction(
  tabId: number,
  pageStateInfo: PageStateInfo,
): Promise<void> {
  await setPageState(tabId, pageStateInfo);

  const iconPath =
    ICON_PATHS.get(pageStateInfo.state) ?? 'icons/button-error.svg';
  const titleMessageId =
    TITLE_MESSAGE_IDS.get(pageStateInfo.state) ?? 'pageActionApiError';

  // Every state except Pending is actionable for the toolbar button.
  if (pageStateInfo.state === PageState.Pending) {
    await browser.action.disable(tabId);
  } else {
    await browser.action.enable(tabId);
  }

  // Show or hide the page action based on whether the action button has been
  // added to the toolbar.
  const { isOnToolbar } = await browser.action.getUserSettings();
  if (isOnToolbar) {
    await browser.pageAction.hide(tabId);
  } else {
    await browser.pageAction.show(tabId);
  }
  const api = isOnToolbar ? browser.action : browser.pageAction;

  await api.setIcon({
    path: iconPath,
    tabId,
  });
  await api.setTitle({
    title: browser.i18n.getMessage(titleMessageId),
    tabId,
  });
}
