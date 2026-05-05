import { memo, useEffect, useState } from 'react';
import type { AudioSourceManager } from '../audio/AudioSourceManager.js';
import type { AudioSourceType } from '../audio/types.js';
import type { Layer } from '../api/client.js';
import type { EffectTransform } from '../visualizer/transform.js';
import type { PreviewFps, PreviewWidth } from './CanvasArea.js';
import LayerTimeline from './LayerTimeline.js';
import PlayerBar from './PlayerBar.js';

type LayerPatch = Omit<Partial<Layer>, 'transform'> & { transform?: Partial<EffectTransform> };

interface Props {
  audioManager: AudioSourceManager | null;
  timelineMode: boolean;
  sourceType: AudioSourceType;
  layers: Layer[];
  activeLayerId: string | null;
  onLayerSelect: (id: string | null) => void;
  onLayerChange: (id: string, patch: LayerPatch) => void;
  duration: number;
  isPlaying: boolean;
  isAudioLoading: boolean;
  volume: number;
  isMuted: boolean;
  loop: boolean;
  trackName: string;
  previewWidth: PreviewWidth;
  previewFps: PreviewFps;
  onPlayPause: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (v: number) => void;
  onMuteToggle: () => void;
  onLoopToggle: () => void;
  onFullscreen: () => void;
  onPreviewWidthChange: (w: PreviewWidth) => void;
  onPreviewFpsChange: (fps: PreviewFps) => void;
}

function PlaybackPanels({
  audioManager,
  timelineMode,
  sourceType,
  layers,
  activeLayerId,
  onLayerSelect,
  onLayerChange,
  duration,
  isPlaying,
  isAudioLoading,
  volume,
  isMuted,
  loop,
  trackName,
  previewWidth,
  previewFps,
  onPlayPause,
  onSeek,
  onVolumeChange,
  onMuteToggle,
  onLoopToggle,
  onFullscreen,
  onPreviewWidthChange,
  onPreviewFpsChange,
}: Props) {
  const [currentTime, setCurrentTime] = useState(0);
  const isFileLoaded = sourceType === 'file' || sourceType === 'none';

  useEffect(() => {
    if (!audioManager) {
      setCurrentTime(0);
      return;
    }

    const syncTime = () => setCurrentTime(audioManager.getState().currentTime);
    audioManager.on('statechange', syncTime);
    audioManager.on('timeupdate', syncTime);
    syncTime();

    return () => {
      audioManager.off('statechange', syncTime);
      audioManager.off('timeupdate', syncTime);
    };
  }, [audioManager]);

  return (
    <>
      {timelineMode && sourceType === 'file' && (
        <LayerTimeline
          layers={layers}
          activeLayerId={activeLayerId}
          onLayerSelect={onLayerSelect}
          onLayerChange={onLayerChange}
          currentTime={currentTime}
          duration={duration}
          onSeek={onSeek}
        />
      )}
      <PlayerBar
        isPlaying={isPlaying}
        isFileLoaded={isFileLoaded}
        isAudioLoading={isAudioLoading}
        currentTime={currentTime}
        duration={duration}
        volume={volume}
        isMuted={isMuted}
        loop={loop}
        trackName={trackName}
        previewWidth={previewWidth}
        previewFps={previewFps}
        onPlayPause={onPlayPause}
        onSeek={onSeek}
        onVolumeChange={onVolumeChange}
        onMuteToggle={onMuteToggle}
        onLoopToggle={onLoopToggle}
        onFullscreen={onFullscreen}
        onPreviewWidthChange={onPreviewWidthChange}
        onPreviewFpsChange={onPreviewFpsChange}
      />
    </>
  );
}

export default memo(PlaybackPanels);
