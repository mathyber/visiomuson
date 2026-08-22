import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useT } from '../../i18n/index.js';
import { Eraser, Paintbrush, Wand2, ZoomIn, ZoomOut, Undo2, Hand, X } from 'lucide-react';

const EDITOR_MAX_PX = 1024;
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 4;
const ZOOM_STEP = 0.25;

type Tool = 'erase' | 'restore' | 'pan';

function fitInside(w: number, h: number, max: number) {
  const s = Math.max(w, h);
  if (s <= max) return { width: w, height: h };
  const r = max / s;
  return { width: Math.max(1, Math.round(w * r)), height: Math.max(1, Math.round(h * r)) };
}

// Compact slider with click-to-edit value (same pattern as SliderRange in Sidebar)
function EditorCtrl({ label, min, max, step, value, onChange, fmt }: {
  label: string; min: number; max: number; step: number; value: number;
  onChange: (v: number) => void; fmt?: (v: number) => string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const triggerRef = useRef<HTMLSpanElement>(null);
  const [popupPos, setPopupPos] = useState<{ top: number; left: number } | null>(null);
  const display = fmt ? fmt(value) : String(value);

  useLayoutEffect(() => {
    if (!editing) return;
    const update = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const w = 64;
      setPopupPos({ top: rect.top + (rect.height - 25) / 2, left: Math.max(8, Math.min(window.innerWidth - w - 8, rect.right - w)) });
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [editing]);

  const commit = (raw: string) => {
    const n = parseFloat(raw);
    if (isFinite(n)) onChange(Math.max(min, Math.min(max, n)));
    setEditing(false);
  };

  return (
    <>
      <div className="bg-editor-ctrl">
        <span className="bg-editor-ctrl-label">{label}</span>
        <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(parseFloat(e.target.value))} />
        <span ref={triggerRef} className="bg-editor-ctrl-val" role="button" tabIndex={0}
          onClick={() => { setDraft(String(value)); setEditing(true); }}
          onKeyDown={e => { if (e.key === 'Enter') { setDraft(String(value)); setEditing(true); } }}
        >{display}</span>
      </div>
      {editing && popupPos && (
        <div className="slider-value-popup" style={{ top: popupPos.top, left: popupPos.left }}>
          <input type="number" min={min} max={max} step={step} value={draft} autoFocus className="sb-param-number-input"
            onChange={e => setDraft(e.target.value)}
            onBlur={() => commit(draft)}
            onKeyDown={e => { if (e.key === 'Enter') commit(draft); if (e.key === 'Escape') setEditing(false); }}
          />
        </div>
      )}
    </>
  );
}

export type AutoRemoveFn = (
  threshold: number,
  onProgress: (phase: 'downloading' | 'processing', pct?: number) => void,
) => Promise<ImageData>;

interface Props {
  imageUrl: string;
  imageBaseName: string;
  onAutoRemove: AutoRemoveFn;
  onApply: (file: File, name: string) => Promise<void>;
  onClose: () => void;
}

export default function BgRemoveEditor({ imageUrl, imageBaseName, onAutoRemove, onApply, onClose }: Props) {
  const { t } = useT();

  const canvasRef   = useRef<HTMLCanvasElement>(null);
  const wrapRef     = useRef<HTMLDivElement>(null);
  const originalRef = useRef<ImageData | null>(null);
  const currentRef  = useRef<ImageData | null>(null);
  const undoStackRef = useRef<ImageData[]>([]);
  const isPainting  = useRef(false);
  const lastPt      = useRef<{ x: number; y: number } | null>(null);
  const dirtyRef    = useRef(false);
  const rafRef      = useRef<number | null>(null);
  // Active touch/mouse/pen pointers, keyed by pointerId — lets a second touch
  // switch the gesture from painting to two-finger panning of the scroll area.
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const panRef      = useRef<{ midX: number; midY: number; scrollLeft: number; scrollTop: number } | null>(null);
  const mouseDownOnOverlay = useRef(false);

  const [canvasSize, setCanvasSize]     = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom]                 = useState(1.0);
  const [tool, setTool]                 = useState<Tool>('erase');
  const [brushSize, setBrushSize]       = useState(20);
  const [bgThreshold, setBgThreshold]   = useState(0.5);
  const [autoStatus, setAutoStatus]     = useState<string | null>(null);
  const [isApplying, setIsApplying]     = useState(false);

  const busy = autoStatus !== null || isApplying;

  // ── Undo ─────────────────────────────────────────────────────────────────
  const pushUndo = useCallback(() => {
    const cur = currentRef.current;
    if (!cur) return;
    undoStackRef.current.push(new ImageData(new Uint8ClampedArray(cur.data), cur.width, cur.height));
    if (undoStackRef.current.length > 30) undoStackRef.current.shift();
  }, []);

  const handleUndo = useCallback(() => {
    const prev = undoStackRef.current.pop();
    if (!prev) return;
    currentRef.current = prev;
    dirtyRef.current = true;
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !e.shiftKey) {
        e.preventDefault();
        e.stopImmediatePropagation();
        handleUndo();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [handleUndo]);

  // ── Image load ───────────────────────────────────────────────────────────
  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const { width, height } = fitInside(img.naturalWidth, img.naturalHeight, EDITOR_MAX_PX);
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, width, height);
      const data = ctx.getImageData(0, 0, width, height);
      originalRef.current = new ImageData(new Uint8ClampedArray(data.data), width, height);
      currentRef.current  = data;
      setCanvasSize({ w: width, h: height });
    };
    img.src = imageUrl;
  }, [imageUrl]);

  // ── RAF loop ─────────────────────────────────────────────────────────────
  useEffect(() => {
    const loop = () => {
      if (dirtyRef.current && currentRef.current && canvasRef.current) {
        canvasRef.current.getContext('2d')!.putImageData(currentRef.current, 0, 0);
        dirtyRef.current = false;
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => { if (rafRef.current !== null) cancelAnimationFrame(rafRef.current); };
  }, []);

  // ── Paint ────────────────────────────────────────────────────────────────
  const paint = useCallback((cx: number, cy: number) => {
    const cur = currentRef.current;
    const orig = originalRef.current;
    if (!cur || !orig) return;
    const { width, height } = cur;
    const r  = brushSize - 0.5;
    const ri = Math.ceil(r);
    const r2 = r * r;
    const x = Math.round(cx), y = Math.round(cy);
    for (let dy = -ri; dy <= ri; dy++) {
      for (let dx = -ri; dx <= ri; dx++) {
        if (dx * dx + dy * dy > r2) continue;
        const px = x + dx, py = y + dy;
        if (px < 0 || py < 0 || px >= width || py >= height) continue;
        const i = (py * width + px) * 4;
        if (tool === 'erase') {
          cur.data[i + 3] = 0;
        } else {
          cur.data[i] = orig.data[i]; cur.data[i+1] = orig.data[i+1];
          cur.data[i+2] = orig.data[i+2]; cur.data[i+3] = orig.data[i+3];
        }
      }
    }
    dirtyRef.current = true;
  }, [tool, brushSize]);

  const paintLine = useCallback((x0: number, y0: number, x1: number, y1: number) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    for (let s = 0; s <= steps; s++) { const f = s / steps; paint(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f); }
  }, [paint]);

  const canvasCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current!;
    const r = c.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (c.width / r.width), y: (e.clientY - r.top) * (c.height / r.height) };
  };

  // Centroid of all active pointers — works for a single finger/mouse or a two-finger pinch/pan alike.
  const pointersMid = () => {
    const pts = Array.from(pointersRef.current.values());
    if (pts.length === 0) return null;
    const midX = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    const midY = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    return { midX, midY };
  };

  const beginPan = () => {
    const mid = pointersMid();
    const wrap = wrapRef.current;
    if (mid && wrap) panRef.current = { ...mid, scrollLeft: wrap.scrollLeft, scrollTop: wrap.scrollTop };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (busy || (pointersRef.current.size === 0 && e.button !== 0)) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Pan when the dedicated Pan tool is active, or the moment a second finger joins
    // (so two-finger drag always pans the view, whatever tool is selected).
    if (tool === 'pan' || pointersRef.current.size >= 2) {
      if (isPainting.current) {
        // A second finger just landed — undo the accidental dot the first finger painted.
        const prev = undoStackRef.current.pop();
        if (prev) { currentRef.current = prev; dirtyRef.current = true; }
      }
      isPainting.current = false;
      lastPt.current = null;
      beginPan();
      return;
    }

    pushUndo();
    isPainting.current = true;
    const p = canvasCoords(e);
    lastPt.current = p;
    paint(p.x, p.y);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (pointersRef.current.has(e.pointerId)) pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (panRef.current) {
      e.preventDefault();
      const mid = pointersMid();
      const wrap = wrapRef.current;
      if (mid && wrap) {
        wrap.scrollLeft = panRef.current.scrollLeft - (mid.midX - panRef.current.midX);
        wrap.scrollTop  = panRef.current.scrollTop  - (mid.midY - panRef.current.midY);
      }
      return;
    }

    if (!isPainting.current) return;
    e.preventDefault();
    const p = canvasCoords(e);
    if (lastPt.current) paintLine(lastPt.current.x, lastPt.current.y, p.x, p.y);
    lastPt.current = p;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    const remaining = pointersRef.current.size;
    if (remaining === 0) { isPainting.current = false; lastPt.current = null; panRef.current = null; return; }
    // Pointer count changed (e.g. 2 fingers -> 1) while still panning — rebase to avoid a jump.
    if (tool === 'pan' || remaining >= 2) beginPan();
    else panRef.current = null;
  };

  // ── Auto-remove ──────────────────────────────────────────────────────────
  const handleAutoRemove = async () => {
    pushUndo();
    setAutoStatus('…');
    try {
      const imageData = await onAutoRemove(bgThreshold, (phase, pct) => {
        setAutoStatus(phase === 'downloading' ? `${t('removeBgDownloading')} ${pct ?? 0}%` : t('removeBgProcessing'));
      });
      const canvas = canvasRef.current!;
      if (imageData.width === canvas.width && imageData.height === canvas.height) {
        currentRef.current = imageData;
      } else {
        const tmp = document.createElement('canvas');
        tmp.width = imageData.width; tmp.height = imageData.height;
        tmp.getContext('2d')!.putImageData(imageData, 0, 0);
        const ctx = canvas.getContext('2d')!;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(tmp, 0, 0, canvas.width, canvas.height);
        currentRef.current = ctx.getImageData(0, 0, canvas.width, canvas.height);
      }
      dirtyRef.current = true;
    } catch { /* upstream */ }
    finally { setAutoStatus(null); }
  };

  const handleReset = () => {
    if (!originalRef.current) return;
    pushUndo();
    const { width, height } = originalRef.current;
    currentRef.current = new ImageData(new Uint8ClampedArray(originalRef.current.data), width, height);
    dirtyRef.current = true;
  };

  const handleApply = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setIsApplying(true);
    try {
      const blob = await new Promise<Blob>((res, rej) =>
        canvas.toBlob(b => b ? res(b) : rej(new Error('blob_failed')), 'image/webp', 0.92));
      const name = `${imageBaseName}.webp`;
      await onApply(new File([blob], name, { type: 'image/webp' }), name);
      onClose();
    } finally { setIsApplying(false); }
  };

  const zoomOut = () => setZoom(z => Math.max(ZOOM_MIN, Math.round((z - ZOOM_STEP) * 100) / 100));
  const zoomIn  = () => setZoom(z => Math.min(ZOOM_MAX, Math.round((z + ZOOM_STEP) * 100) / 100));

  const canvasStyle = canvasSize
    ? { width: Math.round(canvasSize.w * zoom), height: Math.round(canvasSize.h * zoom) }
    : {};

  return (
    <div
      className="auth-modal-overlay"
      onMouseDown={e => { mouseDownOnOverlay.current = e.target === e.currentTarget; }}
      onClick={e => { if (e.target === e.currentTarget && mouseDownOnOverlay.current) onClose(); }}
    >
      <div className="bg-editor-modal modal-shell">

        <div className="modal-header bg-editor-header">
          <span className="modal-title">{t('bgEditorTitle')}</span>
        </div>
        <button className="auth-modal-close" onClick={onClose} disabled={busy} title="Close" aria-label="Close">
          <X size={16} />
        </button>

        <div className="bg-editor-canvas-wrap" ref={wrapRef}>
          <div className="bg-editor-canvas-inner">
            <canvas
              ref={canvasRef}
              style={{ ...canvasStyle, cursor: busy ? 'wait' : tool === 'pan' ? 'grab' : tool === 'erase' ? 'cell' : 'copy', touchAction: 'none' }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            />
          </div>
        </div>

        <div className="bg-editor-toolbar">
          <div className="bg-editor-tools">
            <button className={`btn-icon${tool === 'erase'   ? ' active' : ''}`} title={t('bgEditorErase')}   disabled={busy} onClick={() => setTool('erase')}  ><Eraser    size={14} /></button>
            <button className={`btn-icon${tool === 'restore' ? ' active' : ''}`} title={t('bgEditorRestore')} disabled={busy} onClick={() => setTool('restore')}><Paintbrush size={14} /></button>
            <button className={`btn-icon${tool === 'pan'     ? ' active' : ''}`} title={t('bgEditorPan')}     disabled={busy} onClick={() => setTool('pan')}    ><Hand       size={14} /></button>
            <button className="btn-icon" title={t('bgEditorUndoBtn')} disabled={busy} onClick={handleUndo}><Undo2 size={14} /></button>
          </div>

          <EditorCtrl label={t('bgEditorBrushSize')} min={1} max={80} step={1} value={brushSize} onChange={v => setBrushSize(Math.round(v))} fmt={v => `${v}px`} />
          <div className="bg-editor-sep" />
          <EditorCtrl label={t('bgRemoveThreshold')} min={5} max={95} step={5} value={Math.round(bgThreshold * 100)} onChange={v => setBgThreshold(v / 100)} fmt={v => `${v}%`} />

          <button className="btn bg-editor-auto-btn" disabled={busy} onClick={handleAutoRemove} title={t('bgEditorAutoTooltip')}>
            <Wand2 size={13} />{t('bgEditorAuto')}
          </button>

          <div className="bg-editor-zoom">
            <button className="btn-icon" onClick={zoomOut} disabled={zoom <= ZOOM_MIN}><ZoomOut size={13}/></button>
            <span className="bg-editor-zoom-val">{Math.round(zoom * 100)}%</span>
            <button className="btn-icon" onClick={zoomIn}  disabled={zoom >= ZOOM_MAX}><ZoomIn  size={13}/></button>
          </div>
        </div>

        <div className="bg-editor-actions">
          <button className="btn" disabled={busy} onClick={handleReset}>↺ {t('bgEditorReset')}</button>
          <span className="bg-editor-status">{autoStatus ?? ''}</span>
          <div className="bg-editor-actions-right">
            <button className="btn" disabled={busy} onClick={onClose}>{t('cancel')}</button>
            <button className="btn bg-editor-apply-btn" disabled={busy} onClick={handleApply}>
              {isApplying ? '…' : t('bgEditorApply')}
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}
