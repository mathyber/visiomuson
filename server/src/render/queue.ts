export interface RenderJob {
  id: string;
  status: 'queued' | 'processing' | 'done' | 'error';
  progress: number;
  error?: string;
  outputPath?: string;
}

export class RenderQueue {
  private jobs = new Map<string, RenderJob>();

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
}

export const queue = new RenderQueue();
