import { useEffect, useRef } from 'react';
import type { LoadedFile } from '../components/ui/FileDropzone';
import { useIsToolActive } from './toolChain';

export interface ToolHandoff {
  targetToolId?: string;
  text?: string;
  files?: LoadedFile[];
  formatHint?: string;
  source?: 'smart-drop' | 'share-target' | 'android-share' | 'search' | 'tool-chain' | 'workflow';
  createdAt: number;
}

export interface SmartDropSnapshot {
  text: string;
  files: LoadedFile[];
  source: 'smart-drop' | 'share-target' | 'android-share';
}

const HANDOFF_TTL_MS = 60_000;
export const INCOMING_SHARE_EVENT = 'ogun:incoming-share';
export const TOOL_HANDOFF_EVENT = 'ogun:tool-handoff';

let pendingToolHandoff: ToolHandoff | null = null;
let pendingIncomingShare: ToolHandoff | null = null;
let lastSmartDropSnapshot: SmartDropSnapshot = {
  text: '',
  files: [],
  source: 'smart-drop',
};

export function getSmartDropSnapshot(): SmartDropSnapshot {
  return lastSmartDropSnapshot;
}

export function setSmartDropSnapshot(snapshot: SmartDropSnapshot): void {
  lastSmartDropSnapshot = snapshot;
}

export function clearSmartDropSnapshot(): void {
  lastSmartDropSnapshot = { text: '', files: [], source: 'smart-drop' };
}

function isFresh(h: ToolHandoff | null): h is ToolHandoff {
  return h !== null && Date.now() - h.createdAt <= HANDOFF_TTL_MS;
}

export function setPendingHandoff(handoff: Omit<ToolHandoff, 'createdAt'>): void {
  pendingToolHandoff = {
    ...handoff,
    createdAt: Date.now(),
  };
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(TOOL_HANDOFF_EVENT, { detail: { targetToolId: handoff.targetToolId } }),
    );
  }
}

export function peekPendingHandoff(): ToolHandoff | null {
  if (!isFresh(pendingToolHandoff)) {
    pendingToolHandoff = null;
    return null;
  }
  return pendingToolHandoff;
}

export function consumePendingHandoff(toolId?: string): ToolHandoff | null {
  if (!isFresh(pendingToolHandoff)) {
    pendingToolHandoff = null;
    return null;
  }
  if (toolId && pendingToolHandoff.targetToolId && pendingToolHandoff.targetToolId !== toolId) {
    return null;
  }
  const result = pendingToolHandoff;
  pendingToolHandoff = null;
  return result;
}

export function clearPendingHandoff(): void {
  pendingToolHandoff = null;
}

export function dispatchIncomingShare(
  payload: Omit<ToolHandoff, 'createdAt' | 'targetToolId'>,
): void {
  const entry: ToolHandoff = {
    ...payload,
    createdAt: Date.now(),
  };
  pendingIncomingShare = entry;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(INCOMING_SHARE_EVENT, { detail: entry }));
  }
}

export function consumeIncomingShare(): ToolHandoff | null {
  if (!isFresh(pendingIncomingShare)) {
    pendingIncomingShare = null;
    return null;
  }
  const result = pendingIncomingShare;
  pendingIncomingShare = null;
  return result;
}

const EXT_TO_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  avif: 'image/avif',
  jxl: 'image/jxl',
  heic: 'image/heic',
  heif: 'image/heif',
  pdf: 'application/pdf',
  zip: 'application/zip',
  tar: 'application/x-tar',
  gz: 'application/gzip',
  tgz: 'application/gzip',
  '7z': 'application/x-7z-compressed',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  wmv: 'video/x-ms-wmv',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
  m4a: 'audio/mp4',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  docm: 'application/vnd.ms-word.document.macroEnabled.12',
  dotx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.template',
  odt: 'application/vnd.oasis.opendocument.text',
  ott: 'application/vnd.oasis.opendocument.text-template',
  fodt: 'application/vnd.oasis.opendocument.text-flat-xml',
  rtf: 'application/rtf',
  epub: 'application/epub+zip',
  mhtml: 'message/rfc822',
  mht: 'message/rfc822',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xlsm: 'application/vnd.ms-excel.sheet.macroEnabled.12',
  xlam: 'application/vnd.ms-excel.addin.macroEnabled.12',
  xltx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.template',
  xltm: 'application/vnd.ms-excel.template.macroEnabled.12',
  xlsb: 'application/vnd.ms-excel.sheet.binary.macroEnabled.12',
  xls: 'application/vnd.ms-excel',
  xla: 'application/vnd.ms-excel',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  fods: 'application/vnd.oasis.opendocument.spreadsheet-flat-xml',
  dif: 'text/plain',
  slk: 'text/plain',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ppsx: 'application/vnd.openxmlformats-officedocument.presentationml.slideshow',
  potx: 'application/vnd.openxmlformats-officedocument.presentationml.template',
  pptm: 'application/vnd.ms-powerpoint.presentation.macroEnabled.12',
  odp: 'application/vnd.oasis.opendocument.presentation',
  otp: 'application/vnd.oasis.opendocument.presentation-template',
  fodp: 'application/vnd.oasis.opendocument.presentation-flat-xml',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  ssv: 'text/csv',
  psv: 'text/plain',
  dsv: 'text/plain',
  json: 'application/json',
  ndjson: 'application/x-ndjson',
  jsonl: 'application/x-ndjson',
  yaml: 'application/yaml',
  yml: 'application/yaml',
  toml: 'application/toml',
  xml: 'application/xml',
  md: 'text/markdown',
  markdown: 'text/markdown',
  mdx: 'text/markdown',
  html: 'text/html',
  htm: 'text/html',
  xhtml: 'application/xhtml+xml',
  txt: 'text/plain',
  bib: 'application/x-bibtex',
  ris: 'application/x-research-info-systems',
};

export function inferMimeFromFilename(name: string, fallback = 'application/octet-stream'): string {
  const ext = name.split('.').pop()?.toLowerCase();
  if (ext && Object.prototype.hasOwnProperty.call(EXT_TO_MIME, ext)) return EXT_TO_MIME[ext];
  return fallback;
}

export async function readRawFilesToLoaded(rawFiles: FileList | File[]): Promise<LoadedFile[]> {
  const arr = Array.from(rawFiles);
  return Promise.all(
    arr.map(async (raw) => {
      const buf = await raw.arrayBuffer();
      const name = raw.name || 'shared-file';
      const type =
        raw.type && raw.type !== 'application/octet-stream'
          ? raw.type
          : inferMimeFromFilename(name, raw.type || 'application/octet-stream');
      return {
        name,
        size: raw.size,
        type,
        bytes: new Uint8Array(buf),
      };
    }),
  );
}

export interface ToolHandoffHandlers {
  onText?: (text: string, formatHint?: string) => void;
  onFiles?: (files: LoadedFile[]) => void;
}

/**
 * Consumes any pending smart-detection or share-target handoff targeting this tool
 * once on mount, invoking onText and/or onFiles with the pre-loaded payload.
 */
export function useToolHandoff(toolId: string, handlers: ToolHandoffHandlers): void {
  const isToolActive = useIsToolActive();
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (!isToolActive) return;
    const deliver = () => {
      const handoff = consumePendingHandoff(toolId);
      if (!handoff) return;
      if (handoff.files && handoff.files.length > 0 && handlersRef.current.onFiles) {
        handlersRef.current.onFiles(handoff.files);
      }
      if (
        typeof handoff.text === 'string' &&
        handoff.text.length > 0 &&
        handlersRef.current.onText
      ) {
        handlersRef.current.onText(handoff.text, handoff.formatHint);
      }
    };

    deliver();

    const onHandoff = (e: Event) => {
      const detail = (e as CustomEvent<{ targetToolId?: string }>).detail;
      if (!detail?.targetToolId || detail.targetToolId === toolId) {
        deliver();
      }
    };
    window.addEventListener(TOOL_HANDOFF_EVENT, onHandoff);
    return () => window.removeEventListener(TOOL_HANDOFF_EVENT, onHandoff);
  }, [toolId, isToolActive]);
}
