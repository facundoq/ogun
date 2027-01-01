import { Pipette } from 'lucide-react';
import { useEffect, useState } from 'react';
import { HexColorPicker } from 'react-colorful';
import { useTranslation } from 'react-i18next';
import { CHROMA_PRESET_COLORS, hexToRgb, normalizeHexColor } from './chromaColor';

interface ChromaColorPickerProps {
  value: string;
  onChange: (hex: string) => void;
  canPickFromImage: boolean;
  pickingPixel: boolean;
  onTogglePickPixel: () => void;
  cornerColors?: string[];
}

export function ChromaColorPicker({
  value,
  onChange,
  canPickFromImage,
  pickingPixel,
  onTogglePickPixel,
  cornerColors = [],
}: ChromaColorPickerProps) {
  const { t } = useTranslation('tools-image');
  const safeHex = normalizeHexColor(value) ?? '#00FF00';
  const [hexDraft, setHexDraft] = useState(safeHex);
  const rgb = hexToRgb(safeHex);

  const getPresetLabel = (hex: string, fallback: string) => {
    switch (hex) {
      case '#00FF00':
        return t('aiBgRemove.presets.greenScreen');
      case '#00B140':
        return t('aiBgRemove.presets.studioGreen');
      case '#0047BB':
        return t('aiBgRemove.presets.blueScreen');
      case '#0000FF':
        return t('aiBgRemove.presets.pureBlue');
      case '#FFFFFF':
        return t('aiBgRemove.presets.white');
      case '#E5E7EB':
        return t('aiBgRemove.presets.lightGray');
      case '#000000':
        return t('aiBgRemove.presets.black');
      case '#FF00FF':
        return t('aiBgRemove.presets.magenta');
      default:
        return fallback;
    }
  };

  useEffect(() => {
    setHexDraft(value.toUpperCase());
  }, [value]);

  const handleHexChange = (raw: string) => {
    setHexDraft(raw);
    const normalized = normalizeHexColor(raw);
    if (normalized) {
      onChange(normalized);
    }
  };

  const handleHexBlur = () => {
    setHexDraft(value.toUpperCase());
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-text-secondary">
          {t('aiBgRemove.picker.keyColorLabel')}
        </span>
        {rgb && (
          <span className="font-mono text-[11px] tabular-nums text-text-muted">
            rgb({rgb[0]}, {rgb[1]}, {rgb[2]})
          </span>
        )}
      </div>

      <div className="[&_.react-colorful]:h-40 [&_.react-colorful]:w-full [&_.react-colorful__hue]:rounded-b-xl [&_.react-colorful__saturation]:rounded-t-xl">
        <HexColorPicker color={safeHex} onChange={(next) => onChange(next.toUpperCase())} />
      </div>

      <div className="flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className="h-11 w-11 shrink-0 rounded-xl border border-border-default shadow-inner"
          style={{ backgroundColor: safeHex }}
        />
        <input
          type="text"
          aria-label={t('aiBgRemove.picker.hexAria')}
          value={hexDraft}
          onChange={(e) => handleHexChange(e.target.value)}
          onBlur={handleHexBlur}
          spellCheck={false}
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-border-default bg-surface-subtle px-3 font-mono text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
        />
        <button
          type="button"
          aria-pressed={pickingPixel}
          aria-label={
            pickingPixel ? t('aiBgRemove.picker.cancelAria') : t('aiBgRemove.picker.pickAria')
          }
          title={
            canPickFromImage
              ? t('aiBgRemove.picker.pickTitleReady')
              : t('aiBgRemove.picker.pickTitleDisabled')
          }
          disabled={!canPickFromImage}
          onClick={onTogglePickPixel}
          className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50 ${
            pickingPixel
              ? 'border-accent bg-accent text-white hover:bg-accent/90'
              : 'border-border-default bg-surface-card text-text-primary hover:border-border-strong hover:bg-surface-subtle'
          }`}
        >
          <Pipette className="h-4 w-4" />
          <span>{pickingPixel ? t('aiBgRemove.picker.cancel') : t('aiBgRemove.picker.pickPixel')}</span>
        </button>
      </div>

      <div className="space-y-1.5">
        <span className="block text-[11px] font-medium text-text-muted">
          {t('aiBgRemove.picker.presetsLabel')}
        </span>
        <div className="flex flex-wrap gap-2">
          {CHROMA_PRESET_COLORS.map((preset) => {
            const active = safeHex === preset.hex;
            const presetLabel = getPresetLabel(preset.hex, preset.label);
            return (
              <button
                key={preset.hex}
                type="button"
                aria-label={t('aiBgRemove.picker.presetAria', {
                  label: presetLabel,
                  hex: preset.hex,
                })}
                aria-pressed={active}
                title={t('aiBgRemove.picker.presetTitle', {
                  label: presetLabel,
                  hex: preset.hex,
                })}
                onClick={() => onChange(preset.hex)}
                className={`h-7 w-7 rounded-lg border transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  active
                    ? 'border-accent ring-2 ring-accent/50'
                    : 'border-border-default'
                }`}
                style={{ backgroundColor: preset.hex }}
              />
            );
          })}
        </div>
      </div>

      {cornerColors.length > 0 && (
        <div className="space-y-1.5">
          <span className="block text-[11px] font-medium text-text-muted">
            {t('aiBgRemove.picker.cornersLabel')}
          </span>
          <div className="flex flex-wrap gap-2">
            {cornerColors.map((hex) => {
              const active = safeHex === hex.toUpperCase();
              return (
                <button
                  key={hex}
                  type="button"
                  aria-label={t('aiBgRemove.picker.cornerAria', { hex })}
                  aria-pressed={active}
                  onClick={() => onChange(hex.toUpperCase())}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 font-mono text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    active
                      ? 'border-accent bg-accent/10 text-text-primary'
                      : 'border-border-default bg-surface-subtle text-text-secondary hover:border-border-strong hover:text-text-primary'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="h-3.5 w-3.5 rounded-xs border border-border-strong/50"
                    style={{ backgroundColor: hex }}
                  />
                  {hex}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
