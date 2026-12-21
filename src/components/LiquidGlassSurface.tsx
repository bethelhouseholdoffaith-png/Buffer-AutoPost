import React, { useId, useMemo } from 'react';
import { useReducedMotion } from 'motion/react';
import { supportsChromiumBackdropSvgFilter } from '../styles/appearanceTheme';

export interface LiquidGlassSurfaceProps extends React.HTMLAttributes<HTMLDivElement> {
  enabled?: boolean;
  isLight?: boolean;
  elevated?: boolean;
  noPadding?: boolean;
  className?: string;
  children: React.ReactNode;
}

/**
 * Reusable Liquid Glass Surface driven by global CSS tokens (--glass-*).
 * - Progressive Chromium SVG displacement rim refraction (`supportsChromiumBackdropSvgFilter`).
 * - Clean cross-browser CSS backdrop-filter fallback for Safari & Firefox.
 * - Honors `prefers-reduced-motion` and `.reduce-motion`.
 */
export const LiquidGlassSurface: React.FC<LiquidGlassSurfaceProps> = ({
  enabled = true,
  isLight = false,
  elevated = false,
  className = '',
  style,
  children,
  ...rest
}) => {
  const rawId = useId();
  const filterId = `lg-disp-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const prefersReducedMotion = useReducedMotion();
  const allowSvgRefraction = useMemo(
    () => Boolean(enabled && !prefersReducedMotion && supportsChromiumBackdropSvgFilter()),
    [enabled, prefersReducedMotion]
  );

  const displacementDataUri = useMemo(() => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><defs><radialGradient id="g" cx="50%" cy="50%" r="50%"><stop offset="68%" stop-color="#808080"/><stop offset="93%" stop-color="#a8a8ff"/><stop offset="100%" stop-color="#5858a8"/></radialGradient></defs><rect width="256" height="256" fill="url(#g)"/></svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }, []);

  if (!enabled) {
    return (
      <div
        className={`relative border shadow-xl transition-colors duration-200 ${
          isLight
            ? 'bg-white border-neutral-200 text-neutral-900'
            : 'bg-[#0c0d12] border-[#222530] text-[#f0f2f6]'
        } ${className}`}
        style={{
          borderRadius: 'var(--glass-radius, 20px)',
          ...style,
        }}
        {...rest}
      >
        {children}
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden transition-[background-color,border-color,box-shadow,border-radius] duration-200 lg-specular-edge ${
        elevated ? 'lg-glass-elevated' : 'lg-glass-panel'
      } ${isLight ? 'text-slate-900' : 'text-[#f4f6fa]'} ${className}`}
      style={{
        borderRadius: 'var(--glass-radius, 22px)',
        ...style,
      }}
      {...rest}
    >
      {allowSvgRefraction && (
        <svg className="absolute w-0 h-0 pointer-events-none" aria-hidden="true">
          <defs>
            <filter
              id={filterId}
              x="0%"
              y="0%"
              width="100%"
              height="100%"
              colorInterpolationFilters="sRGB"
            >
              <feImage
                href={displacementDataUri}
                x="0"
                y="0"
                width="100%"
                height="100%"
                preserveAspectRatio="none"
                result="dispMap"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="dispMap"
                scale="8"
                xChannelSelector="R"
                yChannelSelector="G"
                result="displaced"
              />
              <feGaussianBlur in="displaced" stdDeviation="0.35" result="blurred" />
              <feBlend in="SourceGraphic" in2="blurred" mode="normal" />
            </filter>
          </defs>
        </svg>
      )}

      {/* Subtle internal specular sheen */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 rounded-[inherit] ${
          isLight
            ? 'bg-gradient-to-br from-white/55 via-transparent to-slate-900/[0.03]'
            : 'bg-gradient-to-br from-white/[0.11] via-transparent to-black/[0.12]'
        }`}
        style={
          allowSvgRefraction
            ? {
                filter: `url(#${filterId})`,
                opacity: 'var(--refraction-opacity, 0.55)',
              }
            : { opacity: 'var(--refraction-opacity, 0.45)' }
        }
      />

      <div className="relative z-10 h-full w-full">{children}</div>
    </div>
  );
};
