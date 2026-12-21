export interface AiBgChunk {
  hash: string;
  name: string;
  offsets: [number, number];
}

export interface AiBgManifestEntry {
  chunks: AiBgChunk[];
  size: number;
  mime?: string;
}

export type AiBgManifest = Record<string, AiBgManifestEntry>;

export interface RewrittenChunkItem {
  upstreamName: string;
  stagedName: string;
  chunk: AiBgChunk;
}

export interface PrepareAiBgOptions {
  cacheDir?: string;
  upstreamBase?: string;
  fetchImpl?: typeof fetch;
  copyLicenses?: boolean;
  logger?: Pick<Console, 'log' | 'warn' | 'error'>;
}

export interface PrepareAiBgResult {
  status: 'cached' | 'migrated' | 'downloaded';
  cacheDir: string;
}

export const IMGLY_DATA_VERSION: string;
export const UPSTREAM_BASE: string;
export const INCLUDED_KEYS: string[];
export const STATIC_ALLOWED_FILES: Set<string>;
export const defaultCacheDir: string;

export function hasCapacitorSafeExtension(name: string): boolean;
export function toStagedChunkName(name: string): string;
export function rewriteManifestForCapacitor(
  fullManifest: AiBgManifest,
  includedKeys?: string[],
): {
  manifest: AiBgManifest;
  chunks: RewrittenChunkItem[];
  totalBytes: number;
};
export function pruneUnexpectedFiles(targetCacheDir: string, expectedNames: Set<string>): void;
export function isCacheComplete(targetCacheDir?: string): boolean;
export function migrateLegacyCache(targetCacheDir?: string): boolean;
export function prepareAiBgAssets(options?: PrepareAiBgOptions): Promise<PrepareAiBgResult>;
