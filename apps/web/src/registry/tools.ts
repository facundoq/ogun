import type { ToolIconName } from '../components/ui/ToolIcon';

export type ToolCategory =
  | 'crypto'
  | 'text'
  | 'math'
  | 'network'
  | 'dev'
  | 'time'
  | 'everyday'
  | 'design'
  | 'doc'
  | 'image'
  | 'gif'
  | 'pdf'
  | 'archive'
  | 'media';

export interface ToolDescriptor {
  id: string;
  name: string;
  category: ToolCategory;
  icon: ToolIconName;
  description: string;
  path: string;
  aliases: string[];
  engineDomain: string;
  keywords: string[];
  acceptedMimeTypes?: string[];
  cliTemplate: (opts?: Record<string, string | number | boolean | undefined>) => string | undefined;
}

export const TOOL_CATEGORIES: { id: 'all' | ToolCategory; label: string; emoji: string }[] = [
  { id: 'all', label: 'All Tools', emoji: '🧰' },
  { id: 'crypto', label: 'Crypto & Security', emoji: '🔐' },
  { id: 'text', label: 'Text & Code', emoji: '📝' },
  { id: 'math', label: 'Math', emoji: '🧮' },
  { id: 'network', label: 'Network', emoji: '🌐' },
  { id: 'dev', label: 'Software Development', emoji: '💻' },
  { id: 'time', label: 'Time', emoji: '⏰' },
  { id: 'everyday', label: 'Everyday', emoji: '🧭' },
  { id: 'design', label: 'Design & Color', emoji: '🎨' },
  { id: 'doc', label: 'Docs & Data', emoji: '📄' },
  { id: 'image', label: 'Images', emoji: '🖼️' },
  { id: 'gif', label: 'GIF', emoji: '🎞️' },
  { id: 'pdf', label: 'PDF', emoji: '📕' },
  { id: 'archive', label: 'Archives', emoji: '📦' },
  { id: 'media', label: 'Video & Audio', emoji: '🎬' },
];

export const CATEGORY_EMOJIS: Record<ToolCategory, string> = {
  crypto: '🔐',
  text: '📝',
  math: '🧮',
  network: '🌐',
  dev: '💻',
  time: '⏰',
  everyday: '🧭',
  design: '🎨',
  doc: '📄',
  image: '🖼️',
  gif: '🎞️',
  pdf: '📕',
  archive: '📦',
  media: '🎬',
};

export interface CategoryColorTokens {
  color: string;
  soft: string;
  border: string;
  onSolid: string;
}

export const CATEGORY_COLORS: Record<ToolCategory, CategoryColorTokens> = {
  crypto: {
    color: 'var(--cat-crypto)',
    soft: 'var(--cat-crypto-soft)',
    border: 'var(--cat-crypto-border)',
    onSolid: 'var(--cat-on-solid)',
  },
  text: {
    color: 'var(--cat-text)',
    soft: 'var(--cat-text-soft)',
    border: 'var(--cat-text-border)',
    onSolid: 'var(--cat-on-solid)',
  },
  math: {
    color: 'var(--cat-math)',
    soft: 'var(--cat-math-soft)',
    border: 'var(--cat-math-border)',
    onSolid: 'var(--cat-on-solid)',
  },
  network: {
    color: 'var(--cat-network)',
    soft: 'var(--cat-network-soft)',
    border: 'var(--cat-network-border)',
    onSolid: 'var(--cat-on-solid)',
  },
  dev: {
    color: 'var(--cat-dev)',
    soft: 'var(--cat-dev-soft)',
    border: 'var(--cat-dev-border)',
    onSolid: 'var(--cat-on-solid)',
  },
  time: {
    color: 'var(--cat-time)',
    soft: 'var(--cat-time-soft)',
    border: 'var(--cat-time-border)',
    onSolid: 'var(--cat-on-solid)',
  },
  everyday: {
    color: 'var(--cat-everyday)',
    soft: 'var(--cat-everyday-soft)',
    border: 'var(--cat-everyday-border)',
    onSolid: 'var(--cat-on-solid)',
  },
  design: {
    color: 'var(--cat-design)',
    soft: 'var(--cat-design-soft)',
    border: 'var(--cat-design-border)',
    onSolid: 'var(--cat-on-solid)',
  },
  doc: {
    color: 'var(--cat-doc)',
    soft: 'var(--cat-doc-soft)',
    border: 'var(--cat-doc-border)',
    onSolid: 'var(--cat-on-solid)',
  },
  image: {
    color: 'var(--cat-image)',
    soft: 'var(--cat-image-soft)',
    border: 'var(--cat-image-border)',
    onSolid: 'var(--cat-on-solid)',
  },
  gif: {
    color: 'var(--cat-gif)',
    soft: 'var(--cat-gif-soft)',
    border: 'var(--cat-gif-border)',
    onSolid: 'var(--cat-on-solid)',
  },
  pdf: {
    color: 'var(--cat-pdf)',
    soft: 'var(--cat-pdf-soft)',
    border: 'var(--cat-pdf-border)',
    onSolid: 'var(--cat-on-solid)',
  },
  archive: {
    color: 'var(--cat-archive)',
    soft: 'var(--cat-archive-soft)',
    border: 'var(--cat-archive-border)',
    onSolid: 'var(--cat-on-solid)',
  },
  media: {
    color: 'var(--cat-media)',
    soft: 'var(--cat-media-soft)',
    border: 'var(--cat-media-border)',
    onSolid: 'var(--cat-on-solid)',
  },
};

export const CATEGORY_LABELS: Record<ToolCategory, string> = {
  crypto: 'Crypto & Security',
  text: 'Text & Code',
  math: 'Math',
  network: 'Network',
  dev: 'Software Development',
  time: 'Time',
  everyday: 'Everyday',
  design: 'Design & Color',
  doc: 'Docs & Data',
  image: 'Images',
  gif: 'GIF',
  pdf: 'PDF',
  archive: 'Archives',
  media: 'Video & Audio',
};

export const TOOL_REGISTRY: ToolDescriptor[] = [
  // ── Crypto & Security (7) ──
  {
    id: 'crypto-hash',
    name: 'Hash & Checksum Generator',
    category: 'crypto',
    icon: 'hash',
    description: 'Compute and verify BLAKE3, SHA-256, SHA-512, SHA-1, and MD5 hashes locally for text or files.',
    path: '/hash',
    aliases: ['/checksum', '/sha256', '/blake3', '/md5'],
    engineDomain: 'crypto',
    keywords: ['hash', 'checksum', 'blake3', 'sha256', 'sha512', 'sha1', 'md5', 'digest', 'verify'],
    acceptedMimeTypes: ['*/*'],
    cliTemplate: (opts = {}) => {
      const algo = opts.algo ?? 'blake3';
      const target = opts.file ?? '-';
      return opts.all
        ? `ogun crypto hash ${target} --all`
        : `ogun crypto hash ${target} --algo ${algo}`;
    },
  },
  {
    id: 'crypto-id',
    name: 'UUID, ULID & NanoID Generator',
    category: 'crypto',
    icon: 'password-fingerprint',
    description: 'Generate bulk UUID v4/v7, ULIDs, and custom NanoIDs locally with zero network calls.',
    path: '/uuid',
    aliases: ['/id', '/ulid', '/nanoid'],
    engineDomain: 'crypto',
    keywords: ['uuid', 'uuidv4', 'uuidv7', 'ulid', 'nanoid', 'id', 'identifier', 'random'],
    cliTemplate: (opts = {}) => {
      const mode = opts.mode ?? 'uuidv7';
      const count = opts.count ?? 5;
      if (mode === 'nanoid') {
        return `ogun crypto nanoid --length ${opts.length ?? 21} --count ${count}`;
      }
      if (mode === 'ulid') return `ogun crypto ulid --count ${count}`;
      return `ogun crypto uuid --version ${mode === 'uuidv7' ? 7 : 4} --count ${count}`;
    },
  },
  {
    id: 'crypto-password',
    name: 'Password, Passphrase & PIN Generator',
    category: 'crypto',
    icon: 'password',
    description: 'Generate cryptographically secure passwords, Diceware passphrases, and numeric PINs with entropy stats.',
    path: '/password',
    aliases: ['/passphrase', '/pin'],
    engineDomain: 'crypto',
    keywords: ['password', 'passphrase', 'diceware', 'pin', 'entropy', 'random', 'secret'],
    cliTemplate: (opts = {}) => {
      const mode = opts.mode ?? 'password';
      const count = opts.count ?? 5;
      if (mode === 'passphrase') {
        return `ogun crypto passphrase --words ${opts.words ?? 6} --count ${count}`;
      }
      if (mode === 'pin') {
        return `ogun crypto pin --length ${opts.length ?? 6} --count ${count}`;
      }
      return `ogun crypto password --length ${opts.length ?? 24} --count ${count}`;
    },
  },
  {
    id: 'crypto-jwt',
    name: 'JWT Decoder & Inspector',
    category: 'crypto',
    icon: 'certificate',
    description: 'Decode JWT headers/payloads, inspect expiration countdowns, and verify HS256/384/512 signatures offline.',
    path: '/jwt',
    aliases: ['/token'],
    engineDomain: 'crypto',
    keywords: ['jwt', 'token', 'json web token', 'decode', 'hs256', 'claims', 'auth'],
    cliTemplate: () => `ogun crypto jwt "<token>" --json`,
  },
  {
    id: 'crypto-encode',
    name: 'Base64, Base58, Hex & URL Encoder',
    category: 'crypto',
    icon: 'binary',
    description: 'Encode or decode text and binary files into Base64, Base64URL, Base58, Hex, URL encoding, and Data URIs.',
    path: '/base64',
    aliases: ['/encode', '/decode', '/base58', '/urlencode'],
    engineDomain: 'crypto',
    keywords: ['base64', 'base58', 'hex', 'url', 'data-uri', 'encode', 'decode'],
    acceptedMimeTypes: ['*/*'],
    cliTemplate: (opts = {}) =>
      `ogun crypto ${opts.direction ?? 'encode'} - --format ${opts.format ?? 'base64'}`,
  },
  {
    id: 'crypto-encrypt',
    name: 'Local File Encryption',
    category: 'crypto',
    icon: 'shield-lock',
    description:
      'Encrypt and decrypt sensitive files or notes locally with Age, AES-256-GCM, XChaCha20-Poly1305, ChaCha20-Poly1305, or OpenSSL AES-256-CBC.',
    path: '/encrypt',
    aliases: ['/decrypt', '/age', '/aes', '/chacha20', '/xchacha20', '/openssl'],
    engineDomain: 'crypto',
    keywords: [
      'encrypt',
      'decrypt',
      'age',
      'aes',
      'aes-256-gcm',
      'aes-256-cbc',
      'chacha20',
      'xchacha20',
      'poly1305',
      'openssl',
      'cipher',
      'privacy',
    ],
    acceptedMimeTypes: ['*/*'],
    cliTemplate: (opts = {}) =>
      opts.action === 'decrypt'
        ? `ogun crypto decrypt input.age --passphrase "..." -o output.bin`
        : `ogun crypto encrypt input.txt --algo ${opts.algorithm ?? 'age-armor'} --passphrase "..." -o secret.${opts.ext ?? 'age'}`,
  },
  {
    id: 'crypto-keygen',
    name: 'SSH Keypair Generator (Ed25519)',
    category: 'crypto',
    icon: 'key',
    description: 'Generate local OpenSSH Ed25519 public/private keypairs and SHA-256 fingerprints offline.',
    path: '/ssh',
    aliases: ['/keygen', '/ed25519'],
    engineDomain: 'crypto',
    keywords: ['ssh', 'keygen', 'ed25519', 'openssh', 'keypair', 'fingerprint'],
    cliTemplate: (opts = {}) => `ogun crypto keygen --comment "${opts.comment ?? 'user@ogun.local'}"`,
  },
  {
    id: 'crypto-totp',
    name: 'TOTP / 2FA Code Generator & otpauth Tester',
    category: 'crypto',
    icon: 'shield-check',
    description: 'Generate live RFC 6238 TOTP codes, inspect otpauth:// URIs, and export QR codes ephemerally offline.',
    path: '/totp',
    aliases: ['/2fa', '/otp', '/otpauth'],
    engineDomain: 'crypto',
    keywords: ['totp', 'hotp', '2fa', 'otp', 'otpauth', 'authenticator', 'rfc6238', 'mfa'],
    cliTemplate: (opts = {}) =>
      `ogun crypto totp --secret "${opts.secret ?? 'JBSWY3DPEHPK3PXP'}" --algo ${opts.algorithm ?? 'sha1'}`,
  },
  {
    id: 'crypto-cert',
    name: 'X.509 / TLS Certificate & PEM Inspector',
    category: 'crypto',
    icon: 'certificate-2',
    description: 'Inspect PEM certificate chains and DER X.509 certs offline — subject, issuer, SANs, expiry, and fingerprints.',
    path: '/cert',
    aliases: ['/x509', '/ssl-cert', '/tls-cert', '/pem'],
    engineDomain: 'crypto',
    keywords: ['x509', 'tls', 'ssl', 'certificate', 'pem', 'der', 'crt', 'san', 'fingerprint', 'chain'],
    acceptedMimeTypes: ['.pem', '.crt', '.cer', '.der'],
    cliTemplate: () => `ogun crypto cert server.pem --json`,
  },

  // ── Text & Code (12) ──
  {
    id: 'text-formatter',
    name: 'Code & Data Formatter',
    category: 'text',
    icon: 'braces',
    description: 'Pretty-print and minify JSON, YAML, XML, SQL, JS/TS, HTML, CSS, and CSV offline.',
    path: '/format',
    aliases: ['/fmt', '/json', '/yaml', '/xml', '/sql', '/prettier'],
    engineDomain: 'text',
    keywords: ['format', 'prettier', 'json', 'yaml', 'xml', 'sql', 'minify', 'beautify', 'code'],
    cliTemplate: (opts = {}) =>
      `ogun text fmt - --lang ${opts.lang ?? 'json'}${opts.minify ? ' --minify' : ''}`,
  },
  {
    id: 'text-counter',
    name: 'Word & Character Counter',
    category: 'text',
    icon: 'typography',
    description: 'Live Unicode grapheme, word, character, sentence, paragraph, line, and reading/speaking time metrics.',
    path: '/count',
    aliases: ['/words', '/counter'],
    engineDomain: 'text',
    keywords: ['word count', 'character', 'grapheme', 'reading time', 'sentences', 'lines', 'stats'],
    cliTemplate: () => `ogun text stats - --json`,
  },
  {
    id: 'text-case',
    name: 'Case Converter',
    category: 'text',
    icon: 'letter-case',
    description: 'Convert text instantly across 10 writing and code cases: camelCase, PascalCase, snake_case, kebab-case, and more.',
    path: '/case',
    aliases: ['/camelcase', '/snakecase'],
    engineDomain: 'text',
    keywords: ['case', 'camelcase', 'pascalcase', 'snake_case', 'kebab-case', 'uppercase', 'lowercase', 'title case'],
    cliTemplate: () => `ogun text case - --all`,
  },
  {
    id: 'text-diff',
    name: 'Text & File Diff Checker',
    category: 'text',
    icon: 'git-compare',
    description: 'Compare two text blocks with Myers or Patience diff algorithms and copy unified patches.',
    path: '/diff',
    aliases: ['/compare', '/patch'],
    engineDomain: 'text',
    keywords: ['diff', 'compare', 'patch', 'myers', 'patience', 'changes'],
    cliTemplate: (opts = {}) =>
      `ogun text diff before.txt after.txt${opts.patience ? ' --patience' : ''}`,
  },
  {
    id: 'text-regex',
    name: 'Regex Tester & AST Explainer',
    category: 'text',
    icon: 'regex',
    description: 'Test Rust or JS regular expressions with capture groups, replacement preview, and AST explanation.',
    path: '/regex',
    aliases: ['/regexp'],
    engineDomain: 'text',
    keywords: ['regex', 'regexp', 'pattern', 'match', 'capture', 'ast', 'explain'],
    cliTemplate: (opts = {}) =>
      `ogun text regex "${opts.pattern ?? '\\\\w+'}" - --flags ${opts.flags ?? 'g'}`,
  },
  {
    id: 'text-cron',
    name: 'Cron Parser & Schedule Preview',
    category: 'text',
    icon: 'clock-code',
    description: 'Translate cron expressions to plain English and inspect upcoming UTC execution timestamps.',
    path: '/cron',
    aliases: ['/crontab', '/schedule'],
    engineDomain: 'text',
    keywords: ['cron', 'schedule', 'crontab', 'timer', 'next run'],
    cliTemplate: (opts = {}) =>
      `ogun text cron "${opts.expr ?? '*/15 * * * *'}" --count ${opts.count ?? 5}`,
  },
  {
    id: 'text-lines',
    name: 'Line Sorter & Deduplicator',
    category: 'text',
    icon: 'sort-lines',
    description: 'Sort lines alphabetically or numerically, deduplicate, trim whitespace, and remove blank lines live.',
    path: '/lines',
    aliases: ['/sort-lines', '/dedupe'],
    engineDomain: 'text',
    keywords: ['lines', 'dedupe', 'sort', 'unique', 'trim', 'reverse', 'list'],
    cliTemplate: (opts = {}) =>
      `ogun text lines -${opts.dedupe === false ? '' : ' --dedupe'} --sort ${opts.sort ?? 'asc'}`,
  },
  {
    id: 'text-replace',
    name: 'Find & Replace',
    category: 'text',
    icon: 'replace',
    description: 'Search and replace plain text or regular expressions live with instant preview.',
    path: '/replace',
    aliases: ['/find-replace'],
    engineDomain: 'text',
    keywords: ['find', 'replace', 'search', 'substitute', 'regex', 'text'],
    cliTemplate: () => `ogun text replace - --find "foo" --replace "bar"`,
  },
  {
    id: 'text-slug',
    name: 'URL Slug & Safe Filename Generator',
    category: 'text',
    icon: 'link',
    description: 'Turn titles and Unicode strings into clean URL slugs and cross-platform safe filenames.',
    path: '/slug',
    aliases: ['/filename'],
    engineDomain: 'text',
    keywords: ['slug', 'url', 'permalink', 'filename', 'sanitize'],
    cliTemplate: () => `ogun text slug "Hello World!"`,
  },
  {
    id: 'text-accents',
    name: 'Accent & Diacritics Stripper',
    category: 'text',
    icon: 'abc',
    description: 'Strip accents and diacritics from Unicode text to produce clean ASCII output.',
    path: '/accents',
    aliases: ['/diacritics'],
    engineDomain: 'text',
    keywords: ['accents', 'diacritics', 'ascii', 'normalize', 'unicode', 'strip'],
    cliTemplate: () => `ogun text strip-accents -`,
  },
  {
    id: 'text-lorem',
    name: 'Lorem Ipsum & Mock JSON Generator',
    category: 'text',
    icon: 'pilcrow',
    description: 'Generate placeholder paragraphs, sentences, words, or structured mock JSON datasets offline.',
    path: '/lorem',
    aliases: ['/mock-json', '/fake-data'],
    engineDomain: 'text',
    keywords: ['lorem', 'ipsum', 'placeholder', 'mock', 'fake', 'json', 'dummy'],
    cliTemplate: (opts = {}) => `ogun text lorem --count ${opts.count ?? 3}`,
  },
  {
    id: 'text-md-table',
    name: 'CSV to Markdown Table',
    category: 'text',
    icon: 'table',
    description: 'Convert CSV or tabular data into cleanly aligned GitHub-flavored Markdown tables.',
    path: '/md-table',
    aliases: ['/markdown-table'],
    engineDomain: 'text',
    keywords: ['markdown', 'table', 'csv', 'gfm', 'pipe'],
    cliTemplate: () => `ogun text md-table data.csv`,
  },

  // ── Math (4) ──
  {
    id: 'calc-scientific',
    name: 'Scientific Calculator',
    category: 'math',
    icon: 'calculator',
    description: 'Evaluate scientific math expressions with trig, logarithms, roots, powers, and constants locally.',
    path: '/calc',
    aliases: ['/math'],
    engineDomain: 'util',
    keywords: ['calculator', 'math', 'scientific', 'expression', 'eval', 'trig', 'sqrt'],
    cliTemplate: (opts = {}) => `ogun calc eval "${opts.expr ?? '2 + 3 * 4'}"`,
  },
  {
    id: 'calc-units',
    name: 'Unit Converter',
    category: 'math',
    icon: 'ruler',
    description: 'Convert length, weight, temperature, volume, speed, area, digital data, and time units offline.',
    path: '/units',
    aliases: ['/convert'],
    engineDomain: 'util',
    keywords: ['unit', 'convert', 'length', 'weight', 'temperature', 'volume', 'speed', 'area', 'data'],
    cliTemplate: (opts = {}) =>
      `ogun calc unit ${opts.unitCat ?? 'length'} ${opts.unitVal ?? 1} ${opts.unitFrom ?? 'km'} ${opts.unitTo ?? 'mi'}`,
  },
  {
    id: 'calc-stats',
    name: 'Statistical Toolbox',
    category: 'math',
    icon: 'chart-histogram',
    description:
      'Plot 1D/2D datasets (histogram + KDE, box plot, ECDF, scatter + linear regression, residuals) and compute mean, median, quartiles, std dev, variance, correlation, and outliers locally.',
    path: '/stats',
    aliases: ['/statistics', '/plot', '/boxplot'],
    engineDomain: 'util',
    keywords: [
      'statistics',
      'stats',
      'mean',
      'median',
      'mode',
      'quartiles',
      'percentiles',
      'std',
      'standard deviation',
      'variance',
      'iqr',
      'mad',
      'skewness',
      'kurtosis',
      'outliers',
      'histogram',
      'kde',
      'boxplot',
      'ecdf',
      'scatter',
      'regression',
      'correlation',
      'pearson',
      'spearman',
      'plot',
      'chart',
      'data',
    ],
    acceptedMimeTypes: ['.csv', '.tsv', '.txt', '.json', 'text/csv', 'text/plain', 'application/json'],
    cliTemplate: () => undefined,
  },
  {
    id: 'calc-compound',
    name: 'Compound Interest Calculator',
    category: 'math',
    icon: 'trending-up',
    description:
      'Calculate compound interest growth with regular contributions, compounding frequencies, APY, inflation adjustment, interactive charts, and CSV schedule export locally.',
    path: '/compound-interest',
    aliases: ['/compound', '/interest', '/roi'],
    engineDomain: 'util',
    keywords: [
      'compound',
      'interest',
      'investment',
      'savings',
      'finance',
      'apr',
      'apy',
      'cagr',
      'return',
      'retirement',
      'inflation',
      'contribution',
      'growth',
      'future value',
      'roi',
      'math',
    ],
    cliTemplate: () => undefined,
  },
  {
    id: 'calc-loan',
    name: 'Loan, Mortgage & Amortization Calculator',
    category: 'math',
    icon: 'home-dollar',
    description: 'Calculate loan/mortgage payments, extra-payment interest savings, payoff charts, and CSV amortization schedules locally.',
    path: '/loan',
    aliases: ['/mortgage', '/amortization', '/debt-calc'],
    engineDomain: 'util',
    keywords: ['loan', 'mortgage', 'amortization', 'apr', 'interest', 'payment', 'debt', 'finance'],
    cliTemplate: () => undefined,
  },

  // ── Network (2) ──
  {
    id: 'calc-subnet',
    name: 'CIDR & Subnet Calculator',
    category: 'network',
    icon: 'network',
    description: 'Compute IPv4 and IPv6 CIDR subnets, host ranges, broadcast addresses, netmasks, and wildcards.',
    path: '/subnet',
    aliases: ['/cidr', '/network'],
    engineDomain: 'util',
    keywords: ['cidr', 'subnet', 'ipv4', 'ipv6', 'netmask', 'wildcard', 'network'],
    cliTemplate: (opts = {}) => `ogun calc subnet ${opts.cidr ?? '192.168.1.42/24'} --json`,
  },
  {
    id: 'net-url',
    name: 'URL Parser, Punycode, HTML Entities & UA Inspector',
    category: 'network',
    icon: 'world-search',
    description: 'Dissect URLs & query params, detect Punycode/IDN homographs, escape HTML entities, browse HTTP codes, and parse User-Agents offline.',
    path: '/url-parser',
    aliases: ['/url-inspect', '/punycode', '/html-entities', '/user-agent'],
    engineDomain: 'util',
    keywords: ['url', 'query', 'punycode', 'idn', 'homograph', 'html entities', 'http status', 'user-agent', 'ua'],
    cliTemplate: () => undefined,
  },

  // ── Software Development (5) ──
  {
    id: 'calc-programmer',
    name: 'Programmer & Bitwise Calculator',
    category: 'dev',
    icon: 'binary',
    description: 'Convert integers across DEC, HEX, BIN, and OCT and run bitwise AND, OR, XOR, NOT, and shift ops.',
    path: '/programmer',
    aliases: ['/bitwise'],
    engineDomain: 'util',
    keywords: ['programmer', 'bitwise', 'hex', 'binary', 'octal', 'decimal', 'xor', 'shift'],
    cliTemplate: (opts = {}) => `ogun calc eval "${opts.expr ?? '0xFF & 0x0F'}"`,
  },
  {
    id: 'calc-chmod',
    name: 'Chmod / Unix Permission Calculator',
    category: 'dev',
    icon: 'lock-access',
    description: 'Interactive Unix permission matrix converting between octal (755) and symbolic (rwxr-xr-x).',
    path: '/chmod',
    aliases: ['/permissions'],
    engineDomain: 'util',
    keywords: ['chmod', 'permissions', 'unix', 'linux', 'octal', '755', '644'],
    cliTemplate: (opts = {}) => `ogun calc chmod ${opts.mode ?? '755'}`,
  },
  {
    id: 'barcode-generate',
    name: 'QR Code & Barcode Generator',
    category: 'dev',
    icon: 'qrcode',
    description: 'Generate crisp SVG and PNG QR, Code 128, EAN-13, UPC-A, and DataMatrix codes offline.',
    path: '/qr',
    aliases: ['/barcode', '/qrcode', '/ean', '/upc'],
    engineDomain: 'util',
    keywords: ['qr', 'qrcode', 'barcode', 'ean13', 'upca', 'code128', 'datamatrix', 'generate'],
    cliTemplate: (opts = {}) =>
      `ogun barcode generate "${opts.content ?? 'https://ogun.local'}" --format ${opts.format ?? 'qr'} -o code.png`,
  },
  {
    id: 'dev-hex',
    name: 'Hex Viewer, Strings & Magic-Byte Inspector',
    category: 'dev',
    icon: 'eye-search',
    description: 'Inspect unknown binaries with offset hex/ASCII dump, magic-byte file detection, Shannon entropy, and printable strings extraction.',
    path: '/hex',
    aliases: ['/hex-viewer', '/hexdump', '/strings', '/magic-bytes'],
    engineDomain: 'util',
    keywords: ['hex', 'hexdump', 'binary', 'strings', 'magic bytes', 'entropy', 'forensics', 'xxd', 'file'],
    acceptedMimeTypes: ['*/*'],
    cliTemplate: () => `ogun calc inspect-bin sample.bin --json`,
  },
  {
    id: 'dev-json-types',
    name: 'JSON to Typed Code Generator',
    category: 'dev',
    icon: 'file-code',
    description: 'Infer TypeScript interfaces, Zod schemas, Rust serde structs, Go structs, Python dataclasses, or JSON Schema from JSON offline.',
    path: '/json-to-types',
    aliases: ['/json-types', '/json-to-ts', '/json-to-rust', '/json-schema'],
    engineDomain: 'doc',
    keywords: ['json', 'typescript', 'zod', 'rust', 'go', 'python', 'schema', 'codegen', 'types', 'quicktype'],
    cliTemplate: (opts = {}) =>
      `ogun doc json-to-types data.json --to ${opts.target ?? 'typescript'} --name ${opts.rootName ?? 'Root'}`,
  },

  // ── Time (3) ──
  {
    id: 'calc-date',
    name: 'Date Difference Calculator',
    category: 'time',
    icon: 'calendar-time',
    description: 'Calculate exact day, week, and ISO week differences between any two calendar dates.',
    path: '/date',
    aliases: ['/date-diff'],
    engineDomain: 'util',
    keywords: ['date', 'days', 'weeks', 'iso week', 'difference', 'calendar', 'duration'],
    cliTemplate: (opts = {}) =>
      `ogun calc date-diff ${opts.fromDate ?? '2026-01-01'} ${opts.toDate ?? '2026-12-31'}`,
  },
  {
    id: 'calc-timestamp',
    name: 'Unix Timestamp Converter',
    category: 'time',
    icon: 'clock',
    description: 'Convert Unix epoch seconds, ISO-8601 UTC strings, and RFC-2822 dates with ISO week numbers.',
    path: '/timestamp',
    aliases: ['/unix'],
    engineDomain: 'util',
    keywords: ['unix', 'epoch', 'timestamp', 'iso8601', 'rfc2822', 'utc', 'time'],
    cliTemplate: (opts = {}) => `ogun calc timestamp ${opts.ts ?? 'now'}`,
  },
  {
    id: 'calc-clock',
    name: 'World Clock & Timezones',
    category: 'time',
    icon: 'world',
    description: 'Compare any timestamp or current time simultaneously across major global IANA timezones.',
    path: '/clock',
    aliases: ['/timezone', '/time'],
    engineDomain: 'util',
    keywords: ['world clock', 'timezone', 'iana', 'utc', 'tokyo', 'london', 'new york', 'time'],
    cliTemplate: () => `ogun calc world-clock`,
  },

  // ── Everyday (3) ──
  {
    id: 'barcode-scan',
    name: 'QR & Barcode Scanner',
    category: 'everyday',
    icon: 'scan',
    description: 'Decode QR codes and 1D/2D barcodes directly from local images without uploading.',
    path: '/scan',
    aliases: ['/barcode-scan', '/qr-scan'],
    engineDomain: 'util',
    keywords: ['qr', 'barcode', 'scan', 'decode', 'reader', 'image'],
    acceptedMimeTypes: ['image/*'],
    cliTemplate: () => `ogun barcode decode photo.png`,
  },
  {
    id: 'calc-bill',
    name: 'Bill & Tip Splitter',
    category: 'everyday',
    icon: 'receipt',
    description: 'Split restaurant or group bills with tax, tip percentage, discounts, and per-person totals.',
    path: '/bill',
    aliases: ['/tip', '/split-bill'],
    engineDomain: 'util',
    keywords: ['bill', 'split', 'tip', 'tax', 'discount', 'restaurant', 'per person'],
    cliTemplate: () => `ogun calc split-bill 120 --tax 8 --tip 15 --people 4`,
  },
  {
    id: 'calc-pomodoro',
    name: 'Pomodoro Focus Timer',
    category: 'everyday',
    icon: 'hourglass',
    description: 'Distraction-free offline Pomodoro focus timer with customizable session length and local count.',
    path: '/pomodoro',
    aliases: ['/timer'],
    engineDomain: 'util',
    keywords: ['pomodoro', 'timer', 'focus', 'countdown', 'productivity', 'study'],
    cliTemplate: () => `ogun calc eval "25 * 60"`,
  },

  // ── Design & Color (5) ──
  {
    id: 'design-contrast',
    name: 'WCAG Contrast Checker',
    category: 'design',
    icon: 'contrast',
    description: 'Check foreground/background color contrast ratios against WCAG AA and AAA accessibility levels.',
    path: '/contrast',
    aliases: ['/wcag'],
    engineDomain: 'util',
    keywords: ['wcag', 'contrast', 'accessibility', 'a11y', 'aa', 'aaa', 'color'],
    cliTemplate: (opts = {}) => `ogun calc wcag "${opts.fg ?? '#0F172A'}" "${opts.bg ?? '#F8FAFC'}"`,
  },
  {
    id: 'design-aspect',
    name: 'Aspect Ratio & DPI/PPI Calculator',
    category: 'design',
    icon: 'aspect',
    description: 'Compute simplified aspect ratios, decimal ratios, megapixels, and screen pixel density (PPI).',
    path: '/aspect',
    aliases: ['/dpi', '/ppi'],
    engineDomain: 'util',
    keywords: ['aspect ratio', 'dpi', 'ppi', 'resolution', 'screen', '16:9', 'pixels'],
    cliTemplate: (opts = {}) => `ogun calc aspect ${opts.width ?? 1920} ${opts.height ?? 1080}`,
  },
  {
    id: 'design-color',
    name: 'Color & OKLCH Converter',
    category: 'design',
    icon: 'color-picker',
    description: 'Convert colors across HEX, RGB, HSL, CMYK, and OKLCH color spaces locally.',
    path: '/color',
    aliases: ['/oklch'],
    engineDomain: 'img',
    keywords: ['color', 'hex', 'rgb', 'hsl', 'cmyk', 'oklch', 'converter', 'picker'],
    cliTemplate: (opts = {}) => `ogun img color "${opts.hexColor ?? '#EA580C'}" --json`,
  },
  {
    id: 'design-palette',
    name: 'Image Palette Extractor',
    category: 'design',
    icon: 'palette',
    description: 'Extract dominant color palettes from any image with HEX, RGB, HSL, and OKLCH swatches.',
    path: '/palette',
    aliases: ['/color-palette'],
    engineDomain: 'img',
    keywords: ['palette', 'swatch', 'dominant colors', 'image colors', 'extract', 'hex', 'oklch'],
    acceptedMimeTypes: ['image/*'],
    cliTemplate: (opts = {}) => `ogun img palette photo.png --colors ${opts.count ?? 6}`,
  },
  {
    id: 'design-favicon',
    name: 'Favicon & App Icon Pack Generator',
    category: 'design',
    icon: 'app-window',
    description: 'Turn any source image into a complete ZIP bundle of web/iOS/Android favicons and site.webmanifest.',
    path: '/favicon',
    aliases: ['/favicons'],
    engineDomain: 'img',
    keywords: ['favicon', 'ico', 'app icon', 'webmanifest', 'pwa', 'apple-touch-icon'],
    acceptedMimeTypes: ['image/*'],
    cliTemplate: () => `ogun img favicon-pack logo.png -o favicons.zip`,
  },
  {
    id: 'design-svgo',
    name: 'SVG Optimizer (SVGO)',
    category: 'design',
    icon: 'vector',
    description: 'Minify and optimize SVG markup offline with SVGO, stripping editor metadata and comments.',
    path: '/svgo',
    aliases: ['/svg-optimize'],
    engineDomain: 'text',
    keywords: ['svg', 'svgo', 'optimize', 'minify', 'vector', 'icon'],
    cliTemplate: () => `ogun text fmt - --lang svg`,
  },
  {
    id: 'design-css-gen',
    name: 'CSS Gradient, Shadow & Glass Generator',
    category: 'design',
    icon: 'adjustments',
    description: 'Visual CSS generator for linear/radial/conic gradients, box shadows, border radius, and glassmorphism with Tailwind snippets.',
    path: '/css-gen',
    aliases: ['/css-gradient', '/box-shadow', '/glassmorphism'],
    engineDomain: 'util',
    keywords: ['css', 'gradient', 'shadow', 'box-shadow', 'glass', 'glassmorphism', 'radius', 'tailwind'],
    cliTemplate: () => undefined,
  },

  // ── Docs & Data (6) ──
  {
    id: 'doc-data-converter',
    name: 'Structured Data Converter (CSV / JSON / YAML / XLSX)',
    category: 'doc',
    icon: 'table-export',
    description: 'Convert bidirectionally between CSV, TSV, JSON, YAML, TOML, XML, and Excel (.xlsx) offline.',
    path: '/csv',
    aliases: ['/data', '/xlsx', '/excel', '/tsv', '/toml'],
    engineDomain: 'doc',
    keywords: ['csv', 'tsv', 'json', 'yaml', 'toml', 'xml', 'xlsx', 'excel', 'spreadsheet', 'convert'],
    acceptedMimeTypes: ['.csv', '.tsv', '.json', '.yaml', '.yml', '.toml', '.xml', '.xlsx'],
    cliTemplate: (opts = {}) =>
      `ogun doc data input.${opts.from ?? 'csv'} --from ${opts.from ?? 'csv'} --to ${opts.to ?? 'json'} -o output.${opts.to ?? 'json'}`,
  },
  {
    id: 'doc-bibtex',
    name: 'BibTeX Cleaner & Validator',
    category: 'doc',
    icon: 'book',
    description: 'Clean, deduplicate, sort, and validate BibTeX bibliography entries live offline.',
    path: '/bibtex',
    aliases: ['/bib', '/bibtex-clean'],
    engineDomain: 'doc',
    keywords: ['bibtex', 'bib', 'clean', 'validate', 'dedupe', 'sort', 'bibliography', 'academic'],
    cliTemplate: (opts = {}) =>
      `ogun doc bibtex refs.bib${opts.sort === false ? '' : ' --sort'}${opts.dedupe === false ? '' : ' --dedupe'}`,
  },
  {
    id: 'doc-citations',
    name: 'Citation Converter (APA, Chicago, IEEE, MLA, RIS & CSL)',
    category: 'doc',
    icon: 'quote',
    description:
      'Convert BibTeX, RIS, or CSL-JSON live into APA, Chicago, IEEE, MLA, Harvard, Vancouver, RIS, or CSL-JSON offline.',
    path: '/cite',
    aliases: ['/citations', '/apa', '/chicago', '/ieee', '/mla', '/harvard', '/vancouver', '/ris', '/csl'],
    engineDomain: 'doc',
    keywords: [
      'bibtex',
      'bib',
      'apa',
      'chicago',
      'ieee',
      'mla',
      'harvard',
      'vancouver',
      'ris',
      'csl',
      'csl-json',
      'citations',
      'convert',
      'bibliography',
      'academic',
    ],
    cliTemplate: (opts = {}) =>
      `ogun doc cite refs.bib --from ${opts.from ?? 'bibtex'} --to ${opts.to ?? 'ris'}`,
  },
  {
    id: 'doc-converter',
    name: 'Document Converter (MD / HTML / DOCX / PDF)',
    category: 'doc',
    icon: 'file-export',
    description: 'Convert locally between TXT, Markdown, HTML, Word (.docx), and PDF documents.',
    path: '/doc',
    aliases: ['/md', '/docx', '/html'],
    engineDomain: 'doc',
    keywords: ['markdown', 'html', 'txt', 'docx', 'word', 'pdf', 'document', 'convert'],
    acceptedMimeTypes: ['.md', '.html', '.txt', '.docx'],
    cliTemplate: (opts = {}) =>
      `ogun doc convert input.${opts.from ?? 'md'} --from ${opts.from ?? 'markdown'} --to ${opts.to ?? 'html'} -o out.${opts.to ?? 'html'}`,
  },
  {
    id: 'doc-markdown',
    name: 'Live Markdown Editor, Preview & Export',
    category: 'doc',
    icon: 'markdown',
    description: 'Split-pane offline Markdown editor with sanitized live preview, heading outline, stats, and HTML/PDF/DOCX export.',
    path: '/markdown',
    aliases: ['/md-editor', '/md-preview'],
    engineDomain: 'doc',
    keywords: ['markdown', 'editor', 'preview', 'notes', 'toc', 'html', 'pdf', 'docx'],
    acceptedMimeTypes: ['.md', '.markdown', '.txt'],
    cliTemplate: () => undefined,
  },
  {
    id: 'doc-explorer',
    name: 'JSON / CSV / XLSX Explorer & JSONPath Query',
    category: 'doc',
    icon: 'table-options',
    description: 'Explore structured tables & JSON trees locally, filter/sort rows, flatten nested JSON to CSV, and run JSONPath queries.',
    path: '/data-explorer',
    aliases: ['/json-explorer', '/jsonpath', '/table-explorer'],
    engineDomain: 'doc',
    keywords: ['json', 'csv', 'tsv', 'xlsx', 'table', 'explorer', 'viewer', 'jsonpath', 'flatten', 'query'],
    acceptedMimeTypes: ['.json', '.csv', '.tsv', '.xlsx', '.yaml', '.yml', '.toml'],
    cliTemplate: () => undefined,
  },
  {
    id: 'doc-viewer',
    name: 'Document Viewer (DOCX / ODT / RTF / EPUB / MD / HTML)',
    category: 'doc',
    icon: 'file-text',
    description:
      'Read DOCX, DOCM, DOTX, ODT, FODT, RTF, Markdown, EPUB, HTML, MHTML, and text or code files offline with outline navigation, search, zoom, and safe formatting.',
    path: '/doc-viewer',
    aliases: ['/docx-viewer', '/odt-viewer', '/epub-viewer', '/rtf-viewer'],
    engineDomain: 'doc',
    keywords: [
      'document',
      'viewer',
      'reader',
      'docx',
      'docm',
      'dotx',
      'word',
      'odt',
      'ott',
      'fodt',
      'opendocument',
      'rtf',
      'epub',
      'ebook',
      'markdown',
      'md',
      'html',
      'mhtml',
      'txt',
      'log',
      'code',
    ],
    acceptedMimeTypes: [
      '.docx',
      '.docm',
      '.dotx',
      '.odt',
      '.ott',
      '.fodt',
      '.rtf',
      '.md',
      '.markdown',
      '.mdx',
      '.epub',
      '.html',
      '.htm',
      '.xhtml',
      '.mhtml',
      '.mht',
      '.txt',
      '.log',
      '.rst',
      '.tex',
      '.adoc',
      '.org',
      '.srt',
      '.vtt',
      'text/*',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.oasis.opendocument.text',
      'application/rtf',
      'application/epub+zip',
    ],
    cliTemplate: () => undefined,
  },
  {
    id: 'sheet-viewer',
    name: 'Spreadsheet Viewer (XLSX / XLS / ODS / CSV / TSV)',
    category: 'doc',
    icon: 'file-spreadsheet',
    description:
      'Inspect multi-sheet XLSX, XLSM, XLSB, XLS, ODS, FODS, CSV, TSV, JSON, NDJSON, YAML, TOML, XML, DIF, SYLK, and HTML tables locally with formulas, sorting, filters, and column stats.',
    path: '/sheet-viewer',
    aliases: ['/xlsx-viewer', '/csv-viewer', '/ods-viewer', '/excel-viewer'],
    engineDomain: 'doc',
    keywords: [
      'spreadsheet',
      'viewer',
      'excel',
      'xlsx',
      'xlsm',
      'xlsb',
      'xls',
      'ods',
      'fods',
      'csv',
      'tsv',
      'ssv',
      'psv',
      'json',
      'ndjson',
      'jsonl',
      'yaml',
      'toml',
      'xml',
      'dif',
      'sylk',
      'table',
      'formulas',
      'sheets',
    ],
    acceptedMimeTypes: [
      '.xlsx',
      '.xls',
      '.xlsb',
      '.xlsm',
      '.xlam',
      '.xltx',
      '.xltm',
      '.ods',
      '.fods',
      '.csv',
      '.tsv',
      '.ssv',
      '.psv',
      '.dsv',
      '.json',
      '.ndjson',
      '.jsonl',
      '.yaml',
      '.yml',
      '.toml',
      '.xml',
      '.dif',
      '.slk',
      '.html',
      '.htm',
      'text/csv',
      'text/tab-separated-values',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'application/vnd.oasis.opendocument.spreadsheet',
    ],
    cliTemplate: () => undefined,
  },
  {
    id: 'slides-viewer',
    name: 'Presentation Viewer (PPTX / ODP / Markdown Slides)',
    category: 'doc',
    icon: 'presentation',
    description:
      'Present and inspect PPTX, PPSX, POTX, ODP, FODP, Markdown slide decks, and HTML decks offline with thumbnails, overview grid, speaker notes, search, and swipe navigation.',
    path: '/slides-viewer',
    aliases: ['/pptx-viewer', '/odp-viewer', '/slides', '/deck-viewer'],
    engineDomain: 'doc',
    keywords: [
      'presentation',
      'slides',
      'viewer',
      'pptx',
      'ppsx',
      'potx',
      'pptm',
      'powerpoint',
      'odp',
      'otp',
      'fodp',
      'impress',
      'deck',
      'markdown',
      'html',
      'notes',
    ],
    acceptedMimeTypes: [
      '.pptx',
      '.ppsx',
      '.potx',
      '.pptm',
      '.odp',
      '.otp',
      '.fodp',
      '.md',
      '.markdown',
      '.html',
      '.htm',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/vnd.openxmlformats-officedocument.presentationml.slideshow',
      'application/vnd.oasis.opendocument.presentation',
    ],
    cliTemplate: () => undefined,
  },

  // ── Images (7 — includes Pixel Editor, Local OCR & Background Remover) ──
  {
    id: 'img-paint',
    name: 'Pixel Image Editor & Drawing',
    category: 'image',
    icon: 'brush',
    description: 'Full pixel-level drawing and image studio with layers, blend modes, brushes, symmetry, selections, transforms, and pixel filters.',
    path: '/paint',
    aliases: ['/draw', '/pixel-editor', '/canvas'],
    engineDomain: 'img',
    keywords: [
      'paint',
      'draw',
      'drawing',
      'pixel',
      'editor',
      'sumopaint',
      'layers',
      'brush',
      'pencil',
      'eraser',
      'lasso',
      'wand',
      'bucket',
      'fill',
      'gradient',
      'symmetry',
      'canvas',
      'sketch',
    ],
    acceptedMimeTypes: ['image/*'],
    cliTemplate: () => undefined,
  },
  {
    id: 'img-convert',
    name: 'Image Convert & Compress',
    category: 'image',
    icon: 'photo-down',
    description:
      'Convert, compress, and resize single or batch images locally across WebP, AVIF, JXL, MozJPEG, OxiPNG, GIF, BMP, ICO, and HEIC inputs.',
    path: '/image',
    aliases: [
      '/img',
      '/photo',
      '/webp',
      '/image-convert',
      '/heic',
      '/avif',
      '/image-compress',
      '/compress-image',
      '/img-compress',
    ],
    engineDomain: 'img',
    keywords: [
      'image',
      'convert',
      'compress',
      'optimize',
      'shrink',
      'quality',
      'size',
      'resize',
      'format',
      'webp',
      'avif',
      'jxl',
      'heic',
      'heif',
      'png',
      'oxipng',
      'jpg',
      'jpeg',
      'mozjpeg',
      'gif',
      'bmp',
      'ico',
      'batch',
    ],
    acceptedMimeTypes: ['image/*'],
    cliTemplate: (opts = {}) => {
      const fmt = opts.format ?? 'webp';
      const parts = ['ogun img convert photo.png', `--format ${fmt}`];
      if (opts.quality) parts.push(`--quality ${opts.quality}`);
      if (opts.width) parts.push(`--width ${opts.width}`);
      parts.push(`-o out.${fmt}`);
      return parts.join(' ');
    },
  },
  {
    id: 'img-edit',
    name: 'Image Editor',
    category: 'image',
    icon: 'photo-edit',
    description: 'Resize, rotate, flip, adjust brightness & contrast, apply filters, shape masks, borders, and watermarks locally.',
    path: '/image-edit',
    aliases: ['/img-edit', '/photo-edit', '/resize-image', '/watermark'],
    engineDomain: 'img',
    keywords: [
      'image',
      'edit',
      'resize',
      'rotate',
      'flip',
      'brightness',
      'contrast',
      'grayscale',
      'invert',
      'sharpen',
      'mask',
      'border',
      'watermark',
    ],
    acceptedMimeTypes: ['image/*'],
    cliTemplate: (opts = {}) => {
      const parts = ['ogun img convert photo.png'];
      if (opts.width) parts.push(`--width ${opts.width}`);
      if (opts.rotateDeg) parts.push(`--rotate ${opts.rotateDeg}`);
      if (opts.grayscale) parts.push('--grayscale');
      if (opts.watermark) parts.push(`--watermark "${opts.watermark}"`);
      parts.push(`-o edited.${opts.format ?? 'png'}`);
      return parts.join(' ');
    },
  },
  {
    id: 'img-exif',
    name: 'EXIF Metadata Inspector & Stripper',
    category: 'image',
    icon: 'file-info',
    description: 'Inspect embedded camera/GPS metadata and strip EXIF tags losslessly before sharing photos.',
    path: '/exif',
    aliases: ['/strip-exif'],
    engineDomain: 'img',
    keywords: ['exif', 'metadata', 'privacy', 'strip', 'gps', 'camera', 'photo'],
    acceptedMimeTypes: ['image/*'],
    cliTemplate: () => `ogun img strip-exif photo.jpg -o clean.jpg`,
  },
  {
    id: 'img-obfuscate',
    name: 'ID & Image Obfuscator',
    category: 'image',
    icon: 'eye-off',
    description:
      'Protect scanned IDs and sensitive documents locally by blurring, pixelating, or blacking out regions and stamping custom diagonal security watermarks.',
    path: '/obfuscate',
    aliases: ['/redact', '/blur-image', '/id-watermark'],
    engineDomain: 'img',
    keywords: [
      'obfuscate',
      'redact',
      'redaction',
      'blur',
      'pixelate',
      'censor',
      'hide',
      'id',
      'passport',
      'license',
      'scanned',
      'watermark',
      'privacy',
      'kyc',
      'sensitive',
    ],
    acceptedMimeTypes: ['image/*'],
    cliTemplate: () => undefined,
  },
  {
    id: 'ai-ocr',
    name: 'Local OCR (Image to Text)',
    category: 'image',
    icon: 'text-scan',
    description:
      'Extract text from screenshots, receipts, and scanned pages locally and offline.',
    path: '/ocr',
    aliases: ['/tesseract', '/image-to-text'],
    engineDomain: 'ai',
    keywords: ['ocr', 'text', 'scan', 'tesseract', 'image to text', 'receipt', 'screenshot', 'ai'],
    acceptedMimeTypes: ['image/*'],
    cliTemplate: (opts = {}) => `ogun ocr page.png --lang ${opts.lang ?? 'eng'}`,
  },
  {
    id: 'ai-bg-remove',
    name: 'Chroma Key Background Remover',
    category: 'image',
    icon: 'background',
    description:
      'Remove solid or green/blue-screen backgrounds locally via instant Chroma Key with pixel color sampling and transparent PNG export.',
    path: '/bg-remove',
    aliases: ['/remove-bg', '/cutout', '/chroma-key', '/greenscreen'],
    engineDomain: 'img',
    keywords: ['background', 'remove', 'cutout', 'transparent', 'chroma key', 'green screen', 'alpha', 'color picker', 'eyedropper'],
    acceptedMimeTypes: ['image/*'],
    cliTemplate: (opts = {}) =>
      `ogun img chroma-key photo.png --color "${opts.keyColor ?? '#00FF00'}" --tolerance 55 -o cutout.png`,
  },
  {
    id: 'img-compare',
    name: 'Image Visual Compare & Pixel Diff',
    category: 'image',
    icon: 'blend-mode',
    description: 'Compare two images side-by-side with an interactive split slider, blink toggle, and pixelmatch diff heatmap.',
    path: '/image-compare',
    aliases: ['/img-compare', '/pixel-diff'],
    engineDomain: 'img',
    keywords: ['compare', 'slider', 'diff', 'pixelmatch', 'heatmap', 'before', 'after', 'image'],
    acceptedMimeTypes: ['image/*'],
    cliTemplate: () => undefined,
  },
  {
    id: 'img-collage',
    name: 'Photo Collage & Scrolling Stitcher',
    category: 'image',
    icon: 'layout-collage',
    description: 'Combine multiple images into customizable grid collages or vertical/horizontal stitched strips offline.',
    path: '/collage',
    aliases: ['/stitch-images', '/image-grid'],
    engineDomain: 'img',
    keywords: ['collage', 'grid', 'stitch', 'screenshot', 'merge images', 'photo'],
    acceptedMimeTypes: ['image/*'],
    cliTemplate: () => undefined,
  },
  {
    id: 'img-stego',
    name: 'Image Steganography (LSB Secret Hider)',
    category: 'image',
    icon: 'lock-square',
    description: 'Hide or reveal secret messages inside lossless PNG RGB least-significant bits with optional AES-256-GCM encryption.',
    path: '/stego',
    aliases: ['/steganography', '/hide-in-image'],
    engineDomain: 'img',
    keywords: ['steganography', 'stego', 'lsb', 'secret', 'hide', 'png', 'encrypt', 'privacy'],
    acceptedMimeTypes: ['image/png', 'image/*'],
    cliTemplate: () => `ogun img stego-hide cover.png --message "secret" -o stego.png`,
  },

  // ── GIF (8) ──
  {
    id: 'gif-inspector',
    name: 'GIF Player & Inspector',
    category: 'gif',
    icon: 'keyframes',
    description: 'Step frame-by-frame, inspect delays, FPS, transparency, and embedded color palettes.',
    path: '/gif-info',
    aliases: ['/gif-inspect', '/gif-player'],
    engineDomain: 'gif',
    keywords: ['gif', 'inspect', 'analyzer', 'frames', 'fps', 'palette', 'player', 'scrubber'],
    acceptedMimeTypes: ['image/gif'],
    cliTemplate: (opts = {}) => `ogun gif info ${opts.file ?? 'input.gif'} --json`,
  },
  {
    id: 'gif-reverse',
    name: 'GIF Reverser',
    category: 'gif',
    icon: 'arrow-back',
    description: 'Reverse animated GIF frame order locally with instant before/after comparison.',
    path: '/gif-reverse',
    aliases: ['/reverse-gif'],
    engineDomain: 'gif',
    keywords: ['gif', 'reverse', 'backwards', 'rewind'],
    acceptedMimeTypes: ['image/gif'],
    cliTemplate: (opts = {}) =>
      `ogun gif reverse ${opts.file ?? 'input.gif'} -o ${opts.output ?? 'animation-reversed.gif'}`,
  },
  {
    id: 'gif-speed',
    name: 'GIF Speed',
    category: 'gif',
    icon: 'gauge',
    description: 'Speed up or slow down animated GIFs by multiplier or target FPS with minimum delay floor.',
    path: '/gif-speed',
    aliases: ['/gif-fps'],
    engineDomain: 'gif',
    keywords: ['gif', 'speed', 'fps', 'slow', 'fast', 'delay', 'timing'],
    acceptedMimeTypes: ['image/gif'],
    cliTemplate: (opts = {}) => {
      const file = opts.file ?? 'input.gif';
      const out = opts.output ?? 'animation-speed.gif';
      if (opts.targetFps) {
        return `ogun gif speed ${file} --fps ${opts.targetFps} -o ${out}`;
      }
      return `ogun gif speed ${file} --factor ${opts.factor ?? 2.0} -o ${out}`;
    },
  },
  {
    id: 'gif-edit',
    name: 'GIF Editor, Masks & FX',
    category: 'gif',
    icon: 'gif',
    description: 'Apply shape masks, Polaroid frames, rotation, filters, glitch FX, chroma key, captions, and timers to GIFs.',
    path: '/gif',
    aliases: ['/gif-edit'],
    engineDomain: 'gif',
    keywords: ['gif', 'edit', 'mask', 'polaroid', 'caption', 'marquee', 'chroma key', 'glitch', 'rotate'],
    acceptedMimeTypes: ['image/gif'],
    cliTemplate: () => `ogun gif edit input.gif -o edited.gif`,
  },
  {
    id: 'gif-optimize',
    name: 'GIF Palette Optimizer & Quantizer',
    category: 'gif',
    icon: 'sparkles',
    description: 'Optimize GIF size and quantize palettes with Floyd-Steinberg dithering or GameBoy/PICO-8/CGA presets.',
    path: '/gif-optimize',
    aliases: ['/gif-palette'],
    engineDomain: 'gif',
    keywords: ['gif', 'optimize', 'compress', 'quantize', 'palette', 'dither', 'gameboy', 'pico-8'],
    acceptedMimeTypes: ['image/gif'],
    cliTemplate: () => `ogun gif optimize input.gif --colors 32 -o optimized.gif`,
  },
  {
    id: 'gif-frames',
    name: 'GIF Frame Splitter & Boomerang',
    category: 'gif',
    icon: 'repeat',
    description: 'Create seamless boomerang loops, decimate frames, or export every frame as a PNG ZIP archive.',
    path: '/gif-frames',
    aliases: ['/boomerang'],
    engineDomain: 'gif',
    keywords: ['gif', 'frames', 'boomerang', 'decimate', 'split', 'extract', 'zip'],
    acceptedMimeTypes: ['image/gif'],
    cliTemplate: (opts = {}) =>
      opts.op === 'extract'
        ? `ogun gif extract-frames input.gif -o frames.zip`
        : `ogun gif boomerang input.gif -o boomerang.gif`,
  },
  {
    id: 'gif-spritesheet',
    name: 'GIF to Sprite Sheet',
    category: 'gif',
    icon: 'layout-grid',
    description: 'Pack all frames of an animated GIF into a single PNG sprite sheet grid with custom columns.',
    path: '/spritesheet',
    aliases: ['/gif-sprite'],
    engineDomain: 'gif',
    keywords: ['gif', 'spritesheet', 'sprite', 'grid', 'png', 'gamedev'],
    acceptedMimeTypes: ['image/gif'],
    cliTemplate: (opts = {}) =>
      `ogun gif spritesheet input.gif --columns ${opts.columns ?? 3} -o sheet.png`,
  },
  {
    id: 'gif-create',
    name: 'Utility GIF Creator',
    category: 'gif',
    icon: 'photo-plus',
    description: 'Generate animated gradient, solid, noise, labeled placeholder, or 1×1 transparent spacer GIFs.',
    path: '/gif-create',
    aliases: ['/gif-maker'],
    engineDomain: 'gif',
    keywords: ['gif', 'create', 'generate', 'placeholder', 'gradient', 'noise', 'spacer'],
    cliTemplate: () => `ogun gif create --kind gradient --size 128 -o generated.gif`,
  },

  // ── PDF (11) ──
  {
    id: 'pdf-viewer',
    name: 'PDF Viewer',
    category: 'pdf',
    icon: 'file-pdf',
    description:
      'Read, zoom, search, and inspect PDF documents 100% locally — then open them in any other PDF tool.',
    path: '/pdf-viewer',
    aliases: ['/pdf', '/view-pdf', '/pdf-reader'],
    engineDomain: 'pdf',
    keywords: ['pdf', 'viewer', 'reader', 'open', 'read', 'view', 'preview', 'search', 'zoom', 'document'],
    acceptedMimeTypes: ['application/pdf'],
    cliTemplate: () => undefined,
  },
  {
    id: 'pdf-merge',
    name: 'PDF Merge',
    category: 'pdf',
    icon: 'files',
    description: 'Combine multiple PDF documents into a single file 100% locally.',
    path: '/pdf-merge',
    aliases: ['/merge-pdf'],
    engineDomain: 'pdf',
    keywords: ['pdf', 'merge', 'combine', 'join', 'concat'],
    acceptedMimeTypes: ['application/pdf'],
    cliTemplate: () => `ogun pdf merge a.pdf b.pdf -o merged.pdf`,
  },
  {
    id: 'pdf-split',
    name: 'PDF Split & Extract Pages',
    category: 'pdf',
    icon: 'cut',
    description: 'Extract specific page ranges (e.g. 1-3,5) from any PDF document offline.',
    path: '/pdf-split',
    aliases: ['/split-pdf'],
    engineDomain: 'pdf',
    keywords: ['pdf', 'split', 'extract', 'pages', 'range'],
    acceptedMimeTypes: ['application/pdf'],
    cliTemplate: (opts = {}) => `ogun pdf split input.pdf --pages ${opts.range ?? '1-3'} -o split.pdf`,
  },
  {
    id: 'pdf-rotate',
    name: 'PDF Rotate',
    category: 'pdf',
    icon: 'rotate',
    description: 'Rotate PDF pages by 90°, 180°, or 270° locally without re-encoding content.',
    path: '/pdf-rotate',
    aliases: ['/rotate-pdf'],
    engineDomain: 'pdf',
    keywords: ['pdf', 'rotate', 'orientation', '90', '180', '270'],
    acceptedMimeTypes: ['application/pdf'],
    cliTemplate: (opts = {}) =>
      `ogun pdf rotate input.pdf --degrees ${opts.degrees ?? 90} -o rotated.pdf`,
  },
  {
    id: 'pdf-compress',
    name: 'PDF Compress',
    category: 'pdf',
    icon: 'minimize',
    description: 'Compress PDF object streams to shrink document file size locally.',
    path: '/pdf-compress',
    aliases: ['/compress-pdf'],
    engineDomain: 'pdf',
    keywords: ['pdf', 'compress', 'shrink', 'optimize', 'reduce size'],
    acceptedMimeTypes: ['application/pdf'],
    cliTemplate: () => `ogun pdf compress input.pdf -o compressed.pdf`,
  },
  {
    id: 'pdf-stamp',
    name: 'PDF Watermark & Page Numbers',
    category: 'pdf',
    icon: 'stamp',
    description: 'Stamp diagonal text watermarks and footer page numbers onto every page of a PDF.',
    path: '/pdf-stamp',
    aliases: ['/pdf-watermark'],
    engineDomain: 'pdf',
    keywords: ['pdf', 'watermark', 'stamp', 'page numbers', 'footer'],
    acceptedMimeTypes: ['application/pdf'],
    cliTemplate: () =>
      `ogun pdf stamp input.pdf --page-numbers --watermark CONFIDENTIAL -o stamped.pdf`,
  },
  {
    id: 'pdf-images',
    name: 'PDF Image Extractor',
    category: 'pdf',
    icon: 'photo-down',
    description: 'Extract raw embedded photo/image assets stored inside a PDF document into a downloadable ZIP archive.',
    path: '/pdf-images',
    aliases: ['/extract-pdf-images'],
    engineDomain: 'pdf',
    keywords: ['pdf', 'extract', 'embedded', 'images', 'photos', 'zip'],
    acceptedMimeTypes: ['application/pdf'],
    cliTemplate: () => `ogun pdf extract-images input.pdf -o images.zip`,
  },
  {
    id: 'pdf-to-images',
    name: 'PDF to Images (Render Pages)',
    category: 'pdf',
    icon: 'photo-scan',
    description: 'Render full PDF pages (text, tables, vector graphics) into PNG, JPEG, or WebP images at 72–300 DPI and export as ZIP.',
    path: '/pdf-to-images',
    aliases: ['/pdf-to-png', '/pdf-to-jpg', '/render-pdf'],
    engineDomain: 'pdf',
    keywords: ['pdf', 'render', 'pages', 'png', 'jpg', 'jpeg', 'webp', 'dpi', 'zip', 'convert'],
    acceptedMimeTypes: ['application/pdf'],
    cliTemplate: () => undefined,
  },
  {
    id: 'pdf-organize',
    name: 'PDF Page Organizer',
    category: 'pdf',
    icon: 'list-numbers',
    description: 'Reorder, delete, duplicate, rotate individual pages, insert blank A4 pages, or reverse PDF page order visually offline.',
    path: '/pdf-organize',
    aliases: ['/organize-pdf', '/reorder-pdf'],
    engineDomain: 'pdf',
    keywords: ['pdf', 'organize', 'reorder', 'delete', 'duplicate', 'reverse', 'blank', 'rotate'],
    acceptedMimeTypes: ['application/pdf'],
    cliTemplate: () => `ogun pdf organize input.pdf --order "3,1,2r,blank" -o organized.pdf`,
  },
  {
    id: 'pdf-text',
    name: 'PDF Text Extractor & Searchable OCR PDF',
    category: 'pdf',
    icon: 'file-typography',
    description: 'Extract embedded text per page to TXT/Markdown, or run local Tesseract OCR on scanned pages to embed a searchable text layer.',
    path: '/pdf-text',
    aliases: ['/pdf-to-text', '/pdf-ocr', '/searchable-pdf'],
    engineDomain: 'pdf',
    keywords: ['pdf', 'text', 'extract', 'ocr', 'searchable', 'tesseract', 'markdown', 'scan'],
    acceptedMimeTypes: ['application/pdf'],
    cliTemplate: () => undefined,
  },
  {
    id: 'pdf-metadata',
    name: 'PDF Metadata Inspector & Privacy Stripper',
    category: 'pdf',
    icon: 'file-info',
    description: 'Inspect and edit PDF /Info fields, flag JavaScript/attachments/XMP, and strip tracking metadata cleanly offline.',
    path: '/pdf-metadata',
    aliases: ['/pdf-exif', '/strip-pdf-metadata'],
    engineDomain: 'pdf',
    keywords: ['pdf', 'metadata', 'author', 'xmp', 'strip', 'privacy', 'javascript', 'annotations'],
    acceptedMimeTypes: ['application/pdf'],
    cliTemplate: () => `ogun pdf metadata input.pdf --strip -o clean.pdf`,
  },
  {
    id: 'pdf-layout',
    name: 'PDF Crop & N-Up Layout',
    category: 'pdf',
    icon: 'layout-columns',
    description: 'Trim page margins with percentage crop controls or impose 2-up / 4-up PDF pages onto single sheets locally.',
    path: '/pdf-layout',
    aliases: ['/pdf-crop', '/pdf-nup'],
    engineDomain: 'pdf',
    keywords: ['pdf', 'crop', 'margins', 'nup', '2-up', '4-up', 'handout', 'layout', 'print'],
    acceptedMimeTypes: ['application/pdf'],
    cliTemplate: () => `ogun pdf nup input.pdf --grid 2x1 --landscape -o nup.pdf`,
  },
  {
    id: 'pdf-from-images',
    name: 'Images to PDF',
    category: 'pdf',
    icon: 'file-plus',
    description: 'Bundle PNG or JPG images into a multi-page PDF document (A4 portrait or fitted to image size).',
    path: '/img-to-pdf',
    aliases: ['/images-to-pdf'],
    engineDomain: 'pdf',
    keywords: ['pdf', 'image to pdf', 'png', 'jpg', 'bundle', 'convert'],
    acceptedMimeTypes: ['image/*'],
    cliTemplate: () => `ogun pdf from-images page1.png page2.png -o bundle.pdf`,
  },
  {
    id: 'pdf-unlock',
    name: 'PDF Unlocker',
    category: 'pdf',
    icon: 'lock-open',
    description: 'Decrypt a password-protected PDF locally using your password to produce an unlocked copy.',
    path: '/pdf-unlock',
    aliases: ['/unlock-pdf'],
    engineDomain: 'pdf',
    keywords: ['pdf', 'unlock', 'decrypt', 'password', 'remove password'],
    acceptedMimeTypes: ['application/pdf'],
    cliTemplate: () => `ogun pdf unlock locked.pdf --password "..." -o unlocked.pdf`,
  },
  {
    id: 'pdf-sign',
    name: 'PDF Sign & Image Stamp',
    category: 'pdf',
    icon: 'signature',
    description:
      'Place a signature, logo, or stamp image anywhere on a PDF page locally with live preview and transparent PNG support.',
    path: '/pdf-sign',
    aliases: ['/sign-pdf', '/pdf-image-stamp', '/sign'],
    engineDomain: 'pdf',
    keywords: [
      'pdf',
      'sign',
      'signature',
      'stamp',
      'image',
      'overlay',
      'logo',
      'png',
      'document',
    ],
    acceptedMimeTypes: ['application/pdf', 'image/*'],
    cliTemplate: (opts = {}) =>
      `ogun pdf sign document.pdf --image signature.png --page ${opts.page ?? 1} --x ${opts.x ?? '0.65'} --y ${opts.y ?? '0.80'} --width ${opts.width ?? '0.25'} -o signed.pdf`,
  },
  {
    id: 'pdf-diff',
    name: 'PDF Diff & Compare',
    category: 'pdf',
    icon: 'git-compare',
    description:
      'Compare two PDF documents 100% locally, generate a highlighted diff PDF showing added and modified content, and review an extracted text diff summary.',
    path: '/pdf-diff',
    aliases: ['/compare-pdf', '/diff-pdf'],
    engineDomain: 'pdf',
    keywords: ['pdf', 'diff', 'compare', 'changes', 'visual', 'side by side', 'overlay', 'redline'],
    acceptedMimeTypes: ['application/pdf'],
    cliTemplate: () => undefined,
  },

  // ── Archives (2) ──
  {
    id: 'archive-extract',
    name: 'Archive Inspector & Extractor',
    category: 'archive',
    icon: 'package-export',
    description: 'Inspect file trees and selectively extract files from .zip, .tar, .tar.gz, .gz, and .7z archives.',
    path: '/unzip',
    aliases: ['/archive', '/extract'],
    engineDomain: 'archive',
    keywords: ['archive', 'unzip', 'extract', 'inspect', 'zip', 'tar', 'gzip', '7z'],
    acceptedMimeTypes: ['.zip', '.tar', '.gz', '.tgz', '.7z'],
    cliTemplate: () => `ogun archive inspect archive.zip --json`,
  },
  {
    id: 'archive-create',
    name: 'Archive Creator (ZIP / 7Z / TAR / TAR.GZ)',
    category: 'archive',
    icon: 'package-import',
    description: 'Pack and compress local files into .zip, .7z, .tar.gz, or .tar archives 100% offline.',
    path: '/zip',
    aliases: ['/7z', '/tar', '/gzip', '/pack'],
    engineDomain: 'archive',
    keywords: ['archive', 'zip', '7z', '7zip', 'lzma2', 'tar', 'tar.gz', 'compress', 'pack', 'bundle'],
    cliTemplate: (opts = {}) =>
      `ogun archive create a.txt b.txt --format ${opts.packFormat ?? 'zip'} -o bundle.${opts.packFormat ?? 'zip'}`,
  },

  // ── Video & Audio (4) ──
  {
    id: 'video-convert',
    name: 'Video Format Converter',
    category: 'media',
    icon: 'movie',
    description: 'Transcode video clips locally with selectable containers (MP4, WebM, MKV, MOV, AVI, WMV, GIF), codecs (H.264, VP8, MPEG-4, Stream Copy), custom resolution, and audio removal.',
    path: '/video',
    aliases: ['/video-convert', '/mp4', '/ffmpeg'],
    engineDomain: 'media',
    keywords: [
      'video',
      'convert',
      'transcode',
      'ffmpeg',
      'mp4',
      'webm',
      'mov',
      'mkv',
      'avi',
      'gif',
      'x264',
      'h264',
      'x265',
      'h265',
      'hevc',
      'vp9',
      'vp8',
      'codec',
      'mute',
      'remove audio',
      'resolution',
      'custom resolution',
      '720p',
      '480p',
    ],
    acceptedMimeTypes: ['video/*'],
    cliTemplate: (opts = {}) => {
      const parts = ['ogun video convert clip.mp4'];
      if (opts.codec) parts.push(`--codec ${opts.codec}`);
      if (opts.resolution) parts.push(`--resolution ${opts.resolution}`);
      if (opts.removeAudio) parts.push('--no-audio');
      parts.push(`-o out.${opts.videoFmt ?? 'mp4'}`);
      return parts.join(' ');
    },
  },
  {
    id: 'video-crop',
    name: 'Video Crop & Social Resizer',
    category: 'media',
    icon: 'crop',
    description: 'Crop and resize videos for 9:16 Reels/TikTok, 1:1 square, or 16:9 widescreen presets locally.',
    path: '/video-crop',
    aliases: ['/video-resize'],
    engineDomain: 'media',
    keywords: ['video', 'crop', 'resize', 'aspect', '9:16', '1:1', '16:9', 'social', 'reels'],
    acceptedMimeTypes: ['video/*'],
    cliTemplate: () => `ogun video resize clip.mp4 --aspect 9:16 --width 1080 -o vertical.mp4`,
  },
  {
    id: 'video-trim',
    name: 'Video Trimmer & Size Compressor',
    category: 'media',
    icon: 'scissors',
    description: 'Trim video clips by start time & duration and target an exact MB budget locally.',
    path: '/video-trim',
    aliases: ['/video-compress'],
    engineDomain: 'media',
    keywords: ['video', 'trim', 'cut', 'clip', 'compress', 'target mb', 'discord'],
    acceptedMimeTypes: ['video/*'],
    cliTemplate: () => `ogun video trim clip.mp4 --start 0 --duration 10 --target-mb 8 -o trimmed.mp4`,
  },
  {
    id: 'audio-extract',
    name: 'Audio Extractor & Converter',
    category: 'media',
    icon: 'music',
    description: 'Extract audio tracks from videos or convert audio files to MP3, WAV, OGG, FLAC, and M4A locally.',
    path: '/audio',
    aliases: ['/mp3', '/extract-audio'],
    engineDomain: 'media',
    keywords: ['audio', 'extract', 'mp3', 'wav', 'ogg', 'flac', 'm4a', 'sound', 'ffmpeg'],
    acceptedMimeTypes: ['video/*', 'audio/*'],
    cliTemplate: (opts = {}) =>
      `ogun audio extract clip.mp4 --format ${opts.audioFmt ?? 'mp3'} -o audio.${opts.audioFmt ?? 'mp3'}`,
  },
  {
    id: 'audio-edit',
    name: 'Audio Trimmer, Merger, Speed & Normalizer',
    category: 'media',
    icon: 'wave-sine',
    description: 'Preview waveforms, trim, merge multiple audio clips, adjust tempo, add fades, and normalize loudness locally.',
    path: '/audio-edit',
    aliases: ['/trim-audio', '/merge-audio'],
    engineDomain: 'media',
    keywords: ['audio', 'trim', 'merge', 'concat', 'speed', 'loudnorm', 'fade', 'waveform', 'ffmpeg'],
    acceptedMimeTypes: ['audio/*', 'video/*'],
    cliTemplate: () => undefined,
  },
  {
    id: 'video-frames',
    name: 'Video Frame Extractor & Contact Sheet',
    category: 'media',
    icon: 'columns',
    description: 'Grab single high-res frames instantly, export frame bursts as PNG/JPG ZIP, or generate thumbnail contact sheets locally.',
    path: '/video-frames',
    aliases: ['/extract-frames', '/contact-sheet'],
    engineDomain: 'media',
    keywords: ['video', 'frame', 'screenshot', 'snapshot', 'contact sheet', 'burst', 'png', 'zip'],
    acceptedMimeTypes: ['video/*'],
    cliTemplate: () => undefined,
  },
  {
    id: 'video-edit',
    name: 'Video Merger, Speed, Reverse & Rotate',
    category: 'media',
    icon: 'layers-intersect',
    description: 'Concatenate video clips, change speed (0.25×–4×), reverse short clips, and rotate or flip videos offline.',
    path: '/video-edit',
    aliases: ['/merge-video', '/video-speed', '/rotate-video'],
    engineDomain: 'media',
    keywords: ['video', 'merge', 'concat', 'speed', 'reverse', 'rotate', 'flip', 'ffmpeg'],
    acceptedMimeTypes: ['video/*'],
    cliTemplate: () => undefined,
  },
];

export function getToolById(id: string): ToolDescriptor {
  const found = TOOL_REGISTRY.find((t) => t.id === id);
  if (!found) {
    throw new Error(`Unknown tool id: ${id}`);
  }
  return found;
}

export function resolveDirectRoute(rawInput: string): string | null {
  const trimmed = rawInput.trim().toLowerCase();
  if (!trimmed) return null;
  const normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  if (normalized === '/workflows' || normalized === '/workflow') {
    return '/workflows';
  }
  if (normalized === '/' || normalized === '/offline' || normalized === '/pre-install') {
    return normalized;
  }
  for (const tool of TOOL_REGISTRY) {
    if (tool.path === normalized || tool.aliases.includes(normalized)) {
      return normalized;
    }
  }
  return null;
}

export type ToolSearchLocalizer = (tool: ToolDescriptor) => {
  name: string;
  description: string;
  categoryLabel: string;
};

let activeSearchLocalizer: ToolSearchLocalizer | null = null;

export function setToolSearchLocalizer(fn: ToolSearchLocalizer | null): void {
  activeSearchLocalizer = fn;
}

export function searchTools(
  query: string,
  category: 'all' | ToolCategory = 'all',
  localizer: ToolSearchLocalizer | null = activeSearchLocalizer,
): ToolDescriptor[] {
  const q = query.trim().toLowerCase();
  const normalizedPath = q.startsWith('/') ? q : `/${q}`;

  const matched = TOOL_REGISTRY.filter((tool) => {
    if (category !== 'all' && tool.category !== category) return false;
    if (!q) return true;
    const loc = localizer ? localizer(tool) : null;
    const haystack = [
      tool.name,
      tool.description,
      tool.category,
      CATEGORY_LABELS[tool.category],
      tool.path,
      tool.aliases.join(' '),
      tool.keywords.join(' '),
      loc?.name ?? '',
      loc?.description ?? '',
      loc?.categoryLabel ?? '',
    ]
      .join(' ')
      .toLowerCase();
    return q.split(/\s+/).every((part) => {
      const bare = part.startsWith('/') ? part.slice(1) : part;
      return haystack.includes(part) || (bare.length > 0 && haystack.includes(bare));
    });
  });

  if (!q) return matched;

  const score = (tool: ToolDescriptor): number => {
    if (tool.path === normalizedPath || tool.aliases.includes(normalizedPath)) return 0;
    if (
      tool.path.startsWith(normalizedPath) ||
      tool.aliases.some((a) => a.startsWith(normalizedPath))
    ) {
      return 1;
    }
    const loc = localizer ? localizer(tool) : null;
    if (
      tool.name.toLowerCase().includes(q) ||
      (loc && loc.name.toLowerCase().includes(q))
    ) {
      return 2;
    }
    return 3;
  };

  return [...matched].sort((a, b) => score(a) - score(b));
}

const RECENT_KEY = 'ogun-recent-tools';
const FAVORITE_KEY = 'ogun-favorite-tools';

export function getRecentToolIds(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function recordRecentTool(id: string): void {
  try {
    const prev = getRecentToolIds().filter((x) => x !== id);
    localStorage.setItem(RECENT_KEY, JSON.stringify([id, ...prev].slice(0, 8)));
  } catch {
    // ignore storage errors
  }
}

export function getFavoriteToolIds(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of parsed) {
      if (typeof item === 'string' && !seen.has(item)) {
        seen.add(item);
        out.push(item);
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function isFavoriteTool(id: string): boolean {
  return getFavoriteToolIds().includes(id);
}

export function toggleFavoriteTool(id: string): string[] {
  const prev = getFavoriteToolIds();
  const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
  try {
    localStorage.setItem(FAVORITE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

/**
 * Returns user-starred favorite tools in saved order, deduplicated.
 */
export function getFavoriteTools(
  favoriteIds: string[] = getFavoriteToolIds(),
): ToolDescriptor[] {
  const seen = new Set<string>();
  const items: ToolDescriptor[] = [];

  for (const id of favoriteIds) {
    if (seen.has(id)) continue;
    const tool = TOOL_REGISTRY.find((t) => t.id === id);
    if (tool) {
      seen.add(id);
      items.push(tool);
    }
  }

  return items;
}
