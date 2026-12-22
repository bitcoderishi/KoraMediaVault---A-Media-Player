import { Music, Video, Image as ImageIcon, Play, Plus, Eye } from "lucide-react";
import { toAssetUrl } from "../../services/tauriApi";
import type { MediaItem } from "../../types/media";
import { displayTitle, formatBytes, formatDuration } from "../../utils/format";

interface Props {
  item: MediaItem;
  isActive: boolean;
  mode: "grid" | "list";
  onOpen: (item: MediaItem) => void;
  onEnqueue?: (item: MediaItem) => void;
  onContextMenu?: (e: React.MouseEvent, item: MediaItem) => void;
}

export function MediaCard({ item, isActive, mode, onOpen, onEnqueue, onContextMenu }: Props) {
  const coverUrl = toAssetUrl(item.coverPath);
  const title = displayTitle(item);
  const isAudio = item.mediaType === "audio";
  const isPhoto = item.mediaType === "photo";
  const hasResume =
    !isPhoto &&
    item.lastPosition !== null &&
    item.lastPosition > 5 &&
    (!item.duration || item.lastPosition < item.duration - 5);

  if (mode === "list") {
    return (
      <div
        onClick={() => onOpen(item)}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onContextMenu?.(e, item);
        }}
        className={`group flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-xs transition ${
          isActive
            ? "border-[var(--accent)] bg-[var(--accent-soft)]"
            : "border-transparent hover:border-[var(--border-subtle)] hover:bg-[var(--bg-surface)]"
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-[var(--bg-reader)]">
            {coverUrl ? (
              <img src={coverUrl} alt={title} className="h-full w-full object-cover" loading="lazy" />
            ) : item.mediaType === "audio" ? (
              <Music className="h-4 w-4 text-[var(--accent)]" />
            ) : item.mediaType === "video" ? (
              <Video className="h-4 w-4 text-[var(--accent)]" />
            ) : (
              <ImageIcon className="h-4 w-4 text-[var(--accent)]" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium text-[var(--text-primary)]">{title}</div>
            <div className="truncate text-[11px] text-[var(--text-muted)]">
              {item.artist ? `${item.artist} • ` : ""}
              {item.album ? `${item.album} • ` : ""}
              {item.extension.toUpperCase()}
              {item.width && item.height ? ` • ${item.width}×${item.height}` : ""}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          {hasResume && (
            <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent)]">
              Resume {formatDuration(item.lastPosition)}
            </span>
          )}
          <span className="w-14 text-right tabular-nums text-[var(--text-muted)]">
            {isPhoto ? formatBytes(item.sizeBytes) : formatDuration(item.duration)}
          </span>
          {isAudio && onEnqueue && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onEnqueue(item);
              }}
              title="Add audio to queue"
              className="rounded p-1 text-[var(--text-muted)] opacity-0 hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] group-hover:opacity-100"
            >
              <Plus className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={() => onOpen(item)}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onContextMenu?.(e, item);
      }}
      className={`group flex cursor-pointer flex-col overflow-hidden rounded-xl border transition ${
        isActive
          ? "border-[var(--accent)] bg-[var(--accent-soft)] shadow-[var(--shadow-card)]"
          : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent)] hover:shadow-[var(--shadow-card)]"
      }`}
    >
      <div className="relative aspect-video w-full overflow-hidden bg-[var(--bg-reader)]">
        {coverUrl ? (
          <img
            src={coverUrl}
            alt={title}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[var(--bg-reader)]">
            {item.mediaType === "audio" ? (
              <Music className="h-10 w-10 text-[var(--accent)] opacity-75" />
            ) : item.mediaType === "video" ? (
              <Video className="h-10 w-10 text-[var(--accent)] opacity-75" />
            ) : (
              <ImageIcon className="h-10 w-10 text-[var(--accent)] opacity-75" />
            )}
          </div>
        )}

        <div className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 transition group-hover:opacity-100">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-text)] shadow-lg">
            {isPhoto ? (
              <Eye className="h-5 w-5" />
            ) : (
              <Play className="ml-0.5 h-5 w-5 fill-current" />
            )}
          </div>
        </div>

        <span className="absolute right-2 bottom-2 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white">
          {isPhoto ? item.extension.toUpperCase() : formatDuration(item.duration)}
        </span>

        {hasResume && (
          <span className="absolute top-2 left-2 rounded bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-medium text-white">
            Resume {formatDuration(item.lastPosition)}
          </span>
        )}

        {isAudio && onEnqueue && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onEnqueue(item);
            }}
            title="Add audio to queue"
            className="absolute top-2 right-2 rounded-md bg-black/60 p-1 text-white opacity-0 transition hover:bg-[var(--accent)] group-hover:opacity-100"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-between p-2.5">
        <div className="truncate text-xs font-semibold text-[var(--text-primary)]">{title}</div>
        <div className="mt-1 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
          <span className="truncate">
            {isPhoto
              ? item.width && item.height
                ? `${item.width}×${item.height}`
                : formatBytes(item.sizeBytes)
              : item.artist || item.extension.toUpperCase()}
          </span>
          {!isPhoto && item.width && item.height && (
            <span className="ml-2 shrink-0 text-[10px] opacity-80">{item.height}p</span>
          )}
        </div>
      </div>
    </div>
  );
}
