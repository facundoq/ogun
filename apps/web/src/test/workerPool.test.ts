import { describe, expect, it, vi } from 'vitest';
import { OgunToolError } from '../engines/types';
import {
  cloneBufferForTransfer,
  DomainWorkerClient,
  type WorkerRequest,
  type WorkerResponse,
} from '../workers/workerPool';

class FakeWorker {
  onmessage: ((e: MessageEvent<WorkerResponse>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  terminated = false;
  posted: { msg: WorkerRequest; transfer?: Transferable[] }[] = [];

  postMessage(msg: WorkerRequest, transfer?: Transferable[]) {
    this.posted.push({ msg, transfer });
  }

  terminate() {
    this.terminated = true;
  }

  emit(data: WorkerResponse) {
    this.onmessage?.({ data } as MessageEvent<WorkerResponse>);
  }
}

describe('DomainWorkerClient', () => {
  it('lazily spawns worker, relays progress, and resolves result', async () => {
    const workers: FakeWorker[] = [];
    const client = new DomainWorkerClient(() => {
      const w = new FakeWorker();
      workers.push(w);
      return w as unknown as Worker;
    }, 5000);

    expect(workers.length).toBe(0);

    const progressEvents: number[] = [];
    const promise = client.call<string>('echo', { x: 1 }, [], {
      onProgress: (p) => progressEvents.push(p.current),
    });

    expect(workers.length).toBe(1);
    const req = workers[0].posted[0].msg;
    workers[0].emit({
      type: 'progress',
      id: req.id,
      progress: { current: 1, total: 2, stage: 'half' },
    });
    workers[0].emit({ type: 'result', id: req.id, data: 'done' });

    await expect(promise).resolves.toBe('done');
    expect(progressEvents).toEqual([1]);
  });

  it('cancels via AbortSignal by terminating worker and respawning cleanly', async () => {
    const workers: FakeWorker[] = [];
    const client = new DomainWorkerClient(() => {
      const w = new FakeWorker();
      workers.push(w);
      return w as unknown as Worker;
    }, 5000);

    const ac = new AbortController();
    const p1 = client.call('slow', {}, [], { signal: ac.signal });
    ac.abort();

    await expect(p1).rejects.toBeInstanceOf(OgunToolError);
    await expect(p1).rejects.toMatchObject({ code: 'Cancelled' });
    expect(workers[0].terminated).toBe(true);

    // Next call spawns a fresh worker
    const p2 = client.call<number>('next', {});
    expect(workers.length).toBe(2);
    workers[1].emit({ type: 'result', id: workers[1].posted[0].msg.id, data: 42 });
    await expect(p2).resolves.toBe(42);
  });

  it('terminates idle worker after idle timeout', async () => {
    vi.useFakeTimers();
    const workers: FakeWorker[] = [];
    const client = new DomainWorkerClient(() => {
      const w = new FakeWorker();
      workers.push(w);
      return w as unknown as Worker;
    }, 100);

    const p = client.call<string>('ping', {});
    workers[0].emit({ type: 'result', id: workers[0].posted[0].msg.id, data: 'pong' });
    await expect(p).resolves.toBe('pong');

    expect(workers[0].terminated).toBe(false);
    vi.advanceTimersByTime(120);
    expect(workers[0].terminated).toBe(true);
    vi.useRealTimers();
  });

  it('cloneBufferForTransfer returns independent transferable copy', () => {
    const src = new Uint8Array([1, 2, 3, 4]);
    const { bytes, transfer } = cloneBufferForTransfer(src);
    expect(Array.from(bytes)).toEqual([1, 2, 3, 4]);
    expect(bytes.buffer).not.toBe(src.buffer);
    expect(transfer).toEqual([bytes.buffer]);
  });
});
