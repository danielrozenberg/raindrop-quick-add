import { h } from 'jsx-dom/min';

import { _ } from './common/browser';

document.title = _('extensionName');
document.body.replaceChildren(
  <h1>{_('extensionName')}</h1>,
  <p>{_('authenticationErrorDescription')}</p>,
);
