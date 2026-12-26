import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { app, ipcMain } from 'electron';
import {
  isTrustedElectronUrl,
  MAX_NATIVE_FFMPEG_INPUT_BYTES,
  sanitizeLeafName,
  validateNativeFfmpegArgs,
  validateOutputFilename,
} from './ffmpegArgs';

const execFileAsync = promisify(execFile);

interface BinaryProbe {
  path: string | null;
  version?: string;
}

function assertTrustedSender(event: Electron.IpcMainInvokeEvent): void {
  const frame = event.senderFrame;
  if (!frame || frame !== event.sender.mainFrame) {
    throw new Error('Blocked IPC call from untrusted subframe.');
  }
  if (!isTrustedElectronUrl(frame.url, app.isPackaged)) {
    throw new Error(`Blocked IPC call from untrusted origin: ${frame.url}`);
  }
}

async function probeBinary(
  name: string,
  versionArg: string,
): Promise<BinaryProbe> {
  const exe = process.platform === 'win32' ? `${name}.exe` : name;
  const candidates: string[] = [];

  if (process.resourcesPath) {
    candidates.push(join(process.resourcesPath, 'bin', exe));
  }
  candidates.push(exe);

  for (const candidate of candidates) {
    if (candidate.includes('/') || candidate.includes('\\')) {
      if (!existsSync(candidate)) continue;
    }
    try {
      const { stdout } = await execFileAsync(candidate, [versionArg], {
        timeout: 4000,
        windowsHide: true,
      });
      const firstLine = (stdout || '').split(/\r?\n/)[0]?.trim();
      return { path: candidate, version: firstLine || 'installed' };
    } catch {
      // try next candidate
    }
  }
  return { path: null };
}

let cachedFfmpeg: BinaryProbe | null = null;
let cachedCli: BinaryProbe | null = null;
let installed = false;

function parseDurationSeconds(text: string): number | null {
  const match = text.match(/Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/i);
  if (!match) return null;
  const total = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
  return Number.isFinite(total) && total > 0 ? total : null;
}

function parseTimeSeconds(text: string): number | null {
  const outTimeUs = text.match(/^out_time_us=(\d+)$/m);
  if (outTimeUs) {
    const val = Number(outTimeUs[1]) / 1_000_000;
    if (Number.isFinite(val) && val >= 0) return val;
  }
  const outTimeMs = text.match(/^out_time_ms=(\d+)$/m);
  if (outTimeMs) {
    // FFmpeg reports out_time_ms in microseconds despite the historical key name
    const val = Number(outTimeMs[1]) / 1_000_000;
    if (Number.isFinite(val) && val >= 0) return val;
  }
  const match = text.match(/time=(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/i);
  if (!match) return null;
  const total = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
  return Number.isFinite(total) && total >= 0 ? total : null;
}

export function installOgunNativeBridge(): void {
  if (installed) return;
  installed = true;

  ipcMain.handle('ogun-desktop:capabilities', async (event) => {
    assertTrustedSender(event);
    if (!cachedFfmpeg) cachedFfmpeg = await probeBinary('ffmpeg', '-version');
    if (!cachedCli) cachedCli = await probeBinary('ogun', '--version');
    return {
      platform: process.platform,
      arch: process.arch,
      nativeFfmpeg: Boolean(cachedFfmpeg.path),
      ffmpegVersion: cachedFfmpeg.version,
      nativeCli: Boolean(cachedCli.path),
      cliVersion: cachedCli.version,
    };
  });

  ipcMain.handle(
    'ogun-desktop:run-ffmpeg',
    async (
      event,
      req: {
        jobId?: string;
        inputBytes: Uint8Array;
        inputName: string;
        outputName: string;
        args: string[];
      },
    ) => {
      assertTrustedSender(event);
      if (!cachedFfmpeg) cachedFfmpeg = await probeBinary('ffmpeg', '-version');
      if (!cachedFfmpeg.path) {
        throw new Error('Native FFmpeg binary not found on this system.');
      }
      if (!req || !(req.inputBytes instanceof Uint8Array) || !Array.isArray(req.args)) {
        throw new Error('Invalid native FFmpeg request payload.');
      }
      if (req.inputBytes.byteLength === 0 || req.inputBytes.byteLength > MAX_NATIVE_FFMPEG_INPUT_BYTES) {
        throw new Error('Native FFmpeg input size is empty or exceeds the maximum limit.');
      }

      const validatedArgs = validateNativeFfmpegArgs(req.args);
      const safeOutName = validateOutputFilename(req.outputName);
      const safeInName = sanitizeLeafName(req.inputName, 'input.bin');

      const workDir = await mkdtemp(join(tmpdir(), 'ogun-ffmpeg-'));
      const inPath = join(workDir, `in_${safeInName}`);
      const outPath = join(workDir, `out_${safeOutName}`);

      try {
        await writeFile(inPath, Buffer.from(req.inputBytes));
        const resolvedArgs = [
          '-y',
          '-hide_banner',
          '-loglevel',
          'info',
          '-progress',
          'pipe:1',
          '-protocol_whitelist',
          'file,pipe',
          ...validatedArgs.map((token) =>
            token === '__INPUT__' ? inPath : token === '__OUTPUT__' ? outPath : token,
          ),
        ];

        const jobId = typeof req.jobId === 'string' && req.jobId.length > 0 ? req.jobId : null;
        await new Promise<void>((resolve, reject) => {
          const child = spawn(cachedFfmpeg!.path!, resolvedArgs, {
            windowsHide: true,
            stdio: ['ignore', 'pipe', 'pipe'],
          });

          const stderrTail: string[] = [];
          let stderrRemainder = '';
          let stdoutRemainder = '';
          let durationSeconds: number | undefined;
          let lastEmitMs = 0;
          let settled = false;

          const sendProgress = (payload: { durationSeconds?: number; timeSeconds?: number }, force = false) => {
            if (!jobId || event.sender.isDestroyed()) return;
            const now = Date.now();
            if (!force && now - lastEmitMs < 150) return;
            lastEmitMs = now;
            event.sender.send('ogun-desktop:ffmpeg-progress', {
              jobId,
              durationSeconds: payload.durationSeconds ?? durationSeconds,
              timeSeconds: payload.timeSeconds,
            });
          };

          const timer = setTimeout(() => {
            if (settled) return;
            settled = true;
            child.kill('SIGKILL');
            reject(new Error('Native FFmpeg timed out after 15 minutes.'));
          }, 15 * 60 * 1000);

          const handleStderrLine = (line: string) => {
            if (!line) return;
            stderrTail.push(line);
            if (stderrTail.length > 40) stderrTail.shift();
            if (durationSeconds === undefined) {
              const dur = parseDurationSeconds(line);
              if (dur !== null) {
                durationSeconds = dur;
                sendProgress({ durationSeconds: dur }, true);
              }
            }
            const timeSec = parseTimeSeconds(line);
            if (timeSec !== null) {
              sendProgress({ timeSeconds: timeSec });
            }
          };

          child.stderr.on('data', (chunk: Buffer) => {
            stderrRemainder += chunk.toString('utf8');
            const lines = stderrRemainder.split(/\r\n|\n|\r/);
            stderrRemainder = lines.pop() ?? '';
            for (const line of lines) handleStderrLine(line);
          });

          child.stdout.on('data', (chunk: Buffer) => {
            stdoutRemainder += chunk.toString('utf8');
            const lines = stdoutRemainder.split(/\r\n|\n|\r/);
            stdoutRemainder = lines.pop() ?? '';
            for (const line of lines) {
              const timeSec = parseTimeSeconds(line);
              if (timeSec !== null) {
                sendProgress({ timeSeconds: timeSec });
              }
            }
          });

          child.on('error', (err) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            reject(err);
          });

          child.on('close', (code) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (stderrRemainder) handleStderrLine(stderrRemainder);
            if (code === 0) {
              resolve();
            } else {
              const errorLines = stderrTail.filter((line) =>
                /error|invalid|could not|not supported|failed|unable|no such|incompatible|unknown encoder/i.test(
                  line,
                ),
              );
              const detail = (errorLines.length > 0 ? errorLines.slice(-3) : stderrTail.slice(-4))
                .join(' | ')
                .trim();
              reject(new Error(`Native FFmpeg exited with code ${code ?? 'unknown'}.${detail ? ` ${detail}` : ''}`));
            }
          });
        });

        const outBuf = await readFile(outPath);
        return { bytes: new Uint8Array(outBuf) };
      } finally {
        await rm(workDir, { recursive: true, force: true }).catch(() => {});
      }
    },
  );
}
