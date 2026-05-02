import { useRef, useEffect, useCallback } from 'react';

interface Props {
  currentTime: number;
  duration: number;
  disabled: boolean;
  /** Editor path: seek by absolute seconds (needs known duration or `getSeekDuration`). */
  onSeek?: (time: number) => void;
  /**
   * Native `<audio>` / streams: parent maps ratio → `currentTime` using live element duration
   * (avoids early-return in `seek()` when React `duration` is still 0).
   */
  onSeekFromRatio?: (ratio: number) => void;
  /** When `duration` is still 0 (e.g. streamed metadata), use for hit-testing / progress (native `<audio>`). */
  getSeekDuration?: () => number;
}

function formatTime(seconds: number): string {
  if (!isFinite(seconds) || isNaN(seconds)) return '0:00.00';
  const totalCentis = Math.max(0, Math.round(seconds * 100));
  const m = Math.floor(totalCentis / 6000);
  const s = Math.floor((totalCentis % 6000) / 100);
  const centis = totalCentis % 100;
  return `${m}:${s.toString().padStart(2, '0')}.${centis.toString().padStart(2, '0')}`;
}

export default function TimelineBar({
  currentTime,
  duration,
  disabled,
  onSeek,
  onSeekFromRatio,
  getSeekDuration,
}: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef(false);
  const barDuration = duration > 0 ? duration : Math.max(0, getSeekDuration?.() ?? 0);
  const progress = barDuration > 0 ? Math.min(1, currentTime / barDuration) : 0;

  const seek = useCallback(
    (clientX: number) => {
      const track = trackRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      if (onSeekFromRatio) {
        onSeekFromRatio(ratio);
        return;
      }
      if (!onSeek) return;
      const d = duration > 0 ? duration : Math.max(0, getSeekDuration?.() ?? 0);
      if (d <= 0) return;
      onSeek(ratio * d);
    },
    [duration, getSeekDuration, onSeek, onSeekFromRatio],
  );

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => { if (isDraggingRef.current) seek(e.clientX); };
    const onMouseUp = () => { isDraggingRef.current = false; };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [seek]);

  return (
    <div className={`timeline${disabled ? ' timeline--disabled' : ''}`}>
      <span className="time-current">{formatTime(currentTime)}</span>
      <div
        className="timeline-track"
        ref={trackRef}
        onMouseDown={(e) => {
          if (!disabled) e.preventDefault();
          isDraggingRef.current = true;
          seek(e.clientX);
        }}
        onTouchStart={(e) => { isDraggingRef.current = true; seek(e.touches[0].clientX); }}
        onTouchMove={(e) => { if (isDraggingRef.current) seek(e.touches[0].clientX); }}
        onTouchEnd={() => { isDraggingRef.current = false; }}
      >
        <div className="timeline-track-bg">
          <div className="timeline-progress" style={{ width: `${progress * 100}%` }} />
          <div className="timeline-thumb" style={{ left: `${progress * 100}%` }} />
        </div>
      </div>
      <span className="time-duration">{formatTime(barDuration)}</span>
    </div>
  );
}
