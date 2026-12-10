# ogun — Candidate Tool Research (`tool_candidates1.md`)

A deduplicated list of **local-first** tool candidates compiled from **10 comparable multi-tool web platforms**, after excluding:
1. **Non-local-first tools** (tools requiring remote servers, scraping, cloud AI APIs, or live internet data — e.g., YouTube/social video downloaders, WHOIS/DNS/SSL/ping/port probes, URL shorteners, remote Open Graph/RSS fetchers, live currency/weather APIs, cloud LLM summarizers).
2. **Tools already implemented in ogun** (all 72 tools currently documented in [tools.md](tools.md)).

---

## Reference Sites Analyzed (10)

| # | Site | Primary Focus |
| :- | :--- | :--- |
| 1 | **IT-Tools** (`it-tools.tech`) | Open-source developer, crypto, converter, web, text, and network utilities |
| 2 | **OmniTools** (`omnitools.app`) | Client-side, privacy-first image, PDF, text, list, video, audio, CSV, and JSON toolkit |
| 3 | **10015.io** (`10015.io`) | CSS generators, color tools, coding utilities, text helpers, and creator tools |
| 4 | **PineTools** (`pinetools.com`) | Lightweight image, text/list, math, color, file, date/time, and randomness utilities |
| 5 | **Transform.tools** (`transform.tools`) | Polyglot code, markup, JSON/schema, and type-definition converters |
| 6 | **Stirling-PDF** (`stirlingpdf.com`) | Comprehensive self-hosted PDF manipulation, security, OCR, and inspection suite |
| 7 | **CyberChef** (`gchq.github.io/CyberChef`) | Cryptography, encoding, binary/hex analysis, forensics, and data transformation workbench |
| 8 | **123apps** (`123apps.com`) | Browser-based audio/video editing, recording, conversion, and PDF tools |
| 9 | **Ezgif** (`ezgif.com`) | Animated image (GIF/APNG/WebP/AVIF), raster image, and video utilities |
| 10 | **iLovePDF** (`ilovepdf.com`) | End-to-end PDF organization, protection, conversion, and repair utilities |

---

## Filtered Local-First Tool Candidates (86 Tools)

Every candidate below can run **100% locally and offline** in Rust/WASM or browser APIs (Web Audio, Canvas, MediaRecorder, WebCrypto) and is **not** currently implemented in ogun.

---

### Crypto & Security (10)

| Tool | Description | Proposed Category | Source Site(s) |
| :--- | :--- | :--- | :--- |
| **HMAC Generator & Verifier** | Compute and verify keyed-hash message authentication codes (`HMAC-SHA256`, `HMAC-SHA512`, `HMAC-SHA1`, `HMAC-MD5`, `HMAC-BLAKE3`) locally from a message and secret key. | Crypto & Security | IT-Tools, CyberChef |
| **Bcrypt / Argon2 / PBKDF2 Password Hasher & Verifier** | Hash and verify passwords using salted key-derivation functions (`bcrypt`, `Argon2id`, `scrypt`, `PBKDF2`) with configurable cost parameters. | Crypto & Security | IT-Tools, CyberChef |
| **TOTP / HOTP 2FA Code Generator** | Generate and verify time-based (`TOTP`) and counter-based (`HOTP`) one-time passcodes from `otpauth://` URIs or Base32 secrets with live countdown timers. | Crypto & Security | IT-Tools |
| **X.509 / PEM Certificate & CSR Inspector** | Parse local `.pem`, `.crt`, `.cer`, and `.csr` files to inspect subject, issuer, SANs, validity dates, key algorithm, and SHA-256 fingerprints offline. | Crypto & Security | CyberChef, IT-Tools |
| **RSA & ECDSA Keypair Generator & Signer** | Generate RSA (2048/4096-bit) and ECDSA (P-256/P-384) PEM/JWK keypairs, sign payloads, and verify digital signatures locally. | Crypto & Security | IT-Tools, CyberChef |
| **PGP / OpenPGP Keygen, Encrypt & Sign** | Generate OpenPGP keypairs and encrypt, decrypt, sign, or verify ASCII-armored PGP messages completely offline. | Crypto & Security | CyberChef |
| **Password Strength & Entropy Analyzer** | Analyze any password offline for character classes, crack-time estimates, dictionary/pattern weaknesses, and NIST entropy scoring. | Crypto & Security | IT-Tools |
| **BIP-39 Mnemonic Seed Generator & Validator** | Generate cryptographically random 12/24-word BIP-39 recovery phrases and validate checksums offline. | Crypto & Security | IT-Tools |
| **Shamir's Secret Sharing Splitter & Combiner** | Split a sensitive secret or recovery key into `N` local shares where any `K` shares reconstruct the original secret. | Crypto & Security | CyberChef |
| **Image Steganography (LSB Hide & Extract)** | Hide and extract secret text messages or small files inside PNG image least-significant bits locally. | Crypto & Security | PineTools, CyberChef |

---

### Text & Code (11)

| Tool | Description | Proposed Category | Source Site(s) |
| :--- | :--- | :--- | :--- |
| **HTML Entities Encoder & Decoder** | Escape and unescape HTML special characters (`&amp;`, `&lt;`, numeric & named entities) safely offline. | Text & Code | IT-Tools, CyberChef, 10015.io |
| **Morse Code & NATO Phonetic Converter** | Translate text to and from Morse code (with optional Web Audio playback) and the NATO phonetic alphabet (`Alfa`, `Bravo`, `Charlie`). | Text & Code | IT-Tools, CyberChef |
| **ASCII Art & Figlet Banner Generator** | Render text into stylized ASCII banners using bundled FIGlet fonts, or convert local images into monochrome/colored ASCII art. | Text & Code | IT-Tools, PineTools |
| **JSONPath & JQ Query Playground** | Filter, slice, map, and transform JSON documents interactively using JSONPath or jq-style query expressions offline. | Text & Code | OmniTools, CyberChef |
| **XPath & CSS Selector Tester** | Test XPath and CSS selector queries against local XML or HTML documents with live node match highlighting. | Text & Code | CyberChef, IT-Tools |
| **JSON Schema Validator & Generator** | Validate JSON documents against a JSON Schema (Draft 7 / 2020-12) or infer a JSON Schema automatically from sample JSON. | Text & Code | Transform.tools, IT-Tools |
| **List Set Operations (Union / Intersection / Diff)** | Compare two line-delimited lists to compute union, intersection, symmetric difference, and `A − B` / `B − A` set differences, plus chunk/wrap/prefix/suffix lines. | Text & Code | OmniTools, PineTools |
| **Text / String Escaper & Unescaper** | Escape and unescape string literals for JSON, JavaScript, Python, SQL, Regex, and Shell quoting. | Text & Code | IT-Tools, CyberChef |
| **Unicode & Invisible Character Inspector** | Inspect every code point, UTF-8/UTF-16 byte sequence, script/category, and highlight hidden zero-width, non-breaking, or bidi control characters. | Text & Code | CyberChef, IT-Tools |
| **Markdown Live Editor & Preview** | Split-pane Markdown editor with live GFM preview (tables, checklists, footnotes, math) and instant HTML copy/export. | Text & Code | 10015.io, PineTools |
| **Text Splitter & File Chunk Joiner** | Split large text or binary files into fixed-size or fixed-line chunks and rejoin split parts locally. | Text & Code | PineTools, OmniTools |

---

### Software Development (10)

| Tool | Description | Proposed Category | Source Site(s) |
| :--- | :--- | :--- | :--- |
| **JSON / YAML to Code Types Converter** | Generate strongly typed data definitions (TypeScript interfaces, Zod schemas, Rust structs, Go structs, Python dataclasses, Pydantic models) from sample JSON. | Software Development | Transform.tools |
| **HTML to JSX & SVG to React Component** | Convert raw HTML snippets or SVGs into clean JSX/TSX React components with camelCased attributes and TypeScript props. | Software Development | Transform.tools, 10015.io |
| **Hex Dump & Binary File Inspector** | Inspect raw bytes of any local file as a classic hex + ASCII viewer with magic-byte file type detection, offset search, and endian integer decoding. | Software Development | CyberChef |
| **URL Parser & Query String Builder** | Deconstruct URLs into protocol, credentials, host, port, path segments, hash, and editable key-value query parameters. | Software Development | IT-Tools, CyberChef |
| **Docker `run` ↔ `docker-compose.yml` Converter** | Convert `docker run` CLI commands into `docker-compose.yml` files and vice versa offline. | Software Development | IT-Tools |
| **`.env` ↔ JSON / YAML / Docker Args Converter** | Convert between `.env` environment files, JSON objects, YAML maps, and shell `export` statements while validating duplicate keys. | Software Development | Transform.tools, IT-Tools |
| **Code Snippet to Image Generator** | Turn syntax-highlighted code blocks into crisp PNG/SVG presentation cards with customizable themes, padding, window chrome, and shadows. | Software Development | 10015.io |
| **HTTP Status Code & MIME Type Reference** | Instant offline searchable lookup for HTTP status codes (1xx–5xx), common MIME types ↔ file extensions, and keyboard `keyCode`/event inspector. | Software Development | IT-Tools |
| **GraphQL / SQL / OpenAPI Schema Formatter & Visualizer** | Format and inspect GraphQL SDL, SQL DDL, or OpenAPI YAML/JSON specs into structured offline endpoint/table summaries. | Software Development | Transform.tools |
| **Data Compression Lab (Gzip / Brotli / Deflate / Zstd)** | Compress and decompress raw text or binary buffers with Gzip, Zlib, Deflate, or Zstd and compare compression ratios locally. | Software Development | CyberChef |

---

### Network (3)

| Tool | Description | Proposed Category | Source Site(s) |
| :--- | :--- | :--- | :--- |
| **IPv4 / IPv6 Address Converter & Range Expander** | Convert IPs between dotted-decimal, integer, hex, binary, and IPv6-mapped forms, and calculate CIDR blocks covering an arbitrary start–end IP range. | Network | IT-Tools, CyberChef |
| **MAC Address Generator & Offline Vendor Lookup** | Generate random/unicast/multicast MAC addresses and look up manufacturer OUI prefixes from a bundled local IEEE OUI database. | Network | IT-Tools, CyberChef |
| **HTTP Request / cURL Command Converter** | Parse a `curl` command offline and convert it into `fetch`, `axios`, Python `requests`, Go `net/http`, or Rust `reqwest` snippets. | Network | IT-Tools, Transform.tools |

---

### Math (7)

| Tool | Description | Proposed Category | Source Site(s) |
| :--- | :--- | :--- | :--- |
| **Statistics & Dataset Analyzer** | Paste numbers or CSV columns to compute mean, median, mode, variance, standard deviation, quartiles, IQR, percentiles, and histogram summaries. | Math | PineTools, OmniTools |
| **Percentage & Rule-of-Three Calculator** | Quick dedicated solvers for percentage of value, percentage increase/decrease, reverse percentage, ratios, and proportions. | Math | IT-Tools, PineTools |
| **Roman Numeral Converter** | Convert integers bidirectionally between Arabic numbers (`2026`) and Roman numerals (`MMXXVI`). | Math | IT-Tools |
| **Prime Factorization, GCD & LCM Calculator** | Check primality, compute prime factors, list primes in a range, and find GCD/LCM of multiple integers. | Math | OmniTools, PineTools |
| **Matrix & Linear Algebra Calculator** | Perform matrix addition, multiplication, transpose, determinant, inverse, and linear system solving (`Ax = b`) offline. | Math | PineTools |
| **Financial & Compound Interest Calculator** | Calculate loan/mortgage amortization schedules, compound interest growth, APR/APY conversions, and savings targets offline. | Math | PineTools |
| **Number Sequence & Random Number Generator** | Generate arithmetic/geometric/Fibonacci sequences, random integers/floats, shuffled ranges, and weighted draws using WebCrypto randomness. | Math | PineTools, OmniTools |

---

### Time (4)

| Tool | Description | Proposed Category | Source Site(s) |
| :--- | :--- | :--- | :--- |
| **Stopwatch & Lap Timer** | Precision local stopwatch with split/lap recording, delta times, and CSV lap export. | Time | PineTools |
| **Countdown & Multi-Timer Dashboard** | Run one or more named offline countdown timers simultaneously with Web Audio chimes and preset durations. | Time | PineTools |
| **Date Arithmetic & Business Days Calculator** | Add or subtract days/weeks/months/business days from any date, count working days excluding weekends/custom holidays, and generate date sequences. | Time | OmniTools, PineTools |
| **ISO-8601 Duration & Time-Sum Calculator** | Add/subtract `HH:MM:SS` durations (e.g. timesheets, video lengths) and parse/format ISO-8601 duration strings (`P2DT4H30M`). | Time | OmniTools, IT-Tools |

---

### Everyday (5)

| Tool | Description | Proposed Category | Source Site(s) |
| :--- | :--- | :--- | :--- |
| **Wi-Fi, vCard & Calendar Event QR Builder** | Guided form builder generating ready-to-scan QR codes for Wi-Fi networks, vCard contacts, SMS/email links, and `.ics` calendar events. | Everyday | IT-Tools |
| **Random Decision Wheel, Coin Flip & Dice Roller** | Cryptographically fair coin flipper, RPG polyhedral dice roller (`d4`–`d100`, `2d6+3`), and random list/team picker. | Everyday | PineTools |
| **BMI, BMR & Daily Calorie Calculator** | Local health & fitness calculators for BMI, BMR/TDEE, target heart-rate zones, and pace/split running times. | Everyday | PineTools |
| **GPA & Weighted Grade Calculator** | Compute weighted course averages, semester/cumulative GPA, and required final-exam score locally. | Everyday | PineTools |
| **Local Offline Scratchpad & Checklist** | Instant browser-persisted (`localStorage`) notes and task checklists with Markdown export and zero cloud sync. | Everyday | PineTools |

---

### Design & Color (8)

| Tool | Description | Proposed Category | Source Site(s) |
| :--- | :--- | :--- | :--- |
| **CSS Gradient Generator (Linear / Radial / Conic)** | Interactive multi-stop gradient builder with angle/position controls, live preview, CSS snippet copy, and PNG export. | Design & Color | 10015.io, PineTools |
| **CSS Box Shadow & Glassmorphism Generator** | Visually layer multi-shadow CSS rules (`box-shadow`) and frosted-glass (`backdrop-filter`) cards with live light/dark backgrounds and copyable CSS. | Design & Color | 10015.io |
| **CSS Clip-Path & Border-Radius Blob Maker** | Interactive polygon/inset/ellipse `clip-path` and organic 8-point `border-radius` shape editor with live preview and CSS export. | Design & Color | 10015.io |
| **Color Harmony, Tints/Shades & Mixer Studio** | Generate complementary, analogous, triadic, split-complementary, and Tailwind-style 50–950 tint/shade scales plus perceptual OKLCH color mixing. | Design & Color | 10015.io, PineTools |
| **Color Blindness Simulator** | Preview any uploaded image or color palette through Deuteranopia, Protanopia, Tritanopia, and Achromatopsia vision simulations. | Design & Color | 10015.io |
| **CSS Flexbox & Grid Visual Playground** | Interactive layout builder for CSS Flexbox and CSS Grid containers with live gap/alignment controls and copyable CSS/Tailwind classes. | Design & Color | 10015.io |
| **SVG Placeholder, Pattern & Wave Generator** | Generate customizable SVG waves, geometric background patterns, and dimension placeholder images offline. | Design & Color | IT-Tools, 10015.io |
| **CSS / Tailwind Unit & Fluid `clamp()` Calculator** | Convert `px`/`rem`/`em`/`vw` and generate responsive CSS `clamp()` fluid typography formulas between viewport breakpoints. | Design & Color | 10015.io |

---

### Docs & Data (5)

| Tool | Description | Proposed Category | Source Site(s) |
| :--- | :--- | :--- | :--- |
| **CSV Column Editor, Transposer & Cleaner** | Reorder, rename, delete, or insert CSV columns, change delimiters, transpose rows/columns, and detect malformed or incomplete rows locally. | Docs & Data | OmniTools |
| **JSON Visual Tree & Table Explorer** | Browse deeply nested JSON/YAML documents in a collapsible tree or flattened table view with path copying and search. | Docs & Data | OmniTools, IT-Tools |
| **JSON Diff & Semantic Patch Tool** | Compare two JSON/YAML objects structurally (ignoring key order/whitespace) and generate RFC 6902 JSON Patch diffs. | Docs & Data | OmniTools, IT-Tools |
| **Subtitle Converter & Time Shifter (SRT / VTT / ASS)** | Convert between `.srt`, `.vtt`, and `.ass` subtitle tracks and shift or scale subtitle timestamps to fix audio sync offline. | Docs & Data | 123apps |
| **iCalendar (`.ics`) Event Builder & Inspector** | Inspect `.ics` calendar files or build downloadable `.ics` invites with recurrence rules (`RRULE`) offline. | Docs & Data | IT-Tools |

---

### Images (6)

| Tool | Description | Proposed Category | Source Site(s) |
| :--- | :--- | :--- | :--- |
| **Image Collage & Photo Stitcher** | Combine multiple local images horizontally, vertically, or into custom grid collages with adjustable spacing, borders, and background color. | Images | PineTools, Ezgif |
| **Image Grid Splitter (Instagram / Tile Slicer)** | Slice a single image into equal `M × N` grid tiles (e.g. `3 × 3` panorama tiles or map/game tiles) exported as a ZIP archive. | Images | PineTools, OmniTools |
| **Side-by-Side Image Comparator (Slider & Pixel Diff)** | Compare two local images with an interactive swipe slider, onion-skin overlay, or highlighted pixel-by-pixel diff heatmap. | Images | PineTools, OmniTools |
| **Image to SVG Vector Tracer** | Trace logos, icons, and high-contrast raster images into scalable SVG vector paths locally (via posterization & contour tracing). | Images | 10015.io |
| **Image Perspective / Skew & Lens Deskew Tool** | Drag 4 corner pins to correct skewed document/whiteboard photos or apply perspective transforms locally. | Images | PineTools |
| **Dummy / Random File & Image Placeholder Generator** | Generate local test images or binary files of exact byte size/dimensions for QA and upload testing. | Images | PineTools |

---

### GIF (2)

| Tool | Description | Proposed Category | Source Site(s) |
| :--- | :--- | :--- | :--- |
| **Animated WebP & APNG Studio (Convert / Split / Assemble)** | Create, inspect, optimize, and convert animated WebP and APNG files to/from GIF or PNG frame sequences locally. | GIF | Ezgif |
| **GIF Overlay & Side-by-Side GIF Combiner** | Place two animated GIFs side by side, stack them vertically, or overlay a transparent sticker/watermark GIF on top of another GIF. | GIF | Ezgif |

---

### PDF (6)

| Tool | Description | Proposed Category | Source Site(s) |
| :--- | :--- | :--- | :--- |
| **PDF Page Organizer (Reorder, Duplicate & Delete)** | Visual thumbnail grid to drag-and-drop reorder, duplicate, rotate individual pages, insert blank pages, or delete pages from a PDF. | PDF | Stirling-PDF, iLovePDF, OmniTools |
| **PDF Password Protector & Permissions** | Encrypt a PDF locally with user/owner passwords and restrict printing, copying, or editing permissions. | PDF | Stirling-PDF, iLovePDF, 123apps |
| **PDF to Images Renderer (PNG / JPG / WebP)** | Render every page (or selected pages) of a PDF to high-DPI PNG, JPEG, or WebP images locally via PDF.js and bundle them in a ZIP. | PDF | Stirling-PDF, iLovePDF, 123apps |
| **PDF Metadata Inspector & Sanitizer** | View, edit, or strip PDF document metadata (Title, Author, Subject, Creator, Producer, CreationDate) and hidden annotations for privacy. | PDF | Stirling-PDF |
| **PDF Redactor (True Pixel/Box Redaction)** | Draw permanent redaction boxes over sensitive text/regions and rasterize redacted pages so underlying text cannot be recovered. | PDF | Stirling-PDF |
| **PDF Compare & Page Cropper / N-Up Booklet** | Visually diff two PDF documents side-by-side, crop page margins, or arrange multiple pages per sheet (`2-up` / `4-up` N-Up printing). | PDF | Stirling-PDF, iLovePDF |

---

### Video & Audio (9)

| Tool | Description | Proposed Category | Source Site(s) |
| :--- | :--- | :--- | :--- |
| **Audio Trimmer & Cutter (Waveform Editor)** | Visualize audio waveforms via Web Audio API, select start/end markers, apply fade-in/fade-out, and export trimmed clips locally. | Video & Audio | 123apps, OmniTools |
| **Audio Merger / Joiner** | Concatenate multiple audio tracks in sequence with optional crossfade and export as MP3, WAV, OGG, or FLAC via FFmpeg WASM. | Video & Audio | 123apps, OmniTools |
| **Audio Speed, Pitch & Volume Changer** | Change audio playback speed/tempo independently of pitch, boost or normalize volume (LUFS/peak), and reverse audio locally. | Video & Audio | 123apps, OmniTools |
| **Audio Equalizer (Multi-Band EQ)** | Real-time multi-band parametric/graphic equalizer using Web Audio `BiquadFilterNode` with presets and offline rendered export. | Video & Audio | 123apps |
| **Local Voice Recorder** | Record microphone audio directly in the browser via `MediaRecorder` with live waveform level meter and export to WAV/WebM/MP3. | Video & Audio | 123apps |
| **Local Screen & Tab Recorder** | Capture screen, application window, or browser tab video + audio locally via `getDisplayMedia` and save directly to WebM/MP4 with zero upload. | Video & Audio | 123apps |
| **Video Merger / Concatenator** | Join multiple local video clips sequentially into a single output video using FFmpeg WASM. | Video & Audio | 123apps |
| **Video Speed, Reverse & Rotate/Flip Studio** | Speed up/slow down videos (`0.25×`–`4×`), play clips in reverse, or rotate/mirror sideways phone recordings locally. | Video & Audio | OmniTools, Ezgif, 123apps |
| **Video Frame Extractor & Thumbnail Contact Sheet** | Step through a video frame-by-frame to capture lossless PNG stills or generate an `M × N` timestamped thumbnail contact sheet. | Video & Audio | OmniTools, Ezgif |

---

### Archives (0 new — covered by existing Archive Inspector/Extractor & Archive Creator)

*(Single-buffer compression algorithms like Gzip/Brotli/Deflate/Zstd are listed under **Software Development** above, and binary file splitting/joining is listed under **Text & Code**.)*
