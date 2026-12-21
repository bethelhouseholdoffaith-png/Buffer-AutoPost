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
      isLight: _isLight,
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
        className={`relative flex items-center rounded-[12px] border transition-[background-color,border-color,box-shadow] duration-150 focus-within:border-[var(--accent-border)] focus-within:ring-2 focus-within:ring-[var(--accent-soft)] ${
          liquidGlass
            ? 'bg-[var(--control-bg)] border-[var(--control-border)] backdrop-blur-xl text-[var(--text-primary)]'
            : 'bg-[var(--solid-bg-elevated)] border-[var(--solid-border)] text-[var(--text-primary)]'
        } ${containerClassName}`}
      >
        {leadingIcon && (
          <span className="pl-3 pr-1 shrink-0 flex items-center text-[var(--text-tertiary)]">
            {leadingIcon}
          </span>
        )}
        <input
          ref={ref}
          className={`w-full bg-transparent px-3.5 py-2.5 text-[13px] font-normal outline-none placeholder:text-[var(--text-tertiary)] text-[var(--text-primary)] ${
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
/* 2. LiquidGlassToggle (Apple Switch — no neon glow)                         */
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
  isLight: _isLight,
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
      className="w-full flex items-center justify-between gap-4 text-left cursor-pointer select-none disabled:opacity-45 disabled:cursor-not-allowed min-h-[40px]"
    >
      {(label || description) && (
        <div className="min-w-0">
          {label && (
            <div className="text-[13px] font-medium text-[var(--text-primary)]">{label}</div>
          )}
          {description && (
            <div className="text-[12px] leading-snug mt-0.5 text-[var(--text-secondary)]">
              {description}
            </div>
          )}
        </div>
      )}

      <span
        className={`relative inline-flex h-[26px] w-[44px] shrink-0 items-center rounded-full p-[2px] transition-colors duration-200 border ${
          checked
            ? 'bg-[var(--semantic-green)] border-transparent'
            : 'bg-[var(--control-bg-active)] border-[var(--control-border)]'
        }`}
      >
        <motion.span
          layout={!prefersReducedMotion}
          transition={
            prefersReducedMotion
              ? { duration: 0.01 }
              : { type: 'spring', stiffness: 340, damping: 32 }
          }
          className="inline-block h-[20px] w-[20px] rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,0.28)]"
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
  isLight: _isLight,
  onChange,
}) => {
  const id = useId();
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={id}
          className="text-[12px] font-medium text-[var(--text-secondary)]"
        >
          {label}
        </label>
        <span className="text-[12px] font-medium tabular-nums text-[var(--text-primary)]">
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
      className={`inline-flex items-center p-[3px] rounded-[11px] border gap-0.5 max-w-full overflow-x-auto no-scrollbar ${
        liquidGlass
          ? 'bg-[var(--control-bg)] border-[var(--divider-subtle)] backdrop-blur-xl'
          : 'bg-[var(--solid-bg-elevated)] border-[var(--solid-border)]'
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
            className={`relative px-3 py-1.5 min-h-[30px] rounded-[8px] text-[12px] whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer ${
              active
                ? 'font-semibold text-[var(--text-primary)]'
                : 'font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {active && (
              <motion.span
                layoutId={`seg-${layoutGroupId}`}
                transition={
                  prefersReducedMotion
                    ? { duration: 0.01 }
                    : { type: 'spring', stiffness: 310, damping: 32 }
                }
                className={`absolute inset-0 rounded-[8px] border ${
                  isLight
                    ? 'bg-white border-black/[0.06] shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
                    : 'bg-[var(--nav-active-bg)] border-[var(--nav-active-border)] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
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
        className={`w-full min-h-[38px] px-3.5 py-2 rounded-[11px] border flex items-center justify-between gap-2 text-[13px] font-medium cursor-pointer transition-colors ${
          liquidGlass
            ? 'bg-[var(--control-bg)] border-[var(--control-border)] text-[var(--text-primary)] hover:bg-[var(--control-bg-hover)] backdrop-blur-xl'
            : 'bg-[var(--solid-bg-elevated)] border-[var(--solid-border)] text-[var(--text-primary)]'
        }`}
      >
        <span className="truncate">{current ? current.label : placeholder}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 text-[var(--text-secondary)] transition-transform duration-150 ${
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
            transition={{ duration: prefersReducedMotion ? 0.08 : 0.34, ease: [0.22, 1, 0.36, 1] }}
            className="absolute left-0 right-0 mt-1.5 z-50"
          >
            <LiquidGlassSurface
              material="liquid"
              enabled={liquidGlass}
              isLight={isLight}
              elevated
              className="p-1.5 rounded-[14px] max-h-60 overflow-y-auto"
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
                    className={`w-full text-left px-3 py-2 rounded-[9px] text-[13px] transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[var(--accent)] text-white font-medium'
                        : 'text-[var(--text-primary)] hover:bg-[var(--control-bg-hover)] font-normal'
                    }`}
                  >
                    <div>{opt.label}</div>
                    {opt.subtitle && (
                      <div className={`text-[11px] mt-0.5 ${selected ? 'text-white/80' : 'text-[var(--text-secondary)]'}`}>
                        {opt.subtitle}
                      </div>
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
          transition={{ duration: prefersReducedMotion ? 0.1 : 0.42, ease: [0.22, 1, 0.36, 1] }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-md"
        >
          <motion.div
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 10 }}
            transition={{ duration: prefersReducedMotion ? 0.1 : 0.56, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className={`w-full ${maxWidthClass} max-h-[90vh] flex flex-col`}
          >
            <LiquidGlassSurface
              material="frosted"
              enabled={liquidGlass}
              isLight={isLight}
              elevated
              className="flex flex-col max-h-[90vh]"
            >
              {(title || subtitle) && (
                <div className="px-6 py-4 border-b border-[var(--divider-subtle)] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    {title && (
                      <h3 className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] truncate">
                        {title}
                      </h3>
                    )}
                    {subtitle && (
                      <p className="text-[12px] mt-0.5 text-[var(--text-secondary)] truncate">
                        {subtitle}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close dialog"
                    className="w-9 h-9 min-w-[36px] min-h-[36px] sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--control-bg-hover)] hover:text-[var(--text-primary)] transition-colors cursor-pointer shrink-0"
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
          className={`pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2.5 py-1 rounded-[8px] text-[11px] font-medium whitespace-nowrap z-50 liquid-glass ${
            isLight ? 'text-slate-900' : 'text-[var(--text-primary)]'
          }`}
        >
          {content}
        </div>
      )}
    </div>
  );
};
