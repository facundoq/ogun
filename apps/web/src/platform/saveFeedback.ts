import { useSyncExternalStore } from 'react';

export interface SaveNotice {
  id: number;
  filename: string;
  location?: string;
}

let currentNotice: SaveNotice | null = null;
let nextId = 1;
let dismissTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function notifyFileSaved(
  info: { filename: string; location?: string },
  autoHideMs = 4500,
): void {
  if (dismissTimer !== null) {
    clearTimeout(dismissTimer);
    dismissTimer = null;
  }
  const id = nextId++;
  currentNotice = {
    id,
    filename: info.filename,
    location: info.location,
  };
  emit();

  if (autoHideMs > 0) {
    dismissTimer = setTimeout(() => {
      dismissTimer = null;
      if (currentNotice?.id === id) {
        currentNotice = null;
        emit();
      }
    }, autoHideMs);
  }
}

export function dismissSaveNotice(): void {
  if (dismissTimer !== null) {
    clearTimeout(dismissTimer);
    dismissTimer = null;
  }
  if (currentNotice !== null) {
    currentNotice = null;
    emit();
  }
}

export function getSaveNotice(): SaveNotice | null {
  return currentNotice;
}

export function subscribeSaveNotice(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useSaveNotice(): SaveNotice | null {
  return useSyncExternalStore(subscribeSaveNotice, getSaveNotice, () => null);
}

export function resetSaveNoticeForTests(): void {
  dismissSaveNotice();
}
