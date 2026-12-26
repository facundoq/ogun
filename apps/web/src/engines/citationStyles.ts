import chicagoXml from '../assets/csl/chicago-author-date.csl?raw';
import ieeeXml from '../assets/csl/ieee.csl?raw';
import mlaXml from '../assets/csl/modern-language-association.csl?raw';

export type FormattedCitationStyle =
  | 'apa'
  | 'chicago'
  | 'ieee'
  | 'mla'
  | 'harvard'
  | 'vancouver';

const STYLE_TEMPLATE_MAP: Record<FormattedCitationStyle, string> = {
  apa: 'apa',
  chicago: 'chicago',
  ieee: 'ieee',
  mla: 'mla',
  harvard: 'harvard1',
  vancouver: 'vancouver',
};

export function isFormattedCitationStyle(value: string): value is FormattedCitationStyle {
  return Object.prototype.hasOwnProperty.call(STYLE_TEMPLATE_MAP, value);
}

let initPromise: Promise<typeof import('@citation-js/core')> | null = null;

async function loadCitationJs() {
  if (!initPromise) {
    initPromise = (async () => {
      const core = await import('@citation-js/core');
      await import('@citation-js/plugin-csl');
      const cslConfig = core.plugins.config.get('@csl') as
        | { styles?: { add: (name: string, xml: string) => void } }
        | undefined;
      if (cslConfig?.styles) {
        cslConfig.styles.add('chicago', chicagoXml);
        cslConfig.styles.add('ieee', ieeeXml);
        cslConfig.styles.add('mla', mlaXml);
      }
      return core;
    })();
  }
  return initPromise;
}

export async function formatCslJsonAsStyle(
  cslJson: string,
  style: FormattedCitationStyle,
): Promise<string> {
  if (!isFormattedCitationStyle(style)) {
    throw new Error(`Unsupported citation style: "${String(style)}".`);
  }
  const parsed: unknown = JSON.parse(cslJson);
  if (!Array.isArray(parsed) && (parsed === null || typeof parsed !== 'object')) {
    throw new Error('CSL-JSON input must be a JSON object or array.');
  }
  const { Cite } = await loadCitationJs();
  const cite = new Cite(parsed);
  const formatted = cite.format('bibliography', {
    format: 'text',
    template: STYLE_TEMPLATE_MAP[style],
    lang: 'en-US',
  });
  return String(formatted).trim();
}
