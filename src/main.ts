import { AudioSourceManager } from './audio/AudioSourceManager.js';
import { VisualizerEngine } from './visualizer/VisualizerEngine.js';
import type { PaletteName } from './visualizer/palettes.js';
import { VideoRecorder } from './recorder/VideoRecorder.js';
import { Controls } from './ui/Controls.js';
import { Timeline } from './ui/Timeline.js';

class App {
  private audioManager = new AudioSourceManager();
  private visualizer: VisualizerEngine;
  private recorder: VideoRecorder;
  private controls: Controls;
  private timeline: Timeline;
  private recordAudioDest: MediaStreamAudioDestinationNode | null = null;
  private recTimerInterval: ReturnType<typeof setInterval> | null = null;
  private isMicActive = false;

  constructor() {
    const canvas = document.querySelector<HTMLCanvasElement>('#visualizer-canvas');
    if (!canvas) throw new Error('#visualizer-canvas not found');

    this.visualizer = new VisualizerEngine(canvas);
    this.recorder = new VideoRecorder(canvas);

    this.visualizer.setAudioDataSource(() => {
      const analyser = this.audioManager.getAnalyser();
      if (!analyser) return null;
      return analyser.getAudioData();
    });

    this.controls = new Controls({
      onFileLoad: (file) => this.handleFileLoad(file),
      onMicStart: () => this.handleMicToggle(),
      onPlayPause: () => this.handlePlayPause(),
      onVolumeChange: (v) => this.audioManager.setVolume(v),
      onSensitivityChange: (v) => this.audioManager.setSensitivity(v),
      onSmoothingChange: (v) => this.audioManager.setSmoothing(v),
      onEffectChange: (e) => {
        this.visualizer.setEffect(e);
      },
      onPaletteChange: (p: PaletteName) => this.visualizer.setPalette(p),
      onRecordToggle: () => this.handleRecordToggle(),
      onFullscreen: () => this.handleFullscreen(),
      onSeek: (t) => this.audioManager.seek(t),
    });

    const timelineEl = document.querySelector<HTMLElement>('#timeline');
    if (!timelineEl) throw new Error('#timeline not found');
    this.timeline = new Timeline(timelineEl);
    this.timeline.setOnSeek((t) => this.audioManager.seek(t));

    this.audioManager.on('statechange', (state) => {
      this.controls.setPlayState(state.isPlaying);
      this.controls.setFileLoaded(state.sourceType === 'file');
      this.timeline.update(state.currentTime, state.duration);
      this.timeline.setDisabled(state.sourceType !== 'file');
    });

    this.audioManager.on('timeupdate', (state) => {
      this.timeline.update(state.currentTime, state.duration);
    });

    this.audioManager.on('ended', () => {
      this.controls.setPlayState(false);
    });

    this.setupDragAndDrop();
    this.setupKeyboard();
    this.visualizer.start();
  }

  private async handleFileLoad(file: File): Promise<void> {
    try {
      this.isMicActive = false;
      this.controls.setMicActive(false);

      await this.audioManager.loadFile(file);
      this.controls.setTrackName(file.name.replace(/\.[^/.]+$/, ''));
      this.controls.setFileLoaded(true);
      this.controls.setPlayState(false);
      this.timeline.setDisabled(false);
    } catch (err) {
      console.error('Failed to load audio file:', err);
      alert('Failed to load audio file. Please try a different format.');
    }
  }

  private async handleMicToggle(): Promise<void> {
    if (this.isMicActive) {
      await this.audioManager.stopAll();
      this.isMicActive = false;
      this.controls.setMicActive(false);
      this.controls.setTrackName('');
      this.timeline.setDisabled(true);
      return;
    }

    try {
      await this.audioManager.startMicrophone();
      this.isMicActive = true;
      this.controls.setMicActive(true);
      this.controls.setTrackName('Microphone');
      this.controls.setFileLoaded(false);
    } catch (err) {
      console.error('Microphone access denied:', err);
      alert('Microphone access was denied. Please allow microphone access and try again.');
    }
  }

  private handlePlayPause(): void {
    const state = this.audioManager.getState();
    if (state.isPlaying) {
      this.audioManager.pause();
    } else {
      this.audioManager.play();
    }
  }

  private handleRecordToggle(): void {
    if (this.recorder.getState() === 'recording') {
      this.stopRecording();
    } else {
      this.startRecording();
    }
  }

  private startRecording(): void {
    const ctx = this.audioManager.getContext();
    const analyser = this.audioManager.getAnalyser();

    if (ctx && analyser) {
      this.recordAudioDest = this.recorder.createAudioDestination(ctx);
      // Tap the analyser output into the recording destination
      analyser.analyser.connect(this.recordAudioDest);
    } else {
      this.recordAudioDest = null;
    }

    this.recorder.start(this.recordAudioDest);
    this.controls.setRecordState(true);

    this.recTimerInterval = setInterval(() => {
      this.controls.setRecordDuration(this.recorder.getDurationMs());
    }, 500);
  }

  private async stopRecording(): Promise<void> {
    if (this.recTimerInterval !== null) {
      clearInterval(this.recTimerInterval);
      this.recTimerInterval = null;
    }

    try {
      const result = await this.recorder.stop();
      this.controls.setRecordState(false);
      this.controls.setRecordDuration(0);

      if (this.recordAudioDest) {
        const analyser = this.audioManager.getAnalyser();
        analyser?.analyser.disconnect(this.recordAudioDest);
        this.recordAudioDest = null;
      }

      this.downloadBlob(result.blob, result.mimeType);
    } catch (err) {
      console.error('Recording failed:', err);
    }
  }

  private downloadBlob(blob: Blob, mimeType: string): void {
    const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `musiclights-${Date.now()}.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  private handleFullscreen(): void {
    const canvas = document.querySelector<HTMLCanvasElement>('#visualizer-canvas');
    if (!canvas) return;

    if (!document.fullscreenElement) {
      const wrapper = document.querySelector<HTMLElement>('#canvas-wrapper');
      (wrapper ?? canvas).requestFullscreen().catch(err => {
        console.error('Fullscreen failed:', err);
      });
    } else {
      document.exitFullscreen();
    }
  }

  private setupDragAndDrop(): void {
    const overlay = document.querySelector<HTMLElement>('#drop-overlay');
    const wrapper = document.querySelector<HTMLElement>('#canvas-wrapper');

    if (!overlay || !wrapper) return;

    let dragCounter = 0;

    document.addEventListener('dragenter', (e) => {
      e.preventDefault();
      dragCounter++;
      overlay.classList.add('visible');
    });

    document.addEventListener('dragleave', () => {
      dragCounter--;
      if (dragCounter <= 0) {
        dragCounter = 0;
        overlay.classList.remove('visible');
      }
    });

    document.addEventListener('dragover', (e) => {
      e.preventDefault();
    });

    document.addEventListener('drop', (e) => {
      e.preventDefault();
      dragCounter = 0;
      overlay.classList.remove('visible');

      const file = e.dataTransfer?.files[0];
      if (file && file.type.startsWith('audio/')) {
        this.handleFileLoad(file);
      } else if (file) {
        alert('Please drop an audio file.');
      }
    });
  }

  private setupKeyboard(): void {
    document.addEventListener('keydown', (e) => {
      // Don't intercept keys when user is typing in an input
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;

      switch (e.code) {
        case 'Space':
          e.preventDefault();
          this.handlePlayPause();
          break;
        case 'KeyF':
          this.handleFullscreen();
          break;
        case 'KeyR':
          this.handleRecordToggle();
          break;
        case 'Digit1':
          this.visualizer.setEffect('spectrum');
          break;
        case 'Digit2':
          this.visualizer.setEffect('waveform');
          break;
        case 'Digit3':
          this.visualizer.setEffect('circular');
          break;
      }
    });
  }
}

// Initialize the app
new App();
