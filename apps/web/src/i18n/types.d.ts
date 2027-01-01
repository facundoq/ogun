import type enCommon from './locales/en/common.json';
import type enPages from './locales/en/pages.json';
import type enRegistry from './locales/en/registry.json';
import type enToolsCalc from './locales/en/tools-calc.json';
import type enToolsCrypto from './locales/en/tools-crypto.json';
import type enToolsDev from './locales/en/tools-dev.json';
import type enToolsDocs from './locales/en/tools-docs.json';
import type enToolsImage from './locales/en/tools-image.json';
import type enToolsMedia from './locales/en/tools-media.json';
import type enToolsPdf from './locales/en/tools-pdf.json';
import type enToolsText from './locales/en/tools-text.json';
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
      'tools-crypto': typeof enToolsCrypto;
      'tools-text': typeof enToolsText;
      'tools-calc': typeof enToolsCalc;
      'tools-dev': typeof enToolsDev;
      'tools-docs': typeof enToolsDocs;
      'tools-image': typeof enToolsImage;
      'tools-media': typeof enToolsMedia;
      'tools-pdf': typeof enToolsPdf;
    };
  }
}
