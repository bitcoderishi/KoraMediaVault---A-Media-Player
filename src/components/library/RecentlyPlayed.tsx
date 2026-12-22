import { useEffect } from "react";
import { Clock, Play, RotateCcw, Plus } from "lucide-react";
import { useLibraryStore } from "../../stores/libraryStore";
import { usePlayerStore } from "../../stores/playerStore";
import { toAssetUrl } from "../../services/tauriApi";
import { displayTitle, formatDuration } from "../../utils/format";

export function RecentlyPlayed() {
  const { recentlyPlayed, resumeItems, refreshHistory } = useLibraryStore();
  const { playMedia, enqueue } = usePlayerStore();

  useEffect(() => {
    refreshHistory();
  }, []);

  return (
    <div className="flex flex-1 flex-col overflow-y-auto bg-[var(--bg-app)] p-6 text-[var(--text-primary)]">
      {/* Resume where you left off */}
      {resumeItems.length > 0 && (
        <section className="mb-8">
          <div className="mb-3 flex items-center gap-2">
            <RotateCcw className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="text-sm font-bold tracking-tight">Resume Where You Left Off</h2>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {resumeItems.map((item) => {
              const cover = toAssetUrl(item.coverPath);
              const pct =
                item.duration && item.lastPosition
                  ? Math.min(100, Math.round((item.lastPosition / item.duration) * 100))
                  : 0;
              return (
                <div
                  key={item.path}
                  onClick={() => playMedia(item, resumeItems, true)}
                  className="group cursor-pointer overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] transition hover:border-[var(--accent)] hover:shadow-[var(--shadow-card)]"
                >
                  <div className="relative aspect-video bg-[var(--bg-reader)]">
                    {cover && (
                      <img
                        src={cover}
                        alt={displayTitle(item)}
                        className="h-full w-full object-cover"
                      />
                    )}
                    <div className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 transition group-hover:opacity-100">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-text)]">
                        <Play className="ml-0.5 h-5 w-5 fill-current" />
                      </div>
                    </div>
                    <span className="absolute right-2 bottom-2 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-medium text-white tabular-nums">
                      {formatDuration(item.lastPosition)} / {formatDuration(item.duration)}
                    </span>
                    <div className="absolute right-0 bottom-0 left-0 h-1 bg-black/30">
                      <div className="h-full bg-[var(--accent)]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                  <div className="p-2.5">
                    <div className="truncate text-xs font-semibold">{displayTitle(item)}</div>
                    <div className="truncate text-[11px] text-[var(--text-muted)]">
                      {item.artist || item.extension.toUpperCase()}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Recently Played list */}
      <section>
        <div className="mb-3 flex items-center gap-2">
          <Clock className="h-4 w-4 text-[var(--accent)]" />
          <h2 className="text-sm font-bold tracking-tight">Recently Played</h2>
        </div>

        {recentlyPlayed.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center text-xs text-[var(--text-muted)]">
            Nothing played yet. Start playing audio or video from PlaySpace to populate history.
          </div>
        ) : (
          <div className="space-y-1.5">
            {recentlyPlayed.map(({ media, playedAt }) => {
              const cover = toAssetUrl(media.coverPath);
              const dateStr = new Date(playedAt * 1000).toLocaleString();
              return (
                <div
                  key={`${media.path}-${playedAt}`}
                  onClick={() =>
                    playMedia(
                      media,
                      recentlyPlayed.map((r) => r.media)
                    )
                  }
                  className="group flex cursor-pointer items-center justify-between rounded-lg border border-transparent px-3 py-2 text-xs hover:border-[var(--border-subtle)] hover:bg-[var(--bg-surface)]"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div className="h-10 w-10 shrink-0 overflow-hidden rounded-md bg-[var(--bg-reader)]">
                      {cover && (
                        <img
                          src={cover}
                          alt={displayTitle(media)}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{displayTitle(media)}</div>
                      <div className="truncate text-[11px] text-[var(--text-muted)]">
                        {media.artist ? `${media.artist} • ` : ""}
                        Played {dateStr}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="tabular-nums text-[var(--text-muted)]">
                      {formatDuration(media.duration)}
                    </span>
                    {media.mediaType === "audio" && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          enqueue([media]);
                        }}
                        title="Add audio to queue"
                        className="rounded p-1 text-[var(--text-muted)] opacity-0 hover:bg-[var(--bg-surface-hover)] group-hover:opacity-100"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
