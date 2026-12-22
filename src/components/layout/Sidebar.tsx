import {
  Settings,
  Clock,
  Disc3,
  Layers,
  Image as ImageIcon,
  Music,
  Video,
  HardDrive,
  RefreshCw,
  Square,
} from "lucide-react";
import { useLibraryStore } from "../../stores/libraryStore";
import { usePlayerStore } from "../../stores/playerStore";
import { useSettingsStore } from "../../stores/settingsStore";

export function Sidebar() {
  const {
    activeView,
    typeFilter,
    folderCounts,
    currentPhoto,
    leftPaneCollapsed,
    pcScanProgress,
    setActiveView,
    setTypeFilter,
    scanPc,
    cancelPcScan,
    setGlobalSearch,
  } = useLibraryStore();
  const currentMedia = usePlayerStore((s) => s.currentMedia);
  const hasScannedPc = useSettingsStore((s) => s.settings.hasScannedPc);

  const totalCount =
    folderCounts.audioCount + folderCounts.videoCount + folderCounts.photoCount;
  const hasScanned = hasScannedPc || totalCount > 0;

  return (
    <aside
      className={`flex shrink-0 flex-col overflow-hidden bg-[var(--bg-sidebar)] text-[var(--text-primary)] transition-[width] duration-200 ease-out ${
        leftPaneCollapsed ? "w-0 border-r-0" : "w-64 border-r border-[var(--border-subtle)]"
      }`}
      aria-hidden={leftPaneCollapsed}
    >
      {/* Navigation */}
      <div className="w-64 space-y-1 px-3 pt-2.5">
        <button
          onClick={() => {
            setGlobalSearch("");
            setTypeFilter(null, true);
          }}
          className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition ${
            activeView === "library" && typeFilter === null
              ? "bg-[var(--accent-soft)] text-[var(--accent)]"
              : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          }`}
        >
          <span className="flex items-center gap-2.5">
            <Layers className="h-4 w-4" />
            <span>PlaySpace Library</span>
          </span>
          {totalCount > 0 && (
            <span className="text-[11px] tabular-nums opacity-75">{totalCount}</span>
          )}
        </button>

        <button
          onClick={() => setActiveView("recent")}
          className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition ${
            activeView === "recent"
              ? "bg-[var(--accent-soft)] text-[var(--accent)]"
              : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          }`}
        >
          <Clock className="h-4 w-4" />
          <span>Recently Played</span>
        </button>

        {currentMedia && (
          <button
            onClick={() => setActiveView("player")}
            className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition ${
              activeView === "player"
                ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Disc3 className="h-4 w-4 animate-spin" style={{ animationDuration: "6s" }} />
            <span className="truncate">Now Playing</span>
          </button>
        )}

        {currentPhoto && (
          <button
            onClick={() => setActiveView("photo")}
            className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition ${
              activeView === "photo"
                ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            }`}
          >
            <ImageIcon className="h-4 w-4" />
            <span className="truncate">Photo Viewer</span>
          </button>
        )}
      </div>

      {/* PlaySpace Categories + Scan / Rescan */}
      <div className="mt-4 flex w-64 flex-1 flex-col overflow-hidden px-3">
        <div className="mb-2 flex items-center justify-between px-1">
          <span className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
            PlaySpace
          </span>
          <button
            onClick={scanPc}
            disabled={Boolean(pcScanProgress?.scanning)}
            title={
              hasScanned
                ? "Rescan PC to sync new or removed files"
                : "Scan entire PC for Audio, Videos, and Photos"
            }
            className="flex items-center gap-1 rounded-md bg-[var(--accent)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-text)] shadow-sm transition hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            {hasScanned ? (
              <RefreshCw
                className={`h-3 w-3 ${pcScanProgress?.scanning ? "animate-spin" : ""}`}
              />
            ) : (
              <HardDrive className="h-3 w-3" />
            )}
            <span>{pcScanProgress?.scanning ? "Scanning..." : hasScanned ? "Rescan" : "Scan PC"}</span>
          </button>
        </div>

        <div className="flex-1 space-y-1 overflow-y-auto pr-1">
          <button
            onClick={() => {
              setGlobalSearch("");
              setTypeFilter("audio", true);
            }}
            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition ${
              activeView === "library" && typeFilter === "audio"
                ? "bg-[var(--accent)] text-[var(--accent-text)] shadow-sm"
                : "text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Music
                className={`h-4 w-4 ${
                  activeView === "library" && typeFilter === "audio"
                    ? "text-white"
                    : "text-[var(--accent)]"
                }`}
              />
              <span>Audio</span>
            </span>
            <span className="text-[11px] tabular-nums opacity-80">
              {folderCounts.audioCount}
            </span>
          </button>

          <button
            onClick={() => {
              setGlobalSearch("");
              setTypeFilter("photo", true);
            }}
            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition ${
              activeView === "library" && typeFilter === "photo"
                ? "bg-[var(--accent)] text-[var(--accent-text)] shadow-sm"
                : "text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
            }`}
          >
            <span className="flex items-center gap-2.5">
              <ImageIcon
                className={`h-4 w-4 ${
                  activeView === "library" && typeFilter === "photo"
                    ? "text-white"
                    : "text-[var(--accent)]"
                }`}
              />
              <span>Photos</span>
            </span>
            <span className="text-[11px] tabular-nums opacity-80">
              {folderCounts.photoCount}
            </span>
          </button>

          <button
            onClick={() => {
              setGlobalSearch("");
              setTypeFilter("video", true);
            }}
            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition ${
              activeView === "library" && typeFilter === "video"
                ? "bg-[var(--accent)] text-[var(--accent-text)] shadow-sm"
                : "text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Video
                className={`h-4 w-4 ${
                  activeView === "library" && typeFilter === "video"
                    ? "text-white"
                    : "text-[var(--accent)]"
                }`}
              />
              <span>Videos</span>
            </span>
            <span className="text-[11px] tabular-nums opacity-80">
              {folderCounts.videoCount}
            </span>
          </button>

          {totalCount === 0 && !pcScanProgress?.scanning && (
            <div className="mt-3 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)]/50 p-3.5 text-center text-[11px] leading-relaxed text-[var(--text-muted)]">
              Click <strong>{hasScanned ? "Rescan" : "Scan PC"}</strong> to scan your PC for Audio,
              Photos, and Videos.
            </div>
          )}
        </div>
      </div>

      {/* Live PC Scan status in Sidebar */}
      {pcScanProgress?.scanning && (
        <div className="mx-3 mb-2 w-[calc(100%-1.5rem)] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-[11px]">
          <div className="flex items-center justify-between font-semibold text-[var(--accent)]">
            <span>{hasScanned ? "Syncing PC…" : "Scanning PC…"}</span>
            <button
              onClick={cancelPcScan}
              title="Stop scan"
              className="flex items-center gap-1 rounded bg-[var(--danger-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--danger)] hover:opacity-85"
            >
              <Square className="h-2.5 w-2.5 fill-current" />
              Stop
            </button>
          </div>
          <div className="mt-1 text-[10px] text-[var(--text-secondary)] tabular-nums">
            +{pcScanProgress.newAdded} new • A:{pcScanProgress.audioFound} V:
            {pcScanProgress.videoFound} P:{pcScanProgress.photoFound}
          </div>
          {pcScanProgress.currentPath && (
            <div className="mt-1 truncate text-[10px] text-[var(--text-muted)]">
              {pcScanProgress.currentPath}
            </div>
          )}
        </div>
      )}

      {/* Footer Settings */}
      <div className="w-64 border-t border-[var(--border-subtle)] p-3">
        <button
          onClick={() => setActiveView("settings")}
          className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition ${
            activeView === "settings"
              ? "bg-[var(--accent-soft)] text-[var(--accent)]"
              : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          }`}
        >
          <Settings className="h-4 w-4" />
          <span>Settings</span>
        </button>
      </div>
    </aside>
  );
}
