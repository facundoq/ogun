import { OgunToolError, type ToolExecutionOptions, type ToolProgress } from '../engines/types';

export interface WorkerRequest {
  id: number;
  method: string;
  payload: unknown;
}

export type WorkerResponse =
  | { type: 'progress'; id: number; progress: ToolProgress }
  | { type: 'result'; id: number; data: unknown }
  | { type: 'error'; id: number; error: { code: string; message?: string } };

interface PendingJob {
  resolve: (value: unknown) => void;
  reject: (err: OgunToolError) => void;
  onProgress?: (progress: ToolProgress) => void;
  cleanupAbort?: () => void;
}

const DEFAULT_IDLE_MS = 2 * 60 * 1000;

/**
 * Managed per-domain Web Worker with lazy instantiation, zero-copy Transferable
 * messaging, AbortSignal cancellation (terminates & respawns on abort), and
 * 2-minute idle teardown to preserve mobile WebView memory.
 */
export class DomainWorkerClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, PendingJob>();
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly createWorker: () => Worker;
  private readonly idleMs: number;

  constructor(createWorker: () => Worker, idleMs = DEFAULT_IDLE_MS) {
    this.createWorker = createWorker;
    this.idleMs = idleMs;
  }

  private ensureWorker(): Worker {
    this.clearIdleTimer();
    if (!this.worker) {
      const w = this.createWorker();
      w.onmessage = (event: MessageEvent<WorkerResponse>) => {
        this.handleMessage(event.data);
      };
      w.onerror = (event: ErrorEvent) => {
        const err = new OgunToolError('Processing', event.message || 'Worker crashed');
        this.rejectAllAndReset(err);
      };
      this.worker = w;
    }
    return this.worker;
  }

  private handleMessage(msg: WorkerResponse): void {
    const job = this.pending.get(msg.id);
    if (!job) return;

    if (msg.type === 'progress') {
      job.onProgress?.(msg.progress);
      return;
    }

    this.pending.delete(msg.id);
    job.cleanupAbort?.();
    this.scheduleIdleTeardown();

    if (msg.type === 'result') {
      job.resolve(msg.data);
    } else {
      job.reject(OgunToolError.fromUnknown(msg.error));
    }
  }

  private rejectAllAndReset(err: OgunToolError): void {
    for (const [, job] of this.pending) {
      job.cleanupAbort?.();
      job.reject(err);
    }
    this.pending.clear();
    this.terminate();
  }

  private clearIdleTimer(): void {
    if (this.idleTimer !== null) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  private scheduleIdleTeardown(): void {
    this.clearIdleTimer();
    if (this.pending.size === 0 && this.worker) {
      this.idleTimer = setTimeout(() => {
        if (this.pending.size === 0) {
          this.terminate();
        }
      }, this.idleMs);
    }
  }

  terminate(): void {
    this.clearIdleTimer();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }

  call<T>(
    method: string,
    payload: unknown,
    transfer: Transferable[] = [],
    opts?: ToolExecutionOptions,
  ): Promise<T> {
    if (opts?.signal?.aborted) {
      return Promise.reject(new OgunToolError('Cancelled', 'Operation cancelled'));
    }

    const worker = this.ensureWorker();
    const id = this.nextId++;

    return new Promise<T>((resolve, reject) => {
      const onAbort = () => {
        const job = this.pending.get(id);
        if (!job) return;
        this.pending.delete(id);
        job.cleanupAbort?.();
        // Hard-terminate worker so CPU/WASM stops immediately, then respawn lazily on next call
        this.terminate();
        // Also fail any other queued calls on the terminated worker
        for (const [otherId, otherJob] of this.pending) {
          this.pending.delete(otherId);
          otherJob.cleanupAbort?.();
          otherJob.reject(new OgunToolError('Cancelled', 'Operation cancelled'));
        }
        reject(new OgunToolError('Cancelled', 'Operation cancelled'));
      };

      if (opts?.signal) {
        opts.signal.addEventListener('abort', onAbort, { once: true });
      }

      this.pending.set(id, {
        resolve: resolve as (v: unknown) => void,
        reject,
        onProgress: opts?.onProgress,
        cleanupAbort: () => {
          opts?.signal?.removeEventListener('abort', onAbort);
        },
      });

      const req: WorkerRequest = { id, method, payload };
      worker.postMessage(req, transfer);
    });
  }
}

/**
 * Create a transferable copy of a Uint8Array when the caller wants to retain
 * its original buffer (e.g., for Before/After preview comparison).
 */
export function cloneBufferForTransfer(bytes: Uint8Array): {
  bytes: Uint8Array;
  transfer: Transferable[];
} {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return { bytes: copy, transfer: [copy.buffer] };
}
