import { useEffect, useRef } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { WindowTitlebar } from "./components/layout/WindowTitlebar";
import { Sidebar } from "./components/layout/Sidebar";
import { TopBar } from "./components/layout/TopBar";
import { RightPane } from "./components/layout/RightPane";
import { PlayerBar } from "./components/layout/PlayerBar";
import { MediaBrowser } from "./components/library/MediaBrowser";
import { RecentlyPlayed } from "./components/library/RecentlyPlayed";
import { SettingsPage } from "./components/settings/SettingsPage";
import { VideoStage } from "./components/player/VideoStage";
import { AudioStage } from "./components/player/AudioStage";
import { PhotoStage } from "./components/player/PhotoStage";
import { useLibraryStore } from "./stores/libraryStore";
import { usePlayerStore } from "./stores/playerStore";
import { useSettingsStore } from "./stores/settingsStore";
import { tauriApi } from "./services/tauriApi";
import type { PcScanProgressEvent, ScanProgressEvent } from "./types/media";

export default function App() {
  const {
    activeView,
    typeFilter,
    currentPhoto,
    leftPaneCollapsed,
    rightPaneCollapsed,
    setScanProgress,
    setPcScanProgress,
    loadFolders,
    refreshItems,
    refreshHistory,
  } = useLibraryStore();
  const {
    currentMedia,
    paused,
    volume,
    speed,
    isFullscreen,
    queueOpen,
    initEngine,
    togglePause,
    seek,
    setVolume,
    toggleMute,
    setSpeed,
    setFullscreen,
    onMpvProperty,
    onMpvFileLoaded,
    onMpvEndFile,
    toastMessage,
    lastError,
    clearError,
  } = usePlayerStore();
  const loadSettings = useSettingsStore((s) => s.loadSettings);
  const videoViewportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadSettings().then(() => {
      initEngine();
      loadFolders();
      refreshHistory();
    });

    const unlistenScan = listen<ScanProgressEvent>("library://scan-progress", (ev) => {
      setScanProgress(ev.payload);
    });
    const unlistenPcScan = listen<PcScanProgressEvent>("library://pc-scan-progress", (ev) => {
      setPcScanProgress(ev.payload);
    });
    const unlistenFolder = listen<number>("library://folder-updated", () => {
      loadFolders();
      refreshItems();
    });
    const unlistenProp = listen<{ name: string; value: unknown }>("mpv://property", (ev) => {
      onMpvProperty(ev.payload.name, ev.payload.value);
    });
    const unlistenLoaded = listen("mpv://file-loaded", () => {
      onMpvFileLoaded();
    });
    const unlistenEnd = listen<{ eof: boolean; error: string | null }>("mpv://end-file", (ev) => {
      onMpvEndFile(ev.payload.eof, ev.payload.error);
    });
    const unlistenClick = listen("mpv://surface-click", () => {
      usePlayerStore.getState().togglePause();
    });
    const unlistenDblClick = listen("mpv://surface-dblclick", async () => {
      const next = !usePlayerStore.getState().isFullscreen;
      await getCurrentWindow().setFullscreen(next);
      usePlayerStore.getState().setFullscreen(next);
    });
    const unlistenOsMedia = listen<string>("os-media://command", (ev) => {
      const state = usePlayerStore.getState();
      switch (ev.payload) {
        case "play":
          if (state.paused) state.togglePause();
          break;
        case "pause":
        case "stop":
          if (!state.paused) state.togglePause();
          break;
        case "toggle":
          state.togglePause();
          break;
        case "next":
          state.playNext(false);
          break;
        case "previous":
          state.playPrevious();
          break;
      }
    });

    return () => {
      unlistenScan.then((u) => u());
      unlistenPcScan.then((u) => u());
      unlistenFolder.then((u) => u());
      unlistenProp.then((u) => u());
      unlistenLoaded.then((u) => u());
      unlistenEnd.then((u) => u());
      unlistenClick.then((u) => u());
      unlistenDblClick.then((u) => u());
      unlistenOsMedia.then((u) => u());
    };
  }, []);

  // Global keyboard shortcuts (Space, Arrows, F, M, [, ], Escape)
  useEffect(() => {
    const onKeyDown = async (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (activeView === "photo") {
        if (e.key === "f" || e.key === "F") {
          e.preventDefault();
          const win = getCurrentWindow();
          const next = !isFullscreen;
          await win.setFullscreen(next);
          setFullscreen(next);
        } else if (e.key === "Escape" && isFullscreen) {
          e.preventDefault();
          await getCurrentWindow().setFullscreen(false);
          setFullscreen(false);
        }
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        togglePause();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        seek(e.shiftKey ? 30 : 5, true);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        seek(e.shiftKey ? -30 : -5, true);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setVolume(volume + 5);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setVolume(volume - 5);
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        const win = getCurrentWindow();
        const next = !isFullscreen;
        await win.setFullscreen(next);
        setFullscreen(next);
      } else if (e.key === "Escape" && isFullscreen) {
        e.preventDefault();
        await getCurrentWindow().setFullscreen(false);
        setFullscreen(false);
      } else if (e.key === "m" || e.key === "M") {
        e.preventDefault();
        toggleMute();
      } else if (e.key === "[") {
        e.preventDefault();
        setSpeed(Math.max(0.25, speed - 0.25));
      } else if (e.key === "]") {
        e.preventDefault();
        setSpeed(Math.min(3.0, speed + 0.25));
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeView, paused, volume, speed, isFullscreen]);

  // Sync native libmpv child window bounds whenever Video Player stage is visible
  const showVideoStage = activeView === "player" && currentMedia?.mediaType === "video";
  useEffect(() => {
    const syncBounds = () => {
      const el = videoViewportRef.current;
      if (!showVideoStage || !el) {
        tauriApi.playerSetViewport(0, 0, 1, 1, false).catch(() => {});
        return;
      }
      const rect = el.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      tauriApi
        .playerSetViewport(
          Math.round(rect.left * dpr),
          Math.round(rect.top * dpr),
          Math.round(rect.width * dpr),
          Math.round(rect.height * dpr),
          true
        )
        .catch(() => {});
    };

    syncBounds();
    const timer = window.setTimeout(syncBounds, 230);
    const ro = new ResizeObserver(syncBounds);
    if (videoViewportRef.current) ro.observe(videoViewportRef.current);
    window.addEventListener("resize", syncBounds);
    return () => {
      window.clearTimeout(timer);
      ro.disconnect();
      window.removeEventListener("resize", syncBounds);
    };
  }, [showVideoStage, isFullscreen, queueOpen, leftPaneCollapsed, rightPaneCollapsed]);

  const titleSubtitle =
    activeView === "photo" && currentPhoto
      ? currentPhoto.filename
      : activeView === "player" && currentMedia
        ? currentMedia.title || currentMedia.filename
        : typeFilter === "audio"
          ? "Audio"
          : typeFilter === "video"
            ? "Videos"
            : typeFilter === "photo"
              ? "Photos"
              : "PlaySpace";

  return (
    <div
      onContextMenu={(e) => {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) {
          return;
        }
        e.preventDefault();
      }}
      className={`flex h-screen flex-col overflow-hidden bg-[var(--bg-app)] text-[var(--text-primary)] ${
        isFullscreen ? "" : "border border-[var(--border-subtle)]"
      }`}
    >
      {!isFullscreen && <WindowTitlebar subtitle={titleSubtitle} />}

      <div className="flex flex-1 overflow-hidden">
        {!isFullscreen && <Sidebar />}

        <div className="flex flex-1 flex-col overflow-hidden">
          {!isFullscreen && <TopBar />}

          <div className="flex flex-1 overflow-hidden">
            <main className="relative flex flex-1 overflow-hidden">
              {activeView === "library" && <MediaBrowser />}

              {activeView === "player" && currentMedia?.mediaType === "video" && (
                <VideoStage viewportRef={videoViewportRef} />
              )}

              {activeView === "player" && currentMedia?.mediaType === "audio" && <AudioStage />}

              {activeView === "player" && !currentMedia && (
                <div className="flex flex-1 items-center justify-center bg-[var(--bg-app)] text-sm text-[var(--text-muted)]">
                  Select a track or video from PlaySpace to start playback.
                </div>
              )}

              {activeView === "photo" && <PhotoStage />}

              {activeView === "recent" && <RecentlyPlayed />}

              {activeView === "settings" && <SettingsPage />}
            </main>

            {!isFullscreen &&
              (activeView === "library" ||
                (activeView === "player" && currentMedia?.mediaType === "audio") ||
                (activeView === "recent" && queueOpen)) && <RightPane />}
          </div>
        </div>
      </div>

      {!isFullscreen && <PlayerBar />}

      {toastMessage && (
        <div className="fixed right-5 bottom-24 z-50 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] shadow-lg">
          {toastMessage}
        </div>
      )}

      {lastError && (
        <div className="fixed bottom-24 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-lg bg-[var(--danger)] px-4 py-2 text-xs font-medium text-white shadow-lg">
          <span>{lastError}</span>
          <button onClick={clearError} className="underline">
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
