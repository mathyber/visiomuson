export type SeekCallback = (time: number) => void;

export class Timeline {
  private container: HTMLElement;
  private progressBar: HTMLElement;
  private thumb: HTMLElement;
  private currentTimeEl: HTMLElement;
  private durationEl: HTMLElement;
  private duration = 0;
  private onSeek: SeekCallback | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
    this.progressBar = container.querySelector<HTMLElement>('.timeline-progress')!;
    this.thumb = container.querySelector<HTMLElement>('.timeline-thumb')!;
    this.currentTimeEl = container.querySelector<HTMLElement>('.time-current')!;
    this.durationEl = container.querySelector<HTMLElement>('.time-duration')!;

    this.bindEvents();
  }

  setOnSeek(callback: SeekCallback): void {
    this.onSeek = callback;
  }

  update(currentTime: number, duration: number): void {
    this.duration = duration;
    const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;

    this.progressBar.style.width = `${progress * 100}%`;
    this.thumb.style.left = `${progress * 100}%`;
    this.currentTimeEl.textContent = this.formatTime(currentTime);
    this.durationEl.textContent = this.formatTime(duration);
  }

  setDisabled(disabled: boolean): void {
    this.container.style.pointerEvents = disabled ? 'none' : 'auto';
    this.container.style.opacity = disabled ? '0.4' : '1';
  }

  private bindEvents(): void {
    const track = this.container.querySelector<HTMLElement>('.timeline-track')!;

    const seek = (e: MouseEvent | TouchEvent) => {
      const rect = track.getBoundingClientRect();
      const clientX = e instanceof MouseEvent ? e.clientX : e.touches[0].clientX;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      if (this.duration > 0) {
        this.onSeek?.(ratio * this.duration);
      }
    };

    let isDragging = false;

    track.addEventListener('mousedown', (e) => {
      isDragging = true;
      seek(e);
    });

    window.addEventListener('mousemove', (e) => {
      if (isDragging) seek(e);
    });

    window.addEventListener('mouseup', () => {
      isDragging = false;
    });

    track.addEventListener('touchstart', (e) => {
      isDragging = true;
      seek(e);
    }, { passive: true });

    track.addEventListener('touchmove', (e) => {
      if (isDragging) seek(e);
    }, { passive: true });

    track.addEventListener('touchend', () => {
      isDragging = false;
    });
  }

  private formatTime(seconds: number): string {
    if (!isFinite(seconds) || isNaN(seconds)) return '0:00';
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  }
}
