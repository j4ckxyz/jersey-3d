import type { TileRequest, TileResponse } from '../terrain/terrain.worker';

interface Job {
  req: TileRequest;
  priority: () => number;
  resolve: (r: TileResponse) => void;
}

/**
 * A small pool of tile-decoding workers with a priority queue: the most urgent pending tile
 * (smallest priority value, re-evaluated when a worker frees up) is always sent next.
 */
export class TileWorkers {
  private workers: Worker[] = [];
  private idle: Worker[] = [];
  private queue: Job[] = [];
  private running = new Map<number, Job>();
  private nextId = 1;

  constructor(count = Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 2))) {
    for (let i = 0; i < count; i++) {
      const w = new Worker(new URL('../terrain/terrain.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (ev: MessageEvent<TileResponse>) => {
        const job = this.running.get(ev.data.id);
        this.running.delete(ev.data.id);
        this.idle.push(w);
        job?.resolve(ev.data);
        this.pump();
      };
      this.workers.push(w);
      this.idle.push(w);
    }
  }

  get pending(): number {
    return this.queue.length + this.running.size;
  }

  request(url: string, kind: TileRequest['kind'], priority: () => number, spacing?: number, apron?: number, url2?: string): Promise<TileResponse> {
    return new Promise((resolve) => {
      this.queue.push({ req: { id: this.nextId++, url, kind, spacing, apron, url2 }, priority, resolve });
      this.pump();
    });
  }

  private pump(): void {
    while (this.idle.length && this.queue.length) {
      let best = 0;
      let bestP = Infinity;
      for (let i = 0; i < this.queue.length; i++) {
        const p = this.queue[i].priority();
        if (p < bestP) {
          bestP = p;
          best = i;
        }
      }
      const job = this.queue.splice(best, 1)[0];
      const w = this.idle.pop()!;
      this.running.set(job.req.id, job);
      w.postMessage(job.req);
    }
  }

  dispose(): void {
    for (const w of this.workers) w.terminate();
    this.workers = [];
    this.idle = [];
  }
}
