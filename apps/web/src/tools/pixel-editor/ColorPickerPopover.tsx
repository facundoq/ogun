import { ArrowLeftRight, RotateCcw, X } from 'lucide-react';
import { useState } from 'react';
import { HexColorPicker } from 'react-colorful';
import { useTranslation } from 'react-i18next';
import { SWATCH_PALETTE } from './types';

interface ColorPickerPopoverProps {
  fgColor: string;
  bgColor: string;
  activeSlot: 'fg' | 'bg';
  onChangeSlot: (slot: 'fg' | 'bg') => void;
  onChangeFg: (hex: string) => void;
  onChangeBg: (hex: string) => void;
  onSwap: () => void;
  onReset: () => void;
  onClose: () => void;
}

export function ColorPickerPopover({
  fgColor,
  bgColor,
  activeSlot,
  onChangeSlot,
  onChangeFg,
  onChangeBg,
  onSwap,
  onReset,
  onClose,
}: ColorPickerPopoverProps) {
  const { t } = useTranslation('tools-image');
  const current = activeSlot === 'fg' ? fgColor : bgColor;
  const setCurrent = activeSlot === 'fg' ? onChangeFg : onChangeBg;
  const [hexDraft, setHexDraft] = useState(current.toUpperCase());

  const applyHex = (raw: string) => {
    setHexDraft(raw);
    const cleaned = raw.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(cleaned)) {
      setCurrent(cleaned.toUpperCase());
    }
  };

  const handlePickerChange = (next: string) => {
    const upper = next.toUpperCase();
    setCurrent(upper);
    setHexDraft(upper);
  };

  return (
    <div
      role="dialog"
      aria-label={t('pixelEditor.colorPicker.dialogAria')}
      className="w-64 rounded-2xl border border-border-strong bg-surface-card p-3.5 shadow-xl"
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-border-default bg-surface-subtle p-0.5 text-xs">
          <button
            type="button"
            onClick={() => {
              onChangeSlot('fg');
              setHexDraft(fgColor.toUpperCase());
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
              activeSlot === 'fg'
                ? 'bg-surface-card text-text-primary shadow-xs'
                : 'text-text-muted hover:text-text-primary'
            }`}
          >
            <span
              className="h-3 w-3 rounded-xs border border-border-strong"
              style={{ backgroundColor: fgColor }}
            />
            {t('pixelEditor.colorPicker.primary')}
          </button>
          <button
            type="button"
            onClick={() => {
              onChangeSlot('bg');
              setHexDraft(bgColor.toUpperCase());
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
              activeSlot === 'bg'
                ? 'bg-surface-card text-text-primary shadow-xs'
                : 'text-text-muted hover:text-text-primary'
            }`}
          >
            <span
              className="h-3 w-3 rounded-xs border border-border-strong"
              style={{ backgroundColor: bgColor }}
            />
            {t('pixelEditor.colorPicker.secondary')}
          </button>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('pixelEditor.colorPicker.closeAria')}
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-text-primary"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mb-3 [&_.react-colorful]:w-full [&_.react-colorful]:h-40">
        <HexColorPicker color={current} onChange={handlePickerChange} />
      </div>

      <div className="mb-3 flex items-center gap-1.5">
        <label className="sr-only" htmlFor="pixel-hex-input">
          {t('pixelEditor.colorPicker.hexLabel')}
        </label>
        <input
          id="pixel-hex-input"
          type="text"
          value={hexDraft}
          onChange={(e) => applyHex(e.target.value)}
          spellCheck={false}
          className="min-h-8 w-full rounded-lg border border-border-default bg-surface-subtle px-2.5 font-mono text-xs text-text-primary focus:border-accent focus:outline-none"
        />
        <button
          type="button"
          onClick={() => {
            onSwap();
            setHexDraft((activeSlot === 'fg' ? bgColor : fgColor).toUpperCase());
          }}
          title={t('pixelEditor.colorPicker.swapTitle')}
          aria-label={t('pixelEditor.colorPicker.swapAria')}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-text-muted hover:text-text-primary"
        >
          <ArrowLeftRight className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            onReset();
            setHexDraft(activeSlot === 'fg' ? '#000000' : '#FFFFFF');
          }}
          title={t('pixelEditor.colorPicker.resetTitle')}
          aria-label={t('pixelEditor.colorPicker.resetAria')}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-default bg-surface-subtle text-text-muted hover:text-text-primary"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-8 gap-1">
        {SWATCH_PALETTE.map((swatch) => (
          <button
            key={swatch}
            type="button"
            onClick={() => handlePickerChange(swatch)}
            aria-label={t('pixelEditor.colorPicker.selectColorAria', { hex: swatch })}
            title={swatch}
            className={`h-6 w-6 rounded-md border transition-transform hover:scale-110 ${
              current.toUpperCase() === swatch
                ? 'border-accent ring-2 ring-accent/50'
                : 'border-border-default'
            }`}
            style={{ backgroundColor: swatch }}
          />
        ))}
      </div>
    </div>
  );
}
