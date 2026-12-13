<div align="center">

<img src="./public/studio.svg" alt="墨迹图标" width="56" height="56" />

# 墨迹 · Moji

**一款极简、离线优先的跨平台桌面写作工具，基于 Tauri v2、React 与 Tiptap 构建。**

[English](./README.md) · 简体中文

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS-lightgrey.svg)](#从源码构建)

</div>

![墨迹深色编辑界面](./docs/screenshots/dark.png)

墨迹试图提供一个足够安静的本地写作空间：不需要账号、不联网、不预设体裁分类，没有花哨的装饰和跳动的控件——只有一块稳定的画布、保存在本地 `~/.moji` 的文稿文件，以及为中英文正文细调过的离线排版体验。

## 核心特点

- **零闪烁启动与切换** — 全局复用同一个 ProseMirror 编辑器实例，在重绘前同步切换文档状态；启动、切项目、切子文稿和切换主题均无白屏或版心跳动。
- **克制的模块化界面** — 内置**明亮**（素纸）、**暖纸**、**夜间**（静夜）与跟随系统主题；无打开文稿时展示极简「主页」；支持专注模式（`F8`）；侧边栏按钮位置固定，悬停不位移。
- **项目与散篇统一排版** — 多篇文稿可收入项目文件夹（默认 `01 / 02 / 03` 序号），散篇文稿默认按创建时间标注（侧边栏 `MM-DD`，顶部 `YYYY-MM-DD HH:MM`）；两者都支持右键或点击顶部标注随时在序号与时间间切换。
- **单篇星标与完整右键菜单** — 支持为项目内的单篇子文稿或独立文稿加星标；正文、输入框、侧边栏项目/文稿、顶部标注及回收站均配备统一的自定义右键菜单。
- **离线内置中英文字体** — 离线打包**霞鹜文楷**（默认）、**思源宋体**、**思源黑体**、**JetBrains Mono** 及系统**仿宋**，完全断网也能保持一致的阅读与写作质感。
- **兼容输入法的符号自动匹配** — 支持 `「」`、`『』`、`（）`、`【】`、`《》`、`“”`、`‘’`、`()`、`[]`、`{}`、`""`、`''` 自动补全、光标居中、选中包裹、跳过右括号与成对退格。
- **同项目 `/` 行内引用** — 在多篇项目中输入 `/` 即可快速插入同项目其他文稿的 `§` 引用芯片，点击直接跳转，导出 `.txt` / `.md` 时自动还原为纯文字。
- **中英文界面实时切换** — 可在偏好设置、右上角 `⋯` 菜单或命令面板（`Ctrl/⌘ K`）中即时切换「中文 / English」。

<details>
<summary>更多界面预览（暖纸主题 / 主页视图）</summary>

![墨迹暖纸主题](./docs/screenshots/warm.png)

![墨迹主页视图](./docs/screenshots/home.png)

</details>

## 本地存储与隐私

墨迹**不发起任何网络请求**。所有桌面端数据采用临时文件原子写入保存在用户主目录下的 `.moji`（Windows 为 `%USERPROFILE%\.moji`，macOS 为 `~/.moji`）：

| 路径 | 用途 |
| :--- | :--- |
| `~/.moji/library.json` | 文稿索引、星标、回收站状态与每日字数记录 |
| `~/.moji/projects/<id>.json` | 文稿正文、格式、子文稿与每篇光标位置 |
| `~/.moji/projects/<id>.history.json` | 最近 12 份自动或手动历史快照 |

- **导入**：支持 UTF-8 / GB18030 `.txt`（可选按中英文章节标题自动拆分）与 `.json` 完整备份。
- **导出**：支持纯文本（`.txt`）、Markdown（`.md`）与完整无损备份（`.json`）。

## 常用快捷键

| 功能 | Windows | macOS |
| :--- | :--- | :--- |
| 命令面板 | `Ctrl K` | `⌘ K` |
| 新建文稿 | `Ctrl N` | `⌘ N` |
| 在当前项目新建一篇 | `Ctrl Shift N` | `⌘ ⇧ N` |
| 导入文稿 | `Ctrl O` | `⌘ O` |
| 立即保存 | `Ctrl S` | `⌘ S` |
| 查找与替换 | `Ctrl F` | `⌘ F` |
| 同项目行内引用 | `/` | `/` |
| 切换上下篇 | `Alt ↑ / ↓` | `⌥ ↑ / ↓` |
| 后退 / 前进 | `Alt ← / →` | `⌥ ← / →` |
| 收起或展开侧栏 | `Ctrl \` | `⌘ \` |
| 专注模式 | `F8` | `F8` |
| 快捷插入 `「」` / `（）` / `【】` | `Ctrl Alt Q / 8 / [` | `⌘ ⌥ Q / 8 / [` |

## 从源码构建

环境要求：**Node.js** 20+、**Rust**（`rustup`）以及平台编译工具链（macOS 需 **Xcode Command Line Tools**，Windows 需 **MSVC Build Tools + WebView2**）。

### macOS

```bash
# 一键编译 Moji.app 并直接打开（跳过慢速 DMG 打包）
npm run build:mac:open

# 或编译并安装到 /Applications/Moji.app
bash scripts/build-macos.sh --install
```

构建产物位于 `src-tauri/target/release/bundle/macos/Moji.app`。

### Windows

```powershell
npm ci
npm run build:win
```

构建产物位于 `src-tauri/target/release/moji.exe`。

### 开发与测试

```bash
npm run dev           # 浏览器预览（Vite）
npm run tauri -- dev  # 桌面端热重载开发模式
npx tsc --noEmit      # TypeScript 类型检查
npm test              # 单元测试（Vitest）
npm run test:e2e      # 端到端测试（Playwright）
```

## 技术栈

- **桌面端**：[Tauri v2](https://v2.tauri.app/)（Rust）
- **前端**：React 18、TypeScript、Vite、Zustand
- **编辑器**：[Tiptap](https://tiptap.dev/) / ProseMirror
- **图标**：[Lucide](https://lucide.dev/)

## 字体许可声明

内置离线字体保留各自原始开源许可证，详见 [`public/`](./public) 目录：

- [霞鹜文楷 LXGW WenKai](./public/LXGW-WenKai-OFL.txt)（SIL OFL 1.1）与 [lxgw-wenkai-webfont](./public/LXGW-Webfont-LICENSE.txt)
- [思源宋体 Noto Serif SC](./public/Noto-Serif-SC-LICENSE.txt) 与 [思源黑体 Noto Sans SC](./public/Noto-Sans-SC-LICENSE.txt)（SIL OFL 1.1）
- [JetBrains Mono](./public/JetBrains-Mono-LICENSE.txt)（SIL OFL 1.1）

## 开源协议

本项目基于 [MIT](./LICENSE) 协议开源 © 2026 goldenfox2025
