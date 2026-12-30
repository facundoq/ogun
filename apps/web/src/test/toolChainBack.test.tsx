import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useEffect, useState, type ComponentType } from 'react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../App';
import { GlobalAppBar, OpenWithToolMenu, ThemeProvider } from '../components/ui';
import { clearPendingHandoff, clearSmartDropSnapshot, useToolHandoff } from '../platform';
import { usePageSeo } from '../platform/seo';
import {
  computeNextChainStack,
  MAX_CHAIN_DEPTH,
  useIsToolActive,
  type ChainStackEntry,
} from '../platform/toolChain';
import { getToolById } from '../registry/tools';

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

describe('computeNextChainStack pure state transitions', () => {
  const paint = { id: 'img-paint', name: 'Pixel Editor' };
  const edit = { id: 'img-edit', name: 'Image Editor' };
  const convert = { id: 'img-convert', name: 'Image Convert & Compress' };

  it('pushes fresh tool, chains forward, pops on back, handles A->B->A, enforces depth cap, and clears on Home', () => {
    // Fresh tool
    let stack = computeNextChainStack([], { key: 'k1', pathname: '/paint', state: null }, paint, 0);
    expect(stack).toEqual([
      { key: 'k1', toolId: 'img-paint', pathname: '/paint', toolName: 'Pixel Editor', scrollY: 0 },
    ]);

    // 1-hop chain from paint to edit (records scrollY on paint)
    stack = computeNextChainStack(
      stack,
      { key: 'k2', pathname: '/image-edit', state: { ogunToolChain: true } },
      edit,
      240,
    );
    expect(stack).toHaveLength(2);
    expect(stack[0].scrollY).toBe(240);
    expect(stack[1]).toMatchObject({ key: 'k2', toolId: 'img-edit' });

    // Multi-hop chain to convert
    stack = computeNextChainStack(
      stack,
      { key: 'k3', pathname: '/image', state: { ogunToolChain: true } },
      convert,
      90,
    );
    expect(stack).toHaveLength(3);
    expect(stack[1].scrollY).toBe(90);

    // Same tool twice (A -> B -> C -> A with a new key) pushes a distinct entry
    stack = computeNextChainStack(
      stack,
      { key: 'k4', pathname: '/paint', state: { ogunToolChain: true } },
      paint,
      15,
    );
    expect(stack).toHaveLength(4);
    expect(stack[3]).toMatchObject({ key: 'k4', toolId: 'img-paint' });

    // Back to k2 pops k3 & k4, preserving k1 and k2 (including k1 scrollY)
    stack = computeNextChainStack(stack, { key: 'k2', pathname: '/image-edit', state: null }, edit);
    expect(stack).toHaveLength(2);
    expect(stack[0].scrollY).toBe(240);
    expect(stack[1].key).toBe('k2');

    // Direct non-chain navigation replaces the stack
    stack = computeNextChainStack(stack, { key: 'k9', pathname: '/image', state: null }, convert);
    expect(stack).toEqual([
      { key: 'k9', toolId: 'img-convert', pathname: '/image', toolName: 'Image Convert & Compress', scrollY: 0 },
    ]);

    // Depth cap keeps most recent MAX_CHAIN_DEPTH entries
    let deep: ChainStackEntry[] = computeNextChainStack(
      [],
      { key: 'd0', pathname: '/paint', state: null },
      paint,
    );
    for (let i = 1; i <= MAX_CHAIN_DEPTH + 2; i++) {
      deep = computeNextChainStack(
        deep,
        { key: `d${i}`, pathname: '/image', state: { ogunToolChain: true } },
        convert,
      );
    }
    expect(deep).toHaveLength(MAX_CHAIN_DEPTH);
    expect(deep[0].key).toBe('d3');
    expect(deep[deep.length - 1].key).toBe(`d${MAX_CHAIN_DEPTH + 2}`);

    // Returning to Home (matchedTool = null) clears the stack
    expect(computeNextChainStack(deep, { key: 'home', pathname: '/', state: null }, null)).toEqual(
      [],
    );
  });
});

const sharedShortcutSpy = vi.fn();

function MockToolA() {
  const isToolActive = useIsToolActive();
  const [note, setNote] = useState('initial-drawing');
  const [outputLabel, setOutputLabel] = useState('layer-1-rendered');
  usePageSeo({ title: 'Mock Paint — Ogun', description: 'Paint', path: '/paint' });

  useEffect(() => {
    if (!isToolActive) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'b') sharedShortcutSpy();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isToolActive]);

  return (
    <div>
      <GlobalAppBar showBack />
      <h1>Tool A Canvas</h1>
      <canvas data-testid="tool-a-canvas" width={120} height={80} />
      <input
        aria-label="Drawing note"
        value={note}
        onChange={(e) => {
          setNote(e.target.value);
          setOutputLabel(`edited:${e.target.value}`);
        }}
      />
      <div data-testid="tool-a-output">{outputLabel}</div>
      <OpenWithToolMenu
        sourceToolId="img-paint"
        dataType="image"
        binary={{ bytes: PNG_BYTES, filename: 'drawing.png', mimeType: 'image/png' }}
      />
    </div>
  );
}

function MockToolB() {
  const navigate = useNavigate();
  const [receivedFile, setReceivedFile] = useState<string>('none');
  const [quality, setQuality] = useState('80');
  usePageSeo({ title: 'Mock Edit — Ogun', description: 'Edit', path: '/image-edit' });

  useToolHandoff('img-edit', {
    onFiles: (files) => {
      if (files[0]) setReceivedFile(files[0].name);
    },
  });

  return (
    <div>
      <GlobalAppBar showBack />
      <h1>Tool B Edit</h1>
      <div data-testid="tool-b-received">{receivedFile}</div>
      <input
        aria-label="Edit quality"
        value={quality}
        onChange={(e) => setQuality(e.target.value)}
      />
      <button type="button" onClick={() => navigate(-1)}>
        History Back
      </button>
      <OpenWithToolMenu
        sourceToolId="img-edit"
        dataType="image"
        binary={{ bytes: PNG_BYTES, filename: 'edited.png', mimeType: 'image/png' }}
      />
    </div>
  );
}

function MockToolC() {
  const [receivedFile, setReceivedFile] = useState<string>('none');
  usePageSeo({ title: 'Mock Convert — Ogun', description: 'Convert', path: '/image' });

  useToolHandoff('img-convert', {
    onFiles: (files) => {
      if (files[0]) setReceivedFile(files[0].name);
    },
  });

  return (
    <div>
      <GlobalAppBar showBack />
      <h1>Tool C Convert</h1>
      <div data-testid="tool-c-received">{receivedFile}</div>
    </div>
  );
}

describe('Stateful Back navigation when chaining tools', () => {
  afterEach(() => {
    cleanup();
    clearPendingHandoff();
    clearSmartDropSnapshot();
    vi.restoreAllMocks();
  });

  it('preserves Tool A canvas, input, and output across Open With -> Back, guards hidden shortcuts, and restores title', async () => {
    sharedShortcutSpy.mockClear();
    const components: Record<string, ComponentType> = {
      'img-paint': MockToolA,
      'img-edit': MockToolB,
      'img-convert': MockToolC,
    };

    const paintTool = getToolById('img-paint');
    const editTool = getToolById('img-edit');
    const convertTool = getToolById('img-convert');

    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/paint']}>
          <AppRoutes toolComponents={components} />
        </MemoryRouter>
      </ThemeProvider>,
    );

    // Modify state in Tool A and record exact <canvas> node reference
    const canvasBefore = screen.getByTestId('tool-a-canvas');
    fireEvent.change(screen.getByLabelText('Drawing note'), { target: { value: 'sketch-v2' } });
    expect(screen.getByTestId('tool-a-output')).toHaveTextContent('edited:sketch-v2');
    await waitFor(() => expect(document.title).toBe('Mock Paint — Ogun'));

    // Shortcut fires while Tool A is active
    fireEvent.keyDown(window, { key: 'b' });
    expect(sharedShortcutSpy).toHaveBeenCalledTimes(1);

    // Chain Tool A -> Tool B via OpenWithToolMenu
    fireEvent.click(screen.getByRole('button', { name: 'Open with tool' }));
    const menuA = screen.getByRole('menu', { name: /Compatible target tools/i });
    fireEvent.click(within(menuA).getByText(editTool.name));

    await waitFor(() => {
      expect(screen.getByTestId('tool-b-received')).toHaveTextContent('drawing.png');
      expect(document.title).toBe('Mock Edit — Ogun');
    });

    // Tool A remains mounted (hidden) and its window shortcut must NOT fire while inactive
    const entryA = document.querySelector('[data-tool-chain-entry="img-paint"]') as HTMLElement;
    expect(entryA).toHaveAttribute('data-tool-chain-active', 'false');
    expect(entryA).toHaveAttribute('hidden');
    fireEvent.keyDown(window, { key: 'b' });
    expect(sharedShortcutSpy).toHaveBeenCalledTimes(1);

    // Back button targets previous tool instead of Home
    const backToABtn = screen.getByRole('button', { name: `Back to ${paintTool.name}` });
    fireEvent.click(backToABtn);

    await waitFor(() => {
      expect(document.querySelector('[data-tool-chain-entry="img-edit"]')).toBeNull();
      expect(document.title).toBe('Mock Paint — Ogun');
    });
    expect(screen.getByTestId('tool-a-canvas')).toBe(canvasBefore);
    expect(screen.getByLabelText('Drawing note')).toHaveValue('sketch-v2');
    expect(screen.getByTestId('tool-a-output')).toHaveTextContent('edited:sketch-v2');

    // Chain again A -> B -> C -> Back -> Back -> Home
    fireEvent.click(screen.getByRole('button', { name: 'Open with tool' }));
    fireEvent.click(
      within(screen.getByRole('menu', { name: /Compatible target tools/i })).getByText(
        editTool.name,
      ),
    );
    await waitFor(() => {
      expect(screen.getByTestId('tool-b-received')).toHaveTextContent('drawing.png');
    });
    fireEvent.change(screen.getByLabelText('Edit quality'), { target: { value: '55' } });

    const entryB = document.querySelector('[data-tool-chain-entry="img-edit"]') as HTMLElement;
    fireEvent.click(within(entryB).getByRole('button', { name: 'Open with tool' }));
    fireEvent.click(
      within(screen.getByRole('menu', { name: /Compatible target tools/i })).getByText(
        convertTool.name,
      ),
    );
    await waitFor(() => {
      expect(screen.getByTestId('tool-c-received')).toHaveTextContent('edited.png');
    });

    // Back C -> B preserves Tool B input and received file
    fireEvent.click(screen.getByRole('button', { name: `Back to ${editTool.name}` }));
    await waitFor(() => {
      expect(document.querySelector('[data-tool-chain-entry="img-convert"]')).toBeNull();
    });
    expect(screen.getByLabelText('Edit quality')).toHaveValue('55');
    expect(screen.getByTestId('tool-b-received')).toHaveTextContent('drawing.png');

    // Browser / Android history back (navigate(-1)) B -> A restores Tool A identically
    fireEvent.click(screen.getByRole('button', { name: 'History Back' }));
    await waitFor(() => {
      expect(document.querySelector('[data-tool-chain-entry="img-edit"]')).toBeNull();
    });
    expect(screen.getByTestId('tool-a-canvas')).toBe(canvasBefore);
    expect(screen.getByLabelText('Drawing note')).toHaveValue('sketch-v2');
    expect(screen.getByTestId('tool-a-output')).toHaveTextContent('edited:sketch-v2');

    // Top-level tool now shows standard Home link
    expect(screen.getByRole('link', { name: 'Back to all tools' })).toHaveAttribute('href', '/');
  });
});
