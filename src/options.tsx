import { h } from 'jsx-dom/min';

import { getAccessTokenFromStorage } from './common/access-token';
import { _ } from './common/browser';
import { ALL_HOST_PERMISSION } from './common/host-permission';
import { createCollectionSelects } from './document/settings';

import type { Browser } from 'webextension-polyfill';

declare const browser: Browser;

const { bookmarksSelect, removalSelect, update } = createCollectionSelects();

const errorPanel = (
  <div id="error-panel" class="panel-section panel-section-formElements hidden">
    <div class="panel-formElements-item">
      <label htmlFor="open-setup">{_('optionsRequireInitialSetup')}</label>
      <button
        id="open-setup"
        type="button"
        onClick={async () => {
          await browser.tabs.create({
            active: true,
            url: browser.runtime.getURL('welcome.html'),
          });
        }}
      >
        {_('optionsOpenSetup')}
      </button>
    </div>
  </div>
) as HTMLDivElement;

const buttonLocationDescription = (<p />) as HTMLParagraphElement;
const addressBarIcon = (
  <span id="address-bar-icon" class="circled">
    <img src="./icons/button-add.svg" alt="" />
  </span>
) as HTMLSpanElement;
const toolbarIcon = (
  <span id="toolbar-icon" class="circled">
    <img src="./icons/button-add.svg" alt="" />
  </span>
) as HTMLSpanElement;

const settingsPanel = (
  <div id="settings-panel" class="panel-section panel-section-formElements">
    <h2>{_('optionSettingsSectionHeader')}</h2>

    <div class="panel-formElements-item">
      <label htmlFor="bookmarks-collection-id">
        {_('settingsBookmarksCollectionIdLabel')}
      </label>
      {bookmarksSelect}
    </div>

    <div class="panel-formElements-item">
      <label htmlFor="removal-collection-id">
        {_('settingsRemovalCollectionIdLabel')}
      </label>
      {removalSelect}
    </div>

    <h2>{_('optionButtonLocationSectionHeader')}</h2>
    {buttonLocationDescription}

    <div id="button-location-demo-images">
      <div id="toolbar">
        <div id="address-bar">
          {addressBarIcon}
          <img src="./icons/acorn/bookmarks-12.svg" alt="" />
        </div>
        <img src="./icons/acorn/download-16.svg" alt="" />
        {toolbarIcon}
      </div>
    </div>
  </div>
) as HTMLDivElement;

function updateButtonLocation({ isOnToolbar = false }) {
  buttonLocationDescription.textContent = _(
    isOnToolbar
      ? 'optionsButtonLocationToolbarDescription'
      : 'optionsButtonLocationAddressBarDescription',
  );
  addressBarIcon.classList.toggle('active', !isOnToolbar);
  toolbarIcon.classList.toggle('active', isOnToolbar);
}

async function choosePanel() {
  const isSetUp =
    (await browser.permissions.contains(ALL_HOST_PERMISSION)) &&
    (await getAccessTokenFromStorage()) !== null;
  errorPanel.classList.toggle('hidden', isSetUp);
  settingsPanel.classList.toggle('hidden', !isSetUp);
  if (isSetUp) {
    await update();
  }
}

async function init() {
  browser.permissions.onAdded.addListener(choosePanel);
  browser.permissions.onRemoved.addListener(choosePanel);
  browser.storage.sync.onChanged.addListener(async (changes) => {
    if ('accessToken' in changes) {
      await choosePanel();
    }
  });
  browser.action.onUserSettingsChanged.addListener(updateButtonLocation);
  updateButtonLocation(await browser.action.getUserSettings());

  document.title = _('extensionName');
  document.body.replaceChildren(errorPanel, settingsPanel);
  await choosePanel();
}

void init();
