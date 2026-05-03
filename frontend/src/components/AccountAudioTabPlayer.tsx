import { type RefObject } from 'react';
import { Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { useT } from '../i18n/index.js';
import TimelineBar from './TimelineBar.js';

export type AccountAudioTabPlayerProps = {
  /** Omit when `renderAudioElement` is false (Web Audio preview). */
  audioRef?: RefObject<HTMLAudioElement | null>;
  /** When false, no `<audio>` — parent drives playback (e.g. `AudioSourceManager`). Default true. */
  renderAudioElement?: boolean;
  /** Disables play + timeline while a buffer is loading, etc. */
  playbackDisabled?: boolean;
  activeFileName: string | null;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  hasTrack: boolean;
  volume: number;
  /** HTMLMediaElement caps at 1; editor uses up to 1.5 in storage — default 1.5 for range max. */
  volumeRangeMax?: number;
  isMuted: boolean;
  onTogglePlay: () => void;
  onVolumeChange: (volume01: number) => void;
  onMuteToggle: () => void;
  onSeek?: (timeSec: number) => void;
  onSeekFromRatio?: (ratio: number) => void;
  getSeekDuration?: () => number;
};

export default function AccountAudioTabPlayer({
  audioRef,
  renderAudioElement = true,
  playbackDisabled = false,
  activeFileName,
  currentTime,
  duration,
  isPlaying,
  hasTrack,
  volume,
  volumeRangeMax = 1.5,
  isMuted,
  onTogglePlay,
  onVolumeChange,
  onMuteToggle,
  onSeek,
  onSeekFromRatio,
  getSeekDuration,
}: AccountAudioTabPlayerProps) {
  const { t } = useT();

  /** Match `PlayerBar`: only gate on having a track; duration/seek math lives in `TimelineBar` + parent `onSeek`. */
  const timelineDisabled = !hasTrack || playbackDisabled;
  const playDisabled = !hasTrack || playbackDisabled;

  return (
    <div className="account-audio-player-bar">
      {renderAudioElement && audioRef ? (
        <audio ref={audioRef} className="account-audio-element" preload="metadata" playsInline />
      ) : null}

      <button
        type="button"
        className={`player-btn${isPlaying && !playbackDisabled ? ' active' : ''}`}
        disabled={playDisabled}
        title={playbackDisabled ? t('loading') : isPlaying ? t('pause') : t('play')}
        aria-label={playbackDisabled ? t('loading') : isPlaying ? t('pause') : t('play')}
        aria-busy={playbackDisabled}
        onClick={() => void onTogglePlay()}
      >
        {playbackDisabled ? (
          <span className="player-btn-spinner" aria-hidden="true" />
        ) : isPlaying ? (
          <Pause size={16} />
        ) : (
          <Play size={16} />
        )}
      </button>

      {playbackDisabled && (
        <span className="player-track-name" title={t('loading')}>
          {t('loading')}
        </span>
      )}
      {!playbackDisabled && activeFileName && (
        <span className="player-track-name" title={activeFileName}>
          {activeFileName}
        </span>
      )}

      <div className="player-timeline">
        <TimelineBar
          currentTime={currentTime}
          duration={duration}
          disabled={timelineDisabled}
          onSeek={onSeek}
          onSeekFromRatio={onSeekFromRatio}
          getSeekDuration={getSeekDuration}
        />
      </div>

      <div className="player-volume">
        <button
          type="button"
          className="player-btn player-mute-btn"
          onClick={onMuteToggle}
          title={isMuted ? t('unmute') : t('mute')}
          aria-label={isMuted ? t('unmute') : t('mute')}
        >
          {isMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
        </button>
        <input
          type="range"
          min={0}
          max={volumeRangeMax}
          step={0.01}
          value={volume}
          onChange={(e) => onVolumeChange(Number.parseFloat(e.target.value))}
        />
      </div>
    </div>
  );
}
