# Ogun Tools — Technical Architecture & Development

> Back to [README.md](README.md) · Full tool catalog: [tools.md](tools.md)

This document covers Ogun Tools' architecture, packaging, offline asset strategy, self-hosting, testing, and build instructions.

---

## Platform Architecture & Packaging

| Platform | Packaging / Distribution | Offline Media, OCR & AI Assets |
| :--- | :--- | :--- |
| **Web (PWA)** | Hosted at [ogun.download](https://ogun.download) — installs as a PWA with Web Share Target support | **Self-hosted & cached locally:** Rust WASM packs, FFmpeg WASM core, Tesseract OCR language packs (`eng`, `spa`, `fra`, `deu`, `por`), and the `isnet_quint8` ONNX background-removal model are served from the same origin (zero third-party CDNs) and cached via Workbox |
| **Docker (Self-Hosted)** | Official `Dockerfile` + `docker-compose.yml` (`ghcr.io/facundoq/ogun:latest`, `linux/amd64` & `linux/arm64`) | **Fully bundled offline:** air-gapped Nginx static image with bundled Rust WASM, FFmpeg WASM, all 5 Tesseract OCR packs, and the AI background-removal model |
| **Android** | Capacitor 7 APK / AAB (`com.facundoq.ogun`, GitHub Releases) with Share Sheet & Open-With intents and `android.permission.INTERNET` explicitly removed (`tools:node="remove"`) | **Fully bundled offline:** ships all 8 Rust WASM packs, FFmpeg WASM core, all 5 Tesseract OCR language packs, and the AI background-removal model |
| **iOS** | Capacitor 7 iOS app (`apps/web/ios`, unsigned `.ipa` in CI) | **Fully bundled offline:** ships all 8 Rust WASM packs, FFmpeg WASM core, all 5 Tesseract OCR language packs, and the AI background-removal model |
| **Linux Desktop** | Capacitor + `@capawesome/capacitor-electron` (`.AppImage` & `.deb`) | **Native FFmpeg bridge + bundled offline:** automatically uses native multi-threaded FFmpeg (unlocking H.265/VP9/AV1) when available, with bundled FFmpeg WASM, Tesseract, and AI background-removal fallback |
| **Windows Desktop** | Capacitor + `@capawesome/capacitor-electron` (NSIS installer & portable `.exe`) | **Native FFmpeg bridge + bundled offline:** automatically uses native multi-threaded FFmpeg (H.265/VP9/AV1) when available, with bundled FFmpeg WASM, Tesseract, and AI background-removal fallback |
| **macOS Desktop** | Capacitor + `@capawesome/capacitor-electron` (`.dmg` & `.zip`) | **Native FFmpeg bridge + bundled offline:** automatically uses native multi-threaded FFmpeg (H.265/VP9/AV1) when available, with bundled FFmpeg WASM, Tesseract, and AI background-removal fallback |
| **Command Line (`ogun`)** | Native Rust binaries for Linux (`x86_64`, `aarch64`), macOS (`x86_64`, `aarch64`), and Windows (`x86_64`) | Uses system `ffmpeg` and `tesseract` when invoking `ogun video`, `ogun audio`, or `ogun ocr`; all other domains are compiled natively into the single binary |

---

## Technologies Used

### Core Engines & WebAssembly
- **Rust Workspace (`crates/`):** 11 pure-Rust core libraries (`ogun-crypto`, `ogun-gif`, `ogun-img`, `ogun-pdf`, `ogun-archive`, `ogun-text`, `ogun-calc`, `ogun-barcode`, `ogun-doc`, `ogun-media-core`, `ogun-common`) shared between the native CLI (`ogun-cli`) and WebAssembly.
- **8 Domain-Split WASM Packs (`crates/ogun-wasm-*`):** Compiled via `wasm-pack` (`--target web`) and size-optimized with Binaryen `wasm-opt -Oz`, executed off the main thread in dedicated Web Workers.

### Web UI & Offline Runtime
- **Frontend:** React 19, TypeScript, Vite 6, React Router 7, Tailwind CSS 4, Tabler & Lucide icons, `@fontsource/inter` & `@fontsource/jetbrains-mono`.
- **PWA & Caching:** `vite-plugin-pwa` + Workbox (`CacheFirst` runtime caching for WASM packs and self-hosted assets) with an offline pack manager at `/offline`.
- **Security & Privacy:** Strict Content Security Policy (`connect-src 'self' blob: data:;`), zero third-party runtime CDNs, and `android.permission.INTERNET` stripped from the Android manifest and enforced in CI via `aapt2`.
- **Accessibility:** WCAG 2.1 AA/AAA color tokens across Light & Dark themes, keyboard-accessible controls, skip navigation, and `aria` semantics.

### Cross-Platform Mobile & Desktop Shells
- **Capacitor 7 (`@capacitor/core`, `@capacitor/android`, `@capacitor/ios`):** Packages the offline web bundle for Android and iOS using native plugins for filesystem, sharing, clipboard, and haptics.
- **Desktop (`@capawesome/capacitor-electron`, Electron, `electron-builder`):** Wraps the exact same Capacitor offline build into Linux (`.AppImage`, `.deb`), Windows (NSIS installer & portable `.exe`), and macOS (`.dmg`, `.zip`) desktop apps with a hardened sandbox, live FFmpeg progress/ETA streaming over IPC, and a WASM-compatible CSP.

### Media, Codecs, OCR, AI, PDF & Format Libraries
- **Video & Audio:** [`@ffmpeg/ffmpeg`](https://github.com/ffmpegwasm/ffmpeg.wasm) + `@ffmpeg/core` (single-threaded FFmpeg WASM, zero COOP/COEP headers required), `mediabunny` (WebCodecs fallback for AV1 decoding & frame preview), and a sandboxed Electron native FFmpeg IPC bridge unlocking H.265, VP9, and AV1 on desktop.
- **Image Codecs:** [`heic-to`](https://github.com/hoppergee/heic-to) (HEIC/HEIF decoding) and [`@jsquash`](https://github.com/jamsinclair/jSquash) Squoosh WASM encoders (`@jsquash/avif`, `@jsquash/jxl`, `@jsquash/jpeg` MozJPEG, `@jsquash/oxipng`).
- **Local AI & OCR:** [`@imgly/background-removal`](https://github.com/imgly/background-removal-js) (on-device ONNX Runtime Web `isnet_quint8` subject segmentation, SHA-256-verified and self-hosted via `apps/web/scripts/prepare-ai-bg-assets.mjs`) and [`tesseract.js`](https://github.com/naptha/tesseract.js) + `@tesseract.js-data/{eng,spa,fra,deu,por}`.
- **PDF Rendering:** [`pdfjs-dist`](https://mozilla.github.io/pdf.js/) (live local page rendering for PDF Sign & Image Stamp).
- **Charts, Code, SVG & Academic Formats:** Chart.js, Prettier, `sql-formatter`, SVGO, and `@citation-js/core` + `@citation-js/plugin-csl`.

---

## Tool Categories (74 Tools)

See **[tools.md](tools.md)** for the full Table of Contents, routes, descriptions, and CLI commands for all 74 tools:

- **Crypto & Security (7):** Hash & Checksum, UUID/ULID/NanoID, Password/Passphrase/PIN, JWT Inspector, Base64/Base58/Hex/URL, Local File Encryption (Age / AES-256-GCM / XChaCha20 / ChaCha20 / OpenSSL), SSH Ed25519 Keygen
- **Text & Code (12):** Code & Data Formatter, Word/Char Counter, Case Converter, Diff Checker, Regex Tester & AST Explainer, Cron Parser, Line Sorter/Deduplicator, Find & Replace, URL Slugger, Accent Stripper, Lorem & Mock JSON, CSV → Markdown Table
- **Math (4):** Scientific Calculator, Unit Converter, Statistical Toolbox, Compound Interest Calculator
- **Network (1):** CIDR & Subnet Calculator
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

## Self-Hosting with Docker

Run your own private, air-gapped instance of Ogun Tools in seconds:

```bash
# Quick start with Docker Compose
docker compose up -d

# Or pull directly from GitHub Container Registry
docker run -d --name ogun -p 8080:8080 --restart unless-stopped ghcr.io/facundoq/ogun:latest
```

Then open `http://localhost:8080` (health check at `/healthz`).

---

## Build, Quality & Testing

- **Tooling:** Cargo, `just`, `pnpm` workspaces, GitHub Actions CI/CD (Pages, Android, Linux/Windows/macOS Desktop, iOS, Docker, and multi-target CLI releases).
- **Testing:** `cargo test --workspace`, Vitest + React Testing Library, and Playwright end-to-end tests running in headless Chrome (including real `ffprobe`-verified FFmpeg WASM conversions).

---

## Development & Building

```bash
# Build all 8 Rust WASM packs + Web PWA
just build-web

# Start local dev server
just dev

# Build full offline bundle (with FFmpeg WASM, Tesseract OCR, and AI background removal assets)
just build-web-offline

# Sync Capacitor shells (automatically uses the full offline bundle)
just cap-sync-android
just cap-sync-ios
just cap-sync-desktop

# Package Linux, Windows, or macOS desktop apps
just pack-desktop-linux
just pack-desktop-win
just pack-desktop-mac

# Build the native Rust CLI
just build-cli

# Run Rust, TypeScript, and Vitest test suites
just test
```
