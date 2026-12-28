# Ogun Tools — Technical Architecture & Development

> Back to [README.md](README.md) · Full tool catalog: [tools.md](tools.md)

This document covers Ogun Tools' architecture, packaging, offline asset strategy, self-hosting, testing, and build instructions.

---

## Platform Architecture & Packaging

| Platform | Packaging / Distribution | Offline Media, OCR & AI Assets |
| :--- | :--- | :--- |
| **Web (PWA)** | Hosted at [ogun.download](https://ogun.download) — installs as a PWA with Web Share Target support | **Self-hosted & cached locally:** Rust WASM packs, FFmpeg WASM core, and Tesseract OCR language packs (`eng`, `spa`, `fra`, `deu`, `por`) are served from the same origin (zero third-party CDNs) and cached via Workbox |
| **Docker (Self-Hosted)** | Official `Dockerfile` + `docker-compose.yml` (`ghcr.io/facundoq/ogun:latest`, `linux/amd64` & `linux/arm64`) | **Fully bundled offline:** air-gapped Nginx static image with bundled Rust WASM, FFmpeg WASM, and all 5 Tesseract OCR packs |
| **Android** | Capacitor 7 APK / AAB (`com.facundoq.ogun`, GitHub Releases) with Share Sheet & Open-With intents and `android.permission.INTERNET` explicitly removed (`tools:node="remove"`) | **Fully bundled offline:** ships all 8 Rust WASM packs, FFmpeg WASM core, and all 5 Tesseract OCR language packs |
| **iOS** | Capacitor 7 iOS app (`apps/web/ios`, unsigned `.ipa` in CI) | **Fully bundled offline:** ships all 8 Rust WASM packs, FFmpeg WASM core, and all 5 Tesseract OCR language packs |
| **Linux Desktop** | Capacitor + `@capawesome/capacitor-electron` (`.AppImage`, `.deb` & `.flatpak`, sandboxed without `--share=network` and enforced in CI via `flatpak info --show-metadata`) | **Native FFmpeg bridge + bundled offline:** automatically uses native multi-threaded FFmpeg (unlocking H.265/VP9/AV1) when available, with bundled FFmpeg WASM and Tesseract fallback |
| **Windows Desktop** | Capacitor + `@capawesome/capacitor-electron` (NSIS installer & portable `.exe`) | **Native FFmpeg bridge + bundled offline:** automatically uses native multi-threaded FFmpeg (H.265/VP9/AV1) when available, with bundled FFmpeg WASM and Tesseract fallback |
| **macOS Desktop** | Capacitor + `@capawesome/capacitor-electron` (`.dmg` & `.zip`) | **Native FFmpeg bridge + bundled offline:** automatically uses native multi-threaded FFmpeg (H.265/VP9/AV1) when available, with bundled FFmpeg WASM and Tesseract fallback |
| **Command Line (`ogun`)** | Native Rust binaries for Linux (`x86_64`, `aarch64`), macOS (`x86_64`, `aarch64`), and Windows (`x86_64`) | Uses system `ffmpeg` and `tesseract` when invoking `ogun video`, `ogun audio`, or `ogun ocr`; all other domains are compiled natively into the single binary |

---

## Final App Size Breakdown (`v0.4.31`)

### Release Artifacts by Platform

Measured directly from the published `v0.4.31` GitHub Release assets and local `apps/web/dist/` build:

| Platform / Artifact | Size | Notes |
| :--- | ---: | :--- |
| **Web (PWA) — initial precache** | **1.07 MiB** raw (`0.57 MiB` gzip) | 24 core shell files; remaining packs load on demand & cache locally |
| **Web (PWA) — full offline bundle** | **170.00 MiB** raw (`74.32 MiB` gzip) | 295 files including AI model, FFmpeg, OCR, image codecs & 8 Rust WASM packs |
| **Android APK** (`ogun-android-0.4.31.apk`) | **77.2 MiB** | Uses OS WebView + full bundled offline asset set |
| **Android AAB** (`ogun-android-0.4.31.aab`) | **77.0 MiB** | Google Play release bundle |
| **iOS IPA** (`ogun-ios-unsigned-0.4.31.ipa`) | **75.3 MiB** | Uses OS WKWebView + full bundled offline asset set |
| **Windows Portable** (`ogun-desktop-windows-x64-portable.exe`) | **154.9 MiB** | Bundled Electron (Chromium + Node.js) + full offline assets |
| **Windows Setup** (`ogun-desktop-windows-x64-setup.exe`) | **169.5 MiB** | NSIS installer |
| **Linux `.deb`** (`ogun-desktop-linux-amd64.deb`) | **160.6 MiB** | Debian/Ubuntu package |
| **Linux AppImage** (`ogun-desktop-linux-x86_64.AppImage`) | **198.1 MiB** | Self-contained portable binary |
| **macOS `.dmg`** (`ogun-desktop-macos-arm64.dmg`) | **192.5 MiB** | Apple Silicon disk image |
| **CLI — macOS `aarch64`** (`.tar.gz`) | **8.5 MiB** | Native Rust binary (uses system `ffmpeg`/`tesseract` if invoked) |
| **CLI — Windows `x86_64`** (`.zip`) | **8.7 MiB** | Native Rust binary |
| **CLI — macOS `x86_64`** (`.tar.gz`) | **8.9 MiB** | Native Rust binary |
| **CLI — Linux `x86_64` / `aarch64`** (`.tar.gz`) | **9.3 MiB** | Native Rust binary |

> Mobile packages (~75–77 MiB) match the compressed offline web bundle because they reuse the OS WebView. Desktop packages (~155–198 MiB) add ~80–120 MiB for the bundled Electron (Chromium + Node.js) runtime.

> **Update (post AI background-removal engine removal + Document/Spreadsheet/Presentation Viewers, 99 tools):** Removing `@imgly/background-removal`, `onnxruntime-web`, and `dist/ai-bg/` reduced the local offline web bundle (`apps/web/dist/`) from **170.00 MiB raw / 74.32 MiB gzip** (`v0.4.31`) down to **~94 MiB raw / ~37 MiB gzip** — cutting expected Android APK/AAB size from ~77 MiB to ~39 MiB. Dedicated offline viewers add **Document Viewer** (`/doc-viewer`: `docx-preview`, `jszip`, `marked`, `rtf-to-html-converter`, custom ODT/EPUB/MHTML readers), **Spreadsheet Viewer** (`/sheet-viewer`: Rust `calamine` multi-sheet inspector + DIF/SYLK/HTML tables), and **Presentation Viewer** (`/slides-viewer`: `pptxtojson` + ODP/Markdown/HTML decks) with strict `DOMPurify` + offline image/CSS sanitization.

### Offline Web Bundle Breakdown (`apps/web/dist/`, 295 files)

| Component | Files | Raw | Gzip | Share (Gzip) |
| :--- | ---: | ---: | ---: | ---: |
| **AI Background Removal (`isnet_quint8` + ORT WASM)** (`dist/ai-bg/`) | 18 | 53.63 MiB | 32.72 MiB | 44.0% |
| **FFmpeg WASM** (`dist/ffmpeg/`) | 2 | 30.75 MiB | 9.75 MiB | 13.1% |
| **Tesseract OCR Language Packs** (`eng`, `spa`, `por`, `deu`, `fra`) | 5 | 8.09 MiB | 8.08 MiB | 10.9% |
| **Rust WASM Packs** (`dist/wasm/`, 8 domains + JS glue) | 32 | 17.85 MiB | 6.02 MiB | 8.1% |
| **ONNX Runtime Web Bundle** (`ort-wasm-simd-threaded.jsep` + `ort.*`) | 5 | 24.33 MiB | 5.80 MiB | 7.8% |
| **Next-Gen Image Codecs** (`@jsquash` AVIF/JXL/MozJPEG/OxiPNG + `heic-to`) | 23 | 15.97 MiB | 5.06 MiB | 6.8% |
| **Tesseract WASM Cores & Worker** (`dist/tesseract/`) | 4 | 11.27 MiB | 4.22 MiB | 5.7% |
| **Code Formatters** (Prettier worker) | 1 | 2.60 MiB | 0.75 MiB | 1.0% |
| **App Shell, React, Icons, Workers & 74 Tool Chunks** | 97 | 2.45 MiB | 0.69 MiB | 0.9% |
| **PDF Rendering** (`pdfjs-dist` worker + PDF Studio) | 4 | 1.72 MiB | 0.52 MiB | 0.7% |
| **HTML/PWA/SEO, Icons, Fonts, Chart.js, Citations & CSS** | 104 | 1.33 MiB | 0.72 MiB | 1.0% |
| **Total** | **295** | **170.00 MiB** | **74.32 MiB** | **100.0%** |

> **Key takeaway:** **81.5%** of the compressed offline bundle (`60.57 MiB` gzip) comes from the three bundled media/AI engines — AI background removal (`isnet_quint8` + ONNX Runtime Web, `38.52 MiB`), Tesseract OCR (`12.30 MiB`), and FFmpeg WASM (`9.75 MiB`). The core React UI, all 74 tool chunks, and all 8 Rust WASM packs together are ~**7.4 MiB** gzipped.

*Detail inside `dist/ai-bg/`: `/models/isnet_quint8` is `42.29 MiB` raw (11 chunks), `/onnxruntime-web/ort-wasm-simd-threaded.wasm` is `11.27 MiB` raw (3 chunks), and `/onnxruntime-web/ort-wasm-simd-threaded.mjs` is `0.02 MiB` raw (1 chunk).*

### Android APK / AAB Breakdown (`v0.4.31`)

Measured directly from the published `ogun-android-0.4.31.apk` (**77.21 MiB** on disk; `179.25 MiB` uncompressed) and `ogun-android-0.4.31.aab` (**77.02 MiB** on disk; `179.45 MiB` uncompressed — well under Google Play's 200 MB compressed base-module limit):

| Component | Files | Uncompressed | Compressed (APK) | Compressed (AAB) | Share |
| :--- | ---: | ---: | ---: | ---: | ---: |
| **AI Background Removal (`isnet_quint8` + ORT WASM)** | 18 | 53.63 MiB | 32.72 MiB | 32.72 MiB | 42.4% |
| **FFmpeg WASM core** | 2 | 30.75 MiB | 9.75 MiB | 9.75 MiB | 12.6% |
| **Tesseract OCR language packs (5 languages)** | 5 | 13.66 MiB | 8.08 MiB | 8.08 MiB | 10.5% |
| **ONNX Runtime Web (`ort-wasm-simd-threaded.jsep`)** | 1 | 22.81 MiB | 5.38 MiB | 5.38 MiB | 7.0% |
| **Rust WASM packs (8 domains, `wasm-opt -Oz`)** | 32 | 13.17 MiB | 5.18 MiB | 5.18 MiB | 6.7% |
| **Image codecs (`@jsquash` AVIF/JXL/MozJPEG/OxiPNG + `heic-to`)** | 23 | 15.97 MiB | 5.06 MiB | 5.06 MiB | 6.6% |
| **Tesseract OCR WASM cores & worker** | 4 | 11.27 MiB | 4.22 MiB | 4.22 MiB | 5.5% |
| **App JS/CSS, Prettier, `pdfjs`, Chart.js, citations & 74 tool chunks** | 109 | 8.76 MiB | 2.46 MiB | 2.46 MiB | 3.2% |
| **Android DEX bytecode (Capacitor + AndroidX + Java)** | 2 | 6.92 MiB | 2.41 MiB | 2.41 MiB | 3.1% |
| **Android resources (`res/`, splash screens, launcher icons)** | 381 | 1.22 MiB | 1.13 MiB | 0.90 MiB | 1.5% |
| **HTML/PWA/SEO, icons, fonts & Capacitor config** | 108 | 0.93 MiB | 0.64 MiB | 0.63 MiB | 0.8% |
| **Manifest & `META-INF/` signing** | 56 | 0.18 MiB | 0.07 MiB | 0.09 MiB | 0.1% |
| **Native JNI libraries (`lib/`)** | 0 | 0.00 MiB | 0.00 MiB | 0.00 MiB | 0.0% |
| **Total (archive payload)** | **741** | **179.25 MiB** | **77.11 MiB** | **76.89 MiB** | **100%** |

- **Zero native JNI/ABI overhead:** `95.3%` (`73.5 MiB`) is the bundled offline web payload (`assets/public/`). With zero `lib/*.so` binaries, ARM64/ARM32/x86_64 devices all share the same ~77 MiB package.
- **Minimal Android shell overhead (`3.6 MiB` / `4.7%`):** Capacitor + AndroidX DEX bytecode (`2.41 MiB`, currently unminified with `minifyEnabled false`) plus launcher/splash resources (`1.13 MiB` in APK; Google Play strips unused densities from the AAB).
- **Size-reduction levers** (if needed later): deduplicating `ort-wasm-simd-threaded.jsep-*.wasm` (`-5.4 MiB`), keeping a single Tesseract WASM core variant (`-2.8 MiB`), enabling R8 (`minifyEnabled true`, `~-1.5 MiB`), or splitting out the `isnet_quint8` model (`-32.7 MiB`, at the cost of self-contained offline AI background removal).

### Rust WASM Packs (`dist/wasm/`)

*Note: Local unoptimized sizes are shown below; CI runs `wasm-opt -Oz`, bringing the 8 packs + JS glue down to **13.17 MiB** raw / **5.18 MiB** compressed in the published Android APK/AAB.*

| Pack | Raw (KiB) | Gzip (KiB) |
| :--- | ---: | ---: |
| `ogun_wasm_text_bg.wasm` | 4,905.0 | 1,606.6 |
| `ogun_wasm_util_bg.wasm` | 4,285.8 | 1,349.4 |
| `ogun_wasm_doc_bg.wasm` | 3,253.4 | 1,211.5 |
| `ogun_wasm_pdf_bg.wasm` | 1,359.2 | 471.5 |
| `ogun_wasm_gif_bg.wasm` | 1,275.6 | 438.3 |
| `ogun_wasm_img_bg.wasm` | 1,229.0 | 425.0 |
| `ogun_wasm_crypto_bg.wasm` | 978.0 | 347.7 |
| `ogun_wasm_archive_bg.wasm` | 767.4 | 264.2 |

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
- **Desktop (`@capawesome/capacitor-electron`, Electron, `electron-builder`):** Wraps the exact same Capacitor offline build into Linux (`.AppImage`, `.deb`, and offline-sandboxed `.flatpak` without `--share=network`), Windows (NSIS installer & portable `.exe`), and macOS (`.dmg`, `.zip`) desktop apps with a hardened sandbox, live FFmpeg progress/ETA streaming over IPC, and a WASM-compatible CSP.

### Media, Codecs, OCR, AI, PDF & Format Libraries
- **Video & Audio:** [`@ffmpeg/ffmpeg`](https://github.com/ffmpegwasm/ffmpeg.wasm) + `@ffmpeg/core` (single-threaded FFmpeg WASM, zero COOP/COEP headers required), `mediabunny` (WebCodecs fallback for AV1 decoding & frame preview), and a sandboxed Electron native FFmpeg IPC bridge unlocking H.265, VP9, and AV1 on desktop.
- **Image Codecs:** [`heic-to`](https://github.com/hoppergee/heic-to) (HEIC/HEIF decoding) and [`@jsquash`](https://github.com/jamsinclair/jSquash) Squoosh WASM encoders (`@jsquash/avif`, `@jsquash/jxl`, `@jsquash/jpeg` MozJPEG, `@jsquash/oxipng`).
- **Local OCR:** [`tesseract.js`](https://github.com/naptha/tesseract.js) + `@tesseract.js-data/{eng,spa,fra,deu,por}` *(the former `@imgly/background-removal` / ONNX `isnet_quint8` engine was removed to cut ~38.5 MiB gzip from offline builds; `/bg-remove` runs instant Rust WASM Chroma Key)*.
- **PDF Rendering:** [`pdfjs-dist`](https://mozilla.github.io/pdf.js/) (live local page rendering, text selection/search, and text extraction for PDF Viewer, PDF Sign & Image Stamp, and PDF Diff & Compare).
- **Charts, Code, SVG & Academic Formats:** Chart.js, Prettier, `sql-formatter`, SVGO, and `@citation-js/core` + `@citation-js/plugin-csl`.

---

## Tool Categories (96 Tools)

See **[tools.md](tools.md)** for the full Table of Contents, routes, descriptions, and CLI commands for all 96 tools:

- **Crypto & Security (9):** Hash & Checksum, UUID/ULID/NanoID, Password/Passphrase/PIN, JWT Inspector, Base64/Base58/Hex/URL, Local File Encryption (Age / AES-256-GCM / XChaCha20 / ChaCha20 / OpenSSL), SSH Ed25519 Keygen, TOTP/2FA Generator & `otpauth://` Tester, X.509/TLS Certificate & PEM Inspector
- **Text & Code (12):** Code & Data Formatter, Word/Char Counter, Case Converter, Diff Checker, Regex Tester & AST Explainer, Cron Parser, Line Sorter/Deduplicator, Find & Replace, URL Slugger, Accent Stripper, Lorem & Mock JSON, CSV → Markdown Table
- **Math (5):** Scientific Calculator, Unit Converter, Statistical Toolbox, Compound Interest Calculator, Loan/Mortgage & Amortization Calculator
- **Network (2):** CIDR & Subnet Calculator, URL Parser / Punycode Homograph / HTML Entities / HTTP Status / User-Agent Inspector
- **Software Development (5):** Programmer & Bitwise Calculator, Unix Chmod Calculator, QR & Barcode Generator, Hex Viewer / Strings / Magic-Byte Inspector, JSON to Typed Code Generator
- **Time (3):** Date Difference Calculator, Unix Timestamp Converter, World Clock & Timezones
- **Everyday (3):** QR & Barcode Scanner, Bill & Tip Splitter, Pomodoro Focus Timer
- **Design & Color (7):** WCAG Contrast Checker, Aspect Ratio & DPI/PPI, Color & OKLCH Converter, Image Palette Extractor, Favicon Pack Generator, SVG Optimizer (SVGO), CSS Gradient/Shadow/Glass Generator
- **Docs & Data (6):** CSV/JSON/YAML/TOML/XML/XLSX Converter, BibTeX Cleaner & Validator, Citation Converter (APA/Chicago/IEEE/MLA/RIS/CSL), Document Converter (MD/HTML/DOCX/PDF), Live Markdown Editor & Preview, JSON/CSV/XLSX Explorer & JSONPath Query
- **Images (11):** Pixel Image Editor & Drawing, Image Converter, Image Compressor, Image Editor, EXIF Inspector & Stripper, ID & Image Obfuscator, Local OCR, Background & Chroma Key Remover, Image Visual Compare & Pixel Diff, Photo Collage & Scrolling Stitcher, Image Steganography (LSB Secret Hider)
- **GIF (8):** Player & Inspector, Reverser, Speed, Editor/Masks/FX, Palette Optimizer & Quantizer, Frame Splitter & Boomerang, GIF to Sprite Sheet, Utility GIF Creator
- **PDF (16):** PDF Viewer, Merge, Split, Rotate, Compress, Watermark & Page Numbers, Image Extractor, PDF to Images, Page Organizer, Text Extractor & Searchable OCR PDF, Metadata Inspector & Stripper, Crop & N-Up Layout, Images to PDF, Unlocker, PDF Sign & Image Stamp, PDF Diff & Compare
- **Archives (2):** Archive Inspector & Extractor (`.zip`, `.tar`, `.tar.gz`, `.gz`, `.7z`), Archive Creator (`.zip`, `.7z`, `.tar`, `.tar.gz`)
- **Video & Audio (7):** Video Format Converter, Video Crop & Social Resizer, Video Trimmer & Size Compressor, Audio Extractor & Converter, Audio Trimmer/Merger/Speed/Normalizer, Video Frame Extractor & Contact Sheet, Video Merger/Speed/Reverse/Rotate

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

- **Tooling:** Cargo, `just`, `pnpm` workspaces, GitHub Actions CI/CD (Pages, Android, Google Play Store, Linux/Windows/macOS Desktop, iOS, Docker, and multi-target CLI releases).
- **Testing:** `cargo test --workspace`, Vitest + React Testing Library, and Playwright end-to-end tests running in headless Chrome (including real `ffprobe`-verified FFmpeg WASM conversions).

### Automated Google Play Store Publishing

- **Automatic on `v*` tags:** The `publish-play-store` job in [`.github/workflows/release.yml`](.github/workflows/release.yml) verifies and uploads the signed `ogun-android-<version>.aab` (`com.facundoq.ogun`) to Google Play using `r0adkll/upload-google-play@v1`. If `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` is not yet set, it logs a warning and skips without blocking the GitHub Release.
- **Manual upload / promotion:** [`.github/workflows/play-store.yml`](.github/workflows/play-store.yml) downloads an already-signed release AAB by tag (preserving monotonic `versionCode`), verifies its SHA-256 checksum and `jarsigner` signature, and uploads it to any chosen track (`internal`, `alpha`, `beta`, `production`) and status (`draft`, `completed`, `inProgress`, `halted`).
- **Configuration & checklist:** Requires repository secret `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`; supports optional variables `PLAY_STORE_TRACK` (default `internal`), `PLAY_STORE_STATUS` (default `draft`), and `PLAY_STORE_CHANGES_NOT_SENT_FOR_REVIEW` (default `false`). Full setup instructions live in [docs/play-store-release.md](docs/play-store-release.md).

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
just pack-desktop-flatpak
just pack-desktop-win
just pack-desktop-mac

# Install and run the Linux Flatpak bundle (zero runtime network access; uses org.freedesktop.Platform//24.08)
flatpak install --user ogun-desktop-linux-x86_64.flatpak
flatpak run com.facundoq.ogun

# Build the native Rust CLI
just build-cli

# Run Rust, TypeScript, and Vitest test suites
just test
```
