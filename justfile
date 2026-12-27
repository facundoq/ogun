set shell := ["bash", "-euo", "pipefail", "-c"]

wasm_domains := "crypto gif img pdf archive text util doc"
core_crates := "ogun-common ogun-media-core ogun-crypto ogun-gif ogun-img ogun-pdf ogun-archive ogun-text ogun-calc ogun-barcode ogun-doc"

default:
    @just --list

# Verify every pure-Rust core crate compiles to wasm32-unknown-unknown
check-wasm:
    @for crate in {{core_crates}}; do \
        echo "==> Checking $crate for wasm32-unknown-unknown"; \
        cargo check -p "$crate" --target wasm32-unknown-unknown; \
    done

# Build a single WASM domain wrapper and optimize with wasm-opt -Oz
build-wasm domain:
    #!/usr/bin/env bash
    set -euo pipefail
    crate="crates/ogun-wasm-{{domain}}"
    out_dir="$(pwd)/packages/wasm/{{domain}}"
    pub_dir="$(pwd)/apps/web/public/wasm/{{domain}}"
    mkdir -p "$out_dir" "$pub_dir"
    echo "==> Building $crate -> $out_dir"
    CARGO_PROFILE_RELEASE_OPT_LEVEL=z \
    CARGO_PROFILE_RELEASE_LTO=true \
    CARGO_PROFILE_RELEASE_CODEGEN_UNITS=1 \
    CARGO_PROFILE_RELEASE_PANIC=abort \
    wasm-pack build "$crate" --target web --release --out-dir "$out_dir" --out-name "ogun_wasm_{{domain}}"
    rm -f "$out_dir/.gitignore" "$out_dir/package.json"
    wasm_file="$out_dir/ogun_wasm_{{domain}}_bg.wasm"
    if command -v wasm-opt >/dev/null 2>&1; then
        echo "==> Optimizing $wasm_file with wasm-opt -Oz"
        wasm-opt -Oz --enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext --enable-mutable-globals --enable-reference-types --enable-multivalue "$wasm_file" -o "${wasm_file}.opt"
        mv "${wasm_file}.opt" "$wasm_file"
    fi
    cp -f "$out_dir/"* "$pub_dir/"
    raw_bytes=$(wc -c < "$wasm_file")
    gz_bytes=$(gzip -c "$wasm_file" | wc -c)
    echo "==> {{domain}}: raw=${raw_bytes}B, gzip=${gz_bytes}B"

# Build all WASM domain packages
build-wasm-all:
    @for domain in {{wasm_domains}}; do \
        just build-wasm "$domain"; \
    done

# Build native release CLI binary
build-cli:
    cargo build --release -p ogun-cli

# Build WASM packs and lightweight Vite PWA bundle (on-demand FFmpeg & Tesseract langs)
build-web: build-wasm-all
    pnpm --filter @ogun/web build

# Build WASM packs and full offline Vite bundle (bundled FFmpeg WASM + all Tesseract language packs)
build-web-offline: build-wasm-all
    pnpm --filter @ogun/web build:offline

# Start Vite dev server
dev:
    pnpm --filter @ogun/web dev

# Run all Rust unit tests, CLI integration tests, and Vitest frontend tests
test:
    cargo test --workspace
    pnpm --filter @ogun/web typecheck
    pnpm --filter @ogun/web test

# Format, clippy, rustdoc, doc-tests, and frontend typecheck
lint:
    cargo fmt --all -- --check
    cargo fmt --manifest-path packages/capacitor-ogun-native/rust/Cargo.toml -- --check
    cargo clippy --workspace --all-targets -- -D warnings
    cargo clippy --manifest-path packages/capacitor-ogun-native/rust/Cargo.toml --all-targets -- -D warnings
    RUSTDOCFLAGS="-D warnings" cargo doc --workspace --no-deps
    RUSTDOCFLAGS="-D warnings" cargo doc --manifest-path packages/capacitor-ogun-native/rust/Cargo.toml --no-deps
    cargo test --workspace --doc
    pnpm --filter @ogun/web typecheck

# Build offline web assets (with bundled FFmpeg & Tesseract) and sync Capacitor Android, iOS & Desktop shells
cap-sync: build-web-offline
    cd apps/web && npx cap sync android && npx cap sync ios && npx cap sync @capawesome/capacitor-electron

# Sync Android shell with bundled FFmpeg & Tesseract
cap-sync-android: build-web-offline
    cd apps/web && npx cap sync android

# Sync iOS shell with bundled FFmpeg & Tesseract
cap-sync-ios: build-web-offline
    cd apps/web && npx cap sync ios

# Sync Desktop Electron shell with bundled FFmpeg & Tesseract
cap-sync-desktop: build-web-offline
    cd apps/web && npx cap sync @capawesome/capacitor-electron

# Package Linux desktop installers (.AppImage, .deb & .flatpak) with bundled FFmpeg & Tesseract
pack-desktop-linux: cap-sync-desktop
    cd apps/web/electron && npm run pack:linux

# Package Linux Flatpak bundle (.flatpak, zero network permissions)
pack-desktop-flatpak: cap-sync-desktop
    cd apps/web/electron && npm run pack:flatpak

# Package Windows desktop installers (NSIS & portable .exe) with bundled FFmpeg & Tesseract
pack-desktop-win: cap-sync-desktop
    cd apps/web/electron && npm run pack:win

# Build web app for GitHub Pages (custom domain root /) and push to the gh-pages branch
deploy-pages base="/":
    #!/usr/bin/env bash
    set -euo pipefail
    VITE_BASE_PATH="{{base}}" pnpm --filter @ogun/web build
    cp apps/web/dist/index.html apps/web/dist/404.html
    touch apps/web/dist/.nojekyll
    obj_fmt=$(git rev-parse --show-object-format)
    remote_url=$(git remote get-url origin)
    tmp_dir=$(mktemp -d)
    trap 'rm -rf "$tmp_dir"' EXIT
    cp -a apps/web/dist/. "$tmp_dir/"
    cd "$tmp_dir"
    git init --object-format="$obj_fmt" -b gh-pages
    git add -A
    git commit -m "Deploy ogun webapp to GitHub Pages"
    git push --force "$remote_url" gh-pages:gh-pages
