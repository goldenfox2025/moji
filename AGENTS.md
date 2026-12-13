# Moji (墨迹) — Developer & Agent Quickstart

Minimal, offline-first desktop writing app built with React 18 + Vite + Tiptap/ProseMirror + Zustand + Tauri v2.
Supports live Chinese/English switching (`中文` / `English`), three themes (`Light` / `Warm` / `Dark` / `System`), offline bundled fonts (`LXGW WenKai`, `Noto Serif SC`, `Noto Sans SC`, `JetBrains Mono`), CJK + ASCII auto-pairing, per-project `01/02` index or timestamp headers, per-entry starring, unified custom context menus, and same-project `/` references.

## Fast Build & Run on macOS

Prerequisites: Xcode Command Line Tools (`xcode-select --install`), Node.js 20+, Rust (`rustup`).

```bash
# Build Moji.app and open it immediately (skips slow DMG AppleScript):
npm run build:mac:open

# Or build and install to /Applications/Moji.app:
bash scripts/build-macos.sh --install
```

- Output bundle: `src-tauri/target/release/bundle/macos/Moji.app`
- `src-tauri/tauri.macos.conf.json` automatically configures `targets: ["app"]` and `productName: "Moji"` on macOS.
- Native macOS window chrome and `⌘` shortcuts work automatically (`src-tauri/src/lib.rs` disables window decorations only on `#[cfg(target_os = "windows")]`).
- Dev mode with hot reload: `npm run tauri -- dev`

## Build on Windows

```powershell
npm ci
npm run build:win
# Output binary: src-tauri/target/release/moji.exe
```

## Verify / Test

```bash
npx tsc --noEmit
npm test
npm run test:e2e
```

## Architecture & Data

- `src/App.tsx`: Persistent desktop shell, global hotkeys, zero-flash window reveal & entrance animation.
- `src/components/Home.tsx`: Minimal home & empty-library view with quick actions and recent entries.
- `src/components/Library.tsx`: Left sidebar tree (project folders + standalone docs, stationary right-aligned stars, search/sort, import, activity log, trash).
- `src/components/Editor.tsx`: Persistent single-instance Tiptap/ProseMirror editor (swaps `EditorState` synchronously before paint on switch), `/` same-project references, floating find/replace, selection format bubble.
- `src/components/ChapterList.tsx`: Drag-reorderable entry list & in-project search.
- `src/components/ContextMenu.tsx`: Unified custom right-click menus across editor, sidebar, inputs, and top-layer `<dialog>` modals.
- `src/components/Common.tsx`: Preferences modal (theme, `中文`/`English` toggle, bundled fonts, typography controls).
- `src/components/Dialogs.tsx`: New project, document info, version history snapshots, export (`.txt` / `.md` / `.json`), shortcuts.
- `src/utils/i18n.ts`: Zero-dependency Chinese/English dictionary & platform-aware shortcut labels.
- `src/utils/editorPairs.ts`: IME-safe CJK + ASCII symbol auto-pairing plugin.
- Local user data directory: `~/.moji/` (`library.json`, `projects/<id>.json`, `projects/<id>.history.json`).
