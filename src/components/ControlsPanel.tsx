import { useRef } from 'react';
import { PALETTES } from '../visualizer/palettes.js';
import type { PaletteName } from '../visualizer/palettes.js';
import type { EffectName } from '../visualizer/VisualizerEngine.js';
import type { AudioSourceType } from '../audio/types.js';
import { useT } from '../i18n/index.js';
import TimelineBar from './TimelineBar.js';

interface Props {
  sourceType: AudioSourceType;
  isPlaying: boolean;
  isMicActive: boolean;
  isRecording: boolean;
  currentTime: number;
  duration: number;
  effect: EffectName;
  palette: PaletteName;
  volume: number;
  sensitivity: number;
  smoothing: number;
  onFileLoad: (file: File) => void;
  onMicToggle: () => void;
  onPlayPause: () => void;
  onVolumeChange: (v: number) => void;
  onSensitivityChange: (v: number) => void;
  onSmoothingChange: (v: number) => void;
  onEffectChange: (e: EffectName) => void;
  onPaletteChange: (p: PaletteName) => void;
  onRecordToggle: () => void;
  onFullscreen: () => void;
  onSeek: (time: number) => void;
}

export default function ControlsPanel({
  sourceType,
  isPlaying,
  isMicActive,
  isRecording,
  currentTime,
  duration,
  effect,
  palette,
  volume,
  sensitivity,
  smoothing,
  onFileLoad,
  onMicToggle,
  onPlayPause,
  onVolumeChange,
  onSensitivityChange,
  onSmoothingChange,
  onEffectChange,
  onPaletteChange,
  onRecordToggle,
  onFullscreen,
  onSeek,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { t } = useT();

  const isFileLoaded = sourceType === 'file';

  return (
    <div id="controls">
      <TimelineBar
        currentTime={currentTime}
        duration={duration}
        disabled={!isFileLoaded}
        onSeek={onSeek}
      />

      <div className="controls-row">
        {/* Source */}
        <button onClick={() => fileInputRef.current?.click()}>
          {t('loadFile')}
        </button>
        <button
          className={isMicActive ? 'active' : ''}
          onClick={onMicToggle}
        >
          {isMicActive ? t('micOn') : t('mic')}
        </button>
        <input
          id="file-input"
          type="file"
          accept="audio/*"
          ref={fileInputRef}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              onFileLoad(file);
              e.target.value = '';
            }
          }}
        />

        <div className="sep" />

        {/* Playback */}
        <button
          id="btn-play-pause"
          disabled={!isFileLoaded}
          className={isPlaying ? 'active' : ''}
          onClick={onPlayPause}
        >
          {isPlaying ? t('pause') : t('play')}
        </button>

        {/* Volume */}
        <div className="slider-group">
          <span className="slider-label">{t('volume')}</span>
          <input
            type="range"
            min="0"
            max="1.5"
            step="0.01"
            value={volume}
            onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
          />
        </div>

        <div className="sep" />

        {/* Effect */}
        <select value={effect} onChange={(e) => onEffectChange(e.target.value as EffectName)}>
          <option value="spectrum">{t('spectrumBars')}</option>
          <option value="waveform">{t('waveform')}</option>
          <option value="circular">{t('circularSpectrum')}</option>
        </select>

        {/* Palette */}
        <select value={palette} onChange={(e) => onPaletteChange(e.target.value as PaletteName)}>
          {(Object.keys(PALETTES) as PaletteName[]).map((name) => (
            <option key={name} value={name}>
              {name.charAt(0).toUpperCase() + name.slice(1)}
            </option>
          ))}
        </select>

        <div className="sep" />

        {/* Sensitivity */}
        <div className="slider-group">
          <span className="slider-label">{t('sensitivity')}</span>
          <input
            type="range"
            min="0.2"
            max="3"
            step="0.05"
            value={sensitivity}
            onChange={(e) => onSensitivityChange(parseFloat(e.target.value))}
          />
        </div>

        {/* Smoothing */}
        <div className="slider-group">
          <span className="slider-label">{t('smoothing')}</span>
          <input
            type="range"
            min="0"
            max="0.99"
            step="0.01"
            value={smoothing}
            onChange={(e) => onSmoothingChange(parseFloat(e.target.value))}
          />
        </div>

        <div className="sep" />

        {/* Record & Fullscreen */}
        <button
          className={isRecording ? 'recording' : ''}
          onClick={onRecordToggle}
        >
          {isRecording ? t('stopRec') : t('record')}
        </button>
        <button onClick={onFullscreen}>⛶</button>

        <span id="hotkeys">{t('hotkeys')}</span>
      </div>
    </div>
  );
}
