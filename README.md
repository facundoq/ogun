<p align="center">
  <img src="apps/web/public/icons/1796463258355.gif" alt="ogun logo" width="220" />
</p>

<h1 align="center">
  <img src="apps/web/public/favicon.svg" alt="ogun icon" width="32" height="32" align="absmiddle" />
  ogun
</h1>

<p align="center">
  <strong>Your Open-Source, Offline-First, Cross-Platform Multitool</strong> · <a href="https://ogun.download">ogun.download</a>
</p>

**ogun** is a fast, open-source, 100% local suite of **74 utilities across 14 categories** for **web**, **mobile**, **desktop**, and the **command line**—built around a shared Rust core so your files never leave your device.

Whether you are signing a PDF, converting academic citations, editing GIFs, encrypting files, transcoding videos, running OCR, or formatting data in a terminal, ogun executes directly on your hardware with **zero server uploads**, **zero tracking**, and **full offline capability**.

**[Browse the complete catalog of all 74 tools in `tools.md`](tools.md)**

---

## Core Philosophy

- **100% Client-Side & Private:** Every calculation, conversion, and media edit executes locally via Rust WebAssembly or native binaries. Files and inputs are never sent to a remote server.
- **Drop or Paste Anything (Smart Detect):** Drop single/multiple files or paste text, JSON, JWT, colors, URLs, timestamps, or CIDR subnets directly on the home screen — ogun auto-detects the payload and pre-loads matching local tools in one click.
- **Batch Processing & Next-Gen Media:** Convert/compress/strip EXIF across multiple images or PDFs into a ZIP archive, decode iPhone HEIC/HEIF photos, encode AVIF/JPEG XL/MozJPEG/OxiPNG, and run local ONNX AI background removal.
- **Offline-First & Instant:** No upload queues, no accounts, no file size paywalls, and no internet required.
- **One Codebase Across Every Screen:** A touch-friendly, WCAG AA/AAA-audited React UI packaged for the Web (PWA with Share Target), Docker self-hosting, Android (with Share / Open-With intents), iOS, and Linux/Windows/macOS Desktop (with native FFmpeg acceleration).
- **Unified Core & Native CLI (`$ ogun`):** The same Rust engines power both the GUI and the standalone CLI (`ogun pdf sign`, `ogun img convert`, `ogun gif reverse`, `ogun crypto encrypt`, `ogun text fmt`).

---

## Supported Platforms

| Platform | Packaging / Distribution | Offline Media & OCR (FFmpeg + Tesseract) |
| :--- | :--- | :--- |
| **Web (PWA)** | Hosted at [ogun.download](https://ogun.download) — installs as a PWA with Web Share Target support | **Lightweight on-demand:** downloads FFmpeg WASM (~31 MB) and OCR language packs (~1–3 MB each) on first use or via `/offline`, then caches them locally |
| **Docker (Self-Hosted)** | Official `Dockerfile` + `docker-compose.yml` (`ghcr.io/facundoq/ogun:latest`, `linux/amd64` & `linux/arm64`) | **Fully bundled offline:** air-gapped Nginx static image with bundled Rust WASM, FFmpeg WASM, and all 5 Tesseract OCR packs |
| **Android** | Capacitor 7 APK / AAB (GitHub Releases) with native Share Sheet & Open-With intents | **Fully bundled offline:** ships all 8 Rust WASM packs, FFmpeg WASM core, and all 5 Tesseract OCR language packs (`eng`, `spa`, `fra`, `deu`, `por`) |
| **iOS** | Capacitor 7 iOS app (`apps/web/ios`, unsigned `.ipa` in CI) | **Fully bundled offline:** ships all 8 Rust WASM packs, FFmpeg WASM core, and all 5 Tesseract OCR language packs |
| **Linux Desktop** | Capacitor + `@capawesome/capacitor-electron` (`.AppImage` & `.deb`) | **Native FFmpeg bridge + bundled offline:** automatically uses native multi-threaded FFmpeg (unlocking H.265/VP9/AV1) when available, with bundled FFmpeg WASM & Tesseract fallback |
| **Windows Desktop** | Capacitor + `@capawesome/capacitor-electron` (NSIS installer & portable `.exe`) | **Native FFmpeg bridge + bundled offline:** automatically uses native multi-threaded FFmpeg (H.265/VP9/AV1) when available, with bundled FFmpeg WASM & Tesseract fallback |
| **macOS Desktop** | Capacitor + `@capawesome/capacitor-electron` (`.dmg` & `.zip`) | **Native FFmpeg bridge + bundled offline:** automatically uses native multi-threaded FFmpeg (H.265/VP9/AV1) when available, with bundled FFmpeg WASM & Tesseract fallback |
| **Command Line (`ogun`)** | Native Rust binaries for Linux (`x86_64`, `aarch64`), macOS (`x86_64`, `aarch64`), and Windows (`x86_64`) | Uses system `ffmpeg` and `tesseract` when invoking `ogun video`, `ogun audio`, or `ogun ocr`; all other domains are compiled natively into the single binary |

---

## Tool Categories (74 Tools)

See **[tools.md](tools.md)** for the full Table of Contents, routes, descriptions, and CLI commands for all 74 tools:

- **Crypto & Security (7):** Hash & Checksum, UUID/ULID/NanoID, Password/Passphrase/PIN, JWT Inspector, Base64/Base58/Hex/URL, Local File Encryption (Age / AES-256-GCM / XChaCha20 / ChaCha20 / OpenSSL), SSH Ed25519 Keygen
- **Text & Code (12):** Code & Data Formatter, Word/Char Counter, Case Converter, Diff Checker, Regex Tester & AST Explainer, Cron Parser, Line Sorter/Deduplicator, Find & Replace, URL Slugger, Accent Stripper, Lorem & Mock JSON, CSV → Markdown Table
- **Math (3):** Scientific Calculator, Unit Converter, Statistical Toolbox
- **Network (2):** CIDR & Subnet Calculator, IP & User-Agent Inspector
- **Software Development (3):** Programmer & Bitwise Calculator, Unix Chmod Calculator, QR & Barcode Generator
- **Time (3):** Date Difference Calculator, Unix Timestamp Converter, World Clock & Timezones
- **Everyday (3):** QR & Barcode Scanner, Bill & Tip Splitter, Pomodoro Focus Timer
- **Design & Color (6):** WCAG Contrast Checker, Aspect Ratio & DPI/PPI, Color & OKLCH Converter, Image Palette Extractor, Favicon Pack Generator, SVG Optimizer (SVGO)
- **Docs & Data (4):** CSV/JSON/YAML/TOML/XML/XLSX Converter, BibTeX Cleaner & Validator, Citation Converter (APA/Chicago/IEEE/MLA/RIS/CSL), Document Converter (MD/HTML/DOCX/PDF)
- **Images (8):** Pixel Image Editor & Drawing, Image Converter, Image Compressor, Image Editor, EXIF Inspector & Stripper, ID & Image Obfuscator, Local OCR, Background & Chroma Key Remover
- **GIF (8):** Player & Inspector, Reverser, Speed, Editor/Masks/FX, Palette Optimizer & Quantizer, Frame Splitter & Boomerang, GIF to Sprite Sheet, Utility GIF Creator
- **PDF (9):** Merge, Split, Rotate, Compress, Watermark & Page Numbers, Image Extractor, Images to PDF, Unlocker, PDF Sign & Image Stamp
- **Archives (2):** Archive Inspector & Extractor (`.zip`, `.tar`, `.tar.gz`, `.gz`, `.7z`), Archive Creator (`.zip`, `.7z`, `.tar`, `.tar.gz`)
- **Video & Audio (4):** Video Format Converter, Video Crop & Social Resizer, Video Trimmer & Size Compressor, Audio Extractor & Converter

---

## Technologies Used

### Core Engines & WebAssembly
- **Rust Workspace (`crates/`):** 11 pure-Rust core libraries (`ogun-crypto`, `ogun-gif`, `ogun-img`, `ogun-pdf`, `ogun-archive`, `ogun-text`, `ogun-calc`, `ogun-barcode`, `ogun-doc`, `ogun-media-core`, `ogun-common`) shared between the native CLI (`ogun-cli`) and WebAssembly.
- **8 Domain-Split WASM Packs (`crates/ogun-wasm-*`):** Compiled via `wasm-pack` (`--target web`) and size-optimized with Binaryen `wasm-opt -Oz`, executed off the main thread in dedicated Web Workers.

### Web UI & Offline Runtime
- **Frontend:** React 19, TypeScript, Vite 6, React Router 7, Tailwind CSS 4, Tabler & Lucide icons, `@fontsource/inter` & `@fontsource/jetbrains-mono`.
- **PWA & Caching:** `vite-plugin-pwa` + Workbox (`CacheFirst` runtime caching for WASM packs and self-hosted assets) with an offline pack manager at `/offline`.
- **Accessibility:** WCAG 2.1 AA/AAA color tokens across Light & Dark themes, keyboard-accessible controls, skip navigation, and `aria` semantics.

### Cross-Platform Mobile & Desktop Shells
- **Capacitor 7 (`@capacitor/core`, `@capacitor/android`, `@capacitor/ios`):** Packages the offline web bundle for Android and iOS using native plugins for filesystem, sharing, clipboard, and haptics.
- **Desktop (`@capawesome/capacitor-electron`, Electron, `electron-builder`):** Wraps the exact same Capacitor offline build into Linux (`.AppImage`, `.deb`) and Windows (NSIS installer & portable `.exe`) desktop apps with a hardened sandbox and WASM-compatible CSP.

### Media, Codecs, OCR, AI, PDF & Format Libraries
- **Video & Audio:** [`@ffmpeg/ffmpeg`](https://github.com/ffmpegwasm/ffmpeg.wasm) + `@ffmpeg/core` (single-threaded FFmpeg WASM, zero COOP/COEP headers required) plus a sandboxed Electron native FFmpeg IPC bridge unlocking H.265, VP9, and AV1 on desktop.
- **Image Codecs:** [`heic-to`](https://github.com/hoppergee/heic-to) (HEIC/HEIF decoding) and [`@jsquash`](https://github.com/jamsinclair/jSquash) Squoosh WASM encoders (`@jsquash/avif`, `@jsquash/jxl`, `@jsquash/jpeg` MozJPEG, `@jsquash/oxipng`).
- **Local AI & OCR:** [`@imgly/background-removal`](https://github.com/imgly/background-removal-js) (on-device ONNX Runtime Web ISNet neural subject segmentation) and [`tesseract.js`](https://github.com/naptha/tesseract.js) + `@tesseract.js-data/{eng,spa,fra,deu,por}`.
- **PDF Rendering:** [`pdfjs-dist`](https://mozilla.github.io/pdf.js/) (live local page rendering for PDF Sign & Image Stamp).
- **Code, SVG & Academic Formats:** Prettier, `sql-formatter`, SVGO, and `@citation-js/core` + `@citation-js/plugin-csl`.

---

## Self-Hosting with Docker

Run your own private, air-gapped instance of ogun (with bundled Rust WASM, FFmpeg WASM, and all 5 Tesseract OCR packs) in seconds:

```bash
# Quick start with Docker Compose
docker compose up -d

# Or pull directly from GitHub Container Registry
docker run -d --name ogun -p 8080:8080 --restart unless-stopped ghcr.io/facundoq/ogun:latest
```

Then open `http://localhost:8080` (health check at `/healthz`).

### Build, Quality & Testing
- **Tooling:** Cargo, `just`, `pnpm` workspaces, GitHub Actions CI/CD (Pages, Android, Linux/Windows Desktop, iOS, and multi-target CLI releases).
- **Testing:** `cargo test --workspace`, Vitest + React Testing Library, and Playwright end-to-end tests running in headless Chrome (including real `ffprobe`-verified FFmpeg WASM conversions).

---

## Development & Building

```bash
# Build all 8 Rust WASM packs + lightweight Web PWA
just build-web

# Start local dev server
just dev

# Build full offline bundle (with FFmpeg WASM + all 5 Tesseract OCR language packs)
just build-web-offline

# Sync Capacitor shells (automatically uses the full offline bundle)
just cap-sync-android
just cap-sync-ios
just cap-sync-desktop

# Package Linux or Windows desktop apps
just pack-desktop-linux
just pack-desktop-win

# Build the native Rust CLI
just build-cli

# Run Rust, TypeScript, and Vitest test suites
just test
```

---

## License

Open-source under the terms in [LICENSE](LICENSE).
