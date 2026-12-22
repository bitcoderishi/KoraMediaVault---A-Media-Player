# Kora Media Vault

A cross-platform local **audio, video, and photo** desktop media vault built with **Tauri 2** (Rust), **React 19**, **TypeScript**, **Zustand**, **Tailwind CSS 4**, and **SQLite**.

---

## Table of Contents

- [Features](#features)
- [Playback Engine Architecture](#playback-engine-architecture)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Prerequisites](#prerequisites)
- [Getting Started](#getting-started)
- [Building Setup Installers](#building-setup-installers)
- [Running Tests](#running-tests)
- [Keyboard Shortcuts](#keyboard-shortcuts)
- [Supported Formats](#supported-formats)
- [Data & Caching](#data--caching)
- [Troubleshooting](#troubleshooting)

---

## Features

### Local Library & PlaySpace
- **Multiple library sources**: Add/remove local folders with the native folder picker (`tauri-plugin-dialog`), add individual files, or run a cancellable full-PC scan.
- **Background indexing & live sync**: Non-blocking recursive directory scanning with live progress events and real-time filesystem watching via `notify`.
- **Smart classification**: Extension + magic-byte probing for Audio, Video, and Photos.
- **Metadata & caching**: Audio tags and embedded cover art via `lofty`; video metadata and thumbnails via `ffprobe`/`ffmpeg` (when on `PATH`) or headless `libmpv`; photo dimensions parsed from headers; covers and thumbnails cached on disk.
- **Right Pane media segregation**: Displays dynamic `Audio (N)`, `Video (N)`, and `Photo (N)` counts for the selected folder (showing only present types; click any label to filter the library list).
- **Large-library performance**: Virtualized grid/list powered by `@tanstack/react-virtual`, built to handle 10,000+ media files.

### Video & Audio Playback
- **Universal codec playback** powered by `libmpv` with automatic HTML5 `<video>`/`<audio>` fallback if `libmpv` is unavailable.
- **Video controls**: Fullscreen (`F` / double-click), mini-player / PiP, aspect ratio selector, screenshot capture, A-B looping, and live multi-audio track switching (`aid`).
- **Subtitles**: Auto-detected sidecar subtitles and manual subtitle loading (`srt`, `ass`, `ssa`, `vtt`, `sub`) with delay, font, and color controls.
- **Audio & queue**: `0.25x`–`3.0x` pitch-preserved playback speed, equalizer audio filter presets (`af`), sleep timer, gapless playback, queue management, global search, **Recently Played**, and per-file **Resume playback**.
- **OS media integration**: System media keys and transport metadata via `souvlaki`.

### Built-in Photo Viewer
- Zoom (`+` / `-` / mouse wheel), click-and-drag pan, `90°` rotation (`R`), horizontal flip, reset (`0`), slideshow mode (3.5s interval), fullscreen (`F` / `Esc`), keyboard navigation (`←` / `→`), and filmstrip gallery.

### Desktop UI
- Custom frameless window (`decorations: false`) with Minimize, Maximize/Restore, and Close controls.
- Warm paper **LibraryLane** light theme (`#f7f4ee` / `#efeae0` / `#b8681f`).
- Diagnostics panel in **Settings** showing active playback engine status and cache controls.

---

## Playback Engine Architecture

1. **Primary Engine — `libmpv` (Dynamic C ABI via `libloading`)**
   - Avoids compile-time `.lib` linker dependencies and external wrapper DLLs.
   - Enables hardware-accelerated decoding (`hwdec=auto-safe`), wide container/codec support, live track switching, subtitle styling, EQ filters, A-B looping, gapless playback, and frame screenshots.
   - On Windows, renders inside a dedicated Win32 child `HWND` layered at `HWND_TOP` whose physical bounds stay synced to the unobstructed React viewport via `ResizeObserver`—preventing desktop bleed-through and keeping drawers/controls clear of the video surface.
2. **Automatic Fallback — HTML5 `<video>` / `<audio>`**
   - If `libmpv` cannot be loaded on the host system, playback falls back to the WebView's HTML5 media elements rather than crashing. Engine diagnostics are surfaced in **Settings**.
3. **Optional `ffprobe` / `ffmpeg`**
   - Used automatically when available on `PATH` for fast video metadata probing and thumbnail generation; otherwise falls back to headless `libmpv`.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Desktop Shell** | Tauri 2 (`protocol-asset`, `tauri-plugin-dialog`) |
| **Backend (Rust)** | `rusqlite` (bundled SQLite), `libloading` (`libmpv`), `lofty`, `notify`, `walkdir`, `souvlaki`, `tokio`, `windows-sys` (Win32 child HWND) |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS 4 |
| **State & UI** | Zustand 5, `@tanstack/react-virtual`, `lucide-react` |

---

## Project Structure

```text
.
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── src/
│   ├── App.tsx                       # App shell, Tauri event listeners, global shortcuts, viewport sync
│   ├── index.css                     # Theme variables & Tailwind styles
│   ├── main.tsx
│   ├── components/
│   │   ├── common/ContextMenu.tsx
│   │   ├── layout/                   # WindowTitlebar, Sidebar, TopBar, RightPane, PlayerBar
│   │   ├── library/                  # MediaBrowser, MediaCard, RecentlyPlayed
│   │   ├── player/                   # VideoStage, AudioStage, PhotoStage, menus & controls
│   │   └── settings/SettingsPage.tsx
│   ├── services/tauriApi.ts          # Typed wrappers around Tauri invoke commands
│   ├── stores/                       # libraryStore, playerStore, settingsStore (Zustand)
│   ├── types/media.ts
│   └── utils/format.ts
└── src-tauri/
    ├── Cargo.toml
    ├── tauri.conf.json
    ├── capabilities/default.json
    ├── icons/                        # Desktop, macOS, iOS, and Android icons
    ├── lib/                          # Place libmpv-2.dll here on Windows (bundled as resource)
    └── src/
        ├── main.rs
        ├── lib.rs                    # Tauri builder, DB/watcher setup, IPC commands
        ├── db.rs                     # SQLite schema, folders, media index, history, settings
        ├── scanner.rs                # Recursive & PC scan, magic-byte classifier, metadata/thumbs
        ├── watcher.rs                # Live filesystem watcher (notify)
        ├── tests.rs                  # Backend unit/integration tests
        └── playback/
            ├── mod.rs
            ├── mpv_engine.rs         # Dynamic libmpv loader, event loop, Win32 HWND, probing
            └── os_media.rs           # OS media keys & transport metadata (souvlaki)
```

---

## Prerequisites

- **Node.js** 18+ and **npm**
- **Rust** toolchain (`rustup` / `cargo`) and Tauri 2 system prerequisites:
  - **Windows**: Visual Studio C++ Build Tools and WebView2. Place `libmpv-2.dll` (e.g., from [mpv-winbuild](https://github.com/zhongfly/mpv-winbuild/releases)) at `src-tauri/lib/libmpv-2.dll`.
  - **macOS**: `brew install mpv` (provides `libmpv.dylib`).
  - **Linux (Debian/Ubuntu)**: `sudo apt install libmpv-dev libwebkit2gtk-4.1-dev build-essential` (provides `libmpv.so`).

---

## Getting Started

```bash
# 1. Install frontend dependencies
npm install

# 2. Launch the app in development mode
npx tauri dev
# (or: cargo tauri dev)
```

To run only the Vite frontend (without the Tauri Rust shell):

```bash
npm run dev
```

---

## Building Setup Installers

`src-tauri/tauri.conf.json` configures `bundle.targets: "all"` and bundles `src-tauri/lib/**/*` alongside the application.

```bash
# Build frontend + Rust release binary + platform installers
npx tauri build
# (or: cargo tauri build)
```

On Windows, installers are generated under:

- **NSIS Setup (`.exe`)**: `src-tauri/target/release/bundle/nsis/`
- **Windows Installer (`.msi`)**: `src-tauri/target/release/bundle/msi/`

---

## Running Tests

Run the Rust backend test suite (file classification, magic-byte probing, SQLite persistence, and the `libmpv` playback spike):

```bash
cd src-tauri
cargo test
```

Type-check and build the frontend bundle:

```bash
npm run build
```

---

## Keyboard Shortcuts

### Media Player (Audio & Video)

| Shortcut | Action |
| :--- | :--- |
| `Space` | Play / Pause |
| `Left` / `Right` | Seek `-5s` / `+5s` (`Shift` for `±30s`) |
| `Up` / `Down` | Volume `+5%` / `-5%` |
| `M` | Mute / Unmute |
| `[` / `]` | Decrease / Increase playback speed (`0.25x` step, `0.25x`–`3.0x`) |
| `F` | Toggle Fullscreen |
| `Esc` | Exit Fullscreen |

### Photo Viewer

| Shortcut | Action |
| :--- | :--- |
| `Left` / `Right` | Previous / Next photo |
| `+` / `-` | Zoom in / out (`0.25x`–`5.0x`) |
| `R` | Rotate `90°` clockwise |
| `0` | Reset zoom, rotation, flip, and pan |
| `F` | Toggle Fullscreen |
| `Esc` | Exit Fullscreen |

---

## Supported Formats

| Type | Extensions |
| :--- | :--- |
| **Audio** | `mp3`, `flac`, `wav`, `aac`, `m4a`, `ogg`, `opus`, `wma`, `alac`, `aiff` |
| **Video** | `mp4`, `mkv`, `avi`, `mov`, `webm`, `wmv`, `flv`, `m4v`, `ts`, `mpg` |
| **Photo** | `jpg`, `jpeg`, `png`, `webp`, `gif`, `bmp`, `tiff`, `avif`, `heic`, `ico`, `svg` |
| **Subtitles** | `srt`, `ass`, `ssa`, `vtt`, `sub` |

---

## Data & Caching

- **Database**: Stored as `kora_player.db` inside Tauri's `app_data_dir()`.
- **Covers & thumbnails**: Cached inside Tauri's `app_cache_dir()` (clearable from **Settings**).

---

## Troubleshooting

- **App falls back to HTML5 playback / limited codec support**: Verify `src-tauri/lib/libmpv-2.dll` exists on Windows (or `libmpv` is installed on macOS/Linux) and check engine status in **Settings**.
- **Slow video metadata/thumbnail extraction**: Install `ffprobe` / `ffmpeg` on your `PATH` for faster probing alongside `libmpv`.
- **Missing Windows build tools**: Ensure Visual Studio C++ Build Tools (Desktop development with C++) and the WebView2 runtime are installed before running `npx tauri build`.
