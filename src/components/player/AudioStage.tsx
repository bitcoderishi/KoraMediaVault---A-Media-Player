import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Music, Sliders, Timer, Gauge, Disc3, User, Clock, HardDrive } from "lucide-react";
import { EQ_PRESETS, usePlayerStore } from "../../stores/playerStore";
import { useLibraryStore } from "../../stores/libraryStore";
import { tauriApi, toAssetUrl } from "../../services/tauriApi";
import type { AudioTrackDetails } from "../../types/media";
import { displayTitle, formatBytes, formatDuration } from "../../utils/format";
import { SpeedControl } from "./SpeedControl";
import { ContextMenu, type ContextMenuEntry } from "../common/ContextMenu";
import { buildAudioSettingsMenuEntries } from "./audioContextMenus";

const SLEEP_OPTIONS = [15, 30, 45, 60, 90];
const WAVE_BARS = [
  0.35, 0.55, 0.75, 0.45, 0.9, 0.65, 1.0, 0.5, 0.85, 0.6, 0.95, 0.4, 0.8, 0.7,
  0.7, 0.8, 0.4, 0.95, 0.6, 0.85, 0.5, 1.0, 0.65, 0.9, 0.45, 0.75, 0.55, 0.35,
];

export function AudioStage() {
  const {
    engineStatus,
    currentMedia,
    paused,
    timePos,
    duration,
    volume,
    muted,
    speed,
    eqPreset,
    sleepTimerEndsAt,
    setEqPreset,
    setSleepTimer,
    onMpvProperty,
    onMpvEndFile,
  } = usePlayerStore();
  const { items, setActiveView } = useLibraryStore();
  const [showSpeed, setShowSpeed] = useState(false);
  const [remainingMin, setRemainingMin] = useState<number | null>(null);
  const [details, setDetails] = useState<AudioTrackDetails | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    entries: ContextMenuEntry[];
  } | null>(null);
  const htmlAudioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    if (!currentMedia?.path) {
      setDetails(null);
      return;
    }
    let active = true;
    const fetchDetails = () => {
      tauriApi
        .playerGetAudioDetails(currentMedia.path)
        .then((d) => {
          if (active) setDetails(d);
        })
        .catch(() => {});
    };
    fetchDetails();
    const t = window.setTimeout(fetchDetails, 450);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [currentMedia?.path]);

  useEffect(() => {
    if (!sleepTimerEndsAt) {
      setRemainingMin(null);
      return;
    }
    const tick = () => {
      const diff = sleepTimerEndsAt - Date.now();
      if (diff <= 0) {
        setRemainingMin(0);
        usePlayerStore.getState().setSleepTimer(null);
        if (!usePlayerStore.getState().paused) {
          usePlayerStore.getState().togglePause();
        }
      } else {
        setRemainingMin(Math.ceil(diff / 60_000));
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [sleepTimerEndsAt]);

  useEffect(() => {
    const a = htmlAudioRef.current;
    if (!a || engineStatus?.available) return;
    if (paused) a.pause();
    else a.play().catch(() => {});
  }, [paused, currentMedia?.path, engineStatus?.available]);

  useEffect(() => {
    const a = htmlAudioRef.current;
    if (!a || engineStatus?.available) return;
    a.volume = muted ? 0 : Math.min(1, volume / 100);
    a.playbackRate = speed;
  }, [volume, muted, speed, engineStatus?.available]);

  if (!currentMedia) return null;

  const resolvedCover = details?.coverPath || currentMedia.coverPath;
  const coverUrl = toAssetUrl(resolvedCover);
  const fallbackSrc = !engineStatus?.available ? toAssetUrl(currentMedia.path) : null;
  const folderAudioItems = items.filter((i) => i.mediaType === "audio");

  const resolvedTitle = details?.title || displayTitle(currentMedia);
  const resolvedArtist = details?.artist || currentMedia.artist || "Unknown Artist";
  const resolvedAlbum = details?.album || currentMedia.album || "Single / No Album Tag";
  const resolvedDuration = duration || details?.duration || currentMedia.duration;
  const resolvedCodec = details?.codec || currentMedia.codec || currentMedia.extension.toUpperCase();
  const isPlaying = !paused;

  return (
    <div
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setContextMenu({
          x: e.clientX,
          y: e.clientY,
          entries: buildAudioSettingsMenuEntries(folderAudioItems),
        });
      }}
      className="relative flex flex-1 flex-col items-center justify-center overflow-y-auto overflow-x-hidden bg-[var(--bg-reader)] p-8 text-[var(--text-primary)]"
    >
      {/* Ambient Album Blur Backdrop */}
      {coverUrl && (
        <div
          className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-18 blur-3xl transition-opacity duration-700"
          style={{ backgroundImage: `url(${coverUrl})` }}
        />
      )}

      {/* Animated Warm Gradient Orbs in the Open Background */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="absolute top-[12%] left-[18%] h-72 w-72 rounded-full opacity-25 blur-3xl"
          style={{
            background: "radial-gradient(circle, rgba(184,104,31,0.55), transparent 70%)",
            animation: "koraOrbDrift 14s ease-in-out infinite",
            animationPlayState: isPlaying ? "running" : "paused",
          }}
        />
        <div
          className="absolute right-[16%] bottom-[14%] h-80 w-80 rounded-full opacity-20 blur-3xl"
          style={{
            background: "radial-gradient(circle, rgba(217,146,72,0.55), transparent 70%)",
            animation: "koraOrbDrift 18s ease-in-out infinite reverse",
            animationPlayState: isPlaying ? "running" : "paused",
          }}
        />
      </div>

      {/* Symmetric Animated Audio Visualizer Wave across Open Background */}
      <div className="pointer-events-none absolute inset-x-0 top-[34%] flex -translate-y-1/2 items-center justify-center gap-2 px-10 opacity-45">
        {WAVE_BARS.map((heightRatio, idx) => (
          <div
            key={idx}
            className="w-1.5 rounded-full bg-[var(--accent)]"
            style={{
              height: `${Math.round(heightRatio * 140)}px`,
              transformOrigin: "center",
              animation: `koraWaveBar ${1.05 + (idx % 5) * 0.18}s ease-in-out ${(idx % 7) * 0.11}s infinite`,
              animationPlayState: isPlaying ? "running" : "paused",
              opacity: isPlaying ? undefined : 0.2,
            }}
          />
        ))}
      </div>

      {!engineStatus?.available && fallbackSrc && (
        <audio
          ref={htmlAudioRef}
          src={fallbackSrc}
          onTimeUpdate={(e) => onMpvProperty("time-pos", e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => onMpvProperty("duration", e.currentTarget.duration)}
          onEnded={() => onMpvEndFile(true, null)}
        />
      )}

      <button
        onClick={() => setActiveView("library")}
        className="absolute top-5 left-5 z-20 flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 px-3 py-1.5 text-xs font-medium shadow-sm backdrop-blur hover:bg-[var(--bg-surface-hover)]"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to PlaySpace
      </button>

      <div className="relative z-10 flex w-full max-w-2xl flex-col items-center text-center">
        {/* Audio Square + Expanding Soundwave Rings + Spinning Vinyl Disc Behind */}
        <div className="relative flex items-center justify-center">
          {/* Concentric Expanding Soundwave Rings */}
          <span
            className="pointer-events-none absolute h-64 w-64 rounded-3xl border border-[var(--accent)]/40"
            style={{
              animation: "koraPulseRing 3s cubic-bezier(0.2, 0.6, 0.4, 1) infinite",
              animationPlayState: isPlaying ? "running" : "paused",
              opacity: isPlaying ? undefined : 0,
            }}
          />
          <span
            className="pointer-events-none absolute h-64 w-64 rounded-3xl border border-[var(--accent)]/30"
            style={{
              animation: "koraPulseRing 3s cubic-bezier(0.2, 0.6, 0.4, 1) 1.5s infinite",
              animationPlayState: isPlaying ? "running" : "paused",
              opacity: isPlaying ? undefined : 0,
            }}
          />

          {/* Subtle Spinning Vinyl Disc Peeking Behind the Album Square */}
          <div
            className="pointer-events-none absolute -right-14 flex h-56 w-56 items-center justify-center rounded-full border border-[var(--border-strong)] bg-gradient-to-br from-[#2d2620] via-[#1c1713] to-[#3a3129] shadow-xl"
            style={{
              animation: "koraSpinVinyl 10s linear infinite",
              animationPlayState: isPlaying ? "running" : "paused",
            }}
          >
            <div className="h-40 w-40 rounded-full border border-white/10" />
            <div className="absolute h-24 w-24 rounded-full border border-white/10" />
            <div className="absolute flex h-14 w-14 items-center justify-center rounded-full bg-[var(--accent)] shadow-inner">
              <div className="h-3.5 w-3.5 rounded-full bg-[var(--bg-surface)]" />
            </div>
          </div>

          {/* Primary Song Image / Album Square */}
          <div className="relative z-10 flex h-64 w-64 items-center justify-center overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[0_18px_44px_rgba(35,26,14,0.2)]">
            {coverUrl ? (
              <img src={coverUrl} alt={resolvedTitle} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[var(--bg-surface)] to-[var(--bg-sidebar)]">
                <Music className="h-20 w-20 text-[var(--accent)] opacity-80" />
                <span className="mt-2 text-[10px] font-semibold tracking-widest text-[var(--text-muted)] uppercase">
                  {currentMedia.extension}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Title & Attached Rich Audio Metadata */}
        <h2 className="mt-6 text-xl font-bold tracking-tight text-[var(--text-primary)]">
          {resolvedTitle}
        </h2>

        <div className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs font-medium text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <User className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>{resolvedArtist}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Disc3 className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>{resolvedAlbum}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            <Clock className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>
              {formatDuration(timePos)} / {formatDuration(resolvedDuration)}
            </span>
          </span>
        </div>

        {/* Detailed Metadata Strip (Codec, Bitrate, Sample Rate, Channels, Genre/Year, Size) */}
        <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-[var(--text-muted)]">
          <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]/85 px-2 py-0.5 font-semibold uppercase text-[var(--text-primary)] backdrop-blur">
            {resolvedCodec}
          </span>
          {details?.bitrateKbps && (
            <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]/85 px-2 py-0.5 tabular-nums backdrop-blur">
              {details.bitrateKbps} kbps
            </span>
          )}
          {details?.sampleRate && (
            <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]/85 px-2 py-0.5 tabular-nums backdrop-blur">
              {(details.sampleRate / 1000).toFixed(1)} kHz
            </span>
          )}
          {details?.channels && (
            <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]/85 px-2 py-0.5 backdrop-blur">
              {details.channels === 2 ? "Stereo" : details.channels === 1 ? "Mono" : `${details.channels}ch`}
            </span>
          )}
          {details?.genre && (
            <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]/85 px-2 py-0.5 backdrop-blur">
              {details.genre}
            </span>
          )}
          {details?.year && (
            <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]/85 px-2 py-0.5 tabular-nums backdrop-blur">
              {details.year}
            </span>
          )}
          <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]/85 px-2 py-0.5 tabular-nums backdrop-blur">
            <HardDrive className="h-3 w-3 opacity-70" />
            {formatBytes(currentMedia.sizeBytes)}
          </span>
          <span className="rounded-md bg-[rgba(47,133,90,0.12)] px-2 py-0.5 font-medium text-[var(--success)]">
            Gapless Enabled
          </span>
        </div>

        {/* Equalizer Presets & Sleep Timer */}
        <div className="mt-6 grid w-full grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/85 p-4 text-left shadow-sm backdrop-blur-md">
            <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold">
              <Sliders className="h-4 w-4 text-[var(--accent)]" />
              <span>Equalizer Preset</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {Object.keys(EQ_PRESETS).map((preset) => (
                <button
                  key={preset}
                  onClick={() => setEqPreset(preset)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                    eqPreset === preset
                      ? "bg-[var(--accent)] text-[var(--accent-text)]"
                      : "border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/85 p-4 text-left shadow-sm backdrop-blur-md">
            <div className="mb-2.5 flex items-center justify-between text-xs font-semibold">
              <span className="flex items-center gap-2">
                <Timer className="h-4 w-4 text-[var(--accent)]" />
                <span>Sleep Timer</span>
              </span>
              {remainingMin !== null && (
                <span className="text-[11px] text-[var(--warning)]">{remainingMin}m left</span>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => setSleepTimer(null)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                  sleepTimerEndsAt === null
                    ? "bg-[var(--accent)] text-[var(--accent-text)]"
                    : "border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
                }`}
              >
                Off
              </button>
              {SLEEP_OPTIONS.map((m) => (
                <button
                  key={m}
                  onClick={() => setSleepTimer(m)}
                  className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
                >
                  {m}m
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Fine speed */}
        <div className="relative mt-4">
          <button
            onClick={() => setShowSpeed(!showSpeed)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 px-3 py-1.5 text-xs text-[var(--text-primary)] shadow-sm backdrop-blur hover:bg-[var(--bg-surface-hover)]"
          >
            <Gauge className="h-4 w-4 text-[var(--accent)]" />
            <span>Speed: {speed.toFixed(2)}x</span>
          </button>
          {showSpeed && (
            <div className="absolute bottom-11 left-1/2 z-30 w-64 -translate-x-1/2 shadow-xl">
              <SpeedControl />
            </div>
          )}
        </div>
      </div>

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          entries={contextMenu.entries}
          onClose={() => setContextMenu(null)}
        />
      )}
    </div>
  );
}
