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
        {isPlaying ? '⏸' : '▶'}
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
        ⟳
      </button>

      <div className="player-volume">
        <span className="player-vol-icon">🔊</span>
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
        ⛶
      </button>
    </div>
  );
}
