import { Gauge } from "lucide-react";
import { usePlayerStore } from "../../stores/playerStore";

const PRESETS = [0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 2.0, 2.5, 3.0];

export function SpeedControl() {
  const { speed, setSpeed } = usePlayerStore();

  return (
    <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3.5 text-xs text-[var(--text-primary)]">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 font-semibold">
          <Gauge className="h-4 w-4 text-[var(--accent)]" />
          Playback Speed
        </span>
        <span className="rounded bg-[var(--accent-soft)] px-2 py-0.5 font-mono font-semibold text-[var(--accent)]">
          {speed.toFixed(2)}x
        </span>
      </div>

      <input
        type="range"
        min={0.25}
        max={3.0}
        step={0.05}
        value={speed}
        onChange={(e) => setSpeed(Number(e.target.value))}
        className="w-full accent-[var(--accent)]"
      />

      <div className="grid grid-cols-3 gap-1.5">
        {PRESETS.map((p) => (
          <button
            key={p}
            onClick={() => setSpeed(p)}
            className={`rounded-md py-1 text-[11px] font-medium transition ${
              Math.abs(speed - p) < 0.02
                ? "bg-[var(--accent)] text-[var(--accent-text)]"
                : "border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
            }`}
          >
            {p}x
          </button>
        ))}
      </div>
    </div>
  );
}
