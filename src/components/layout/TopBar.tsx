import {
  ArrowLeft,
  Search,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
} from "lucide-react";
import { useLibraryStore } from "../../stores/libraryStore";
import { usePlayerStore } from "../../stores/playerStore";

export function TopBar() {
  const {
    activeView,
    setActiveView,
    globalSearch,
    setGlobalSearch,
    leftPaneCollapsed,
    rightPaneCollapsed,
    toggleLeftPane,
    toggleRightPane,
  } = useLibraryStore();
  const { queueOpen, currentMedia, setPaused, setVideoDrawer } = usePlayerStore();

  const isPlayingVideoView = activeView === "player" && currentMedia?.mediaType === "video";
  const rightPaneShownInView =
    activeView === "library" ||
    (activeView === "player" && currentMedia?.mediaType === "audio") ||
    (activeView === "recent" && queueOpen);

  const handleBackFromVideo = async () => {
    await setPaused(true);
    setVideoDrawer(null);
    setActiveView("library");
  };

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5">
      {/* Left: Retract Left Pane button (+ Back button when playing video) */}
      <div className="flex items-center gap-2">
        <button
          onClick={toggleLeftPane}
          title={leftPaneCollapsed ? "Expand Left Pane" : "Retract Left Pane"}
          aria-label={leftPaneCollapsed ? "Expand Left Pane" : "Retract Left Pane"}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
        >
          {leftPaneCollapsed ? (
            <PanelLeftOpen className="h-4 w-4" />
          ) : (
            <PanelLeftClose className="h-4 w-4" />
          )}
        </button>

        {isPlayingVideoView && (
          <button
            onClick={handleBackFromVideo}
            title="Back to PlaySpace"
            aria-label="Back to PlaySpace"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Right: Global search bar (hidden while playing video) + Retract Right Pane button */}
      <div className="flex min-w-0 flex-1 items-center justify-end gap-2.5">
        {!isPlayingVideoView && (
          <div className="relative flex w-full max-w-md items-center">
            <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--text-muted)]" />
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder="Search across all PlaySpace folders by filename, title, artist, or album..."
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] py-1.5 pr-8 pl-9 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none transition focus:border-[var(--accent)] focus:bg-[var(--bg-surface)]"
            />
            {globalSearch && (
              <button
                onClick={() => setGlobalSearch("")}
                className="absolute right-2 rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                title="Clear global search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        {rightPaneShownInView && (
          <button
            onClick={toggleRightPane}
            title={rightPaneCollapsed ? "Expand Right Pane" : "Retract Right Pane"}
            aria-label={rightPaneCollapsed ? "Expand Right Pane" : "Retract Right Pane"}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            {rightPaneCollapsed ? (
              <PanelRightOpen className="h-4 w-4" />
            ) : (
              <PanelRightClose className="h-4 w-4" />
            )}
          </button>
        )}
      </div>
    </header>
  );
}
