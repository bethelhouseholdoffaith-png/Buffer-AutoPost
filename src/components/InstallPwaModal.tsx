import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Info,
  Monitor,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { LiquidGlassDialog } from './LiquidGlassPrimitives';
import { LiquidGlassButton } from './LiquidGlassButton';
import { useAppearance } from '../context/AppearanceContext';
import type { UsePWAInstallResult } from '../hooks/usePWAInstall';

interface InstallPwaModalProps {
  isOpen: boolean;
  onClose: () => void;
  pwa: UsePWAInstallResult;
  theme?: 'black' | 'charcoal' | 'light';
  liquidGlass?: boolean;
}

export const InstallPwaModal: React.FC<InstallPwaModalProps> = ({
  isOpen,
  onClose,
  pwa,
  theme = 'black',
  liquidGlass = true,
}) => {
  const { isLight: appearanceIsLight } = useAppearance();
  const isLight = appearanceIsLight || theme === 'light';
  const [copied, setCopied] = useState(false);

  const { guide, isInstalled, canPromptNatively, promptOutcome, promptInstall } = pwa;
  const isMobileOs = guide.os === 'ios' || guide.os === 'ipados' || guide.os === 'android';

  const handleCopyGuide = async () => {
    try {
      await navigator.clipboard.writeText(guide.copyText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors in restricted frames
    }
  };

  return (
    <LiquidGlassDialog
      isOpen={isOpen}
      onClose={onClose}
      isLight={isLight}
      liquidGlass={liquidGlass}
      maxWidthClass="max-w-md"
      title="Install AutoBuffer Studio"
      subtitle={guide.environmentLabel}
    >
      <div className="p-6 space-y-5">
        <div className="space-y-2.5 text-center">
          <div
            className={`w-14 h-14 rounded-[16px] font-semibold flex items-center justify-center text-[22px] mx-auto border ${
              isLight
                ? 'bg-[#1d1d1f] text-white border-black/10'
                : 'bg-white/95 text-[#0b0d12] border-white/40'
            }`}
          >
            A
          </div>
          <div className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--text-tertiary)]">
            {isMobileOs ? (
              <Smartphone className="w-3.5 h-3.5" />
            ) : (
              <Monitor className="w-3.5 h-3.5" />
            )}
            <span>Detected: {guide.environmentLabel}</span>
          </div>
          <h3 className="text-[17px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
            {guide.title}
          </h3>
          <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
            {guide.subtitle}
          </p>
        </div>

        {isInstalled ? (
          <div className="p-4 rounded-[14px] bg-[var(--semantic-green-soft)] text-[13px] text-[var(--semantic-green)] text-center font-medium flex items-center justify-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>AutoBuffer Studio is installed on this device.</span>
          </div>
        ) : canPromptNatively ? (
          <div className="space-y-3">
            <LiquidGlassButton
              variant="accent"
              size="lg"
              isLight={isLight}
              liquidGlass={liquidGlass}
              onClick={promptInstall}
              icon={<Download className="w-4 h-4" />}
              className="w-full"
            >
              Install App
            </LiquidGlassButton>
            <p className="text-[11.5px] text-center text-[var(--text-tertiary)]">
              Uses your browser’s built-in installation dialog. Nothing completes until confirmed.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="p-4 rounded-[14px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] space-y-2.5 text-[13px]">
              <ol className="space-y-2.5 text-[var(--text-secondary)] list-decimal list-inside">
                {guide.steps.map((step, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {step}
                  </li>
                ))}
              </ol>
            </div>

            {guide.note && (
              <div className="p-3 rounded-[12px] bg-[var(--accent-soft)] text-[12px] text-[var(--text-primary)] flex items-start gap-2">
                <Info className="w-3.5 h-3.5 text-[var(--accent)] shrink-0 mt-0.5" />
                <span>{guide.note}</span>
              </div>
            )}
          </div>
        )}

        {promptOutcome === 'dismissed' && !isInstalled && (
          <p className="text-[12px] text-center text-[var(--text-secondary)]">
            Installation was dismissed. You can run it anytime from the browser menu.
          </p>
        )}

        {!isInstalled && guide.steps.length > 0 && (
          <div className="flex items-center justify-between gap-2 pt-1">
            <LiquidGlassButton
              variant="secondary"
              size="sm"
              isLight={isLight}
              liquidGlass={liquidGlass}
              icon={copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              onClick={handleCopyGuide}
            >
              {copied ? 'Copied Steps' : 'Copy Steps'}
            </LiquidGlassButton>

            <LiquidGlassButton
              variant="ghost"
              size="sm"
              isLight={isLight}
              liquidGlass={liquidGlass}
              onClick={onClose}
            >
              Dismiss
            </LiquidGlassButton>
          </div>
        )}

        <div className="pt-3 border-t border-[var(--divider-subtle)] flex items-center justify-center gap-1.5 text-[11.5px] text-[var(--text-tertiary)]">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          <span>Uses existing app manifest, icons, and offline cache</span>
        </div>
      </div>
    </LiquidGlassDialog>
  );
};
