import { useState } from 'react';
import { usePrefersReducedMotion } from './ThemeContext';

const BASE = import.meta.env.BASE_URL || '/';

export const OGUN_LOGO_STATIC_SRC = `${BASE}icons/1796463274903.jpg`;
export const OGUN_LOGO_ANIMATED_SRC = `${BASE}icons/1796463258355.gif`;
export const OGUN_LOGO_MARK_SRC = `${BASE}favicon.svg`;

interface OgunLogoMarkProps {
  className?: string;
}

export function OgunLogoMark({ className = 'h-8 w-8' }: OgunLogoMarkProps) {
  return (
    <img
      src={OGUN_LOGO_MARK_SRC}
      alt=""
      aria-hidden="true"
      width={32}
      height={32}
      decoding="async"
      className={`${className} shrink-0 rounded-lg border border-border-default bg-[#1F2224] object-cover`}
    />
  );
}

interface OgunHeroLogoProps {
  className?: string;
}

export function OgunHeroLogo({ className = '' }: OgunHeroLogoProps) {
  const prefersReducedMotion = usePrefersReducedMotion();
  const [overrideAnimated, setOverrideAnimated] = useState<boolean | null>(null);

  const animated = overrideAnimated ?? !prefersReducedMotion;
  const src = animated ? OGUN_LOGO_ANIMATED_SRC : OGUN_LOGO_STATIC_SRC;

  return (
    <button
      type="button"
      onClick={() => setOverrideAnimated(!animated)}
      aria-pressed={animated}
      aria-label={
        animated
          ? 'ogun logo (animated) — click to switch to static logo'
          : 'ogun logo (static) — click to animate logo'
      }
      title={animated ? 'Click to show static logo' : 'Click to animate logo'}
      className={`group relative block aspect-[4/3] overflow-hidden rounded-xl border border-border-default bg-[#1F2224] shadow-sm transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${className}`}
    >
      <img
        src={src}
        alt="ogun logo"
        decoding="async"
        className="h-full w-full object-cover object-center"
      />
    </button>
  );
}

interface OgunLoaderProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  label?: string;
  className?: string;
}

const LOADER_SIZES: Record<NonNullable<OgunLoaderProps['size']>, string> = {
  xs: 'h-5 w-6 rounded-md',
  sm: 'h-12 w-16 rounded-lg',
  md: 'h-20 w-28 rounded-xl',
  lg: 'h-32 w-44 rounded-2xl',
};

export function OgunLoader({ size = 'md', label, className = '' }: OgunLoaderProps) {
  const prefersReducedMotion = usePrefersReducedMotion();
  const src = prefersReducedMotion ? OGUN_LOGO_STATIC_SRC : OGUN_LOGO_ANIMATED_SRC;

  if (!label) {
    return (
      <img
        src={src}
        alt=""
        aria-hidden="true"
        decoding="async"
        className={`${LOADER_SIZES[size]} shrink-0 border border-border-default bg-[#1F2224] object-cover object-center ${className}`}
      />
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center gap-3 ${className}`}
    >
      <img
        src={src}
        alt="Loading"
        decoding="async"
        className={`${LOADER_SIZES[size]} border border-border-default bg-[#1F2224] object-cover object-center shadow-sm`}
      />
      <span className="text-sm font-medium text-text-muted">{label}</span>
    </div>
  );
}
