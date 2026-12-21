import React, { useMemo } from 'react';
import { useReducedMotion } from 'motion/react';
import { supportsChromiumBackdropSvgFilter } from '../styles/appearanceTheme';

export type MaterialVariant = 'liquid' | 'frosted' | 'translucent' | 'solid';

export interface LiquidGlassSurfaceProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Selects the material tier: liquid (floating chrome/popovers), frosted (cards/content), translucent (sidebars/toolbars), solid (tables/editors). */
  material?: MaterialVariant;
  /** When false, falls back cleanly to the solid surface tier. */
  enabled?: boolean;
  /** Optional explicit theme polarity override (text follows CSS variables automatically). */
  isLight?: boolean;
  /** Slightly raises elevation and tint strength for overlays, dialogs, and popovers. */
  elevated?: boolean;
  /** Kept for backward compatibility. */
  noPadding?: boolean;
  className?: string;
  children: React.ReactNode;
}

/**
 * Reusable Apple Material Surface driven by centralized CSS tokens.
 * - Uses the single global `#glass-refraction` SVG filter mounted in AppearanceProvider
 *   only on Chromium liquid surfaces when motion is permitted.
 * - Clean optical blur fallback for Safari, Firefox, and older browsers.
 */
export const LiquidGlassSurface: React.FC<LiquidGlassSurfaceProps> = ({
  material = 'frosted',
  enabled = true,
  isLight: _isLight,
  elevated = false,
  noPadding: _noPadding,
  className = '',
  style,
  children,
  ...rest
}) => {
  const prefersReducedMotion = useReducedMotion();

  const resolvedMaterial: MaterialVariant = !enabled ? 'solid' : material;
  const allowSvgRefraction = useMemo(
    () =>
      Boolean(
        enabled &&
          resolvedMaterial === 'liquid' &&
          !prefersReducedMotion &&
          supportsChromiumBackdropSvgFilter()
      ),
    [enabled, resolvedMaterial, prefersReducedMotion]
  );

  const surfaceClass =
    resolvedMaterial === 'liquid'
      ? `liquid-glass ${elevated ? 'liquid-glass-elevated' : ''}`
      : resolvedMaterial === 'frosted'
      ? 'frosted-glass'
      : resolvedMaterial === 'translucent'
      ? 'translucent-surface'
      : `solid-surface ${elevated ? 'solid-surface-elevated' : ''}`;

  return (
    <div
      className={`relative overflow-hidden text-[var(--text-primary)] ${surfaceClass} ${className}`}
      style={{
        borderRadius: 'var(--glass-radius, 22px)',
        ...style,
      }}
      {...rest}
    >
      {(resolvedMaterial === 'liquid' || resolvedMaterial === 'frosted') && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit]"
          style={{
            background:
              resolvedMaterial === 'liquid'
                ? 'linear-gradient(140deg, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0.03) 34%, transparent 62%, rgba(255,255,255,0.05) 100%)'
                : 'linear-gradient(150deg, rgba(255,255,255,0.11) 0%, transparent 40%, rgba(255,255,255,0.02) 100%)',
            opacity:
              resolvedMaterial === 'liquid'
                ? 'var(--refraction-opacity, 0.5)'
                : 'calc(0.45 + var(--glass-refraction, 0.14) * 1.1)',
            ...(allowSvgRefraction ? { filter: 'url(#glass-refraction)' } : null),
          }}
        />
      )}
      <div className="relative z-10 h-full w-full">{children}</div>
    </div>
  );
};
