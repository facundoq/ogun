import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileUp,
  Hand,
  Play,
  Plus,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Workflow,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  getLocalizedCategoryLabel,
  getLocalizedToolName,
} from '../i18n';
import {
  ActionBar,
  AppFooter,
  BatchInputList,
  ErrorBanner,
  FileDropzone,
  GlobalAppBar,
  OgunLoader,
  OptionGroup,
  ResultStatBar,
  SegmentedControl,
  SliderField,
  ToggleField,
  ToolIcon,
  type LoadedFile,
} from '../components/ui';
import { formatBytes, saveFile } from '../platform';
import { usePageSeo } from '../platform/seo';
import {
  DATA_TYPE_LABELS,
  getDefaultParams,
  getInteractPort,
  getPrimaryDataInput,
  getPrimaryOutput,
  getToolSpec,
  hasInteractInput,
  isDataTypeCompatible,
  type ToolDataType,
  type ToolParamSpec,
} from '../registry/toolSpecs';
import { CATEGORY_LABELS, getToolById, TOOL_REGISTRY } from '../registry/tools';
import {
  advanceActiveWorkflow,
  buildWorkflowDownloadFilename,
  cancelWorkflowRun,
  createNewWorkflow,
  createWorkflowStep,
  deleteWorkflow,
  duplicateWorkflow,
  listWorkflows,
  parseWorkflowFile,
  saveWorkflow,
  serializeWorkflowFile,
  STARTER_WORKFLOW_TEMPLATES,
  startWorkflowRun,
  useActiveWorkflowRun,
  validateWorkflowChain,
  type WorkflowArtifact,
  type WorkflowDefinition,
} from '../workflows';

interface WorkflowDraftLocationState {
  draftSourceToolId?: string;
  draftDataType?: ToolDataType;
  draftInput?: WorkflowArtifact | null;
}

function getAcceptForDataType(type: ToolDataType | undefined): string {
  switch (type) {
    case 'image':
      return 'image/*,.png,.jpg,.jpeg,.webp,.gif,.bmp,.heic,.heif,.avif,.jxl';
    case 'gif':
      return 'image/gif,.gif';
    case 'pdf':
      return 'application/pdf,.pdf';
    case 'archive':
      return '.zip,.tar,.tgz,.tar.gz,application/zip,application/x-tar,application/gzip';
    case 'video':
      return 'video/*,.mp4,.webm,.mov,.mkv,.avi,.gif';
    case 'audio':
      return 'audio/*,.mp3,.wav,.ogg,.m4a,.flac,.aac,.opus';
    case 'document':
      return '.md,.markdown,.html,.htm,.txt,.csv,.json,.yaml,.yml,.xml,.toml';
    case 'data':
      return '.csv,.json,.yaml,.yml,.xml,.toml,.txt';
    case 'text':
      return '.txt,.md,.json,.csv,.yaml,.yml,.xml,.html';
    default:
      return '*/*';
  }
}

function StepParamControl({
  stepId,
  toolName,
  param,
  value,
  onChange,
}: {
  stepId: string;
  toolName: string;
  param: ToolParamSpec;
  value: string | number | boolean;
  onChange: (next: string | number | boolean) => void;
}) {
  if (param.type === 'boolean') {
    return (
      <ToggleField
        label={param.label}
        description={param.description}
        checked={Boolean(value)}
        onChange={(checked) => onChange(checked)}
      />
    );
  }

  if (param.type === 'number') {
    const numVal = typeof value === 'number' ? value : Number(value) || 0;
    const defVal = typeof param.defaultValue === 'number' ? param.defaultValue : numVal;
    if (param.min !== undefined && param.max !== undefined) {
      return (
        <SliderField
          label={param.label}
          value={numVal}
          min={param.min}
          max={param.max}
          step={param.step ?? 1}
          defaultValue={defVal}
          unit={param.unit ?? ''}
          onChange={(v) => onChange(v)}
        />
      );
    }
    const inputId = `${stepId}-${param.id}`;
    return (
      <div className="flex flex-col gap-1">
        <label htmlFor={inputId} className="text-xs font-medium text-text-primary">
          {param.label}
        </label>
        <input
          id={inputId}
          type="number"
          value={numVal}
          step={param.step ?? 1}
          onChange={(e) => onChange(Number(e.target.value))}
          className="min-h-10 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
        />
      </div>
    );
  }

  if (param.type === 'select' && param.options && param.options.length > 0) {
    const strVal = String(value);
    if (param.options.length <= 3) {
      return (
        <SegmentedControl
          label={param.label}
          options={param.options}
          value={strVal}
          onChange={(next) => onChange(next)}
        />
      );
    }
    const selectId = `${stepId}-${param.id}`;
    return (
      <div className="flex flex-col gap-1">
        <label htmlFor={selectId} className="text-xs font-medium text-text-primary">
          {param.label}
        </label>
        <select
          id={selectId}
          aria-label={`${toolName} ${param.label}`}
          value={strVal}
          onChange={(e) => onChange(e.target.value)}
          className="min-h-10 rounded-xl border border-border-default bg-surface-subtle px-3 text-xs font-medium text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
        >
          {param.options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
    );
  }

  if (param.type === 'color') {
    const strVal = String(value || '#000000');
    const colorId = `${stepId}-${param.id}`;
    return (
      <div className="flex flex-col gap-1">
        <label htmlFor={colorId} className="text-xs font-medium text-text-primary">
          {param.label}
        </label>
        <div className="flex items-center gap-2">
          <input
            id={colorId}
            type="color"
            value={/^#[0-9a-fA-F]{6}$/.test(strVal) ? strVal : '#000000'}
            onChange={(e) => onChange(e.target.value)}
            className="h-9 w-12 cursor-pointer rounded-lg border border-border-default bg-surface-card p-0.5"
          />
          <input
            type="text"
            aria-label={`${param.label} hex`}
            value={strVal}
            onChange={(e) => onChange(e.target.value)}
            className="min-h-9 flex-1 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
          />
        </div>
      </div>
    );
  }

  const inputId = `${stepId}-${param.id}`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={inputId} className="text-xs font-medium text-text-primary">
        {param.label}
      </label>
      <input
        id={inputId}
        type="text"
        value={String(value ?? '')}
        placeholder={param.placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-10 rounded-xl border border-border-default bg-surface-subtle px-3 text-xs text-text-primary placeholder:text-text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
      />
    </div>
  );
}

export default function WorkflowsPage() {
  const { t } = useTranslation(['pages', 'workflows', 'registry']);
  usePageSeo({
    title: 'Workflows — Ogun Tools',
    description:
      'Chain Ogun Tools utilities into repeatable local workflows, pause on interactive tools like drawing or ID redaction, and save or export .ogun-workflow.json files.',
    path: '/workflows',
    keywords: ['ogun tools', 'ogun', 'workflows', 'automation', 'chaining', 'offline', 'local-first'],
  });

  const location = useLocation();
  const navigate = useNavigate();
  const activeRun = useActiveWorkflowRun();
  const advancingRef = useRef(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const [savedWorkflows, setSavedWorkflows] = useState<WorkflowDefinition[]>(() => listWorkflows());
  const [draft, setDraft] = useState<WorkflowDefinition>(() => {
    const existing = listWorkflows();
    if (existing[0]) {
      return existing[0];
    }
    const tpl = STARTER_WORKFLOW_TEMPLATES[0];
    const now = new Date().toISOString();
    return {
      ...createNewWorkflow(tpl.name),
      description: tpl.description,
      steps: tpl.steps.map((s) =>
        createWorkflowStep(s.toolId, { params: { ...s.params }, note: s.note }),
      ),
      createdAt: now,
      updatedAt: now,
    };
  });

  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [dirty, setDirty] = useState(false);

  // Add-step tool picker state
  const [pickerOpen, setPickerOpen] = useState(false);
  const [toolSearch, setToolSearch] = useState('');
  const [compatibleOnly, setCompatibleOnly] = useState(true);
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});

  // Initial workflow run input state
  const [initialText, setInitialText] = useState('');
  const [initialFiles, setInitialFiles] = useState<LoadedFile[]>([]);
  const [seededLabel, setSeededLabel] = useState<string | null>(null);

  // Apply router state draft when navigated via OpenWithToolMenu -> "Open in Workflows"
  const appliedStateKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const state = location.state as WorkflowDraftLocationState | null;
    if (!state || (!state.draftSourceToolId && !state.draftInput)) return;
    if (appliedStateKeyRef.current === location.key) return;
    appliedStateKeyRef.current = location.key;

    const sourceTool = state.draftSourceToolId ? getToolById(state.draftSourceToolId) : null;
    const nextDraft = createNewWorkflow(
      sourceTool ? `From ${sourceTool.name}` : 'Chained Workflow',
    );
    nextDraft.description = sourceTool
      ? `Workflow seeded with output from ${sourceTool.name}. Add steps below to process it.`
      : 'Workflow seeded with your output.';
    setDraft(nextDraft);
    setDirty(true);
    setPickerOpen(true);

    if (state.draftInput?.kind === 'text') {
      setInitialText(state.draftInput.text);
      setInitialFiles([]);
      setSeededLabel(
        sourceTool ? `Loaded text output from ${sourceTool.name}` : 'Loaded text output',
      );
    } else if (state.draftInput?.kind === 'file') {
      setInitialFiles([state.draftInput.file]);
      setInitialText('');
      setSeededLabel(
        `Loaded ${state.draftInput.file.name} (${formatBytes(state.draftInput.file.size)})`,
      );
    } else if (state.draftInput?.kind === 'files' && state.draftInput.files.length > 0) {
      setInitialFiles(state.draftInput.files);
      setInitialText('');
      setSeededLabel(`Loaded ${state.draftInput.files.length} files`);
    }
  }, [location.key, location.state]);

  // Auto-advance when returning to /workflows with an active running workflow
  useEffect(() => {
    if (activeRun?.status !== 'running' || advancingRef.current) return;
    advancingRef.current = true;
    void advanceActiveWorkflow((toolPath) => navigate(toolPath)).finally(() => {
      advancingRef.current = false;
    });
  }, [activeRun?.status, activeRun?.currentStepIndex, navigate]);

  const flashStatus = (msg: string) => {
    setStatusNote(msg);
    setTimeout(() => {
      setStatusNote((cur) => (cur === msg ? null : cur));
    }, 2800);
  };

  const validation = useMemo(() => validateWorkflowChain(draft.steps), [draft.steps]);

  const firstStep = draft.steps[0];
  const firstStepInput = firstStep ? getPrimaryDataInput(firstStep.toolId) : undefined;
  const firstStepIsInteract = firstStep ? hasInteractInput(firstStep.toolId) : false;

  const lastStep = draft.steps[draft.steps.length - 1];
  const lastStepOutputType: ToolDataType | null = useMemo(() => {
    if (lastStep) {
      return getPrimaryOutput(lastStep.toolId)?.type ?? null;
    }
    const state = location.state as WorkflowDraftLocationState | null;
    return state?.draftDataType ?? null;
  }, [lastStep, location.state]);

  const pickerTools = useMemo(() => {
    const q = toolSearch.trim().toLowerCase();
    return TOOL_REGISTRY.filter((t) => {
      if (compatibleOnly && lastStepOutputType) {
        const inPort = getPrimaryDataInput(t.id);
        if (!inPort || !isDataTypeCompatible(lastStepOutputType, inPort.type)) {
          return false;
        }
      }
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q)
      );
    });
  }, [compatibleOnly, lastStepOutputType, toolSearch]);

  const isSaved = useMemo(
    () => savedWorkflows.some((w) => w.id === draft.id),
    [savedWorkflows, draft.id],
  );

  // Build object URL preview if final run output is an image
  const finalOutput = activeRun?.status === 'completed' ? activeRun.currentInput : null;
  const finalImageUrl = useMemo(() => {
    if (
      finalOutput?.kind === 'file' &&
      finalOutput.file.type.startsWith('image/') &&
      typeof URL.createObjectURL === 'function'
    ) {
      const copy = new Uint8Array(finalOutput.file.bytes);
      return URL.createObjectURL(new Blob([copy], { type: finalOutput.file.type }));
    }
    return null;
  }, [finalOutput]);

  useEffect(() => {
    return () => {
      if (finalImageUrl && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(finalImageUrl);
      }
    };
  }, [finalImageUrl]);

  const updateDraft = (updater: (prev: WorkflowDefinition) => WorkflowDefinition) => {
    setDraft((prev) => updater(prev));
    setDirty(true);
  };

  const handleSave = () => {
    setError(null);
    const saved = saveWorkflow(draft);
    setDraft(saved);
    setSavedWorkflows(listWorkflows());
    setDirty(false);
    flashStatus(`Saved "${saved.name}" locally`);
  };

  const handleExportJson = async () => {
    setError(null);
    try {
      const json = serializeWorkflowFile(draft);
      const bytes = new TextEncoder().encode(json);
      await saveFile(bytes, buildWorkflowDownloadFilename(draft.name), 'application/json');
      flashStatus(`Downloaded ${buildWorkflowDownloadFilename(draft.name)}`);
    } catch (err) {
      setError(err);
    }
  };

  const handleImportFile = async (file: File) => {
    setError(null);
    try {
      const text = await file.text();
      const imported = parseWorkflowFile(text);
      const saved = saveWorkflow(imported);
      setSavedWorkflows(listWorkflows());
      setDraft(saved);
      setDirty(false);
      flashStatus(`Imported "${saved.name}"`);
    } catch (err) {
      setError(err);
    }
  };

  const handleLoadTemplate = (tplId: string) => {
    const tpl = STARTER_WORKFLOW_TEMPLATES.find((item) => item.id === tplId);
    if (!tpl) return;
    const tplName = t(`workflows:templates.${tpl.id}.name`, { defaultValue: tpl.name });
    const tplDesc = t(`workflows:templates.${tpl.id}.description`, {
      defaultValue: tpl.description,
    });
    const next = createNewWorkflow(tplName);
    next.description = tplDesc;
    next.steps = tpl.steps.map((s, idx) =>
      createWorkflowStep(s.toolId, {
        params: { ...s.params },
        note:
          idx === 0 && s.note
            ? t(`workflows:templates.${tpl.id}.step1Note`, { defaultValue: s.note })
            : s.note,
      }),
    );
    setDraft(next);
    setDirty(true);
    setError(null);
    flashStatus(t('workflows:loadedTemplate', { name: tplName }));
  };

  const handleAddStep = (toolId: string) => {
    const newStep = createWorkflowStep(toolId);
    updateDraft((prev) => ({
      ...prev,
      steps: [...prev.steps, newStep],
    }));
    setExpandedSteps((prev) => ({ ...prev, [newStep.id]: true }));
    setPickerOpen(false);
    setToolSearch('');
  };

  const handleMoveStep = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= draft.steps.length) return;
    updateDraft((prev) => {
      const next = [...prev.steps];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return { ...prev, steps: next };
    });
  };

  const handleRemoveStep = (index: number) => {
    updateDraft((prev) => ({
      ...prev,
      steps: prev.steps.filter((_, i) => i !== index),
    }));
  };

  const handleUpdateStepParam = (
    stepId: string,
    paramId: string,
    val: string | number | boolean,
  ) => {
    updateDraft((prev) => ({
      ...prev,
      steps: prev.steps.map((s) =>
        s.id === stepId ? { ...s, params: { ...s.params, [paramId]: val } } : s,
      ),
    }));
  };

  const handleUpdateStepNote = (stepId: string, note: string) => {
    updateDraft((prev) => ({
      ...prev,
      steps: prev.steps.map((s) => (s.id === stepId ? { ...s, note } : s)),
    }));
  };

  const buildInitialArtifact = (): WorkflowArtifact => {
    if (draft.steps.length === 0) return { kind: 'none', dataType: 'none' };
    if (!firstStepInput || firstStepInput.type === 'none') {
      return { kind: 'none', dataType: 'none' };
    }
    if (firstStepInput.type === 'text') {
      if (initialFiles.length > 0 && !initialText.trim()) {
        return { kind: 'file', dataType: 'text', file: initialFiles[0] };
      }
      if (!initialText && !firstStepInput.optional && !firstStepIsInteract) {
        throw new Error('Enter starting text before running this workflow.');
      }
      return { kind: 'text', dataType: 'text', text: initialText };
    }
    if (initialFiles.length === 0) {
      if (firstStepInput.optional || firstStepIsInteract) {
        return initialText.trim()
          ? { kind: 'text', dataType: 'text', text: initialText }
          : { kind: 'none', dataType: 'none' };
      }
      throw new Error(
        `Upload a ${DATA_TYPE_LABELS[firstStepInput.type]} file before running Step 1.`,
      );
    }
    if (firstStepInput.multiple || initialFiles.length > 1) {
      return { kind: 'files', dataType: firstStepInput.type, files: initialFiles };
    }
    return { kind: 'file', dataType: firstStepInput.type, file: initialFiles[0] };
  };

  const handleRunWorkflow = async () => {
    setError(null);
    if (draft.steps.length === 0) {
      setError('Add at least one step to run this workflow.');
      return;
    }
    let initialArtifact: WorkflowArtifact;
    try {
      initialArtifact = buildInitialArtifact();
    } catch (err) {
      setError(err);
      return;
    }

    advancingRef.current = true;
    try {
      startWorkflowRun(draft, initialArtifact);
      await advanceActiveWorkflow((toolPath) => navigate(toolPath));
    } finally {
      advancingRef.current = false;
    }
  };

  const lastStepToolId =
    activeRun && activeRun.steps.length > 0
      ? activeRun.steps[activeRun.steps.length - 1].toolId
      : undefined;

  return (
    <div className="min-h-dvh flex flex-col bg-surface-canvas text-text-primary">
      <GlobalAppBar showBack showLocalBadge />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6 sm:py-7 focus:outline-none"
      >
        {/* Header */}
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-accent/30 bg-accent-soft text-accent">
              <Workflow className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-text-primary">
                {t('workflows.title')}
              </h1>
              <p className="mt-0.5 text-sm text-text-muted">{t('workflows.subtitle')}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setDraft(createNewWorkflow('Custom Workflow'));
                setDirty(true);
                setPickerOpen(true);
                setError(null);
              }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border-default bg-surface-card px-3.5 text-xs font-semibold text-text-primary hover:border-accent"
            >
              <Plus className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>{t('workflows.newWorkflow')}</span>
            </button>

            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border-default bg-surface-card px-3.5 text-xs font-semibold text-text-primary hover:border-accent"
            >
              <FileUp className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>{t('workflows.importFile')}</span>
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept=".json,.ogun-workflow.json,application/json"
              className="hidden"
              aria-label={t('workflows.importAria')}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleImportFile(f);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        <ErrorBanner error={error} onDismiss={() => setError(null)} />

        {statusNote && (
          <div
            role="status"
            className="mb-4 flex items-center gap-2 rounded-xl border border-accent/30 bg-accent-soft/50 px-3.5 py-2 text-xs font-medium text-accent"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{statusNote}</span>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[270px_minmax(0,1fr)]">
          {/* Left Sidebar: Saved Workflows + Starter Templates */}
          <aside className="flex flex-col gap-5">
            <OptionGroup title={t('workflows.savedTitle', { count: savedWorkflows.length })}>
              {savedWorkflows.length === 0 ? (
                <p className="text-xs text-text-muted">
                  <Trans
                    ns="pages"
                    i18nKey="workflows.noSaved"
                    components={{ strong: <strong /> }}
                  />
                </p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {savedWorkflows.map((wf) => {
                    const selected = wf.id === draft.id;
                    return (
                      <li
                        key={wf.id}
                        className={`flex items-center justify-between gap-1.5 rounded-xl border p-2 transition-colors ${
                          selected
                            ? 'border-accent bg-accent-soft/40'
                            : 'border-border-default bg-surface-subtle/50 hover:border-border-strong'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setDraft(wf);
                            setDirty(false);
                            setError(null);
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p className="truncate text-xs font-semibold text-text-primary">
                            {wf.name}
                          </p>
                          <p className="text-[11px] text-text-muted">
                            {t('workflows:stepsCount', { count: wf.steps.length })}
                          </p>
                        </button>
                        <button
                          type="button"
                          aria-label={t('workflows:deleteWorkflowAria', { name: wf.name })}
                          onClick={() => {
                            const remaining = deleteWorkflow(wf.id);
                            setSavedWorkflows(remaining);
                            if (wf.id === draft.id) {
                              setDraft(
                                remaining[0] ??
                                  createNewWorkflow(t('workflows:customWorkflow')),
                              );
                              setDirty(false);
                            }
                          }}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-card hover:text-danger"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </OptionGroup>

            <OptionGroup
              title={t('workflows.starterTemplates')}
              description={t('workflows:templatesDesc')}
            >
              <div className="flex flex-col gap-2">
                {STARTER_WORKFLOW_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleLoadTemplate(tpl.id)}
                    className="flex flex-col gap-1 rounded-xl border border-border-default bg-surface-subtle/50 p-2.5 text-start transition-colors hover:border-accent hover:bg-surface-subtle"
                  >
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-text-primary">
                      <Sparkles className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                      <span className="truncate">
                        {t(`workflows:templates.${tpl.id}.name`, { defaultValue: tpl.name })}
                      </span>
                    </span>
                    <span className="text-[11px] leading-snug text-text-muted">
                      {t(`workflows:templates.${tpl.id}.description`, {
                        defaultValue: tpl.description,
                      })}
                    </span>
                  </button>
                ))}
              </div>
            </OptionGroup>
          </aside>

          {/* Right Main Builder & Runner */}
          <div className="flex flex-col gap-5">
            {/* Workflow Metadata & Persistence Bar */}
            <OptionGroup title={t('workflows.definitionTitle')}>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <label htmlFor="wf-name" className="text-xs font-medium text-text-primary">
                    {t('workflows:fields.name')}
                  </label>
                  <input
                    id="wf-name"
                    type="text"
                    value={draft.name}
                    onChange={(e) => updateDraft((prev) => ({ ...prev, name: e.target.value }))}
                    placeholder={t('workflows.namePlaceholder')}
                    className="min-h-10 rounded-xl border border-border-default bg-surface-subtle px-3 text-sm font-semibold text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="wf-desc" className="text-xs font-medium text-text-primary">
                    {t('workflows:fields.description')}
                  </label>
                  <input
                    id="wf-desc"
                    type="text"
                    value={draft.description}
                    onChange={(e) =>
                      updateDraft((prev) => ({ ...prev, description: e.target.value }))
                    }
                    placeholder={t('workflows.descPlaceholder')}
                    className="min-h-10 rounded-xl border border-border-default bg-surface-subtle px-3 text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full border border-border-default bg-surface-subtle px-2.5 py-0.5 font-medium text-text-muted">
                    {t('workflows:stepsCount', { count: draft.steps.length })}
                  </span>
                  {draft.steps.length > 1 && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium ${
                        validation.valid
                          ? 'bg-accent-soft text-accent'
                          : 'bg-danger/10 text-danger'
                      }`}
                    >
                      {validation.valid ? (
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {validation.valid ? t('workflows:chainValid') : t('workflows:chainMismatch')}
                      </span>
                    </span>
                  )}
                  {dirty && (
                    <span className="text-[11px] font-medium text-accent">
                      {t('workflows:unsavedEdits')}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSave}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-foreground hover:opacity-90"
                  >
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('workflows:saveLocally')}</span>
                  </button>
                  {isSaved && (
                    <button
                      type="button"
                      onClick={() => {
                        const copy = duplicateWorkflow(draft.id);
                        if (copy) {
                          setSavedWorkflows(listWorkflows());
                          setDraft(copy);
                          setDirty(false);
                          flashStatus(t('workflows:duplicatedAs', { name: copy.name }));
                        }
                      }}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border-default bg-surface-card px-3 text-xs font-medium text-text-primary hover:border-accent"
                    >
                      <Copy className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                      <span>{t('workflows:duplicate')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleExportJson()}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border-default bg-surface-card px-3.5 text-xs font-semibold text-text-primary hover:border-accent"
                  >
                    <Download className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                    <span>{t('workflows:downloadFile')}</span>
                  </button>
                </div>
              </div>
            </OptionGroup>

            {/* Pipeline Steps Builder */}
            <OptionGroup
              title={t('workflows.pipelineSteps')}
              description={t('workflows:pipelineDesc')}
            >
              {draft.steps.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border-default bg-surface-subtle/40 px-4 py-6 text-center">
                  <p className="text-sm font-medium text-text-primary">
                    {t('workflows:noStepsTitle')}
                  </p>
                  <p className="mt-1 text-xs text-text-muted">{t('workflows:noStepsDesc')}</p>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {draft.steps.map((step, index) => {
                    const tool = getToolById(step.toolId);
                    const localizedToolName = getLocalizedToolName(tool);
                    const spec = getToolSpec(step.toolId);
                    const inPort = getPrimaryDataInput(step.toolId);
                    const outPort = getPrimaryOutput(step.toolId);
                    const isInteract = hasInteractInput(step.toolId);
                    const interactPort = getInteractPort(step.toolId);
                    const defaultParams = getDefaultParams(step.toolId);
                    const visibleParams = spec.params.filter((p) => {
                      if (!p.visibleWhen) return true;
                      const current = step.params[p.visibleWhen.paramId] ?? defaultParams[p.visibleWhen.paramId];
                      return p.visibleWhen.values.includes(current);
                    });
                    const hasConfig = visibleParams.length > 0 || isInteract;
                    const isExpanded = expandedSteps[step.id] ?? true;
                    const edgeAfter = validation.edges[index];

                    return (
                      <div key={step.id} className="flex flex-col gap-2">
                        <div className="rounded-2xl border border-border-default bg-surface-subtle/50 p-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-foreground">
                                {index + 1}
                              </span>
                              <ToolIcon name={tool.icon} category={tool.category} size="sm" badge />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="truncate text-sm font-semibold text-text-primary">
                                    {localizedToolName}
                                  </span>
                                  {isInteract && (
                                    <span className="inline-flex items-center gap-1 rounded-full border border-accent/40 bg-accent-soft px-2 py-0.5 text-[10px] font-semibold text-accent">
                                      <Hand className="h-3 w-3" aria-hidden="true" />
                                      {t('workflows:interact')}
                                    </span>
                                  )}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-text-muted">
                                  <span>
                                    {t('workflows:portIn', {
                                      type: inPort
                                        ? DATA_TYPE_LABELS[inPort.type]
                                        : t('workflows:portNone'),
                                    })}
                                  </span>
                                  <ArrowRight className="h-3 w-3 rtl:rotate-180" aria-hidden="true" />
                                  <span>
                                    {t('workflows:portOut', {
                                      type: outPort
                                        ? DATA_TYPE_LABELS[outPort.type]
                                        : t('workflows:portNone'),
                                    })}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1">
                              {hasConfig && (
                                <button
                                  type="button"
                                  aria-expanded={isExpanded}
                                  onClick={() =>
                                    setExpandedSteps((prev) => ({
                                      ...prev,
                                      [step.id]: !isExpanded,
                                    }))
                                  }
                                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border-default bg-surface-card px-2.5 text-[11px] font-medium text-text-primary hover:border-accent"
                                >
                                  {isExpanded ? (
                                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                                  ) : (
                                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                                  )}
                                  <span>{t('workflows:options')}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={index === 0}
                                aria-label={t('workflows:moveUpAria', { step: index + 1 })}
                                onClick={() => handleMoveStep(index, -1)}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-default bg-surface-card text-text-muted hover:text-text-primary disabled:opacity-35"
                              >
                                <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                disabled={index === draft.steps.length - 1}
                                aria-label={t('workflows:moveDownAria', { step: index + 1 })}
                                onClick={() => handleMoveStep(index, 1)}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-default bg-surface-card text-text-muted hover:text-text-primary disabled:opacity-35"
                              >
                                <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                aria-label={t('workflows:removeStepAria', {
                                  step: index + 1,
                                  tool: localizedToolName,
                                })}
                                onClick={() => handleRemoveStep(index)}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-default bg-surface-card text-text-muted hover:border-danger hover:text-danger"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>

                          {hasConfig && isExpanded && (
                            <div className="mt-3 flex flex-col gap-3 border-t border-border-default/70 pt-3">
                              {isInteract && (
                                <div className="rounded-xl border border-accent/30 bg-surface-card p-3">
                                  <p className="text-xs font-medium text-text-primary">
                                    <Trans
                                      ns="workflows"
                                      i18nKey="interactHint"
                                      values={{ tool: localizedToolName }}
                                      components={{ strong: <strong /> }}
                                    />
                                  </p>
                                  {interactPort?.instruction && (
                                    <p className="mt-1 text-[11px] text-text-muted">
                                      {t('workflows:defaultPrompt', {
                                        prompt: interactPort.instruction,
                                      })}
                                    </p>
                                  )}
                                  <div className="mt-2 flex flex-col gap-1">
                                    <label
                                      htmlFor={`${step.id}-note`}
                                      className="text-[11px] font-medium text-text-muted"
                                    >
                                      {t('workflows:customPromptLabel')}
                                    </label>
                                    <input
                                      id={`${step.id}-note`}
                                      type="text"
                                      value={step.note ?? ''}
                                      placeholder={
                                        interactPort?.instruction ||
                                        t('workflows:instructionsPlaceholder')
                                      }
                                      onChange={(e) => handleUpdateStepNote(step.id, e.target.value)}
                                      className="min-h-9 rounded-lg border border-border-default bg-surface-subtle px-2.5 text-xs text-text-primary focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                                    />
                                  </div>
                                </div>
                              )}

                              {visibleParams.length > 0 && (
                                <div className="grid gap-3 sm:grid-cols-2">
                                  {visibleParams.map((param) => (
                                    <StepParamControl
                                      key={param.id}
                                      stepId={step.id}
                                      toolName={localizedToolName}
                                      param={param}
                                      value={step.params[param.id] ?? param.defaultValue}
                                      onChange={(val) =>
                                        handleUpdateStepParam(step.id, param.id, val)
                                      }
                                    />
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {edgeAfter && (
                          <div className="flex items-center gap-2 px-3 text-xs">
                            <ArrowDown
                              className={`h-3.5 w-3.5 shrink-0 ${
                                edgeAfter.compatible ? 'text-accent' : 'text-danger'
                              }`}
                              aria-hidden="true"
                            />
                            {edgeAfter.compatible ? (
                              <span className="text-[11px] text-text-muted">
                                {t('workflows:passesToStep', {
                                  type: DATA_TYPE_LABELS[edgeAfter.outputType],
                                  step: index + 2,
                                })}
                              </span>
                            ) : (
                              <span className="text-[11px] font-medium text-danger">
                                {edgeAfter.reason}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Add Step Picker */}
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setPickerOpen((o) => !o)}
                  aria-expanded={pickerOpen}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-dashed border-accent/60 bg-accent-soft/30 px-4 text-xs font-semibold text-accent hover:bg-accent-soft/60"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>{pickerOpen ? t('workflows:hideToolPicker') : t('workflows:addStep')}</span>
                </button>

                {pickerOpen && (
                  <div className="mt-3 rounded-2xl border border-border-default bg-surface-subtle/60 p-3.5">
                    <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="relative flex-1">
                        <Search
                          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
                          aria-hidden="true"
                        />
                        <input
                          type="search"
                          value={toolSearch}
                          onChange={(e) => setToolSearch(e.target.value)}
                          placeholder={t('workflows.searchToolsPlaceholder', {
                            count: TOOL_REGISTRY.length,
                          })}
                          aria-label={t('workflows.searchToolsAria')}
                          className="min-h-10 w-full rounded-xl border border-border-default bg-surface-card pl-9 pr-3 text-xs text-text-primary placeholder:text-text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
                        />
                      </div>

                      {lastStepOutputType && (
                        <button
                          type="button"
                          onClick={() => setCompatibleOnly((v) => !v)}
                          aria-pressed={compatibleOnly}
                          className={`inline-flex min-h-10 shrink-0 items-center rounded-xl border px-3 text-xs font-medium ${
                            compatibleOnly
                              ? 'border-accent bg-accent-soft text-accent'
                              : 'border-border-default bg-surface-card text-text-muted'
                          }`}
                        >
                          {compatibleOnly
                            ? t('workflows:compatibleWith', {
                                type: DATA_TYPE_LABELS[lastStepOutputType],
                              })
                            : t('workflows:showingAllTools')}
                        </button>
                      )}
                    </div>

                    {pickerTools.length === 0 ? (
                      <p className="py-4 text-center text-xs text-text-muted">
                        {t('workflows:noToolsFound')}
                      </p>
                    ) : (
                      <div className="grid max-h-64 gap-2 overflow-y-auto sm:grid-cols-2">
                        {pickerTools.map((tool) => {
                          const spec = getToolSpec(tool.id);
                          const isToolInteract = spec.executionMode === 'interact';
                          return (
                            <button
                              key={tool.id}
                              type="button"
                              onClick={() => handleAddStep(tool.id)}
                              className="flex items-center gap-2.5 rounded-xl border border-border-default bg-surface-card p-2.5 text-start transition-colors hover:border-accent"
                            >
                              <ToolIcon name={tool.icon} category={tool.category} size="sm" badge />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <span className="truncate text-xs font-semibold text-text-primary">
                                    {getLocalizedToolName(tool)}
                                  </span>
                                  {isToolInteract && (
                                    <Hand
                                      className="h-3 w-3 shrink-0 text-accent"
                                      aria-label={t('workflows:interactiveToolAria')}
                                    />
                                  )}
                                </div>
                                <span className="block truncate text-[11px] text-text-muted">
                                  {getLocalizedCategoryLabel(
                                    tool.category,
                                    CATEGORY_LABELS[tool.category],
                                  )}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </OptionGroup>

            {/* Run Panel */}
            <OptionGroup
              title={t('workflows.runTitle')}
              description={t('workflows.runDesc')}
            >
              {seededLabel && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-accent/30 bg-accent-soft/40 px-3 py-2 text-xs text-accent">
                  <span>{seededLabel}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSeededLabel(null);
                      setInitialFiles([]);
                      setInitialText('');
                    }}
                    className="font-semibold underline"
                  >
                    {t('workflows.clear')}
                  </button>
                </div>
              )}

              {draft.steps.length > 0 && firstStepInput && firstStepInput.type !== 'none' && (
                <>
                  {firstStepInput.type === 'text' ? (
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="wf-initial-text"
                        className="text-xs font-medium text-text-primary"
                      >
                        {t('workflows.startingText')}
                      </label>
                      <textarea
                        id="wf-initial-text"
                        rows={4}
                        value={initialText}
                        onChange={(e) => setInitialText(e.target.value)}
                        placeholder={t('workflows.enterTextPlaceholder', {
                          tool: getLocalizedToolName(getToolById(firstStep.toolId)),
                        })}
                        className="w-full rounded-xl border border-border-default bg-surface-subtle p-3 font-mono text-xs text-text-primary placeholder:text-text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
                      />
                    </div>
                  ) : (
                    <>
                      <FileDropzone
                        accept={getAcceptForDataType(firstStepInput.type)}
                        multiple={Boolean(firstStepInput.multiple)}
                        label={
                          firstStepInput.optional || firstStepIsInteract
                            ? t('workflows:dropOptional', {
                                type: DATA_TYPE_LABELS[firstStepInput.type],
                              })
                            : t('workflows:dropRequired', {
                                type: DATA_TYPE_LABELS[firstStepInput.type],
                                tool: getLocalizedToolName(getToolById(firstStep.toolId)),
                              })
                        }
                        file={initialFiles.length === 1 ? initialFiles[0] : null}
                        onFile={(f) => setInitialFiles([f])}
                        onFiles={(fs) => setInitialFiles(fs)}
                        onClear={() => setInitialFiles([])}
                      />
                      {firstStepInput.multiple && (
                        <BatchInputList
                          files={initialFiles}
                          onRemove={(idx) =>
                            setInitialFiles((prev) => prev.filter((_, i) => i !== idx))
                          }
                          onClearAll={() => setInitialFiles([])}
                        />
                      )}
                    </>
                  )}
                </>
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={draft.steps.length === 0 || activeRun?.status === 'running'}
                  onClick={() => void handleRunWorkflow()}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-accent-foreground hover:opacity-90 disabled:opacity-45"
                >
                  {activeRun?.status === 'running' ? (
                    <OgunLoader size="xs" />
                  ) : (
                    <Play className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>
                    {activeRun?.status === 'running'
                      ? t('workflows:runningWorkflow')
                      : t('workflows:runWorkflow')}
                  </span>
                </button>

                {activeRun && (
                  <button
                    type="button"
                    onClick={() => cancelWorkflowRun()}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border-default bg-surface-card px-4 text-xs font-semibold text-text-muted hover:text-text-primary"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('workflows:clearRun')}</span>
                  </button>
                )}
              </div>

              {/* Active / Completed Run Status */}
              {activeRun && (
                <div className="mt-2 flex flex-col gap-3 rounded-2xl border border-border-default bg-surface-subtle/50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                      {t('workflows:executionStatus', { name: activeRun.workflowName })}
                    </span>
                    <span className="rounded-full bg-surface-card px-2.5 py-0.5 font-mono text-[11px] font-semibold text-accent">
                      {activeRun.status}
                    </span>
                  </div>

                  <ol className="flex flex-wrap items-center gap-2 text-xs">
                    {activeRun.steps.map((s, idx) => {
                      const done = idx < activeRun.currentStepIndex || activeRun.status === 'completed';
                      const current = idx === activeRun.currentStepIndex && activeRun.status !== 'completed';
                      return (
                        <li
                          key={s.id}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${
                            done
                              ? 'border-accent/40 bg-accent-soft text-accent'
                              : current
                                ? 'border-accent bg-surface-card font-semibold text-text-primary'
                                : 'border-border-default bg-surface-card text-text-muted'
                          }`}
                        >
                          {done && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                          {current && activeRun.status === 'running' && <OgunLoader size="xs" />}
                          {current && activeRun.status === 'waiting-interaction' && (
                            <Hand className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                          )}
                          {current && activeRun.status === 'error' && (
                            <XCircle className="h-3.5 w-3.5 text-danger" aria-hidden="true" />
                          )}
                          <span>
                            {idx + 1}. {getLocalizedToolName(getToolById(s.toolId))}
                          </span>
                        </li>
                      );
                    })}
                  </ol>

                  {activeRun.status === 'waiting-interaction' && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/40 bg-accent-soft/40 p-3">
                      <div className="text-xs text-text-primary">
                        <p className="font-semibold">{t('workflows:pausedTitle')}</p>
                        <p className="mt-0.5 text-text-muted">{activeRun.interactionPrompt}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          navigate(getToolById(activeRun.steps[activeRun.currentStepIndex].toolId).path)
                        }
                        className="inline-flex min-h-9 items-center rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-foreground"
                      >
                        {t('workflows:goToTool')}
                      </button>
                    </div>
                  )}

                  {activeRun.status === 'error' && activeRun.errorMessage && (
                    <div className="rounded-xl border border-danger/40 bg-danger/10 p-3 text-xs text-danger">
                      {activeRun.errorMessage}
                    </div>
                  )}

                  {activeRun.status === 'completed' && finalOutput && (
                    <div className="flex flex-col gap-3 border-t border-border-default pt-3">
                      <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                        {t('workflows:finalOutput', {
                          type: DATA_TYPE_LABELS[finalOutput.dataType],
                        })}
                      </p>

                      {finalOutput.kind === 'text' && (
                        <>
                          <pre className="max-h-72 overflow-auto rounded-xl border border-border-default bg-surface-card p-3 font-mono text-xs text-text-primary whitespace-pre-wrap">
                            {finalOutput.text}
                          </pre>
                          <ActionBar
                            copyValue={finalOutput.text}
                            sourceToolId={lastStepToolId}
                            outputDataType={finalOutput.dataType}
                            binary={{
                              bytes: new TextEncoder().encode(finalOutput.text),
                              filename: finalOutput.filename || 'workflow-output.txt',
                              mimeType: finalOutput.mimeType || 'text/plain',
                            }}
                          />
                        </>
                      )}

                      {finalOutput.kind === 'file' && (
                        <>
                          {finalImageUrl && (
                            <div className="overflow-hidden rounded-xl border border-border-default bg-surface-card p-2">
                              <img
                                src={finalImageUrl}
                                alt={finalOutput.file.name}
                                className="mx-auto max-h-80 object-contain"
                              />
                            </div>
                          )}
                          <ResultStatBar
                            afterBytes={finalOutput.file.size}
                            items={[
                              {
                                label: t('workflows:statFile'),
                                value: finalOutput.file.name,
                                tone: 'success',
                              },
                              {
                                label: t('workflows:statType'),
                                value: DATA_TYPE_LABELS[finalOutput.dataType],
                              },
                            ]}
                          />
                          <ActionBar
                            sourceToolId={lastStepToolId}
                            outputDataType={finalOutput.dataType}
                            binary={{
                              bytes: finalOutput.file.bytes,
                              filename: finalOutput.file.name,
                              mimeType: finalOutput.file.type,
                            }}
                          />
                        </>
                      )}

                      {finalOutput.kind === 'files' && (
                        <ul className="flex flex-col gap-1.5">
                          {finalOutput.files.map((f, i) => (
                            <li
                              key={`${f.name}-${i}`}
                              className="flex items-center justify-between gap-2 rounded-xl border border-border-default bg-surface-card px-3 py-2 text-xs"
                            >
                              <span className="truncate font-mono font-medium text-text-primary">
                                {f.name} ({formatBytes(f.size)})
                              </span>
                              <button
                                type="button"
                                onClick={() => void saveFile(f.bytes, f.name, f.type)}
                                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border-default px-2.5 text-xs font-medium text-text-primary hover:border-accent"
                              >
                                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                                {t('workflows:download')}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}

                      {finalOutput.kind === 'none' && (
                        <p className="text-xs text-text-muted">
                          {t('workflows:completedNoOutput')}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </OptionGroup>
          </div>
        </div>
      </main>

      <AppFooter />
    </div>
  );
}
