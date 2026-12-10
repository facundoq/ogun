import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';
import { ipcMain } from 'electron';

const execFileAsync = promisify(execFile);

interface BinaryProbe {
  path: string | null;
  version?: string;
}

function sanitizeLeafName(name: string, fallback: string): string {
  const leaf = basename(name || fallback).replace(/[^a-zA-Z0-9._-]+/g, '_');
  return leaf.length > 0 && leaf !== '.' && leaf !== '..' ? leaf : fallback;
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

export function installOgunNativeBridge(): void {
  if (installed) return;
  installed = true;

  ipcMain.handle('ogun-desktop:capabilities', async () => {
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
      _event,
      req: {
        inputBytes: Uint8Array;
        inputName: string;
        outputName: string;
        args: string[];
      },
    ) => {
      if (!cachedFfmpeg) cachedFfmpeg = await probeBinary('ffmpeg', '-version');
      if (!cachedFfmpeg.path) {
        throw new Error('Native FFmpeg binary not found on this system.');
      }
      if (!req || !(req.inputBytes instanceof Uint8Array) || !Array.isArray(req.args)) {
        throw new Error('Invalid native FFmpeg request payload.');
      }

      const workDir = await mkdtemp(join(tmpdir(), 'ogun-ffmpeg-'));
      const inPath = join(workDir, sanitizeLeafName(req.inputName, 'input.bin'));
      const outPath = join(workDir, sanitizeLeafName(req.outputName, 'output.mp4'));

      try {
        await writeFile(inPath, Buffer.from(req.inputBytes));
        const resolvedArgs = [
          '-y',
          '-hide_banner',
          '-loglevel',
          'error',
          ...req.args.map((token) =>
            token === '__INPUT__' ? inPath : token === '__OUTPUT__' ? outPath : String(token),
          ),
        ];

        await execFileAsync(cachedFfmpeg.path, resolvedArgs, {
          timeout: 15 * 60 * 1000,
          maxBuffer: 16 * 1024 * 1024,
          windowsHide: true,
        });

        const outBuf = await readFile(outPath);
        return { bytes: new Uint8Array(outBuf) };
      } finally {
        await rm(workDir, { recursive: true, force: true }).catch(() => {});
      }
    },
  );
}
