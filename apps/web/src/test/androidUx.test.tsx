import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SaveFeedbackToast, SmartDropHub, ThemeProvider } from '../components/ui';
import {
  clearSmartDropSnapshot,
  dispatchIncomingShare,
  notifyFileSaved,
  resetSaveNoticeForTests,
} from '../platform';

describe('Android Save Feedback & Incoming File Focus', () => {
  afterEach(() => {
    cleanup();
    clearSmartDropSnapshot();
    resetSaveNoticeForTests();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('displays SaveFeedbackToast with filename and location and dismisses cleanly', () => {
    vi.useFakeTimers();

    render(
      <ThemeProvider>
        <SaveFeedbackToast />
      </ThemeProvider>,
    );

    expect(screen.queryByRole('status')).toBeNull();

    act(() => {
      notifyFileSaved({ filename: 'signed-contract.pdf', location: 'Documents' }, 4000);
    });

    const toast = screen.getByRole('status');
    expect(toast).toHaveTextContent('Saved signed-contract.pdf');
    expect(toast).toHaveTextContent('Saved to Documents');

    fireEvent.click(screen.getByRole('button', { name: /Dismiss saved file notification/i }));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('scrolls and focuses the loaded-file suggestions panel when opened via Android share intent', () => {
    const scrollSpy = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollSpy;

    const rafSpy = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((cb: FrameRequestCallback) => {
        cb(0);
        return 1;
      });

    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/']}>
          <SmartDropHub />
        </MemoryRouter>
      </ThemeProvider>,
    );

    act(() => {
      dispatchIncomingShare({
        source: 'android-share',
        files: [
          {
            name: 'passport-scan.png',
            size: 16,
            type: 'image/png',
            bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
          },
        ],
      });
    });

    const resultsRegion = screen.getByLabelText('Loaded file and suggested tools');
    expect(resultsRegion).toHaveTextContent('File loaded — choose what to do');
    expect(scrollSpy).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(resultsRegion);

    rafSpy.mockRestore();
  });
});
