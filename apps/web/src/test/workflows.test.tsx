import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OpenWithToolMenu, ThemeProvider } from '../components/ui';
import { engines } from '../engines';
import WorkflowsPage from '../pages/WorkflowsPage';
import * as platform from '../platform';
import { clearPendingHandoff, consumePendingHandoff } from '../platform';
import { AI_MODEL_CATALOG } from '../platform/modelCache';
import { TOOL_REGISTRY } from '../registry/tools';
import {
  getCompatibleTargetTools,
  getDefaultParams,
  getInteractPort,
  getToolSpec,
  hasInteractInput,
  isDataTypeCompatible,
  TOOL_SPECS,
} from '../registry/toolSpecs';
import ImgObfuscateTool from '../tools/img-obfuscate';
import {
  advanceActiveWorkflow,
  buildWorkflowDownloadFilename,
  cancelWorkflowRun,
  completeInteractionStep,
  createNewWorkflow,
  createWorkflowStep,
  deleteWorkflow,
  duplicateWorkflow,
  executeAutoStep,
  getActiveWorkflowRun,
  getWorkflow,
  listWorkflows,
  parseWorkflowFile,
  saveWorkflow,
  serializeWorkflowFile,
  startWorkflowRun,
  validateWorkflowChain,
  WORKFLOWS_STORAGE_KEY,
} from '../workflows';

function LocationSpy({ onPath }: { onPath: (path: string, state: unknown) => void }) {
  const location = useLocation();
  onPath(location.pathname, location.state);
  return null;
}

describe('Workflows, Tool Specs & Open With Tool', () => {
  afterEach(() => {
    cleanup();
    cancelWorkflowRun();
    clearPendingHandoff();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  describe('TOOL_SPECS Registry Completeness', () => {
    it('declares structured inputs, outputs, and defaultable params for all 75 tools', () => {
      const registryIds = TOOL_REGISTRY.map((t) => t.id).sort();
      const specIds = Object.keys(TOOL_SPECS).sort();

      expect(registryIds).toHaveLength(76);
      expect(specIds).toEqual(registryIds);

      for (const tool of TOOL_REGISTRY) {
        const spec = getToolSpec(tool.id);
        expect(spec.toolId).toBe(tool.id);
        expect(Array.isArray(spec.inputs)).toBe(true);
        expect(Array.isArray(spec.outputs)).toBe(true);
        expect(Array.isArray(spec.params)).toBe(true);
        expect(spec.inputs.length).toBeGreaterThan(0);
        expect(spec.outputs.length).toBeGreaterThan(0);

        const defaults = getDefaultParams(tool.id);
        for (const p of spec.params) {
          expect(defaults[p.id]).toBe(p.defaultValue);
          if (p.type === 'select') {
            expect(p.options && p.options.length > 0).toBe(true);
          }
        }
      }
    });

    it('marks interactive tools with interact ports and instructions', () => {
      const interactiveToolIds = [
        'img-paint',
        'img-obfuscate',
        'pdf-viewer',
        'pdf-sign',
        'pdf-diff',
        'archive-extract',
        'gif-inspector',
        'calc-stats',
        'calc-pomodoro',
        'calc-clock',
      ];

      for (const id of interactiveToolIds) {
        const spec = getToolSpec(id);
        expect(spec.executionMode).toBe('interact');
        expect(hasInteractInput(id)).toBe(true);
        const port = getInteractPort(id);
        expect(port?.type).toBe('interact');
        expect(port?.instruction?.trim().length).toBeGreaterThan(10);
      }
    });
  });

  describe('Compatibility & Chain Validation', () => {
    it('computes compatible target tools for outputs while excluding source tool', () => {
      expect(isDataTypeCompatible('image', 'image')).toBe(true);
      expect(isDataTypeCompatible('image', 'file')).toBe(true);
      expect(isDataTypeCompatible('data', 'text')).toBe(true);
      expect(isDataTypeCompatible('text', 'pdf')).toBe(false);

      const imageTargets = getCompatibleTargetTools('image', 'img-obfuscate').map((t) => t.id);
      expect(imageTargets).toContain('img-compress');
      expect(imageTargets).toContain('img-convert');
      expect(imageTargets).toContain('pdf-from-images');
      expect(imageTargets).toContain('img-paint');
      expect(imageTargets).not.toContain('img-obfuscate');
    });

    it('validates multi-step chains and flags incompatible adjacent steps', () => {
      const validImageChain = validateWorkflowChain([
        createWorkflowStep('img-obfuscate'),
        createWorkflowStep('img-compress'),
        createWorkflowStep('pdf-from-images'),
      ]);
      expect(validImageChain.valid).toBe(true);
      expect(validImageChain.edges.every((e) => e.compatible)).toBe(true);

      const validTextChain = validateWorkflowChain([
        createWorkflowStep('doc-data-converter', { params: { from: 'csv', to: 'json' } }),
        createWorkflowStep('text-formatter', { params: { language: 'json' } }),
        createWorkflowStep('crypto-encode', { params: { direction: 'encode', format: 'base64' } }),
      ]);
      expect(validTextChain.valid).toBe(true);

      const mismatchedChain = validateWorkflowChain([
        createWorkflowStep('text-formatter'),
        createWorkflowStep('pdf-merge'),
      ]);
      expect(mismatchedChain.valid).toBe(false);
      expect(mismatchedChain.edges[0].compatible).toBe(false);
      expect(mismatchedChain.edges[0].reason).toMatch(/cannot feed/i);

      const noDataInputChain = validateWorkflowChain([
        createWorkflowStep('img-compress'),
        createWorkflowStep('crypto-id'),
      ]);
      expect(noDataInputChain.valid).toBe(false);
      expect(noDataInputChain.edges[0].compatible).toBe(false);
      expect(noDataInputChain.edges[0].reason).toMatch(/does not accept data input/i);
    });
  });

  describe('Workflow Storage & File Serialization', () => {
    it('performs localStorage CRUD operations cleanly', () => {
      expect(listWorkflows()).toEqual([]);

      const wf = createNewWorkflow('My Pipeline');
      wf.description = 'Test pipeline';
      wf.steps = [
        createWorkflowStep('img-obfuscate', { note: 'Mask card number' }),
        createWorkflowStep('img-compress', { params: { format: 'webp', quality: 75 } }),
      ];

      const saved = saveWorkflow(wf);
      expect(localStorage.getItem(WORKFLOWS_STORAGE_KEY)).toBeTruthy();
      expect(listWorkflows()).toHaveLength(1);
      expect(getWorkflow(saved.id)?.name).toBe('My Pipeline');

      const copy = duplicateWorkflow(saved.id);
      expect(copy).not.toBeNull();
      expect(copy?.name).toBe('My Pipeline (Copy)');
      expect(listWorkflows()).toHaveLength(2);

      const remaining = deleteWorkflow(saved.id);
      expect(remaining).toHaveLength(1);
      expect(getWorkflow(saved.id)).toBeNull();
    });

    it('serializes and parses .ogun-workflow.json files and rejects invalid payloads', () => {
      expect(buildWorkflowDownloadFilename('ID Redact -> PDF!')).toBe(
        'id-redact-pdf.ogun-workflow.json',
      );

      const wf = createNewWorkflow('Exportable');
      wf.description = 'Roundtrip description';
      wf.steps = [
        createWorkflowStep('img-obfuscate', { note: 'Draw redactions first' }),
        createWorkflowStep('pdf-from-images', { params: { fitPage: false } }),
      ];

      const raw = serializeWorkflowFile(wf);
      const parsed = parseWorkflowFile(raw);
      expect(parsed.name).toBe('Exportable');
      expect(parsed.description).toBe('Roundtrip description');
      expect(parsed.steps).toHaveLength(2);
      expect(parsed.steps[0].note).toBe('Draw redactions first');
      expect(parsed.steps[1].params.fitPage).toBe(false);

      expect(() => parseWorkflowFile('{broken')).toThrow(/not valid JSON/i);
      expect(() =>
        parseWorkflowFile(
          JSON.stringify({
            format: 'ogun-workflow',
            version: 1,
            workflow: {
              name: 'Bad',
              steps: [{ id: 's1', toolId: 'nonexistent-tool', params: {} }],
            },
          }),
        ),
      ).toThrow(/Unknown tool ID/i);
    });
  });

  describe('Workflow Runner & Interactive Pause/Resume', () => {
    it('executes multi-step automated workflows end-to-end', async () => {
      const caseSpy = vi.spyOn(engines.text, 'convertCase').mockResolvedValue('HELLO WORLD');
      const encodeSpy = vi.spyOn(engines.crypto, 'encodeBytes').mockResolvedValue('SEVMTE8gV09STEQ=');

      const wf = createNewWorkflow('Text Transform');
      wf.steps = [
        createWorkflowStep('text-case', { params: { style: 'upper' } }),
        createWorkflowStep('crypto-encode', { params: { direction: 'encode', format: 'base64' } }),
      ];

      startWorkflowRun(wf, { kind: 'text', dataType: 'text', text: 'hello world' });
      const finalState = await advanceActiveWorkflow();

      expect(caseSpy).toHaveBeenCalledWith('hello world', 'upper');
      expect(encodeSpy).toHaveBeenCalledTimes(1);
      expect(finalState?.status).toBe('completed');
      expect(finalState?.currentInput).toMatchObject({
        kind: 'text',
        dataType: 'text',
        text: 'SEVMTE8gV09STEQ=',
      });
    });

    it('pauses on interact steps, hands off input, and resumes when interaction completes', async () => {
      const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
      const imagesToPdfSpy = vi.spyOn(engines.pdf, 'imagesToPdf').mockResolvedValue({
        bytes: pdfBytes,
        mimeType: 'application/pdf',
        suggestedExt: 'pdf',
        stats: { pages: 1 },
      });

      const wf = createNewWorkflow('Redact Then PDF');
      wf.steps = [
        createWorkflowStep('img-obfuscate', { note: 'Mask sensitive text cleanly' }),
        createWorkflowStep('pdf-from-images', { params: { fitPage: true } }),
      ];

      const rawImg = {
        name: 'id-front.png',
        size: 4,
        type: 'image/png',
        bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
      };

      const navigatedPaths: string[] = [];
      startWorkflowRun(wf, { kind: 'file', dataType: 'image', file: rawImg });
      const paused = await advanceActiveWorkflow((path) => navigatedPaths.push(path));

      expect(navigatedPaths).toEqual(['/obfuscate']);
      expect(paused?.status).toBe('waiting-interaction');
      expect(paused?.interactionPrompt).toBe('Mask sensitive text cleanly');

      const handoff = consumePendingHandoff('img-obfuscate');
      expect(handoff?.source).toBe('workflow');
      expect(handoff?.files?.[0].name).toBe('id-front.png');

      // User completes interaction and submits obfuscated image
      const redactedBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2]);
      completeInteractionStep({
        kind: 'file',
        dataType: 'image',
        file: {
          name: 'id-front_obfuscated.png',
          size: redactedBytes.byteLength,
          type: 'image/png',
          bytes: redactedBytes,
        },
      });

      expect(getActiveWorkflowRun()?.status).toBe('running');
      const finished = await advanceActiveWorkflow();

      expect(finished?.errorMessage).toBeUndefined();
      expect(finished?.status).toBe('completed');
      expect(imagesToPdfSpy).toHaveBeenCalledTimes(1);
      expect(finished?.currentInput).toMatchObject({
        kind: 'file',
        dataType: 'pdf',
        file: {
          name: 'id-front_obfuscated.pdf',
          type: 'application/pdf',
        },
      });
    });
  });

  describe('UI Components & Pages', () => {
    it('OpenWithToolMenu returns null outside router, and hands off compatible outputs inside router', async () => {
      const { container, unmount } = render(
        <ThemeProvider>
          <OpenWithToolMenu
            sourceToolId="img-obfuscate"
            dataType="image"
            binary={{
              bytes: new Uint8Array([1, 2, 3]),
              filename: 'id_obfuscated.png',
              mimeType: 'image/png',
            }}
          />
        </ThemeProvider>,
      );
      expect(container.querySelector('button')).toBeNull();
      unmount();

      let latestPath = '';
      render(
        <ThemeProvider>
          <MemoryRouter initialEntries={['/img-obfuscate']}>
            <Routes>
              <Route
                path="*"
                element={
                  <>
                    <LocationSpy
                      onPath={(p) => {
                        latestPath = p;
                      }}
                    />
                    <OpenWithToolMenu
                      sourceToolId="img-obfuscate"
                      dataType="image"
                      binary={{
                        bytes: new Uint8Array([1, 2, 3]),
                        filename: 'id_obfuscated.png',
                        mimeType: 'image/png',
                      }}
                    />
                  </>
                }
              />
            </Routes>
          </MemoryRouter>
        </ThemeProvider>,
      );

      const trigger = screen.getByRole('button', { name: /Open with tool/i });
      fireEvent.click(trigger);

      const menu = screen.getByRole('menu', { name: /Compatible target tools/i });
      expect(within(menu).queryByText('ID & Image Obfuscator')).toBeNull();

      const compressItem = within(menu).getByRole('menuitem', { name: /Image Compressor/i });
      fireEvent.click(compressItem);

      await waitFor(() => {
        expect(latestPath).toBe('/image-compress');
      });
      const handoff = consumePendingHandoff('img-compress');
      expect(handoff?.source).toBe('tool-chain');
      expect(handoff?.files?.[0].name).toBe('id_obfuscated.png');

      // Now open menu again and click "Open in Workflows"
      fireEvent.click(screen.getByRole('button', { name: /Open with tool/i }));
      fireEvent.click(
        within(screen.getByRole('menu')).getByRole('menuitem', { name: /Open in Workflows/i }),
      );

      await waitFor(() => {
        expect(latestPath).toBe('/workflows');
      });
    });

    it('ToolShell renders workflow interaction banner only when waiting on that tool', async () => {
      // Without active workflow, no workflow banner renders
      const { rerender } = render(
        <ThemeProvider>
          <MemoryRouter initialEntries={['/img-obfuscate']}>
            <ImgObfuscateTool />
          </MemoryRouter>
        </ThemeProvider>,
      );
      expect(screen.queryByRole('region', { name: /Active workflow step/i })).toBeNull();

      // Pause an active workflow on img-obfuscate
      const wf = createNewWorkflow('ID Signoff Flow');
      wf.steps = [
        createWorkflowStep('img-obfuscate', { note: 'Blur the ID number then continue.' }),
        createWorkflowStep('img-compress'),
      ];
      await act(async () => {
        startWorkflowRun(wf, { kind: 'none', dataType: 'none' });
        await advanceActiveWorkflow();
      });

      rerender(
        <ThemeProvider>
          <MemoryRouter initialEntries={['/img-obfuscate']}>
            <ImgObfuscateTool />
          </MemoryRouter>
        </ThemeProvider>,
      );

      const banner = await screen.findByRole('region', { name: /Active workflow step/i });
      expect(banner).toHaveTextContent('Workflow Step 1/2');
      expect(banner).toHaveTextContent('ID Signoff Flow');
      expect(banner).toHaveTextContent('Blur the ID number then continue.');
      expect(within(banner).getByRole('button', { name: /Continue Workflow/i })).toBeInTheDocument();

      fireEvent.click(within(banner).getByRole('button', { name: /Cancel Workflow/i }));
      expect(getActiveWorkflowRun()).toBeNull();
    });

    it('WorkflowsPage displays templates, saves locally, adds steps, and downloads workflow JSON', async () => {
      const saveSpy = vi.spyOn(platform, 'saveFile').mockResolvedValue(undefined);

      render(
        <ThemeProvider>
          <MemoryRouter initialEntries={['/workflows']}>
            <WorkflowsPage />
          </MemoryRouter>
        </ThemeProvider>,
      );

      expect(screen.getByRole('heading', { name: 'Workflows' })).toBeInTheDocument();
      expect(screen.getByText('CSV → Formatted JSON → Base64')).toBeInTheDocument();

      // Load a starter template
      fireEvent.click(screen.getByRole('button', { name: /CSV → Formatted JSON → Base64/i }));
      const nameInput = screen.getByLabelText('Name') as HTMLInputElement;
      expect(nameInput.value).toBe('CSV → Formatted JSON → Base64');

      // Rename workflow and save to localStorage
      fireEvent.change(nameInput, { target: { value: 'Daily CSV Flow' } });
      fireEvent.click(screen.getByRole('button', { name: /Save Locally/i }));

      expect(listWorkflows()).toHaveLength(1);
      expect(listWorkflows()[0].name).toBe('Daily CSV Flow');

      // Open Add Step picker and append Hash & Checksum Generator
      fireEvent.click(screen.getByRole('button', { name: /Add Step/i }));
      const searchBox = screen.getByLabelText(/Search tools to add as workflow step/i);
      fireEvent.change(searchBox, { target: { value: 'Hash & Checksum' } });
      fireEvent.click(screen.getByRole('button', { name: /Hash & Checksum Generator/i }));

      // Download .ogun-workflow.json
      fireEvent.click(screen.getByRole('button', { name: /Download File/i }));
      await waitFor(() => {
        expect(saveSpy).toHaveBeenCalledTimes(1);
      });
      const [, filename, mimeType] = saveSpy.mock.calls[0];
      expect(filename).toBe('daily-csv-flow.ogun-workflow.json');
      expect(mimeType).toBe('application/json');
    });

    it('Workflow OCR passes self-hosted langPath and catalog avoids jsDelivr', async () => {
      const ocrModels = AI_MODEL_CATALOG.filter((m) => m.category === 'ocr');
      expect(ocrModels.length).toBe(5);
      for (const model of ocrModels) {
        expect(model.url).toMatch(/tesseract\/lang\/[a-z]+\.traineddata\.gz$/);
        expect(model.url).not.toContain('cdn.jsdelivr.net');
      }

      const terminateMock = vi.fn().mockResolvedValue(undefined);
      const recognizeMock = vi.fn().mockResolvedValue({ data: { text: 'LOCAL OCR' } });
      const createWorkerMock = vi.fn().mockResolvedValue({
        recognize: recognizeMock,
        terminate: terminateMock,
      });

      vi.doMock('tesseract.js', () => ({ createWorker: createWorkerMock }));
      try {
        const step = createWorkflowStep('ai-ocr', { params: { lang: 'eng' } });
        const result = await executeAutoStep(step, {
          kind: 'file',
          dataType: 'image',
          file: {
            name: 'scan.png',
            size: 4,
            type: 'image/png',
            bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
          },
        });

        expect(result.kind).toBe('text');
        expect(result.kind === 'text' ? result.text : '').toBe('LOCAL OCR');
        expect(createWorkerMock).toHaveBeenCalledTimes(1);
        const [, , opts] = createWorkerMock.mock.calls[0] as [
          string,
          number,
          { workerPath: string; corePath: string; langPath?: string; workerBlobURL: boolean },
        ];
        expect(opts.langPath).toBeDefined();
        expect(opts.langPath).toMatch(/\/tesseract\/lang$/);
        expect(opts.langPath).not.toContain('cdn.jsdelivr.net');
        expect(opts.workerPath).toMatch(/\/tesseract\/worker\.min\.js$/);
        expect(opts.corePath).toMatch(/\/tesseract\/$/);
        expect(opts.workerBlobURL).toBe(false);
        expect(terminateMock).toHaveBeenCalledTimes(1);
      } finally {
        vi.doUnmock('tesseract.js');
      }
    });

    it('Workflow AI background removal passes self-hosted publicPath and quantized CPU options', async () => {
      const removeBgMock = vi
        .fn()
        .mockResolvedValue({
          arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
        } as unknown as Blob);
      vi.doMock('@imgly/background-removal', () => ({ removeBackground: removeBgMock }));
      try {
        const step = createWorkflowStep('ai-bg-remove', { params: { mode: 'ai' } });
        const result = await executeAutoStep(step, {
          kind: 'file',
          dataType: 'image',
          file: {
            name: 'photo.png',
            size: 4,
            type: 'image/png',
            bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
          },
        });

        expect(result.kind).toBe('file');
        expect(removeBgMock).toHaveBeenCalledTimes(1);
        const [, opts] = removeBgMock.mock.calls[0] as [
          Blob,
          { publicPath?: string; model?: string; device?: string },
        ];
        expect(opts.publicPath).toBeDefined();
        expect(opts.publicPath).toMatch(/\/ai-bg\/$/);
        expect(opts.publicPath).not.toContain('staticimgly.com');
        expect(opts.model).toBe('isnet_quint8');
        expect(opts.device).toBe('cpu');
      } finally {
        vi.doUnmock('@imgly/background-removal');
      }
    });
  });
});
