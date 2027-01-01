import type enCommon from './locales/en/common.json';
import type enPages from './locales/en/pages.json';
import type enRegistry from './locales/en/registry.json';
import type enUi from './locales/en/ui.json';
import type enWorkflows from './locales/en/workflows.json';

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'common';
    resources: {
      common: typeof enCommon;
      registry: typeof enRegistry;
      ui: typeof enUi;
      pages: typeof enPages;
      workflows: typeof enWorkflows;
    };
  }
}
