import { useEffect } from 'react';
import { useIsToolActive } from './toolChain';
import { CATEGORY_LABELS, type ToolDescriptor } from '../registry/tools';

export const SITE_ORIGIN = 'https://ogun.download';
export const DEFAULT_TITLE = 'Ogun Tools: 100% local and private (95+ Free Local Utilities)';
export const DEFAULT_DESCRIPTION =
  'Ogun Tools is a fast, open-source, 100% local suite of 95+ offline-first tools for PDFs, images, HEIC/AVIF/JXL, chroma key background removal, OCR, video/audio, GIFs, encryption, statistics, and developer workflows. Zero uploads, zero tracking.';

export interface PageSeoConfig {
  title: string;
  description: string;
  path: string;
  keywords?: string[];
  jsonLd?: Record<string, unknown>;
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(url: string): void {
  if (typeof document === 'undefined') return;
  let link = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', url);
}

function upsertJsonLd(data: Record<string, unknown>): void {
  if (typeof document === 'undefined') return;
  let script = document.getElementById('ogun-ld-json') as HTMLScriptElement | null;
  if (!script) {
    script = document.createElement('script');
    script.id = 'ogun-ld-json';
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(data);
}

export function buildToolSeo(tool: ToolDescriptor): PageSeoConfig {
  const canonicalUrl = `${SITE_ORIGIN}${tool.path}`;
  const categoryLabel = CATEGORY_LABELS[tool.category];
  return {
    title: `${tool.name} — Free Local Offline Tool | Ogun Tools`,
    description: `${tool.description} Runs 100% locally in your browser with zero uploads and full offline support.`,
    path: tool.path,
    keywords: [...tool.keywords, categoryLabel.toLowerCase(), 'offline', 'local', 'ogun tools', 'ogun'],
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebApplication',
          name: `${tool.name} — Ogun Tools`,
          url: canonicalUrl,
          applicationCategory: 'UtilitiesApplication',
          operatingSystem: 'Web, Linux, Windows, macOS, Android, iOS',
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
          description: tool.description,
          isPartOf: { '@type': 'WebSite', name: 'Ogun Tools', url: `${SITE_ORIGIN}/` },
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Ogun Tools', item: `${SITE_ORIGIN}/` },
            { '@type': 'ListItem', position: 2, name: categoryLabel, item: `${SITE_ORIGIN}/` },
            { '@type': 'ListItem', position: 3, name: tool.name, item: canonicalUrl },
          ],
        },
      ],
    },
  };
}

export function applyPageSeo(config: PageSeoConfig): void {
  if (typeof document === 'undefined') return;
  const normalizedPath = config.path.startsWith('/') ? config.path : `/${config.path}`;
  const canonicalUrl = `${SITE_ORIGIN}${normalizedPath}`;

  document.title = config.title;
  upsertMeta('name', 'description', config.description);
  if (config.keywords && config.keywords.length > 0) {
    upsertMeta('name', 'keywords', config.keywords.join(', '));
  }
  upsertCanonical(canonicalUrl);

  upsertMeta('property', 'og:title', config.title);
  upsertMeta('property', 'og:description', config.description);
  upsertMeta('property', 'og:url', canonicalUrl);
  upsertMeta('name', 'twitter:title', config.title);
  upsertMeta('name', 'twitter:description', config.description);

  if (config.jsonLd) {
    upsertJsonLd(config.jsonLd);
  }
}

export function usePageSeo(config: PageSeoConfig): void {
  const isToolActive = useIsToolActive();
  const keywordsKey = config.keywords?.join(',') ?? '';
  const jsonLdStr = config.jsonLd ? JSON.stringify(config.jsonLd) : '';

  useEffect(() => {
    if (!isToolActive) return;
    applyPageSeo(config);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isToolActive, config.title, config.description, config.path, keywordsKey, jsonLdStr]);
}
