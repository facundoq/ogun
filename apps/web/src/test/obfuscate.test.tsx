import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../components/ui';
import ImgObfuscateTool from '../tools/img-obfuscate';
import { normalizeRect } from '../tools/img-obfuscate/obfuscateCanvas';

describe('ID & Image Obfuscator', () => {
  it('normalizes and clamps drag rectangles cleanly across any drag direction', () => {
    expect(normalizeRect(0.8, 0.7, 0.2, 0.3)).toEqual({
      x: 0.2,
      y: 0.3,
      w: expect.closeTo(0.6, 6),
      h: expect.closeTo(0.4, 6),
    });
    expect(normalizeRect(-0.5, 1.5, 0.5, 0.5)).toEqual({
      x: 0,
      y: 0.5,
      w: 0.5,
      h: 0.5,
    });
  });

  it('renders controls, watermark presets, redaction style options, and hides output canvas before upload', () => {
    render(
      <ThemeProvider>
        <MemoryRouter>
          <ImgObfuscateTool />
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'ID & Image Obfuscator' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Blur' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Pixelate' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Black Bar' })).toBeInTheDocument();

    // Output canvas should NOT appear before an image is uploaded
    expect(screen.queryByRole('img', { name: 'Interactive ID obfuscation canvas' })).not.toBeInTheDocument();

    // Watermark presets update the custom watermark text input
    fireEvent.click(screen.getByRole('button', { name: 'Bank / KYC' }));
    const wmInput = screen.getByRole('textbox', {
      name: 'Custom watermark text',
    }) as HTMLInputElement;
    expect(wmInput.value).toMatch(/^FOR BANK VERIFICATION ONLY/);
  });
});
