const MAX_CONCURRENT = 2;

export interface RenderJob {
  id: string;
  status: 'queued' | 'processing' | 'done' | 'error';
  progress: number;
  error?: string;
  outputPath?: string;
}

interface PendingEntry {
  id: string;
  run: () => void;
}

export class RenderQueue {
  private jobs = new Map<string, RenderJob>();
  private active = 0;
  private pending: PendingEntry[] = [];

  add(id: string): void {
    this.jobs.set(id, { id, status: 'queued', progress: 0 });
  }

  get(id: string): RenderJob | undefined {
    return this.jobs.get(id);
  }

  update(id: string, patch: Partial<RenderJob>): void {
    const job = this.jobs.get(id);
    if (!job) return;
    Object.assign(job, patch);
  }

  /** 1-based position in the waiting list; 0 if not waiting */
  queuePosition(id: string): number {
    const idx = this.pending.findIndex(j => j.id === id);
    return idx === -1 ? 0 : idx + 1;
  }

  submit(id: string, fn: () => Promise<void>): Promise<void> {
    return new Promise((resolve, reject) => {
      const run = () => {
        this.active++;
        fn().then(resolve, reject).finally(() => {
          this.active--;
          this._drain();
        });
      };

      if (this.active < MAX_CONCURRENT) {
        run();
      } else {
        this.pending.push({ id, run });
      }
    });
  }

  private _drain(): void {
    if (this.pending.length > 0 && this.active < MAX_CONCURRENT) {
      const next = this.pending.shift()!;
      next.run();
    }
  }
}

export const queue = new RenderQueue();
