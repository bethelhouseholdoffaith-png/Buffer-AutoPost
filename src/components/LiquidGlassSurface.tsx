import React from 'react';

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
 * Clean Frosted Monochrome Material Surface driven by CSS design tokens.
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
  const resolvedMaterial: MaterialVariant = !enabled ? 'solid' : material;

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
        borderRadius: 'var(--glass-radius, 14px)',
        ...style,
      }}
      {...rest}
    >
      <div className="relative z-10 h-full w-full">{children}</div>
    </div>
  );
};
