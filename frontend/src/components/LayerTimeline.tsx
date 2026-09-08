import { useRef, useState, useCallback, useEffect } from 'react';
import { ChevronDown, ChevronUp, LocateFixed, LocateOff, Minus, Plus, X } from 'lucide-react';
import type { Layer } from '../api/client.js';
import { resolveGeneratorType } from '@shared/modules/resolveGeneratorType.js';
import { EFFECT_REGISTRY, type EffectName } from '@shared/effects/registry.js';
import { DEFAULT_SPECTRUM_STYLE, SPECTRUM_REGISTRY, type SpectrumStyle } from '@shared/spectrum/registry.js';
import { getLayerTimeSegments, type LayerTimeSegment } from '@shared/renderUtils.js';
import { DEFAULT_THREE_D_EFFECT, THREE_D_REGISTRY, type ThreeDEffectName } from '../visualizer/threeDEffects/registry.js';
import { useT, type TranslationKey } from '../i18n/index.js';
import { isCustomCodeLayer } from './layersSidebar/customCode.js';

const ROW_HEIGHT = 28;
const MIN_DURATION = 0.1;
const AXIS_HEIGHT = 20;
const SCROLLBAR_H = 8;
const MAX_VISIBLE_ROWS = 8;
const RESIZE_HANDLE_H = 5;
const SNAP_PX = 8; // pixel threshold for snapping
const ADD_HINT_CLEARANCE_PX = 9; // min pixel gap from a block edge before the "add segment" hint is shown
const MIN_PANEL_H = ROW_HEIGHT + AXIS_HEIGHT + SCROLLBAR_H + 2;
const MIN_ZOOM = 1;
const MAX_ZOOM = 50;
const ZOOM_STEP = 1.25;

const LS_COLLAPSED = 'timeline-collapsed';
const LS_HEIGHT    = 'timeline-height';
const LS_FOLLOW    = 'timeline-follow';

function formatTime(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function clampZoom(value: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, value));
}

interface Props {
  layers: Layer[];
  activeLayerId: string | null;
  onLayerSelect: (id: string) => void;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
  currentTime: number;
  duration: number;
  onSeek: (time: number) => void;
}

function getLayerName(layer: Layer, lang: string, t: (k: TranslationKey) => string): string {
  const gt = resolveGeneratorType(layer);
  if (gt === 'image') return (layer.imageParams?.imageName as string | undefined) ?? t('imageLayer');
  if (gt === 'text') {
    return layer.text ? layer.text.split('\n')[0].slice(0, 18) || t('textLayer') : t('textLayer');
  }
  if (gt === 'subtitles') {
    const firstLine = layer.cues?.[0]?.text.split('\n')[0].slice(0, 18);
    return firstLine || t('subtitleLayer');
  }
  if (gt === 'shape') {
    switch (layer.shapeKind) {
      case 'ellipse': return t('shapeEllipse');
      case 'line': return t('shapeLine');
      case 'polygon': return t('shapePolygon');
      case 'heart': return t('shapeHeart');
      case 'star': return t('shapeStar');
      case 'rect':
      default:
        return t('shapeRect');
    }
  }
  if (gt === 'spectrum') {
    const style = (layer.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE) as SpectrumStyle;
    return SPECTRUM_REGISTRY[style]?.label[lang as 'en' | 'ru'] ?? t('spectrumLayer');
  }
  if (gt === '3d') {
    const threeDEffect = (layer.threeDEffect ?? DEFAULT_THREE_D_EFFECT) as ThreeDEffectName;
    return THREE_D_REGISTRY[threeDEffect]?.label[lang as 'en' | 'ru'] ?? t('effectLayer');
  }
  const effect = (layer.effect ?? 'waveform') as EffectName;
  const effectLabel = EFFECT_REGISTRY[effect]?.label[lang as 'en' | 'ru'] ?? t('effectLayer');
  if (effect === 'aicustom') {
    // Mirrors layerPresentation.tsx's getLayerDisplayName so AI-effect rows show their own
    // name here too, instead of the generic effect label for every such layer.
    if (isCustomCodeLayer(layer)) return t('customCodeLayer');
    const globalName = typeof layer.effectParams?.aiGlobalEffectName === 'string' ? layer.effectParams.aiGlobalEffectName.trim() : '';
    if (globalName) return globalName.slice(0, 18);
    const savedName = typeof layer.effectParams?.aiSavedEffectName === 'string' ? layer.effectParams.aiSavedEffectName.trim() : '';
    if (savedName) return `${savedName.slice(0, 18)} — ${effectLabel}`;
    const prompt = typeof layer.effectParams?.aiPrompt === 'string' ? layer.effectParams.aiPrompt.trim() : '';
    if (prompt) return `${prompt.slice(0, 18)} — ${effectLabel}`;
  }
  return effectLabel;
}

export default function LayerTimeline({
  layers,
  activeLayerId,
  onLayerSelect,
  onLayerChange,
  currentTime,
  duration,
  onSeek,
}: Props) {
  const { t, lang } = useT();
  const scrollRef = useRef<HTMLDivElement>(null);
  const labelsBodyRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const effectiveDuration = duration > 0 ? duration : 60;

  // Collapse state
  const [collapsed, setCollapsed] = useState<boolean>(() => localStorage.getItem(LS_COLLAPSED) === 'true');

  // Follow playhead (auto-scroll)
  const [followPlayhead, setFollowPlayhead] = useState<boolean>(() => localStorage.getItem(LS_FOLLOW) !== 'false');

  const toggleFollowPlayhead = useCallback(() => {
    setFollowPlayhead(f => {
      const next = !f;
      localStorage.setItem(LS_FOLLOW, String(next));
      return next;
    });
  }, []);

  // User-controlled height (null = auto based on layer count)
  const [userHeight, setUserHeight] = useState<number | null>(() => {
    const stored = localStorage.getItem(LS_HEIGHT);
    if (!stored) return null;
    const v = parseInt(stored, 10);
    return isNaN(v) ? null : v;
  });

  const toggleCollapsed = useCallback(() => {
    setCollapsed(c => {
      const next = !c;
      localStorage.setItem(LS_COLLAPSED, String(next));
      return next;
    });
  }, []);

  // Resize handle drag
  const handleResizePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const startY = e.clientY;
    const wrap = wrapRef.current;
    if (!wrap) return;
    const startH = wrap.getBoundingClientRect().height - RESIZE_HANDLE_H;

    const onMove = (ev: PointerEvent) => {
      const delta = startY - ev.clientY; // dragging up = taller
      const newH = Math.max(MIN_PANEL_H, startH + delta);
      setUserHeight(newH);
    };
    const onUp = () => {
      setUserHeight(h => {
        if (h !== null) localStorage.setItem(LS_HEIGHT, String(h));
        return h;
      });
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }, []);

  // Derived: total virtual width of the track area
  const trackAreaRef = useRef<HTMLDivElement>(null);
  const [trackAreaWidth, setTrackAreaWidth] = useState(600);

  useEffect(() => {
    const el = trackAreaRef.current;
    if (!el) return;
    const ro = new ResizeObserver(entries => {
      setTrackAreaWidth(entries[0].contentRect.width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const totalWidth = trackAreaWidth * zoom;

  const timeToX = useCallback((t: number) => (t / effectiveDuration) * totalWidth, [effectiveDuration, totalWidth]);
  const xToTime = useCallback((x: number) => (x / totalWidth) * effectiveDuration, [effectiveDuration, totalWidth]);

  // Auto-scroll playhead into view while playing
  useEffect(() => {
    if (!followPlayhead) return;
    const container = scrollRef.current;
    if (!container) return;
    const x = timeToX(currentTime);
    const { scrollLeft, clientWidth } = container;
    const margin = clientWidth * 0.15;
    if (x < scrollLeft + margin) {
      container.scrollLeft = Math.max(0, x - margin);
    } else if (x > scrollLeft + clientWidth - margin) {
      container.scrollLeft = x - clientWidth + margin;
    }
  }, [currentTime, timeToX, followPlayhead]);

  // Zoom via wheel — must use native listener with passive:false so preventDefault works
  const zoomRef = useRef(zoom);
  useEffect(() => { zoomRef.current = zoom; }, [zoom]);
  const trackAreaWidthRef = useRef(trackAreaWidth);
  useEffect(() => { trackAreaWidthRef.current = trackAreaWidth; }, [trackAreaWidth]);
  const effectiveDurationRef = useRef(effectiveDuration);
  useEffect(() => { effectiveDurationRef.current = effectiveDuration; }, [effectiveDuration]);

  const setZoomAroundViewportCenter = useCallback((nextZoomValue: number) => {
    const container = scrollRef.current;
    const oldZoom = zoomRef.current;
    const newZoom = clampZoom(nextZoomValue);
    if (newZoom === oldZoom) return;

    const dur = effectiveDurationRef.current;
    const tw = trackAreaWidthRef.current;
    const centerX = container
      ? container.scrollLeft + container.clientWidth / 2
      : (tw * oldZoom) / 2;
    const timePivot = (centerX / (tw * oldZoom)) * dur;

    zoomRef.current = newZoom;
    setZoom(newZoom);

    if (!container) return;
    requestAnimationFrame(() => {
      const newX = (timePivot / dur) * (tw * newZoom);
      container.scrollLeft = Math.max(0, newX - container.clientWidth / 2);
    });
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoomAroundViewportCenter(zoomRef.current / ZOOM_STEP);
  }, [setZoomAroundViewportCenter]);

  const handleZoomIn = useCallback(() => {
    setZoomAroundViewportCenter(zoomRef.current * ZOOM_STEP);
  }, [setZoomAroundViewportCenter]);

  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.shiftKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 0.5) return;
      if (!e.ctrlKey && !e.shiftKey) return;

      e.preventDefault();

      const dur = effectiveDurationRef.current;
      const tw = trackAreaWidthRef.current;

      if (e.shiftKey) {
        container.scrollLeft += e.deltaY;
        return;
      }

      const rect = container.getBoundingClientRect();
      const mouseX = e.clientX - rect.left + container.scrollLeft;
      const timePivot = (mouseX / (tw * zoomRef.current)) * dur;

      const factor = Math.pow(0.999, e.deltaY);
      const newZoom = clampZoom(zoomRef.current * factor);
      zoomRef.current = newZoom;
      setZoom(newZoom);

      requestAnimationFrame(() => {
        const newX = (timePivot / dur) * (tw * newZoom);
        container.scrollLeft = newX - (e.clientX - rect.left);
      });
    };

    container.addEventListener('wheel', onWheel, { passive: false });
    return () => container.removeEventListener('wheel', onWheel);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Playhead drag
  const playheadDragging = useRef(false);

  const handlePlayheadPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    playheadDragging.current = true;
    const container = scrollRef.current!;

    const onMove = (ev: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const x = ev.clientX - rect.left + container.scrollLeft;
      onSeek(Math.max(0, Math.min(effectiveDuration, xToTime(x))));
    };
    const onUp = () => {
      playheadDragging.current = false;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }, [xToTime, effectiveDuration, onSeek]);

  // Click on track to seek
  const handleTrackClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (playheadDragging.current) return;
    const container = scrollRef.current!;
    const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
    const x = e.clientX - rect.left + container.scrollLeft;
    onSeek(Math.max(0, Math.min(effectiveDuration, xToTime(x))));
  }, [xToTime, effectiveDuration, onSeek]);

  // Block drag helpers
  type DragTarget = 'start' | 'end' | 'move';
  const dragActiveRef = useRef(false);

  // Hover affordance: shows a "+" at the cursor when hovering empty track space, to add a segment there.
  const [addHint, setAddHint] = useState<{ layerId: string; x: number } | null>(null);

  // Commits an updated segment back onto the layer: legacy layers (no `segments` field)
  // keep writing startTime/endTime directly; multi-segment layers patch the segments array.
  const commitSegment = useCallback((layer: Layer, segIndex: number, updated: LayerTimeSegment) => {
    if (layer.segments && layer.segments.length > 0) {
      const next = layer.segments.map((s, i) => (i === segIndex ? updated : s));
      onLayerChange(layer.id, { segments: next });
    } else {
      onLayerChange(layer.id, { startTime: updated.startTime, endTime: updated.endTime });
    }
  }, [onLayerChange]);

  const startBlockDrag = useCallback((
    e: React.PointerEvent<HTMLDivElement>,
    layer: Layer,
    segIndex: number,
    target: DragTarget,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    onLayerSelect(layer.id);
    dragActiveRef.current = true;
    setAddHint(null);

    const startX = e.clientX;
    const seg = getLayerTimeSegments(layer, effectiveDuration)[segIndex];
    const origStart = seg.startTime;
    const origEnd = seg.endTime;

    // Snap threshold in time units (scales with zoom)
    const snapThreshold = xToTime(SNAP_PX);

    // Build snap targets: tick grid times + every other segment's start/end (own layer included, excluding the dragged segment)
    const snapTargets: number[] = [];
    const targetTickCount = Math.max(5, Math.floor(trackAreaWidth / 80));
    const rawStep = effectiveDuration / targetTickCount;
    const niceSteps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
    const step = niceSteps.find(s => s >= rawStep) ?? rawStep;
    for (let tt = 0; tt <= effectiveDuration + step * 0.5; tt += step) snapTargets.push(tt);
    for (const l of layers) {
      getLayerTimeSegments(l, effectiveDuration).forEach((s, i) => {
        if (l.id === layer.id && i === segIndex) return;
        snapTargets.push(s.startTime, s.endTime);
      });
    }

    const snap = (time: number): number => {
      let best = time;
      let bestDist = snapThreshold;
      for (const t of snapTargets) {
        const dist = Math.abs(time - t);
        if (dist < bestDist) { bestDist = dist; best = t; }
      }
      return best;
    };

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dt = xToTime(dx);

      if (target === 'start') {
        const raw = Math.max(0, Math.min(origStart + dt, origEnd - MIN_DURATION));
        commitSegment(layer, segIndex, { startTime: snap(raw), endTime: origEnd });
      } else if (target === 'end') {
        const raw = Math.max(origEnd + dt, origStart + MIN_DURATION);
        commitSegment(layer, segIndex, { startTime: origStart, endTime: snap(raw) });
      } else {
        // move: snap whichever edge is closer to a target, preserve duration
        const rawStart = Math.max(0, origStart + dt);
        const dur = origEnd - origStart;
        const snappedStart = snap(rawStart);
        const snappedEnd = snap(rawStart + dur);
        // Use Infinity when there's no snap so "no snap" always loses the comparison
        const dStart = snappedStart !== rawStart ? Math.abs(snappedStart - rawStart) : Infinity;
        const dEnd = snappedEnd !== rawStart + dur ? Math.abs(snappedEnd - (rawStart + dur)) : Infinity;
        const newStart = Math.max(0, dStart <= dEnd ? snappedStart : snappedEnd - dur);
        commitSegment(layer, segIndex, { startTime: newStart, endTime: newStart + dur });
      }
    };
    const onUp = () => {
      dragActiveRef.current = false;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }, [xToTime, effectiveDuration, trackAreaWidth, layers, onLayerSelect, commitSegment]);

  const DEFAULT_NEW_SEGMENT_LEN = 2;

  // Adds a new independent segment for the layer at the given time (used by the hover "+" hint).
  // The new segment is always clamped to the free gap around `atTime` so it can never overlap an existing one.
  const handleAddSegment = useCallback((layer: Layer, atTime: number) => {
    const existing = getLayerTimeSegments(layer, effectiveDuration);
    if (existing.some(s => atTime >= s.startTime && atTime < s.endTime)) return;

    const gapStart = existing.reduce((acc, s) => (s.endTime <= atTime && s.endTime > acc ? s.endTime : acc), 0);
    const gapEnd = existing.reduce((acc, s) => (s.startTime >= atTime && s.startTime < acc ? s.startTime : acc), effectiveDuration);
    if (gapEnd - gapStart < MIN_DURATION) return;

    const newStart = Math.max(gapStart, Math.min(atTime, gapEnd - MIN_DURATION));
    const newEnd = Math.min(gapEnd, newStart + DEFAULT_NEW_SEGMENT_LEN);
    const nextSegments = [...existing, { startTime: newStart, endTime: newEnd }].sort((a, b) => a.startTime - b.startTime);
    onLayerSelect(layer.id);
    onLayerChange(layer.id, { segments: nextSegments, startTime: null, endTime: null });
    setAddHint(null);
  }, [effectiveDuration, onLayerSelect, onLayerChange]);

  const handleDeleteSegment = useCallback((layer: Layer, segIndex: number) => {
    const existing = getLayerTimeSegments(layer, effectiveDuration);
    if (existing.length <= 1) return;
    onLayerChange(layer.id, { segments: existing.filter((_, i) => i !== segIndex) });
  }, [effectiveDuration, onLayerChange]);

  // Time axis tick marks
  const axisTicks = (): { x: number; label: string }[] => {
    const ticks: { x: number; label: string }[] = [];
    const targetTickCount = Math.max(5, Math.floor(trackAreaWidth / 80));
    const rawStep = effectiveDuration / targetTickCount;
    const niceSteps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
    const step = niceSteps.find(s => s >= rawStep) ?? rawStep;
    for (let tt = 0; tt <= effectiveDuration + step * 0.5; tt += step) {
      ticks.push({ x: timeToX(tt), label: formatTime(tt) });
    }
    return ticks;
  };

  // Sync vertical scroll
  const handleRightScroll = useCallback(() => {
    if (labelsBodyRef.current && scrollRef.current) {
      labelsBodyRef.current.scrollTop = scrollRef.current.scrollTop;
    }
  }, []);

  const playheadX = timeToX(currentTime);
  const displayLayers = [...layers].reverse();

  // Auto height (when user hasn't resized)
  const contentH = ROW_HEIGHT * layers.length + SCROLLBAR_H + 2;
  const maxAutoH = ROW_HEIGHT * MAX_VISIBLE_ROWS + SCROLLBAR_H + 2;
  const autoH = Math.min(contentH, maxAutoH);
  const panelH = userHeight !== null ? Math.max(MIN_PANEL_H, userHeight) : autoH;
  const innerMinH = ROW_HEIGHT * layers.length;

  return (
    <div ref={wrapRef} className={`lt-wrap${collapsed ? ' lt-wrap--collapsed' : ''}`}>
      {/* Resize handle — drag up/down to change height */}
      <div className="lt__resize-handle" onPointerDown={handleResizePointerDown} />

      {/* Main panel */}
      <div className="lt" style={collapsed ? undefined : { height: panelH + AXIS_HEIGHT }}>
        <button
          type="button"
          className="lt__collapse-btn"
          onClick={toggleCollapsed}
          title={collapsed ? t('showTimeline') : t('hideTimeline')}
        >
          {collapsed ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
        </button>
        <div className="lt__labels">
          <div className="lt__labels-axis">
            <button
              type="button"
              className={`lt__follow-btn${followPlayhead ? ' lt__follow-btn--active' : ''}`}
              onClick={toggleFollowPlayhead}
              title={t('followPlayhead')}
            >
              {followPlayhead ? <LocateFixed size={11} /> : <LocateOff size={11} />}
            </button>
                        <div className="lt__zoom-controls" aria-label={t('timelineZoom')}>
              <button
                type="button"
                className="lt__zoom-btn"
                onClick={handleZoomOut}
                title={t('timelineZoomOut')}
                disabled={zoom <= MIN_ZOOM}
              >
                <Minus size={9} />
              </button>
              <button
                type="button"
                className="lt__zoom-btn"
                onClick={handleZoomIn}
                title={t('timelineZoomIn')}
                disabled={zoom >= MAX_ZOOM}
              >
                <Plus size={9} />
              </button>
            </div>
          </div>
          <div ref={labelsBodyRef} className="lt__labels-body" style={collapsed ? { display: 'none' } : undefined}>
            {displayLayers.map((layer) => (
              <div
                key={layer.id}
                className={`lt__label-row${activeLayerId === layer.id ? ' lt__label-row--active' : ''}`}
                onClick={() => onLayerSelect(layer.id)}
              >
                {getLayerName(layer, lang, t)}
              </div>
            ))}
          </div>
        </div>

        {/* Right: scrollable track area */}
        <div ref={scrollRef} className="lt__scroll" onScroll={handleRightScroll} style={collapsed ? { display: 'none' } : undefined}>
          <div ref={trackAreaRef} className="lt__measure" />

          <div style={{ width: totalWidth, position: 'relative', minHeight: innerMinH + AXIS_HEIGHT }}>
            <div className="lt__axis" onClick={handleTrackClick}>
              {axisTicks().map(({ x, label }) => (
                <div key={label} className="lt__tick" style={{ left: x }}>
                  <div className="lt__tick-line" />
                  {label}
                </div>
              ))}
            </div>

            {/* Vertical grid lines through the tracks area */}
            <div className="lt__grid" aria-hidden>
              {axisTicks().map(({ x }) => (
                <div key={x} className="lt__grid-line" style={{ left: x }} />
              ))}
            </div>

            <div className="lt__tracks" onClick={handleTrackClick}>
              {displayLayers.map((layer) => {
                const segments = getLayerTimeSegments(layer, effectiveDuration);
                const isActive = activeLayerId === layer.id;

                const rowAddX = addHint && addHint.layerId === layer.id ? addHint.x : null;

                return (
                  <div
                    key={layer.id}
                    className={`lt__track-row${isActive ? ' lt__track-row--active' : ''}`}
                    onClick={(e) => { e.stopPropagation(); onLayerSelect(layer.id); }}
                    onMouseMove={(e) => {
                      if (dragActiveRef.current) return;
                      if ((e.target as HTMLElement).closest('.lt__block')) {
                        setAddHint(prev => (prev && prev.layerId === layer.id ? null : prev));
                        return;
                      }
                      const container = scrollRef.current!;
                      const rect = container.getBoundingClientRect();
                      const x = e.clientX - rect.left + container.scrollLeft;
                      // Skip if the hint would visually overlap (or sit right next to) an existing block.
                      const tooClose = segments.some(seg => {
                        const segX = timeToX(seg.startTime);
                        const segEndX = timeToX(seg.endTime);
                        return x >= segX - ADD_HINT_CLEARANCE_PX && x <= segEndX + ADD_HINT_CLEARANCE_PX;
                      });
                      if (tooClose) {
                        setAddHint(prev => (prev && prev.layerId === layer.id ? null : prev));
                        return;
                      }
                      setAddHint({ layerId: layer.id, x });
                    }}
                    onMouseLeave={() => setAddHint(prev => (prev && prev.layerId === layer.id ? null : prev))}
                  >
                    {segments.map((seg, segIndex) => {
                      const x = timeToX(seg.startTime);
                      const w = Math.max(2, timeToX(seg.endTime) - x);
                      return (
                        <div
                          key={segIndex}
                          className={`lt__block${isActive ? ' lt__block--active' : ''}`}
                          style={{ left: x, width: w }}
                          draggable={false}
                          onPointerDown={(e) => startBlockDrag(e, layer, segIndex, 'move')}
                        >
                          <div className="lt__block-handle lt__block-handle--left"  onPointerDown={(e) => startBlockDrag(e, layer, segIndex, 'start')} />
                          <div className="lt__block-handle lt__block-handle--right" onPointerDown={(e) => startBlockDrag(e, layer, segIndex, 'end')} />
                          {segments.length > 1 && (
                            <div
                              className="lt__block-delete"
                              title={t('removeSegment')}
                              onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
                              onClick={(e) => { e.stopPropagation(); handleDeleteSegment(layer, segIndex); }}
                            >
                              <X size={9} />
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {rowAddX != null && (
                      <div
                        className="lt__row-add-hint"
                        style={{ left: rowAddX }}
                        title={t('addSegment')}
                        onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
                        onClick={(e) => { e.stopPropagation(); handleAddSegment(layer, xToTime(rowAddX)); }}
                      >
                        <Plus size={10} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="lt__playhead" style={{ left: playheadX }}>
              <div className="lt__playhead-handle" draggable={false} onPointerDown={handlePlayheadPointerDown}>
                <div className="lt__playhead-handle-line" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
