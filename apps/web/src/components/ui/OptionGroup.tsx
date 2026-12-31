import { ChevronDown, Info } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

interface OptionGroupProps {
  title?: string;
  description?: string;
  /** Optional technical/advanced details revealed on click via an info (i) icon button */
  info?: ReactNode;
  children: ReactNode;
}

export function OptionGroup({ title, description, info, children }: OptionGroupProps) {
  const { t } = useTranslation('ui');
  const [infoOpen, setInfoOpen] = useState(false);
  const infoId = useId();

  return (
    <section className="rounded-2xl border border-border-default bg-surface-card p-4 sm:p-5">
      {title && (
        <div className="mb-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
              {title}
            </h2>
            {info && (
              <button
                type="button"
                onClick={() => setInfoOpen((o) => !o)}
                aria-expanded={infoOpen}
                aria-controls={infoId}
                aria-label={t('optionGroup.technicalDetailsFor', { title })}
                title={t('optionGroup.technicalDetails')}
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  infoOpen
                    ? 'border-accent/50 bg-accent-soft text-accent'
                    : 'border-transparent text-text-muted hover:border-border-default hover:bg-surface-subtle hover:text-text-primary'
                }`}
              >
                <Info className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
          {description && <p className="mt-1 text-xs text-text-muted">{description}</p>}
          {info && infoOpen && (
            <div
              id={infoId}
              className="mt-2 rounded-xl border border-border-default bg-surface-subtle/80 px-3 py-2 text-xs text-text-muted"
            >
              {info}
            </div>
          )}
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
  title,
  defaultOpen = false,
  children,
}: AdvancedAccordionProps) {
  const { t } = useTranslation('ui');
  const [open, setOpen] = useState(defaultOpen);
  const resolvedTitle = title ?? t('optionGroup.advancedOptions');

  return (
    <div className="rounded-xl border border-border-default bg-surface-subtle/60">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex min-h-11 w-full items-center justify-between px-3.5 py-2.5 text-start text-xs font-semibold uppercase tracking-wider text-text-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-xl"
      >
        <span>{resolvedTitle}</span>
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
  const id = useId();
  return (
    <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
      <div className="min-w-0">
        <span className="block text-sm font-medium text-text-primary">{label}</span>
        {description && <span className="block text-xs text-text-muted">{description}</span>}
      </div>
      <button
        id={id}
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
          className={`inline-block h-4 w-4 rounded-full transition-transform ${
            checked
              ? 'translate-x-5 bg-accent-foreground'
              : 'translate-x-1 bg-text-muted'
          }`}
        />
      </button>
    </label>
  );
}
