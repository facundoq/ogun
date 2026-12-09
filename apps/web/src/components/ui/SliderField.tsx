import { RotateCcw } from 'lucide-react';
import { useId } from 'react';

interface SliderFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue?: number;
  unit?: string;
  onChange: (value: number) => void;
}

export function SliderField({
  label,
  value,
  min,
  max,
  step = 1,
  defaultValue,
  unit = '',
  onChange,
}: SliderFieldProps) {
  const id = useId();

  const handleNumberInput = (raw: string) => {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    onChange(Math.min(max, Math.max(min, parsed)));
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium text-text-primary">
          {label}
        </label>
        <div className="flex items-center gap-1.5">
          <div className="flex min-h-8 items-center rounded-full border border-border-default bg-surface-subtle px-2.5 py-0.5 transition-colors focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/40">
            <input
              type="number"
              aria-label={`${label} value`}
              value={value}
              min={min}
              max={max}
              step={step}
              onChange={(e) => handleNumberInput(e.target.value)}
              className="min-h-6 w-14 bg-transparent text-right font-mono text-xs font-medium tabular-nums text-text-primary focus:outline-none"
            />
            {unit && (
              <span className="ml-1 font-mono text-xs text-text-muted">{unit}</span>
            )}
          </div>
          {defaultValue !== undefined && value !== defaultValue && (
            <button
              type="button"
              onClick={() => onChange(defaultValue)}
              title={`Reset ${label} to ${defaultValue}${unit}`}
              aria-label={`Reset ${label}`}
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-border-default bg-surface-card text-text-muted hover:border-border-strong hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
      <div className="flex min-h-6 items-center">
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="h-6 w-full cursor-pointer bg-transparent accent-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-full"
        />
      </div>
    </div>
  );
}
