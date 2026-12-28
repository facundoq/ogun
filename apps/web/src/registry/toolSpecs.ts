import { inferMimeFromFilename } from '../platform/handoff';
import { TOOL_REGISTRY, type ToolDescriptor } from './tools';

export type ToolDataType =
  | 'text'
  | 'image'
  | 'gif'
  | 'pdf'
  | 'archive'
  | 'video'
  | 'audio'
  | 'document'
  | 'data'
  | 'file'
  | 'interact'
  | 'none';

export interface ToolPortSpec {
  id: string;
  label: string;
  type: ToolDataType;
  multiple?: boolean;
  optional?: boolean;
  instruction?: string;
  mimeTypes?: string[];
}

export type ToolParamType = 'select' | 'number' | 'boolean' | 'string' | 'color';

export interface ToolParamOption {
  value: string;
  label: string;
}

export interface ToolParamSpec {
  id: string;
  label: string;
  type: ToolParamType;
  defaultValue: string | number | boolean;
  description?: string;
  options?: ToolParamOption[];
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  placeholder?: string;
  required?: boolean;
  visibleWhen?: {
    paramId: string;
    values: (string | number | boolean)[];
  };
}

export interface ToolIoSpec {
  toolId: string;
  inputs: ToolPortSpec[];
  outputs: ToolPortSpec[];
  params: ToolParamSpec[];
  executionMode: 'auto' | 'interact';
}

export const DATA_TYPE_LABELS: Record<ToolDataType, string> = {
  text: 'Text',
  image: 'Image',
  gif: 'GIF',
  pdf: 'PDF',
  archive: 'Archive',
  video: 'Video',
  audio: 'Audio',
  document: 'Document',
  data: 'Structured Data',
  file: 'Any File',
  interact: 'User Interaction',
  none: 'None',
};

const FORMAT_OPT = (value: string, label: string): ToolParamOption => ({ value, label });

const INTERACT_PORT = (label: string, instruction: string): ToolPortSpec => ({
  id: 'interact',
  label,
  type: 'interact',
  instruction,
});

export const TOOL_SPECS: Record<string, ToolIoSpec> = {
  // ── Crypto & Security (7) ──
  'crypto-hash': {
    toolId: 'crypto-hash',
    inputs: [{ id: 'input', label: 'Text or File', type: 'file', mimeTypes: ['*/*'] }],
    outputs: [{ id: 'digest', label: 'Hash Digest', type: 'text' }],
    params: [
      {
        id: 'algorithm',
        label: 'Hash Algorithm',
        type: 'select',
        defaultValue: 'sha256',
        options: [
          FORMAT_OPT('blake3', 'BLAKE3'),
          FORMAT_OPT('sha256', 'SHA-256'),
          FORMAT_OPT('sha512', 'SHA-512'),
          FORMAT_OPT('sha1', 'SHA-1'),
          FORMAT_OPT('md5', 'MD5'),
        ],
      },
    ],
    executionMode: 'auto',
  },
  'crypto-id': {
    toolId: 'crypto-id',
    inputs: [{ id: 'none', label: 'No Input Required', type: 'none' }],
    outputs: [{ id: 'ids', label: 'Generated IDs', type: 'text' }],
    params: [
      {
        id: 'format',
        label: 'Identifier Format',
        type: 'select',
        defaultValue: 'uuidv7',
        options: [
          FORMAT_OPT('uuidv7', 'UUID v7 (Time-ordered)'),
          FORMAT_OPT('uuidv4', 'UUID v4 (Random)'),
          FORMAT_OPT('ulid', 'ULID'),
          FORMAT_OPT('nanoid', 'NanoID'),
        ],
      },
      { id: 'count', label: 'Count', type: 'number', defaultValue: 5, min: 1, max: 100, step: 1 },
      {
        id: 'length',
        label: 'NanoID Length',
        type: 'number',
        defaultValue: 21,
        min: 4,
        max: 64,
        step: 1,
        visibleWhen: { paramId: 'format', values: ['nanoid'] },
      },
      { id: 'uppercase', label: 'Uppercase', type: 'boolean', defaultValue: false },
    ],
    executionMode: 'auto',
  },
  'crypto-password': {
    toolId: 'crypto-password',
    inputs: [{ id: 'none', label: 'No Input Required', type: 'none' }],
    outputs: [{ id: 'secrets', label: 'Generated Passwords / PINs', type: 'text' }],
    params: [
      {
        id: 'mode',
        label: 'Mode',
        type: 'select',
        defaultValue: 'password',
        options: [
          FORMAT_OPT('password', 'Random Password'),
          FORMAT_OPT('passphrase', 'Diceware Passphrase'),
          FORMAT_OPT('pin', 'Numeric PIN'),
        ],
      },
      { id: 'length', label: 'Length / Words', type: 'number', defaultValue: 20, min: 4, max: 64, step: 1 },
      { id: 'count', label: 'Count', type: 'number', defaultValue: 5, min: 1, max: 50, step: 1 },
      {
        id: 'symbols',
        label: 'Include Symbols',
        type: 'boolean',
        defaultValue: true,
        visibleWhen: { paramId: 'mode', values: ['password'] },
      },
    ],
    executionMode: 'auto',
  },
  'crypto-jwt': {
    toolId: 'crypto-jwt',
    inputs: [{ id: 'token', label: 'JWT Token', type: 'text' }],
    outputs: [{ id: 'claims', label: 'Decoded Claims (JSON)', type: 'data', mimeTypes: ['application/json'] }],
    params: [],
    executionMode: 'auto',
  },
  'crypto-encode': {
    toolId: 'crypto-encode',
    inputs: [{ id: 'input', label: 'Text or File', type: 'file', mimeTypes: ['*/*'] }],
    outputs: [{ id: 'output', label: 'Encoded / Decoded Output', type: 'text' }],
    params: [
      {
        id: 'direction',
        label: 'Direction',
        type: 'select',
        defaultValue: 'encode',
        options: [FORMAT_OPT('encode', 'Encode'), FORMAT_OPT('decode', 'Decode')],
      },
      {
        id: 'format',
        label: 'Encoding Format',
        type: 'select',
        defaultValue: 'base64',
        options: [
          FORMAT_OPT('base64', 'Base64'),
          FORMAT_OPT('base64url', 'Base64URL'),
          FORMAT_OPT('base58', 'Base58'),
          FORMAT_OPT('hex', 'Hex'),
          FORMAT_OPT('url', 'URL Percent-Encoded'),
        ],
      },
    ],
    executionMode: 'auto',
  },
  'crypto-encrypt': {
    toolId: 'crypto-encrypt',
    inputs: [{ id: 'input', label: 'File or Text', type: 'file', mimeTypes: ['*/*'] }],
    outputs: [{ id: 'cipher', label: 'Encrypted / Decrypted File', type: 'file' }],
    params: [
      {
        id: 'action',
        label: 'Action',
        type: 'select',
        defaultValue: 'encrypt',
        options: [FORMAT_OPT('encrypt', 'Encrypt'), FORMAT_OPT('decrypt', 'Decrypt')],
      },
      {
        id: 'algorithm',
        label: 'Encryption Format',
        type: 'select',
        defaultValue: 'age-armor',
        visibleWhen: { paramId: 'action', values: ['encrypt'] },
        options: [
          FORMAT_OPT('age-armor', 'Age (ASCII Armor)'),
          FORMAT_OPT('age', 'Age (Binary)'),
          FORMAT_OPT('aes256gcm-armor', 'AES-256-GCM (Text Armor)'),
          FORMAT_OPT('xchacha20poly1305-armor', 'XChaCha20-Poly1305 (Text Armor)'),
          FORMAT_OPT('chacha20poly1305-armor', 'ChaCha20-Poly1305 (Text Armor)'),
          FORMAT_OPT('openssl-aes256cbc-base64', 'OpenSSL AES-256-CBC (Base64)'),
        ],
      },
      {
        id: 'passphrase',
        label: 'Passphrase',
        type: 'string',
        defaultValue: '',
        required: true,
        placeholder: 'Remember this passphrase to decrypt later',
      },
    ],
    executionMode: 'auto',
  },
  'crypto-keygen': {
    toolId: 'crypto-keygen',
    inputs: [{ id: 'none', label: 'No Input Required', type: 'none' }],
    outputs: [{ id: 'keypair', label: 'OpenSSH Keypair Text', type: 'text' }],
    params: [
      {
        id: 'comment',
        label: 'Key Comment',
        type: 'string',
        defaultValue: 'user@ogun.local',
        placeholder: 'user@host',
      },
    ],
    executionMode: 'auto',
  },

  // ── Text & Code (12) ──
  'text-formatter': {
    toolId: 'text-formatter',
    inputs: [{ id: 'code', label: 'Code or Data Text', type: 'text' }],
    outputs: [{ id: 'formatted', label: 'Formatted Text / Data', type: 'text' }],
    params: [
      {
        id: 'language',
        label: 'Language',
        type: 'select',
        defaultValue: 'json',
        options: [
          FORMAT_OPT('json', 'JSON'),
          FORMAT_OPT('yaml', 'YAML'),
          FORMAT_OPT('xml', 'XML'),
          FORMAT_OPT('sql', 'SQL'),
          FORMAT_OPT('javascript', 'JavaScript'),
          FORMAT_OPT('typescript', 'TypeScript'),
          FORMAT_OPT('html', 'HTML'),
          FORMAT_OPT('css', 'CSS'),
          FORMAT_OPT('csv', 'CSV'),
        ],
      },
      { id: 'indent', label: 'Indent Spaces', type: 'number', defaultValue: 2, min: 2, max: 8, step: 2 },
      {
        id: 'minify',
        label: 'Minify',
        type: 'boolean',
        defaultValue: false,
        visibleWhen: { paramId: 'language', values: ['json', 'xml', 'sql'] },
      },
    ],
    executionMode: 'auto',
  },
  'text-counter': {
    toolId: 'text-counter',
    inputs: [{ id: 'text', label: 'Source Text', type: 'text' }],
    outputs: [{ id: 'metrics', label: 'Text Metrics (JSON)', type: 'data', mimeTypes: ['application/json'] }],
    params: [],
    executionMode: 'auto',
  },
  'text-case': {
    toolId: 'text-case',
    inputs: [{ id: 'text', label: 'Source Text', type: 'text' }],
    outputs: [{ id: 'converted', label: 'Converted Text', type: 'text' }],
    params: [
      {
        id: 'style',
        label: 'Target Case',
        type: 'select',
        defaultValue: 'camel',
        options: [
          FORMAT_OPT('camel', 'camelCase'),
          FORMAT_OPT('pascal', 'PascalCase'),
          FORMAT_OPT('snake', 'snake_case'),
          FORMAT_OPT('kebab', 'kebab-case'),
          FORMAT_OPT('screaming_snake', 'SCREAMING_SNAKE_CASE'),
          FORMAT_OPT('title', 'Title Case'),
          FORMAT_OPT('upper', 'UPPERCASE'),
          FORMAT_OPT('lower', 'lowercase'),
        ],
      },
    ],
    executionMode: 'auto',
  },
  'text-diff': {
    toolId: 'text-diff',
    inputs: [{ id: 'text', label: 'Modified Text (Compare to Baseline)', type: 'text' }],
    outputs: [{ id: 'patch', label: 'Unified Diff Patch', type: 'text' }],
    params: [
      {
        id: 'baseline',
        label: 'Baseline (Original) Text',
        type: 'string',
        defaultValue: '',
        placeholder: 'Text to diff the workflow input against...',
      },
      { id: 'patience', label: 'Patience Algorithm', type: 'boolean', defaultValue: false },
    ],
    executionMode: 'auto',
  },
  'text-regex': {
    toolId: 'text-regex',
    inputs: [{ id: 'text', label: 'Input Text', type: 'text' }],
    outputs: [{ id: 'matches', label: 'Replaced or Matched Output', type: 'text' }],
    params: [
      { id: 'pattern', label: 'Pattern', type: 'string', defaultValue: '\\w+', required: true },
      { id: 'flags', label: 'Flags', type: 'string', defaultValue: 'g' },
      { id: 'replacement', label: 'Replacement (optional)', type: 'string', defaultValue: '' },
    ],
    executionMode: 'auto',
  },
  'text-cron': {
    toolId: 'text-cron',
    inputs: [{ id: 'expr', label: 'Cron Expression', type: 'text' }],
    outputs: [{ id: 'schedule', label: 'Cron Summary & Runs', type: 'data', mimeTypes: ['application/json'] }],
    params: [{ id: 'count', label: 'Next Runs', type: 'number', defaultValue: 6, min: 1, max: 25, step: 1 }],
    executionMode: 'auto',
  },
  'text-lines': {
    toolId: 'text-lines',
    inputs: [{ id: 'text', label: 'Lines of Text', type: 'text' }],
    outputs: [{ id: 'lines', label: 'Processed Lines', type: 'text' }],
    params: [
      {
        id: 'sort',
        label: 'Sort Order',
        type: 'select',
        defaultValue: 'asc',
        options: [
          FORMAT_OPT('none', 'Keep Order'),
          FORMAT_OPT('asc', 'Ascending (A → Z)'),
          FORMAT_OPT('desc', 'Descending (Z → A)'),
          FORMAT_OPT('numeric', 'Numeric Ascending'),
          FORMAT_OPT('reverse', 'Reverse'),
        ],
      },
      { id: 'deduplicate', label: 'Deduplicate Lines', type: 'boolean', defaultValue: true },
      { id: 'trim', label: 'Trim Whitespace', type: 'boolean', defaultValue: true },
      { id: 'removeEmpty', label: 'Remove Blank Lines', type: 'boolean', defaultValue: true },
    ],
    executionMode: 'auto',
  },
  'text-replace': {
    toolId: 'text-replace',
    inputs: [{ id: 'text', label: 'Source Text', type: 'text' }],
    outputs: [{ id: 'text', label: 'Updated Text', type: 'text' }],
    params: [
      { id: 'find', label: 'Find', type: 'string', defaultValue: '', required: true },
      { id: 'replace', label: 'Replace With', type: 'string', defaultValue: '' },
      { id: 'isRegex', label: 'Use Regex', type: 'boolean', defaultValue: false },
      { id: 'caseInsensitive', label: 'Case Insensitive', type: 'boolean', defaultValue: false },
    ],
    executionMode: 'auto',
  },
  'text-slug': {
    toolId: 'text-slug',
    inputs: [{ id: 'text', label: 'Input Text / Title', type: 'text' }],
    outputs: [{ id: 'slug', label: 'Slugified Text', type: 'text' }],
    params: [
      {
        id: 'mode',
        label: 'Output Mode',
        type: 'select',
        defaultValue: 'slug',
        options: [FORMAT_OPT('slug', 'URL Slug'), FORMAT_OPT('filename', 'Safe Filename')],
      },
      { id: 'separator', label: 'Separator', type: 'string', defaultValue: '-' },
    ],
    executionMode: 'auto',
  },
  'text-accents': {
    toolId: 'text-accents',
    inputs: [{ id: 'text', label: 'Unicode Text', type: 'text' }],
    outputs: [{ id: 'ascii', label: 'ASCII Text', type: 'text' }],
    params: [{ id: 'form', label: 'Normalization', type: 'select', defaultValue: 'ascii', options: [FORMAT_OPT('ascii', 'ASCII Strip'), FORMAT_OPT('nfd', 'NFD')] }],
    executionMode: 'auto',
  },
  'text-lorem': {
    toolId: 'text-lorem',
    inputs: [{ id: 'none', label: 'No Input Required', type: 'none' }],
    outputs: [{ id: 'text', label: 'Placeholder Text / Mock JSON', type: 'text' }],
    params: [
      {
        id: 'unit',
        label: 'Output Type',
        type: 'select',
        defaultValue: 'paragraphs',
        options: [
          FORMAT_OPT('paragraphs', 'Lorem Paragraphs'),
          FORMAT_OPT('sentences', 'Lorem Sentences'),
          FORMAT_OPT('words', 'Lorem Words'),
          FORMAT_OPT('json', 'Mock JSON Array'),
        ],
      },
      { id: 'count', label: 'Count / Rows', type: 'number', defaultValue: 3, min: 1, max: 50, step: 1 },
    ],
    executionMode: 'auto',
  },
  'text-md-table': {
    toolId: 'text-md-table',
    inputs: [{ id: 'csv', label: 'CSV / Delimited Data', type: 'data', mimeTypes: ['text/csv', 'text/plain'] }],
    outputs: [{ id: 'markdown', label: 'Markdown Table', type: 'text' }],
    params: [{ id: 'delimiter', label: 'Delimiter', type: 'string', defaultValue: ',' }],
    executionMode: 'auto',
  },

  // ── Math (3) ──
  'calc-scientific': {
    toolId: 'calc-scientific',
    inputs: [{ id: 'expr', label: 'Math Expression', type: 'text' }],
    outputs: [{ id: 'result', label: 'Evaluated Result', type: 'text' }],
    params: [],
    executionMode: 'auto',
  },
  'calc-units': {
    toolId: 'calc-units',
    inputs: [{ id: 'value', label: 'Numeric Value (Text)', type: 'text' }],
    outputs: [{ id: 'converted', label: 'Converted Value', type: 'text' }],
    params: [
      {
        id: 'category',
        label: 'Unit Category',
        type: 'select',
        defaultValue: 'length',
        options: [
          FORMAT_OPT('length', 'Length'),
          FORMAT_OPT('weight', 'Weight'),
          FORMAT_OPT('temperature', 'Temperature'),
          FORMAT_OPT('data', 'Digital Data'),
          FORMAT_OPT('time', 'Time'),
        ],
      },
      { id: 'from', label: 'From Unit', type: 'string', defaultValue: 'km' },
      { id: 'to', label: 'To Unit', type: 'string', defaultValue: 'mi' },
    ],
    executionMode: 'auto',
  },
  'calc-stats': {
    toolId: 'calc-stats',
    inputs: [
      { id: 'data', label: 'CSV / TSV / JSON Dataset', type: 'data', optional: true, mimeTypes: ['text/csv', 'application/json', 'text/plain'] },
      INTERACT_PORT('Explore Plots & Statistics', 'Inspect your plots/statistics and choose an action, then click Continue Workflow.'),
    ],
    outputs: [{ id: 'summary', label: 'Statistics Summary', type: 'text' }],
    params: [],
    executionMode: 'interact',
  },
  'calc-compound': {
    toolId: 'calc-compound',
    inputs: [{ id: 'principal', label: 'Initial Principal (Numeric Text)', type: 'text', optional: true }],
    outputs: [{ id: 'schedule', label: 'Compound Interest Schedule JSON', type: 'data', mimeTypes: ['application/json'] }],
    params: [
      { id: 'principal', label: 'Initial Principal', type: 'number', defaultValue: 10000, min: 0, max: 1000000000, step: 100 },
      { id: 'annualRatePercent', label: 'Annual Rate (%)', type: 'number', defaultValue: 7, min: 0, max: 100, step: 0.1 },
      { id: 'years', label: 'Years', type: 'number', defaultValue: 10, min: 1, max: 100, step: 1 },
      {
        id: 'compoundingFrequency',
        label: 'Compounding Frequency',
        type: 'select',
        defaultValue: 'monthly',
        options: [
          FORMAT_OPT('annually', 'Annually'),
          FORMAT_OPT('semiannually', 'Semi-Annually'),
          FORMAT_OPT('quarterly', 'Quarterly'),
          FORMAT_OPT('monthly', 'Monthly'),
          FORMAT_OPT('daily', 'Daily'),
          FORMAT_OPT('continuous', 'Continuous'),
        ],
      },
      { id: 'contributionAmount', label: 'Regular Contribution', type: 'number', defaultValue: 200, min: 0, max: 10000000, step: 50 },
      {
        id: 'contributionFrequency',
        label: 'Contribution Frequency',
        type: 'select',
        defaultValue: 'monthly',
        options: [
          FORMAT_OPT('none', 'None'),
          FORMAT_OPT('monthly', 'Monthly'),
          FORMAT_OPT('quarterly', 'Quarterly'),
          FORMAT_OPT('annually', 'Annually'),
        ],
      },
      {
        id: 'contributionTiming',
        label: 'Contribution Timing',
        type: 'select',
        defaultValue: 'end',
        options: [
          FORMAT_OPT('end', 'End of Period'),
          FORMAT_OPT('beginning', 'Beginning of Period'),
        ],
      },
      { id: 'inflationRatePercent', label: 'Inflation Rate (%)', type: 'number', defaultValue: 0, min: 0, max: 100, step: 0.1 },
    ],
    executionMode: 'auto',
  },

  // ── Network (1) ──
  'calc-subnet': {
    toolId: 'calc-subnet',
    inputs: [{ id: 'cidr', label: 'CIDR Prefix (e.g. 192.168.1.0/24)', type: 'text' }],
    outputs: [{ id: 'info', label: 'Subnet JSON', type: 'data', mimeTypes: ['application/json'] }],
    params: [],
    executionMode: 'auto',
  },

  // ── Software Development (3) ──
  'calc-programmer': {
    toolId: 'calc-programmer',
    inputs: [{ id: 'number', label: 'Integer / Hex / Bin', type: 'text' }],
    outputs: [{ id: 'bases', label: 'DEC / HEX / BIN / OCT JSON', type: 'data', mimeTypes: ['application/json'] }],
    params: [],
    executionMode: 'auto',
  },
  'calc-chmod': {
    toolId: 'calc-chmod',
    inputs: [{ id: 'mode', label: 'Octal or Symbolic Mode (e.g. 755)', type: 'text' }],
    outputs: [{ id: 'chmod', label: 'Permission Breakdown JSON', type: 'data', mimeTypes: ['application/json'] }],
    params: [],
    executionMode: 'auto',
  },
  'barcode-generate': {
    toolId: 'barcode-generate',
    inputs: [{ id: 'content', label: 'Payload Text or URL', type: 'text' }],
    outputs: [{ id: 'image', label: 'Barcode / QR PNG', type: 'image', mimeTypes: ['image/png'] }],
    params: [
      {
        id: 'format',
        label: 'Code Format',
        type: 'select',
        defaultValue: 'qr',
        options: [
          FORMAT_OPT('qr', 'QR Code'),
          FORMAT_OPT('code128', 'Code 128'),
          FORMAT_OPT('ean13', 'EAN-13'),
          FORMAT_OPT('upca', 'UPC-A'),
          FORMAT_OPT('datamatrix', 'DataMatrix'),
        ],
      },
      { id: 'scale', label: 'Module Scale', type: 'number', defaultValue: 6, min: 2, max: 12, step: 1, unit: 'px' },
    ],
    executionMode: 'auto',
  },

  // ── Time (3) ──
  'calc-date': {
    toolId: 'calc-date',
    inputs: [{ id: 'fromDate', label: 'Start Date (YYYY-MM-DD)', type: 'text', optional: true }],
    outputs: [{ id: 'diff', label: 'Date Difference JSON', type: 'data', mimeTypes: ['application/json'] }],
    params: [{ id: 'toDate', label: 'Target Date (YYYY-MM-DD)', type: 'string', defaultValue: '2026-12-31' }],
    executionMode: 'auto',
  },
  'calc-timestamp': {
    toolId: 'calc-timestamp',
    inputs: [{ id: 'timestamp', label: 'Unix Epoch or ISO Date', type: 'text' }],
    outputs: [{ id: 'parsed', label: 'Timestamp Breakdown JSON', type: 'data', mimeTypes: ['application/json'] }],
    params: [],
    executionMode: 'auto',
  },
  'calc-clock': {
    toolId: 'calc-clock',
    inputs: [INTERACT_PORT('Compare Timezones', 'Pick target timezones on the world clock, then continue.')],
    outputs: [{ id: 'clock', label: 'World Clock Times', type: 'data', mimeTypes: ['application/json'] }],
    params: [],
    executionMode: 'interact',
  },

  // ── Everyday (3) ──
  'barcode-scan': {
    toolId: 'barcode-scan',
    inputs: [{ id: 'image', label: 'QR / Barcode Image', type: 'image', mimeTypes: ['image/*'] }],
    outputs: [{ id: 'payload', label: 'Decoded Payload Text', type: 'text' }],
    params: [],
    executionMode: 'auto',
  },
  'calc-bill': {
    toolId: 'calc-bill',
    inputs: [{ id: 'subtotal', label: 'Subtotal (Numeric Text)', type: 'text' }],
    outputs: [{ id: 'split', label: 'Bill Split JSON', type: 'data', mimeTypes: ['application/json'] }],
    params: [
      { id: 'taxPercent', label: 'Tax %', type: 'number', defaultValue: 8, min: 0, max: 50, step: 0.5 },
      { id: 'tipPercent', label: 'Tip %', type: 'number', defaultValue: 15, min: 0, max: 50, step: 1 },
      { id: 'discountPercent', label: 'Discount %', type: 'number', defaultValue: 0, min: 0, max: 100, step: 1 },
      { id: 'people', label: 'People', type: 'number', defaultValue: 2, min: 1, max: 50, step: 1 },
    ],
    executionMode: 'auto',
  },
  'calc-pomodoro': {
    toolId: 'calc-pomodoro',
    inputs: [INTERACT_PORT('Focus Session', 'Run your focus session and click Continue Workflow when finished.')],
    outputs: [{ id: 'summary', label: 'Session Summary', type: 'text' }],
    params: [],
    executionMode: 'interact',
  },

  // ── Design & Color (6) ──
  'design-contrast': {
    toolId: 'design-contrast',
    inputs: [{ id: 'foreground', label: 'Foreground HEX Color', type: 'text' }],
    outputs: [{ id: 'contrast', label: 'WCAG Contrast JSON', type: 'data', mimeTypes: ['application/json'] }],
    params: [{ id: 'bg', label: 'Background Color', type: 'color', defaultValue: '#FFFFFF' }],
    executionMode: 'auto',
  },
  'design-aspect': {
    toolId: 'design-aspect',
    inputs: [{ id: 'dimensions', label: 'Dimensions (e.g. 1920x1080)', type: 'text', optional: true }],
    outputs: [{ id: 'aspect', label: 'Aspect Ratio JSON', type: 'data', mimeTypes: ['application/json'] }],
    params: [
      { id: 'width', label: 'Width (px)', type: 'number', defaultValue: 1920, min: 1, max: 16384, step: 1 },
      { id: 'height', label: 'Height (px)', type: 'number', defaultValue: 1080, min: 1, max: 16384, step: 1 },
    ],
    executionMode: 'auto',
  },
  'design-color': {
    toolId: 'design-color',
    inputs: [{ id: 'hex', label: 'HEX Color Code', type: 'text' }],
    outputs: [{ id: 'models', label: 'Color Spaces JSON', type: 'data', mimeTypes: ['application/json'] }],
    params: [],
    executionMode: 'auto',
  },
  'design-palette': {
    toolId: 'design-palette',
    inputs: [{ id: 'image', label: 'Source Image', type: 'image', mimeTypes: ['image/*'] }],
    outputs: [{ id: 'palette', label: 'Color Palette JSON', type: 'data', mimeTypes: ['application/json'] }],
    params: [{ id: 'count', label: 'Swatch Count', type: 'number', defaultValue: 6, min: 2, max: 16, step: 1 }],
    executionMode: 'auto',
  },
  'design-favicon': {
    toolId: 'design-favicon',
    inputs: [{ id: 'image', label: 'Logo / App Icon Image', type: 'image', mimeTypes: ['image/*'] }],
    outputs: [{ id: 'zip', label: 'Favicon ZIP Bundle', type: 'archive', mimeTypes: ['application/zip'] }],
    params: [{ id: 'appName', label: 'App Name', type: 'string', defaultValue: 'ogun app' }],
    executionMode: 'auto',
  },
  'design-svgo': {
    toolId: 'design-svgo',
    inputs: [{ id: 'svg', label: 'SVG Markup', type: 'text' }],
    outputs: [{ id: 'svg', label: 'Optimized SVG Markup', type: 'text' }],
    params: [{ id: 'multipass', label: 'Multipass Optimization', type: 'boolean', defaultValue: true }],
    executionMode: 'auto',
  },

  // ── Docs & Data (4) ──
  'doc-data-converter': {
    toolId: 'doc-data-converter',
    inputs: [{ id: 'data', label: 'Structured Data File or Text', type: 'data' }],
    outputs: [{ id: 'output', label: 'Converted Data', type: 'data' }],
    params: [
      {
        id: 'from',
        label: 'From Format',
        type: 'select',
        defaultValue: 'csv',
        options: [
          FORMAT_OPT('csv', 'CSV'),
          FORMAT_OPT('tsv', 'TSV'),
          FORMAT_OPT('json', 'JSON'),
          FORMAT_OPT('yaml', 'YAML'),
          FORMAT_OPT('toml', 'TOML'),
          FORMAT_OPT('xml', 'XML'),
          FORMAT_OPT('xlsx', 'Excel (.xlsx)'),
        ],
      },
      {
        id: 'to',
        label: 'To Format',
        type: 'select',
        defaultValue: 'json',
        options: [
          FORMAT_OPT('json', 'JSON'),
          FORMAT_OPT('csv', 'CSV'),
          FORMAT_OPT('yaml', 'YAML'),
          FORMAT_OPT('toml', 'TOML'),
          FORMAT_OPT('xml', 'XML'),
          FORMAT_OPT('tsv', 'TSV'),
          FORMAT_OPT('xlsx', 'Excel (.xlsx)'),
        ],
      },
    ],
    executionMode: 'auto',
  },
  'doc-bibtex': {
    toolId: 'doc-bibtex',
    inputs: [{ id: 'bibtex', label: 'BibTeX Text', type: 'text' }],
    outputs: [{ id: 'bibtex', label: 'Cleaned BibTeX', type: 'text' }],
    params: [
      { id: 'sort', label: 'Sort by Key', type: 'boolean', defaultValue: true },
      { id: 'deduplicate', label: 'Remove Duplicates', type: 'boolean', defaultValue: true },
    ],
    executionMode: 'auto',
  },
  'doc-citations': {
    toolId: 'doc-citations',
    inputs: [{ id: 'citations', label: 'BibTeX / RIS / CSL-JSON', type: 'text' }],
    outputs: [{ id: 'formatted', label: 'Formatted Bibliography', type: 'text' }],
    params: [
      {
        id: 'from',
        label: 'From',
        type: 'select',
        defaultValue: 'bibtex',
        options: [
          FORMAT_OPT('bibtex', 'BibTeX'),
          FORMAT_OPT('ris', 'RIS'),
          FORMAT_OPT('csl-json', 'CSL-JSON'),
        ],
      },
      {
        id: 'to',
        label: 'To Style',
        type: 'select',
        defaultValue: 'apa',
        options: [
          FORMAT_OPT('apa', 'APA 7th'),
          FORMAT_OPT('chicago', 'Chicago'),
          FORMAT_OPT('ieee', 'IEEE'),
          FORMAT_OPT('mla', 'MLA'),
          FORMAT_OPT('harvard', 'Harvard'),
          FORMAT_OPT('vancouver', 'Vancouver'),
          FORMAT_OPT('ris', 'RIS'),
          FORMAT_OPT('csl-json', 'CSL-JSON'),
        ],
      },
    ],
    executionMode: 'auto',
  },
  'doc-converter': {
    toolId: 'doc-converter',
    inputs: [{ id: 'doc', label: 'Markdown / HTML / TXT / DOCX', type: 'document' }],
    outputs: [{ id: 'doc', label: 'Converted Document', type: 'document' }],
    params: [
      {
        id: 'from',
        label: 'From Format',
        type: 'select',
        defaultValue: 'markdown',
        options: [
          FORMAT_OPT('markdown', 'Markdown'),
          FORMAT_OPT('html', 'HTML'),
          FORMAT_OPT('txt', 'Plain Text'),
          FORMAT_OPT('docx', 'Word (.docx)'),
        ],
      },
      {
        id: 'to',
        label: 'To Format',
        type: 'select',
        defaultValue: 'pdf',
        options: [
          FORMAT_OPT('html', 'HTML'),
          FORMAT_OPT('markdown', 'Markdown'),
          FORMAT_OPT('txt', 'Plain Text'),
          FORMAT_OPT('docx', 'Word (.docx)'),
          FORMAT_OPT('pdf', 'PDF'),
        ],
      },
    ],
    executionMode: 'auto',
  },

  // ── Images (8) ──
  'img-paint': {
    toolId: 'img-paint',
    inputs: [
      { id: 'image', label: 'Optional Base Image', type: 'image', optional: true, mimeTypes: ['image/*'] },
      INTERACT_PORT(
        'Draw or Paint Artwork',
        'Create or edit your artwork in Pixel Image Editor & Drawing, then click Continue Workflow.',
      ),
    ],
    outputs: [{ id: 'image', label: 'Flattened PNG Artwork', type: 'image', mimeTypes: ['image/png'] }],
    params: [],
    executionMode: 'interact',
  },
  'img-convert': {
    toolId: 'img-convert',
    inputs: [{ id: 'image', label: 'Source Image', type: 'image', mimeTypes: ['image/*', '.heic', '.heif', '.jxl'] }],
    outputs: [{ id: 'image', label: 'Converted Image', type: 'image' }],
    params: [
      {
        id: 'format',
        label: 'Target Format',
        type: 'select',
        defaultValue: 'webp',
        options: [
          FORMAT_OPT('webp', 'WebP'),
          FORMAT_OPT('png', 'PNG'),
          FORMAT_OPT('jpeg', 'JPEG'),
          FORMAT_OPT('avif', 'AVIF'),
          FORMAT_OPT('jxl', 'JPEG XL'),
          FORMAT_OPT('bmp', 'BMP'),
          FORMAT_OPT('ico', 'ICO'),
        ],
      },
      { id: 'quality', label: 'Quality', type: 'number', defaultValue: 85, min: 10, max: 100, step: 5, unit: '%' },
      { id: 'scaleFactor', label: 'Scale Factor', type: 'number', defaultValue: 1, min: 0.1, max: 4, step: 0.1, unit: '×' },
    ],
    executionMode: 'auto',
  },
  'img-compress': {
    toolId: 'img-compress',
    inputs: [{ id: 'image', label: 'Source Image', type: 'image', mimeTypes: ['image/*', '.heic', '.heif', '.jxl'] }],
    outputs: [{ id: 'image', label: 'Compressed Image', type: 'image' }],
    params: [
      {
        id: 'format',
        label: 'Codec',
        type: 'select',
        defaultValue: 'webp',
        options: [
          FORMAT_OPT('webp', 'WebP'),
          FORMAT_OPT('avif', 'AVIF'),
          FORMAT_OPT('mozjpeg', 'MozJPEG'),
          FORMAT_OPT('oxipng', 'OxiPNG (Lossless)'),
          FORMAT_OPT('jxl', 'JPEG XL'),
        ],
      },
      { id: 'quality', label: 'Quality', type: 'number', defaultValue: 80, min: 10, max: 100, step: 5, unit: '%' },
      { id: 'maxWidth', label: 'Max Width (0 = original)', type: 'number', defaultValue: 0, min: 0, max: 8000, step: 10, unit: 'px' },
    ],
    executionMode: 'auto',
  },
  'img-edit': {
    toolId: 'img-edit',
    inputs: [{ id: 'image', label: 'Source Image', type: 'image', mimeTypes: ['image/*'] }],
    outputs: [{ id: 'image', label: 'Edited Image', type: 'image', mimeTypes: ['image/png'] }],
    params: [
      { id: 'maxWidth', label: 'Max Width (0 = keep)', type: 'number', defaultValue: 0, min: 0, max: 8000, step: 10, unit: 'px' },
      {
        id: 'rotateDeg',
        label: 'Rotate',
        type: 'select',
        defaultValue: '0',
        options: [
          FORMAT_OPT('0', '0°'),
          FORMAT_OPT('90', '90°'),
          FORMAT_OPT('180', '180°'),
          FORMAT_OPT('270', '270°'),
        ],
      },
      { id: 'flipH', label: 'Flip Horizontal', type: 'boolean', defaultValue: false },
      { id: 'grayscale', label: 'Grayscale', type: 'boolean', defaultValue: false },
      { id: 'brightness', label: 'Brightness', type: 'number', defaultValue: 0, min: -100, max: 100, step: 5 },
      { id: 'contrast', label: 'Contrast', type: 'number', defaultValue: 0, min: -100, max: 100, step: 5 },
      { id: 'watermark', label: 'Watermark Text', type: 'string', defaultValue: '', placeholder: 'Optional watermark' },
    ],
    executionMode: 'auto',
  },
  'img-exif': {
    toolId: 'img-exif',
    inputs: [{ id: 'image', label: 'Photo / Image', type: 'image', mimeTypes: ['image/*'] }],
    outputs: [{ id: 'image', label: 'EXIF-Stripped Image', type: 'image' }],
    params: [],
    executionMode: 'auto',
  },
  'img-obfuscate': {
    toolId: 'img-obfuscate',
    inputs: [
      { id: 'image', label: 'ID / Document Image', type: 'image', optional: true, mimeTypes: ['image/*', '.heic', '.heif', '.jxl'] },
      INTERACT_PORT(
        'Redact & Watermark Image',
        'Upload/review the image, drag to obfuscate sensitive regions and configure the security watermark, then click Continue Workflow.',
      ),
    ],
    outputs: [{ id: 'image', label: 'Obfuscated Image', type: 'image', mimeTypes: ['image/png', 'image/jpeg'] }],
    params: [],
    executionMode: 'interact',
  },
  'ai-ocr': {
    toolId: 'ai-ocr',
    inputs: [{ id: 'image', label: 'Scanned Image / Photo', type: 'image', mimeTypes: ['image/*'] }],
    outputs: [{ id: 'text', label: 'Recognized Text', type: 'text' }],
    params: [
      {
        id: 'lang',
        label: 'OCR Language',
        type: 'select',
        defaultValue: 'eng',
        options: [
          FORMAT_OPT('eng', 'English'),
          FORMAT_OPT('spa', 'Spanish'),
          FORMAT_OPT('fra', 'French'),
          FORMAT_OPT('deu', 'German'),
          FORMAT_OPT('por', 'Portuguese'),
        ],
      },
    ],
    executionMode: 'auto',
  },
  'ai-bg-remove': {
    toolId: 'ai-bg-remove',
    inputs: [{ id: 'image', label: 'Source Image', type: 'image', mimeTypes: ['image/*', '.heic', '.heif', '.jxl'] }],
    outputs: [{ id: 'image', label: 'Transparent PNG Cutout', type: 'image', mimeTypes: ['image/png'] }],
    params: [
      {
        id: 'keyColor',
        label: 'Key Color',
        type: 'color',
        defaultValue: '#00FF00',
      },
      {
        id: 'tolerance',
        label: 'Tolerance',
        type: 'number',
        defaultValue: 55,
        min: 5,
        max: 180,
        step: 5,
      },
    ],
    executionMode: 'auto',
  },

  // ── GIF (8) ──
  'gif-inspector': {
    toolId: 'gif-inspector',
    inputs: [
      { id: 'gif', label: 'Animated GIF', type: 'gif', mimeTypes: ['image/gif'] },
      INTERACT_PORT('Inspect GIF Frames', 'Scrub frames and inspect delays, then click Continue Workflow.'),
    ],
    outputs: [{ id: 'metadata', label: 'GIF Metadata JSON', type: 'data', mimeTypes: ['application/json'] }],
    params: [],
    executionMode: 'interact',
  },
  'gif-reverse': {
    toolId: 'gif-reverse',
    inputs: [{ id: 'gif', label: 'Animated GIF', type: 'gif', mimeTypes: ['image/gif'] }],
    outputs: [{ id: 'gif', label: 'Reversed GIF', type: 'gif', mimeTypes: ['image/gif'] }],
    params: [],
    executionMode: 'auto',
  },
  'gif-speed': {
    toolId: 'gif-speed',
    inputs: [{ id: 'gif', label: 'Animated GIF', type: 'gif', mimeTypes: ['image/gif'] }],
    outputs: [{ id: 'gif', label: 'Speed-Adjusted GIF', type: 'gif', mimeTypes: ['image/gif'] }],
    params: [
      { id: 'factor', label: 'Speed Multiplier', type: 'number', defaultValue: 2, min: 0.2, max: 5, step: 0.2, unit: '×' },
      { id: 'minDelayCs', label: 'Min Frame Delay (cs)', type: 'number', defaultValue: 2, min: 2, max: 20, step: 1 },
    ],
    executionMode: 'auto',
  },
  'gif-edit': {
    toolId: 'gif-edit',
    inputs: [{ id: 'gif', label: 'Animated GIF', type: 'gif', mimeTypes: ['image/gif'] }],
    outputs: [{ id: 'gif', label: 'Edited GIF', type: 'gif', mimeTypes: ['image/gif'] }],
    params: [
      {
        id: 'rotateDeg',
        label: 'Rotate',
        type: 'select',
        defaultValue: '0',
        options: [FORMAT_OPT('0', '0°'), FORMAT_OPT('90', '90°'), FORMAT_OPT('180', '180°'), FORMAT_OPT('270', '270°')],
      },
      { id: 'flipH', label: 'Flip Horizontal', type: 'boolean', defaultValue: false },
      { id: 'grayscale', label: 'Grayscale', type: 'boolean', defaultValue: false },
      { id: 'caption', label: 'Caption Overlay', type: 'string', defaultValue: '' },
    ],
    executionMode: 'auto',
  },
  'gif-optimize': {
    toolId: 'gif-optimize',
    inputs: [{ id: 'gif', label: 'Animated GIF', type: 'gif', mimeTypes: ['image/gif'] }],
    outputs: [{ id: 'gif', label: 'Optimized GIF', type: 'gif', mimeTypes: ['image/gif'] }],
    params: [
      { id: 'maxColors', label: 'Max Palette Colors', type: 'number', defaultValue: 32, min: 2, max: 256, step: 2 },
      { id: 'dither', label: 'Floyd-Steinberg Dithering', type: 'boolean', defaultValue: true },
    ],
    executionMode: 'auto',
  },
  'gif-frames': {
    toolId: 'gif-frames',
    inputs: [{ id: 'gif', label: 'Animated GIF', type: 'gif', mimeTypes: ['image/gif'] }],
    outputs: [{ id: 'gif', label: 'Processed GIF', type: 'gif', mimeTypes: ['image/gif'] }],
    params: [
      {
        id: 'action',
        label: 'Frame Operation',
        type: 'select',
        defaultValue: 'boomerang',
        options: [
          FORMAT_OPT('boomerang', 'Boomerang Loop'),
          FORMAT_OPT('decimate', 'Decimate Frames'),
        ],
      },
      {
        id: 'step',
        label: 'Keep Every Nth Frame',
        type: 'number',
        defaultValue: 2,
        min: 2,
        max: 10,
        step: 1,
        visibleWhen: { paramId: 'action', values: ['decimate'] },
      },
    ],
    executionMode: 'auto',
  },
  'gif-spritesheet': {
    toolId: 'gif-spritesheet',
    inputs: [{ id: 'gif', label: 'Animated GIF', type: 'gif', mimeTypes: ['image/gif'] }],
    outputs: [{ id: 'image', label: 'PNG Sprite Sheet', type: 'image', mimeTypes: ['image/png'] }],
    params: [{ id: 'columns', label: 'Grid Columns', type: 'number', defaultValue: 4, min: 1, max: 24, step: 1 }],
    executionMode: 'auto',
  },
  'gif-create': {
    toolId: 'gif-create',
    inputs: [{ id: 'none', label: 'No Input Required', type: 'none' }],
    outputs: [{ id: 'gif', label: 'Generated GIF', type: 'gif', mimeTypes: ['image/gif'] }],
    params: [
      {
        id: 'kind',
        label: 'Pattern',
        type: 'select',
        defaultValue: 'gradient',
        options: [
          FORMAT_OPT('gradient', 'Animated Gradient'),
          FORMAT_OPT('solid', 'Solid Color'),
          FORMAT_OPT('noise', 'Static Noise'),
          FORMAT_OPT('placeholder', 'Labeled Placeholder'),
        ],
      },
      { id: 'width', label: 'Size (px)', type: 'number', defaultValue: 128, min: 32, max: 512, step: 16 },
      { id: 'label', label: 'Label', type: 'string', defaultValue: 'ogun' },
    ],
    executionMode: 'auto',
  },

  // ── PDF (11) ──
  'pdf-viewer': {
    toolId: 'pdf-viewer',
    inputs: [
      {
        id: 'pdf',
        label: 'PDF Document',
        type: 'pdf',
        optional: true,
        mimeTypes: ['application/pdf'],
      },
      INTERACT_PORT(
        'View & Inspect PDF',
        'Read, search, or inspect the PDF document, then click Continue Workflow to pass it to the next tool.',
      ),
    ],
    outputs: [{ id: 'pdf', label: 'PDF Document', type: 'pdf', mimeTypes: ['application/pdf'] }],
    params: [],
    executionMode: 'interact',
  },
  'pdf-merge': {
    toolId: 'pdf-merge',
    inputs: [{ id: 'pdfs', label: 'PDF Documents', type: 'pdf', multiple: true, mimeTypes: ['application/pdf'] }],
    outputs: [{ id: 'pdf', label: 'Merged PDF', type: 'pdf', mimeTypes: ['application/pdf'] }],
    params: [],
    executionMode: 'auto',
  },
  'pdf-split': {
    toolId: 'pdf-split',
    inputs: [{ id: 'pdf', label: 'Source PDF', type: 'pdf', mimeTypes: ['application/pdf'] }],
    outputs: [{ id: 'pdf', label: 'Extracted Pages PDF', type: 'pdf', mimeTypes: ['application/pdf'] }],
    params: [{ id: 'range', label: 'Page Range', type: 'string', defaultValue: '1', required: true, placeholder: 'e.g. 1-3,5' }],
    executionMode: 'auto',
  },
  'pdf-rotate': {
    toolId: 'pdf-rotate',
    inputs: [{ id: 'pdf', label: 'Source PDF', type: 'pdf', mimeTypes: ['application/pdf'] }],
    outputs: [{ id: 'pdf', label: 'Rotated PDF', type: 'pdf', mimeTypes: ['application/pdf'] }],
    params: [
      {
        id: 'degrees',
        label: 'Rotation Angle',
        type: 'select',
        defaultValue: '90',
        options: [FORMAT_OPT('90', '90°'), FORMAT_OPT('180', '180°'), FORMAT_OPT('270', '270°')],
      },
    ],
    executionMode: 'auto',
  },
  'pdf-compress': {
    toolId: 'pdf-compress',
    inputs: [{ id: 'pdf', label: 'Source PDF', type: 'pdf', mimeTypes: ['application/pdf'] }],
    outputs: [{ id: 'pdf', label: 'Compressed PDF', type: 'pdf', mimeTypes: ['application/pdf'] }],
    params: [],
    executionMode: 'auto',
  },
  'pdf-stamp': {
    toolId: 'pdf-stamp',
    inputs: [{ id: 'pdf', label: 'Source PDF', type: 'pdf', mimeTypes: ['application/pdf'] }],
    outputs: [{ id: 'pdf', label: 'Stamped PDF', type: 'pdf', mimeTypes: ['application/pdf'] }],
    params: [
      { id: 'watermark', label: 'Watermark Text', type: 'string', defaultValue: 'CONFIDENTIAL' },
      { id: 'pageNumbers', label: 'Add Page Numbers', type: 'boolean', defaultValue: true },
    ],
    executionMode: 'auto',
  },
  'pdf-images': {
    toolId: 'pdf-images',
    inputs: [{ id: 'pdf', label: 'Source PDF', type: 'pdf', mimeTypes: ['application/pdf'] }],
    outputs: [{ id: 'zip', label: 'Extracted Images ZIP', type: 'archive', mimeTypes: ['application/zip'] }],
    params: [],
    executionMode: 'auto',
  },
  'pdf-from-images': {
    toolId: 'pdf-from-images',
    inputs: [{ id: 'images', label: 'Source Images', type: 'image', multiple: true, mimeTypes: ['image/*'] }],
    outputs: [{ id: 'pdf', label: 'PDF Document', type: 'pdf', mimeTypes: ['application/pdf'] }],
    params: [{ id: 'fitPage', label: 'Fit Page to Image Size', type: 'boolean', defaultValue: true }],
    executionMode: 'auto',
  },
  'pdf-unlock': {
    toolId: 'pdf-unlock',
    inputs: [{ id: 'pdf', label: 'Protected PDF', type: 'pdf', mimeTypes: ['application/pdf'] }],
    outputs: [{ id: 'pdf', label: 'Unlocked PDF', type: 'pdf', mimeTypes: ['application/pdf'] }],
    params: [{ id: 'password', label: 'PDF Password', type: 'string', defaultValue: '', required: true }],
    executionMode: 'auto',
  },
  'pdf-sign': {
    toolId: 'pdf-sign',
    inputs: [
      { id: 'pdf', label: 'Source PDF', type: 'pdf', optional: true, mimeTypes: ['application/pdf'] },
      INTERACT_PORT(
        'Place Signature / Stamp',
        'Upload or draw your signature and position it on the target PDF page, then click Continue Workflow.',
      ),
    ],
    outputs: [{ id: 'pdf', label: 'Signed PDF', type: 'pdf', mimeTypes: ['application/pdf'] }],
    params: [],
    executionMode: 'interact',
  },
  'pdf-diff': {
    toolId: 'pdf-diff',
    inputs: [
      {
        id: 'pdfs',
        label: 'PDFs to Compare (Previous & Reference)',
        type: 'pdf',
        multiple: true,
        optional: true,
        mimeTypes: ['application/pdf'],
      },
      INTERACT_PORT(
        'Review PDF Differences',
        'Load the Previous and Reference PDFs to generate the highlighted diff PDF, then click Continue Workflow.',
      ),
    ],
    outputs: [{ id: 'pdf', label: 'Highlighted Diff PDF', type: 'pdf', mimeTypes: ['application/pdf'] }],
    params: [],
    executionMode: 'interact',
  },

  // ── Archives (2) ──
  'archive-extract': {
    toolId: 'archive-extract',
    inputs: [
      { id: 'archive', label: 'Archive (.zip / .7z / .tar.gz)', type: 'archive', mimeTypes: ['.zip', '.tar', '.gz', '.7z'] },
      INTERACT_PORT(
        'Select Entry to Extract',
        'Click Extract on the file you want to pass onward in the workflow, then click Continue Workflow.',
      ),
    ],
    outputs: [{ id: 'file', label: 'Extracted File', type: 'file' }],
    params: [],
    executionMode: 'interact',
  },
  'archive-create': {
    toolId: 'archive-create',
    inputs: [{ id: 'files', label: 'Files to Pack', type: 'file', multiple: true }],
    outputs: [{ id: 'archive', label: 'Compressed Archive', type: 'archive' }],
    params: [
      {
        id: 'format',
        label: 'Archive Format',
        type: 'select',
        defaultValue: 'zip',
        options: [
          FORMAT_OPT('zip', '.zip'),
          FORMAT_OPT('7z', '.7z'),
          FORMAT_OPT('tar.gz', '.tar.gz'),
          FORMAT_OPT('tar', '.tar'),
        ],
      },
    ],
    executionMode: 'auto',
  },

  // ── Video & Audio (4) ──
  'video-convert': {
    toolId: 'video-convert',
    inputs: [{ id: 'video', label: 'Source Video', type: 'video', mimeTypes: ['video/*'] }],
    outputs: [{ id: 'video', label: 'Converted Video', type: 'video' }],
    params: [
      {
        id: 'outputFormat',
        label: 'Container',
        type: 'select',
        defaultValue: 'mp4',
        options: [
          FORMAT_OPT('mp4', 'MP4'),
          FORMAT_OPT('webm', 'WebM'),
          FORMAT_OPT('mov', 'MOV'),
          FORMAT_OPT('mkv', 'MKV'),
          FORMAT_OPT('gif', 'GIF'),
        ],
      },
      { id: 'maxHeight', label: 'Max Height (0 = original)', type: 'number', defaultValue: 720, min: 0, max: 4320, step: 120, unit: 'px' },
      { id: 'removeAudio', label: 'Remove Audio', type: 'boolean', defaultValue: false },
    ],
    executionMode: 'auto',
  },
  'video-crop': {
    toolId: 'video-crop',
    inputs: [{ id: 'video', label: 'Source Video', type: 'video', mimeTypes: ['video/*'] }],
    outputs: [{ id: 'video', label: 'Cropped Video', type: 'video' }],
    params: [
      {
        id: 'aspectPreset',
        label: 'Aspect Ratio',
        type: 'select',
        defaultValue: '9:16',
        options: [
          FORMAT_OPT('9:16', '9:16 Vertical (Reels/Shorts)'),
          FORMAT_OPT('1:1', '1:1 Square'),
          FORMAT_OPT('16:9', '16:9 Widescreen'),
        ],
      },
      { id: 'scaleWidth', label: 'Width (px)', type: 'number', defaultValue: 720, min: 240, max: 3840, step: 120, unit: 'px' },
    ],
    executionMode: 'auto',
  },
  'video-trim': {
    toolId: 'video-trim',
    inputs: [{ id: 'video', label: 'Source Video', type: 'video', mimeTypes: ['video/*'] }],
    outputs: [{ id: 'video', label: 'Trimmed Video', type: 'video' }],
    params: [
      { id: 'startSeconds', label: 'Start (s)', type: 'number', defaultValue: 0, min: 0, max: 3600, step: 1, unit: 's' },
      { id: 'durationSeconds', label: 'Duration (s)', type: 'number', defaultValue: 10, min: 1, max: 3600, step: 1, unit: 's' },
      { id: 'targetSizeMb', label: 'Target MB (0 = auto)', type: 'number', defaultValue: 0, min: 0, max: 500, step: 1, unit: 'MB' },
    ],
    executionMode: 'auto',
  },
  'audio-extract': {
    toolId: 'audio-extract',
    inputs: [{ id: 'media', label: 'Video or Audio File', type: 'video', mimeTypes: ['video/*', 'audio/*'] }],
    outputs: [{ id: 'audio', label: 'Audio Track', type: 'audio' }],
    params: [
      {
        id: 'format',
        label: 'Audio Format',
        type: 'select',
        defaultValue: 'mp3',
        options: [
          FORMAT_OPT('mp3', 'MP3'),
          FORMAT_OPT('wav', 'WAV'),
          FORMAT_OPT('ogg', 'OGG'),
          FORMAT_OPT('flac', 'FLAC'),
          FORMAT_OPT('m4a', 'M4A'),
        ],
      },
    ],
    executionMode: 'auto',
  },

  // ── 20 Low-Footprint New Tools ──
  'crypto-totp': {
    toolId: 'crypto-totp',
    inputs: [{ id: 'secret', label: 'Base32 Secret or otpauth:// URI', type: 'text' }],
    outputs: [{ id: 'code', label: 'TOTP Code', type: 'text' }],
    params: [
      {
        id: 'algorithm',
        label: 'Algorithm',
        type: 'select',
        defaultValue: 'sha1',
        options: [FORMAT_OPT('sha1', 'SHA-1'), FORMAT_OPT('sha256', 'SHA-256'), FORMAT_OPT('sha512', 'SHA-512')],
      },
      { id: 'digits', label: 'Digits', type: 'number', defaultValue: 6, min: 6, max: 8 },
      { id: 'period', label: 'Period (s)', type: 'number', defaultValue: 30, min: 15, max: 300 },
    ],
    executionMode: 'auto',
  },
  'crypto-cert': {
    toolId: 'crypto-cert',
    inputs: [{ id: 'cert', label: 'PEM or DER Certificate', type: 'file', mimeTypes: ['.pem', '.crt', '.cer', '.der'] }],
    outputs: [{ id: 'report', label: 'Certificate Details (JSON)', type: 'data' }],
    params: [],
    executionMode: 'auto',
  },
  'calc-loan': {
    toolId: 'calc-loan',
    inputs: [INTERACT_PORT('Loan Terms', 'Configure principal, APR, term, and extra payments.')],
    outputs: [{ id: 'csv', label: 'Amortization Schedule (CSV)', type: 'data' }],
    params: [],
    executionMode: 'interact',
  },
  'net-url': {
    toolId: 'net-url',
    inputs: [{ id: 'url', label: 'URL or User-Agent Text', type: 'text' }],
    outputs: [{ id: 'parsed', label: 'Parsed JSON Report', type: 'data' }],
    params: [],
    executionMode: 'auto',
  },
  'dev-hex': {
    toolId: 'dev-hex',
    inputs: [{ id: 'file', label: 'Binary File', type: 'file', mimeTypes: ['*/*'] }],
    outputs: [{ id: 'report', label: 'Binary Inspection (JSON)', type: 'data' }],
    params: [
      { id: 'minStringLen', label: 'Min String Length', type: 'number', defaultValue: 4, min: 2, max: 32 },
    ],
    executionMode: 'auto',
  },
  'dev-json-types': {
    toolId: 'dev-json-types',
    inputs: [{ id: 'json', label: 'JSON Input', type: 'data', mimeTypes: ['application/json', '.json'] }],
    outputs: [{ id: 'code', label: 'Generated Types', type: 'text' }],
    params: [
      {
        id: 'target',
        label: 'Target Language',
        type: 'select',
        defaultValue: 'typescript',
        options: [
          FORMAT_OPT('typescript', 'TypeScript'),
          FORMAT_OPT('zod', 'Zod'),
          FORMAT_OPT('rust', 'Rust (serde)'),
          FORMAT_OPT('go', 'Go'),
          FORMAT_OPT('python', 'Python'),
          FORMAT_OPT('json-schema', 'JSON Schema'),
        ],
      },
      { id: 'rootName', label: 'Root Type Name', type: 'string', defaultValue: 'Root' },
    ],
    executionMode: 'auto',
  },
  'design-css-gen': {
    toolId: 'design-css-gen',
    inputs: [INTERACT_PORT('Visual Style Builder', 'Adjust gradient, shadow, radius, or glassmorphism controls.')],
    outputs: [{ id: 'css', label: 'CSS Snippet', type: 'text' }],
    params: [],
    executionMode: 'interact',
  },
  'doc-markdown': {
    toolId: 'doc-markdown',
    inputs: [
      { id: 'md', label: 'Markdown File', type: 'document', mimeTypes: ['.md', '.markdown', '.txt'], optional: true },
      INTERACT_PORT('Edit & Preview', 'Write Markdown, inspect live sanitized preview, and export HTML/PDF/DOCX.'),
    ],
    outputs: [{ id: 'html', label: 'Exported Document', type: 'document' }],
    params: [],
    executionMode: 'interact',
  },
  'doc-explorer': {
    toolId: 'doc-explorer',
    inputs: [
      { id: 'data', label: 'JSON / CSV / XLSX Data', type: 'data', mimeTypes: ['.json', '.csv', '.tsv', '.xlsx', '.yaml', '.toml'] },
      INTERACT_PORT('Explore & Query', 'Filter tables, expand JSON trees, flatten to CSV, or run JSONPath queries.'),
    ],
    outputs: [{ id: 'out', label: 'Filtered JSON / CSV', type: 'data' }],
    params: [],
    executionMode: 'interact',
  },
  'doc-viewer': {
    toolId: 'doc-viewer',
    inputs: [
      {
        id: 'document',
        label: 'Document (DOCX / ODT / RTF / EPUB / MD / HTML / TXT)',
        type: 'document',
        optional: true,
        mimeTypes: ['.docx', '.docm', '.dotx', '.odt', '.fodt', '.rtf', '.epub', '.md', '.html', '.mhtml', '.txt'],
      },
      INTERACT_PORT(
        'Read Document',
        'Inspect, zoom, search, and navigate the opened document, then click Continue Workflow.',
      ),
    ],
    outputs: [{ id: 'document', label: 'Viewed Document', type: 'document' }],
    params: [],
    executionMode: 'interact',
  },
  'sheet-viewer': {
    toolId: 'sheet-viewer',
    inputs: [
      {
        id: 'sheet',
        label: 'Spreadsheet / Table (XLSX / XLS / XLSB / ODS / CSV / TSV / JSON)',
        type: 'data',
        optional: true,
        mimeTypes: ['.xlsx', '.xls', '.xlsb', '.xlsm', '.ods', '.fods', '.csv', '.tsv', '.json', '.ndjson', '.yaml', '.toml', '.xml'],
      },
      INTERACT_PORT(
        'Inspect Spreadsheet',
        'Browse sheets, inspect formulas, sort or filter rows, then click Continue Workflow.',
      ),
    ],
    outputs: [{ id: 'sheet', label: 'Viewed Spreadsheet', type: 'data' }],
    params: [],
    executionMode: 'interact',
  },
  'slides-viewer': {
    toolId: 'slides-viewer',
    inputs: [
      {
        id: 'deck',
        label: 'Presentation (PPTX / ODP / Markdown / HTML)',
        type: 'document',
        optional: true,
        mimeTypes: ['.pptx', '.ppsx', '.potx', '.odp', '.fodp', '.md', '.html'],
      },
      INTERACT_PORT(
        'View Slides',
        'Browse slides, speaker notes, and overview grid, then click Continue Workflow.',
      ),
    ],
    outputs: [{ id: 'deck', label: 'Viewed Presentation', type: 'document' }],
    params: [],
    executionMode: 'interact',
  },
  'img-compare': {
    toolId: 'img-compare',
    inputs: [
      { id: 'images', label: 'Two Images', type: 'image', multiple: true, mimeTypes: ['image/*'] },
      INTERACT_PORT('Compare Images', 'Drag the split slider, toggle blink mode, or inspect the pixelmatch diff heatmap.'),
    ],
    outputs: [{ id: 'diff', label: 'Diff Heatmap (PNG)', type: 'image' }],
    params: [],
    executionMode: 'interact',
  },
  'img-collage': {
    toolId: 'img-collage',
    inputs: [
      { id: 'images', label: 'Images', type: 'image', multiple: true, mimeTypes: ['image/*'] },
      INTERACT_PORT('Arrange Collage', 'Pick grid or vertical/horizontal stitch layout, spacing, and background.'),
    ],
    outputs: [{ id: 'collage', label: 'Collage Image', type: 'image' }],
    params: [],
    executionMode: 'interact',
  },
  'img-stego': {
    toolId: 'img-stego',
    inputs: [{ id: 'image', label: 'PNG Carrier Image', type: 'image', mimeTypes: ['image/png', 'image/*'] }],
    outputs: [{ id: 'out', label: 'Stego PNG or Revealed Text', type: 'image' }],
    params: [
      {
        id: 'mode',
        label: 'Mode',
        type: 'select',
        defaultValue: 'reveal',
        options: [FORMAT_OPT('hide', 'Hide Message'), FORMAT_OPT('reveal', 'Reveal Message')],
      },
      { id: 'message', label: 'Secret Message', type: 'string', defaultValue: '' },
    ],
    executionMode: 'auto',
  },
  'pdf-to-images': {
    toolId: 'pdf-to-images',
    inputs: [
      { id: 'pdf', label: 'PDF Document', type: 'pdf', mimeTypes: ['application/pdf'] },
      INTERACT_PORT('Render Pages', 'Select DPI, output format, and page range to render PDF pages into images.'),
    ],
    outputs: [{ id: 'images', label: 'Rendered Images ZIP', type: 'archive' }],
    params: [],
    executionMode: 'interact',
  },
  'pdf-organize': {
    toolId: 'pdf-organize',
    inputs: [
      { id: 'pdf', label: 'PDF Document', type: 'pdf', mimeTypes: ['application/pdf'] },
      INTERACT_PORT('Organize Pages', 'Reorder, delete, duplicate, rotate, reverse, or insert blank pages.'),
    ],
    outputs: [{ id: 'pdf', label: 'Organized PDF', type: 'pdf' }],
    params: [],
    executionMode: 'interact',
  },
  'pdf-text': {
    toolId: 'pdf-text',
    inputs: [
      { id: 'pdf', label: 'PDF Document', type: 'pdf', mimeTypes: ['application/pdf'] },
      INTERACT_PORT('Extract or OCR PDF', 'Extract embedded text or run local Tesseract OCR to build a searchable PDF.'),
    ],
    outputs: [{ id: 'out', label: 'Text or Searchable PDF', type: 'pdf' }],
    params: [],
    executionMode: 'interact',
  },
  'pdf-metadata': {
    toolId: 'pdf-metadata',
    inputs: [{ id: 'pdf', label: 'PDF Document', type: 'pdf', mimeTypes: ['application/pdf'] }],
    outputs: [{ id: 'pdf', label: 'Clean PDF', type: 'pdf' }],
    params: [{ id: 'strip', label: 'Strip Metadata', type: 'boolean', defaultValue: true }],
    executionMode: 'auto',
  },
  'pdf-layout': {
    toolId: 'pdf-layout',
    inputs: [{ id: 'pdf', label: 'PDF Document', type: 'pdf', mimeTypes: ['application/pdf'] }],
    outputs: [{ id: 'pdf', label: 'Laid-out PDF', type: 'pdf' }],
    params: [
      {
        id: 'mode',
        label: 'Layout Mode',
        type: 'select',
        defaultValue: 'nup2',
        options: [
          FORMAT_OPT('nup2', '2-Up Landscape'),
          FORMAT_OPT('nup4', '4-Up Grid'),
          FORMAT_OPT('crop5', 'Trim 5% Margins'),
          FORMAT_OPT('crop10', 'Trim 10% Margins'),
        ],
      },
    ],
    executionMode: 'auto',
  },
  'audio-edit': {
    toolId: 'audio-edit',
    inputs: [
      { id: 'audio', label: 'Audio Clips', type: 'audio', multiple: true, mimeTypes: ['audio/*', 'video/*'] },
      INTERACT_PORT('Edit Audio', 'Inspect waveform, trim, merge clips, change speed, fade, or normalize loudness.'),
    ],
    outputs: [{ id: 'audio', label: 'Edited Audio', type: 'audio' }],
    params: [],
    executionMode: 'interact',
  },
  'video-frames': {
    toolId: 'video-frames',
    inputs: [
      { id: 'video', label: 'Video Clip', type: 'video', mimeTypes: ['video/*'] },
      INTERACT_PORT('Extract Frames', 'Grab single frames, export burst PNG/JPG ZIP, or build a contact sheet.'),
    ],
    outputs: [{ id: 'frames', label: 'Frames ZIP or Contact Sheet', type: 'archive' }],
    params: [],
    executionMode: 'interact',
  },
  'video-edit': {
    toolId: 'video-edit',
    inputs: [
      { id: 'videos', label: 'Video Clips', type: 'video', multiple: true, mimeTypes: ['video/*'] },
      INTERACT_PORT('Edit Video', 'Merge clips, adjust speed, reverse short clips, or rotate/flip.'),
    ],
    outputs: [{ id: 'video', label: 'Edited Video', type: 'video' }],
    params: [],
    executionMode: 'interact',
  },
};

export function getToolSpec(toolId: string): ToolIoSpec {
  const spec = TOOL_SPECS[toolId];
  if (!spec) {
    throw new Error(`Missing ToolIoSpec for tool id: ${toolId}`);
  }
  return spec;
}

export function getInteractPort(toolId: string): ToolPortSpec | undefined {
  return getToolSpec(toolId).inputs.find((p) => p.type === 'interact');
}

export function hasInteractInput(toolId: string): boolean {
  const spec = getToolSpec(toolId);
  return spec.executionMode === 'interact' || Boolean(getInteractPort(toolId));
}

export function getPrimaryDataInput(toolId: string): ToolPortSpec | undefined {
  return getToolSpec(toolId).inputs.find((p) => p.type !== 'interact' && p.type !== 'none');
}

export function getPrimaryOutput(toolId: string): ToolPortSpec | undefined {
  return getToolSpec(toolId).outputs.find((p) => p.type !== 'none');
}

export function getDefaultParams(toolId: string): Record<string, string | number | boolean> {
  const defaults: Record<string, string | number | boolean> = {};
  for (const param of getToolSpec(toolId).params) {
    defaults[param.id] = param.defaultValue;
  }
  return defaults;
}

export function isDataTypeCompatible(outputType: ToolDataType, inputType: ToolDataType): boolean {
  if (
    outputType === 'none' ||
    outputType === 'interact' ||
    inputType === 'none' ||
    inputType === 'interact'
  ) {
    return false;
  }
  if (outputType === inputType) return true;
  if (inputType === 'file') return true;
  if (outputType === 'gif' && inputType === 'image') return true;
  if ((outputType === 'data' || outputType === 'document') && inputType === 'text') return true;
  if (outputType === 'text' && (inputType === 'data' || inputType === 'document')) return true;
  if (outputType === 'pdf' && inputType === 'document') return true;
  if (outputType === 'document' && inputType === 'pdf') return true;
  return false;
}

export function inferDataTypeFromMime(mimeType: string, filename?: string): ToolDataType {
  const effectiveMime = (
    mimeType ||
    (filename ? inferMimeFromFilename(filename, '') : '')
  ).toLowerCase();
  const ext = filename?.split('.').pop()?.toLowerCase() ?? '';

  if (effectiveMime === 'image/gif' || ext === 'gif') return 'gif';
  if (
    effectiveMime.startsWith('image/') ||
    ['png', 'jpg', 'jpeg', 'webp', 'avif', 'jxl', 'heic', 'heif', 'bmp', 'ico'].includes(ext)
  ) {
    return ext === 'svg' || effectiveMime === 'image/svg+xml' ? 'text' : 'image';
  }
  if (effectiveMime === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (
    effectiveMime === 'application/zip' ||
    effectiveMime.includes('7z') ||
    effectiveMime.includes('tar') ||
    effectiveMime.includes('gzip') ||
    ['zip', '7z', 'tar', 'gz', 'tgz'].includes(ext)
  ) {
    return 'archive';
  }
  if (effectiveMime.startsWith('video/') || ['mp4', 'webm', 'mov', 'mkv', 'avi', 'wmv'].includes(ext)) {
    return 'video';
  }
  if (effectiveMime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'flac', 'm4a'].includes(ext)) {
    return 'audio';
  }
  if (
    ['csv', 'tsv', 'ssv', 'psv', 'dsv', 'json', 'ndjson', 'jsonl', 'yaml', 'yml', 'toml', 'xml', 'xlsx', 'xlsm', 'xlam', 'xltx', 'xltm', 'xlsb', 'xls', 'xla', 'ods', 'fods', 'dif', 'slk'].includes(ext)
  ) {
    return 'data';
  }
  if (
    ['md', 'markdown', 'mdx', 'html', 'htm', 'xhtml', 'mhtml', 'mht', 'docx', 'docm', 'dotx', 'odt', 'ott', 'fodt', 'rtf', 'epub', 'pptx', 'ppsx', 'potx', 'pptm', 'odp', 'otp', 'fodp'].includes(ext)
  ) {
    return 'document';
  }
  if (effectiveMime.startsWith('text/') || effectiveMime === 'application/json') {
    return 'text';
  }
  return 'file';
}

export function getCompatibleTargetTools(
  outputType: ToolDataType,
  excludeToolId?: string,
): ToolDescriptor[] {
  if (outputType === 'none' || outputType === 'interact') return [];

  const matches: { tool: ToolDescriptor; rank: number }[] = [];
  for (const tool of TOOL_REGISTRY) {
    if (tool.id === excludeToolId) continue;
    const spec = TOOL_SPECS[tool.id];
    if (!spec) continue;
    const dataInputs = spec.inputs.filter((p) => p.type !== 'interact' && p.type !== 'none');
    if (dataInputs.length === 0) continue;

    // Exact type match ranks highest (0), domain conversion match ranks 1, generic 'file' ranks 2; PDF Viewer leads for PDFs
    let bestRank = 99;
    if (outputType === 'pdf' && tool.id === 'pdf-viewer') {
      bestRank = -1;
    } else {
      for (const port of dataInputs) {
        if (!isDataTypeCompatible(outputType, port.type)) continue;
        const rank = port.type === outputType ? 0 : port.type === 'file' ? 2 : 1;
        if (rank < bestRank) bestRank = rank;
      }
    }
    if (bestRank < 99) {
      matches.push({ tool, rank: bestRank });
    }
  }

  return matches
    .sort((a, b) => a.rank - b.rank || a.tool.name.localeCompare(b.tool.name))
    .map((m) => m.tool);
}

export function getCompatibleNextTools(sourceToolId: string): ToolDescriptor[] {
  const out = getPrimaryOutput(sourceToolId);
  if (!out) return [];
  return getCompatibleTargetTools(out.type, sourceToolId);
}

export function getToolIdByPath(pathname: string): string | undefined {
  const normalized = pathname.trim().toLowerCase();
  for (const tool of TOOL_REGISTRY) {
    if (tool.path === normalized || tool.aliases.includes(normalized)) {
      return tool.id;
    }
  }
  return undefined;
}
