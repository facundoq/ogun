import type { PixelToolId } from './types';

export const LRU_TOOLS_STORAGE_KEY = 'ogun-pixel-editor-lru-tools-v1';
export const LRU_VISIBLE_COUNT = 8;

export const DEFAULT_LRU_TOOL_ORDER: readonly PixelToolId[] = [
  'brush',
  'pencil',
  'eraser',
  'bucket',
  'eyedropper',
  'select-rect',
  'move',
  'line',
  'rect',
  'ellipse',
  'text',
  'crop',
  'hand',
  'gradient',
  'marker',
  'spray',
  'smudge',
  'blur-brush',
  'polygon',
  'select-ellipse',
  'select-lasso',
  'select-wand',
];

export function normalizeLruTools(
  saved: readonly string[] | null | undefined,
  allToolIds: readonly PixelToolId[],
): PixelToolId[] {
  const validSet = new Set<string>(allToolIds);
  const seen = new Set<PixelToolId>();
  const result: PixelToolId[] = [];

  const pushUnique = (id: string) => {
    if (!validSet.has(id)) return;
    const typed = id as PixelToolId;
    if (seen.has(typed)) return;
    seen.add(typed);
    result.push(typed);
  };

  if (Array.isArray(saved)) {
    for (const id of saved) {
      if (typeof id === 'string') pushUnique(id);
    }
  }
  for (const id of DEFAULT_LRU_TOOL_ORDER) {
    pushUnique(id);
  }
  for (const id of allToolIds) {
    pushUnique(id);
  }
  return result;
}

export function touchLruTool(
  order: readonly PixelToolId[],
  toolId: PixelToolId,
): PixelToolId[] {
  return [toolId, ...order.filter((id) => id !== toolId)];
}

export function loadLruTools(allToolIds: readonly PixelToolId[]): PixelToolId[] {
  try {
    const raw = window.localStorage.getItem(LRU_TOOLS_STORAGE_KEY);
    if (!raw) return normalizeLruTools(null, allToolIds);
    const parsed: unknown = JSON.parse(raw);
    return normalizeLruTools(Array.isArray(parsed) ? (parsed as string[]) : null, allToolIds);
  } catch {
    return normalizeLruTools(null, allToolIds);
  }
}

export function saveLruTools(order: readonly PixelToolId[]): void {
  try {
    window.localStorage.setItem(LRU_TOOLS_STORAGE_KEY, JSON.stringify(order));
  } catch {
    // Ignore storage quota or private browsing failures
  }
}
