import DOMPurify from 'dompurify';

export interface MarkdownHeading {
  level: number;
  text: string;
}

/**
 * Sanitizes HTML produced from Markdown so script injection, event handlers,
 * `javascript:` URLs, and unsafe embeds can never execute in the live preview pane.
 */
export function sanitizeMarkdownHtml(html: string): string {
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus', 'style'],
  });
}

/**
 * Extracts ATX headings (`#` .. `######`) from Markdown source for the TOC outline.
 */
export function extractMarkdownHeadings(markdown: string): MarkdownHeading[] {
  const headings: MarkdownHeading[] = [];
  let inFence = false;
  for (const line of markdown.split(/\r?\n/)) {
    if (/^\s*(`{3,}|~{3,})/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const m = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (m) {
      headings.push({
        level: m[1].length,
        text: m[2].trim(),
      });
    }
  }
  return headings;
}
