import { ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';

interface OptionGroupProps {
  title?: string;
  description?: string;
  children: ReactNode;
}

export function OptionGroup({ title, description, children }: OptionGroupProps) {
  return (
    <section className="rounded-2xl border border-border-default bg-surface-card p-4 sm:p-5">
      {title && (
        <div className="mb-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
            {title}
          </h2>
          {description && <p className="mt-1 text-xs text-text-muted">{description}</p>}
        </div>
      )}
      <div className="flex flex-col gap-3.5">{children}</div>
    </section>
  );
}

interface AdvancedAccordionProps {
  title?: string;
  defaultOpen?: boolean;
  children: ReactNode;
}

export function AdvancedAccordion({
  title = 'Advanced Options',
  defaultOpen = false,
  children,
}: AdvancedAccordionProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="rounded-xl border border-border-default bg-surface-subtle/60">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex min-h-11 w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold uppercase tracking-wider text-text-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-xl"
      >
        <span>{title}</span>
        <ChevronDown
          className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      {open && (
        <div className="border-t border-border-default px-3.5 py-3.5 flex flex-col gap-3.5">
          {children}
        </div>
      )}
    </div>
  );
}

interface ToggleFieldProps {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function ToggleField({ label, description, checked, onChange }: ToggleFieldProps) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
      <div className="min-w-0">
        <span className="block text-sm font-medium text-text-primary">{label}</span>
        {description && <span className="block text-xs text-text-muted">{description}</span>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-card ${
          checked
            ? 'border-accent bg-accent'
            : 'border-border-strong bg-surface-subtle'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 rounded-full bg-surface-card transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-1'
          }`}
        />
      </button>
    </label>
  );
}
