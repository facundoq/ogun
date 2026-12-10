# 🏗️ ogun Architecture Blueprint

> **Stack:** Hybrid **Rust Core & CLI** (`ogun-core` + `$ ogun`) + **TypeScript Web/Mobile UI** (**React + Vite + Tailwind CSS** PWA + **Capacitor** for iOS & Android).
>
> **Mobile Execution Model:** Lazy-loaded **Rust WASM in Web Workers** across both Web PWA and Capacitor, with **selective native Capacitor plugins** only for heavy/OS-bound tasks (FFmpeg video/audio, multi-GB file streaming, native camera/share/filesystem).

See also: [README.md](./README.md) (full tool catalog) · [RUST_VS_TYPESCRIPT.md](./RUST_VS_TYPESCRIPT.md) (language & crate compatibility checklist).

---

## 🗺️ 1. High-Level System Architecture

```mermaid
flowchart TB
    subgraph UI["🎨 Frontend App (apps/web — React + Vite + Tailwind + PWA)"]
        Views["Mobile-First Tool Views & Registry"]
        Engines["Unified Engine Router (TypeScript)"]
        Platform["Platform Adapter (File I/O, Share, Camera)"]
    end

    subgraph Workers["⚙️ Web Worker Pool (Zero-Copy Transferables)"]
        W_GIF["ogun-wasm-gif"]
        W_IMG["ogun-wasm-img"]
        W_PDF["ogun-wasm-pdf"]
        W_DOC["ogun-wasm-doc"]
        W_CRYPTO["ogun-wasm-crypto"]
        W_OTHER["ogun-wasm-text / archive / calc / barcode"]
        W_JS["JS-Native Adapters (Prettier, SVGO, Tesseract.js, @ffmpeg/ffmpeg)"]
    end

    subgraph Cap["📱 Capacitor Shell (iOS & Android)"]
        CapOS["Official Plugins (Filesystem, Share, Camera, Haptics)"]
        CapNative["Selective Native Plugin (FFmpeg, Multi-GB Streaming)"]
    end

    subgraph Rust["🦀 Rust Workspace (crates/)"]
        Core["Modular Pure-Rust Core Crates (ogun-*)"]
        CLI["⌨️ Native CLI Binary ($ ogun — clap + rayon)"]
    end

    Views --> Engines
    Views --> Platform
    Engines -->|"Default (Web + Mobile)"| Workers
    Engines -->|"Heavy/Large-File Mobile Override"| CapNative
    Platform -->|"Mobile"| CapOS
    Platform -->|"Web"| WebAPI["Browser APIs (File System, Clipboard, Web Share)"]

    W_GIF & W_IMG & W_PDF & W_DOC & W_CRYPTO & W_OTHER -->|"wasm32-unknown-unknown"| Core
    CLI -->|"Native static link"| Core
    CapNative -.->|"UniFFI / Native libs (Phase 3)"| Core
```

### Core Architectural Tenets

1. **Single Source of Truth in Rust:** ~90% of tool logic lives in pure-Rust domain crates (`crates/ogun-*`) with zero CLI, DOM, or OS-UI dependencies.
2. **Modular Lazy-Loaded WASM:** Never ship one monolithic multi-megabyte `.wasm` file. Each tool domain compiles to its own `.wasm` package (`ogun-wasm-gif`, `ogun-wasm-pdf`, etc.), downloaded on demand and cached offline by the PWA Service Worker.
3. **Never Block the Main Thread:** All WASM and JS-heavy processing runs inside dedicated **Web Workers** using transferable `ArrayBuffer`s (zero-copy ownership transfer) with structured progress and cancellation signals.
4. **Identical Web & Capacitor Runtime by Default:** Capacitor runs the exact same React PWA + Rust WASM Workers as the web app—giving instant feature parity with zero Swift/Kotlin boilerplate for 90%+ of tools.
5. **Selective Native Escape Hatch:** Only when WebView limits actually hurt UX (e.g., video transcoding with FFmpeg, files > 200 MB on iOS WKWebView, hardware camera/file-sharing) does the Engine Router seamlessly switch to a Capacitor native plugin.

---

## 📁 2. Monorepo Directory & Crate Layout

```text
ogun/
├── Cargo.toml                      # Rust workspace root + shared dependency versions & profiles
├── package.json                    # pnpm workspace root
├── pnpm-workspace.yaml
├── justfile                        # Unified dev/build/test/wasm/cap commands
├── README.md
├── ARCHITECTURE.md
├── RUST_VS_TYPESCRIPT.md
│
├── crates/
│   ├── ogun-common/                # Shared errors, Progress/Cancel traits, tool metadata, IO helpers
│   │
│   ├── # ── Pure-Rust Core Domain Crates (Mobile + WASM + CLI) ──
│   ├── ogun-doc/                   # Markdown/HTML/DOCX/BibTeX/CSV/JSON/YAML/TOML/XML/XLSX
│   ├── ogun-pdf/                   # PDF merge, split, extract images, compress, rotate, watermark, img→PDF
│   ├── ogun-img/                   # Image convert, compress, resize, crop, chroma key, filters, framing, EXIF, favicons
│   ├── ogun-gif/                   # Full 10-tool GIF & Animation Studio (gif, gifski, tiny-skia, imageproc)
│   ├── ogun-text/                  # Formatters, counters, case, diff, regex, cron, fake data, slug, diacritics
│   ├── ogun-crypto/                # Hashes (BLAKE3/SHA/MD5), UUID/ULID/NanoID, JWT, Base64/58/Hex, Age/AES, SSH/GPG
│   ├── ogun-archive/               # .zip, .tar, .gz, .7z (pure Rust via sevenz-rust)
│   ├── ogun-calc/                  # Scientific/prog calc, units, dates/TZ, chmod, IP/CIDR, WCAG, aspect ratio
│   ├── ogun-barcode/               # QR + EAN-13/UPC-A/Code 128/DataMatrix encode & decode (rxing)
│   ├── ogun-ml/                    # Optional pure-Rust ML (tract-onnx bg removal, ocrs OCR)
│   │
│   ├── # ── Native CLI Binary ──
│   ├── ogun-cli/                   # `$ ogun` binary (clap, indicatif progress, rayon, stdin/stdout pipes)
│   │
│   └── # ── Thin Per-Domain WASM Wrappers (wasm-bindgen) ──
│       ├── ogun-wasm-doc/
│       ├── ogun-wasm-pdf/
│       ├── ogun-wasm-img/
│       ├── ogun-wasm-gif/
│       ├── ogun-wasm-text/
│       ├── ogun-wasm-crypto/
│       ├── ogun-wasm-archive/
│       ├── ogun-wasm-util/         # Combines small crates: calc + barcode
│       └── ogun-wasm-ml/           # Isolated heavy crate for optional AI/OCR
│
├── packages/
│   ├── wasm/                       # Generated wasm-pack outputs (gitignored or built in CI)
│   │   ├── gif/
│   │   ├── img/
│   │   ├── pdf/
│   │   └── ...
│   └── capacitor-ogun-native/      # Phase 3: Custom Capacitor plugin (native FFmpeg + multi-GB streaming)
│
└── apps/
    └── web/                        # React + Vite + TypeScript + Tailwind CSS + PWA + Capacitor
        ├── capacitor.config.ts
        ├── vite.config.ts          # vite-plugin-pwa + vite-plugin-wasm + top-level-await
        ├── index.html
        ├── public/                 # App icons, manifest assets
        ├── ios/                    # Capacitor iOS project
        ├── android/                # Capacitor Android project
        └── src/
            ├── main.tsx
            ├── App.tsx
            ├── registry/           # Tool catalog metadata, search index, CLI snippet generator
            ├── engines/            # Unified async TS interfaces (WASM Worker / JS / Native router)
            ├── workers/            # Per-domain Web Workers + typed RPC & cancellation protocol
            ├── platform/           # Web vs Capacitor adapters (Files, Share, Camera, Clipboard, Storage)
            ├── styles/             # Semantic theme CSS variables (tokens.css) & Tailwind @theme
            ├── components/ui/      # Canonical shared UI primitives (ToolShell, Dropzone, PreviewCanvas, etc.)
            └── tools/              # Feature folders per tool (UI + option state + preview)
                ├── gif-reverse/
                ├── img-resize/
                ├── pdf-merge/
                ├── crypto-hash/
                └── ...
```

---

## 🦀 3. Rust Core Design & Conventions

### 3.1 Strict Pure-Core Boundary (`ogun-common`)

Every domain crate (`ogun-gif`, `ogun-pdf`, etc.) follows a strict I/O-agnostic contract so it works identically on **CLI** (streaming files/pipes) and **WASM** (in-memory `Vec<u8>` or chunked streams):

```rust
// crates/ogun-common/src/lib.rs
use serde::{Deserialize, Serialize};
use thiserror::Error;

#[derive(Debug, Error, Serialize)]
pub enum OgunError {
    #[error("Invalid input: {0}")]
    InvalidInput(String),
    #[error("Unsupported format: {0}")]
    UnsupportedFormat(String),
    #[error("Operation cancelled")]
    Cancelled,
    #[error("Processing failed: {0}")]
    Processing(String),
}

pub type Result<T> = std::result::Result<T, OgunError>;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Progress {
    pub current: u64,
    pub total: Option<u64>,
    pub stage: String,
}

/// Return `false` to cancel an in-flight operation cleanly.
pub trait ProgressSink {
    fn report(&mut self, progress: Progress) -> bool;
}
```

- **No `std::fs` inside core algorithms:** Core functions accept `&[u8]` or `R: Read + Seek` / `W: Write`. Only `ogun-cli` touches filesystem paths, globs, and stdin/stdout.
- **Serializable Options & Outputs:** Every tool's input options struct and structured result (e.g., `GifMetadata`, `HashResult`) derives `serde::Serialize` + `serde::Deserialize` so CLI flags, WASM JS objects (`serde-wasm-bindgen`), and JSON output (`ogun ... --json`) stay 100% consistent.
- **No C/C++ build dependencies in core crates:** Enforce `cargo check --target wasm32-unknown-unknown` in CI for every `crates/ogun-*` core crate so a C-FFI crate can never accidentally sneak in.
- **Feature-gated parallelism:** Core crates use optional `parallel` feature (`rayon`) enabled by `ogun-cli` (native multi-core), disabled by default on `wasm32-unknown-unknown` (avoiding `SharedArrayBuffer` / COOP-COEP requirements for baseline tools).

### 3.2 CLI Architecture (`crates/ogun-cli`)

- Built with **`clap` (derive)** using nested domain subcommands mirroring the web categories:
  ```bash
  ogun gif reverse input.gif -o reversed.gif
  ogun img resize photo.jpg --width 1080 --format webp -o out.webp
  ogun pdf merge a.pdf b.pdf -o combined.pdf
  ogun crypto hash --algo blake3 large.iso
  cat data.json | ogun text fmt --lang json
  ```
- **Unix-friendly:** Supports piping via `-` (stdin/stdout), `--json` for machine-readable metadata/inspector outputs, glob/batch inputs, and `indicatif` progress bars wired to `ProgressSink`.
- **Single Static Binary:** Links all pure-Rust crates natively (`opt-level = 3`, LTO) with instant startup (< 10 ms).

### 3.3 Per-Domain WASM Crates (`crates/ogun-wasm-*`)

Splitting WASM wrappers by domain keeps initial web load tiny and makes offline caching granular:

| WASM Package | Wraps Core Crate(s) | Estimated Gzip/Brotli Size |
| :--- | :--- | :---: |
| `ogun-wasm-crypto` | `ogun-crypto` | ~120–250 KB |
| `ogun-wasm-text` | `ogun-text` | ~150–400 KB |
| `ogun-wasm-util` | `ogun-calc` + `ogun-barcode` | ~200–450 KB |
| `ogun-wasm-archive` | `ogun-archive` | ~200–350 KB |
| `ogun-wasm-doc` | `ogun-doc` | ~300–600 KB |
| `ogun-wasm-pdf` | `ogun-pdf` | ~250–500 KB |
| `ogun-wasm-img` | `ogun-img` | ~400–900 KB |
| `ogun-wasm-gif` | `ogun-gif` | ~400–800 KB |
| `ogun-wasm-ml` | `ogun-ml` *(loaded only on ML tools)* | ~800 KB–1.5 MB (+ on-demand model weights) |

**WASM Cargo Profile (`Cargo.toml`):**

```toml
[profile.wasm-release]
inherits = "release"
opt-level = "z"       # Optimize for smallest .wasm binary
lto = true            # Cross-crate link-time optimization
codegen-units = 1
panic = "abort"       # Strip unwinding tables
strip = true
```

Post-processed with `wasm-opt -Oz --enable-simd` (where supported) during build.

---

## ⚛️ 4. Frontend PWA + Capacitor Architecture (`apps/web`)

### 4.1 Tech Stack

- **Framework:** React 19 + TypeScript (strict mode) + Vite
- **Styling:** Tailwind CSS (mobile-first responsive layout, bottom navigation / touch-friendly controls, dark/light theme)
- **Routing:** React Router or TanStack Router (code-split per tool route so unused tool UIs aren't loaded)
- **Offline / PWA:** `vite-plugin-pwa` (Workbox)
  - **Precache:** App shell (HTML/JS/CSS) + tool registry index (instant offline boot).
  - **Runtime Cache (CacheFirst):** Per-domain `.wasm` bundles cached permanently on first use of any tool in that domain, plus an optional *"Download all offline packs"* button in Settings!
  - **On-Demand Model Cache:** Large AI/OCR weights (RMBG ONNX, Tesseract language packs) stored in Cache Storage / IndexedDB / Capacitor Filesystem with visible download size & clear-cache controls.
- **Mobile Wrapper:** **Capacitor** (iOS & Android)
  - Official plugins: `@capacitor/filesystem`, `@capacitor/share`, `@capacitor/camera`, `@capacitor/clipboard`, `@capacitor/haptics`, `@capacitor/app`.

### 4.2 Engine Router & Web Worker Protocol

Every tool UI calls a single typed engine interface—it never imports `.wasm` or Capacitor plugins directly:

```ts
// apps/web/src/engines/types.ts
export interface ToolExecutionOptions {
  signal?: AbortSignal;
  onProgress?: (progress: { current: number; total?: number; stage: string }) => void;
}

export interface GifEngine {
  analyze(bytes: Uint8Array, opts?: ToolExecutionOptions): Promise<GifMetadata>;
  reverse(bytes: Uint8Array, opts?: ToolExecutionOptions): Promise<Uint8Array>;
  changeSpeed(bytes: Uint8Array, factor: number, opts?: ToolExecutionOptions): Promise<Uint8Array>;
}
```

**How Worker execution stays fast and crash-resistant on mobile:**

1. **Lazy Worker Spawning:** Workers are instantiated only when a user opens a tool in that domain, and terminated after idle timeout (e.g., 2 minutes) to free WebView RAM on iOS/Android.
2. **Zero-Copy Transferables:** `Uint8Array.buffer` is transferred (`postMessage(msg, [bytes.buffer])`) rather than cloned, cutting peak memory usage in half for large images/GIFs/PDFs.
3. **True Cancellation:** If a user cancels a heavy operation (e.g., GIF optimization or large archive compression), the controller either triggers cooperative cancellation or terminates and respawns the worker cleanly.

### 4.3 Unified Tool Registry & CLI Parity

Every tool registers a single metadata descriptor in `apps/web/src/registry/`:

- `id`, `name`, `category`, `emoji`, `keywords` (for instant local fuzzy search)
- `engineDomain` (e.g., `'gif'`, `'pdf'`, `'crypto'`)
- `acceptedMimeTypes` / `extensions`
- `cliTemplate(options)` — renders the exact `$ ogun ...` equivalent command right in the UI so power users can copy/script any workflow they prototype visually!

---

## 🎨 5. UI Design System & Style Guidelines

To ensure all 60+ tools feel like **one cohesive, precision workbench** rather than a collection of unrelated mini-apps, every tool UI **must** adhere to these visual tokens, layout rules, and shared primitives.

### 5.1 Visual Identity ("Forge & Precision")

- **Aesthetic:** Clean, utilitarian, high-contrast workbench inspired by precision instruments—zero visual clutter, flat hairline borders instead of heavy shadows, crisp typography, and generous breathing room.
- **Theme Support:** First-class **Light**, **Dark**, and **System** modes powered strictly by semantic CSS variables (mapped to Tailwind CSS `@theme` tokens). **Never hardcode raw hex or Tailwind palette classes** (e.g., `bg-gray-100`, `text-orange-500`) directly inside tool screens—always use semantic tokens.

| Semantic Token | Light Mode | Dark Mode | Usage |
| :--- | :--- | :--- | :--- |
| `--surface-canvas` | `#F8FAFC` (Slate 50) | `#09090B` (Zinc 950) | App background |
| `--surface-card` | `#FFFFFF` | `#18181B` (Zinc 900) | Primary cards, panels, dropzones |
| `--surface-subtle` | `#F1F5F9` (Slate 100) | `#27272A` (Zinc 800) | Inputs, code panes, preview matte, badges |
| `--border-default` | `#E2E8F0` (Slate 200) | `#27272A` (Zinc 800) | 1px structural dividers & card borders |
| `--border-strong` | `#CBD5E1` (Slate 300) | `#3F3F46` (Zinc 700) | Hover borders, active inputs |
| `--text-primary` | `#0F172A` (Slate 900) | `#FAFAFA` (Zinc 50) | Headings, labels, primary values |
| `--text-muted` | `#475569` (Slate 600) | `#A1A1AA` (Zinc 400) | Descriptions, helper text, metadata |
| `--accent` *(Forge Ember)* | `#EA580C` (Orange 600) | `#FB923C` (Orange 400) | Primary CTAs, active tabs, focus rings, sliders |
| `--accent-soft` | `#FFF7ED` (Orange 50) | `#431407` (Orange 950) | Selected chips, drag-over dropzone tint |
| `--status-success` | `#059669` (Emerald 600) | `#34D399` (Emerald 400) | Savings badges (`-72%`), valid JSON, copied state |
| `--status-warning` | `#D97706` (Amber 600) | `#FBBF24` (Amber 400) | Large file warnings, lossy alerts |
| `--status-danger` | `#DC2626` (Rose 600) | `#F87171` (Rose 400) | Errors, destructive/clear actions |

### 5.2 Typography, Spacing & Geometry

- **Fonts (Offline-Safe):**
  - **UI Sans:** `Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif` (bundled locally in `public/fonts` for 100% offline parity).
  - **Monospace:** `JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, monospace` — mandatory for hashes, code/JSON, hex colors, CLI commands, regex, and numeric readouts.
  - **Tabular Numerals (`tabular-nums`):** Required on all counters, file sizes, timestamps, FPS, dimensions, and progress percentages to prevent layout jitter during live updates.
- **Type Scale:**
  - Tool Title: `text-xl sm:text-2xl font-semibold tracking-tight`
  - Section Heading / Panel Label: `text-xs font-semibold uppercase tracking-wider text-muted`
  - Body / Control Label: `text-sm font-medium`
  - Helper / Metadata: `text-xs text-muted`
- **Spacing & Radii (4px Base Grid):**
  - Outer page padding: `px-4 py-4 sm:px-6 sm:py-6`, max container width `max-w-6xl mx-auto`.
  - Card padding: `p-4 sm:p-5`, standard stack gap `gap-4`, tight control gap `gap-2.5`.
  - Border radii: `rounded-2xl` (16px) for outer cards & dropzones · `rounded-xl` (12px) for buttons, inputs & preview frames · `rounded-lg` (8px) for badges & small icon buttons · `rounded-full` for pills & toggles.
  - Elevation: Flat `border border-default` by default; `shadow-sm` reserved strictly for sticky bottom action bars, popovers, and the global `⌘K` command palette.

### 5.3 Universal Tool Page Anatomy (`<ToolShell />`)

**Every tool** in `apps/web/src/tools/` **must** wrap its UI inside `<ToolShell />` so navigation, headers, spacing, and mobile ergonomics stay identical across all categories:

```text
┌─────────────────────────────────────────────────────────────────────┐
│ [← Back / ⌘K Search]          🛠️ ogun          [Offline ✓] [Theme] │  ← Global App Bar
├─────────────────────────────────────────────────────────────────────┤
│ 🎞️ Reverse a GIF Animation               [🔒 Local] [$ ogun gif...] │  ← Tool Header + CLI Copy
│ Quickly reverse all frames in an animated GIF.                      │
├──────────────────────────────┬──────────────────────────────────────┤
│ INPUT & OPTIONS (5/12)       │ LIVE PREVIEW & OUTPUT (7/12)         │  ← Desktop: 2-Column Split
│ ┌──────────────────────────┐ │ ┌──────────────────────────────────┐ │    Mobile: Stacked Vertical
│ │  📤 Drop file or browse  │ │ │   [Checkerboard] [Before/After]  │ │
│ │  sample.gif · 1.4 MB     │ │ │                                  │ │
│ └──────────────────────────┘ │ │         [ Live Preview ]         │ │
│                              │ │                                  │ │
│ OPTIONS                      │ └──────────────────────────────────┘ │
│ • Loop Mode: [Infinite ▾]    │ 48 frames · 1.4 MB → 1.1 MB (-21%)  │  ← ResultStatBar
│ • Speed:     [━━━●━━] 1.0×   │                                      │
│ ▸ Advanced Options           │ [ ⬇ Save ]  [ ↗ Share ]  [ 📋 Copy ] │  ← ActionBar (Sticky on Mobile)
└──────────────────────────────┴──────────────────────────────────────┘
```

1. **Tool Header:** Emoji + Title, 1-line description, a subtle `🔒 Local` badge (reinforcing offline privacy), and a compact expandable **`$ ogun ...` CLI pill** that lets users copy the exact terminal command for their current options.
2. **Progressive Disclosure in Options:** Show **at most 3–4 primary controls** above the fold. Place power-user settings (e.g., dithering algorithm, interlacing, compression level, custom alphabet) inside a collapsed **`<AdvancedOptions />`** accordion.
3. **Preview Surface (`<PreviewCanvas />`):** All visual tools (Images, GIFs, SVGs, QR/Barcodes, PDFs) share one preview frame featuring:
   - Toggleable **checkerboard / light / dark** background matte (essential for transparent PNGs/GIFs).
   - **Before / After** split or toggle view for compression, filters, and background removal.
   - **Play / Pause & Frame Scrubber** built in for all animated GIF/Video tools.
4. **Sticky Mobile Action Bar:** On viewports `< lg`, the primary CTA (`Convert`, `Reverse`, `Save`, `Share`) docks cleanly to the bottom with iOS/Android safe-area bottom padding so it is always reachable with one thumb.

### 5.4 Canonical Shared Component Library (`apps/web/src/components/ui/`)

Individual tools **must not** invent custom buttons, sliders, dropzones, or error banners. Compose strictly from these shared primitives:

| Component | Responsibility & Consistent Behavior |
| :--- | :--- |
| `<ToolShell />` | Enforces page header, responsive 2-zone grid, mobile sticky bar, and CLI snippet drawer |
| `<FileDropzone />` | Unified drag-and-drop + browse + clipboard paste (`Ctrl+V`) + Capacitor native file picker + file chips with metadata |
| `<TextWorkbench />` | Dual-pane (or stacked mobile) monospace input/output editor with Paste, Clear, Copy, Download, and line/char stats |
| `<OptionGroup />` & `<AdvancedAccordion />` | Consistent label alignment, helper tooltips, and collapsible advanced settings |
| `<SliderField />` | Range slider paired with an editable `tabular-nums` numeric pill and quick reset-to-default |
| `<SegmentedControl />` | Tactile pill selector for 2–5 mutually exclusive modes (e.g., `JPG \| PNG \| WebP \| AVIF`) |
| `<PreviewCanvas />` | Zoomable media preview with transparency matte switcher, Before/After compare, and animation transport controls |
| `<ResultStatBar />` | Standardized summary strip (`Before → After`, `% delta` in emerald/amber, dimensions, frame count, execution time in `ms`) |
| `<ProgressOverlay />` | Determinate progress bar wired to Rust `ProgressSink` (`stage` + `%`) with a mandatory **Cancel** button |
| `<ActionBar />` | Primary CTA button (accent fill), secondary Save/Share/Copy buttons, and automatic Capacitor Share integration |
| `<ErrorBanner />` | Friendly inline error card mapped from `OgunError` with recovery hint (never raw stack traces or `window.alert`) |
| `<CommandPalette />` | Global `⌘K` / `Ctrl+K` (and mobile search bar) instant fuzzy finder across all 60+ tools, categories, and recent tools |

### 5.5 Interaction, Mobile Ergonomics & Accessibility Rules

- **Instant vs. Explicit Execution:**
  - **Sub-100 ms tools** (text counters, case converters, hashes of text, calculators, color/unit converters, regex, JSON/YAML) execute **live as you type** (debounced ~100 ms) with no "Run" button required.
  - **Heavy media/binary tools** (GIF studio, image batching, PDF manipulation, archives, video, AI/OCR) show an explicit primary CTA button—or an opt-in *"Auto-preview"* toggle for fast previews—to avoid thrashing mobile batteries.
- **Touch & Capacitor Polish:**
  - Minimum interactive hit area: **`44×44 px`** (`min-h-11 min-w-11`) on all mobile controls.
  - Respect safe-area insets (`pt-[env(safe-area-inset-top)]`, `pb-[env(safe-area-inset-bottom)]`) and disable rubber-band bounce (`overscroll-behavior: none`) inside Capacitor.
  - Subtle **haptic feedback** (`@capacitor/haptics` `ImpactStyle.Light`) on copy success, processing completion, and destructive resets.
- **Accessibility (WCAG 2.1 AA):**
  - Minimum `4.5:1` contrast for text and `3:1` for UI controls/borders across both Light and Dark themes.
  - Visible keyboard focus rings (`focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2`) on every interactive element.
  - Honor `prefers-reduced-motion`: disable decorative transitions and default animated GIF previews to paused with a clear Play button when reduced motion is enabled.

---

## 🔌 6. Handling Platform Exceptions (~10% of Tools)

Not every tool fits pure-Rust `wasm32-unknown-unknown`. ogun handles exceptions cleanly behind the **Engine Router**:

| Tool / Scenario | Web (PWA) Implementation | Mobile (Capacitor) Implementation | CLI (`$ ogun`) Implementation |
| :--- | :--- | :--- | :--- |
| **Video & Audio (FFmpeg)** | `@ffmpeg/ffmpeg` WASM (single-threaded fallback when COOP/COEP unavailable) + WebCodecs | Native Capacitor FFmpeg / AVFoundation & MediaCodec plugin (Phase 3); falls back to WASM early on | Native `ffmpeg` bindings or bundled/system `ffmpeg` |
| **Multi-GB Files (> 200 MB on Mobile)** | Chunked `File.slice()` streaming into WASM Worker (hashing, Age encryption) | Native Capacitor plugin backed by `ogun-core` via **UniFFI** streaming directly from disk (avoids iOS WKWebView ~1–2 GB RAM cap) | Native Rust `BufReader` / `BufWriter` streaming |
| **SVG Optimizer (`SVGO`)** | `svgo/browser` in JS Web Worker | Same (`svgo/browser` in Web Worker) | Pure-Rust `oxvg` (or optional JS/Node bridge) |
| **Code Formatting (JS/HTML/CSS/SQL)** | `prettier/standalone` + `sql-formatter` (or `ogun-wasm-text`) | Same | `ogun-text` (`biome` / `sqlformat` / `lightningcss`) |
| **Multi-language OCR** | `tesseract.js` (100+ languages, on-demand `.traineddata` cache) or `ogun-wasm-ml` (`ocrs`) | `tesseract.js` or native Vision/MLKit plugin | `ogun-ml` (`ocrs`) or optional Tesseract |
| **Lossy WebP / Fast AVIF Decode** | `@jsquash/webp` & `@jsquash/avif` WASM adapters | Same | Native `libwebp` / `ravif` / `rav1d` |
| **AI Background Removal** | `@imgly/background-removal` (WebGPU/WASM) or `ogun-wasm-ml` (`tract-onnx`) | WebGL/WASM or CoreML/NNAPI native plugin (Phase 3) | `ogun-ml` (`ort` / `tract-onnx`) |

---

## 🛠️ 7. Build, Developer Experience & Testing Strategy

### 7.1 Task Runner (`justfile`)

Standardize all cross-language commands in a root `justfile`:

- `just dev` — Starts Vite dev server + watches Rust WASM crates (`cargo-watch` / `wasm-pack`)
- `just build-wasm [domain]` — Compiles `crates/ogun-wasm-*` with `wasm-pack --target web` + runs `wasm-opt -Oz` into `packages/wasm/`
- `just build-cli` — Builds release `$ ogun` native binary
- `just build-web` — Builds WASM packs + Vite PWA bundle
- `just cap-sync` — Runs `build-web` + `npx cap sync ios android`
- `just check-wasm` — Verifies every pure-Rust core crate compiles for `wasm32-unknown-unknown`
- `just test` — Runs Rust unit/integration tests + `wasm-bindgen-test` + Vitest

### 7.2 Testing Pyramid

1. **Rust Core Unit & Golden Tests (`cargo test`):** Byte-exact fixture tests (sample PDFs, animated GIFs, PNGs, `.7z` archives, BibTeX files) run in milliseconds.
2. **WASM Parity Tests (`wasm-bindgen-test --headless --chrome`):** Verifies the compiled `.wasm` bindings produce identical outputs to native Rust.
3. **CLI Integration Tests (`assert_cmd` + `predicates`):** Verifies subcommands, exit codes, stdin/stdout piping, and `--json` output.
4. **Web UI & Offline Tests (Vitest + Playwright):** Tests Worker RPC, cancellation, offline Service Worker caching, and mobile viewport layouts.
5. **Capacitor Device Smoke Tests:** Verifies file picker, share sheet export, camera permissions, and memory stability on physical iOS/Android devices.

---

## 🗺️ 8. Phased Implementation Roadmap

### Phase 0 — Monorepo Foundation & Vertical Slice
- Initialize Cargo workspace (`crates/ogun-common`, `crates/ogun-cli`) + `pnpm` workspace (`apps/web` with React + Vite + Tailwind + `vite-plugin-pwa` + Capacitor).
- Implement **2 representative pilot crates** to validate both text/binary and media pipelines end-to-end:
  1. `ogun-crypto` (BLAKE3/SHA-256 hashing + UUID/ULID + Password generator)
  2. `ogun-gif` (GIF inspector/analyzer + GIF reverser + speed changer)
- Build `ogun-wasm-crypto` & `ogun-wasm-gif`, wire up the lazy Web Worker pool, build the mobile-first PWA shell + tool search + CLI command preview, and verify `npx cap sync` on iOS/Android.

### Phase 1 — Everyday Text, Data, Crypto & Calculator Suites
- Complete `ogun-crypto`, `ogun-text`, `ogun-calc`, `ogun-doc` (CSV/JSON/YAML/TOML/XML/BibTeX/Markdown/XLSX), and `ogun-barcode` (QR + Barcodes).
- Integrate JS-native Worker adapters (`SVGO`, `Prettier`) behind the Engine Router.
- Ship full offline PWA caching + *"Download all offline packs"* settings UI.

### Phase 2 — Media, GIF Studio, PDF & Archive Powerhouses
- Complete all 10 tools in `ogun-gif` (frame editor, sprite sheets, quantizer/dithering, canvas/shape masks, chroma key, filters/redaction, text/timers, placeholder generators).
- Complete `ogun-img` (convert, compress, SIMD resize, filters/redaction, EXIF strip, favicon pack).
- Complete `ogun-pdf` (merge, split, extract images, compress, rotate, watermark, img→PDF) and `ogun-archive` (`.zip`, `.tar`, `.gz`, `.7z`).

### Phase 3 — Heavy Video/Audio, Local AI & Native Mobile Acceleration
- Add Video & Audio Processing (`@ffmpeg/ffmpeg` / WebCodecs on Web; native FFmpeg adapter on CLI & Capacitor).
- Add on-demand cached local AI/OCR models (Background Removal + OCR).
- Introduce `packages/capacitor-ogun-native` (UniFFI Rust bridge) for multi-GB mobile file streaming (hashing, Age encryption, large archives) to bypass iOS WKWebView RAM caps.
