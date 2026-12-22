# Kora Media Vault

A cross-platform local audio, video & photo desktop media vault built with **Tauri 2** (Rust), **React**, **TypeScript**, **Zustand**, **Tailwind CSS**, and **SQLite**.

---

## Playback Engine Spike Decision

Before building player features, we evaluated two playback architectures:

1. **Selected Engine — `libmpv` (Dynamic C ABI via `libloading`)**:
   - **Why `libmpv`:** Virtually universal codec & container support (MKV, AVI, MOV, FLV, TS, FLAC, ALAC, OPUS, AC3, DTS), hardware-accelerated decoding (`hwdec=auto-safe`), live multi-audio track switching (`aid`), rich subtitle rendering (`srt`, `ass`, `ssa`, `vtt`, `sub`) with delay/font/color controls, A-B looping, `0.25x`–`3.0x` pitch-preserved speed control, equalizer audio filters (`af`), gapless audio playback, and direct frame screenshots.
   - **Why dynamic `libloading` + Child `HWND` (`wid`) over `tauri-plugin-libmpv` / `ffmpeg` remuxing:**
     - Dynamic `libloading` removes compile-time `.lib` linker dependencies and does not require an external third-party `libmpv-wrapper.dll`.
     - On Windows, Kora Media Vault creates a dedicated Win32 child `HWND` layered at `HWND_TOP` inside the main window, syncing its physical bounds to the unobstructed React video viewport (`ResizeObserver`), while toolbars and track/subtitle drawers sit cleanly around the viewport so hardware-accelerated video renders reliably with zero desktop bleed-through and zero control occlusion.
2. **Automatic Fallback — HTML5 `<video>` / `<audio>`**:
   - If `libmpv` is missing on a host system, Kora Media Vault automatically falls back to WebView HTML5 `<video>`/`<audio>` playback instead of crashing, while reporting engine diagnostics in **Settings**.
   - Optional `ffprobe` / `ffmpeg` binaries on `PATH` are also used when present for fast video metadata probing and thumbnail extraction, falling back to headless `libmpv` otherwise.

---

## Key Features

- **PlaySpace Local Library**:
  - Add multiple local folders via native folder picker (`tauri-plugin-dialog`) and remove/rescan anytime.
  - Non-blocking background recursive scanning with live progress indicator and `notify` real-time filesystem watcher.
  - Extension + magic-byte classification for Audio (`mp3`, `flac`, `wav`, `aac`, `m4a`, `ogg`, `opus`, `wma`, `alac`, `aiff`), Video (`mp4`, `mkv`, `avi`, `mov`, `webm`, `wmv`, `flv`, `m4v`, `ts`, `mpg`), and Photos (`jpg`, `jpeg`, `png`, `webp`, `gif`, `bmp`, `tiff`, `avif`, `heic`, `ico`, `svg`).
  - Metadata & cover art extraction via `lofty` (audio), `ffprobe`/`libmpv` (video), and image header dimension parsing (photos) with disk-cached covers & video thumbnails.
- **Right Pane Media Segregation**:
  - Displays dynamic `Audio (N)`, `Video (N)`, and `Photo (N)` labels for the selected PlaySpace folder (showing only present types; clicking a label filters the main virtualized list).
- **Custom Frameless Window & LibraryLane Light Theme**:
  - Frameless desktop window with custom Minimize, Maximize/Restore, and Close controls and a single warm paper light theme (`#f7f4ee` / `#efeae0` / `#b8681f`).
- **Built-in Photo Viewer**:
  - Zoom (`+`/`-`/wheel), pan, rotate (`90°`), flip, slideshow mode, keyboard navigation, and filmstrip gallery.
- **Performance**: Virtualized grid/list (`@tanstack/react-virtual`) built for 10,000+ media files.
- **Video & Audio Playback**:
  - Fullscreen (`F`), Mini-player / PiP, aspect ratio selector, screenshot capture, A-B loop, live audio track switcher, sidecar & manual subtitles (`srt`, `ass`, `ssa`, `vtt`, `sub`) with delay & styling, `0.25x`–`3x` speed, EQ presets, sleep timer, gapless playback, OS media keys / transport controls (`souvlaki`), global search, queue management, Recently Played, and per-file Resume playback.

---

## Prerequisites & Cross-Platform Dependencies

- **Node.js** 18+ and **npm**
- **Rust** toolchain (`rustup` / `cargo`) and Tauri 2 system prerequisites:
  - **Windows**: Visual Studio C++ Build Tools & WebView2. Place `libmpv-2.dll` (from [mpv-winbuild](https://github.com/zhongfly/mpv-winbuild/releases)) inside `src-tauri/lib/libmpv-2.dll`.
  - **macOS**: `brew install mpv` (provides `libmpv.dylib`).
  - **Linux (Debian/Ubuntu)**: `sudo apt install libmpv-dev libwebkit2gtk-4.1-dev build-essential` (provides `libmpv.so`).

---

## Setup, Run & Build

```bash
# 1. Install frontend dependencies
npm install

# 2. Run in development mode
npx tauri dev
# (or if tauri-cli is installed globally via cargo: cargo tauri dev)

# 3. Run Rust backend tests (classifier, magic-byte probing, SQLite, libmpv spike)
cd src-tauri && cargo test

# 4. Build production bundle / installer
npx tauri build
# (or: cargo tauri build)
```

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Space` | Play / Pause |
| `Left` / `Right` | Seek `-5s` / `+5s` (`Shift` for `±30s`) |
| `Up` / `Down` | Volume `+5%` / `-5%` |
| `F` | Toggle Fullscreen |
| `Esc` | Exit Fullscreen |
| `M` | Mute / Unmute |
| `[` / `]` | Decrease / Increase playback speed (`0.25x`) |
