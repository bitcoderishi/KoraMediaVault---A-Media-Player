import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Disc3 } from "lucide-react";

interface WindowTitlebarProps {
  subtitle?: string;
}

export function WindowTitlebar({ subtitle }: WindowTitlebarProps) {
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    const win = getCurrentWindow();
    let active = true;

    win.isMaximized().then((m) => {
      if (active) setIsMaximized(m);
    });

    const unlistenPromise = win.onResized(() => {
      win.isMaximized().then((m) => {
        if (active) setIsMaximized(m);
      });
    });

    return () => {
      active = false;
      unlistenPromise.then((u) => u());
    };
  }, []);

  const handleMinimize = () => {
    getCurrentWindow().minimize().catch(console.error);
  };

  const handleToggleMaximize = async () => {
    const win = getCurrentWindow();
    await win.toggleMaximize().catch(console.error);
    const max = await win.isMaximized().catch(() => false);
    setIsMaximized(max);
  };

  const handleClose = () => {
    getCurrentWindow().close().catch(console.error);
  };

  return (
    <div
      className="window-titlebar"
      data-tauri-drag-region
      onDoubleClick={handleToggleMaximize}
      role="banner"
      aria-label="Window titlebar"
    >
      <div className="flex min-w-0 items-center gap-2 text-[11.5px] text-[var(--text-secondary)]" data-tauri-drag-region>
        <div
          className="flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] bg-[var(--accent)] text-[var(--accent-text)]"
          data-tauri-drag-region
        >
          <Disc3 className="h-3 w-3" />
        </div>
        <span className="font-semibold tracking-[-0.01em] text-[var(--text-primary)]" data-tauri-drag-region>
          Kora Media Vault
        </span>
        {subtitle && (
          <>
            <span className="text-[var(--text-muted)] opacity-70" data-tauri-drag-region>
              /
            </span>
            <span className="max-w-[360px] truncate text-[var(--text-muted)]" title={subtitle} data-tauri-drag-region>
              {subtitle}
            </span>
          </>
        )}
      </div>

      <div
        className="window-controls"
        aria-label="Window controls"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="window-ctrl-btn"
          onClick={handleMinimize}
          title="Minimize"
          aria-label="Minimize window"
        >
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <line x1="1" y1="5" x2="9" y2="5" stroke="currentColor" strokeWidth="1.2" />
          </svg>
        </button>

        <button
          type="button"
          className="window-ctrl-btn"
          onClick={handleToggleMaximize}
          title={isMaximized ? "Restore" : "Maximize"}
          aria-label={isMaximized ? "Restore window" : "Maximize window"}
        >
          {isMaximized ? (
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <path
                d="M3 1.5H8.5V7M1.5 3H7V8.5H1.5Z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.15"
              />
            </svg>
          ) : (
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <rect
                x="1.5"
                y="1.5"
                width="7"
                height="7"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.15"
              />
            </svg>
          )}
        </button>

        <button
          type="button"
          className="window-ctrl-btn close"
          onClick={handleClose}
          title="Close"
          aria-label="Close window"
        >
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <line x1="1.5" y1="1.5" x2="8.5" y2="8.5" stroke="currentColor" strokeWidth="1.25" />
            <line x1="8.5" y1="1.5" x2="1.5" y2="8.5" stroke="currentColor" strokeWidth="1.25" />
          </svg>
        </button>
      </div>
    </div>
  );
}
