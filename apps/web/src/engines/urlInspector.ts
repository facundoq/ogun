export interface ParsedUrlInfo {
  href: string;
  protocol: string;
  username: string;
  password: string;
  hostname: string;
  port: string;
  pathname: string;
  search: string;
  hash: string;
  origin: string;
  params: Array<{ key: string; value: string }>;
  isPunycode: boolean;
  hasMixedScripts: boolean;
  warnings: string[];
}

const CYRILLIC_RE = /[\u0400-\u04FF]/;
const GREEK_RE = /[\u0370-\u03FF]/;
const LATIN_RE = /[A-Za-z]/;
const NON_ASCII_RE = /[^\x20-\x7E]/;

export function analyzeUrl(raw: string): ParsedUrlInfo {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('Enter a URL to parse.');
  }
  const url = new URL(trimmed);
  const hostLower = url.hostname.toLowerCase();
  const isPunycode = hostLower.split('.').some((label) => label.startsWith('xn--'));
  const hasLatin = LATIN_RE.test(trimmed);
  const hasCyrillic = CYRILLIC_RE.test(trimmed);
  const hasGreek = GREEK_RE.test(trimmed);
  const hasMixedScripts = (hasLatin && (hasCyrillic || hasGreek)) || (hasCyrillic && hasGreek);

  const warnings: string[] = [];
  if (isPunycode) {
    warnings.push(
      'Contains Punycode (xn--) internationalized domain label — verify hostname carefully for look-alike phishing domains.',
    );
  }
  if (hasMixedScripts) {
    warnings.push(
      'Mixed Unicode scripts detected (Latin + Cyrillic/Greek) — potential IDN homograph attack!',
    );
  }
  if (NON_ASCII_RE.test(url.hostname) && !isPunycode) {
    warnings.push('Hostname contains non-ASCII Unicode characters.');
  }
  if (url.username || url.password) {
    warnings.push(
      'URL contains embedded userinfo (username/password), which can obscure the real target host.',
    );
  }
  if (url.protocol === 'http:') {
    warnings.push('Uses unencrypted HTTP protocol.');
  }

  const params: Array<{ key: string; value: string }> = [];
  url.searchParams.forEach((value, key) => {
    params.push({ key, value });
  });

  return {
    href: url.href,
    protocol: url.protocol,
    username: url.username,
    password: url.password,
    hostname: url.hostname,
    port: url.port,
    pathname: url.pathname,
    search: url.search,
    hash: url.hash,
    origin: url.origin,
    params,
    isPunycode,
    hasMixedScripts,
    warnings,
  };
}

export function rebuildUrlWithParams(
  baseHref: string,
  params: Array<{ key: string; value: string }>,
): string {
  const url = new URL(baseHref);
  url.search = '';
  for (const p of params) {
    if (p.key.length > 0) {
      url.searchParams.append(p.key, p.value);
    }
  }
  return url.href;
}

const HTML_ENTITY_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function encodeHtmlEntities(input: string): string {
  return input.replace(/[&<>"']/g, (ch) => HTML_ENTITY_MAP[ch] ?? ch);
}

const NAMED_DECODE_MAP: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00A0',
  copy: '©',
  reg: '®',
  trade: '™',
  mdash: '—',
  ndash: '–',
  hellip: '…',
};

export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (full, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : full;
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : full;
    }
    return NAMED_DECODE_MAP[entity.toLowerCase()] ?? full;
  });
}

export interface HttpStatusEntry {
  code: number;
  label: string;
  category: '1xx Informational' | '2xx Success' | '3xx Redirection' | '4xx Client Error' | '5xx Server Error';
  description: string;
}

export const HTTP_STATUS_CODES: HttpStatusEntry[] = [
  { code: 100, label: 'Continue', category: '1xx Informational', description: 'Client should continue sending request body.' },
  { code: 101, label: 'Switching Protocols', category: '1xx Informational', description: 'Server accepted protocol upgrade (e.g. WebSocket).' },
  { code: 200, label: 'OK', category: '2xx Success', description: 'Standard successful HTTP response.' },
  { code: 201, label: 'Created', category: '2xx Success', description: 'Request succeeded and created a new resource.' },
  { code: 204, label: 'No Content', category: '2xx Success', description: 'Succeeded with no response body.' },
  { code: 206, label: 'Partial Content', category: '2xx Success', description: 'Returned byte range slice of resource.' },
  { code: 301, label: 'Moved Permanently', category: '3xx Redirection', description: 'Resource permanently relocated to Location header.' },
  { code: 302, label: 'Found', category: '3xx Redirection', description: 'Temporary redirect.' },
  { code: 304, label: 'Not Modified', category: '3xx Redirection', description: 'Cached copy is still valid.' },
  { code: 307, label: 'Temporary Redirect', category: '3xx Redirection', description: 'Temporary redirect preserving HTTP method.' },
  { code: 308, label: 'Permanent Redirect', category: '3xx Redirection', description: 'Permanent redirect preserving HTTP method.' },
  { code: 400, label: 'Bad Request', category: '4xx Client Error', description: 'Malformed syntax or invalid request parameters.' },
  { code: 401, label: 'Unauthorized', category: '4xx Client Error', description: 'Authentication required or failed.' },
  { code: 403, label: 'Forbidden', category: '4xx Client Error', description: 'Authenticated client lacks permission.' },
  { code: 404, label: 'Not Found', category: '4xx Client Error', description: 'Requested resource does not exist.' },
  { code: 405, label: 'Method Not Allowed', category: '4xx Client Error', description: 'HTTP verb is not supported on this route.' },
  { code: 408, label: 'Request Timeout', category: '4xx Client Error', description: 'Server timed out waiting for client.' },
  { code: 409, label: 'Conflict', category: '4xx Client Error', description: 'Request conflicts with current resource state.' },
  { code: 413, label: 'Payload Too Large', category: '4xx Client Error', description: 'Request body exceeds server limit.' },
  { code: 415, label: 'Unsupported Media Type', category: '4xx Client Error', description: 'Content-Type format is not supported.' },
  { code: 422, label: 'Unprocessable Content', category: '4xx Client Error', description: 'Semantically invalid payload.' },
  { code: 429, label: 'Too Many Requests', category: '4xx Client Error', description: 'Rate limit exceeded.' },
  { code: 500, label: 'Internal Server Error', category: '5xx Server Error', description: 'Unexpected server-side error.' },
  { code: 502, label: 'Bad Gateway', category: '5xx Server Error', description: 'Invalid response from upstream server.' },
  { code: 503, label: 'Service Unavailable', category: '5xx Server Error', description: 'Server temporarily overloaded or in maintenance.' },
  { code: 504, label: 'Gateway Timeout', category: '5xx Server Error', description: 'Upstream server did not respond in time.' },
];
