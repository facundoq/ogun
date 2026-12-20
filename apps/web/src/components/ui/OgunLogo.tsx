import { Loader2 } from 'lucide-react';
import { usePrefersReducedMotion } from './ThemeContext';

const BASE = import.meta.env.BASE_URL || '/';

export const OGUN_LOGO_MARK_SRC = `${BASE}favicon.svg`;

interface OgunLogoMarkProps {
  className?: string;
  alt?: string;
}

export function OgunLogoMark({ className = 'h-8 w-8', alt = '' }: OgunLogoMarkProps) {
  return (
    <img
      src={OGUN_LOGO_MARK_SRC}
      alt={alt}
      aria-hidden={alt ? undefined : true}
      width={32}
      height={32}
      decoding="async"
      className={`${className} shrink-0 rounded-lg border border-border-default bg-[#171B1F] object-cover`}
    />
  );
}

interface OgunLoaderProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  label?: string;
  className?: string;
}

const LOADER_RING_SIZES: Record<Exclude<NonNullable<OgunLoaderProps['size']>, 'xs'>, string> = {
  sm: 'h-11 w-11 p-1.5',
  md: 'h-16 w-16 p-2',
  lg: 'h-20 w-20 p-2.5',
};

const LOADER_ICON_SIZES: Record<Exclude<NonNullable<OgunLoaderProps['size']>, 'xs'>, string> = {
  sm: 'h-6 w-6 rounded-md',
  md: 'h-9 w-9 rounded-lg',
  lg: 'h-11 w-11 rounded-xl',
};

export function OgunLoader({ size = 'md', label, className = '' }: OgunLoaderProps) {
  const prefersReducedMotion = usePrefersReducedMotion();

  if (size === 'xs' && !label) {
    return (
      <Loader2
        aria-hidden="true"
        className={`h-4 w-4 shrink-0 ${prefersReducedMotion ? '' : 'animate-spin'} ${className}`}
      />
    );
  }

  const nonXsSize = size === 'xs' ? 'sm' : size;
  const loaderVisual = (
    <div className={`relative inline-flex shrink-0 items-center justify-center ${LOADER_RING_SIZES[nonXsSize]} ${label ? '' : className}`}>
      <span
        aria-hidden="true"
        className={`absolute inset-0 rounded-full border-2 border-accent/25 border-t-accent ${prefersReducedMotion ? '' : 'animate-spin'}`}
      />
      <img
        src={OGUN_LOGO_MARK_SRC}
        alt={label ? 'Loading' : ''}
        aria-hidden={label ? undefined : true}
        decoding="async"
        className={`${LOADER_ICON_SIZES[nonXsSize]} bg-[#171B1F] object-cover shadow-xs`}
      />
    </div>
  );

  if (!label) {
    return loaderVisual;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center gap-3 ${className}`}
    >
      {loaderVisual}
      <span className="text-sm font-medium text-text-muted">{label}</span>
    </div>
  );
}
