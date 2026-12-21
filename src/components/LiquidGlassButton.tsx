import React from 'react';
import { useReducedMotion } from 'motion/react';

export interface LiquidGlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent';
  size?: 'sm' | 'md' | 'lg';
  isLight?: boolean;
  liquidGlass?: boolean;
  icon?: React.ReactNode;
  children: React.ReactNode;
}

export const LiquidGlassButton: React.FC<LiquidGlassButtonProps> = ({
  variant = 'primary',
  size = 'md',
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

  const sizeClasses = {
    sm: 'min-h-[34px] px-3 py-1.5 text-xs font-semibold gap-1.5 rounded-xl',
    md: 'min-h-[40px] px-4 py-2 text-xs font-bold gap-2 rounded-2xl',
    lg: 'min-h-[46px] px-6 py-3 text-sm font-extrabold gap-2.5 rounded-2xl',
  }[size];

  const variantClasses = () => {
    if (variant === 'primary') {
      if (liquidGlass) {
        return isLight
          ? 'bg-slate-900/92 text-white border-white/30 hover:bg-slate-900 shadow-[0_10px_28px_rgba(15,23,42,0.22),inset_0_1px_0_rgba(255,255,255,0.28)]'
          : 'bg-white/92 text-slate-950 border-white/60 hover:bg-white shadow-[0_10px_28px_rgba(255,255,255,0.2),inset_0_1px_0_rgba(255,255,255,0.9)]';
      }
      return isLight
        ? 'bg-black text-white hover:bg-neutral-800 border-black/20 shadow-md'
        : 'bg-white text-black hover:bg-neutral-200 border-white/30 shadow-md';
    }
    if (variant === 'accent') {
      return isLight
        ? 'bg-sky-500/90 text-white border-sky-300/60 hover:bg-sky-500 shadow-[0_10px_28px_rgba(14,165,233,0.3)]'
        : 'bg-sky-400/90 text-slate-950 border-sky-200/60 hover:bg-sky-300 shadow-[0_10px_28px_rgba(56,189,248,0.28)]';
    }
    if (variant === 'secondary') {
      if (liquidGlass) {
        return isLight
          ? 'bg-white/65 hover:bg-white/85 text-slate-900 border-white/80 shadow-[0_8px_22px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.8)] backdrop-blur-xl'
          : 'bg-white/[0.1] hover:bg-white/[0.17] text-white border-white/20 shadow-[0_8px_24px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.22)] backdrop-blur-xl';
      }
      return isLight
        ? 'bg-neutral-100 text-neutral-900 border-neutral-300 hover:bg-neutral-200'
        : 'bg-[#161820] text-white border-[#2c2f3b] hover:bg-[#1f222d]';
    }
    if (variant === 'danger') {
      return isLight
        ? 'bg-rose-500/12 text-rose-700 border-rose-400/40 hover:bg-rose-500/20 backdrop-blur-md'
        : 'bg-rose-500/18 text-rose-200 border-rose-400/35 hover:bg-rose-500/28 backdrop-blur-md';
    }
    // ghost
    return isLight
      ? 'text-slate-700 hover:bg-slate-900/[0.07] hover:text-slate-950 border-transparent'
      : 'text-slate-300 hover:bg-white/[0.1] hover:text-white border-transparent';
  };

  return (
    <button
      type={type}
      disabled={disabled}
      className={`relative inline-flex items-center justify-center whitespace-nowrap shrink-0 font-sans tracking-tight transition-all duration-200 cursor-pointer select-none border disabled:opacity-45 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
        !prefersReducedMotion ? 'hover:-translate-y-[0.5px] active:scale-[0.97]' : ''
      } ${sizeClasses} ${variantClasses()} ${className}`}
      {...props}
    >
      {icon && <span className="shrink-0 flex items-center justify-center">{icon}</span>}
      <span>{children}</span>
    </button>
  );
};
