import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  Volume2,
  VolumeX,
  Music,
  Video,
  Captions,
  Languages,
  Gauge,
} from "lucide-react";
import { usePlayerStore } from "../../stores/playerStore";
import { useLibraryStore } from "../../stores/libraryStore";
import { toAssetUrl } from "../../services/tauriApi";
import { displayTitle, formatDuration } from "../../utils/format";

export function PlayerBar() {
  const {
    currentMedia,
    paused,
    timePos,
    duration,
    volume,
    muted,
    shuffle,
    repeat,
    speed,
    videoDrawer,
    togglePause,
    setPaused,
    seek,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    playNext,
    playPrevious,
    setSpeed,
    setVideoDrawer,
  } = usePlayerStore();
  const { activeView, setActiveView } = useLibraryStore();

  const isPlayingVideo = activeView === "player" && currentMedia?.mediaType === "video";

  const handleToggleStage = async () => {
    if (!currentMedia) return;
    if (activeView === "player") {
      if (currentMedia.mediaType === "video") {
        await setPaused(true);
        setVideoDrawer(null);
      }
      setActiveView("library");
    } else {
      setActiveView("player");
    }
  };

  const coverUrl = toAssetUrl(currentMedia?.coverPath);
  const title = currentMedia ? displayTitle(currentMedia) : "Nothing playing";

  return (
    <footer className="flex h-20 shrink-0 items-center justify-between gap-4 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-[var(--text-primary)]">
      {/* Left: Track info & mini cover */}
      <div
        onClick={handleToggleStage}
        className="flex w-56 min-w-0 shrink-0 cursor-pointer items-center gap-3"
      >
        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[var(--bg-reader)]">
          {coverUrl ? (
            <img src={coverUrl} alt={title} className="h-full w-full object-cover" />
          ) : currentMedia?.mediaType === "video" ? (
            <Video className="h-5 w-5 text-[var(--accent)]" />
          ) : (
            <Music className="h-5 w-5 text-[var(--accent)]" />
          )}
        </div>
        <div className="min-w-0">
          <div className="truncate text-xs font-semibold">{title}</div>
          <div className="truncate text-[11px] text-[var(--text-muted)]">
            {currentMedia
              ? currentMedia.artist || currentMedia.extension.toUpperCase()
              : "Select a track from PlaySpace"}
          </div>
        </div>
      </div>

      {/* Center: Transport & Seek bar */}
      <div className="flex max-w-2xl flex-1 flex-col items-center gap-1.5">
        <div className="flex items-center gap-3">
          <button
            onClick={toggleShuffle}
            title="Shuffle"
            className={`rounded-md p-1.5 transition ${
              shuffle
                ? "text-[var(--accent)]"
                : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Shuffle className="h-4 w-4" />
          </button>

          <button
            onClick={playPrevious}
            disabled={!currentMedia}
            title="Previous"
            className="rounded-md p-1.5 text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] disabled:opacity-40"
          >
            <SkipBack className="h-4 w-4 fill-current" />
          </button>

          <button
            onClick={togglePause}
            disabled={!currentMedia}
            title={paused ? "Play" : "Pause"}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-text)] shadow-sm transition hover:bg-[var(--accent-hover)] disabled:opacity-40"
          >
            {paused ? <Play className="ml-0.5 h-4 w-4 fill-current" /> : <Pause className="h-4 w-4 fill-current" />}
          </button>

          <button
            onClick={() => playNext(false)}
            disabled={!currentMedia}
            title="Next"
            className="rounded-md p-1.5 text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] disabled:opacity-40"
          >
            <SkipForward className="h-4 w-4 fill-current" />
          </button>

          <button
            onClick={cycleRepeat}
            title={`Repeat: ${repeat}`}
            className={`rounded-md p-1.5 transition ${
              repeat !== "off"
                ? "text-[var(--accent)]"
                : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            {repeat === "one" ? <Repeat1 className="h-4 w-4" /> : <Repeat className="h-4 w-4" />}
          </button>
        </div>

        <div className="flex w-full items-center gap-2.5 text-[11px] tabular-nums text-[var(--text-muted)]">
          <span className="w-11 text-right">{formatDuration(timePos)}</span>
          <input
            type="range"
            min={0}
            max={duration || 100}
            step={0.1}
            value={Math.min(timePos, duration || 100)}
            disabled={!currentMedia}
            onChange={(e) => seek(Number(e.target.value), false)}
            className="h-1.5 flex-1 cursor-pointer accent-[var(--accent)]"
          />
          <span className="w-11">{formatDuration(duration)}</span>
        </div>
      </div>

      {/* Right: Video track controls (only when playing video), Speed, Volume, Player View */}
      <div className="flex shrink-0 items-center justify-end gap-2.5">
        {isPlayingVideo ? (
          <>
            <button
              onClick={() => setVideoDrawer(videoDrawer === "sub" ? null : "sub")}
              title="Subtitles"
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition ${
                videoDrawer === "sub"
                  ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
              }`}
            >
              <Captions className="h-3.5 w-3.5" />
              <span>Subtitles</span>
            </button>

            <button
              onClick={() => setVideoDrawer(videoDrawer === "audio" ? null : "audio")}
              title="Audio tracks"
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition ${
                videoDrawer === "audio"
                  ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
              }`}
            >
              <Languages className="h-3.5 w-3.5" />
              <span>Audio</span>
            </button>

            <button
              onClick={() => setVideoDrawer(videoDrawer === "speed" ? null : "speed")}
              title="Playback speed"
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs tabular-nums transition ${
                videoDrawer === "speed"
                  ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
              }`}
            >
              <Gauge className="h-3.5 w-3.5" />
              <span>{speed}x</span>
            </button>
          </>
        ) : (
          <button
            onClick={() => setSpeed(speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1)}
            title="Cycle playback speed"
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--text-secondary)] hover:border-[var(--accent)]"
          >
            {speed}x
          </button>
        )}

        <div className="flex items-center gap-1.5">
          <button
            onClick={toggleMute}
            title={muted ? "Unmute" : "Mute"}
            className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            {muted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <input
            type="range"
            min={0}
            max={100}
            value={muted ? 0 : volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            className="w-20 cursor-pointer accent-[var(--accent)]"
          />
        </div>
      </div>
    </footer>
  );
}
