/// <reference types="node" />

import { fileURLToPath } from 'node:url';

import firefox from 'selenium-webdriver/firefox';

const EXTENSION_ID = 'raindrop-quick-add@firefox.danielrozenberg.com';
// How Firefox writes the ID of the extension in the ID of its address bar button.
const BUTTON_ID = `pageAction-urlbar-${EXTENSION_ID.replace(/[@.]/g, '_')}`;

// The parts of Firefox's internals that are used here. They only exist inside of runInFirefox().
declare const Services: {
  wm: { getMostRecentWindow(type: string): { document: Document } };
};
declare const WebExtensionPolicy: {
  getByID(id: string): { getURL(path: string): string };
};

// @types/selenium-webdriver does not have this method yet. Firefox 142 cannot load the scripts of an extension that is
// installed with the older installAddon().
interface ExtensionInstaller {
  installWebExtension(
    path: string,
    options: { permanent: boolean },
  ): Promise<unknown>;
}

/** Starts Firefox with the built extension. The version is a number, "esr" or "stable"; Selenium downloads it. */
export async function startFirefox(version: string): Promise<firefox.Driver> {
  const options = new firefox.Options().addArguments('-headless');
  options.setBrowserVersion(version);
  options.enableBidi();
  // Grants the permissions that the extension requests, instead of showing a prompt that tests cannot click.
  options.setPreference('extensions.webextOptionalPermissionPrompts', false);

  const driver = firefox.Driver.createSession(
    options,
    new firefox.ServiceBuilder()
      // Needed to reach the toolbar, which is outside of the web page.
      .addArguments('--allow-system-access')
      .build(),
  );

  try {
    await (driver as unknown as ExtensionInstaller).installWebExtension(
      fileURLToPath(new URL('../dist', import.meta.url)),
      { permanent: false },
    );
  } catch (error) {
    await driver.quit();
    throw error;
  }
  return driver;
}

/**
 * Runs the function with full access to the internals of Firefox. Only its source code is sent to the browser, so it
 * can use its arguments and browser globals, but nothing else from the test. It also cannot contain named functions,
 * because tsx adds a call to a helper of its own to those.
 */
async function runInFirefox<Args extends unknown[], Result>(
  driver: firefox.Driver,
  fn: (...args: Args) => Result,
  ...args: Args
): Promise<Result> {
  await driver.setContext(firefox.Context.CHROME);
  try {
    return await driver.executeScript<Result>(fn, ...args);
  } finally {
    await driver.setContext(firefox.Context.CONTENT);
  }
}

/** Returns the tooltip of the button in the address bar, or null if the button is hidden. */
export async function getAddressBarButtonTitle(driver: firefox.Driver) {
  return runInFirefox(
    driver,
    (buttonId) => {
      const button = Services.wm
        .getMostRecentWindow('navigator:browser')
        .document.getElementById(buttonId);
      return button && !button.hidden
        ? button.getAttribute('tooltiptext')
        : null;
    },
    BUTTON_ID,
  );
}

/** Opens a page of the extension, such as "options.html", in the current tab. */
export async function openExtensionPage(driver: firefox.Driver, page: string) {
  const url = await runInFirefox(
    driver,
    (extensionId, page) => WebExtensionPolicy.getByID(extensionId).getURL(page),
    EXTENSION_ID,
    page,
  );
  await driver.get(url);
}
