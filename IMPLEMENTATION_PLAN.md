# 📋 Ogun — Detailed Implementation Plan

> Step-by-step execution roadmap for building **Ogun** using the hybrid **Rust Core & CLI** + **React + Vite + Tailwind CSS PWA + Capacitor** architecture defined in [ARCHITECTURE.md](./ARCHITECTURE.md).
>
> Reference docs: [README.md](./README.md) (complete utility catalog) · [RUST_VS_TYPESCRIPT.md](./RUST_VS_TYPESCRIPT.md) (crate & package compatibility matrix) · [ARCHITECTURE.md](./ARCHITECTURE.md) (system design & UI style guidelines).

---

## 🎯 1. Execution Strategy & Definition of Done

### Vertical-Slice-First Approach
Rather than building all Rust crates before touching the UI (or building mock UIs without a real engine), **Phase 0** builds a complete end-to-end vertical slice across **2 contrasting pilot domains** (`ogun-crypto` for fast text/binary compute + `ogun-gif` for heavy visual/media compute). Once the full pipeline (`Rust core → CLI + WASM → Web Worker → <ToolShell /> UI → PWA offline cache → Capacitor iOS/Android sync`) is verified and green, Phases 1–3 scale rapidly across the entire catalog in parallelizable domain tracks.

### Mandatory "Definition of Done" (Per Tool)
Every tool implemented in Phases 0–3 must satisfy **all** items below before being marked complete:

- [ ] **Pure-Rust Core** (or documented Engine Router exception) with zero `std::fs`/DOM coupling and `cargo check --target wasm32-unknown-unknown` passing.
- [ ] **Automated Core Tests** including unit tests + byte/golden fixture verification in `crates/ogun-*/tests/`.
- [ ] **CLI Command** wired into `crates/ogun-cli` with `--help`, stdin/stdout support (where applicable), `--json` metadata output, and `assert_cmd` integration test.
- [ ] **WASM Binding & Worker Method** exposed via `crates/ogun-wasm-*` and `apps/web/src/workers/`, using zero-copy `Transferable` `ArrayBuffer`s + progress & cancellation hooks.
- [ ] **Consistent UI** built strictly inside `<ToolShell />` using semantic tokens (`tokens.css`) and shared primitives (`src/components/ui/`)—zero hardcoded colors or bespoke controls.
- [ ] **Tool Registry & CLI Parity** registered in `apps/web/src/registry/` with search keywords, accepted MIME types, and a live `cliTemplate(options)` copyable command.
- [ ] **Mobile & Offline Verified** tested at mobile viewport (`390×844`), dark + light themes, keyboard navigation, and offline mode after caching.

---

## 🧰 2. Environment & Toolchain Prerequisites

### Current Machine Audit & Required Installations
Based on the local environment check:

| Tool | Current Status | Action Needed |
| :--- | :--- | :--- |
| `rustc` / `cargo` / `rustup` | ✅ `rustc 1.98.1`, `rustup 1.29.0` | Add WASM target: `rustup target add wasm32-unknown-unknown` |
| `node` / `npm` / `npx` | ✅ `node v26.0.0`, `npm 11.13.0` | Ready |
| `pnpm` | ❌ Not installed | `corepack enable && corepack prepare pnpm@latest --activate` (or `npm i -g pnpm`) |
| `wasm-pack` | ❌ Not installed | `cargo install wasm-pack` |
| `wasm-opt` (Binaryen) | ❌ Not installed | Install `binaryen` via OS package manager or `cargo install wasm-opt` |
| `just` | ❌ Not installed | `cargo install just` |
| Mobile SDKs *(Phase 0.7 / Phase 3)* | Optional until device test | Android Studio (JDK 21 + Android SDK) for Android; macOS + Xcode for iOS |

### Repository Prep
- Update [`.gitignore`](./.gitignore) to ignore Rust build artifacts (`target/`), generated WASM outputs (`packages/wasm/`), and Capacitor native build directories (`apps/web/android/app/build/`, `apps/web/android/.gradle/`, `apps/web/ios/App/Pods/`, `apps/web/ios/App/build/`).

---

## 🚀 Phase 0 — Monorepo Foundation, Design System & Vertical Slice

**Goal:** Prove the entire cross-platform stack end-to-end with 2 pilot domains (`ogun-crypto` + `ogun-gif`), the complete UI design system, PWA offline caching, and Capacitor sync.

### Milestone 0.1 — Workspace, Build Pipeline & CI Skeleton
- [x] Create root `Cargo.toml` workspace with shared `[workspace.dependencies]`, `[profile.release]` (`opt-level = 3`, LTO), and `[profile.wasm-release]` (`opt-level = "z"`, `lto = true`, `codegen-units = 1`, `panic = "abort"`, `strip = true`).
- [x] Create root `package.json` + `pnpm-workspace.yaml` (`apps/*`, `packages/*`).
- [x] Create root `justfile` with standardized recipes:
  - `just check-wasm` (ensures every pure-Rust core crate compiles to `wasm32-unknown-unknown`)
  - `just build-wasm <domain>` / `just build-wasm-all` (`wasm-pack build --target web` + `wasm-opt -Oz` → `packages/wasm/<domain>`)
  - `just build-cli` (`cargo build --release -p ogun-cli`)
  - `just dev` (starts Vite dev server)
  - `just test` (Rust tests + CLI tests + Vitest)
  - `just cap-sync` (`build-web` + `npx cap sync`)
- [x] Update `.gitignore` with Rust, WASM, and Capacitor entries.
- [x] Add `.github/workflows/ci.yml` running `cargo fmt --check`, `cargo clippy`, `cargo test`, `cargo check --target wasm32-unknown-unknown`, WASM build + size check, and frontend typecheck/Vitest.

### Milestone 0.2 — Shared Core Contract (`crates/ogun-common`)
- [x] Create `crates/ogun-common` with zero C dependencies:
  - `OgunError` enum (`InvalidInput`, `UnsupportedFormat`, `Cancelled`, `Processing`, `Io`) implementing `thiserror::Error` + `serde::Serialize`.
  - `Progress` struct (`current`, `total`, `stage`) and `ProgressSink` trait (`fn report(&mut self, p: Progress) -> bool`), plus `NoopProgress` and closure adapter `FnProgress`.
  - Shared `ToolOutput<T>` / `BinaryOutput` structs (`bytes`, `mime_type`, `suggested_ext`, `stats`).
  - Unit tests verifying cancellation flow and error serialization.

### Milestone 0.3 — Pilot Core Crates (`ogun-crypto` MVP & `ogun-gif` MVP)
- [x] **`crates/ogun-crypto` (MVP):**
  - `hash`: Streaming `MD5`, `SHA-1`, `SHA-256`, `SHA-512`, `BLAKE3` via `impl Read` + `ProgressSink`.
  - `id`: Bulk `UUID v4`, `UUID v7`, `ULID` generation (`getrandom` with `js` feature on `wasm32`).
  - `password`: Cryptographically secure random passwords + character-class options + entropy calculation.
  - Unit tests with known NIST/BLAKE3 test vectors.
- [x] **`crates/ogun-gif` (MVP):**
  - `analyze`: Inspect GIF89a header, dimensions, file size, frame count, per-frame delays, average FPS, total duration, loop count, transparency flag, and global palette colors (`gif` crate).
  - `reverse`: Reverse all decoded/composited frames while preserving canvas disposal, delays, and loop count.
  - `speed`: Scale frame delays by multiplier or target FPS with min-delay clamping (GIF browser 10ms/20ms floor handling).
  - Programmatically generated test GIF fixtures + golden round-trip tests (frame count, pixel order, delay scaling).

### Milestone 0.4 — Native CLI Vertical Slice (`crates/ogun-cli`)
- [x] Set up `crates/ogun-cli` binary named `ogun` using `clap` (derive) + `indicatif` progress bar wired to `ogun_common::ProgressSink`.
- [x] Implement nested subcommands:
  - `ogun crypto hash <file|-> --algo blake3|sha256|sha512|sha1|md5 [--json]`
  - `ogun crypto uuid [--version 4|7] [--count N]` / `ogun crypto ulid [--count N]`
  - `ogun crypto password [--length 24] [--symbols] [--count N]`
  - `ogun gif info <file> [--json]`
  - `ogun gif reverse <input> -o <output>`
  - `ogun gif speed <input> --factor 2.0 -o <output>`
- [x] Write `assert_cmd` + `tempfile` integration tests covering stdin piping, file I/O, exit codes, and `--json` schema.

### Milestone 0.5 — Per-Domain WASM Wrappers (`ogun-wasm-crypto`, `ogun-wasm-gif`)
- [x] Create `crates/ogun-wasm-crypto` and `crates/ogun-wasm-gif` (`crate-type = ["cdylib", "rlib"]`) with `wasm-bindgen`, `serde-wasm-bindgen`, and `console_error_panic_hook` (dev feature).
- [x] Wire JS `onProgress(current, total, stage) -> boolean` callback into Rust `ProgressSink` for cooperative cancellation.
- [x] Verify `just build-wasm-all` generates typed `.d.ts` + optimized `.wasm` bundles under `packages/wasm/crypto` and `packages/wasm/gif`, staying within size budgets (< 250 KB / < 800 KB gzipped).

### Milestone 0.6 — React + Vite + Tailwind Design System, Worker Pool & PWA Shell (`apps/web`)
- [x] Scaffold `apps/web` with **React 19 + TypeScript (strict) + Vite + Tailwind CSS v4 + React Router + `vite-plugin-pwa`**.
- [x] Bundle offline fonts (`Inter` + `JetBrains Mono`) in `apps/web/public/fonts/` and implement `src/styles/tokens.css` implementing **all semantic tokens** from [ARCHITECTURE.md §5.1–5.2](./ARCHITECTURE.md#L279-L315) (Light / Dark / System mode persisted in `localStorage`).
- [x] Build the **12 Canonical Shared UI Primitives** in `apps/web/src/components/ui/`:
  1. `ToolShell` (header, `🔒 Local` badge, CLI command drawer, responsive 5/12 + 7/12 desktop split, sticky mobile bottom action bar)
  2. `FileDropzone` (drag-and-drop, file browse, `Ctrl+V` clipboard paste, file metadata chips)
  3. `TextWorkbench` (dual-pane/stacked monospace input/output with Paste, Clear, Copy, Download, tabular line/char counters)
  4. `OptionGroup` & `AdvancedAccordion`
  5. `SliderField` (slider + editable `tabular-nums` pill + reset)
  6. `SegmentedControl`
  7. `PreviewCanvas` (checkerboard/light/dark matte toggle, Before/After compare, Play/Pause & frame scrubber, `prefers-reduced-motion` support)
  8. `ResultStatBar` (`Before → After`, delta `%`, dimensions/frames/duration in `ms`)
  9. `ProgressOverlay` (determinate stage + `%` + Cancel button)
  10. `ActionBar` (primary accent CTA + Save / Share / Copy)
  11. `ErrorBanner` (typed `OgunError` mapping)
  12. `CommandPalette` (global `⌘K` / `Ctrl+K` + mobile search bar with fuzzy matching and recent tools)
- [x] Build **Typed Web Worker Pool** (`src/workers/workerPool.ts` + `crypto.worker.ts` + `gif.worker.ts`):
  - Lazy instantiation per domain, `Transferable` `ArrayBuffer` zero-copy messaging, `AbortSignal` cancellation (cooperative + hard worker terminate/respawn), and 2-minute idle teardown.
- [x] Build **Unified Engine Router** (`src/engines/`) and **Tool Registry** (`src/registry/`) + Home Dashboard (category chips, search, recent/pinned tools).
- [x] Configure `vite-plugin-pwa` (Workbox): precache app shell + fonts; `CacheFirst` runtime cache for `/wasm/*.wasm` chunks; offline status badge in global App Bar.

### Milestone 0.7 — Pilot Tool UIs & Capacitor Mobile Integration
- [x] Build the 4 pilot tool screens strictly via `<ToolShell />` + `cliTemplate`:
  - `apps/web/src/tools/crypto-hash/` (live text hash + file dropzone hash)
  - `apps/web/src/tools/crypto-id/` (UUID v4/v7, ULID + Password generator)
  - `apps/web/src/tools/gif-inspector/` (frame-by-frame player, palette swatches, metadata grid)
  - `apps/web/src/tools/gif-reverse-speed/` (reverse + speed factor with live before/after preview)
- [x] Initialize **Capacitor** in `apps/web`:
  - Install `@capacitor/core`, `@capacitor/cli`, `@capacitor/ios`, `@capacitor/android`, plus official plugins (`@capacitor/filesystem`, `@capacitor/share`, `@capacitor/clipboard`, `@capacitor/haptics`, `@capacitor/app`).
  - Implement `src/platform/` abstraction (`saveFile`, `shareFile`, `copyText`, `hapticImpact`) that detects `Capacitor.isNativePlatform()` vs. Web APIs cleanly.
  - Enforce safe-area CSS (`env(safe-area-inset-top/bottom)`), `44×44 px` minimum touch targets, and `overscroll-behavior: none`.
- [x] **Phase 0 Exit Gate:**
  - `just test` passes (Rust unit + CLI `assert_cmd` + Vitest).
  - `just check-wasm` passes cleanly.
  - Playwright verifies mobile (`390×844`) & desktop layouts, Light/Dark themes, and offline reload after disabling network.
  - `npx cap sync` completes cleanly with valid Android/iOS web assets.

---

## 📦 Phase 1 — Everyday Text, Data, Crypto, Calculator & Barcode Suites

**Goal:** Deliver high-frequency daily developer, writing, academic, security, and calculator tools (~35 utilities) with small, ultra-fast WASM chunks and instant live-as-you-type UX.

### Milestone 1.1 — Complete `ogun-crypto` & `ogun-wasm-crypto`
- [x] **Hash Verifier:** Compare computed hash against expected checksum with visual match/mismatch badge.
- [x] **NanoID & Passphrase Generator:** Custom alphabets for NanoID; EFF Diceware wordlist embedded (compressed) for memorable passphrases + PINs.
- [x] **JWT Decoder & Inspector:** Offline header/payload decode, `exp`/`nbf`/`iat` human-readable countdown, and signature verification (`HS256`/`RS256`/`EdDSA` public key).
- [x] **Base64 / Base58 / Hex / URL Encoder & Decoder:** Text + binary file/image/GIF data-URI support.
- [x] **Local File Encryption (`AES-256-GCM` & `Age`):** Passphrase-based encryption/decryption using official `age` crate + `aes-gcm`.
- [x] **SSH & GPG Keypair Generator:** Local `Ed25519` / `RSA` OpenSSH keypairs (`ssh-key`, `ed25519-dalek`, `rsa`) and OpenPGP keypairs (`pgp`/`rPGP`).
- [x] Add corresponding CLI subcommands (`ogun crypto ...`) and `<ToolShell />` UIs.

### Milestone 1.2 — `ogun-text`, `ogun-wasm-text` & JS Formatter Adapters
- [x] Pure-Rust `ogun-text` tools:
  - **Word, Character & Sentence Counter:** Unicode grapheme/word counting (`unicode-segmentation`), sentences, paragraphs, reading/speaking time.
  - **Case Converter:** `UPPERCASE`, `lowercase`, `Title Case`, `Sentence case`, `camelCase`, `snake_case`, `kebab-case`, `CONSTANT_CASE` (`convert_case`).
  - **Text & File Diff Checker:** Inline & side-by-side diffs (`similar` — Myers/Patience).
  - **Regex Tester & Explainer:** Match highlighting, capture groups, AST breakdown (`regex` / `fancy-regex` + `regex-syntax`; plus JS `RegExp` mode option in Web UI).
  - **Cron Parser & Generator:** Next N execution times (`croner`) + plain-English translation (`cronstrue` in Web UI + pure-Rust descriptor in CLI).
  - **Line & Writing Utilities:** Duplicate line remover/sorter/shuffler/reverser, Batch Find & Replace (with Regex), Lorem Ipsum & Fake Data JSON generator (`fake`), Slug & Filename sanitizer (`slug`), Diacritics & Accent stripper (`unicode-normalization` + `deunicode`), Markdown Table Generator & CSV→Markdown aligner.
- [x] **Code & Data Formatters + SVGO (Engine Router Hybrid):**
  - Web/Capacitor: Dedicated JS Web Worker running `prettier/standalone` (`JS`/`TS`/`HTML`/`CSS`/`JSON`/`YAML`/`MD`), `sql-formatter`, `xml-formatter`, and `svgo/browser`.
  - CLI: `ogun text fmt` powered by pure-Rust crates (`serde_json`, `pretty_yaml`, `quick-xml`, `sqlformat`, `lightningcss`, `biome_js_formatter`, `oxvg`).

### Milestone 1.3 — `ogun-calc`, `ogun-barcode` & `ogun-wasm-util`
- [x] **`ogun-calc`:**
  - **Scientific & Programmer Calculator + Unit Converter** (`fend-core` arbitrary-precision math, hex/bin/oct bitwise ops, length/weight/temp/volume/speed/area/data/time).
  - **Date & Time Calculator + World Clock & Timezone Converter** (`jiff` or `chrono` + `chrono-tz`, date diffs, ISO week numbers, Unix timestamps, multi-city meeting grid).
  - **Chmod / Permission Calculator** (visual grid ↔ octal `755`/`644` ↔ symbolic `rwxr-xr-x`).
  - **Network & IP Info** (`ipnet` CIDR/subnet calculator + `uaparser`; platform-adapter public IP lookup with explicit user opt-in so offline privacy is preserved).
  - **Design & Everyday Math:** WCAG Contrast Checker (`AA`/`AAA`), Aspect Ratio & DPI/PPI Calculator, Split Bill & Percentage Calculator, Offline Pomodoro & Focus Timer (local `IndexedDB` session stats).
- [x] **`ogun-barcode`:**
  - **QR Code & Barcode Generator:** `QR` (text/URL/Wi-Fi), `EAN-13`, `UPC-A`, `Code 128`, `DataMatrix` exported to `SVG` and `PNG` (`qrcode` + `rxing`).
  - **QR Code & Barcode Scanner:** Decode from local images (`rxing` / `rqrr` in Rust WASM/CLI) + live camera feed (`getUserMedia` on Web / `@capacitor/camera` on Mobile).

### Milestone 1.4 — `ogun-doc` & `ogun-wasm-doc`
- [x] **Structured Data Converter:** Bidirectional conversion across `CSV`, `TSV`, `JSON`, `YAML`, `TOML`, `XML`, and Excel (`XLSX`/`XLS` via `calamine` + `rust_xlsxwriter`).
- [x] **Academic Citations Suite:** `BibTeX` Cleaner & Validator (dedupe, sort, format, check required fields via `biblatex`/`hayagriva`) + converter between `BibTeX`, `RIS`, and `CSL-JSON`.
- [x] **Document Converter:** Bidirectional `TXT` ↔ `Markdown` ↔ `HTML` (`pulldown-cmark`, `htmd`) + `DOCX` read/write (`docx-rs` in Rust / `mammoth` on Web) + Markdown→PDF (`typst` / `printpdf`). *(Note: ODT/RTF basic text extraction supported; document full-fidelity Office→PDF limitation cleanly in UI.)*

### Milestone 1.5 — Offline Pack Manager UI
- [x] Build **Settings → Offline Packs** view displaying each `.wasm` domain pack's cache state and size, a one-tap **"Download All for Offline Use"** button, and a **"Clear Cache"** control.

---

## 🎨 Phase 2 — Media, Full GIF Studio, PDF & Archive Powerhouses

**Goal:** Deliver Ogun's flagship high-performance binary/media engines—powered by pure Rust SIMD/zero-copy processing on CLI and lazy-loaded WASM Workers on Web & Capacitor.

### Milestone 2.1 — Shared 2D Raster/Vector Helpers (`ogun-media-core` or shared module in `ogun-img`)
Before duplicating pixel filters across Image and GIF tools, build one shared pure-Rust frame-processing module operating on `RgbaImage`:
- [x] SIMD resize/upscale/downscale (`fast_image_resize`), crop, arbitrary-angle rotate, flip.
- [x] Canvas expand/fit, borders, padding, outlines, strokes, rounded corners, and shape masks (circle/oval, square, star, wavy edge, Polaroid frame) via `tiny-skia`.
- [x] Privacy redaction (region blur, pixelate, solid censor bar), sharpen, brightness/contrast, invert, grayscale, silhouette, stencil, glitch, white noise via `imageproc`.
- [x] Chroma key (green/blue screen), color-to-alpha, transparent fill, and alpha edge refine/feather/clean.
- [x] Palette quantization, dithering (`exoquant` / `color_quant`), selective color replacement, retro console & web-safe palettes.
- [x] Text/caption/watermark/timer/counter rasterizer via `ab_glyph` / `cosmic-text` (with bundled open-source default font).

### Milestone 2.2 — Complete `ogun-gif` & `ogun-wasm-gif` (Full 10-Tool GIF Studio)
Wire the shared raster module across multi-frame animations (`gif` + `gifski` + `png` APNG):
- [x] **1. GIF Player, Inspector & Analyzer:** Frame-by-frame scrubber, custom FPS playback, light/dark/checkerboard/custom background tester, alpha transparency mask viewer, complete metadata & palette inspector.
- [x] **2. GIF Frame Editor & Splitter:** Extract individual frames or full image sequence ZIP (`PNG`/`JPG`/`WebP`), custom grid split, trim ranges, delete/decimate frames, drag-to-reorder/insert/shuffle frames, freeze/pause on frame.
- [x] **3. GIF Maker, Converter & Sprite Sheet Studio:** Images → GIF, `GIF` ↔ Sprite Sheet (horizontal/vertical/grid), animated format conversions (`GIF` ↔ `APNG` ↔ animated `WebP`/`AVIF`) & still exports (`PNG`/`JPG`/`WebP`/`BMP`).
- [x] **4. GIF Speed, Loop & Transition Controller:** Speed factor, exact FPS, target duration, normalize frame delays, reverse, boomerang (ping-pong), custom loop count / play-once, fade-in, fade-out, cross-fade.
- [x] **5. GIF Optimizer, Quantizer & Palette Studio:** Memory/file-size optimization (`gifski` / frame-diff disposal), quality slider, max-colors quantization, dithering modes, color replacement, console/web-safe palettes, interlacing toggle.
- [x] **6. GIF Transform, Canvas & Shape Framing:** Resize/zoom/crop/rotate/flip, canvas sizing & fit, borders/padding/outlines/strokes, rounded corners & shape masks (circle, star, wavy, Polaroid).
- [x] **7. GIF Background, Transparency & Edge Cleanup:** Background/chroma-key removal, color-to-alpha, fill transparent, refine/feather/clean jagged edges.
- [x] **8. GIF Filters, Effects & Privacy Redaction:** Interactive region-select censor/blur/pixelate, brightness/contrast/sharpen, grayscale/invert/silhouette/stencil, glitch, low-quality retro distortion, white noise.
- [x] **9. GIF Text, Overlays & Watermarks:** Captions/subtitles, scrolling marquee banner, live running timer, frame counter overlay, text/logo watermark.
- [x] **10. Utility & Placeholder GIF Generator:** Solid color, gradient, random-pixel noise, single-frame, placeholder, empty, and `1×1` spacer GIFs.

### Milestone 2.3 — Complete `ogun-img` & `ogun-wasm-img`
- [x] **Batch Image Converter:** `JPG`, `PNG`, `WebP`, `AVIF`, `GIF`, `APNG`, `SVG` (rasterize via `resvg`), `BMP`, `ICO` — using `@jsquash/webp` & `@jsquash/avif` WASM adapters on Web/Capacitor for lossy WebP & fast AVIF decode alongside pure-Rust core.
- [x] **Image Compressor:** Lossless PNG (`oxipng`) + lossy PNG quantization + quality-tunable JPEG/WebP/AVIF with Before/After slider and `%` savings badge.
- [x] **Resizer, Cropper, Rotate, Flip, Watermark & Privacy/Filters/Framing:** Reuses Milestone 2.1 module with batch queue support.
- [x] **Color Converter & Palette Extractor:** `HEX` / `RGB` / `HSL` / `CMYK` / `OKLCH` (`palette`) + dominant k-means palette extraction from any uploaded image.
- [x] **EXIF & Metadata Viewer / Lossless Stripper:** Inspect camera/GPS/timestamps (`kamadak-exif`) and strip all metadata without re-encoding (`img-parts`).
- [x] **Favicon & App Icon Pack Generator:** Single source image → full iOS/Android/Web PNG sizes + multi-resolution `.ico` + `manifest.json` snippets bundled in a `.zip`.

### Milestone 2.4 — Complete `ogun-pdf` & `ogun-wasm-pdf`
- [x] **PDF Merge & Split:** Drag-to-reorder pages/documents, page-range extraction (`lopdf`).
- [x] **PDF Image Extractor:** Extract all embedded high-res images into a downloadable `.zip`.
- [x] **PDF Compressor & Rotator:** Stream flate recompression + optional embedded image downsampling/recompression; page rotation & reordering.
- [x] **Image to PDF:** Bundle multiple receipts/photos with paper size (`A4`, `Letter`, `Fit`), margins, and orientation.
- [x] **PDF Page Number & Watermark Stamper:** Custom headers/footers, page numbers, diagonal confidential watermarks.
- [x] **PDF Password Protector & Unlocker:** `lopdf` decryption/encryption + optional lazy-loaded `qpdf-wasm` adapter on Web/Capacitor for full AES-256 spec coverage.

### Milestone 2.5 — Complete `ogun-archive` & `ogun-wasm-archive`
- [x] **Archive Inspector, Extractor & Compressor:** Support `.zip`, `.tar`, `.tar.gz`/`.gz`, and `.7z` in pure Rust (`zip`, `tar`, `flate2` with `miniz_oxide`, `sevenz-rust`).
- [x] Interactive archive file-tree preview (sizes, compression ratio) with selective single-file extraction or full unpack.

---

## 🎬 Phase 3 — Heavy Video/Audio, Local AI/OCR & Native Mobile Acceleration

**Goal:** Round out the heavy compute / OS-bound ~10% of Ogun's catalog using clean Engine Router adapters and selective Capacitor native plugins without compromising Web or CLI parity.

### Milestone 3.1 — Video & Audio Processing Suite
- [x] Define `VideoAudioEngine` interface in `apps/web/src/engines/media.ts`:
  - **Web (PWA):** `@ffmpeg/ffmpeg` WASM (single-threaded default so standard hosting works without COOP/COEP; auto-upgrades to multi-threaded WASM when `crossOriginIsolated === true`) + WebCodecs fast-path where supported.
  - **CLI (`$ ogun video` / `$ ogun audio`):** Native `ffmpeg` integration (detect bundled/system `ffmpeg` or feature-gated `ffmpeg-next`).
  - **Mobile (Capacitor):** Start with WASM for small clips; upgrade to native Capacitor media plugin (FFmpeg / AVFoundation & MediaCodec) for fast hardware-accelerated transcoding.
- [x] Build the 4 Video & Audio UIs (`<ToolShell />` + timeline scrubber):
  - Video Converter (`MP4`, `WebM`, `MOV`, `MKV`, `AVI`, `WMV`, `GIF`)
  - Video Resizer & Cropper (social aspect presets `9:16`, `1:1`, `16:9`)
  - Video Trimmer & Compressor (exact timestamp cut + target MB bitrate calculator)
  - Audio Extractor & Converter (`MP3`, `WAV`, `OGG`, `FLAC`, `M4A`)

### Milestone 3.2 — Local AI Background Removal & OCR (On-Demand Cached Models)
- [x] Build **On-Demand Model Manager** (`src/platform/modelCache.ts`):
  - Shows exact model download size upfront before fetching, streams download with progress bar, caches offline in IndexedDB / Cache Storage / Capacitor Filesystem, and lets users manage/delete models in Settings.
- [x] **AI Background Remover (Images & GIFs):**
  - Web/Capacitor: `@imgly/background-removal` (WebGPU/WASM) behind `AiEngine` worker (plus optional `ogun-ml` `tract-onnx` backend).
  - CLI: `ogun-ml` (`ort` / `tract-onnx` with local cached RMBG/U²-Net ONNX model).
- [x] **OCR (Image to Text):**
  - Web/Capacitor: `tesseract.js` (100+ selectable language packs cached on demand) + optional lightweight pure-Rust `ocrs` (`ogun-wasm-ml`) fast English pack.
  - CLI: `ogun-ml` (`ocrs` pure-Rust neural OCR).

### Milestone 3.3 — Selective Native Mobile Plugin (`packages/capacitor-ogun-native`)
- [x] Only triggered when a Capacitor mobile user opens files exceeding safe WebView thresholds (e.g., `> 200 MB` on iOS WKWebView) or runs native video tasks:
  - Generate Swift (iOS) and Kotlin (Android) bindings from `ogun-crypto` and `ogun-archive` using **UniFFI**.
  - Expose streaming disk-to-disk operations (`hashFilePath`, `encryptFilePath`, `decryptFilePath`, `compressArchivePaths`, `extractArchivePath`) through the `EngineRouter` so UI code never changes!

### Milestone 3.4 — Release Engineering, Benchmarks & Distribution
- [x] **CLI Distribution:** Configure `cargo-dist` (or GitHub Actions release matrix) for signed binaries across `x86_64`/`aarch64` Linux, macOS (Universal/Apple Silicon), Windows + `cargo install ogun-cli` + Homebrew formula.
- [x] **Web PWA Production Hardening:** Strict Content Security Policy (`connect-src 'none'` by default except opt-in model downloads / IP lookup), Lighthouse PWA 100/100 audit, automated WASM bundle-size regression gate in CI.
- [x] **Capacitor App Store Builds:** App icons/splash screens (generated with Ogun's own Favicon/App Icon tool!), iOS Privacy Manifest (`PrivacyInfo.xcprivacy`), Android Play Store AAB signing, and physical device memory stress tests.

---

## ⚠️ 3. Key Technical Risks & Mitigations

| Risk | Impact | Concrete Mitigation |
| :--- | :--- | :--- |
| **iOS WKWebView RAM Jetsam (~1–2 GB)** | Large GIFs, videos, or multi-GB files crash the mobile tab | Always transfer (never clone) `ArrayBuffer`s; terminate idle Workers after 2 min; chunk-stream large hashes/encryption; route > 200 MB mobile files to `capacitor-ogun-native` in Phase 3. |
| **WASM Bundle Bloat** | Slow first load or bloated offline storage | Split into 9 per-domain `ogun-wasm-*` crates; enforce `[profile.wasm-release]` (`opt-level = "z"`, `lto = true`) + `wasm-opt -Oz`; add CI size budgets per domain. |
| **GIF Text Rendering Without System Fonts in WASM** | `ab_glyph` / `cosmic-text` cannot read OS fonts inside WASM sandbox | Bundle 1–2 compact open-source `.ttf`/`.woff2` fonts (e.g., Inter Bold + JetBrains Mono) inside the WASM/PWA assets and allow users to drop custom `.ttf` files. |
| **COOP / COEP Headers for Multi-Threaded WASM** | `@ffmpeg/ffmpeg` MT fails if hosting lacks `Cross-Origin-Opener-Policy` / `Cross-Origin-Embedder-Policy` | Default all pure-Rust WASM crates to single-threaded Workers (zero header requirements); use single-threaded `@ffmpeg/ffmpeg` fallback when `crossOriginIsolated` is false. |
| **UI Drift Across 60+ Tools** | Tools look inconsistent over time | Strictly enforce `<ToolShell />`, semantic tokens (`tokens.css`), and shared primitives (`src/components/ui/`) in code review and lint rules (no raw hex/palette classes in `src/tools/`). |
| **Duplicate Image & GIF Filter Logic** | Bug fixes must be applied twice | Build one shared `RgbaImage` processing module in Milestone 2.1 consumed by both `ogun-img` (1 frame) and `ogun-gif` (N frames). |
