import { useRef, useState, useCallback, useEffect } from 'react';
import type { Layer } from '../api/client.js';
import { EFFECT_REGISTRY, type EffectName } from '@shared/effects/registry.js';
import { useT, type TranslationKey } from '../i18n/index.js';

const ROW_HEIGHT = 28;
const LABEL_WIDTH = 120;
const MIN_DURATION = 0.1;
const AXIS_HEIGHT = 20;
const SCROLLBAR_H = 8;
const MAX_VISIBLE_ROWS = 8;

function formatTime(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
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
  if (layer.layerType === 'image') return layer.imageName ?? t('imageLayer');
  if (layer.layerType === 'text') {
    return layer.text ? layer.text.split('\n')[0].slice(0, 18) || t('textLayer') : t('textLayer');
  }
  const effect = (layer.effect ?? 'spectrum') as EffectName;
  return EFFECT_REGISTRY[effect]?.label[lang as 'en' | 'ru'] ?? t('effectLayer');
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
  const [zoom, setZoom] = useState(1);
  const effectiveDuration = duration > 0 ? duration : 60;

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
  }, [currentTime, timeToX]);

  // Zoom via wheel — must use native listener with passive:false so preventDefault works
  // (React attaches onWheel as passive in modern browsers, blocking preventDefault on Ctrl+wheel)
  const zoomRef = useRef(zoom);
  useEffect(() => { zoomRef.current = zoom; }, [zoom]);
  const trackAreaWidthRef = useRef(trackAreaWidth);
  useEffect(() => { trackAreaWidthRef.current = trackAreaWidth; }, [trackAreaWidth]);
  const effectiveDurationRef = useRef(effectiveDuration);
  useEffect(() => { effectiveDurationRef.current = effectiveDuration; }, [effectiveDuration]);

  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;

    const onWheel = (e: WheelEvent) => {
      // Horizontal trackpad swipe (deltaX dominant) → native horizontal scroll
      if (!e.ctrlKey && !e.shiftKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 0.5) return;

      // Plain vertical wheel (no modifiers) → native vertical scroll
      if (!e.ctrlKey && !e.shiftKey) return;

      e.preventDefault();

      const dur = effectiveDurationRef.current;
      const tw = trackAreaWidthRef.current;

      // Shift+wheel → horizontal scroll
      if (e.shiftKey) {
        container.scrollLeft += e.deltaY;
        return;
      }

      // Ctrl+wheel (trackpad pinch) → zoom anchored to cursor
      const rect = container.getBoundingClientRect();
      const mouseX = e.clientX - rect.left + container.scrollLeft;
      const timePivot = (mouseX / (tw * zoomRef.current)) * dur;

      const factor = Math.pow(0.999, e.deltaY);
      const newZoom = Math.max(1, Math.min(50, zoomRef.current * factor));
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

  const handlePlayheadMouseDown = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    playheadDragging.current = true;
    const container = scrollRef.current!;

    const onMove = (ev: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      const x = ev.clientX - rect.left - LABEL_WIDTH + container.scrollLeft;
      onSeek(Math.max(0, Math.min(effectiveDuration, xToTime(x))));
    };
    const onUp = () => {
      playheadDragging.current = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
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

  const startBlockDrag = useCallback((
    e: React.MouseEvent,
    layer: Layer,
    target: DragTarget,
  ) => {
    e.stopPropagation();
    onLayerSelect(layer.id);

    const startX = e.clientX;
    const origStart = layer.startTime ?? 0;
    const origEnd = layer.endTime ?? effectiveDuration;

    const onMove = (ev: MouseEvent) => {
      const container = scrollRef.current!;
      const dx = ev.clientX - startX;
      const dt = xToTime(dx);

      if (target === 'start') {
        const newStart = Math.max(0, Math.min(origStart + dt, origEnd - MIN_DURATION));
        onLayerChange(layer.id, { startTime: newStart });
      } else if (target === 'end') {
        const newEnd = Math.max(origEnd + dt, origStart + MIN_DURATION);
        onLayerChange(layer.id, { endTime: newEnd });
      } else {
        // move: shift both, clamp left edge to 0, preserve duration
        const newStart = Math.max(0, origStart + dt);
        const newEnd = newStart + (origEnd - origStart);
        onLayerChange(layer.id, { startTime: newStart, endTime: newEnd });
      }
      void container; // suppress unused warning
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, [xToTime, effectiveDuration, onLayerSelect, onLayerChange]);

  // Time axis tick marks
  const axisTicks = (): { x: number; label: string }[] => {
    const ticks: { x: number; label: string }[] = [];
    const targetTickCount = Math.max(5, Math.floor(trackAreaWidth / 80));
    const rawStep = effectiveDuration / targetTickCount;
    // Round to nice intervals
    const niceSteps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
    const step = niceSteps.find(s => s >= rawStep) ?? rawStep;
    for (let t = 0; t <= effectiveDuration + step * 0.5; t += step) {
      ticks.push({ x: timeToX(t), label: formatTime(t) });
    }
    return ticks;
  };

  // Sync vertical scroll: labels body mirrors the right panel's scrollTop
  const handleRightScroll = useCallback(() => {
    if (labelsBodyRef.current && scrollRef.current) {
      labelsBodyRef.current.scrollTop = scrollRef.current.scrollTop;
    }
  }, []);

  const playheadX = timeToX(currentTime);
  const displayLayers = [...layers].reverse();

  const contentH = ROW_HEIGHT * layers.length + SCROLLBAR_H + 2;
  const maxH = ROW_HEIGHT * MAX_VISIBLE_ROWS + SCROLLBAR_H + 2;
  const outerH = Math.min(contentH, maxH);
  const innerMinH = ROW_HEIGHT * layers.length;

  return (
    <div className="lt" style={{ height: outerH + AXIS_HEIGHT }}>
      {/* Left: label column */}
      <div className="lt__labels">
        <div className="lt__labels-axis" />
        <div ref={labelsBodyRef} className="lt__labels-body">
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

      {/* Right: scrollable track area (both axes) */}
      <div ref={scrollRef} className="lt__scroll" onScroll={handleRightScroll}>
        <div ref={trackAreaRef} className="lt__measure" />

        <div style={{ width: totalWidth, position: 'relative', minHeight: innerMinH + AXIS_HEIGHT }}>
          {/* Axis — sticky at top while vertically scrolling */}
          <div className="lt__axis" onClick={handleTrackClick}>
            {axisTicks().map(({ x, label }) => (
              <div key={label} className="lt__tick" style={{ left: x }}>
                <div className="lt__tick-line" />
                {label}
              </div>
            ))}
          </div>

          {/* Track rows */}
          <div className="lt__tracks" onClick={handleTrackClick}>
            {displayLayers.map((layer) => {
              const blockStart = layer.startTime ?? 0;
              const blockEnd = layer.endTime ?? effectiveDuration;
              const x = timeToX(blockStart);
              const w = Math.max(2, timeToX(blockEnd) - x);
              const isActive = activeLayerId === layer.id;

              return (
                <div
                  key={layer.id}
                  className={`lt__track-row${isActive ? ' lt__track-row--active' : ''}`}
                  onClick={(e) => { e.stopPropagation(); onLayerSelect(layer.id); }}
                >
                  <div
                    className={`lt__block${isActive ? ' lt__block--active' : ''}`}
                    style={{ left: x, width: w }}
                    onMouseDown={(e) => startBlockDrag(e, layer, 'move')}
                  >
                    <div className="lt__block-handle lt__block-handle--left"  onMouseDown={(e) => startBlockDrag(e, layer, 'start')} />
                    <div className="lt__block-handle lt__block-handle--right" onMouseDown={(e) => startBlockDrag(e, layer, 'end')} />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Playhead */}
          <div className="lt__playhead" style={{ left: playheadX }}>
            <div className="lt__playhead-handle" onMouseDown={handlePlayheadMouseDown}>
              <div className="lt__playhead-handle-line" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
