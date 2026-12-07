import React from 'react';
import { useReducedMotion } from 'motion/react';
import { LiquidGlassSurface } from './LiquidGlassSurface';

interface LiquidGlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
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
  liquidGlass = false,
  icon,
  children,
  className = '',
  disabled,
  ...props
}) => {
  const prefersReducedMotion = useReducedMotion();

  const sizeClasses = {
    sm: 'px-3 py-1.5 text-xs gap-1.5',
    md: 'px-4 py-2.5 text-xs font-bold gap-2',
    lg: 'px-6 py-3.5 text-sm font-extrabold gap-2.5',
  }[size];

  const variantClasses = () => {
    if (variant === 'primary') {
      return isLight
        ? 'bg-black text-white hover:bg-neutral-800 border-black/20 shadow-lg'
        : 'bg-white text-black hover:bg-neutral-200 border-white/30 shadow-[0_4px_20px_rgba(255,255,255,0.15)]';
    }
    if (variant === 'secondary') {
      return isLight
        ? 'bg-neutral-100 text-neutral-900 border-neutral-300 hover:bg-neutral-200'
        : 'bg-[#161820] text-white border-[#2c2f3b] hover:bg-[#1f222d]';
    }
    if (variant === 'danger') {
      return 'bg-rose-500/15 text-rose-300 border-rose-500/30 hover:bg-rose-500/25';
    }
    // ghost
    return isLight
      ? 'text-neutral-700 hover:bg-neutral-200/60 border-transparent'
      : 'text-[#9ea3ae] hover:bg-white/[0.06] hover:text-white border-transparent';
  };

  return (
    <button
      type="button"
      disabled={disabled}
      className={`relative inline-flex items-center justify-center rounded-xl font-sans tracking-tight transition-all duration-200 cursor-pointer select-none border disabled:opacity-50 disabled:cursor-not-allowed ${
        !prefersReducedMotion ? 'active:scale-[0.98]' : ''
      } ${sizeClasses} ${variantClasses()} ${className}`}
      {...props}
    >
      {icon && <span className="shrink-0">{icon}</span>}
      <span>{children}</span>
    </button>
  );
};
