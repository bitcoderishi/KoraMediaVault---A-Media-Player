import {
  Play,
  X,
  ArrowUp,
  ArrowDown,
  Trash2,
  PanelRightClose,
} from "lucide-react";
import { useLibraryStore } from "../../stores/libraryStore";
import { usePlayerStore } from "../../stores/playerStore";
import { displayTitle, formatDuration } from "../../utils/format";

export function RightPane() {
  const { rightPaneCollapsed, toggleRightPane } = useLibraryStore();

  const {
    queue,
    queueIndex,
    playingFromQueue,
    playMedia,
    removeFromQueue,
    moveQueueItem,
    clearQueue,
  } = usePlayerStore();

  return (
    <aside
      className={`flex shrink-0 flex-col overflow-hidden bg-[var(--bg-sidebar)] text-[var(--text-primary)] transition-[width] duration-200 ease-out ${
        rightPaneCollapsed ? "w-0 border-l-0" : "w-72 border-l border-[var(--border-subtle)]"
      }`}
      aria-hidden={rightPaneCollapsed}
    >
      {/* Retract / Header strip */}
      <div className="flex w-72 items-center justify-between border-b border-[var(--border-subtle)] px-3.5 py-2">
        <span className="truncate text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
          Audio Queue ({queue.length})
        </span>
        <div className="flex items-center gap-2">
          {queue.length > 0 && (
            <button
              onClick={clearQueue}
              className="flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--danger)]"
              title="Clear audio queue"
            >
              <Trash2 className="h-3 w-3" />
              <span>Clear</span>
            </button>
          )}
          <button
            onClick={toggleRightPane}
            title="Retract Right Pane"
            aria-label="Retract Right Pane"
            className="rounded-md p-1 text-[var(--text-muted)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <PanelRightClose className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Audio Queue list */}
      <div className="flex w-72 flex-1 flex-col overflow-hidden p-3.5">

        {queue.length === 0 ? (
          <div className="flex flex-1 items-center justify-center px-2 text-center text-xs leading-relaxed text-[var(--text-muted)]">
            Your queue is empty. Click <strong>+</strong> or right-click any audio track to build
            your own queue.
          </div>
        ) : (
          <div className="flex-1 space-y-1 overflow-y-auto pr-1">
            {queue.map((item, idx) => {
              const active = playingFromQueue && idx === queueIndex;
              return (
                <div
                  key={`${item.path}-${idx}`}
                  className={`group flex items-center justify-between rounded-lg px-2 py-1.5 text-xs transition ${
                    active
                      ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "hover:bg-[var(--bg-surface-hover)]"
                  }`}
                >
                  <button
                    onClick={() => playMedia(item, undefined, false, idx)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <Play
                      className={`h-3 w-3 shrink-0 ${active ? "fill-current" : "opacity-50"}`}
                    />
                    <div className="min-w-0">
                      <div className="truncate font-medium">{displayTitle(item)}</div>
                      <div className="truncate text-[10px] opacity-70">
                        {item.artist || item.extension.toUpperCase()} •{" "}
                        {formatDuration(item.duration)}
                      </div>
                    </div>
                  </button>
                  <div className="flex shrink-0 items-center gap-0.5 opacity-0 group-hover:opacity-100">
                    <button
                      onClick={() => moveQueueItem(idx, idx - 1)}
                      disabled={idx === 0}
                      className="rounded p-0.5 hover:bg-black/5 disabled:opacity-30"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      onClick={() => moveQueueItem(idx, idx + 1)}
                      disabled={idx === queue.length - 1}
                      className="rounded p-0.5 hover:bg-black/5 disabled:opacity-30"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                    <button
                      onClick={() => removeFromQueue(idx)}
                      className="rounded p-0.5 hover:text-[var(--danger)]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
