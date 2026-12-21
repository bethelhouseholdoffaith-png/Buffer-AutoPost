import React from 'react';
import { useReducedMotion } from 'motion/react';
import type { MaterialVariant } from './LiquidGlassSurface';

export interface LiquidGlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent';
  size?: 'sm' | 'md' | 'lg';
  material?: MaterialVariant;
  isLight?: boolean;
  liquidGlass?: boolean;
  icon?: React.ReactNode;
  children?: React.ReactNode;
}

export const LiquidGlassButton: React.FC<LiquidGlassButtonProps> = ({
  variant = 'primary',
  size = 'md',
  material,
  isLight = false,
  liquidGlass = true,
  icon,
  children,
  className = '',
  disabled,
  type = 'button',
  ...props
}) => {
  const prefersReducedMotion = useReducedMotion();
  const useGlass = liquidGlass && material !== 'solid';

  const sizeClasses = {
    sm: 'min-h-[34px] sm:min-h-[32px] px-3 py-1.5 text-[12px] font-medium gap-1.5 rounded-[10px]',
    md: 'min-h-[40px] sm:min-h-[36px] px-4 py-2 text-[13px] font-medium gap-2 rounded-[12px]',
    lg: 'min-h-[46px] px-6 py-2.5 text-[14px] font-semibold gap-2 rounded-[14px]',
  }[size];

  const variantClasses = () => {
    if (variant === 'primary') {
      return isLight
        ? 'bg-[#1d1d1f] text-white border-black/15 hover:bg-[#2c2c30] shadow-[0_8px_22px_rgba(0,0,0,0.2),inset_0_1px_0_rgba(255,255,255,0.2)]'
        : 'bg-white/95 text-[#0b0d12] border-white/75 hover:bg-white shadow-[0_8px_24px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.9)]';
    }
    if (variant === 'accent') {
      return 'bg-[linear-gradient(180deg,#2593FF_0%,#0A84FF_60%,#0071E3_100%)] text-white border-white/30 hover:brightness-110 shadow-[0_8px_24px_rgba(10,132,255,0.38),inset_0_1px_0_rgba(255,255,255,0.42)]';
    }
    if (variant === 'secondary') {
      if (useGlass) {
        return 'bg-[var(--control-bg)] hover:bg-[var(--control-bg-hover)] active:bg-[var(--control-bg-active)] text-[var(--text-primary)] border-[var(--glass-border)] border-t-[var(--glass-border-top)] backdrop-blur-xl shadow-[0_6px_18px_rgba(0,0,0,0.16),inset_0_1px_0_rgba(255,255,255,0.2)]';
      }
      return 'bg-[var(--solid-bg-elevated)] hover:bg-[var(--control-bg-hover)] text-[var(--text-primary)] border-[var(--solid-border)]';
    }
    if (variant === 'danger') {
      return 'bg-[var(--semantic-red-soft)] text-[var(--semantic-red)] border-[color-mix(in_srgb,var(--semantic-red)_32%,transparent)] hover:brightness-110 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]';
    }
    // ghost
    return 'text-[var(--text-secondary)] hover:bg-[var(--control-bg)] hover:text-[var(--text-primary)] border-transparent';
  };

  return (
    <button
      type={type}
      disabled={disabled}
      className={`relative inline-flex items-center justify-center whitespace-nowrap shrink-0 tracking-[-0.011em] transition-[background-color,border-color,color,transform,filter,opacity,box-shadow] duration-260 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer select-none border disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
        !prefersReducedMotion ? 'active:scale-[0.97]' : ''
      } ${sizeClasses} ${variantClasses()} ${className}`}
      {...props}
    >
      {icon && <span className="shrink-0 flex items-center justify-center">{icon}</span>}
      {children != null && <span>{children}</span>}
    </button>
  );
};
