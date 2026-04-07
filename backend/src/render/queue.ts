const MAX_CONCURRENT = 2;

export interface RenderJob {
  id: string;
  status: 'queued' | 'processing' | 'done' | 'error' | 'cancelled';
  progress: number;
  error?: string;
  outputPath?: string;
}

type UpdateHandler = (id: string, patch: Partial<RenderJob>) => void;

interface PendingEntry {
  id: string;
  run: () => void;
}

export class RenderQueue {
  private jobs = new Map<string, RenderJob>();
  private active = 0;
  private pending: PendingEntry[] = [];
  private abortControllers = new Map<string, AbortController>();
  private updateHandler: UpdateHandler | null = null;

  setUpdateHandler(handler: UpdateHandler | null): void {
    this.updateHandler = handler;
  }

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
    this.updateHandler?.(id, patch);
  }

  /** 1-based position in the waiting list; 0 if not waiting */
  queuePosition(id: string): number {
    const idx = this.pending.findIndex(j => j.id === id);
    return idx === -1 ? 0 : idx + 1;
  }

  /**
   * Cancel a queued or in-progress job.
   * Returns true if the job was found and cancellation was initiated.
   */
  cancel(id: string): boolean {
    const job = this.jobs.get(id);
    if (!job) return false;
    if (job.status === 'done' || job.status === 'error' || job.status === 'cancelled') return false;

    // If still in the pending queue, remove it before it starts
    const pendingIdx = this.pending.findIndex(j => j.id === id);
    if (pendingIdx !== -1) {
      this.pending.splice(pendingIdx, 1);
    }

    // Abort the running job if it has a controller
    const controller = this.abortControllers.get(id);
    if (controller) {
      controller.abort();
      this.abortControllers.delete(id);
    }

    this.update(id, { status: 'cancelled' });
    return true;
  }

  submit(id: string, fn: (signal: AbortSignal) => Promise<void>): Promise<void> {
    return new Promise((resolve, reject) => {
      const run = () => {
        this.active++;

        const controller = new AbortController();
        this.abortControllers.set(id, controller);

        fn(controller.signal).then(resolve, reject).finally(() => {
          this.abortControllers.delete(id);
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
