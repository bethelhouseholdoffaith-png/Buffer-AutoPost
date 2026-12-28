import React from 'react';

export type BufferPlusLogoTone = 'adaptive' | 'on-dark' | 'on-light' | 'current';

export interface BufferPlusLogoProps {
  /** Pixel height/width of the icon mark. Defaults to 28. */
  size?: number;
  /** 'mark' renders only the icon; 'lockup' renders icon + wordmark text. */
  variant?: 'mark' | 'lockup';
  /**
   * High-level color mode for the SVG layers:
   * - 'adaptive' (default): follows active dashboard CSS theme tokens (--text-primary + --accent).
   * - 'on-dark': crisp light layers for fixed dark surfaces (marketing website/headers).
   * - 'on-light': crisp dark layers for fixed light surfaces.
   * - 'current': inherits CSS currentColor for both layers.
   */
  tone?: BufferPlusLogoTone;
  /** Optional explicit override for the layered Buffer-inspired mark layer. */
  markColor?: string;
  /** Optional explicit override for the bottom-right Gemini-inspired sparkle layer. */
  sparkleColor?: string;
  /** Optional cutout ring color separating sparkle from stack (matches surface behind mark). */
  cutoutColor?: string;
  /** Extra classes for the wrapper element. */
  className?: string;
  /** Optional class for the lockup label text. */
  labelClassName?: string;
}

const TONE_COLORS: Record<BufferPlusLogoTone, { mark: string; sparkle: string }> = {
  adaptive: {
    mark: 'var(--text-primary)',
    sparkle: 'var(--accent)',
  },
  'on-dark': {
    mark: '#FFFFFF',
    sparkle: '#FFFFFF',
  },
  'on-light': {
    mark: '#111827',
    sparkle: '#111827',
  },
  current: {
    mark: 'currentColor',
    sparkle: 'currentColor',
  },
};

/**
 * Locked official BufferPlus SVG master with independently recolorable layers:
 * - #buffer-mark: 3 layered diamond/stack planes inspired by social queue stacks.
 * - #gemini-sparkle: 4-point sparkle overlapping the bottom-right corner.
 */
export const BufferPlusLogo: React.FC<BufferPlusLogoProps> = ({
  size = 28,
  variant = 'mark',
  tone = 'adaptive',
  markColor,
  sparkleColor,
  cutoutColor,
  className = '',
  labelClassName = 'text-[15px] font-semibold tracking-[-0.02em] whitespace-nowrap text-[var(--text-primary)]',
}) => {
  const resolvedMark = markColor ?? TONE_COLORS[tone].mark;
  const resolvedSparkle = sparkleColor ?? TONE_COLORS[tone].sparkle;

  const svg = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={variant === 'mark' ? 'BufferPlus' : undefined}
      aria-hidden={variant === 'lockup' ? true : undefined}
      className={variant === 'mark' ? className : 'shrink-0'}
    >
      {/* Layer 1: Buffer-inspired layered queue stack */}
      <g id="buffer-mark" fill={resolvedMark}>
        {/* Top plane */}
        <path d="M32 7L54 18.5L32 30L10 18.5L32 7Z" />
        {/* Middle plane */}
        <path
          d="M10 28.5L15.4 25.6L32 34.4L48.6 25.6L54 28.5L32 40.1L10 28.5Z"
          fillOpacity="0.82"
        />
        {/* Bottom plane (trimmed neatly around sparkle overlap) */}
        <path
          d="M10 38.7L15.4 35.8L32 44.6L40.4 40.1L42.8 45.2L32 51L10 38.7Z"
          fillOpacity="0.64"
        />
      </g>

      {/* Optional background cutout ring for crisp separation over dense backgrounds */}
      {cutoutColor && (
        <path
          id="sparkle-cutout"
          d="M47 29.5C48.1 36.2 50.8 38.9 57.5 40C50.8 41.1 48.1 43.8 47 50.5C45.9 43.8 43.2 41.1 36.5 40C43.2 38.9 45.9 36.2 47 29.5Z"
          fill={cutoutColor}
          stroke={cutoutColor}
          strokeWidth="3.5"
          strokeLinejoin="round"
        />
      )}

      {/* Layer 2: Gemini-inspired 4-point sparkle overlapping bottom-right */}
      <g id="gemini-sparkle" fill={resolvedSparkle}>
        <path d="M47 30C48 36.8 50.7 39.5 57.5 40.5C50.7 41.5 48 44.2 47 51C46 44.2 43.3 41.5 36.5 40.5C43.3 39.5 46 36.8 47 30Z" />
      </g>
    </svg>
  );

  if (variant === 'mark') return svg;

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      {svg}
      <span className={labelClassName}>BufferPlus</span>
    </span>
  );
};
