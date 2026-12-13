#!/usr/bin/env bash
set -euo pipefail

# One-command fast macOS build for Moji (.app bundle, skips slow/fragile DMG AppleScript).
# Usage:
#   bash scripts/build-macos.sh           # Build Moji.app
#   bash scripts/build-macos.sh --open    # Build and open Moji.app
#   bash scripts/build-macos.sh --install # Build, copy to /Applications/Moji.app, and open

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# Make Homebrew & Rustup available in non-interactive/agent shells.
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.cargo/bin:$PATH"
[ -f "$HOME/.cargo/env" ] && . "$HOME/.cargo/env"

if [ "$(uname -s)" != "Darwin" ]; then
  echo "Error: build-macos.sh must run on macOS." >&2
  exit 1
fi

if ! xcode-select -p >/dev/null 2>&1; then
  echo "Missing Xcode Command Line Tools. Run: xcode-select --install" >&2
  exit 1
fi
if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "Missing Node.js (20+ recommended). Install via: brew install node" >&2
  exit 1
fi
if ! command -v cargo >/dev/null 2>&1; then
  echo "Missing Rust toolchain. Install via: curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y" >&2
  exit 1
fi

OPEN_APP=0
INSTALL_APP=0
for arg in "$@"; do
  case "$arg" in
    --open) OPEN_APP=1 ;;
    --install) INSTALL_APP=1; OPEN_APP=1 ;;
    *) echo "Unknown flag: $arg" >&2; exit 1 ;;
  esac
done

# Install JS dependencies only when missing or package-lock.json changed.
LOCK_STAMP="node_modules/.moji-lock-stamp"
if [ ! -d node_modules ] || [ ! -f "$LOCK_STAMP" ] || [ package-lock.json -nt "$LOCK_STAMP" ]; then
  echo "[1/2] Installing npm dependencies..."
  npm ci --no-audit --no-fund
  touch "$LOCK_STAMP"
else
  echo "[1/2] node_modules up to date, skipping npm ci."
fi

echo "[2/2] Building Moji.app..."
npx tauri build --bundles app

APP_PATH="$ROOT/src-tauri/target/release/bundle/macos/Moji.app"
if [ ! -d "$APP_PATH" ]; then
  APP_PATH="$(find "$ROOT/src-tauri/target/release/bundle/macos" -maxdepth 1 -name '*.app' | head -n 1)"
fi

if [ -z "$APP_PATH" ] || [ ! -d "$APP_PATH" ]; then
  echo "Build finished, but .app bundle was not found under src-tauri/target/release/bundle/macos." >&2
  exit 1
fi

echo "Built: $APP_PATH"

if [ "$INSTALL_APP" -eq 1 ]; then
  rm -rf "/Applications/Moji.app"
  cp -R "$APP_PATH" "/Applications/Moji.app"
  APP_PATH="/Applications/Moji.app"
  echo "Installed: $APP_PATH"
fi

if [ "$OPEN_APP" -eq 1 ]; then
  open "$APP_PATH"
fi
