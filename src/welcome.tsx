import { h } from 'jsx-dom/min';

import { getAccessTokenFromStorage } from './common/access-token';
import { _ } from './common/browser';
import { AUTHORIZATION_URL } from './common/constants';
import { ALL_HOST_PERMISSION } from './common/host-permission';
import { createCollectionSelects } from './document/settings';

import type { Browser } from 'webextension-polyfill';

declare const browser: Browser;

const { bookmarksSelect, removalSelect, update } = createCollectionSelects();

const tabsPermissionSection = (
  <section id="tabs-permission-section">
    <h2>{_('welcomeTabsPermissionSectionTitle')}</h2>
    <p>{_('welcomeTabsPermissionSectionDescription')}</p>
    <div class="action-button">
      <button
        id="grant-tabs-permission"
        type="button"
        onClick={() => browser.permissions.request(ALL_HOST_PERMISSION)}
      >
        {_('welcomeTabsPermissionActionButton')}
      </button>
    </div>
  </section>
) as HTMLElement;

const raindropPermissionSection = (
  <section id="raindrop-permission-section">
    <h2>{_('welcomeRaindropPermissionSectionTitle')}</h2>
    <div class="action-button">
      <button
        id="grant-raindrop-permission"
        type="button"
        onClick={() => {
          window.open(
            AUTHORIZATION_URL,
            'raindrop-login-window',
            'popup,width=600,height=600',
          );
        }}
      >
        {_('welcomeRaindropPermissionActionButton')}
      </button>
    </div>
  </section>
) as HTMLElement;

const settingsSection = (
  <section id="settings-section">
    <h2>{_('welcomeSettingsSectionTitle')}</h2>
    <div class="action-dropdown">
      <label htmlFor="bookmarks-collection-id">
        {_('settingsBookmarksCollectionIdLabel')}
      </label>
      {bookmarksSelect}
    </div>
    <div class="action-dropdown">
      <label htmlFor="removal-collection-id">
        {_('settingsRemovalCollectionIdLabel')}
      </label>
      {removalSelect}
    </div>
    <div class="action-button">
      <button
        id="close"
        type="button"
        onClick={() => {
          window.close();
        }}
      >
        {_('welcomeCloseButton')}
      </button>
    </div>
  </section>
) as HTMLElement;

async function chooseStep() {
  const hasPermission = await browser.permissions.contains(ALL_HOST_PERMISSION);
  const hasToken = (await getAccessTokenFromStorage()) !== null;
  tabsPermissionSection.inert = hasPermission;
  raindropPermissionSection.inert = !hasPermission || hasToken;
  settingsSection.inert = !hasPermission || !hasToken;
  if (!settingsSection.inert) {
    await update();
  }
}

async function init() {
  browser.permissions.onAdded.addListener(chooseStep);
  browser.permissions.onRemoved.addListener(chooseStep);
  browser.storage.sync.onChanged.addListener(async (changes) => {
    if ('accessToken' in changes) {
      await chooseStep();
    }
  });

  document.title = _('extensionName');
  document.body.replaceChildren(
    <h1>{_('extensionName')}</h1>,
    <p>{_('welcomeDescription')}</p>,
    tabsPermissionSection,
    raindropPermissionSection,
    settingsSection,
  );
  await chooseStep();
}

void init();
