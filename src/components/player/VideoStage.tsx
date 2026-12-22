import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { listen } from "@tauri-apps/api/event";
import {
  Camera,
  Captions,
  Gauge,
  Languages,
  Maximize,
  Minimize,
  Pause,
  Play,
  Ratio,
  Repeat,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { usePlayerStore } from "../../stores/playerStore";
import { toAssetUrl } from "../../services/tauriApi";
import { displayTitle, formatDuration } from "../../utils/format";
import { SubtitleControls } from "./SubtitleControls";
import { AudioTrackMenu } from "./AudioTrackMenu";
import { SpeedControl } from "./SpeedControl";

interface Props {
  viewportRef: React.RefObject<HTMLDivElement | null>;
}

const ASPECT_RATIOS = [
  { label: "Auto", value: "-1" },
  { label: "16:9", value: "16:9" },
  { label: "4:3", value: "4:3" },
  { label: "21:9", value: "21:9" },
  { label: "1:1", value: "1:1" },
];

export function VideoStage({ viewportRef }: Props) {
  const {
    engineStatus,
    currentMedia,
    paused,
    timePos,
    duration,
    speed,
    volume,
    muted,
    aspectRatio,
    abLoopA,
    abLoopB,
    isFullscreen,
    videoDrawer,
    togglePause,
    seek,
    setVolume,
    toggleMute,
    playNext,
    playPrevious,
    setAspectRatio,
    setAbLoopPoint,
    takeScreenshot,
    setFullscreen,
    setVideoDrawer,
    onMpvProperty,
    onMpvEndFile,
  } = usePlayerStore();

  const htmlVideoRef = useRef<HTMLVideoElement>(null);
  const [fsBarsHidden, setFsBarsHidden] = useState(false);
  const hideTimerRef = useRef<number | null>(null);

  const scheduleFsBarsHide = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    setFsBarsHidden(false);
    if (isFullscreen && !videoDrawer) {
      hideTimerRef.current = window.setTimeout(() => {
        setFsBarsHidden(true);
      }, 4000);
    }
  }, [isFullscreen, videoDrawer]);

  useEffect(() => {
    if (!isFullscreen) {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      setFsBarsHidden(false);
      return;
    }

    scheduleFsBarsHide();

    const onActivity = () => scheduleFsBarsHide();
    window.addEventListener("mousemove", onActivity);
    window.addEventListener("mousedown", onActivity);
    window.addEventListener("keydown", onActivity);

    const unlistenMove = listen("mpv://surface-mousemove", onActivity);
    const unlistenClick = listen("mpv://surface-click", onActivity);

    return () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      window.removeEventListener("mousemove", onActivity);
      window.removeEventListener("mousedown", onActivity);
      window.removeEventListener("keydown", onActivity);
      unlistenMove.then((u) => u());
      unlistenClick.then((u) => u());
    };
  }, [isFullscreen, videoDrawer, scheduleFsBarsHide]);

  useEffect(() => {
    const v = htmlVideoRef.current;
    if (!v || engineStatus?.available) return;
    if (paused) v.pause();
    else v.play().catch(() => {});
  }, [paused, currentMedia?.path, engineStatus?.available]);

  useEffect(() => {
    const v = htmlVideoRef.current;
    if (!v || engineStatus?.available) return;
    v.volume = muted ? 0 : Math.min(1, volume / 100);
    v.playbackRate = speed;
  }, [volume, muted, speed, engineStatus?.available]);

  const toggleFullscreen = async () => {
    const win = getCurrentWindow();
    const next = !isFullscreen;
    await win.setFullscreen(next);
    setFullscreen(next);
  };

  if (!currentMedia) return null;

  const fallbackSrc = !engineStatus?.available ? toAssetUrl(currentMedia.path) : null;

  const barsHidden = isFullscreen && fsBarsHidden;

  return (
    <div
      className={`flex flex-1 flex-col overflow-hidden bg-[var(--bg-app)] text-[var(--text-primary)] ${
        barsHidden ? "cursor-none" : ""
      }`}
    >
      {/* Top Video Header Bar */}
      <div
        className={`flex shrink-0 items-center justify-between overflow-hidden bg-[var(--bg-surface)] px-4 transition-[max-height,opacity,padding] ease-in-out ${
          barsHidden
            ? "pointer-events-none max-h-0 border-b-0 py-0 opacity-0 duration-700"
            : "max-h-20 border-b border-[var(--border-subtle)] py-2 opacity-100 duration-200"
        }`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{displayTitle(currentMedia)}</div>
            <div className="text-[11px] text-[var(--text-muted)]">
              {currentMedia.width && currentMedia.height
                ? `${currentMedia.width}×${currentMedia.height}`
                : currentMedia.extension.toUpperCase()}
              {currentMedia.codec ? ` • ${currentMedia.codec}` : ""}
            </div>
          </div>
        </div>

        {/* Extras: A-B Loop, Screenshot, Aspect Ratio, Fullscreen */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] p-1 text-[11px]">
            <Repeat className="ml-1 h-3.5 w-3.5 text-[var(--accent)]" />
            <button
              onClick={() => setAbLoopPoint("A")}
              className={`rounded px-1.5 py-0.5 ${
                abLoopA !== null
                  ? "bg-[var(--accent)] text-[var(--accent-text)]"
                  : "hover:bg-[var(--bg-surface-hover)]"
              }`}
              title="Set A-B Loop start"
            >
              A{abLoopA !== null ? ` (${abLoopA.toFixed(0)}s)` : ""}
            </button>
            <button
              onClick={() => setAbLoopPoint("B")}
              className={`rounded px-1.5 py-0.5 ${
                abLoopB !== null
                  ? "bg-[var(--accent)] text-[var(--accent-text)]"
                  : "hover:bg-[var(--bg-surface-hover)]"
              }`}
              title="Set A-B Loop end"
            >
              B{abLoopB !== null ? ` (${abLoopB.toFixed(0)}s)` : ""}
            </button>
            {(abLoopA !== null || abLoopB !== null) && (
              <button
                onClick={() => setAbLoopPoint("clear")}
                className="rounded px-1.5 py-0.5 text-[var(--danger)] hover:bg-[var(--bg-surface-hover)]"
              >
                Clear
              </button>
            )}
          </div>

          <button
            onClick={takeScreenshot}
            title="Take screenshot"
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] p-2 hover:bg-[var(--bg-surface-hover)]"
          >
            <Camera className="h-4 w-4" />
          </button>

          <button
            onClick={() => setVideoDrawer(videoDrawer === "aspect" ? null : "aspect")}
            title="Aspect ratio"
            className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs ${
              videoDrawer === "aspect"
                ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-input)] hover:bg-[var(--bg-surface-hover)]"
            }`}
          >
            <Ratio className="h-4 w-4" />
            <span>{aspectRatio === "-1" ? "Auto" : aspectRatio}</span>
          </button>

          <button
            onClick={toggleFullscreen}
            title="Fullscreen (F)"
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] p-2 hover:bg-[var(--bg-surface-hover)]"
          >
            {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Middle Area: Unobstructed Video Viewport + Optional Side Drawer */}
      <div className="flex min-h-0 flex-1">
        <div
          ref={viewportRef}
          onClick={togglePause}
          onDoubleClick={toggleFullscreen}
          className="relative flex flex-1 items-center justify-center bg-black"
        >
          {!engineStatus?.available && fallbackSrc && (
            <video
              ref={htmlVideoRef}
              src={fallbackSrc}
              className="h-full w-full object-contain"
              onTimeUpdate={(e) => onMpvProperty("time-pos", e.currentTarget.currentTime)}
              onLoadedMetadata={(e) => onMpvProperty("duration", e.currentTarget.duration)}
              onEnded={() => onMpvEndFile(true, null)}
            />
          )}
        </div>

        {/* Non-occluded Drawer for Subtitles / Audio Tracks / Speed / Aspect Ratio */}
        {videoDrawer && (
          <div className="flex w-80 shrink-0 flex-col overflow-y-auto border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                {videoDrawer === "sub"
                  ? "Subtitle Controls"
                  : videoDrawer === "audio"
                    ? "Audio Tracks"
                    : videoDrawer === "speed"
                      ? "Playback Speed"
                      : "Aspect Ratio"}
              </span>
              <button
                onClick={() => setVideoDrawer(null)}
                className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {videoDrawer === "sub" && <SubtitleControls />}
            {videoDrawer === "audio" && <AudioTrackMenu />}
            {videoDrawer === "speed" && <SpeedControl />}
            {videoDrawer === "aspect" && (
              <div className="space-y-1.5">
                {ASPECT_RATIOS.map((ar) => (
                  <button
                    key={ar.value}
                    onClick={() => setAspectRatio(ar.value)}
                    className={`w-full rounded-lg px-3 py-2 text-left text-xs font-medium ${
                      aspectRatio === ar.value
                        ? "bg-[var(--accent)] text-[var(--accent-text)]"
                        : "border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
                    }`}
                  >
                    {ar.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Video Transport & Track Bar (shown only in fullscreen when PlayerBar is hidden) */}
      {isFullscreen && (
        <div
          className={`shrink-0 overflow-hidden bg-[var(--bg-surface)] px-4 transition-[max-height,opacity,padding] ease-in-out ${
            barsHidden
              ? "pointer-events-none max-h-0 border-t-0 py-0 opacity-0 duration-700"
              : "max-h-32 border-t border-[var(--border-subtle)] py-2.5 opacity-100 duration-200"
          }`}
        >
          <div className="mb-2 flex items-center gap-3 text-xs tabular-nums">
            <span className="w-12 text-right">{formatDuration(timePos)}</span>
            <input
              type="range"
              min={0}
              max={duration || 100}
              step={0.1}
              value={Math.min(timePos, duration || 100)}
              onChange={(e) => {
                const target = Number(e.target.value);
                if (!engineStatus?.available && htmlVideoRef.current) {
                  htmlVideoRef.current.currentTime = target;
                }
                seek(target, false);
              }}
              className="h-1.5 flex-1 cursor-pointer accent-[var(--accent)]"
            />
            <span className="w-12">{formatDuration(duration)}</span>
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <button
                onClick={playPrevious}
                className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
                title="Previous"
              >
                <SkipBack className="h-4 w-4 fill-current" />
              </button>
              <button
                onClick={togglePause}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)]"
                title="Play/Pause (Space)"
              >
                {paused ? (
                  <Play className="ml-0.5 h-4 w-4 fill-current" />
                ) : (
                  <Pause className="h-4 w-4 fill-current" />
                )}
              </button>
              <button
                onClick={() => playNext(false)}
                className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
                title="Next"
              >
                <SkipForward className="h-4 w-4 fill-current" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setVideoDrawer(videoDrawer === "sub" ? null : "sub")}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${
                  videoDrawer === "sub"
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-input)] hover:bg-[var(--bg-surface-hover)]"
                }`}
              >
                <Captions className="h-4 w-4" />
                <span>Subtitles</span>
              </button>

              <button
                onClick={() => setVideoDrawer(videoDrawer === "audio" ? null : "audio")}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${
                  videoDrawer === "audio"
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-input)] hover:bg-[var(--bg-surface-hover)]"
                }`}
              >
                <Languages className="h-4 w-4" />
                <span>Audio</span>
              </button>

              <button
                onClick={() => setVideoDrawer(videoDrawer === "speed" ? null : "speed")}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs tabular-nums ${
                  videoDrawer === "speed"
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-input)] hover:bg-[var(--bg-surface-hover)]"
                }`}
              >
                <Gauge className="h-4 w-4" />
                <span>{speed}x</span>
              </button>

              <div className="ml-1 flex items-center gap-1.5">
                <button
                  onClick={toggleMute}
                  title={muted ? "Unmute (M)" : "Mute (M)"}
                  className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  {muted || volume === 0 ? (
                    <VolumeX className="h-4 w-4" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={muted ? 0 : volume}
                  onChange={(e) => setVolume(Number(e.target.value))}
                  className="w-24 cursor-pointer accent-[var(--accent)]"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
