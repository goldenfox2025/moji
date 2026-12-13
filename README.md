<div align="center">

<img src="./public/studio.svg" alt="Moji icon" width="56" height="56" />

# Moji · 墨迹

**A minimal, offline-first desktop writing app built with Tauri v2, React, and Tiptap.**

English · [简体中文](./README.zh-CN.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS-lightgrey.svg)](#build-from-source)

</div>

![Moji Dark Editor](./docs/screenshots/dark.png)

Moji is a quiet writing space that stays out of your way. No accounts, no cloud sync, no genre templates, and no visual clutter — just a steady canvas, local files in `~/.moji`, and thoughtful typography tuned for both Chinese and English prose.

## Features

- **Zero-flicker editing & switching** — A single persistent ProseMirror editor instance swaps document state synchronously before paint, eliminating blank frames and layout jitter across project and entry switches.
- **Calm, modular interface** — Three curated themes (**Light**, **Warm Paper**, **Dark**, plus **System**), a minimal **Home** view when no draft is open, distraction-free **Focus Mode** (`F8`), and stationary sidebar controls that never jump under the cursor.
- **Projects & standalone drafts** — Group multi-part writing into folders (`01 / 02 / 03` by default) alongside loose chronological drafts (`MM-DD` creation date by default). Both can switch between index and timestamp headers anytime via right-click or by clicking the top label.
- **Per-entry starring & custom context menus** — Star individual entries inside projects or standalone drafts. Unified custom right-click menus cover the editor body, formatting strip, inputs, sidebar rows, folders, and Trash.
- **Bundled offline typography** — Ships with **LXGW WenKai** (default), **Noto Serif SC**, **Noto Sans SC**, **JetBrains Mono**, and system **FangSong** — works completely offline with zero external font requests.
- **IME-safe CJK & ASCII auto-pairing** — Automatically pairs `「」`, `『』`, `（）`, `【】`, `《》`, `“”`, `‘’`, `()`, `[]`, `{}`, `""`, and `''` with middle-caret placement, selection wrapping, close-bracket skip-over, and paired backspace.
- **Same-project `/` references** — Type `/` inside any multi-entry project to insert an inline `§` reference chip to another entry; click to jump directly, and export cleanly to plain text or Markdown.
- **Live bilingual UI** — Switch instantly between **中文** and **English** in Preferences, the `⋯` menu, or the Command Palette (`Ctrl/⌘ K`).

<details>
<summary>More screenshots (Warm Paper & Home view)</summary>

![Moji Warm Paper Theme](./docs/screenshots/warm.png)

![Moji Home View](./docs/screenshots/home.png)

</details>

## Local Storage & Privacy

Moji makes **zero network requests**. All writing is saved locally using atomic temporary-file writes under `~/.moji` (`%USERPROFILE%\.moji` on Windows):

| Path | Contents |
| :--- | :--- |
| `~/.moji/library.json` | Document index, stars, Trash state, and daily word-count records |
| `~/.moji/projects/<id>.json` | Document content, formatting, entries, and per-entry cursor positions |
| `~/.moji/projects/<id>.history.json` | Up to 12 automatic or manual version snapshots |

- **Import**: UTF-8 / GB18030 `.txt` (optional automatic splitting on Chinese/English headings) and `.json` full backups.
- **Export**: Plain text (`.txt`), Markdown (`.md`), or full lossless `.json` backup (inline references convert cleanly to plain text in `.txt`/`.md`).

## Keyboard Shortcuts

| Action | Windows | macOS |
| :--- | :--- | :--- |
| Command Palette | `Ctrl K` | `⌘ K` |
| New Document | `Ctrl N` | `⌘ N` |
| New Entry in Project | `Ctrl Shift N` | `⌘ ⇧ N` |
| Import Document | `Ctrl O` | `⌘ O` |
| Save Now | `Ctrl S` | `⌘ S` |
| Find & Replace | `Ctrl F` | `⌘ F` |
| Same-Project Reference | `/` | `/` |
| Switch Entry | `Alt ↑ / ↓` | `⌥ ↑ / ↓` |
| Back / Forward | `Alt ← / →` | `⌥ ← / →` |
| Toggle Sidebar | `Ctrl \` | `⌘ \` |
| Focus Mode | `F8` | `F8` |
| Quick Chinese Brackets | `Ctrl Alt Q / 8 / [` | `⌘ ⌥ Q / 8 / [` |

## Build from Source

Prerequisites: **Node.js 20+**, **Rust (`rustup`)**, and platform build tools (**Xcode Command Line Tools** on macOS, **MSVC Build Tools + WebView2** on Windows).

### macOS

```bash
# Build Moji.app and open it right away (skips slow DMG packaging)
npm run build:mac:open

# Or build and install to /Applications/Moji.app
bash scripts/build-macos.sh --install
```

Output bundle: `src-tauri/target/release/bundle/macos/Moji.app`.

### Windows

```powershell
npm ci
npm run build:win
```

Output executable: `src-tauri/target/release/moji.exe`.

### Development & Testing

```bash
npm run dev           # Browser preview (Vite)
npm run tauri -- dev  # Desktop dev mode with hot reload
npx tsc --noEmit      # TypeScript check
npm test              # Unit tests (Vitest)
npm run test:e2e      # End-to-end tests (Playwright)
```

## Tech Stack

- **Desktop**: [Tauri v2](https://v2.tauri.app/) (Rust)
- **Frontend**: React 18, TypeScript, Vite, Zustand
- **Editor**: [Tiptap](https://tiptap.dev/) / ProseMirror
- **Icons**: [Lucide](https://lucide.dev/)

## Font Licenses

Offline fonts bundled in the app retain their original open-source licenses under [`public/`](./public):

- [LXGW WenKai](./public/LXGW-WenKai-OFL.txt) (SIL OFL 1.1) & [lxgw-wenkai-webfont](./public/LXGW-Webfont-LICENSE.txt)
- [Noto Serif SC](./public/Noto-Serif-SC-LICENSE.txt) & [Noto Sans SC](./public/Noto-Sans-SC-LICENSE.txt) (SIL OFL 1.1)
- [JetBrains Mono](./public/JetBrains-Mono-LICENSE.txt) (SIL OFL 1.1)

## License

[MIT](./LICENSE) © 2026 goldenfox2025
