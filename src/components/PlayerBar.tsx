import { Play, Pause, Repeat, Volume2, Maximize } from 'lucide-react';
import TimelineBar from './TimelineBar.js';
import { useT } from '../i18n/index.js';

interface Props {
  isPlaying: boolean;
  isFileLoaded: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  loop: boolean;
  trackName: string;
  onPlayPause: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (v: number) => void;
  onLoopToggle: () => void;
  onFullscreen: () => void;
}

export default function PlayerBar({
  isPlaying, isFileLoaded, currentTime, duration,
  volume, loop, trackName,
  onPlayPause, onSeek, onVolumeChange, onLoopToggle, onFullscreen,
}: Props) {
  const { t } = useT();

  return (
    <div id="player-bar">
      <button
        className={`player-btn${isPlaying ? ' active' : ''}`}
        disabled={!isFileLoaded}
        onClick={onPlayPause}
        title={isPlaying ? t('pause') : t('play')}
      >
        {isPlaying ? <Pause size={16} /> : <Play size={16} />}
      </button>

      {trackName && (
        <span className="player-track-name" title={trackName}>{trackName}</span>
      )}

      <div className="player-timeline">
        <TimelineBar
          currentTime={currentTime}
          duration={duration}
          disabled={!isFileLoaded}
          onSeek={onSeek}
        />
      </div>

      <button
        className={`player-btn${loop ? ' active' : ''}`}
        onClick={onLoopToggle}
        title={t('loop')}
      >
        <Repeat size={15} />
      </button>

      <div className="player-volume">
        <Volume2 size={14} style={{ flexShrink: 0, color: 'var(--text-dim)' }} />
        <input
          type="range"
          min="0"
          max="1.5"
          step="0.01"
          value={volume}
          onChange={e => onVolumeChange(parseFloat(e.target.value))}
        />
      </div>

      <button
        className="player-btn"
        onClick={onFullscreen}
        title={t('fullscreen')}
      >
        <Maximize size={15} />
      </button>

      <button className="player-btn player-hotkeys-btn" title={t('hotkeys')} tabIndex={-1}>
        ?
      </button>
    </div>
  );
}
