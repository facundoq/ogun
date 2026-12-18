import type { LoadedFile } from '../components/ui/FileDropzone';
import type { ToolDataType } from '../registry/toolSpecs';

export interface WorkflowStep {
  id: string;
  toolId: string;
  params: Record<string, string | number | boolean>;
  /** Optional custom instruction shown to the user when pausing on an interact step */
  note?: string;
}

export interface WorkflowDefinition {
  id: string;
  name: string;
  description: string;
  version: 1;
  steps: WorkflowStep[];
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowFilePayload {
  format: 'ogun-workflow';
  version: 1;
  workflow: WorkflowDefinition;
}

export type WorkflowArtifact =
  | {
      kind: 'text';
      dataType: ToolDataType;
      text: string;
      filename?: string;
      mimeType?: string;
    }
  | {
      kind: 'file';
      dataType: ToolDataType;
      file: LoadedFile;
    }
  | {
      kind: 'files';
      dataType: ToolDataType;
      files: LoadedFile[];
    }
  | {
      kind: 'none';
      dataType: 'none';
    };

export type WorkflowRunStatus =
  | 'idle'
  | 'running'
  | 'waiting-interaction'
  | 'completed'
  | 'error';

export interface WorkflowRunState {
  workflowId: string;
  workflowName: string;
  steps: WorkflowStep[];
  currentStepIndex: number;
  status: WorkflowRunStatus;
  initialInput: WorkflowArtifact;
  currentInput: WorkflowArtifact;
  stepOutputs: Record<number, WorkflowArtifact>;
  interactionPrompt?: string;
  errorMessage?: string;
}

export interface WorkflowEdgeValidation {
  fromIndex: number;
  toIndex: number;
  fromToolId: string;
  toToolId: string;
  outputType: ToolDataType;
  inputType: ToolDataType;
  compatible: boolean;
  reason?: string;
}

export interface WorkflowValidationResult {
  valid: boolean;
  edges: WorkflowEdgeValidation[];
}
