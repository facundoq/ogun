<h1>
  <img src="apps/web/public/favicon.svg" alt="Ogun Tools icon" width="28" height="28" align="absmiddle" />
  Ogun Tools — Complete Tool Catalog
</h1>

> Back to [README.md](README.md) · Live Web App: [ogun.download](https://ogun.download)

Ogun Tools ships **99 local, offline-first utilities** organized into **14 categories**. Every tool runs 100% on your device (Web PWA, Android, iOS, Linux & Windows Desktop, and the `ogun` CLI) with zero server uploads.

---

## Table of Contents

1. [Crypto & Security (9)](#crypto--security-9)
2. [Text & Code (12)](#text--code-12)
3. [Math (5)](#math-5)
4. [Network (2)](#network-2)
5. [Software Development (5)](#software-development-5)
6. [Time (3)](#time-3)
7. [Everyday (3)](#everyday-3)
8. [Design & Color (7)](#design--color-7)
9. [Docs & Data (9)](#docs--data-9)
10. [Images (11)](#images-11)
11. [GIF (8)](#gif-8)
12. [PDF (16)](#pdf-16)
13. [Archives (2)](#archives-2)
14. [Video & Audio (7)](#video--audio-7)

---

## Crypto & Security (9)

| Tool | Route | Description | CLI Example |
| :--- | :--- | :--- | :--- |
| **Hash & Checksum Generator** | `/hash` | Compute and verify BLAKE3, SHA-256, SHA-512, SHA-1, and MD5 hashes locally for text or files. | `ogun crypto hash - --algo blake3` |
| **UUID, ULID & NanoID Generator** | `/uuid` | Generate bulk UUID v4/v7, ULIDs, and custom NanoIDs locally with zero network calls. | `ogun crypto uuid --version 7 --count 5` |
| **Password, Passphrase & PIN Generator** | `/password` | Generate cryptographically secure passwords, Diceware passphrases, and numeric PINs with entropy stats. | `ogun crypto password --length 24 --count 5` |
| **JWT Decoder & Inspector** | `/jwt` | Decode JWT headers/payloads, inspect expiration countdowns, and verify HS256/384/512 signatures offline. | `ogun crypto jwt "<token>" --json` |
| **Base64, Base58, Hex & URL Encoder** | `/base64` | Encode or decode text and binary files into Base64, Base64URL, Base58, Hex, URL encoding, and Data URIs. | `ogun crypto encode - --format base64` |
| **Local File Encryption** | `/encrypt` | Encrypt and decrypt sensitive files or notes locally with Age, AES-256-GCM, XChaCha20-Poly1305, ChaCha20-Poly1305, or OpenSSL AES-256-CBC. | `ogun crypto encrypt input.txt --algo age-armor --passphrase "..." -o secret.age` |
| **SSH Keypair Generator (Ed25519)** | `/ssh` | Generate local OpenSSH Ed25519 public/private keypairs and SHA-256 fingerprints offline. | `ogun crypto keygen --comment "user@ogun.local"` |
| **TOTP / 2FA Code Generator & otpauth Tester** | `/totp` | Generate live RFC 6238 TOTP codes, inspect `otpauth://` URIs, and export QR codes ephemerally offline. | `ogun crypto totp --secret "JBSWY3DPEHPK3PXP" --algo sha1` |
| **X.509 / TLS Certificate & PEM Inspector** | `/cert` | Inspect PEM certificate chains and DER X.509 certs offline — subject, issuer, SANs, expiry, and fingerprints. | `ogun crypto cert server.pem --json` |

---

## Text & Code (12)

| Tool | Route | Description | CLI Example |
| :--- | :--- | :--- | :--- |
| **Code & Data Formatter** | `/format` | Pretty-print, minify, and validate JSON, YAML, XML, SQL, JS/TS, HTML, CSS, and CSV offline with inline error highlighting. | `ogun text fmt - --lang json` |
| **Word & Character Counter** | `/count` | Live Unicode grapheme, word, character, sentence, paragraph, line, and reading/speaking time metrics. | `ogun text stats - --json` |
| **Case Converter** | `/case` | Convert text instantly across 10 writing and code cases: `camelCase`, `PascalCase`, `snake_case`, `kebab-case`, and more. | `ogun text case - --all` |
| **Text & File Diff Checker** | `/diff` | Compare two text blocks with Myers or Patience diff algorithms and copy unified patches. | `ogun text diff before.txt after.txt` |
| **Regex Tester & AST Explainer** | `/regex` | Test Rust or JS regular expressions with capture groups, replacement preview, and AST explanation. | `ogun text regex "\\w+" - --flags g` |
| **Cron Parser & Schedule Preview** | `/cron` | Translate cron expressions to plain English and inspect upcoming UTC execution timestamps. | `ogun text cron "*/15 * * * *" --count 5` |
| **Line Sorter & Deduplicator** | `/lines` | Sort lines alphabetically or numerically, deduplicate, trim whitespace, and remove blank lines live. | `ogun text lines - --dedupe --sort asc` |
| **Find & Replace** | `/replace` | Search and replace plain text or regular expressions live with instant preview. | `ogun text replace - --find "foo" --replace "bar"` |
| **URL Slug & Safe Filename Generator** | `/slug` | Turn titles and Unicode strings into clean URL slugs and cross-platform safe filenames. | `ogun text slug "Hello World!"` |
| **Accent & Diacritics Stripper** | `/accents` | Strip accents and diacritics from Unicode text to produce clean ASCII output. | `ogun text strip-accents -` |
| **Lorem Ipsum & Mock JSON Generator** | `/lorem` | Generate placeholder paragraphs, sentences, words, or structured mock JSON datasets offline. | `ogun text lorem --count 3` |
| **CSV to Markdown Table** | `/md-table` | Convert CSV or tabular data into cleanly aligned GitHub-flavored Markdown tables. | `ogun text md-table data.csv` |

---

## Math (5)

| Tool | Route | Description | CLI Example |
| :--- | :--- | :--- | :--- |
| **Scientific Calculator** | `/calc` | Evaluate scientific math expressions with trig, logarithms, roots, powers, and constants locally. | `ogun calc eval "2 + 3 * 4"` |
| **Unit Converter** | `/units` | Convert length, weight, temperature, volume, speed, area, digital data, and time units offline. | `ogun calc unit length 1 km mi` |
| **Statistical Toolbox** | `/stats` | Plot 1D/2D datasets (histogram + KDE, box plot, ECDF, scatter + linear regression, residuals) and compute mean, median, quartiles, std dev, variance, correlation, and outliers locally. | *(GUI-only)* |
| **Compound Interest Calculator** | `/compound-interest` | Calculate compound interest growth with regular contributions, compounding frequencies, APY, inflation adjustment, interactive charts, and CSV schedule export locally. | *(GUI-only)* |
| **Loan, Mortgage & Amortization Calculator** | `/loan` | Calculate loan/mortgage payments, extra-payment interest savings, payoff charts, and CSV amortization schedules locally. | *(GUI-only)* |

---

## Network (2)

| Tool | Route | Description | CLI Example |
| :--- | :--- | :--- | :--- |
| **CIDR & Subnet Calculator** | `/subnet` | Compute IPv4 and IPv6 CIDR subnets, host ranges, broadcast addresses, netmasks, and wildcards. | `ogun calc subnet 192.168.1.42/24 --json` |
| **URL Parser, Punycode, HTML Entities & UA Inspector** | `/url-parser` | Dissect URLs & query params, detect Punycode/IDN homographs, escape HTML entities, browse HTTP codes, and parse User-Agents offline. | *(GUI-only)* |

---

## Software Development (5)

| Tool | Route | Description | CLI Example |
| :--- | :--- | :--- | :--- |
| **Programmer & Bitwise Calculator** | `/programmer` | Convert integers across DEC, HEX, BIN, and OCT and run bitwise AND, OR, XOR, NOT, and shift ops. | `ogun calc eval "0xFF & 0x0F"` |
| **Chmod / Unix Permission Calculator** | `/chmod` | Interactive Unix permission matrix converting between octal (`755`) and symbolic (`rwxr-xr-x`). | `ogun calc chmod 755` |
| **QR Code & Barcode Generator** | `/qr` | Generate crisp SVG and PNG QR, Code 128, EAN-13, UPC-A, and DataMatrix codes offline. | `ogun barcode generate "https://ogun.local" --format qr -o code.png` |
| **Hex Viewer, Strings & Magic-Byte Inspector** | `/hex` | Inspect unknown binaries with offset hex/ASCII dump, magic-byte file detection, Shannon entropy, and printable strings extraction. | `ogun calc inspect-bin sample.bin --json` |
| **JSON to Typed Code Generator** | `/json-to-types` | Infer TypeScript interfaces, Zod schemas, Rust serde structs, Go structs, Python dataclasses, or JSON Schema from JSON offline. | `ogun doc json-to-types data.json --to typescript --name Root` |

---

## Time (3)

| Tool | Route | Description | CLI Example |
| :--- | :--- | :--- | :--- |
| **Date Difference Calculator** | `/date` | Calculate exact day, week, and ISO week differences between any two calendar dates. | `ogun calc date-diff 2026-01-01 2026-12-31` |
| **Unix Timestamp Converter** | `/timestamp` | Convert Unix epoch seconds, ISO-8601 UTC strings, and RFC-2822 dates with ISO week numbers. | `ogun calc timestamp now` |
| **World Clock & Timezones** | `/clock` | Compare any timestamp or current time simultaneously across major global IANA timezones. | `ogun calc world-clock` |

---

## Everyday (3)

| Tool | Route | Description | CLI Example |
| :--- | :--- | :--- | :--- |
| **QR & Barcode Scanner** | `/scan` | Decode QR codes and 1D/2D barcodes directly from local images without uploading. | `ogun barcode decode photo.png` |
| **Bill & Tip Splitter** | `/bill` | Split restaurant or group bills with tax, tip percentage, discounts, and per-person totals. | `ogun calc split-bill 120 --tax 8 --tip 15 --people 4` |
| **Pomodoro Focus Timer** | `/pomodoro` | Distraction-free offline Pomodoro focus timer with customizable session length and local count. | `ogun calc eval "25 * 60"` |

---

## Design & Color (7)

| Tool | Route | Description | CLI Example |
| :--- | :--- | :--- | :--- |
| **WCAG Contrast Checker** | `/contrast` | Check foreground/background color contrast ratios against WCAG AA and AAA accessibility levels. | `ogun calc wcag "#0F172A" "#F8FAFC"` |
| **Aspect Ratio & DPI/PPI Calculator** | `/aspect` | Compute simplified aspect ratios, decimal ratios, megapixels, and screen pixel density (PPI). | `ogun calc aspect 1920 1080` |
| **Color & OKLCH Converter** | `/color` | Convert colors across HEX, RGB, HSL, CMYK, and OKLCH color spaces locally. | `ogun img color "#EA580C" --json` |
| **Image Palette Extractor** | `/palette` | Extract dominant color palettes from any image with HEX, RGB, HSL, and OKLCH swatches. | `ogun img palette photo.png --colors 6` |
| **Favicon & App Icon Pack Generator** | `/favicon` | Turn any source image into a complete ZIP bundle of web/iOS/Android favicons and `site.webmanifest`. | `ogun img favicon-pack logo.png -o favicons.zip` |
| **SVG Optimizer (SVGO)** | `/svgo` | Minify and optimize SVG markup offline with SVGO, stripping editor metadata and comments. | `ogun text fmt - --lang svg` |
| **CSS Gradient, Shadow & Glass Generator** | `/css-gen` | Visual CSS generator for linear/radial/conic gradients, box shadows, border radius, and glassmorphism with Tailwind snippets. | *(GUI-only)* |

---

## Docs & Data (9)

| Tool | Route | Description | CLI Example |
| :--- | :--- | :--- | :--- |
| **Structured Data Converter (CSV / JSON / YAML / XLSX)** | `/csv` | Convert bidirectionally between CSV, TSV, JSON, YAML, TOML, XML, and Excel (`.xlsx`) offline. | `ogun doc data input.csv --from csv --to json -o output.json` |
| **BibTeX Cleaner & Validator** | `/bibtex` | Clean, deduplicate, sort, and validate BibTeX bibliography entries live offline. | `ogun doc bibtex refs.bib --sort --dedupe` |
| **Citation Converter (APA, Chicago, IEEE, MLA, RIS & CSL)** | `/cite` | Convert BibTeX, RIS, or CSL-JSON live into APA, Chicago, IEEE, MLA, Harvard, Vancouver, RIS, or CSL-JSON offline. | `ogun doc cite refs.bib --from bibtex --to ris` |
| **Document Converter (MD / HTML / DOCX / PDF)** | `/doc` | Convert locally between TXT, Markdown, HTML, Word (`.docx`), and PDF documents (preserving formatting and accented characters). | `ogun doc convert input.md --from markdown --to html -o out.html` |
| **Live Markdown Editor, Preview & Export** | `/markdown` | Split-pane offline Markdown editor with sanitized live preview, heading outline, stats, and HTML/PDF/DOCX export. | *(GUI-only)* |
| **JSON / CSV / XLSX Explorer & JSONPath Query** | `/data-explorer` | Explore structured tables & JSON trees locally, filter/sort rows, flatten nested JSON to CSV, and run JSONPath queries. | *(GUI-only)* |
| **Document Viewer (DOCX / ODT / RTF / EPUB / MD / HTML)** | `/doc-viewer` | Read DOCX, DOCM, DOTX, ODT, FODT, RTF, Markdown, EPUB, HTML, MHTML, and text/code files offline with outline navigation, search, zoom, and safe formatting. | *(GUI-only)* |
| **Spreadsheet Viewer (XLSX / XLS / ODS / CSV / TSV)** | `/sheet-viewer` | Inspect multi-sheet XLSX, XLSM, XLSB, XLS, ODS, FODS, CSV, TSV, JSON, NDJSON, YAML, TOML, XML, DIF, SYLK, and HTML tables locally with formulas, sorting, filters, and column stats. | *(GUI-only)* |
| **Presentation Viewer (PPTX / ODP / Markdown Slides)** | `/slides-viewer` | Present and inspect PPTX, PPSX, POTX, ODP, FODP, Markdown slide decks, and HTML decks offline with thumbnails, overview grid, speaker notes, search, and swipe navigation. | *(GUI-only)* |

---

## Images (11)

| Tool | Route | Description | CLI Example |
| :--- | :--- | :--- | :--- |
| **Pixel Image Editor & Drawing** | `/paint` | Full pixel-level drawing and image studio with layers, 16 blend modes, pencil/brush/marker/spray/smudge/blur/eraser tools, kaleidoscope symmetry, marquee/lasso/magic-wand selections, transforms, filters, and PNG/JPEG/WebP + multi-layer project export. | — *(Interactive GUI only)* |
| **Image Converter** | `/image` | Convert single or batch images locally across WebP, AVIF, JXL, PNG, JPG, GIF, BMP, ICO, and HEIC inputs with ZIP batch export. | `ogun img convert photo.png --format webp -o out.webp` |
| **Image Compressor** | `/image-compress` | Compress single or batch images locally with WebP, AVIF, MozJPEG, JXL, and OxiPNG codecs plus HEIC input support. | `ogun img convert photo.jpg --format webp --quality 75 -o out.webp` |
| **Image Editor** | `/image-edit` | Resize, rotate, flip, adjust brightness & contrast, apply filters, shape masks, borders, and watermarks locally (including HEIC inputs). | `ogun img convert photo.png -o edited.png` |
| **EXIF Metadata Inspector & Stripper** | `/exif` | Inspect embedded camera/GPS metadata and strip EXIF tags from single or batch photos into a ZIP before sharing. | `ogun img strip-exif photo.jpg -o clean.jpg` |
| **ID & Image Obfuscator** | `/obfuscate` | Protect scanned IDs and sensitive documents locally by blurring, pixelating, or blacking out regions and stamping custom diagonal security watermarks. | — *(Interactive GUI only)* |
| **Local OCR (Image to Text)** | `/ocr` | Extract text from single or multiple screenshots, receipts, and scanned pages locally and offline (English, Spanish, French, German, Portuguese). | `ogun ocr page.png --lang eng` |
| **Chroma Key Background Remover** | `/bg-remove` | Remove solid or green/blue-screen backgrounds locally via instant Rust WASM Chroma Key with pixel color sampling and transparent PNG preview and export. | `ogun img chroma-key photo.png --color "#00FF00" --tolerance 55 -o cutout.png` |
| **Image Visual Compare & Pixel Diff** | `/image-compare` | Compare two images side-by-side with an interactive split slider, blink toggle, and pixelmatch diff heatmap. | *(GUI-only)* |
| **Photo Collage & Scrolling Stitcher** | `/collage` | Combine multiple images into customizable grid collages or vertical/horizontal stitched strips offline. | *(GUI-only)* |
| **Image Steganography (LSB Secret Hider)** | `/stego` | Hide or reveal secret messages inside lossless PNG RGB least-significant bits with optional AES-256-GCM encryption. | `ogun img stego-hide cover.png --message "secret" -o stego.png` |

---

## GIF (8)

| Tool | Route | Description | CLI Example |
| :--- | :--- | :--- | :--- |
| **GIF Player & Inspector** | `/gif-info` | Step frame-by-frame, inspect delays, FPS, transparency, and embedded color palettes. | `ogun gif info input.gif --json` |
| **GIF Reverser** | `/gif-reverse` | Reverse animated GIF frame order locally with instant preview. | `ogun gif reverse input.gif -o animation-reversed.gif` |
| **GIF Speed** | `/gif-speed` | Speed up or slow down animated GIFs automatically by multiplier or target FPS with minimum delay floor. | `ogun gif speed input.gif --factor 2 -o animation-speed.gif` |
| **GIF Editor, Masks & FX** | `/gif` | Apply shape masks, Polaroid frames, rotation, filters, glitch FX, chroma key, captions, and timers to GIFs. | `ogun gif edit input.gif -o edited.gif` |
| **GIF Palette Optimizer & Quantizer** | `/gif-optimize` | Optimize GIF size and quantize palettes with Floyd-Steinberg dithering or GameBoy/PICO-8/CGA presets. | `ogun gif optimize input.gif --colors 32 -o optimized.gif` |
| **GIF Frame Splitter & Boomerang** | `/gif-frames` | Create seamless boomerang loops, decimate frames, or export every frame as a PNG ZIP archive. | `ogun gif boomerang input.gif -o boomerang.gif` |
| **GIF to Sprite Sheet** | `/spritesheet` | Pack all frames of an animated GIF into a single PNG sprite sheet grid with custom columns. | `ogun gif spritesheet input.gif --columns 3 -o sheet.png` |
| **Utility GIF Creator** | `/gif-create` | Generate animated gradient, solid, noise, labeled placeholder, or 1×1 transparent spacer GIFs. | `ogun gif create --kind gradient --size 128 -o generated.gif` |

---

## PDF (16)

| Tool | Route | Description | CLI Example |
| :--- | :--- | :--- | :--- |
| **PDF Viewer** | `/pdf-viewer` | Read, zoom, search, and inspect PDF documents 100% locally — then open them in any other PDF tool. | *(Interactive GUI only)* |
| **PDF Merge** | `/pdf-merge` | Combine multiple PDF documents into a single file 100% locally. | `ogun pdf merge a.pdf b.pdf -o merged.pdf` |
| **PDF Split & Extract Pages** | `/pdf-split` | Extract specific page ranges (e.g. `1-3,5`) from any PDF document offline. | `ogun pdf split input.pdf --pages 1-3 -o split.pdf` |
| **PDF Rotate** | `/pdf-rotate` | Rotate PDF pages by 90°, 180°, or 270° locally without re-encoding content. | `ogun pdf rotate input.pdf --degrees 90 -o rotated.pdf` |
| **PDF Compress** | `/pdf-compress` | Compress PDF object streams to shrink document file size locally. | `ogun pdf compress input.pdf -o compressed.pdf` |
| **PDF Watermark & Page Numbers** | `/pdf-stamp` | Stamp diagonal text watermarks and footer page numbers onto every page of a PDF. | `ogun pdf stamp input.pdf --page-numbers --watermark CONFIDENTIAL -o stamped.pdf` |
| **PDF Image Extractor** | `/pdf-images` | Extract raw embedded photo/image assets stored inside a PDF document into a downloadable ZIP archive. | `ogun pdf extract-images input.pdf -o images.zip` |
| **PDF to Images (Render Pages)** | `/pdf-to-images` | Render full PDF pages (text, tables, vector graphics) into PNG, JPEG, or WebP images at 72–300 DPI and export as ZIP. | *(GUI-only)* |
| **PDF Page Organizer** | `/pdf-organize` | Reorder, delete, duplicate, rotate individual pages, insert blank A4 pages, or reverse PDF page order visually offline. | `ogun pdf organize input.pdf --order "3,1,2r,blank" -o organized.pdf` |
| **PDF Text Extractor & Searchable OCR PDF** | `/pdf-text` | Extract embedded text per page to TXT/Markdown, or run local Tesseract OCR on scanned pages to embed a searchable text layer. | *(GUI-only)* |
| **PDF Metadata Inspector & Privacy Stripper** | `/pdf-metadata` | Inspect and edit PDF `/Info` fields, flag JavaScript/attachments/XMP, and strip tracking metadata cleanly offline. | `ogun pdf metadata input.pdf --strip -o clean.pdf` |
| **PDF Crop & N-Up Layout** | `/pdf-layout` | Trim page margins with percentage crop controls or impose 2-up / 4-up PDF pages onto single sheets locally. | `ogun pdf nup input.pdf --grid 2x1 --landscape -o nup.pdf` |
| **Images to PDF** | `/img-to-pdf` | Bundle PNG or JPG images into a multi-page PDF document (A4 portrait or fitted to image size). | `ogun pdf from-images page1.png page2.png -o bundle.pdf` |
| **PDF Unlocker** | `/pdf-unlock` | Decrypt a password-protected PDF locally using your password to produce an unlocked copy. | `ogun pdf unlock locked.pdf --password "..." -o unlocked.pdf` |
| **PDF Sign & Image Stamp** | `/pdf-sign` | Place a signature, logo, or stamp image anywhere on a PDF page locally with live PDF.js preview, signature drawing pad, and transparent PNG support. | `ogun pdf sign document.pdf --image signature.png --page 1 --x 0.65 --y 0.80 --width 0.25 -o signed.pdf` |
| **PDF Diff & Compare** | `/pdf-diff` | Compare two PDF documents visually and by extracted text 100% locally. Side-by-side on wide screens; single Reference PDF with overlaid changes on narrow screens. | — |

---

## Archives (2)

| Tool | Route | Description | CLI Example |
| :--- | :--- | :--- | :--- |
| **Archive Inspector & Extractor** | `/unzip` | Inspect file trees and selectively extract files from `.zip`, `.tar`, `.tar.gz`, `.gz`, and `.7z` archives. | `ogun archive inspect archive.zip --json` |
| **Archive Creator (ZIP / 7Z / TAR / TAR.GZ)** | `/zip` | Pack and compress local files into `.zip`, `.7z`, `.tar.gz`, or `.tar` archives 100% offline. | `ogun archive create a.txt b.txt --format zip -o bundle.zip` |

---

## Video & Audio (7)

| Tool | Route | Description | CLI Example |
| :--- | :--- | :--- | :--- |
| **Video Format Converter** | `/video` | Transcode video clips locally with selectable containers (`MP4`, `WebM`, `MKV`, `MOV`, `AVI`, `WMV`, `GIF`), codecs (`H.264`, `VP8`, `MPEG-4`, `Stream Copy`), custom resolution, and audio removal. | `ogun video convert clip.mp4 -o out.mp4` |
| **Video Crop & Social Resizer** | `/video-crop` | Crop and resize videos for `9:16` Reels/TikTok, `1:1` square, or `16:9` widescreen presets locally. | `ogun video resize clip.mp4 --aspect 9:16 --width 1080 -o vertical.mp4` |
| **Video Trimmer & Size Compressor** | `/video-trim` | Trim video clips by start time & duration and target an exact MB budget locally. | `ogun video trim clip.mp4 --start 0 --duration 10 --target-mb 8 -o trimmed.mp4` |
| **Audio Extractor & Converter** | `/audio` | Extract audio tracks from videos or convert audio files to `MP3`, `WAV`, `OGG`, `FLAC`, and `M4A` locally. | `ogun audio extract clip.mp4 --format mp3 -o audio.mp3` |
| **Audio Trimmer, Merger, Speed & Normalizer** | `/audio-edit` | Preview waveforms, trim, merge multiple audio clips, adjust tempo, add fades, and normalize loudness locally. | *(GUI-only)* |
| **Video Frame Extractor & Contact Sheet** | `/video-frames` | Grab single high-res frames instantly, export frame bursts as PNG/JPG ZIP, or generate thumbnail contact sheets locally. | *(GUI-only)* |
| **Video Merger, Speed, Reverse & Rotate** | `/video-edit` | Concatenate video clips, change speed (0.25×–4×), reverse short clips, and rotate or flip videos offline. | *(GUI-only)* |
