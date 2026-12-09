# 🛠️ Ogun

> **Your Offline-First, Cross-Platform Multitool**

**Ogun** is a fast, open-source, 100% local utility suite for **web**, **mobile**, and the **command line**—built around a shared core library so your files never leave your device.

Whether you are converting academic citations, batch-processing images, trimming videos, or formatting data in a terminal, Ogun runs directly on your hardware with **zero server uploads**, **zero tracking**, and **full offline capability**.

---

## 📑 Table of Contents

- [🧭 Core Philosophy & Architecture](#-core-philosophy--architecture)
- [🧰 Complete Suite of Utilities](#-complete-suite-of-utilities)
  - [📄 1. Document & Format Conversion](#-1-document--format-conversion)
  - [🖼️ 2. Image & Graphics Studio](#-2-image--graphics-studio)
  - [🎞️ 3. GIF & Animation Studio](#-3-gif--animation-studio)
  - [🎬 4. Video & Audio Processing](#-4-video--audio-processing)
  - [💻 5. Text, Code & Data Formatting](#-5-text-code--data-formatting)
  - [🧮 6. Calculators, Security & Network](#-6-calculators-security--network)
- [✨ 30 Additional High-Value Utilities for Ogun](#-30-additional-high-value-utilities-for-ogun)
  - [🔐 Developer & Security Tools](#-developer--security-tools)
  - [✍️ Text, Writing & Academic Tools](#-text-writing--academic-tools)
  - [🎨 Media, Design & Everyday Utilities](#-media-design--everyday-utilities)

---

## 🧭 Core Philosophy & Architecture

- 🔒 **100% Client-Side & Private:** Every calculation, conversion, and media edit executes locally on your device's CPU/GPU (powered by WebAssembly/native bindings). Your files, documents, and inputs are never sent to a remote server.
- ⚡ **Offline-First & Instant:** No upload queues, no file size paywalls, and no internet required. Once installed or cached, every tool works seamlessly offline.
- 📱 **Mobile-First UI:** Designed from the ground up with a clean, touch-friendly interface for phones and tablets, scaling effortlessly to desktop browsers and installable PWAs.
- ⌨️ **Shared Core Library & CLI (`$ ogun`):** Every tool is powered by a unified, modular core library. Use the exact same engines in the mobile/web app or script them directly in your terminal (`ogun pdf merge`, `ogun img resize`, `ogun gif reverse`, `ogun fmt json`).

---

## 🧰 Complete Suite of Utilities

### 📄 1. Document & Format Conversion

- 📝 **Document Converter:** Convert seamlessly between `TXT`, `Markdown`, `HTML`, `DOCX`, `ODT`, `RTF`, and `PDF`.
- 📊 **Academic & Data Formats:** Convert `BibTeX`, `RIS`, `CSL-JSON`, `CSV`, `TSV`, `JSON`, `YAML`, `TOML`, `XML`, and Excel (`XLSX`/`XLS`).
- ✂️ **PDF Merge & Split:** Combine multiple PDFs into one or extract specific page ranges locally.
- 🖼️ **PDF Image Extractor:** Extract all embedded high-resolution images from any PDF into a ZIP archive.
- 🗜️ **PDF Compressor & Rotator:** Shrink PDF file sizes, reorder pages, or fix page orientation.
- 📷 **Image to PDF:** Bundle scanned receipts or photos into a single, properly sized PDF document.

### 🖼️ 2. Image & Graphics Studio

- 🔄 **Image Converter:** Batch-convert between `JPG`, `PNG`, `WebP`, `AVIF`, `GIF`, `APNG`, `SVG`, `BMP`, and `ICO`.
- 📉 **Image Compressor:** Reduce file sizes with adjustable lossy and lossless compression without visible quality loss.
- 📐 **Image Resizer & Cropper:** Scale by exact pixels or percentage, upscale/downscale, or crop to standard aspect ratios (`1:1`, `4:3`, `16:9`).
- ✨ **Background Remover & Chroma Key:** Local AI/ML-powered background removal and green/blue-screen chroma keying outputting transparent PNGs right on your device.
- 💧 **Rotate, Flip & Watermark:** Batch-orient images, strip/edit EXIF metadata, and stamp text or logo watermarks.
- 🕶️ **Privacy Redaction, Filters & Framing:** Blur, pixelate, or censor sensitive regions; adjust brightness, contrast, sharpness, grayscale, invert, silhouette, stencil, and dithering; add/remove borders, padding, outlines, rounded corners, and shape masks.
- 🎨 **Color Converter & Palette Extractor:** Convert between `HEX`, `RGB`, `HSL`, `CMYK`, and `OKLCH`, or extract dominant color palettes from any image.

### 🎞️ 3. GIF & Animation Studio

- ⏯️ **GIF Player, Inspector & Analyzer:** Step through GIFs frame by frame at custom FPS, preview on light/dark/custom backgrounds, inspect alpha transparency masks, and analyze dimensions, file size, frame count, framerate, loop count, total duration, and embedded color palettes.
- ✂️ **GIF Frame Editor & Splitter:** Extract individual frames or export full still-image sequences (`PNG`/`JPG`/`WebP`), split animations into custom grids, trim frame ranges, remove or decimate frames, reorder/insert/shuffle frames, and freeze or pause on specific frames.
- 🧩 **GIF Maker, Converter & Sprite Sheet Studio:** Assemble animated GIFs from image sequences or sprite sheets, convert GIFs into horizontal/vertical/grid sprite sheets (`GIF` ↔ Sprite Sheet), and convert between animated (`GIF`, `APNG`, animated `WebP`, animated `AVIF`) and still formats (`PNG`, `JPG`, `WebP`, `BMP`).
- ⏩ **GIF Speed, Loop & Transition Controller:** Speed up or slow down playback, set exact FPS or target total duration, normalize per-frame delays, reverse animations, create boomerang (ping-pong) loops, customize or disable loop counts (play once), and apply fade-in, fade-out, or cross-fade transitions.
- 🗜️ **GIF Optimizer, Quantizer & Palette Studio:** Compress and optimize GIF memory/file size with adjustable quality, reduce and quantize color palettes with dithering controls, recolor or replace specific tones, apply retro console or web-safe palettes, and toggle progressive interlacing.
- 📐 **GIF Transform, Canvas & Shape Framing:** Resize, upscale, downscale, zoom, crop, rotate to any angle, flip horizontally/vertically, expand or fit canvas dimensions, add/remove borders, padding, outlines, and strokes, round corners, and mask into circles, squares, stars, wavy edges, or Polaroid frames.
- 🪄 **GIF Background, Transparency & Edge Cleanup:** Remove backgrounds or green/blue-screen chroma keys, make any selected color transparent, fill or replace transparent areas with solid colors or images, and refine, feather, or clean jagged transparent edges.
- 🎭 **GIF Filters, Effects & Privacy Redaction:** Censor, blur, or pixelate sensitive regions across frames; sharpen, adjust brightness/contrast, invert colors, or convert to grayscale, silhouette, and stencil; apply glitch effects, low-quality retro distortion, and white noise.
- 💬 **GIF Text, Overlays & Watermarks:** Burn in custom captions and subtitles, create scrolling marquee text banners, overlay live running timers or frame counters, and stamp text or logo watermarks.
- 🧪 **Utility & Placeholder GIF Generator:** Generate custom-spec solid color, gradient, random-pixel noise, single-frame, placeholder, empty, and `1x1` spacer GIFs for testing and web development.

### 🎬 4. Video & Audio Processing

- 🎞️ **Video Converter:** Transcode locally between `MP4`, `WebM`, `MOV`, `MKV`, `AVI`, `WMV`, and `GIF` (powered by client-side FFmpeg/Wasm).
- 📏 **Video Resizer & Cropper:** Change video resolution, aspect ratio, or crop frames for mobile and social formats.
- ✂️ **Video Trimmer & Compressor:** Cut clips precisely by timestamp and compress large recordings to target file sizes.
- 🎵 **Audio Extractor & Converter:** Strip audio tracks from videos or convert between `MP3`, `WAV`, `OGG`, `FLAC`, and `M4A`.

### 💻 5. Text, Code & Data Formatting

- 🧹 **Code & Data Formatter:** Pretty-print, minify, and validate `JSON`, `YAML`, `XML`, `SQL`, `HTML`, `CSS`, `JS`/`TS`, and `CSV`.
- 🔢 **Word, Character & Sentence Counter:** Real-time counts for words, characters (with/without spaces), sentences, paragraphs, and estimated reading/speaking time.
- 🔤 **Case Converter:** Transform text between `UPPERCASE`, `lowercase`, `Title Case`, `Sentence case`, `camelCase`, `snake_case`, `kebab-case`, and `CONSTANT_CASE`.
- 📱 **QR Code Generator & Scanner:** Generate customizable QR codes (`PNG`/`SVG`) from text, URLs, or Wi-Fi credentials, and decode QR codes from local images or your camera.

### 🧮 6. Calculators, Security & Network

- 🧪 **Scientific & Programmer Calculator:** Everyday math alongside hex/binary/octal bitwise operations.
- ⚖️ **Unit Converter:** Instant conversions for length, weight, temperature, volume, speed, area, data storage, and time.
- 📅 **Date & Time Calculator:** Calculate exact differences between dates, add/subtract days, find ISO week numbers, and convert Unix timestamps.
- 🔑 **Password & Passphrase Generator:** Cryptographically secure local generation of random passwords, memorable passphrases, and PINs.
- 🌐 **Network & IP Info:** Inspect your local/public IP details, subnet masks, CIDR ranges, and user-agent string.

---

## ✨ 30 Additional High-Value Utilities for Ogun

Because Ogun shares a single local core across **Web**, **Mobile**, and **CLI**, these 30 extra tools add massive daily utility with minimal bloat:

### 🔐 Developer & Security Tools

1. #️⃣ **Hash & Checksum Generator/Verifier:** Compute `MD5`, `SHA-1`, `SHA-256`, `SHA-512`, and `BLAKE3` hashes for text or multi-gigabyte local files.
2. 🆔 **UUID / ULID / NanoID Generator:** Bulk-generate `v4`/`v7` UUIDs, sortable ULIDs, and custom-alphabet NanoIDs.
3. 🪪 **JWT Decoder & Inspector:** Decode JSON Web Token headers and payloads offline without pasting sensitive tokens onto third-party sites.
4. 🔀 **Base64 / Base58 / Hex / URL Encoder & Decoder:** Encode or decode strings, images, GIFs, and binary files into Base64, Base58, Hex, or URL-safe formats.
5. 🔍 **Regex Tester & Explainer:** Test regular expressions against sample text with real-time match highlighting and capture group breakdowns.
6. 🆚 **Text & File Diff Checker:** Side-by-side and inline diff comparison for two text blocks or local files.
7. ⏰ **Cron Expression Parser & Generator:** Translate cron schedules into plain English and preview upcoming execution timestamps.
8. 🛡️ **Local File Encryption (`Age` / `AES-256-GCM` / `XChaCha20-Poly1305` / `ChaCha20-Poly1305` / `OpenSSL AES-256-CBC`):** Encrypt and decrypt sensitive files or notes locally with a password before backing them up or sharing.
9. 🗝️ **SSH / GPG Keypair Generator:** Generate `Ed25519` or `RSA` keypairs locally in your browser or terminal.
10. ⚙️ **Chmod / Permission Calculator:** Visual and octal (`755`, `644`) Unix file permission calculator.

### ✍️ Text, Writing & Academic Tools

11. 📚 **BibTeX Cleaner & Validator:** Deduplicate, format, sort, and verify required fields in `.bib` bibliography files.
12. 📋 **Markdown Table Generator & Formatter:** Build or align messy Markdown tables visually or convert `CSV` straight into Markdown.
13. 📑 **Duplicate Line Remover & Sorter:** Sort lines alphabetically/numerically, shuffle, reverse, trim whitespace, and deduplicate lists.
14. 🔎 **Find & Replace (with Regex):** Batch find-and-replace across text or multiple local text files.
15. 🎲 **Lorem Ipsum & Fake Data Generator:** Generate realistic placeholder paragraphs, names, emails, and mock JSON datasets.
16. 🔗 **Slug & Filename Sanitizer:** Convert titles into clean URL slugs or safe cross-platform filenames.
17. 🔡 **Diacritics & Accent Stripper:** Normalize Unicode text and strip accents or special characters cleanly.

### 🎨 Media, Design & Everyday Utilities

18. 📸 **EXIF & Metadata Viewer / Stripper:** Inspect camera settings, GPS coordinates, and timestamps on photos—and strip them for privacy before sharing.
19. 🧩 **SVG Optimizer (`SVGO`):** Minify SVG markup and remove redundant editor metadata without losing visual fidelity.
20. 🌟 **Favicon & App Icon Pack Generator:** Turn one source image into a complete set of iOS, Android, and Web favicons + manifest snippets.
21. 👁️ **Contrast Checker (WCAG):** Verify foreground/background color accessibility ratios (`AA`/`AAA`) for UI design.
22. 📐 **Aspect Ratio & Pixel Density Calculator:** Compute proportional dimensions, DPI/PPI, and responsive breakpoints.
23. 🔒 **PDF Password Protector & Unlocker:** Add or remove password protection on local PDF files.
24. 🔖 **PDF Page Number & Watermark Stamper:** Add custom page numbers, headers, or confidential watermarks to PDFs.
25. 📦 **Archive Extractor & Compressor:** Create and unpack `.zip`, `.tar`, `.gz`, and `.7z` archives directly in the browser or CLI.
26. 👁️‍🗨️ **OCR (Image to Text):** Extract selectable text from screenshots, scans, and photos using local Tesseract/Wasm models.
27. 🍅 **Pomodoro & Focus Timer:** Clean, offline interval timer with local session stats.
28. 🌍 **World Clock & Timezone Converter:** Compare meeting times across cities and UTC offsets without ads.
29. 🏷️ **Barcode Generator & Reader:** Generate `EAN-13`, `UPC-A`, `Code 128`, and `DataMatrix` barcodes alongside QR codes.
30. 🧾 **Split Bill & Percentage Calculator:** Quick everyday math for discounts, tips, tax breakdowns, and percentage changes.
