import { useRef, useEffect, useCallback } from 'react';

interface Props {
  currentTime: number;
  duration: number;
  disabled: boolean;
  onSeek: (time: number) => void;
}

function formatTime(seconds: number): string {
  if (!isFinite(seconds) || isNaN(seconds)) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export default function TimelineBar({ currentTime, duration, disabled, onSeek }: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef(false);
  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  const seek = useCallback(
    (clientX: number) => {
      const track = trackRef.current;
      if (!track || duration <= 0) return;
      const rect = track.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      onSeek(ratio * duration);
    },
    [duration, onSeek],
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
    <div
      id="timeline"
      style={{ opacity: disabled ? 0.4 : 1, pointerEvents: disabled ? 'none' : 'auto' }}
    >
      <span className="time-current">{formatTime(currentTime)}</span>
      <div
        className="timeline-track"
        ref={trackRef}
        onMouseDown={(e) => { isDraggingRef.current = true; seek(e.clientX); }}
        onTouchStart={(e) => { isDraggingRef.current = true; seek(e.touches[0].clientX); }}
        onTouchMove={(e) => { if (isDraggingRef.current) seek(e.touches[0].clientX); }}
        onTouchEnd={() => { isDraggingRef.current = false; }}
      >
        <div className="timeline-track-bg">
          <div className="timeline-progress" style={{ width: `${progress * 100}%` }} />
          <div className="timeline-thumb" style={{ left: `${progress * 100}%` }} />
        </div>
      </div>
      <span className="time-duration">{formatTime(duration)}</span>
    </div>
  );
}
