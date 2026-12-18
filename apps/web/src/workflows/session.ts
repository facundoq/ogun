import { useEffect, useRef, useSyncExternalStore } from 'react';
import { setPendingHandoff } from '../platform/handoff';
import { getInteractPort, hasInteractInput } from '../registry/toolSpecs';
import { getToolById } from '../registry/tools';
import { artifactToHandoffPayload, executeAutoStep } from './runner';
import type { WorkflowArtifact, WorkflowDefinition, WorkflowRunState } from './types';

type WorkflowOutputProducer = () => Promise<WorkflowArtifact | null> | WorkflowArtifact | null;

let activeRun: WorkflowRunState | null = null;
let inFlightAdvance: Promise<WorkflowRunState | null> | null = null;
const listeners = new Set<() => void>();
const stepOutputProducers = new Map<string, WorkflowOutputProducer>();

function emit(): void {
  for (const l of listeners) l();
}

export function getActiveWorkflowRun(): WorkflowRunState | null {
  return activeRun;
}

export function subscribeActiveWorkflowRun(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useActiveWorkflowRun(): WorkflowRunState | null {
  return useSyncExternalStore(subscribeActiveWorkflowRun, getActiveWorkflowRun, () => null);
}

export function registerWorkflowStepOutput(
  toolId: string,
  producer: WorkflowOutputProducer | null,
): void {
  if (producer) {
    stepOutputProducers.set(toolId, producer);
  } else {
    stepOutputProducers.delete(toolId);
  }
}

export async function getRegisteredStepOutput(toolId: string): Promise<WorkflowArtifact | null> {
  const producer = stepOutputProducers.get(toolId);
  if (!producer) return null;
  return await producer();
}

/**
 * Registers the current tool's live/generated output so the active workflow bar can capture
 * it when the user finishes interacting and clicks "Continue Workflow".
 */
export function useWorkflowStepOutput(toolId: string, producer: WorkflowOutputProducer): void {
  const ref = useRef(producer);
  ref.current = producer;

  useEffect(() => {
    registerWorkflowStepOutput(toolId, () => ref.current());
    return () => {
      registerWorkflowStepOutput(toolId, null);
    };
  }, [toolId]);
}

export function startWorkflowRun(
  workflow: WorkflowDefinition,
  initialInput: WorkflowArtifact,
): WorkflowRunState {
  activeRun = {
    workflowId: workflow.id,
    workflowName: workflow.name,
    steps: workflow.steps.map((s) => ({ ...s, params: { ...s.params } })),
    currentStepIndex: 0,
    status: workflow.steps.length === 0 ? 'completed' : 'running',
    initialInput,
    currentInput: initialInput,
    stepOutputs: {},
  };
  emit();
  return activeRun;
}

export async function advanceActiveWorkflow(
  onNeedInteract?: (toolPath: string) => void,
): Promise<WorkflowRunState | null> {
  if (!activeRun) return null;
  if (activeRun.status !== 'running') return activeRun;
  if (inFlightAdvance) return inFlightAdvance;

  let settled = false;
  let runPromise: Promise<WorkflowRunState | null> | null = null;
  runPromise = (async (): Promise<WorkflowRunState | null> => {
    try {
      while (activeRun && activeRun.currentStepIndex < activeRun.steps.length) {
        const idx: number = activeRun.currentStepIndex;
        const step = activeRun.steps[idx];

        if (hasInteractInput(step.toolId)) {
          const interactPort = getInteractPort(step.toolId);
          const prompt =
            step.note?.trim() ||
            interactPort?.instruction ||
            'Complete your edits in this tool, then click Continue Workflow.';
          const handoffPayload = artifactToHandoffPayload(activeRun.currentInput);
          setPendingHandoff({
            targetToolId: step.toolId,
            ...handoffPayload,
            source: 'workflow',
          });
          activeRun = {
            ...activeRun,
            status: 'waiting-interaction',
            interactionPrompt: prompt,
          };
          emit();
          onNeedInteract?.(getToolById(step.toolId).path);
          return activeRun;
        }

        const output = await executeAutoStep(step, activeRun.currentInput);
        if (!activeRun) return null;
        activeRun = {
          ...activeRun,
          stepOutputs: {
            ...activeRun.stepOutputs,
            [idx]: output,
          },
          currentInput: output,
          currentStepIndex: idx + 1,
        };
        emit();
      }

      if (activeRun && activeRun.currentStepIndex >= activeRun.steps.length) {
        activeRun = {
          ...activeRun,
          status: 'completed',
          interactionPrompt: undefined,
        };
        emit();
      }
      return activeRun;
    } catch (err) {
      if (activeRun) {
        activeRun = {
          ...activeRun,
          status: 'error',
          errorMessage: err instanceof Error ? err.message : String(err),
        };
        emit();
      }
      return activeRun;
    } finally {
      settled = true;
      if (inFlightAdvance === runPromise) {
        inFlightAdvance = null;
      }
    }
  })();

  if (!settled) {
    inFlightAdvance = runPromise;
  }

  return runPromise;
}

export function completeInteractionStep(output: WorkflowArtifact): WorkflowRunState | null {
  if (!activeRun || activeRun.status !== 'waiting-interaction') return activeRun;
  const idx = activeRun.currentStepIndex;
  const nextIndex = idx + 1;
  activeRun = {
    ...activeRun,
    stepOutputs: {
      ...activeRun.stepOutputs,
      [idx]: output,
    },
    currentInput: output,
    currentStepIndex: nextIndex,
    interactionPrompt: undefined,
    errorMessage: undefined,
    status: nextIndex >= activeRun.steps.length ? 'completed' : 'running',
  };
  emit();
  return activeRun;
}

export function cancelWorkflowRun(): void {
  activeRun = null;
  inFlightAdvance = null;
  emit();
}
