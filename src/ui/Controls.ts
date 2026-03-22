import type { EffectName } from '../visualizer/VisualizerEngine.js';
import type { PaletteName } from '../visualizer/palettes.js';
import { PALETTES } from '../visualizer/palettes.js';

export interface ControlsCallbacks {
  onFileLoad: (file: File) => void;
  onMicStart: () => void;
  onPlayPause: () => void;
  onVolumeChange: (value: number) => void;
  onSensitivityChange: (value: number) => void;
  onSmoothingChange: (value: number) => void;
  onEffectChange: (effect: EffectName) => void;
  onPaletteChange: (palette: PaletteName) => void;
  onRecordToggle: () => void;
  onFullscreen: () => void;
  onSeek: (time: number) => void;
}

export class Controls {
  private callbacks: ControlsCallbacks;

  // Buttons
  private playPauseBtn: HTMLButtonElement;
  private micBtn: HTMLButtonElement;
  private recordBtn: HTMLButtonElement;
  private fullscreenBtn: HTMLButtonElement;
  private fileInput: HTMLInputElement;
  private uploadBtn: HTMLButtonElement;

  // Sliders
  private volumeSlider: HTMLInputElement;
  private sensitivitySlider: HTMLInputElement;
  private smoothingSlider: HTMLInputElement;

  // Selects
  private effectSelect: HTMLSelectElement;
  private paletteSelect: HTMLSelectElement;

  // Status
  private recBadge: HTMLElement;
  private recDuration: HTMLElement;
  private trackName: HTMLElement;

  constructor(callbacks: ControlsCallbacks) {
    this.callbacks = callbacks;

    this.playPauseBtn = this.el<HTMLButtonElement>('#btn-play-pause');
    this.micBtn = this.el<HTMLButtonElement>('#btn-mic');
    this.recordBtn = this.el<HTMLButtonElement>('#btn-record');
    this.fullscreenBtn = this.el<HTMLButtonElement>('#btn-fullscreen');
    this.fileInput = this.el<HTMLInputElement>('#file-input');
    this.uploadBtn = this.el<HTMLButtonElement>('#btn-upload');
    this.volumeSlider = this.el<HTMLInputElement>('#slider-volume');
    this.sensitivitySlider = this.el<HTMLInputElement>('#slider-sensitivity');
    this.smoothingSlider = this.el<HTMLInputElement>('#slider-smoothing');
    this.effectSelect = this.el<HTMLSelectElement>('#select-effect');
    this.paletteSelect = this.el<HTMLSelectElement>('#select-palette');
    this.recBadge = this.el<HTMLElement>('#rec-badge');
    this.recDuration = this.el<HTMLElement>('#rec-duration');
    this.trackName = this.el<HTMLElement>('#track-name');

    this.bindEvents();
    this.populatePalettes();
  }

  setPlayState(isPlaying: boolean): void {
    this.playPauseBtn.textContent = isPlaying ? 'Pause' : 'Play';
    this.playPauseBtn.setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');
    this.playPauseBtn.classList.toggle('active', isPlaying);
  }

  setRecordState(isRecording: boolean): void {
    this.recordBtn.textContent = isRecording ? 'Stop Rec' : 'Record';
    this.recordBtn.classList.toggle('recording', isRecording);
    this.recBadge.classList.toggle('visible', isRecording);
  }

  setRecordDuration(ms: number): void {
    if (ms <= 0) {
      this.recDuration.textContent = '';
      return;
    }
    const totalSec = Math.floor(ms / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    this.recDuration.textContent = `${m}:${s.toString().padStart(2, '0')}`;
  }

  setTrackName(name: string): void {
    this.trackName.textContent = name;
    this.trackName.title = name;
  }

  setMicActive(active: boolean): void {
    this.micBtn.classList.toggle('active', active);
    this.micBtn.textContent = active ? 'Mic On' : 'Mic';
  }

  setFileLoaded(loaded: boolean): void {
    this.playPauseBtn.disabled = !loaded;
  }

  private bindEvents(): void {
    this.uploadBtn.addEventListener('click', () => this.fileInput.click());
    this.fileInput.addEventListener('change', () => {
      const file = this.fileInput.files?.[0];
      if (file) {
        this.callbacks.onFileLoad(file);
        this.fileInput.value = '';
      }
    });

    this.playPauseBtn.addEventListener('click', () => this.callbacks.onPlayPause());
    this.micBtn.addEventListener('click', () => this.callbacks.onMicStart());
    this.recordBtn.addEventListener('click', () => this.callbacks.onRecordToggle());
    this.fullscreenBtn.addEventListener('click', () => this.callbacks.onFullscreen());

    this.volumeSlider.addEventListener('input', () => {
      this.callbacks.onVolumeChange(parseFloat(this.volumeSlider.value));
    });

    this.sensitivitySlider.addEventListener('input', () => {
      this.callbacks.onSensitivityChange(parseFloat(this.sensitivitySlider.value));
    });

    this.smoothingSlider.addEventListener('input', () => {
      this.callbacks.onSmoothingChange(parseFloat(this.smoothingSlider.value));
    });

    this.effectSelect.addEventListener('change', () => {
      this.callbacks.onEffectChange(this.effectSelect.value as EffectName);
    });

    this.paletteSelect.addEventListener('change', () => {
      this.callbacks.onPaletteChange(this.paletteSelect.value as PaletteName);
    });
  }

  private populatePalettes(): void {
    this.paletteSelect.innerHTML = '';
    for (const name of Object.keys(PALETTES) as PaletteName[]) {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name.charAt(0).toUpperCase() + name.slice(1);
      this.paletteSelect.appendChild(opt);
    }
  }

  private el<T extends Element>(selector: string): T {
    const el = document.querySelector<T>(selector);
    if (!el) throw new Error(`Element not found: ${selector}`);
    return el;
  }
}
