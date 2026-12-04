# 🦀 Rust vs. 📘 TypeScript — Architecture & Library Analysis for Ogun

> Evaluating **Rust**, **TypeScript**, and a **Hybrid (Rust Core + TypeScript UI)** approach for building **Ogun** across **Web (WASM/PWA)**, **Mobile (iOS & Android)**, and **CLI (`$ ogun`)**.

---

## 🎯 Executive Summary

| Dimension | 🦀 Rust (`ogun-core`) | 📘 TypeScript (Web + Capacitor/RN + Node/Bun) | ⚡ Hybrid (Rust Core + TS UI) |
| :--- | :--- | :--- | :--- |
| **Shared Core across Web, Mobile & CLI** | ✅ Compiles to `wasm32`, native `aarch64` (iOS/Android), and native CLI binary | ⚠️ High sharing on Web + Capacitor/PWA; **breaks on React Native (Hermes)** for WASM/Canvas tools | ✅ **Best of both:** one native/WASM core + one responsive Web/Mobile UI |
| **Compute & Media Performance** | 🟢 Native speed + SIMD on Mobile/CLI; near-native in WASM | 🟡 Fast for text/JSON; heavy media relies on third-party WASM wrappers | 🟢 Native on CLI/Mobile, WASM on Web |
| **Multi-GB File Handling** | 🟢 True streaming I/O & low RAM on Mobile/CLI | 🔴 WebView (especially iOS WKWebView) hits ~1–2 GB RAM limits | 🟢 Native streaming on CLI/Mobile; chunked in Web |
| **CLI (`$ ogun`) Footprint** | 🟢 Single static binary (~5–20 MB), <10 ms startup | 🟡 Requires Node/Bun or ~50–90 MB bundled binary, ~50–150 ms startup | 🟢 Single native Rust binary |
| **UI Development Velocity** | 🔴 Mobile-first Rust UI frameworks (Dioxus/Slint/Makepad) lag behind web UI ecosystems | 🟢 Unmatched UI ecosystem (React/Svelte/Solid + Tailwind + PWA) | 🟢 Full TS/Web UI ecosystem |
| **Web/Text Tool Ecosystem** | 🟡 Missing mature equivalents for a few JS-native tools (`SVGO`, `Citation.js`, `Prettier`) | 🟢 Industry-standard `prettier`, `svgo`, `@citation-js`, `cronstrue`, `tesseract.js` | 🟢 Use Rust core + selectively plug in JS-native tools on Web/CLI |
| **Build & Toolchain Complexity** | 🔴 Cross-compiling iOS/Android + `wasm-pack` + FFI (`UniFFI` / Tauri 2) | 🟢 Single language, single package manager (`pnpm`/`bun`) | 🟡 Moderate (well-trodden via **Tauri 2** or **wasm-pack + UniFFI**) |

> [!TIP]
> **Key Takeaway:**
> - Choose **Hybrid (Rust Core + TypeScript UI via Tauri 2 or Capacitor/WASM)** if Ogun's flagship differentiator is a **true native CLI + high-performance Mobile/WASM media & binary core** (GIF Studio, Image processing, Archives, Crypto, Hashing multi-GB files).
> - Choose **Pure TypeScript (Web/PWA + Capacitor + Bun CLI)** if **maximum shipping speed** with a single language is top priority and you are willing to run mobile inside a WebView (accepting WKWebView memory ceilings on huge media files).

---

## 📱 Critical Caveat: "Works on Mobile" Means Two Different Things

When evaluating **TypeScript** libraries for mobile, compatibility splits sharply based on your mobile runtime:

1. **WebView Shell (PWA / Capacitor / Tauri Mobile WebView):**
   - Runs a real browser engine (WKWebView on iOS, Chromium WebView on Android).
   - **WebAssembly, Canvas 2D, WebCrypto, WebGL, and WebCodecs work**, so almost all browser TS/WASM libraries work out of the box.
   - **Tradeoffs:** Strict RAM caps on iOS (~1–2 GB jetsam kills), `SharedArrayBuffer` / COOP-COEP constraints for multi-threaded WASM (e.g., `@ffmpeg/ffmpeg`), and bridge overhead for large local files.
2. **Native JS Engine (React Native / Hermes):**
   - Hermes does **not** natively support `WebAssembly`, `HTMLCanvasElement`, or `DOMParser`.
   - Pure-JS libraries (`pdf-lib`, `papaparse`, `culori`, `fflate`, `prettier`) work, **but every WASM or Canvas library fails** (`@ffmpeg/ffmpeg`, `@jsquash/*`, `tesseract.js`, `onnxruntime-web`, `hash-wasm`, `7z-wasm`, Canvas GIF/image editors) unless wrapped in native Swift/Kotlin/C++/Rust JSI modules or a hidden WebView.
3. **Rust Native Mobile (`aarch64-apple-ios`, `aarch64-linux-android`):**
   - Pure-Rust crates compile directly to native machine code (via **Tauri 2**, **UniFFI**, **Flutter Rust Bridge**, or **RN Nitro/JSI**) AND to **`wasm32-unknown-unknown`** for Web—with zero WebView memory limits on mobile and zero JS runtime overhead.
   - **Rust WASM Caveat:** Crates that wrap C/C++ libraries (`ffmpeg-next`, `leptess`/Tesseract, `openssl`, `qpdf`, `libwebp-sys`) compile to Mobile/CLI natively, **but do NOT compile to `wasm32-unknown-unknown`** (they require Emscripten WASM or a Web-specific adapter).

---

## ✅ Master Task & Library Compatibility Checklist (Mobile + WASM)

Legend:
- `[x]` = Mature library works on **both Mobile & WASM** with no major blockers
- `[ ]` = Partial support, C/C++ FFI split, or requires platform-specific adapter/WASM bridge
- **TS Mobile** assumes **Capacitor/PWA**; `(RN ❌)` flags libraries that break on **React Native (Hermes)** due to WASM/Canvas dependencies.

---

### 📄 1. Document & Format Conversion

| Task / Utility | 🦀 Rust (Mobile + WASM) | Rust Crates & Notes | 📘 TS (Mobile + WASM) | TS Libraries & Notes |
| :--- | :---: | :--- | :---: | :--- |
| **Markdown ↔ HTML ↔ TXT** | `[x]` | `pulldown-cmark`, `comrak`, `htmd` — 100% pure Rust | `[x]` | `marked` / `markdown-it`, `turndown` — pure JS |
| **DOCX Read & Write** | `[x]` | `docx-rs` — pure Rust read/write (basic layout) | `[x]` | `mammoth` (DOCX→HTML), `docx` (write) — pure JS |
| **Full DOCX / ODT / RTF → PDF Layout** | `[ ]` | `typst` does Markup→PDF in WASM/Mobile, but no pure-Rust LibreOffice equivalent for arbitrary DOCX/ODT/RTF→PDF | `[ ]` | No pure-JS full Office→PDF renderer; needs LibreOffice WASM (`zetajs`, huge ~100 MB) or browser print |
| **BibTeX / RIS / CSL-JSON** | `[x]` | `biblatex`, `hayagriva` (pure Rust; RIS parser trivial) | `[x]` | `@citation-js/core` + plugins — gold standard, pure JS |
| **CSV / TSV / JSON / YAML / TOML / XML** | `[x]` | `csv`, `serde_json`, `serde_yaml_ng`, `toml`, `quick-xml` — pure Rust | `[x]` | `papaparse`, `js-yaml`, `smol-toml`, `fast-xml-parser` — pure JS |
| **Excel (`XLSX` / `XLS`)** | `[x]` | `calamine` (read XLS/XLSX/ODS) + `rust_xlsxwriter` (write XLSX) — pure Rust | `[x]` | `xlsx` (SheetJS) / `exceljs` — pure JS |
| **PDF Merge, Split, Rotate, Reorder** | `[x]` | `lopdf` — 100% pure Rust, fast | `[x]` | `pdf-lib` — 100% pure JS |
| **PDF Image Extractor** | `[x]` | `lopdf` — extracts embedded image streams directly | `[x]` | `pdfjs-dist` (RN ❌) / `pdf-lib` (low-level XObjects) |
| **PDF Compressor** | `[x]` | `lopdf` + `image` (flate stream + image recompression) | `[ ]` | `pdf-lib` lacks deep recompression; needs `mupdf` / `qpdf` WASM (RN ❌) |
| **Image to PDF** | `[x]` | `lopdf` / `printpdf` / `pdf-writer` — pure Rust | `[x]` | `pdf-lib` / `jspdf` — pure JS |
| **PDF Page Numbers & Watermarks** | `[x]` | `lopdf` / `printpdf` — pure Rust | `[x]` | `pdf-lib` — pure JS |
| **PDF Password Protect / Unlock** | `[ ]` | `lopdf` has partial encryption/decryption; full AES-256 PDF spec often relies on `qpdf` (C++) | `[ ]` | `pdf-lib` lacks native encryption; needs `@cantoo/pdf-lib` (partial) or `qpdf-wasm` (RN ❌) |

---

### 🖼️ 2. Image & Graphics Studio

| Task / Utility | 🦀 Rust (Mobile + WASM) | Rust Crates & Notes | 📘 TS (Mobile + WASM) | TS Libraries & Notes |
| :--- | :---: | :--- | :---: | :--- |
| **Image Converter (`JPG`, `PNG`, `GIF`, `APNG`, `BMP`, `ICO`, `SVG`)** | `[x]` | `image`, `png` (APNG), `ico`, `resvg` (SVG→raster) — pure Rust | `[x]` | `Canvas` / `@jsquash/*` (RN ❌), `upng-js` |
| **Modern Codecs (`WebP` lossy, `AVIF`)** | `[ ]` | `ravif` (pure Rust AVIF encode ✅), `image-webp` (lossless WebP ✅); lossy WebP (`libwebp`) & fast AVIF decode (`dav1d`) are C-FFI (though `rav1d` Rust port is maturing) | `[x]` | `@jsquash/webp`, `@jsquash/avif` — Emscripten WASM codecs work great on Web & Capacitor (RN ❌) |
| **Image Compressor (Lossy & Lossless)** | `[x]` | `oxipng`, `image`, `jpeg-encoder`, `color_quant` — pure Rust | `[x]` | `browser-image-compression`, `@jsquash/*`, `upng-js` (RN ❌ for WASM/Canvas) |
| **Resize, Crop, Rotate, Flip, Upscale/Downscale** | `[x]` | `fast_image_resize` (ARM64 + WASM32 SIMD!) + `image` — pure Rust | `[x]` | `pica` / `OffscreenCanvas` (RN ❌); `jimp` (pure JS, slow) |
| **Background Remover (Local AI/ML)** | `[x]` | `tract-onnx` or `candle` (pure Rust ONNX/ML inference for U²-Net / RMBG compiles to Mobile + WASM; slower than WebGPU) | `[x]` | `@imgly/background-removal` / `onnxruntime-web` (WebGPU/WASM ✅ on Web/Capacitor; RN needs `onnxruntime-react-native` ❌) |
| **Chroma Key (Green/Blue Screen)** | `[x]` | `image` — trivial pixel-shader math in pure Rust | `[x]` | `Canvas` / `Uint8ClampedArray` — pure JS (RN ❌ for Canvas) |
| **Privacy Redaction, Filters, Effects, Watermarks, Framing & Shape Masks** | `[x]` | `imageproc`, `tiny-skia` (rounded corners, stars, strokes, Polaroid), `ab_glyph` (text), `exoquant` (dithering) — 100% pure Rust | `[x]` | `Canvas 2D` / `WebGL` (RN ❌; RN requires `@shopify/react-native-skia`) |
| **Color Converter (`HEX`, `RGB`, `HSL`, `CMYK`, `OKLCH`) & Palette Extractor** | `[x]` | `palette` + `kmeans_colors` / `color-thief` — pure Rust | `[x]` | `culori` / `colorjs.io` + `quantize` — pure JS |

---

### 🎞️ 3. GIF & Animation Studio

| Task / Utility | 🦀 Rust (Mobile + WASM) | Rust Crates & Notes | 📘 TS (Mobile + WASM) | TS Libraries & Notes |
| :--- | :---: | :--- | :---: | :--- |
| **GIF Player, Inspector & Metadata Analyzer** | `[x]` | `gif` crate exposes exact frames, delays, disposal, loop count, global/local palettes, transparency — pure Rust | `[x]` | `gifuct-js` / `omggif` + `Canvas` (RN ❌ for Canvas) |
| **GIF Frame Editor, Splitter & Sequence Export** | `[x]` | `gif` + `image` + `zip` — pure Rust, zero-copy frame slicing | `[x]` | `gifuct-js` + `gifenc` + `fflate` (RN ❌ for Canvas rendering) |
| **GIF Maker & Sprite Sheet Studio (`GIF` ↔ Sprite Sheet)** | `[x]` | `gif` + `image` + `gifski` (pure Rust!) — industry-leading quality | `[x]` | `gifenc` / `modern-gif` + `Canvas` (RN ❌) |
| **Speed, FPS, Duration, Reverse, Boomerang, Loops, Fades** | `[x]` | `gif` + `image` — direct frame delay & array manipulation in pure Rust | `[x]` | `gifuct-js` + `gifenc` + `Canvas` (RN ❌) |
| **GIF Optimizer, Quantizer, Dithering & Palette Studio** | `[x]` | `gifski` / `exoquant` / `color_quant` / `gif` — pure Rust, blazing fast | `[x]` | `gifenc` (quantize/dither) / `gifsicle-wasm-browser` (RN ❌) |
| **GIF Transform, Canvas, Borders, Padding & Shape Masks** | `[x]` | `fast_image_resize` + `tiny-skia` + `gif` — pure Rust | `[x]` | `Canvas 2D` + `gifenc` (RN ❌) |
| **GIF Background, Transparency, Chroma Key & Edge Cleanup** | `[x]` | `image` + `imageproc` + `gif` (+ `tract-onnx` for AI bg removal) — pure Rust | `[x]` | `Canvas 2D` + `@imgly/background-removal` + `gifenc` (RN ❌) |
| **GIF Filters, Effects & Privacy Redaction** | `[x]` | `imageproc` + `gif` (blur, pixelate, censor, glitch, noise, stencil) — pure Rust | `[x]` | `Canvas 2D` / `WebGL` + `gifenc` (RN ❌) |
| **GIF Text, Marquee, Timers, Frame Counters & Watermarks** | `[x]` | `ab_glyph` / `cosmic-text` + `tiny-skia` + `gif` — pure Rust | `[x]` | `Canvas 2D` text API + `gifenc` (RN ❌) |
| **Utility & Placeholder GIF Generator** | `[x]` | `gif` — trivial pure Rust | `[x]` | `gifenc` / `omggif` — pure JS |

---

### 🎬 4. Video & Audio Processing

| Task / Utility | 🦀 Rust (Mobile + WASM) | Rust Crates & Notes | 📘 TS (Mobile + WASM) | TS Libraries & Notes |
| :--- | :---: | :--- | :---: | :--- |
| **Video Converter (`MP4`, `WebM`, `MOV`, `MKV`, `AVI`, `WMV`, `GIF`)** | `[ ]` | No pure-Rust FFmpeg replacement; needs native `ffmpeg` on Mobile/CLI + `@ffmpeg/ffmpeg` WASM on Web | `[ ]` | `@ffmpeg/ffmpeg` WASM works on Web/Capacitor (slow without SharedArrayBuffer; iOS RAM limits); RN needs native `ffmpeg-kit` (RN ❌) |
| **Video Resizer, Cropper, Trimmer & Compressor** | `[ ]` | Same as above — platform adapter (FFmpeg native vs FFmpeg WASM / WebCodecs) | `[ ]` | `@ffmpeg/ffmpeg` or WebCodecs (`mediabunny` / `mp4box.js`) on Web/Capacitor (RN ❌) |
| **Audio Extractor & Converter (`MP3`, `WAV`, `OGG`, `FLAC`, `M4A`)** | `[ ]` | Pure Rust can decode (`symphonia`) & encode WAV (`hound`) / FLAC (`flacenc`), but MP3/AAC/M4A encoding still needs FFmpeg/C bindings | `[ ]` | `@ffmpeg/ffmpeg` WASM or Web Audio API + `lamejs` (Web/Capacitor; RN ❌) |

---

### 💻 5. Text, Code & Data Formatting

| Task / Utility | 🦀 Rust (Mobile + WASM) | Rust Crates & Notes | 📘 TS (Mobile + WASM) | TS Libraries & Notes |
| :--- | :---: | :--- | :---: | :--- |
| **Code & Data Formatter (`JSON`, `YAML`, `XML`, `SQL`, `HTML`, `CSS`, `JS`/`TS`, `CSV`)** | `[x]` | `biome_*` / `dprint` plugins, `lightningcss`, `sqlformat`, `pretty_yaml`, `quick-xml`, `serde_json` — pure Rust (note: assembling all parsers adds binary size) | `[x]` | `prettier/standalone` + `sql-formatter` + `xml-formatter` — best-in-class formatting, pure JS |
| **Word, Character & Sentence Counter** | `[x]` | `unicode-segmentation` — pure Rust, Unicode-accurate | `[x]` | Native `Intl.Segmenter` — built-in JS |
| **Case Converter** | `[x]` | `heck` / `convert_case` — pure Rust | `[x]` | `change-case` — pure JS |
| **QR Code & Barcode Generator (`QR`, `EAN-13`, `UPC-A`, `Code 128`, `DataMatrix`)** | `[x]` | `qrcode` + `rxing` / `barcoders` — pure Rust | `[x]` | `qrcode` + `bwip-js` — pure JS |
| **QR Code & Barcode Scanner** | `[x]` | `rxing` (pure-Rust ZXing port!) + `rqrr` — compiles to Mobile & WASM | `[x]` | `@zxing/library` / `jsqr` (pure JS ✅) or `zxing-wasm` (RN ❌) |

---

### 🧮 6. Calculators, Security & Network

| Task / Utility | 🦀 Rust (Mobile + WASM) | Rust Crates & Notes | 📘 TS (Mobile + WASM) | TS Libraries & Notes |
| :--- | :---: | :--- | :---: | :--- |
| **Scientific & Programmer Calculator + Unit Converter** | `[x]` | `fend-core` (arbitrary precision + units!) / `meval` / `uom` — pure Rust | `[x]` | `mathjs` — pure JS |
| **Date/Time Calculator, World Clock & Pomodoro** | `[x]` | `jiff` or `chrono` + `chrono-tz` — pure Rust | `[x]` | `luxon` / `date-fns` + native `Intl` — pure JS |
| **Password & Passphrase Generator** | `[x]` | `rand` + `getrandom` (`js` feature for WASM) — pure Rust | `[x]` | `crypto.getRandomValues` (built-in; polyfill in RN) |
| **Network & IP Info (CIDR, Subnet, UA Parser)** | `[x]` | `ipnet` + `uaparser` — pure Rust (public IP still needs platform/network fetch) | `[x]` | `ipaddr.js` + `ua-parser-js` — pure JS |

---

### ✨ 7. Additional 30 High-Value Utilities

| Task / Utility | 🦀 Rust (Mobile + WASM) | Rust Crates & Notes | 📘 TS (Mobile + WASM) | TS Libraries & Notes |
| :--- | :---: | :--- | :---: | :--- |
| **1. Hash & Checksum (`MD5`, `SHA-*`, `BLAKE3`)** | `[x]` | `md-5`, `sha1`, `sha2`, `blake3` (SIMD, multi-GB streaming!) | `[x]` | `@noble/hashes` + `spark-md5` (pure JS ✅); `hash-wasm` (RN ❌) |
| **2. UUID / ULID / NanoID Generator** | `[x]` | `uuid`, `ulid`, `nanoid` — pure Rust | `[x]` | `uuid`, `ulid`, `nanoid` — pure JS |
| **3. JWT Decoder & Inspector** | `[x]` | `jsonwebtoken` / `base64` + `serde_json` — pure Rust | `[x]` | `jwt-decode` / `jose` — pure JS |
| **4. Base64 / Base58 / Hex / URL Encoder** | `[x]` | `base64`, `bs58`, `hex`, `urlencoding` — pure Rust | `[x]` | `bs58` + native `TextEncoder` / `Uint8Array` — pure JS |
| **5. Regex Tester & Explainer** | `[x]` | `regex` / `fancy-regex` + `regex-syntax` (AST) — pure Rust (note: Rust flavor ≠ JS flavor) | `[x]` | Native `RegExp` + `regexp-tree` / `regexpp` — pure JS |
| **6. Text & File Diff Checker** | `[x]` | `similar` (Myers/Patience, inline & side-by-side) — pure Rust | `[x]` | `diff` (`jsdiff`) / `diff-match-patch` — pure JS |
| **7. Cron Parser & Generator** | `[x]` | `croner` (next runs) + custom/crate English description | `[x]` | `cron-parser` + `cronstrue` — best plain-English UX, pure JS |
| **8. Local File Encryption (`AES-256` / `Age`)** | `[x]` | `age` (official reference crate!) + `aes-gcm` — pure Rust | `[x]` | `age-encryption` + `@noble/ciphers` / WebCrypto — pure JS |
| **9. SSH / GPG Keypair Generator (`Ed25519`, `RSA`)** | `[x]` | `ssh-key`, `ed25519-dalek`, `rsa`, `pgp` (`rPGP`) — pure Rust | `[x]` | `openpgp` (OpenPGP.js) + `@noble/ed25519` / WebCrypto |
| **10. Chmod / Permission Calculator** | `[x]` | Trivial pure Rust (zero deps) | `[x]` | Trivial pure TS (zero deps) |
| **11. BibTeX Cleaner & Validator** | `[x]` | `biblatex` — pure Rust | `[x]` | `@citation-js/core` — pure JS |
| **12–17. MD Table, Line Sorter, Find/Replace, Fake Data, Slug, Diacritics** | `[x]` | `fake`, `slug`, `unicode-normalization`, `deunicode`, `regex` — pure Rust | `[x]` | `@faker-js/faker`, `slugify`, `String.normalize("NFD")` — pure JS |
| **18. EXIF & Metadata Viewer / Stripper** | `[x]` | `kamadak-exif` + `img-parts` / `little_exif` (lossless strip!) — pure Rust | `[x]` | `exifr` + `piexifjs` — pure JS |
| **19. SVG Optimizer (`SVGO`)** | `[ ]` | `oxvg` is a promising Rust port of SVGO, still maturing compared to upstream SVGO | `[x]` | `svgo` (`svgo/browser`) — industry standard, pure JS |
| **20. Favicon & App Icon Pack Generator** | `[x]` | `image` + `ico` + `zip` — pure Rust | `[x]` | `Canvas` + `jszip` (RN ❌ for Canvas) |
| **21–22. Contrast Checker (WCAG) & Aspect Ratio / DPI** | `[x]` | `palette` / trivial math — pure Rust | `[x]` | `culori` / trivial math — pure JS |
| **25. Archive Extractor & Compressor (`.zip`, `.tar`, `.gz`, `.7z`)** | `[x]` | `zip`, `tar`, `flate2` (`miniz_oxide`), `sevenz-rust` (pure Rust `.7z`!) — 100% Mobile + WASM | `[ ]` | `fflate` + `modern-tar` cover `.zip`/`.tar`/`.gz`; **`.7z` requires `7z-wasm`** (RN ❌) |
| **26. OCR (Image to Text)** | `[x]` | `ocrs` (pure Rust neural OCR via `rten` compiles to Mobile & WASM ✅; fewer languages than Tesseract) | `[x]` | `tesseract.js` (100+ languages via Emscripten WASM ✅ on Web/Capacitor; RN ❌) |

---

## 📊 Coverage Scoreboard

| Category | 🦀 Rust (Pure Mobile + WASM) | 📘 TypeScript (Web + Capacitor) | 📘 TypeScript (React Native / Hermes) |
| :--- | :---: | :---: | :---: |
| **Document & Data Conversion** | 9 / 12 | 9 / 12 | 7 / 12 |
| **Image & Graphics Studio** | 7 / 8 | 8 / 8 | 2 / 8 |
| **GIF & Animation Studio** | **10 / 10** | 10 / 10 | 1 / 10 |
| **Video & Audio Processing** | 0 / 3 *(needs FFmpeg adapter)* | 0 / 3 *(needs FFmpeg WASM / WebCodecs)* | 0 / 3 *(needs native FFmpeg)* |
| **Text, Code & Barcodes** | 5 / 5 | 5 / 5 | 4 / 5 |
| **Calculators, Security & Network** | 4 / 4 | 4 / 4 | 4 / 4 |
| **30 Additional Utilities** | **15 / 16** *(only SVGO lagging)* | **15 / 16** *(only `.7z` needs WASM)* | 12 / 16 |

---

## 🏗️ Recommended Architecture for Ogun

```mermaid
flowchart TD
    UI["🎨 UI Layer (TypeScript: Svelte/React + Tailwind PWA)"]
    CLI["⌨️ CLI Binary ($ ogun — Rust clap)"]

    UI -->|"Web / PWA"| WASM["🌐 WebAssembly (ogun-core.wasm)"]
    UI -->|"Mobile (Tauri 2 / UniFFI)"| NATIVE["📱 Native Mobile Lib (ogun-core .so / .xcframework)"]
    CLI -->|"Direct Link"| CORE["🦀 ogun-core (Pure Rust Modular Crates)"]
    WASM --> CORE
    NATIVE --> CORE

    CORE -->|"Pure Rust (~90% of tools)"| PURE["Images, GIF Studio, PDF, Archives (.7z/zip), Crypto/Age, Hashes, Data, QR/Barcodes, EXIF, Math"]
    UI -.->|"Web-Native Exceptions (~5%)"| JSPLUG["📘 Prettier, SVGO, Tesseract.js"]
    NATIVE -.->|"Heavy Native Exceptions (~5%)"| FFMPEG_N["🎬 Native FFmpeg / Platform Media APIs"]
    WASM -.->|"Web Heavy Exceptions (~5%)"| FFMPEG_W["🎬 @ffmpeg/ffmpeg WASM / WebCodecs"]
```

### Why the Hybrid (**Rust Core + TypeScript UI**) Architecture Wins for Ogun

1. **90% of Ogun's tools are binary/media/crypto/parsing workloads** where Rust gives you **one pure-Rust codebase** that compiles cleanly to:
   - A tiny, instant-startup **CLI (`$ ogun`)**
   - **Native ARM64 iOS & Android** (no WebView RAM limits, true multi-GB streaming, full SIMD)
   - **Modular lazy-loaded WASM bundles** on the Web (split per tool group—e.g., `ogun-gif.wasm`, `ogun-pdf.wasm`, `ogun-crypto.wasm`—so users only download the 100–500 KB chunk for the tool they open!).
2. **TypeScript owns the UI** (mobile-first PWA + **Tauri 2 Mobile**), giving you fast iteration, responsive touch interfaces, and easy fallback to best-in-class JS tools (`SVGO`, `Prettier`, `Tesseract.js`, `@ffmpeg/ffmpeg`) where pure Rust isn't the best fit.
3. **Avoid React Native (Hermes) if going Pure TypeScript:** If you decide to skip Rust altogether and go **100% TypeScript** for maximum speed to MVP, pair it with **Capacitor (WebView) + Bun CLI**—not React Native—so every WASM and Canvas tool works uniformly across Web and Mobile.
