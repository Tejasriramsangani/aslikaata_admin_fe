"use client";

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize2, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';

export interface ViewerPhotoItem {
  id: string;
  sourceLabel: string;
  title: string;
  subtitle?: string;
  objectUrl?: string | null;
  status: string;
  metadata: Array<{ label: string; value: string }>;
}

interface PickupEvidenceViewerModalProps {
  items: ViewerPhotoItem[];
  initialIndex: number;
  onClose: () => void;
}

export const PickupEvidenceViewerModal: React.FC<PickupEvidenceViewerModalProps> = ({
  items,
  initialIndex,
  onClose,
}) => {
  const [index, setIndex] = useState(initialIndex);
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ pointerId: number; x: number; y: number; startX: number; startY: number } | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const resetView = useCallback(() => { setScale(1); setPan({ x: 0, y: 0 }); dragRef.current = null; }, []);
  const boundedPan = useCallback((x: number, y: number, zoom: number) => {
    const stage = stageRef.current;
    const image = stage?.querySelector('img');
    if (!stage || !image || zoom <= 1) return { x: 0, y: 0 };
    const maxX = Math.max(0, (image.offsetWidth * zoom - stage.clientWidth) / 2);
    const maxY = Math.max(0, (image.offsetHeight * zoom - stage.clientHeight) / 2);
    return { x: Math.max(-maxX, Math.min(maxX, x)), y: Math.max(-maxY, Math.min(maxY, y)) };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.shiftKey && scale > 1 && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
        e.preventDefault();
        const dx = e.key === 'ArrowLeft' ? -40 : e.key === 'ArrowRight' ? 40 : 0;
        const dy = e.key === 'ArrowUp' ? -40 : e.key === 'ArrowDown' ? 40 : 0;
        setPan((previous) => boundedPan(previous.x + dx, previous.y + dy, scale));
      } else if (e.key === 'ArrowLeft' && index > 0) {
        resetView();
        setIndex((i) => i - 1);
      } else if (e.key === 'ArrowRight' && index < items.length - 1) {
        resetView();
        setIndex((i) => i + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [boundedPan, index, items.length, onClose, resetView, scale]);

  const current = items[index];
  if (!current) return null;

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/90 flex flex-col lg:flex-row"
      role="dialog"
      aria-modal="true"
      aria-label="Evidence photo viewer"
    >
      {/* Main Image Stage */}
      <div className="flex-1 flex flex-col min-h-0 p-4">
        <div className="flex items-center justify-between text-white pb-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[#1B5E3A] text-white">
              {current.sourceLabel}
            </span>
            <span className="text-xs text-slate-300 font-semibold">
              {index + 1} of {items.length}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => { const next = Math.max(0.5, Number((scale - 0.25).toFixed(2))); setScale(next); setPan(boundedPan(pan.x, pan.y, next)); }}
              aria-label="Zoom out"
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setScale((s) => Math.min(3, Number((s + 0.25).toFixed(2))))}
              aria-label="Zoom in"
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={resetView}
              aria-label="Fit to screen"
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={resetView}
              aria-label="Reset zoom"
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close viewer"
              className="w-9 h-9 rounded-full bg-white/15 hover:bg-rose-600 text-white flex items-center justify-center cursor-pointer ml-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div
          ref={stageRef}
          className={`relative flex-1 flex items-center justify-center overflow-hidden rounded-2xl bg-black/40 ${scale > 1 ? 'cursor-grab active:cursor-grabbing' : ''}`}
          onPointerDown={(event) => {
            if (scale <= 1 || !current.objectUrl ||
              (event.target instanceof Element && event.target.closest('button'))) return;
            dragRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, startX: pan.x, startY: pan.y };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const drag = dragRef.current;
            if (drag?.pointerId !== event.pointerId) return;
            setPan(boundedPan(drag.startX + event.clientX - drag.x, drag.startY + event.clientY - drag.y, scale));
          }}
          onPointerUp={(event) => {
            if (dragRef.current?.pointerId !== event.pointerId) return;
            dragRef.current = null;
            if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
          }}
          onPointerCancel={() => { dragRef.current = null; }}
        >
          {index > 0 && (
            <button
              type="button"
              onClick={() => {
                resetView();
                setIndex(index - 1);
              }}
              aria-label="Previous photograph"
              className="absolute left-3 z-10 w-10 h-10 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}

          {current.objectUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={current.objectUrl}
              alt={current.title}
              style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`, touchAction: scale > 1 ? 'none' : 'auto' }}
              className="max-h-full max-w-full object-contain select-none"
              draggable={false}
            />
          ) : (
            <div className="text-center text-slate-300 text-xs p-6">
              <p className="font-semibold">Image unavailable</p>
              <p className="text-slate-400 mt-1">Authenticated media could not be loaded.</p>
            </div>
          )}

          {index < items.length - 1 && (
            <button
              type="button"
              onClick={() => {
                resetView();
                setIndex(index + 1);
              }}
              aria-label="Next photograph"
              className="absolute right-3 z-10 w-10 h-10 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Contextual Metadata Panel */}
      <aside className="w-full lg:w-80 bg-[#FEFEFE] text-slate-900 p-5 border-t lg:border-t-0 lg:border-l border-slate-200 overflow-y-auto space-y-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#1B5E3A]">{current.sourceLabel}</p>
          <h3 className="text-base font-bold text-slate-900 mt-0.5">{current.title}</h3>
          {current.subtitle && <p className="text-xs text-slate-500 mt-0.5">{current.subtitle}</p>}
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
          {current.metadata.map((m) => (
            <div key={m.label} className="flex items-start justify-between gap-2 text-xs">
              <span className="text-slate-500">{m.label}</span>
              <span className="font-semibold text-slate-900 text-right">{m.value}</span>
            </div>
          ))}
        </div>

        <p className="text-[11px] text-slate-500 leading-relaxed">
          Zoom in, then drag to inspect details. Shift + arrow keys pan the image; arrow keys move between photos. Viewer controls do not modify stored evidence.
        </p>
      </aside>
    </div>
  );
};
