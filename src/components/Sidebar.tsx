import { useRef } from 'react';
import { PALETTES } from '../visualizer/palettes.js';
import type { PaletteName } from '../visualizer/palettes.js';
import type { EffectName } from '../visualizer/VisualizerEngine.js';
import type { AudioSourceType } from '../audio/types.js';
import { useT } from '../i18n/index.js';
import { ASPECT_RATIOS, type AspectRatio } from './CanvasArea.js';
import TimelineBar from './TimelineBar.js';

interface Props {
  // State
  sourceType: AudioSourceType;
  isPlaying: boolean;
  isMicActive: boolean;
  isRecording: boolean;
  recDurationMs: number;
  currentTime: number;
  duration: number;
  trackName: string;
  effect: EffectName;
  palette: PaletteName;
  volume: number;
  sensitivity: number;
  smoothing: number;
  aspectRatio: AspectRatio;
  // Handlers
  onFileLoad: (file: File) => void;
  onMicToggle: () => void;
  onPlayPause: () => void;
  onVolumeChange: (v: number) => void;
  onSensitivityChange: (v: number) => void;
  onSmoothingChange: (v: number) => void;
  onEffectChange: (e: EffectName) => void;
  onPaletteChange: (p: PaletteName) => void;
  onAspectRatioChange: (ar: AspectRatio) => void;
  onRecordToggle: () => void;
  onFullscreen: () => void;
  onSeek: (time: number) => void;
}

function formatRecDuration(ms: number): string {
  if (ms <= 0) return '';
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  return `${m}:${(s % 60).toString().padStart(2, '0')}`;
}

export default function Sidebar({
  sourceType, isPlaying, isMicActive, isRecording, recDurationMs,
  currentTime, duration, trackName,
  effect, palette, volume, sensitivity, smoothing, aspectRatio,
  onFileLoad, onMicToggle, onPlayPause,
  onVolumeChange, onSensitivityChange, onSmoothingChange,
  onEffectChange, onPaletteChange, onAspectRatioChange,
  onRecordToggle, onFullscreen, onSeek,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { lang, setLang, t } = useT();

  const isFileLoaded = sourceType === 'file';
  const displayName = isMicActive ? t('microphone') : trackName;

  return (
    <div id="sidebar">

      {/* ── Header ── */}
      <div id="sb-header">
        <div id="sb-top-row">
          <span id="logo">MusicLights</span>
          <button className="lang-btn" onClick={() => setLang(lang === 'en' ? 'ru' : 'en')}>
            {lang === 'en' ? 'RU' : 'EN'}
          </button>
        </div>
        {displayName && <div id="track-name" title={displayName}>{displayName}</div>}
        {isRecording && (
          <div id="rec-badge">
            <span id="rec-indicator" />
            <span>REC</span>
            {recDurationMs > 0 && <span>{formatRecDuration(recDurationMs)}</span>}
          </div>
        )}
      </div>

      {/* ── Source ── */}
      <div className="sb-section">
        <div className="sb-label">{t('sectionSource')}</div>
        <div className="sb-row">
          <button className="btn-full" onClick={() => fileInputRef.current?.click()}>
            {t('loadFile')}
          </button>
          <button
            className={isMicActive ? 'active' : ''}
            style={{ flexShrink: 0 }}
            onClick={onMicToggle}
          >
            {isMicActive ? t('micOn') : t('mic')}
          </button>
        </div>
        <input
          id="file-input"
          type="file"
          accept="audio/*"
          ref={fileInputRef}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) { onFileLoad(file); e.target.value = ''; }
          }}
        />
      </div>

      {/* ── Playback ── */}
      <div className="sb-section">
        <div className="sb-label">{t('sectionPlayback')}</div>
        <button
          className={`btn-play${isPlaying ? ' active' : ''}`}
          disabled={!isFileLoaded}
          onClick={onPlayPause}
        >
          {isPlaying ? t('pause') : t('play')}
        </button>
        <TimelineBar
          currentTime={currentTime}
          duration={duration}
          disabled={!isFileLoaded}
          onSeek={onSeek}
        />
      </div>

      {/* ── Audio ── */}
      <div className="sb-section">
        <div className="sb-label">{t('sectionAudio')}</div>
        <div className="sb-slider-row">
          <span className="sb-slider-label">
            <span>{t('volume')}</span>
            <span>{volume.toFixed(2)}</span>
          </span>
          <input
            type="range" min="0" max="1.5" step="0.01" value={volume}
            onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
          />
        </div>
        <div className="sb-slider-row">
          <span className="sb-slider-label">
            <span>{t('sensitivity')}</span>
            <span>{sensitivity.toFixed(2)}</span>
          </span>
          <input
            type="range" min="0.2" max="3" step="0.05" value={sensitivity}
            onChange={(e) => onSensitivityChange(parseFloat(e.target.value))}
          />
        </div>
        <div className="sb-slider-row">
          <span className="sb-slider-label">
            <span>{t('smoothing')}</span>
            <span>{smoothing.toFixed(2)}</span>
          </span>
          <input
            type="range" min="0" max="0.99" step="0.01" value={smoothing}
            onChange={(e) => onSmoothingChange(parseFloat(e.target.value))}
          />
        </div>
      </div>

      {/* ── Visual ── */}
      <div className="sb-section">
        <div className="sb-label">{t('sectionVisual')}</div>
        <select value={effect} onChange={(e) => onEffectChange(e.target.value as EffectName)}>
          <option value="spectrum">{t('spectrumBars')}</option>
          <option value="waveform">{t('waveform')}</option>
          <option value="circular">{t('circularSpectrum')}</option>
        </select>
        <select value={palette} onChange={(e) => onPaletteChange(e.target.value as PaletteName)}>
          {(Object.keys(PALETTES) as PaletteName[]).map((name) => (
            <option key={name} value={name}>
              {name.charAt(0).toUpperCase() + name.slice(1)}
            </option>
          ))}
        </select>
      </div>

      {/* ── Output ── */}
      <div className="sb-section">
        <div className="sb-label">{t('sectionOutput')}</div>
        <div className="sb-slider-row">
          <span className="sb-slider-label"><span>{t('aspectRatio')}</span></span>
          <div className="sb-row" style={{ flexWrap: 'wrap' }}>
            {ASPECT_RATIOS.map((ar) => (
              <button
                key={ar}
                className={aspectRatio === ar ? 'active' : ''}
                style={{ flex: '1', padding: '0 6px', fontSize: '11px' }}
                onClick={() => onAspectRatioChange(ar)}
              >
                {ar}
              </button>
            ))}
          </div>
        </div>
        <div className="sb-row">
          <button
            className={`btn-full${isRecording ? ' recording' : ''}`}
            onClick={onRecordToggle}
          >
            {isRecording ? t('stopRec') : t('record')}
          </button>
          <button onClick={onFullscreen} title={t('fullscreen')} style={{ flexShrink: 0 }}>
            ⛶
          </button>
        </div>
      </div>

      {/* ── Hotkeys ── */}
      <div id="sb-hotkeys">{t('hotkeys')}</div>

    </div>
  );
}
