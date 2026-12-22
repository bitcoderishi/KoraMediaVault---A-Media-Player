import { open } from "@tauri-apps/plugin-dialog";
import { Captions, Plus, Minus, RotateCcw } from "lucide-react";
import { usePlayerStore } from "../../stores/playerStore";
import { useSettingsStore } from "../../stores/settingsStore";
import { tauriApi } from "../../services/tauriApi";

const SUB_COLORS = [
  { label: "White", value: "#FFFFFF" },
  { label: "Yellow", value: "#FACC15" },
  { label: "Cyan", value: "#22D3EE" },
  { label: "Green", value: "#4ADE80" },
];

export function SubtitleControls() {
  const {
    tracks,
    sidecarSubtitles,
    subtitleDelay,
    setSubtitleTrack,
    addSubtitleFile,
    setSubtitleDelay,
  } = usePlayerStore();
  const { settings, updateSettings } = useSettingsStore();

  const subTracks = tracks.filter((t) => t.trackType === "sub");
  const activeSub = subTracks.find((t) => t.selected);

  const pickSubtitleFile = async () => {
    const selected = await open({
      multiple: false,
      filters: [{ name: "Subtitles", extensions: ["srt", "ass", "ssa", "vtt", "sub"] }],
    });
    if (typeof selected === "string") {
      await addSubtitleFile(selected);
    }
  };

  const applySubStyle = async (fontSize: number, color: string) => {
    await updateSettings({ subtitleFontSize: fontSize, subtitleColor: color });
    await tauriApi.playerSetSubtitleStyle(fontSize, color).catch(() => {});
  };

  return (
    <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3.5 text-xs text-[var(--text-primary)]">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 font-semibold">
          <Captions className="h-4 w-4 text-[var(--accent)]" />
          Subtitles
        </span>
        <button
          onClick={pickSubtitleFile}
          className="flex items-center gap-1 rounded-md bg-[var(--accent)] px-2 py-1 text-[11px] font-medium text-[var(--accent-text)] hover:bg-[var(--accent-hover)]"
        >
          <Plus className="h-3 w-3" />
          Add subtitle file
        </button>
      </div>

      {/* Track list */}
      <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
        <button
          onClick={() => setSubtitleTrack(null)}
          className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left transition ${
            !activeSub
              ? "bg-[var(--accent)] text-[var(--accent-text)]"
              : "hover:bg-[var(--bg-surface-hover)]"
          }`}
        >
          <span>Off</span>
        </button>

        {subTracks.map((t) => (
          <button
            key={t.id}
            onClick={() => setSubtitleTrack(t.id)}
            className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left transition ${
              t.selected
                ? "bg-[var(--accent)] text-[var(--accent-text)]"
                : "hover:bg-[var(--bg-surface-hover)]"
            }`}
          >
            <span className="truncate">
              {t.title || `Track ${t.id}`} {t.lang ? `(${t.lang.toUpperCase()})` : ""}
            </span>
            <span className="ml-2 shrink-0 text-[10px] opacity-70">
              {t.external ? "EXT" : t.codec ?? "SUB"}
            </span>
          </button>
        ))}

        {subTracks.length === 0 && sidecarSubtitles.length > 0 && (
          <div className="space-y-1 pt-1">
            <div className="text-[10px] text-[var(--text-muted)]">Detected sidecar subtitles:</div>
            {sidecarSubtitles.map((p) => (
              <button
                key={p}
                onClick={() => addSubtitleFile(p)}
                className="w-full truncate rounded-md bg-[var(--bg-surface)] px-2 py-1 text-left text-[11px] text-[var(--accent)] hover:bg-[var(--bg-surface-hover)]"
              >
                + {p.split(/[/\\]/).pop()}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Subtitle delay */}
      <div className="border-t border-[var(--border-subtle)] pt-2.5">
        <div className="mb-1.5 flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
          <span>Subtitle Delay</span>
          <span className="font-mono font-semibold text-[var(--text-primary)]">
            {subtitleDelay > 0 ? `+${subtitleDelay.toFixed(1)}s` : `${subtitleDelay.toFixed(1)}s`}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setSubtitleDelay(subtitleDelay - 0.5)}
            className="flex-1 rounded bg-[var(--bg-surface)] py-1 border border-[var(--border-subtle)] hover:bg-[var(--bg-surface-hover)]"
          >
            -0.5s
          </button>
          <button
            onClick={() => setSubtitleDelay(subtitleDelay - 0.1)}
            className="rounded bg-[var(--bg-surface)] px-2 py-1 border border-[var(--border-subtle)] hover:bg-[var(--bg-surface-hover)]"
          >
            <Minus className="h-3 w-3" />
          </button>
          <button
            onClick={() => setSubtitleDelay(0)}
            title="Reset delay"
            className="rounded bg-[var(--bg-surface)] px-2 py-1 border border-[var(--border-subtle)] hover:bg-[var(--bg-surface-hover)]"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
          <button
            onClick={() => setSubtitleDelay(subtitleDelay + 0.1)}
            className="rounded bg-[var(--bg-surface)] px-2 py-1 border border-[var(--border-subtle)] hover:bg-[var(--bg-surface-hover)]"
          >
            <Plus className="h-3 w-3" />
          </button>
          <button
            onClick={() => setSubtitleDelay(subtitleDelay + 0.5)}
            className="flex-1 rounded bg-[var(--bg-surface)] py-1 border border-[var(--border-subtle)] hover:bg-[var(--bg-surface-hover)]"
          >
            +0.5s
          </button>
        </div>
      </div>

      {/* Font size & color */}
      <div className="space-y-2 border-t border-[var(--border-subtle)] pt-2.5">
        <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
          <span>Font Size</span>
          <span className="font-semibold text-[var(--text-primary)]">{settings.subtitleFontSize}px</span>
        </div>
        <input
          type="range"
          min={22}
          max={72}
          step={2}
          value={settings.subtitleFontSize}
          onChange={(e) => applySubStyle(Number(e.target.value), settings.subtitleColor)}
          className="w-full accent-[var(--accent)]"
        />

        <div className="flex items-center justify-between">
          <span className="text-[11px] text-[var(--text-secondary)]">Color</span>
          <div className="flex items-center gap-1.5">
            {SUB_COLORS.map((c) => (
              <button
                key={c.value}
                onClick={() => applySubStyle(settings.subtitleFontSize, c.value)}
                title={c.label}
                className={`h-5 w-5 rounded-full border-2 ${
                  settings.subtitleColor === c.value
                    ? "scale-110 border-[var(--accent)]"
                    : "border-[var(--border-strong)]"
                }`}
                style={{ backgroundColor: c.value }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
