import React, { useEffect, useId, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { ChevronDown, X } from 'lucide-react';
import { LiquidGlassSurface } from './LiquidGlassSurface';

/* -------------------------------------------------------------------------- */
/* 1. LiquidGlassInput                                                        */
/* -------------------------------------------------------------------------- */
export interface LiquidGlassInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  isLight?: boolean;
  liquidGlass?: boolean;
  leadingIcon?: React.ReactNode;
  trailingAction?: React.ReactNode;
  containerClassName?: string;
}

export const LiquidGlassInput = React.forwardRef<HTMLInputElement, LiquidGlassInputProps>(
  (
    {
      isLight = false,
      liquidGlass = true,
      leadingIcon,
      trailingAction,
      containerClassName = '',
      className = '',
      ...props
    },
    ref
  ) => {
    return (
      <div
        className={`relative flex items-center rounded-2xl border transition-all duration-200 focus-within:ring-2 ${
          liquidGlass
            ? isLight
              ? 'bg-white/65 border-white/80 text-slate-900 focus-within:bg-white/90 focus-within:border-sky-400/70 focus-within:ring-sky-400/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-xl'
              : 'bg-white/[0.07] border-white/16 text-white focus-within:bg-white/[0.11] focus-within:border-white/35 focus-within:ring-white/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-xl'
            : isLight
            ? 'bg-neutral-50 border-neutral-300 text-neutral-900 focus-within:border-black focus-within:ring-black/10'
            : 'bg-[#12141c] border-[#272b37] text-white focus-within:border-white/40 focus-within:ring-white/10'
        } ${containerClassName}`}
      >
        {leadingIcon && (
          <span
            className={`pl-3.5 pr-1 shrink-0 flex items-center ${
              isLight ? 'text-slate-500' : 'text-slate-400'
            }`}
          >
            {leadingIcon}
          </span>
        )}
        <input
          ref={ref}
          className={`w-full bg-transparent px-3.5 py-2.5 text-xs font-medium outline-none placeholder:text-slate-400/80 ${
            leadingIcon ? 'pl-1.5' : ''
          } ${trailingAction ? 'pr-2' : ''} ${className}`}
          {...props}
        />
        {trailingAction && <div className="pr-2 shrink-0 flex items-center">{trailingAction}</div>}
      </div>
    );
  }
);
LiquidGlassInput.displayName = 'LiquidGlassInput';

/* -------------------------------------------------------------------------- */
/* 2. LiquidGlassToggle                                                       */
/* -------------------------------------------------------------------------- */
export interface LiquidGlassToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  isLight?: boolean;
  disabled?: boolean;
}

export const LiquidGlassToggle: React.FC<LiquidGlassToggleProps> = ({
  checked,
  onChange,
  label,
  description,
  isLight = false,
  disabled = false,
}) => {
  const prefersReducedMotion = useReducedMotion();

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      className={`w-full flex items-center justify-between gap-4 text-left cursor-pointer select-none disabled:opacity-50 disabled:cursor-not-allowed group`}
    >
      {(label || description) && (
        <div className="min-w-0">
          {label && (
            <div
              className={`text-xs font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}
            >
              {label}
            </div>
          )}
          {description && (
            <div
              className={`text-[11px] leading-snug mt-0.5 ${
                isLight ? 'text-slate-600' : 'text-slate-400'
              }`}
            >
              {description}
            </div>
          )}
        </div>
      )}

      <span
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border p-0.5 transition-colors duration-200 ${
          checked
            ? 'bg-emerald-500/85 border-emerald-300/60 shadow-[0_0_18px_rgba(16,185,129,0.38)]'
            : isLight
            ? 'bg-slate-900/15 border-slate-900/15'
            : 'bg-white/12 border-white/20'
        }`}
      >
        <motion.span
          layout={!prefersReducedMotion}
          transition={
            prefersReducedMotion
              ? { duration: 0.01 }
              : { type: 'spring', stiffness: 420, damping: 28 }
          }
          className="inline-block h-5.5 w-5.5 rounded-full bg-white shadow-md"
          style={{
            marginLeft: checked ? 'auto' : 0,
            marginRight: checked ? 0 : 'auto',
          }}
        />
      </span>
    </button>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. LiquidGlassSlider                                                       */
/* -------------------------------------------------------------------------- */
export interface LiquidGlassSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  isLight?: boolean;
  onChange: (value: number) => void;
}

export const LiquidGlassSlider: React.FC<LiquidGlassSliderProps> = ({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '%',
  isLight = false,
  onChange,
}) => {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={id}
          className={`text-[11px] font-semibold ${
            isLight ? 'text-slate-700' : 'text-slate-300'
          }`}
        >
          {label}
        </label>
        <span
          className={`text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-md ${
            isLight
              ? 'bg-slate-900/[0.06] text-slate-800'
              : 'bg-white/[0.08] text-white/90'
          }`}
        >
          {value}
          {unit}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="lg-slider"
      />
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. LiquidGlassSegmentedControl                                             */
/* -------------------------------------------------------------------------- */
export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
}

export interface LiquidGlassSegmentedControlProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  isLight?: boolean;
  liquidGlass?: boolean;
  className?: string;
}

export function LiquidGlassSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  isLight = false,
  liquidGlass = true,
  className = '',
}: LiquidGlassSegmentedControlProps<T>) {
  const layoutGroupId = useId();
  const prefersReducedMotion = useReducedMotion();

  return (
    <div
      role="tablist"
      className={`inline-flex items-center p-1 rounded-2xl border gap-1 ${
        liquidGlass
          ? isLight
            ? 'bg-white/55 border-white/75 backdrop-blur-xl shadow-sm'
            : 'bg-white/[0.07] border-white/15 backdrop-blur-xl'
          : isLight
          ? 'bg-neutral-100 border-neutral-200'
          : 'bg-[#12141c] border-[#262934]'
      } ${className}`}
    >
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.id)}
            className={`relative px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer ${
              active
                ? isLight
                  ? 'text-slate-950'
                  : 'text-white'
                : isLight
                ? 'text-slate-600 hover:text-slate-900'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {active && (
              <motion.span
                layoutId={`seg-${layoutGroupId}`}
                transition={
                  prefersReducedMotion
                    ? { duration: 0.01 }
                    : { type: 'spring', stiffness: 420, damping: 32 }
                }
                className={`absolute inset-0 rounded-xl border ${
                  liquidGlass
                    ? isLight
                      ? 'bg-white/90 border-white shadow-sm'
                      : 'bg-white/16 border-white/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                    : isLight
                    ? 'bg-white border-neutral-200 shadow-sm'
                    : 'bg-white/12 border-white/15'
                }`}
              />
            )}
            <span className="relative z-10 flex items-center gap-1.5">
              {opt.icon}
              <span>{opt.label}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. LiquidGlassDropdown                                                     */
/* -------------------------------------------------------------------------- */
export interface DropdownOption<T extends string> {
  value: T;
  label: string;
  subtitle?: string;
}

export interface LiquidGlassDropdownProps<T extends string> {
  options: DropdownOption<T>[];
  value: T;
  onChange: (value: T) => void;
  isLight?: boolean;
  liquidGlass?: boolean;
  placeholder?: string;
  className?: string;
}

export function LiquidGlassDropdown<T extends string>({
  options,
  value,
  onChange,
  isLight = false,
  liquidGlass = true,
  placeholder = 'Select...',
  className = '',
}: LiquidGlassDropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onEsc);
    };
  }, []);

  const current = options.find((o) => o.value === value);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        aria-expanded={open}
        className={`w-full min-h-[40px] px-3.5 py-2 rounded-2xl border flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer transition-all ${
          liquidGlass
            ? isLight
              ? 'bg-white/65 border-white/80 text-slate-900 hover:bg-white/85 backdrop-blur-xl'
              : 'bg-white/[0.08] border-white/18 text-white hover:bg-white/[0.13] backdrop-blur-xl'
            : isLight
            ? 'bg-white border-neutral-300 text-neutral-900'
            : 'bg-[#141720] border-[#282c38] text-white'
        }`}
      >
        <span className="truncate">{current ? current.label : placeholder}</span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="absolute left-0 right-0 mt-1.5 z-50"
          >
            <LiquidGlassSurface
              enabled={liquidGlass}
              isLight={isLight}
              elevated
              className="p-1.5 rounded-2xl max-h-60 overflow-y-auto"
            >
              {options.map((opt) => {
                const selected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-xl text-xs transition-colors cursor-pointer ${
                      selected
                        ? isLight
                          ? 'bg-slate-900 text-white font-bold'
                          : 'bg-white text-slate-950 font-bold'
                        : isLight
                        ? 'text-slate-800 hover:bg-slate-900/[0.06] font-medium'
                        : 'text-slate-200 hover:bg-white/[0.08] font-medium'
                    }`}
                  >
                    <div>{opt.label}</div>
                    {opt.subtitle && (
                      <div className="text-[10px] opacity-70 mt-0.5">{opt.subtitle}</div>
                    )}
                  </button>
                );
              })}
            </LiquidGlassSurface>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 6. LiquidGlassDialog                                                       */
/* -------------------------------------------------------------------------- */
export interface LiquidGlassDialogProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  isLight?: boolean;
  liquidGlass?: boolean;
  maxWidthClass?: string;
  children: React.ReactNode;
}

export const LiquidGlassDialog: React.FC<LiquidGlassDialogProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  isLight = false,
  liquidGlass = true,
  maxWidthClass = 'max-w-lg',
  children,
}) => {
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-md"
        >
          <motion.div
            initial={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.96, y: 12 }
            }
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.97, y: 8 }
            }
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className={`w-full ${maxWidthClass} max-h-[90vh] flex flex-col`}
          >
            <LiquidGlassSurface
              enabled={liquidGlass}
              isLight={isLight}
              elevated
              className="flex flex-col max-h-[90vh]"
            >
              {(title || subtitle) && (
                <div
                  className={`px-6 py-4 border-b flex items-center justify-between gap-3 ${
                    isLight ? 'border-slate-900/10' : 'border-white/10'
                  }`}
                >
                  <div>
                    {title && (
                      <h3
                        className={`text-sm font-extrabold ${
                          isLight ? 'text-slate-900' : 'text-white'
                        }`}
                      >
                        {title}
                      </h3>
                    )}
                    {subtitle && (
                      <p
                        className={`text-[11px] mt-0.5 ${
                          isLight ? 'text-slate-600' : 'text-slate-400'
                        }`}
                      >
                        {subtitle}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close dialog"
                    className={`p-2 rounded-xl transition-colors cursor-pointer ${
                      isLight
                        ? 'text-slate-600 hover:bg-slate-900/10'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
              <div className="overflow-y-auto flex-1">{children}</div>
            </LiquidGlassSurface>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/* -------------------------------------------------------------------------- */
/* 7. LiquidGlassTooltip                                                      */
/* -------------------------------------------------------------------------- */
export interface LiquidGlassTooltipProps {
  content: string;
  isLight?: boolean;
  children: React.ReactNode;
}

export const LiquidGlassTooltip: React.FC<LiquidGlassTooltipProps> = ({
  content,
  isLight = false,
  children,
}) => {
  const [visible, setVisible] = useState(false);

  return (
    <div
      className="relative inline-flex"
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
      onFocus={() => setVisible(true)}
      onBlur={() => setVisible(false)}
    >
      {children}
      {visible && (
        <div
          role="tooltip"
          className={`pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2.5 py-1 rounded-lg text-[10px] font-semibold whitespace-nowrap z-50 border shadow-lg backdrop-blur-xl ${
            isLight
              ? 'bg-white/95 border-slate-200 text-slate-900'
              : 'bg-slate-900/95 border-white/20 text-white'
          }`}
        >
          {content}
        </div>
      )}
    </div>
  );
};
