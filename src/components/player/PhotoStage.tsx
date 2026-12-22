import { useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  FlipHorizontal,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  ZoomIn,
  ZoomOut,
  Rotate3d,
} from "lucide-react";
import { useLibraryStore } from "../../stores/libraryStore";
import { usePlayerStore } from "../../stores/playerStore";
import { toAssetUrl } from "../../services/tauriApi";
import { displayTitle, formatBytes } from "../../utils/format";

export function PhotoStage() {
  const { currentPhoto, photoList, openPhoto, setActiveView } = useLibraryStore();
  const { isFullscreen, setFullscreen } = usePlayerStore();

  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [slideshow, setSlideshow] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });

  const currentIdx = currentPhoto
    ? photoList.findIndex((p) => p.path === currentPhoto.path)
    : -1;

  const resetTransform = () => {
    setZoom(1);
    setRotation(0);
    setFlipped(false);
    setPan({ x: 0, y: 0 });
  };

  useEffect(() => {
    resetTransform();
  }, [currentPhoto?.path]);

  const goPrev = () => {
    if (photoList.length === 0) return;
    const prevIdx = currentIdx > 0 ? currentIdx - 1 : photoList.length - 1;
    openPhoto(photoList[prevIdx], photoList);
  };

  const goNext = () => {
    if (photoList.length === 0) return;
    const nextIdx = currentIdx >= 0 && currentIdx < photoList.length - 1 ? currentIdx + 1 : 0;
    openPhoto(photoList[nextIdx], photoList);
  };

  useEffect(() => {
    if (!slideshow || photoList.length <= 1) return;
    const id = window.setInterval(goNext, 3500);
    return () => window.clearInterval(id);
  }, [slideshow, currentIdx, photoList.length]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        goPrev();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        goNext();
      } else if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        setZoom((z) => Math.min(5, Number((z + 0.25).toFixed(2))));
      } else if (e.key === "-") {
        e.preventDefault();
        setZoom((z) => Math.max(0.25, Number((z - 0.25).toFixed(2))));
      } else if (e.key === "0") {
        e.preventDefault();
        resetTransform();
      } else if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        setRotation((r) => (r + 90) % 360);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentIdx, photoList]);

  const toggleFullscreen = async () => {
    const win = getCurrentWindow();
    const next = !isFullscreen;
    await win.setFullscreen(next);
    setFullscreen(next);
  };

  if (!currentPhoto) return null;

  const photoUrl = toAssetUrl(currentPhoto.path);

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-[var(--bg-reader)] text-[var(--text-primary)]">
      {/* Top Toolbar */}
      <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2">
        <div className="flex min-w-0 items-center gap-3">
          <button
            onClick={() => {
              setSlideshow(false);
              setActiveView("library");
            }}
            className="flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold">{displayTitle(currentPhoto)}</div>
            <div className="text-[11px] text-[var(--text-muted)]">
              {currentPhoto.width && currentPhoto.height
                ? `${currentPhoto.width}×${currentPhoto.height} • `
                : ""}
              {currentPhoto.extension.toUpperCase()} • {formatBytes(currentPhoto.sizeBytes)}
              {photoList.length > 1 ? ` • ${currentIdx + 1} / ${photoList.length}` : ""}
            </div>
          </div>
        </div>

        {/* Viewer Controls */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setZoom((z) => Math.max(0.25, Number((z - 0.25).toFixed(2))))}
            title="Zoom Out (-)"
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="w-12 text-center text-xs font-medium tabular-nums text-[var(--text-secondary)]">
            {Math.round(zoom * 100)}%
          </span>
          <button
            onClick={() => setZoom((z) => Math.min(5, Number((z + 0.25).toFixed(2))))}
            title="Zoom In (+)"
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
          >
            <ZoomIn className="h-4 w-4" />
          </button>

          <button
            onClick={resetTransform}
            title="Fit / Reset (0)"
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
          >
            <Rotate3d className="inline h-3.5 w-3.5 mr-1" />
            Fit
          </button>

          <button
            onClick={() => setRotation((r) => (r - 90 + 360) % 360)}
            title="Rotate Left"
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <button
            onClick={() => setRotation((r) => (r + 90) % 360)}
            title="Rotate Right (R)"
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
          >
            <RotateCw className="h-4 w-4" />
          </button>
          <button
            onClick={() => setFlipped((f) => !f)}
            title="Flip Horizontal"
            className={`rounded-lg border p-1.5 ${
              flipped
                ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
            }`}
          >
            <FlipHorizontal className="h-4 w-4" />
          </button>

          {photoList.length > 1 && (
            <button
              onClick={() => setSlideshow((s) => !s)}
              title="Toggle Slideshow"
              className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                slideshow
                  ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
              }`}
            >
              {slideshow ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>Slideshow</span>
            </button>
          )}

          <button
            onClick={toggleFullscreen}
            title="Fullscreen (F)"
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
          >
            {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Main Photo Canvas */}
      <div
        onWheel={(e) => {
          e.preventDefault();
          const delta = e.deltaY < 0 ? 0.15 : -0.15;
          setZoom((z) => Math.max(0.25, Math.min(5, Number((z + delta).toFixed(2)))));
        }}
        onMouseDown={(e) => {
          if (zoom <= 1) return;
          setDragging(true);
          dragStartRef.current = {
            x: e.clientX,
            y: e.clientY,
            panX: pan.x,
            panY: pan.y,
          };
        }}
        onMouseMove={(e) => {
          if (!dragging) return;
          setPan({
            x: dragStartRef.current.panX + (e.clientX - dragStartRef.current.x),
            y: dragStartRef.current.panY + (e.clientY - dragStartRef.current.y),
          });
        }}
        onMouseUp={() => setDragging(false)}
        onMouseLeave={() => setDragging(false)}
        className={`relative flex flex-1 items-center justify-center overflow-hidden p-6 ${
          zoom > 1 ? (dragging ? "cursor-grabbing" : "cursor-grab") : "cursor-default"
        }`}
      >
        {photoList.length > 1 && (
          <button
            onClick={goPrev}
            title="Previous Photo (Left Arrow)"
            className="absolute left-4 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 text-[var(--text-primary)] shadow-md backdrop-blur transition hover:bg-[var(--bg-surface)]"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        )}

        {photoUrl && (
          <img
            src={photoUrl}
            alt={displayTitle(currentPhoto)}
            draggable={false}
            className="max-h-full max-w-full rounded-lg object-contain shadow-[0_10px_30px_rgba(35,26,14,0.18)] transition-transform duration-150"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom * (flipped ? -1 : 1)}, ${zoom}) rotate(${rotation}deg)`,
            }}
          />
        )}

        {photoList.length > 1 && (
          <button
            onClick={goNext}
            title="Next Photo (Right Arrow)"
            className="absolute right-4 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 text-[var(--text-primary)] shadow-md backdrop-blur transition hover:bg-[var(--bg-surface)]"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Bottom Filmstrip */}
      {photoList.length > 1 && (
        <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2">
          {photoList.map((photo) => {
            const thumb = toAssetUrl(photo.path);
            const active = photo.path === currentPhoto.path;
            return (
              <button
                key={photo.path}
                onClick={() => openPhoto(photo, photoList)}
                className={`h-12 w-16 shrink-0 overflow-hidden rounded-md border-2 transition ${
                  active
                    ? "border-[var(--accent)] ring-2 ring-[var(--accent-soft)]"
                    : "border-transparent opacity-70 hover:opacity-100"
                }`}
              >
                {thumb && (
                  <img
                    src={thumb}
                    alt={photo.filename}
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
