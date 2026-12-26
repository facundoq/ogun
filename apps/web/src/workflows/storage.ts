import {
  DATA_TYPE_LABELS,
  getDefaultParams,
  getPrimaryDataInput,
  getPrimaryOutput,
  isDataTypeCompatible,
  TOOL_SPECS,
} from '../registry/toolSpecs';
import { getToolById } from '../registry/tools';
import type {
  WorkflowDefinition,
  WorkflowEdgeValidation,
  WorkflowFilePayload,
  WorkflowStep,
  WorkflowValidationResult,
} from './types';

export const WORKFLOWS_STORAGE_KEY = 'ogun-workflows-v1';
const MAX_WORKFLOW_JSON_BYTES = 512 * 1024;
const MAX_WORKFLOW_STEPS = 50;
const MAX_STRING_PARAM_LENGTH = 4096;
const MAX_WORKFLOW_NAME_LENGTH = 200;
const MAX_WORKFLOW_DESCRIPTION_LENGTH = 2000;
const MAX_WORKFLOW_NOTE_LENGTH = 1000;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function hasOwnToolSpec(toolId: unknown): toolId is string {
  return (
    typeof toolId === 'string' &&
    !FORBIDDEN_KEYS.has(toolId) &&
    Object.prototype.hasOwnProperty.call(TOOL_SPECS, toolId)
  );
}

function sanitizeStepParams(
  toolId: string,
  rawParams: unknown,
): Record<string, string | number | boolean> {
  const defaults = getDefaultParams(toolId);
  if (!rawParams || typeof rawParams !== 'object' || Array.isArray(rawParams)) {
    return defaults;
  }
  const source = rawParams as Record<string, unknown>;
  const spec = TOOL_SPECS[toolId];
  if (!spec) {
    return defaults;
  }

  for (const paramDef of spec.params) {
    if (
      FORBIDDEN_KEYS.has(paramDef.id) ||
      !Object.prototype.hasOwnProperty.call(source, paramDef.id)
    ) {
      continue;
    }
    const candidate = source[paramDef.id];
    switch (paramDef.type) {
      case 'boolean':
        if (typeof candidate === 'boolean') {
          defaults[paramDef.id] = candidate;
        }
        break;
      case 'number':
        if (typeof candidate === 'number' && Number.isFinite(candidate)) {
          let val = candidate;
          if (typeof paramDef.min === 'number' && val < paramDef.min) val = paramDef.min;
          if (typeof paramDef.max === 'number' && val > paramDef.max) val = paramDef.max;
          defaults[paramDef.id] = val;
        }
        break;
      case 'select':
        if (typeof candidate === 'string') {
          const allowed = paramDef.options?.map((o) => o.value);
          if (!allowed || allowed.length === 0 || allowed.includes(candidate)) {
            defaults[paramDef.id] = candidate;
          }
        }
        break;
      case 'color':
      case 'string':
        if (typeof candidate === 'string') {
          defaults[paramDef.id] = candidate.slice(0, MAX_STRING_PARAM_LENGTH);
        }
        break;
    }
  }

  return defaults;
}

function makeId(prefix = 'wf'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createWorkflowStep(
  toolId: string,
  overrides: Partial<Pick<WorkflowStep, 'params' | 'note' | 'id'>> = {},
): WorkflowStep {
  const safeNote =
    typeof overrides.note === 'string' && overrides.note.length > 0
      ? overrides.note.slice(0, MAX_WORKFLOW_NOTE_LENGTH)
      : undefined;
  return {
    id: overrides.id ?? makeId('step'),
    toolId,
    params: sanitizeStepParams(toolId, overrides.params),
    ...(safeNote ? { note: safeNote } : {}),
  };
}

export function createNewWorkflow(name = 'Untitled Workflow'): WorkflowDefinition {
  const now = new Date().toISOString();
  return {
    id: makeId('wf'),
    name,
    description: '',
    version: 1,
    steps: [],
    createdAt: now,
    updatedAt: now,
  };
}

function normalizeWorkflow(raw: WorkflowDefinition): WorkflowDefinition {
  const now = new Date().toISOString();
  return {
    id: raw.id || makeId('wf'),
    name: (typeof raw.name === 'string' ? raw.name : 'Untitled Workflow')
      .trim()
      .slice(0, MAX_WORKFLOW_NAME_LENGTH) || 'Untitled Workflow',
    description: (typeof raw.description === 'string' ? raw.description : '')
      .trim()
      .slice(0, MAX_WORKFLOW_DESCRIPTION_LENGTH),
    version: 1,
    steps: (raw.steps ?? []).slice(0, MAX_WORKFLOW_STEPS).map((s) =>
      createWorkflowStep(s.toolId, {
        id: typeof s.id === 'string' ? s.id.slice(0, 80) : undefined,
        params: s.params,
        note: typeof s.note === 'string' ? s.note : undefined,
      }),
    ),
    createdAt: raw.createdAt || now,
    updatedAt: raw.updatedAt || now,
  };
}

export function listWorkflows(): WorkflowDefinition[] {
  try {
    const raw = localStorage.getItem(WORKFLOWS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((w): w is WorkflowDefinition => Boolean(w && typeof w === 'object' && Array.isArray(w.steps)))
      .filter(
        (w) =>
          w.steps.length <= MAX_WORKFLOW_STEPS &&
          w.steps.every((s) => Boolean(s && typeof s === 'object' && hasOwnToolSpec((s as { toolId?: unknown }).toolId))),
      )
      .map(normalizeWorkflow)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch {
    return [];
  }
}

function writeWorkflows(items: WorkflowDefinition[]): void {
  try {
    localStorage.setItem(WORKFLOWS_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage errors
  }
}

export function getWorkflow(id: string): WorkflowDefinition | null {
  return listWorkflows().find((w) => w.id === id) ?? null;
}

export function saveWorkflow(wf: WorkflowDefinition): WorkflowDefinition {
  const now = new Date().toISOString();
  const normalized = normalizeWorkflow({
    ...wf,
    updatedAt: now,
    createdAt: wf.createdAt || now,
  });
  const current = listWorkflows();
  const idx = current.findIndex((item) => item.id === normalized.id);
  if (idx >= 0) {
    current[idx] = normalized;
  } else {
    current.unshift(normalized);
  }
  writeWorkflows(current);
  return normalized;
}

export function deleteWorkflow(id: string): WorkflowDefinition[] {
  const next = listWorkflows().filter((w) => w.id !== id);
  writeWorkflows(next);
  return next;
}

export function duplicateWorkflow(id: string): WorkflowDefinition | null {
  const src = getWorkflow(id);
  if (!src) return null;
  const copy = createNewWorkflow(`${src.name} (Copy)`);
  copy.description = src.description;
  copy.steps = src.steps.map((s) =>
    createWorkflowStep(s.toolId, { params: { ...s.params }, note: s.note }),
  );
  return saveWorkflow(copy);
}

export function serializeWorkflowFile(wf: WorkflowDefinition): string {
  const payload: WorkflowFilePayload = {
    format: 'ogun-workflow',
    version: 1,
    workflow: normalizeWorkflow(wf),
  };
  return JSON.stringify(payload, null, 2);
}

export function parseWorkflowFile(rawJson: string): WorkflowDefinition {
  if (typeof rawJson !== 'string' || rawJson.length > MAX_WORKFLOW_JSON_BYTES) {
    throw new Error('Invalid workflow file: exceeds maximum allowed size (512 KB).');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid workflow file: not valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid workflow file: expected JSON object.');
  }
  const obj = parsed as Partial<WorkflowFilePayload> & Partial<WorkflowDefinition>;
  const candidate =
    obj.format === 'ogun-workflow' && obj.workflow && typeof obj.workflow === 'object'
      ? obj.workflow
      : obj;

  if (obj.format && obj.format !== 'ogun-workflow') {
    throw new Error(`Unsupported workflow file format "${String(obj.format)}".`);
  }
  if (typeof candidate.name !== 'string' || !Array.isArray(candidate.steps)) {
    throw new Error('Invalid workflow file: missing workflow name or steps.');
  }
  if (candidate.steps.length > MAX_WORKFLOW_STEPS) {
    throw new Error(`Invalid workflow file: too many steps (max ${MAX_WORKFLOW_STEPS}).`);
  }

  for (const step of candidate.steps) {
    if (!step || typeof step !== 'object' || !hasOwnToolSpec((step as { toolId?: unknown }).toolId)) {
      throw new Error(
        `Unknown tool ID in workflow: "${String((step as { toolId?: unknown } | null)?.toolId ?? '')}".`,
      );
    }
  }

  const now = new Date().toISOString();
  return normalizeWorkflow({
    id: makeId('wf'),
    name: candidate.name,
    description: typeof candidate.description === 'string' ? candidate.description : '',
    version: 1,
    steps: candidate.steps.map((s) =>
      createWorkflowStep(s.toolId, { params: s.params, note: s.note }),
    ),
    createdAt: now,
    updatedAt: now,
  });
}

export function validateWorkflowChain(steps: WorkflowStep[]): WorkflowValidationResult {
  const edges: WorkflowEdgeValidation[] = [];
  let valid = true;

  for (let i = 0; i < steps.length - 1; i++) {
    const fromStep = steps[i];
    const toStep = steps[i + 1];
    const outPort = getPrimaryOutput(fromStep.toolId);
    const inPort = getPrimaryDataInput(toStep.toolId);
    const outputType = outPort?.type ?? 'none';
    const inputType = inPort?.type ?? 'none';

    let compatible = isDataTypeCompatible(outputType, inputType);
    let reason: string | undefined;

    if (!outPort || outputType === 'none') {
      compatible = false;
      reason = `${getToolById(fromStep.toolId).name} produces no output to chain.`;
    } else if (!inPort) {
      compatible = Boolean(inPort === undefined && false);
      reason = `${getToolById(toStep.toolId).name} does not accept data input from a previous step.`;
    } else if (!compatible) {
      reason = `${DATA_TYPE_LABELS[outputType]} output cannot feed ${DATA_TYPE_LABELS[inputType]} input of ${getToolById(toStep.toolId).name}.`;
    }

    if (!compatible) valid = false;
    edges.push({
      fromIndex: i,
      toIndex: i + 1,
      fromToolId: fromStep.toolId,
      toToolId: toStep.toolId,
      outputType,
      inputType,
      compatible,
      reason,
    });
  }

  return { valid, edges };
}

export function buildWorkflowDownloadFilename(name: string): string {
  const stem = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${stem || 'workflow'}.ogun-workflow.json`;
}

export const STARTER_WORKFLOW_TEMPLATES: Omit<WorkflowDefinition, 'createdAt' | 'updatedAt'>[] = [
  {
    id: 'tpl-id-redact-pdf',
    name: 'ID Redact → Compress → PDF',
    description:
      'Interactively redact sensitive fields and stamp a security watermark, compress to WebP, then bundle into a clean PDF.',
    version: 1,
    steps: [
      createWorkflowStep('img-obfuscate', {
        id: 'tpl-step-1',
        note: 'Redact sensitive ID regions and apply your watermark, then click Continue Workflow.',
      }),
      createWorkflowStep('img-compress', {
        id: 'tpl-step-2',
        params: { format: 'webp', quality: 80, maxWidth: 1600 },
      }),
      createWorkflowStep('pdf-from-images', {
        id: 'tpl-step-3',
        params: { fitPage: true },
      }),
    ],
  },
  {
    id: 'tpl-draw-favicon',
    name: 'Draw Icon → Favicon Pack',
    description:
      'Paint an icon interactively in Pixel Image Editor & Drawing, then generate a complete Favicon & PWA ZIP pack.',
    version: 1,
    steps: [
      createWorkflowStep('img-paint', {
        id: 'tpl-draw-1',
        note: 'Draw your icon on the canvas, then click Continue Workflow to generate your favicon bundle.',
      }),
      createWorkflowStep('design-favicon', {
        id: 'tpl-draw-2',
        params: { appName: 'ogun app' },
      }),
    ],
  },
  {
    id: 'tpl-photo-privacy-webp',
    name: 'Photo Privacy & Web Optimize',
    description:
      'Strip EXIF/GPS metadata, resize down to 1280px max width, and compress with WebP at 80% quality.',
    version: 1,
    steps: [
      createWorkflowStep('img-exif', { id: 'tpl-photo-1' }),
      createWorkflowStep('img-edit', {
        id: 'tpl-photo-2',
        params: {
          maxWidth: 1280,
          rotateDeg: '0',
          flipH: false,
          grayscale: false,
          brightness: 0,
          contrast: 0,
          watermark: '',
        },
      }),
      createWorkflowStep('img-compress', {
        id: 'tpl-photo-3',
        params: { format: 'webp', quality: 80, maxWidth: 0 },
      }),
    ],
  },
  {
    id: 'tpl-csv-json-base64',
    name: 'CSV → Formatted JSON → Base64',
    description:
      'Convert CSV rows to JSON, pretty-print the JSON, and encode the result as Base64.',
    version: 1,
    steps: [
      createWorkflowStep('doc-data-converter', {
        id: 'tpl-data-1',
        params: { from: 'csv', to: 'json' },
      }),
      createWorkflowStep('text-formatter', {
        id: 'tpl-data-2',
        params: { language: 'json', indent: 2, minify: false },
      }),
      createWorkflowStep('crypto-encode', {
        id: 'tpl-data-3',
        params: { direction: 'encode', format: 'base64' },
      }),
    ],
  },
];
