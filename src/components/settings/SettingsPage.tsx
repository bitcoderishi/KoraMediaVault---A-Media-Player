import { useState } from "react";
import { RefreshCw, Trash2, CheckCircle2, AlertTriangle, Sliders } from "lucide-react";
import { useSettingsStore } from "../../stores/settingsStore";
import { useLibraryStore } from "../../stores/libraryStore";
import { EQ_PRESETS, usePlayerStore } from "../../stores/playerStore";
import { tauriApi } from "../../services/tauriApi";

const SUB_COLORS = ["#FFFFFF", "#FACC15", "#22D3EE", "#4ADE80"];

export function SettingsPage() {
  const { settings, updateSettings } = useSettingsStore();
  const { clearLibrary, scanPc, pcScanProgress, refreshItems } = useLibraryStore();
  const { engineStatus, showToast } = usePlayerStore();
  const [busy, setBusy] = useState(false);

  const handleClearLibrary = async () => {
    setBusy(true);
    try {
      await clearLibrary();
      showToast("Cleared all files from PlaySpace");
    } finally {
      setBusy(false);
    }
  };

  const handleClearCache = async () => {
    setBusy(true);
    try {
      await tauriApi.clearCache();
      await refreshItems();
      showToast("Cleared cached cover art and video thumbnails");
    } catch (e) {
      showToast(`Failed to clear cache: ${e}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col overflow-y-auto bg-[var(--bg-app)] p-6 text-[var(--text-primary)]">
      <div className="mx-auto w-full max-w-3xl space-y-6">
        <div>
          <h2 className="text-lg font-bold tracking-tight">Settings</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Configure Kora Media Vault playback defaults, subtitles, and PlaySpace storage.
          </p>
        </div>

        {/* Playback Engine Status */}
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              {engineStatus?.available ? (
                <CheckCircle2 className="h-5 w-5 text-[var(--success)]" />
              ) : (
                <AlertTriangle className="h-5 w-5 text-[var(--warning)]" />
              )}
              <div>
                <div className="text-xs font-semibold">
                  Playback Engine: {engineStatus?.available ? "libmpv (Native Hardware)" : "HTML5 Fallback"}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {engineStatus?.available
                    ? "Supports MKV, FLAC, AC3, DTS, multi-audio tracks, SSA/ASS subtitles, and gapless audio."
                    : engineStatus?.error || "libmpv library not found; using WebView HTML5 media fallback."}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Playback Defaults */}
        <section className="space-y-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <h3 className="text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
            Playback & Audio
          </h3>

          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-medium">Default Playback Speed</div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Applied when launching Kora Media Vault ({settings.defaultSpeed.toFixed(2)}x)
              </div>
            </div>
            <input
              type="range"
              min={0.25}
              max={3.0}
              step={0.05}
              value={settings.defaultSpeed}
              onChange={(e) => updateSettings({ defaultSpeed: Number(e.target.value) })}
              className="w-40 accent-[var(--accent)]"
            />
          </div>

          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-medium">Preferred Audio Language</div>
              <div className="text-[11px] text-[var(--text-muted)]">
                ISO 639-2 code (e.g., eng, jpn, hin, spa)
              </div>
            </div>
            <input
              type="text"
              value={settings.preferredAudioLang}
              onChange={(e) => updateSettings({ preferredAudioLang: e.target.value })}
              className="w-28 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-medium">Resume Where You Left Off</div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Automatically restore last playback position per file
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.resumePlayback}
              onChange={(e) => updateSettings({ resumePlayback: e.target.checked })}
              className="h-4 w-4 accent-[var(--accent)]"
            />
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-medium">
              <Sliders className="h-4 w-4 text-[var(--accent)]" />
              <span>Default Equalizer Preset</span>
            </div>
            <select
              value={settings.eqPreset}
              onChange={(e) => usePlayerStore.getState().setEqPreset(e.target.value)}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
            >
              {Object.keys(EQ_PRESETS).map((preset) => (
                <option key={preset} value={preset}>
                  {preset}
                </option>
              ))}
            </select>
          </div>
        </section>

        {/* Subtitle Defaults */}
        <section className="space-y-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <h3 className="text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
            Subtitles
          </h3>

          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-medium">Auto-load Matching Subtitles</div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Automatically load .srt, .ass, .ssa, .vtt, .sub files in the same folder
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.subtitleAutoLoad}
              onChange={(e) => updateSettings({ subtitleAutoLoad: e.target.checked })}
              className="h-4 w-4 accent-[var(--accent)]"
            />
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs font-medium">
              Default Font Size ({settings.subtitleFontSize}px)
            </span>
            <input
              type="range"
              min={22}
              max={72}
              step={2}
              value={settings.subtitleFontSize}
              onChange={(e) => {
                const sz = Number(e.target.value);
                updateSettings({ subtitleFontSize: sz });
                tauriApi.playerSetSubtitleStyle(sz, settings.subtitleColor).catch(() => {});
              }}
              className="w-40 accent-[var(--accent)]"
            />
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs font-medium">Default Subtitle Color</span>
            <div className="flex gap-2">
              {SUB_COLORS.map((color) => (
                <button
                  key={color}
                  onClick={() => {
                    updateSettings({ subtitleColor: color });
                    tauriApi.playerSetSubtitleStyle(settings.subtitleFontSize, color).catch(() => {});
                  }}
                  className={`h-6 w-6 rounded-full border-2 ${
                    settings.subtitleColor === color
                      ? "scale-110 border-[var(--accent)]"
                      : "border-[var(--border-strong)]"
                  }`}
                  style={{ backgroundColor: color }}
                />
              ))}
            </div>
          </div>
        </section>

        {/* PlaySpace Maintenance */}
        <section className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <h3 className="text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
            PlaySpace Library & Cache
          </h3>
          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => scanPc()}
              disabled={busy || Boolean(pcScanProgress?.scanning)}
              className="flex items-center gap-2 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${pcScanProgress?.scanning ? "animate-spin" : ""}`} />
              {pcScanProgress?.scanning ? "Scanning PC..." : "Scan Entire PC"}
            </button>
            <button
              onClick={handleClearCache}
              disabled={busy}
              className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} />
              Clear Thumbnail & Cover Cache
            </button>
            <button
              onClick={handleClearLibrary}
              disabled={busy}
              className="flex items-center gap-2 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3.5 py-2 text-xs font-medium text-[var(--danger)] hover:opacity-85 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
              Clear PlaySpace Files
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
