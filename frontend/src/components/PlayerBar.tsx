import { Play, Pause, Repeat, Volume2, Maximize } from 'lucide-react';
import TimelineBar from './TimelineBar.js';
import { useT } from '../i18n/index.js';
import { PREVIEW_WIDTHS, PREVIEW_LABELS, type PreviewWidth } from './CanvasArea.js';

interface Props {
  isPlaying: boolean;
  isFileLoaded: boolean;
  isAudioLoading: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  loop: boolean;
  trackName: string;
  previewWidth: PreviewWidth;
  onPlayPause: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (v: number) => void;
  onLoopToggle: () => void;
  onFullscreen: () => void;
  onPreviewWidthChange: (w: PreviewWidth) => void;
  onShowHotkeys: () => void;
}

export default function PlayerBar({
  isPlaying, isFileLoaded, isAudioLoading, currentTime, duration,
  volume, loop, trackName, previewWidth,
  onPlayPause, onSeek, onVolumeChange, onLoopToggle, onFullscreen, onPreviewWidthChange, onShowHotkeys,
}: Props) {
  const { t } = useT();

  return (
    <div id="player-bar">
      <button
        className={`player-btn${isPlaying ? ' active' : ''}`}
        disabled={!isFileLoaded || isAudioLoading}
        onClick={onPlayPause}
        title={isAudioLoading ? t('loading') : (isPlaying ? t('pause') : t('play'))}
      >
        {isAudioLoading ? <span className="player-btn-spinner" aria-hidden="true" /> : (isPlaying ? <Pause size={16} /> : <Play size={16} />)}
      </button>

      {isAudioLoading && (
        <span className="player-track-name" title={t('loading')}>{t('loading')}</span>
      )}

      {!isAudioLoading && trackName && (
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

      <select
        value={previewWidth}
        onChange={e => onPreviewWidthChange(Number(e.target.value) as PreviewWidth)}
        title={t('previewRes')}
        className="player-res-select"
      >
        {PREVIEW_WIDTHS.map(w => (
          <option key={w} value={w}>{PREVIEW_LABELS[w]}</option>
        ))}
      </select>

      <button
        className="player-btn"
        onClick={onFullscreen}
        title={t('fullscreen')}
      >
        <Maximize size={15} />
      </button>

      <button className="player-btn player-hotkeys-btn" title={t('hotkeysTitle')} onClick={onShowHotkeys}>
        ?
      </button>
    </div>
  );
}
