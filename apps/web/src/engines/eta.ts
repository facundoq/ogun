export function parseFfmpegDurationSeconds(line: string): number | null {
  const match = line.match(/Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/i);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const total = hours * 3600 + minutes * 60 + seconds;
  return Number.isFinite(total) && total > 0 ? total : null;
}

export function parseFfmpegTimeSeconds(line: string): number | null {
  const match = line.match(/time=(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/i);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const total = hours * 3600 + minutes * 60 + seconds;
  return Number.isFinite(total) && total >= 0 ? total : null;
}

export function formatEtaDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '< 1s';
  if (seconds < 1) return '< 1s';
  if (seconds < 60) return `${Math.round(seconds)}s`;
  if (seconds < 3600) {
    const rounded = Math.round(seconds);
    const m = Math.floor(rounded / 60);
    const s = rounded % 60;
    return `${m}m ${String(s).padStart(2, '0')}s`;
  }
  const totalMinutes = Math.round(seconds / 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export interface EtaSample {
  etaSeconds: number | null;
  elapsedSeconds: number;
}

export class ProgressEtaEstimator {
  private readonly nowFn: () => number;
  private startMs: number;
  private lastSampleMs: number;
  private lastFraction = 0;
  private smoothedRate: number | null = null;

  constructor(nowFn: () => number = () => Date.now()) {
    this.nowFn = nowFn;
    const now = this.nowFn();
    this.startMs = now;
    this.lastSampleMs = now;
  }

  reset(): void {
    const now = this.nowFn();
    this.startMs = now;
    this.lastSampleMs = now;
    this.lastFraction = 0;
    this.smoothedRate = null;
  }

  update(fraction: number): EtaSample {
    const now = this.nowFn();
    const elapsedSeconds = Math.max(0, (now - this.startMs) / 1000);
    const f = Number.isFinite(fraction) ? Math.max(0, Math.min(1, fraction)) : 0;

    if (f >= 0.999) {
      this.lastFraction = 1;
      this.lastSampleMs = now;
      return { etaSeconds: 0, elapsedSeconds };
    }

    if (f < 0.015 || elapsedSeconds < 0.35) {
      return { etaSeconds: null, elapsedSeconds };
    }

    const dt = (now - this.lastSampleMs) / 1000;
    const df = f - this.lastFraction;
    if (dt >= 0.15 && df > 0) {
      const instRate = df / dt;
      const alpha = 0.35;
      this.smoothedRate =
        this.smoothedRate === null ? instRate : alpha * instRate + (1 - alpha) * this.smoothedRate;
      this.lastSampleMs = now;
      this.lastFraction = f;
    }

    const avgRate = f / elapsedSeconds;
    const blendedRate =
      this.smoothedRate !== null ? 0.6 * this.smoothedRate + 0.4 * avgRate : avgRate;
    if (!Number.isFinite(blendedRate) || blendedRate <= 0) {
      return { etaSeconds: null, elapsedSeconds };
    }

    const etaSeconds = Math.max(0, (1 - f) / blendedRate);
    return { etaSeconds, elapsedSeconds };
  }
}
