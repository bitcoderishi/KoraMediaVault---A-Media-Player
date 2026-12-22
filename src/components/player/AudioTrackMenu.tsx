import { Languages } from "lucide-react";
import { usePlayerStore } from "../../stores/playerStore";

export function AudioTrackMenu() {
  const { tracks, setAudioTrack } = usePlayerStore();
  const audioTracks = tracks.filter((t) => t.trackType === "audio");

  return (
    <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3 text-xs text-[var(--text-primary)]">
      <div className="flex items-center gap-1.5 font-semibold">
        <Languages className="h-4 w-4 text-[var(--accent)]" />
        <span>Audio Tracks ({audioTracks.length})</span>
      </div>

      {audioTracks.length === 0 ? (
        <p className="text-[11px] text-[var(--text-muted)]">No embedded audio tracks detected.</p>
      ) : (
        <div className="max-h-48 space-y-1 overflow-y-auto pr-1">
          {audioTracks.map((t) => (
            <button
              key={t.id}
              onClick={() => setAudioTrack(t.id)}
              className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left transition ${
                t.selected
                  ? "bg-[var(--accent)] text-[var(--accent-text)]"
                  : "hover:bg-[var(--bg-surface-hover)]"
              }`}
            >
              <div className="min-w-0">
                <div className="truncate font-medium">{t.title || `Audio Track #${t.id}`}</div>
                <div className="text-[10px] opacity-75">
                  {t.lang ? t.lang.toUpperCase() : "UND"}
                  {t.codec ? ` • ${t.codec}` : ""}
                </div>
              </div>
              {t.selected && <span className="ml-2 text-[10px] font-semibold">ACTIVE</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
