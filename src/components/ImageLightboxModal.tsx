import {
  ArrowsInSimple,
  CaretLeft,
  CaretRight,
  DownloadSimple,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  X,
} from "@phosphor-icons/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePareStore } from "../store/usePareStore";

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.25;

export function ImageLightboxModal() {
  const lightbox = usePareStore((s) => s.lightbox);
  const openLightbox = usePareStore((s) => s.openLightbox);
  const closeLightbox = usePareStore((s) => s.closeLightbox);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; px: number; py: number } | null>(
    null
  );

  const resetView = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setDragging(false);
    dragStartRef.current = null;
  }, []);

  useEffect(() => {
    resetView();
  }, [lightbox?.index, lightbox?.images, resetView]);

  const images = lightbox?.images ?? [];
  const index = lightbox?.index ?? 0;
  const current = images[index];
  const hasMultiple = images.length > 1;

  const goPrev = useCallback(() => {
    if (!hasMultiple) return;
    const prevIdx = (index - 1 + images.length) % images.length;
    openLightbox(images, prevIdx);
  }, [hasMultiple, index, images, openLightbox]);

  const goNext = useCallback(() => {
    if (!hasMultiple) return;
    const nextIdx = (index + 1) % images.length;
    openLightbox(images, nextIdx);
  }, [hasMultiple, index, images, openLightbox]);

  const zoomIn = useCallback(() => {
    setZoom((z) => Math.min(MAX_ZOOM, Math.round((z + ZOOM_STEP) * 100) / 100));
  }, []);

  const zoomOut = useCallback(() => {
    setZoom((z) => {
      const next = Math.max(MIN_ZOOM, Math.round((z - ZOOM_STEP) * 100) / 100);
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  }, []);

  useEffect(() => {
    if (!lightbox) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeLightbox();
      } else if (e.key === "ArrowLeft" && hasMultiple) {
        e.preventDefault();
        goPrev();
      } else if (e.key === "ArrowRight" && hasMultiple) {
        e.preventDefault();
        goNext();
      } else if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        zoomIn();
      } else if (e.key === "-") {
        e.preventDefault();
        zoomOut();
      } else if (e.key === "0") {
        e.preventDefault();
        resetView();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightbox, hasMultiple, closeLightbox, goPrev, goNext, zoomIn, zoomOut, resetView]);

  if (!lightbox || !current) return null;

  const handleDownload = () => {
    const link = document.createElement("a");
    link.href = current.src;
    link.download = current.filename || `pare-image-${index + 1}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    if (e.deltaY < 0) {
      zoomIn();
    } else if (e.deltaY > 0) {
      zoomOut();
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (zoom <= 1) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPan({ x: dragStartRef.current.px + dx, y: dragStartRef.current.py + dy });
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragStartRef.current = null;
  };

  const handleDoubleClick = () => {
    if (zoom > 1) {
      resetView();
    } else {
      setZoom(2);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Image viewer"
      className="fixed inset-0 z-[70] flex flex-col select-none"
      style={{ backgroundColor: "var(--backdrop)" }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          closeLightbox();
        }
      }}
    >
      {/* Top Toolbar */}
      <div className="shrink-0 h-12 px-4 bg-[var(--bg-panel)] border-b border-[var(--border-default)] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0 text-xs">
          <span className="font-medium text-[var(--text-primary)] truncate">
            {current.filename || current.alt || "Image preview"}
          </span>
          {hasMultiple && (
            <span className="px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-mono tabular-nums text-[11px] shrink-0">
              {index + 1} / {images.length}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="inline-flex items-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] overflow-hidden">
            <button
              type="button"
              onClick={zoomOut}
              disabled={zoom <= MIN_ZOOM}
              aria-label="Zoom out"
              title="Zoom out (-)"
              className="h-7 w-7 flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:text-[var(--text-disabled)] disabled:pointer-events-none cursor-pointer transition-colors duration-150"
            >
              <MagnifyingGlassMinus size={14} />
            </button>
            <span className="px-2 text-[11px] font-mono tabular-nums text-[var(--text-primary)] border-x border-[var(--border-soft)] min-w-[46px] text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={zoomIn}
              disabled={zoom >= MAX_ZOOM}
              aria-label="Zoom in"
              title="Zoom in (+)"
              className="h-7 w-7 flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:text-[var(--text-disabled)] disabled:pointer-events-none cursor-pointer transition-colors duration-150"
            >
              <MagnifyingGlassPlus size={14} />
            </button>
          </div>

          <button
            type="button"
            onClick={resetView}
            disabled={zoom === 1 && pan.x === 0 && pan.y === 0}
            aria-label="Reset zoom"
            title="Reset zoom (0)"
            className="h-7 px-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] hover:bg-[var(--bg-subtle)] disabled:text-[var(--text-disabled)] disabled:pointer-events-none text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer transition-colors duration-150"
          >
            <ArrowsInSimple size={13} />
            <span className="hidden sm:inline">Reset</span>
          </button>

          <button
            type="button"
            onClick={handleDownload}
            aria-label="Download image"
            title="Download image"
            className="h-7 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150"
          >
            <DownloadSimple size={13} />
            <span className="hidden sm:inline">Download</span>
          </button>

          <button
            type="button"
            onClick={closeLightbox}
            aria-label="Close image viewer"
            title="Close (Esc)"
            className="h-7 w-7 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center cursor-pointer transition-colors duration-150"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* Main Interactive Viewport */}
      <div
        className={`relative flex-1 min-h-0 flex items-center justify-center overflow-hidden p-6 ${
          zoom > 1 ? (dragging ? "cursor-grabbing" : "cursor-grab") : "cursor-zoom-in"
        }`}
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            closeLightbox();
          }
        }}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
      >
        {hasMultiple && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            aria-label="Previous image"
            title="Previous (Left Arrow)"
            className="absolute left-4 top-1/2 -translate-y-1/2 z-10 h-10 w-10 rounded-full bg-[var(--bg-card)] hover:bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[var(--text-primary)] flex items-center justify-center cursor-pointer transition-colors duration-150"
          >
            <CaretLeft size={18} />
          </button>
        )}

        <img
          src={current.src}
          alt={current.alt || current.caption || "Preview"}
          draggable={false}
          onClick={(e) => e.stopPropagation()}
          className="max-w-full max-h-full object-contain rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)]"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transition: dragging ? "none" : "transform 120ms ease-out",
          }}
        />

        {hasMultiple && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            aria-label="Next image"
            title="Next (Right Arrow)"
            className="absolute right-4 top-1/2 -translate-y-1/2 z-10 h-10 w-10 rounded-full bg-[var(--bg-card)] hover:bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[var(--text-primary)] flex items-center justify-center cursor-pointer transition-colors duration-150"
          >
            <CaretRight size={18} />
          </button>
        )}
      </div>

      {/* Caption / Metadata Footer */}
      {(current.caption || current.meta) && (
        <div className="shrink-0 px-5 py-2.5 bg-[var(--bg-panel)] border-t border-[var(--border-default)] flex flex-wrap items-center justify-between gap-3 text-xs">
          {current.caption && (
            <p className="text-[var(--text-primary)] truncate max-w-3xl">
              {current.caption}
            </p>
          )}
          {current.meta && (
            <span className="font-mono tabular-nums text-[11px] text-[var(--text-muted)] shrink-0">
              {current.meta}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
