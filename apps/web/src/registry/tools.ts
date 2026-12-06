import type { ToolIconName } from '../components/ui/ToolIcon';

export type ToolCategory =
  | 'crypto'
  | 'gif'
  | 'text'
  | 'calc'
  | 'doc'
  | 'image'
  | 'pdf'
  | 'archive'
  | 'media'
  | 'ai';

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
  cliTemplate: (opts?: Record<string, string | number | boolean | undefined>) => string;
}

export const TOOL_CATEGORIES: { id: 'all' | ToolCategory; label: string }[] = [
  { id: 'all', label: 'All Tools' },
  { id: 'crypto', label: 'Crypto & Security' },
  { id: 'text', label: 'Text & Code' },
  { id: 'calc', label: 'Calc, Network & QR' },
  { id: 'doc', label: 'Docs & Citations' },
  { id: 'gif', label: 'GIF Studio' },
  { id: 'image', label: 'Image Studio' },
  { id: 'pdf', label: 'PDF Powerhouse' },
  { id: 'archive', label: 'Archives' },
  { id: 'media', label: 'Video & Audio' },
  { id: 'ai', label: 'AI & OCR' },
];

export const TOOL_REGISTRY: ToolDescriptor[] = [
  // ── Crypto & Security ──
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
    name: 'UUID, ULID, NanoID & Password Studio',
    category: 'crypto',
    icon: 'password-fingerprint',
    description: 'Generate bulk UUID v4/v7, ULIDs, custom NanoIDs, high-entropy passwords, Diceware passphrases, and PINs.',
    path: '/uuid',
    aliases: ['/id', '/ulid', '/nanoid', '/password', '/passphrase', '/pin'],
    engineDomain: 'crypto',
    keywords: ['uuid', 'uuidv4', 'uuidv7', 'ulid', 'nanoid', 'password', 'passphrase', 'pin', 'entropy', 'random'],
    cliTemplate: (opts = {}) => {
      const mode = opts.mode ?? 'uuidv7';
      const count = opts.count ?? 5;
      if (mode === 'password') {
        return `ogun crypto password --length ${opts.length ?? 24} --count ${count}`;
      }
      if (mode === 'passphrase') {
        return `ogun crypto passphrase --words ${opts.words ?? 6} --count ${count}`;
      }
      if (mode === 'pin') {
        return `ogun crypto pin --length 6 --count ${count}`;
      }
      if (mode === 'nanoid') {
        return `ogun crypto nanoid --length ${opts.length ?? 21} --count ${count}`;
      }
      if (mode === 'ulid') return `ogun crypto ulid --count ${count}`;
      return `ogun crypto uuid --version ${mode === 'uuidv7' ? 7 : 4} --count ${count}`;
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
    aliases: ['/encode', '/decode', '/base58', '/hex', '/urlencode'],
    engineDomain: 'crypto',
    keywords: ['base64', 'base58', 'hex', 'url', 'data-uri', 'encode', 'decode'],
    acceptedMimeTypes: ['*/*'],
    cliTemplate: (opts = {}) =>
      `ogun crypto ${opts.direction ?? 'encode'} - --format ${opts.format ?? 'base64'}`,
  },
  {
    id: 'crypto-encrypt',
    name: 'Local File Encryption (Age & AES-256)',
    category: 'crypto',
    icon: 'shield-lock',
    description: 'Encrypt and decrypt sensitive files or notes locally with standard Age or AES-256-GCM.',
    path: '/encrypt',
    aliases: ['/decrypt', '/age', '/aes'],
    engineDomain: 'crypto',
    keywords: ['encrypt', 'decrypt', 'age', 'aes', 'aes-256-gcm', 'cipher', 'privacy'],
    acceptedMimeTypes: ['*/*'],
    cliTemplate: (opts = {}) =>
      opts.action === 'decrypt'
        ? `ogun crypto decrypt input.age --passphrase "..." -o output.bin`
        : `ogun crypto encrypt input.txt --algo ${opts.algorithm ?? 'age-armor'} --passphrase "..." -o secret.age`,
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

  // ── Text & Code ──
  {
    id: 'text-formatter',
    name: 'Code & Data Formatter + SVGO',
    category: 'text',
    icon: 'braces',
    description: 'Pretty-print, minify, and optimize JSON, YAML, XML, SQL, JS/TS, HTML, CSS, CSV, and SVG.',
    path: '/format',
    aliases: ['/fmt', '/json', '/yaml', '/xml', '/sql', '/svgo', '/prettier'],
    engineDomain: 'text',
    keywords: ['format', 'prettier', 'json', 'yaml', 'xml', 'sql', 'svgo', 'svg', 'minify', 'beautify'],
    cliTemplate: (opts = {}) =>
      `ogun text fmt - --lang ${opts.lang ?? 'json'}${opts.minify ? ' --minify' : ''}`,
  },
  {
    id: 'text-counter-case',
    name: 'Word Counter & Case Converter',
    category: 'text',
    icon: 'letter-case',
    description: 'Unicode grapheme/word/sentence counter, reading time, and 10 instant code/writing case transforms.',
    path: '/count',
    aliases: ['/words', '/case', '/counter'],
    engineDomain: 'text',
    keywords: ['word count', 'character', 'case', 'camelcase', 'snake_case', 'kebab-case', 'title'],
    cliTemplate: () => `ogun text stats - --json`,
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
    id: 'text-utilities',
    name: 'Lines, Find/Replace, Slug, Lorem & MD Table',
    category: 'text',
    icon: 'list-details',
    description: 'Deduplicate/sort lines, regex find & replace, URL slugs, diacritics stripper, mock JSON, and Markdown tables.',
    path: '/text',
    aliases: ['/lines', '/replace', '/slug', '/lorem', '/accents', '/md-table'],
    engineDomain: 'text',
    keywords: ['lines', 'dedupe', 'sort', 'replace', 'slug', 'diacritics', 'accents', 'lorem', 'fake', 'markdown table'],
    cliTemplate: (opts = {}) => {
      if (opts.sub === 'slug') return `ogun text slug "Hello World!"`;
      if (opts.sub === 'lorem') return `ogun text lorem --count 3`;
      if (opts.sub === 'mdtable') return `ogun text md-table data.csv`;
      return `ogun text lines - --dedupe --sort asc`;
    },
  },

  // ── Calculators, Network & Barcodes ──
  {
    id: 'calc-math-units',
    name: 'Scientific, Programmer Calc & Unit Converter',
    category: 'calc',
    icon: 'calculator',
    description: 'Scientific math expressions, HEX/BIN/OCT bitwise calculator, and 8-category unit converter.',
    path: '/calc',
    aliases: ['/math', '/units', '/convert', '/programmer'],
    engineDomain: 'util',
    keywords: ['calculator', 'math', 'scientific', 'programmer', 'hex', 'binary', 'bitwise', 'unit', 'convert'],
    cliTemplate: (opts = {}) =>
      opts.tab === 'units'
        ? `ogun calc unit ${opts.unitCat ?? 'length'} ${opts.unitVal ?? 1} ${opts.unitFrom ?? 'km'} ${opts.unitTo ?? 'mi'}`
        : `ogun calc eval "${opts.expr ?? '2 + 3 * 4'}"`,
  },
  {
    id: 'calc-datetime',
    name: 'Date Calculator, Timestamps & World Clock',
    category: 'calc',
    icon: 'calendar-time',
    description: 'Calculate date differences, ISO week numbers, Unix timestamps, and compare global timezones.',
    path: '/date',
    aliases: ['/time', '/timestamp', '/unix', '/clock', '/timezone'],
    engineDomain: 'util',
    keywords: ['date', 'time', 'unix', 'timestamp', 'world clock', 'timezone', 'iso week'],
    cliTemplate: (opts = {}) =>
      `ogun calc date-diff ${opts.fromDate ?? '2026-01-01'} ${opts.toDate ?? '2026-12-31'}`,
  },
  {
    id: 'calc-chmod',
    name: 'Chmod / Unix Permission Calculator',
    category: 'calc',
    icon: 'lock-access',
    description: 'Interactive Unix permission matrix converting between octal (755) and symbolic (rwxr-xr-x).',
    path: '/chmod',
    aliases: ['/permissions'],
    engineDomain: 'util',
    keywords: ['chmod', 'permissions', 'unix', 'linux', 'octal', '755', '644'],
    cliTemplate: (opts = {}) => `ogun calc chmod ${opts.mode ?? '755'}`,
  },
  {
    id: 'calc-network',
    name: 'Network, CIDR Subnet & IP Inspector',
    category: 'calc',
    icon: 'network',
    description: 'Compute IPv4/IPv6 CIDR subnets, host ranges, netmasks, User-Agent details, and opt-in public IP.',
    path: '/subnet',
    aliases: ['/cidr', '/ip', '/network'],
    engineDomain: 'util',
    keywords: ['cidr', 'subnet', 'ip', 'ipv4', 'ipv6', 'netmask', 'network', 'user-agent'],
    cliTemplate: (opts = {}) => `ogun calc subnet ${opts.cidr ?? '192.168.1.42/24'} --json`,
  },
  {
    id: 'calc-design-everyday',
    name: 'WCAG Contrast, Aspect/DPI, Split Bill & Pomodoro',
    category: 'calc',
    icon: 'contrast',
    description: 'Verify WCAG AA/AAA contrast ratios, compute aspect ratios & PPI, split bills, and run an offline Pomodoro timer.',
    path: '/contrast',
    aliases: ['/wcag', '/aspect', '/dpi', '/ppi', '/bill', '/tip', '/pomodoro', '/timer'],
    engineDomain: 'util',
    keywords: ['wcag', 'contrast', 'accessibility', 'aspect ratio', 'dpi', 'ppi', 'split bill', 'tip', 'pomodoro', 'timer'],
    cliTemplate: (opts = {}) =>
      opts.tab === 'aspect'
        ? `ogun calc aspect ${opts.width ?? 1920} ${opts.height ?? 1080}`
        : `ogun calc wcag "${opts.fg ?? '#0F172A'}" "${opts.bg ?? '#F8FAFC'}"`,
  },
  {
    id: 'barcode-studio',
    name: 'QR Code & Barcode Generator / Scanner',
    category: 'calc',
    icon: 'qrcode',
    description: 'Generate crisp SVG/PNG QR, Code 128, EAN-13, UPC-A, and DataMatrix codes — or decode from images.',
    path: '/qr',
    aliases: ['/barcode', '/qrcode', '/ean', '/upc', '/scan'],
    engineDomain: 'util',
    keywords: ['qr', 'qrcode', 'barcode', 'ean13', 'upca', 'code128', 'datamatrix', 'scan', 'decode'],
    acceptedMimeTypes: ['image/*'],
    cliTemplate: (opts = {}) =>
      `ogun barcode generate "${opts.content ?? 'https://ogun.local'}" --format ${opts.format ?? 'qr'} -o code.png`,
  },

  // ── Documents & Citations ──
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
    name: 'Universal Document Converter (MD / HTML / DOCX / PDF)',
    category: 'doc',
    icon: 'file-export',
    description: 'Convert locally between TXT, Markdown, HTML, Word (.docx), and PDF documents.',
    path: '/doc',
    aliases: ['/markdown', '/md', '/docx', '/html'],
    engineDomain: 'doc',
    keywords: ['markdown', 'html', 'txt', 'docx', 'word', 'pdf', 'document', 'convert'],
    acceptedMimeTypes: ['.md', '.html', '.txt', '.docx'],
    cliTemplate: (opts = {}) =>
      `ogun doc convert input.${opts.from ?? 'md'} --from ${opts.from ?? 'markdown'} --to ${opts.to ?? 'html'} -o out.${opts.to ?? 'html'}`,
  },

  // ── GIF Studio ──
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
    id: 'gif-reverse-speed',
    name: 'GIF Reverse & Speed Controller',
    category: 'gif',
    icon: 'gauge',
    description: 'Reverse animated GIFs or scale playback speed and FPS with live before/after preview.',
    path: '/gif-speed',
    aliases: ['/gif-reverse', '/reverse-gif'],
    engineDomain: 'gif',
    keywords: ['gif', 'reverse', 'speed', 'fps', 'slow', 'fast', 'boomerang', 'delay'],
    acceptedMimeTypes: ['image/gif'],
    cliTemplate: (opts = {}) => {
      const file = opts.file ?? 'input.gif';
      const out = opts.output ?? 'output.gif';
      if (opts.operation === 'reverse') {
        return `ogun gif reverse ${file} -o ${out}`;
      }
      if (opts.targetFps) {
        return `ogun gif speed ${file} --fps ${opts.targetFps} -o ${out}`;
      }
      return `ogun gif speed ${file} --factor ${opts.factor ?? 2.0} -o ${out}`;
    },
  },
  {
    id: 'gif-studio',
    name: 'GIF Studio (Frames, Sprites, FX, Palette & Creator)',
    category: 'gif',
    icon: 'gif',
    description:
      'Complete GIF workbench: frame splitter ZIP, sprite sheets, boomerang, palette/dither optimizer, shape masks, chroma key, filters, text overlays & generator.',
    path: '/gif',
    aliases: ['/spritesheet', '/boomerang'],
    engineDomain: 'gif',
    keywords: [
      'gif',
      'studio',
      'spritesheet',
      'boomerang',
      'optimize',
      'quantize',
      'palette',
      'gameboy',
      'chroma key',
      'mask',
      'polaroid',
      'caption',
      'marquee',
      'placeholder',
    ],
    acceptedMimeTypes: ['image/gif', 'image/png'],
    cliTemplate: (opts = {}) => {
      if (opts.mode === 'spritesheet') return `ogun gif spritesheet input.gif --columns 4 -o sheet.png`;
      if (opts.mode === 'frames') return `ogun gif boomerang input.gif -o boomerang.gif`;
      return `ogun gif extract-frames input.gif -o frames.zip`;
    },
  },

  // ── Image & Graphics Studio ──
  {
    id: 'img-studio',
    name: 'Image Studio (Convert, Compress, EXIF, Colors & Favicons)',
    category: 'image',
    icon: 'photo-edit',
    description:
      'Convert & compress PNG/JPG/WebP/GIF/ICO, resize/crop/mask/watermark, strip EXIF losslessly, convert HEX/OKLCH palettes, and generate Favicon ZIP packs.',
    path: '/image',
    aliases: ['/img', '/photo', '/webp', '/exif', '/color', '/oklch', '/favicon', '/favicons'],
    engineDomain: 'img',
    keywords: [
      'image',
      'convert',
      'compress',
      'resize',
      'webp',
      'png',
      'jpg',
      'ico',
      'exif',
      'strip',
      'color',
      'oklch',
      'palette',
      'favicon',
      'watermark',
    ],
    acceptedMimeTypes: ['image/*'],
    cliTemplate: (opts = {}) => {
      if (opts.tab === 'exif') return `ogun img strip-exif photo.jpg -o clean.jpg`;
      if (opts.tab === 'favicons') return `ogun img favicon-pack logo.png -o favicons.zip`;
      if (opts.tab === 'colors') return `ogun img color "${opts.hexColor ?? '#EA580C'}" --json`;
      return `ogun img convert photo.png --format ${opts.format ?? 'webp'} -o out.${opts.format ?? 'webp'}`;
    },
  },

  // ── PDF Powerhouse ──
  {
    id: 'pdf-studio',
    name: 'PDF Studio (Merge, Split, Rotate, Stamp, Compress & Img→PDF)',
    category: 'pdf',
    icon: 'file-pdf',
    description:
      'Merge & split PDFs, rotate pages, compress streams, stamp page numbers & watermarks, extract embedded images, bundle images to PDF, and unlock PDFs locally.',
    path: '/pdf',
    aliases: ['/pdf-merge', '/pdf-split'],
    engineDomain: 'pdf',
    keywords: [
      'pdf',
      'merge',
      'split',
      'rotate',
      'compress',
      'watermark',
      'page numbers',
      'extract images',
      'image to pdf',
      'unlock',
    ],
    acceptedMimeTypes: ['application/pdf', 'image/*'],
    cliTemplate: (opts = {}) => {
      if (opts.op === 'split') return `ogun pdf split input.pdf --pages ${opts.range ?? '1-3'} -o split.pdf`;
      if (opts.op === 'rotate') return `ogun pdf rotate input.pdf --degrees ${opts.degrees ?? 90} -o rotated.pdf`;
      if (opts.op === 'compress') return `ogun pdf compress input.pdf -o compressed.pdf`;
      if (opts.op === 'stamp') return `ogun pdf stamp input.pdf --page-numbers --watermark CONFIDENTIAL -o stamped.pdf`;
      if (opts.op === 'fromImages') return `ogun pdf from-images page1.png page2.png -o bundle.pdf`;
      return `ogun pdf merge a.pdf b.pdf -o merged.pdf`;
    },
  },

  // ── Archives ──
  {
    id: 'archive-studio',
    name: 'Archive Inspector, Extractor & Compressor (.zip / .tar.gz / .7z)',
    category: 'archive',
    icon: 'file-zip',
    description:
      'Inspect file trees & selectively extract files from .zip, .tar, .tar.gz, .gz, and .7z archives, or pack local files offline.',
    path: '/zip',
    aliases: ['/archive', '/tar', '/unzip', '/7z', '/gzip'],
    engineDomain: 'archive',
    keywords: ['archive', 'zip', 'tar', 'gzip', 'tar.gz', '7z', 'extract', 'compress', 'unpack'],
    acceptedMimeTypes: ['.zip', '.tar', '.gz', '.tgz', '.7z'],
    cliTemplate: (opts = {}) =>
      opts.mode === 'create'
        ? `ogun archive create a.txt b.txt --format ${opts.packFormat ?? 'zip'} -o bundle.${opts.packFormat ?? 'zip'}`
        : `ogun archive inspect archive.zip --json`,
  },

  // ── Video & Audio ──
  {
    id: 'video-audio-studio',
    name: 'Video & Audio Studio (Convert, Crop, Trim & Extract Audio)',
    category: 'media',
    icon: 'movie',
    description:
      'Transcode MP4/WebM/MOV/MKV/AVI/GIF, crop to 9:16/1:1/16:9 social presets, trim with target MB budgets, and extract MP3/WAV/OGG/FLAC/M4A audio locally.',
    path: '/video',
    aliases: ['/audio', '/media', '/ffmpeg', '/mp4', '/mp3'],
    engineDomain: 'media',
    keywords: [
      'video',
      'audio',
      'ffmpeg',
      'mp4',
      'webm',
      'mov',
      'mkv',
      'avi',
      'mp3',
      'wav',
      'flac',
      'trim',
      'crop',
      'compress',
      'extract',
    ],
    acceptedMimeTypes: ['video/*', 'audio/*'],
    cliTemplate: (opts = {}) => {
      if (opts.tab === 'audio') {
        return `ogun audio extract clip.mp4 --format ${opts.audioFmt ?? 'mp3'} -o audio.${opts.audioFmt ?? 'mp3'}`;
      }
      if (opts.tab === 'resize') {
        return `ogun video resize clip.mp4 --aspect 9:16 --width 1080 -o vertical.mp4`;
      }
      if (opts.tab === 'trim') {
        return `ogun video trim clip.mp4 --start 0 --duration 10 --target-mb 8 -o trimmed.mp4`;
      }
      return `ogun video convert clip.mp4 -o out.${opts.videoFmt ?? 'mp4'}`;
    },
  },

  // ── Local AI & OCR ──
  {
    id: 'ai-ocr',
    name: 'Local OCR (Image to Text)',
    category: 'ai',
    icon: 'text-scan',
    description:
      'Extract text from screenshots, receipts, and scanned pages offline using on-demand cached Tesseract.js WASM language packs.',
    path: '/ocr',
    aliases: ['/tesseract', '/image-to-text'],
    engineDomain: 'ai',
    keywords: ['ocr', 'text', 'scan', 'tesseract', 'image to text', 'receipt', 'screenshot', 'ai'],
    acceptedMimeTypes: ['image/*'],
    cliTemplate: (opts = {}) => `ogun ocr page.png --lang ${opts.lang ?? 'eng'}`,
  },
  {
    id: 'ai-bg-remove',
    name: 'Local Background & Chroma Key Remover',
    category: 'ai',
    icon: 'background',
    description:
      'Remove solid or green/blue-screen backgrounds locally with alpha edge cleanup and instant transparent checkerboard preview.',
    path: '/bg-remove',
    aliases: ['/remove-bg', '/cutout', '/chroma-key', '/greenscreen'],
    engineDomain: 'img',
    keywords: ['background', 'remove', 'cutout', 'transparent', 'chroma key', 'green screen', 'alpha', 'ai'],
    acceptedMimeTypes: ['image/*'],
    cliTemplate: (opts = {}) =>
      `ogun img chroma-key photo.png --color "${opts.keyColor ?? '#00FF00'}" --tolerance 55 -o cutout.png`,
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

export function searchTools(
  query: string,
  category: 'all' | ToolCategory = 'all',
): ToolDescriptor[] {
  const q = query.trim().toLowerCase();
  const normalizedPath = q.startsWith('/') ? q : `/${q}`;

  const matched = TOOL_REGISTRY.filter((tool) => {
    if (category !== 'all' && tool.category !== category) return false;
    if (!q) return true;
    const haystack =
      `${tool.name} ${tool.description} ${tool.category} ${tool.path} ${tool.aliases.join(' ')} ${tool.keywords.join(' ')}`.toLowerCase();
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
    if (tool.name.toLowerCase().includes(q)) return 2;
    return 3;
  };

  return [...matched].sort((a, b) => score(a) - score(b));
}

const RECENT_KEY = 'ogun-recent-tools';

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
