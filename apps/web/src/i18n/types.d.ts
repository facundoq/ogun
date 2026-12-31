import type enCommon from './locales/en/common.json';
import type enPages from './locales/en/pages.json';
import type enRegistry from './locales/en/registry.json';
import type enUi from './locales/en/ui.json';

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'common';
    resources: {
      common: typeof enCommon;
      registry: typeof enRegistry;
      ui: typeof enUi;
      pages: typeof enPages;
    };
  }
}
