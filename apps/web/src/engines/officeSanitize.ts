import DOMPurify from 'dompurify';

const SAFE_DATA_IMAGE_RE =
  /^data:image\/(?:png|jpe?g|gif|webp|bmp);base64,[A-Za-z0-9+/=\s]+$/i;

const ALLOWED_INLINE_STYLE_PROPS = new Set([
  'color',
  'background-color',
  'background',
  'font-size',
  'font-weight',
  'font-style',
  'font-family',
  'text-decoration',
  'text-align',
  'vertical-align',
  'line-height',
  'letter-spacing',
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'border',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'border-color',
  'border-width',
  'border-style',
  'border-collapse',
  'border-spacing',
  'border-radius',
  'width',
  'height',
  'min-width',
  'max-width',
  'min-height',
  'text-indent',
  'white-space',
  'word-break',
  'list-style',
  'list-style-type',
  'opacity',
  'display',
  'box-sizing',
]);

const UNSAFE_STYLE_VALUE_RE = /(?:url\s*\(|expression\s*\(|@import|javascript:|vbscript:|behavior\s*:|-moz-binding)/i;

/**
 * Strictly validates that an image source is a raster inline base64 data URI.
 * Blocks remote `http(s):`, protocol-relative `//`, `javascript:`, `file:`, and `data:image/svg+xml`.
 */
export function isSafeDataImageUrl(src: string): boolean {
  const trimmed = src.trim();
  return SAFE_DATA_IMAGE_RE.test(trimmed);
}

/**
 * Strips remote fetches, `@import` rules, SVG data URLs, and legacy CSS script vectors
 * from stylesheet text while keeping safe inline base64 raster data URLs.
 */
export function sanitizeCssText(css: string): string {
  if (!css) return '';
  let out = css;
  // Remove CSS comments first so obfuscated tokens cannot evade checks
  out = out.replace(/\/\*[\s\S]*?\*\//g, '');
  // Drop @import rules completely
  out = out.replace(/@import\b[^;]*;?/gi, '');
  // Drop @font-face blocks that might try external fetches
  out = out.replace(/@font-face\s*\{[^}]*\}/gi, '');
  // Strip legacy script / binding declarations
  out = out.replace(/expression\s*\([^)]*\)/gi, 'none');
  out = out.replace(/-moz-binding\s*:[^;}\n]*/gi, '');
  out = out.replace(/behavior\s*:[^;}\n]*/gi, '');
  // Allow url(...) only for safe raster base64 data URIs
  out = out.replace(/url\(\s*(['"]?)([\s\S]*?)\1\s*\)/gi, (_full, _q, rawUrl: string) => {
    const candidate = rawUrl.trim();
    if (isSafeDataImageUrl(candidate)) {
      return `url("${candidate.replace(/\s+/g, '')}")`;
    }
    return 'none';
  });
  return out;
}

/**
 * Keeps only allowlisted visual layout/typography CSS declarations with safe values.
 */
export function sanitizeInlineStyle(styleText: string): string {
  if (!styleText) return '';
  const kept: string[] = [];
  for (const decl of styleText.split(';')) {
    const colon = decl.indexOf(':');
    if (colon <= 0) continue;
    const prop = decl.slice(0, colon).trim().toLowerCase();
    const val = decl.slice(colon + 1).trim();
    if (!prop || !val) continue;
    if (!ALLOWED_INLINE_STYLE_PROPS.has(prop)) continue;
    if (UNSAFE_STYLE_VALUE_RE.test(val)) continue;
    kept.push(`${prop}: ${val}`);
  }
  return kept.join('; ');
}

function isSafeHref(href: string): { safe: boolean; external: boolean } {
  const trimmed = href.trim();
  if (!trimmed) return { safe: false, external: false };
  if (trimmed.startsWith('#')) return { safe: true, external: false };
  if (/^https?:\/\//i.test(trimmed)) return { safe: true, external: true };
  if (/^mailto:/i.test(trimmed)) return { safe: true, external: false };
  return { safe: false, external: false };
}

/**
 * Sanitizes HTML produced from untrusted local documents (DOCX, ODT, RTF, EPUB,
 * Markdown, HTML, MHTML, PPTX, ODP) using DOMPurify plus strict offline post-processing.
 */
export function sanitizeOfficeHtml(
  rawHtml: string,
  opts?: { allowInlineStyle?: boolean },
): string {
  if (!rawHtml) return '';
  const allowInlineStyle = Boolean(opts?.allowInlineStyle);

  const forbidAttr = [
    'onerror',
    'onload',
    'onclick',
    'onmouseover',
    'onfocus',
    'onblur',
    'onmouseenter',
    'onmouseleave',
    'srcset',
    'poster',
    'formaction',
    'xlink:href',
  ];
  if (!allowInlineStyle) {
    forbidAttr.push('style');
  }

  const purified = DOMPurify.sanitize(rawHtml, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: [
      'script',
      'style',
      'iframe',
      'object',
      'embed',
      'form',
      'input',
      'button',
      'textarea',
      'select',
      'base',
      'link',
      'meta',
      'audio',
      'video',
      'source',
      'track',
    ],
    FORBID_ATTR: forbidAttr,
  });

  if (typeof DOMParser === 'undefined') {
    return purified;
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(`<body>${purified}</body>`, 'text/html');
  const body = doc.body;

  // Block remote/SVG/unsafe image URLs so zero network requests ever occur
  for (const img of Array.from(body.querySelectorAll('img'))) {
    const src = img.getAttribute('src') ?? '';
    if (!isSafeDataImageUrl(src)) {
      img.removeAttribute('src');
      const alt = img.getAttribute('alt')?.trim();
      img.setAttribute('data-ogun-blocked-img', 'true');
      if (alt) {
        const fallback = doc.createElement('span');
        fallback.className = 'ogun-blocked-image-note';
        fallback.textContent = `[Image omitted: ${alt}]`;
        img.replaceWith(fallback);
      } else {
        img.remove();
      }
    }
  }

  // Enforce safe anchor hrefs and noopener/noreferrer for external links
  for (const anchor of Array.from(body.querySelectorAll('a'))) {
    const href = anchor.getAttribute('href') ?? '';
    const check = isSafeHref(href);
    if (!check.safe) {
      anchor.removeAttribute('href');
    } else if (check.external) {
      anchor.setAttribute('target', '_blank');
      anchor.setAttribute('rel', 'noopener noreferrer');
    }
  }

  // Strictly filter inline style attributes when enabled
  for (const el of Array.from(body.querySelectorAll('[style]'))) {
    if (!allowInlineStyle) {
      el.removeAttribute('style');
      continue;
    }
    const cleaned = sanitizeInlineStyle(el.getAttribute('style') ?? '');
    if (cleaned) {
      el.setAttribute('style', cleaned);
    } else {
      el.removeAttribute('style');
    }
  }

  return body.innerHTML;
}

/**
 * Removes all `<mark class="ogun-find-hit">` wrappers inserted by `highlightSearchInContainer`.
 */
export function clearSearchHighlights(root: HTMLElement): void {
  const marks = Array.from(root.querySelectorAll('mark.ogun-find-hit'));
  for (const mark of marks) {
    const parent = mark.parentNode;
    if (!parent) continue;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
    parent.normalize();
  }
}

/**
 * Safely wraps matching text-node substrings in `<mark class="ogun-find-hit">` without `innerHTML`.
 * Returns the total number of highlighted matches.
 */
export function highlightSearchInContainer(
  root: HTMLElement,
  query: string,
  activeIndex = 0,
): number {
  clearSearchHighlights(root);
  const needle = query.trim().toLowerCase();
  if (!needle) return 0;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      const tag = parent.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') {
        return NodeFilter.FILTER_REJECT;
      }
      if (!node.nodeValue || !node.nodeValue.toLowerCase().includes(needle)) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const matchingNodes: Text[] = [];
  let current = walker.nextNode();
  while (current) {
    matchingNodes.push(current as Text);
    current = walker.nextNode();
  }

  const createdMarks: HTMLElement[] = [];
  for (const textNode of matchingNodes) {
    const raw = textNode.nodeValue ?? '';
    const lower = raw.toLowerCase();
    const frag = document.createDocumentFragment();
    let cursor = 0;

    while (cursor < raw.length) {
      const idx = lower.indexOf(needle, cursor);
      if (idx < 0) {
        frag.appendChild(document.createTextNode(raw.slice(cursor)));
        break;
      }
      if (idx > cursor) {
        frag.appendChild(document.createTextNode(raw.slice(cursor, idx)));
      }
      const mark = document.createElement('mark');
      mark.className = 'ogun-find-hit';
      mark.textContent = raw.slice(idx, idx + needle.length);
      frag.appendChild(mark);
      createdMarks.push(mark);
      cursor = idx + needle.length;
    }

    textNode.parentNode?.replaceChild(frag, textNode);
  }

  if (createdMarks.length > 0) {
    const wrapped = ((activeIndex % createdMarks.length) + createdMarks.length) % createdMarks.length;
    const active = createdMarks[wrapped];
    active.classList.add('ogun-find-hit-active');
    if (typeof active.scrollIntoView === 'function') {
      active.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }

  return createdMarks.length;
}
