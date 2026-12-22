import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check } from "lucide-react";

export type ContextMenuEntry =
  | {
      type: "item";
      label: string;
      icon?: React.ReactNode;
      hint?: string;
      checked?: boolean;
      danger?: boolean;
      disabled?: boolean;
      onClick: () => void;
    }
  | {
      type: "label";
      label: string;
    }
  | {
      type: "pills";
      label: string;
      options: { label: string; active: boolean; onClick: () => void }[];
    }
  | {
      type: "separator";
    };

interface ContextMenuProps {
  x: number;
  y: number;
  entries: ContextMenuEntry[];
  onClose: () => void;
}

export function ContextMenu({ x, y, entries, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    const maxLeft = Math.max(pad, window.innerWidth - rect.width - pad);
    const maxTop = Math.max(pad, window.innerHeight - rect.height - pad);
    setPos({
      left: Math.min(x, maxLeft),
      top: Math.min(y, maxTop),
    });
  }, [x, y, entries.length]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("mousedown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("mousedown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  return (
    <div
      ref={menuRef}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      style={{ left: pos.left, top: pos.top }}
      className="fixed z-50 w-64 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1.5 text-xs text-[var(--text-primary)] shadow-[0_14px_36px_rgba(35,26,14,0.2)]"
    >
      {entries.map((entry, idx) => {
        if (entry.type === "separator") {
          return <div key={`sep-${idx}`} className="my-1 border-t border-[var(--border-subtle)]" />;
        }
        if (entry.type === "label") {
          return (
            <div
              key={`lbl-${idx}`}
              className="px-2.5 py-1 text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase"
            >
              {entry.label}
            </div>
          );
        }
        if (entry.type === "pills") {
          return (
            <div key={`pills-${idx}`} className="px-2 py-1.5">
              <div className="mb-1.5 text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                {entry.label}
              </div>
              <div className="flex flex-wrap gap-1">
                {entry.options.map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => {
                      opt.onClick();
                      onClose();
                    }}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                      opt.active
                        ? "bg-[var(--accent)] text-[var(--accent-text)]"
                        : "border border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          );
        }

        return (
          <button
            key={`item-${idx}`}
            type="button"
            disabled={entry.disabled}
            onClick={() => {
              if (entry.disabled) return;
              entry.onClick();
              onClose();
            }}
            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left transition disabled:opacity-40 ${
              entry.danger
                ? "text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                : "text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
            }`}
          >
            <span className="flex min-w-0 items-center gap-2">
              {entry.icon && (
                <span className="shrink-0 text-[var(--text-secondary)]">{entry.icon}</span>
              )}
              <span className="truncate font-medium">{entry.label}</span>
            </span>
            <span className="ml-2 flex shrink-0 items-center gap-1 text-[10px] text-[var(--text-muted)]">
              {entry.hint && <span>{entry.hint}</span>}
              {entry.checked && <Check className="h-3.5 w-3.5 text-[var(--accent)]" />}
            </span>
          </button>
        );
      })}
    </div>
  );
}
