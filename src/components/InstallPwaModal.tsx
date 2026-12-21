import React, { useState, useEffect } from 'react';
import { Download, Share, PlusSquare, ShieldCheck } from 'lucide-react';
import { LiquidGlassDialog } from './LiquidGlassPrimitives';
import { LiquidGlassButton } from './LiquidGlassButton';
import { useAppearance } from '../context/AppearanceContext';

interface InstallPwaModalProps {
  isOpen: boolean;
  onClose: () => void;
  theme?: 'black' | 'charcoal' | 'light';
  liquidGlass?: boolean;
}

export const InstallPwaModal: React.FC<InstallPwaModalProps> = ({
  isOpen,
  onClose,
  theme = 'black',
  liquidGlass = true,
}) => {
  const { isLight: appearanceIsLight } = useAppearance();
  const isLight = appearanceIsLight || theme === 'light';
  const [deferredPrompt, setDeferredPrompt] = useState<any | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);

    if (window.matchMedia('(display-mode: standalone)').matches) {
      setIsInstalled(true);
    }

    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const result = await deferredPrompt.userChoice;
    if (result.outcome === 'accepted') {
      setIsInstalled(true);
    }
    setDeferredPrompt(null);
  };

  const isIos = typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent);

  return (
    <LiquidGlassDialog
      isOpen={isOpen}
      onClose={onClose}
      isLight={isLight}
      liquidGlass={liquidGlass}
      maxWidthClass="max-w-md"
      title="Install AutoBuffer Studio"
      subtitle="Add to your home screen for quick launch"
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
          <h3 className="text-[17px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
            Add to Home Screen
          </h3>
          <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
            Launch AutoBuffer Studio like a native app with full-screen framing and cached wallpapers.
          </p>
        </div>

        {isInstalled ? (
          <div className="p-3.5 rounded-[12px] bg-[var(--semantic-green-soft)] text-[13px] text-[var(--semantic-green)] text-center font-medium">
            AutoBuffer Studio is already installed on this device.
          </div>
        ) : deferredPrompt ? (
          <LiquidGlassButton
            variant="accent"
            size="lg"
            isLight={isLight}
            liquidGlass={liquidGlass}
            onClick={handleInstallClick}
            icon={<Download className="w-4 h-4" />}
            className="w-full"
          >
            Install App Now
          </LiquidGlassButton>
        ) : isIos ? (
          <div className="p-4 rounded-[14px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] space-y-2.5 text-[13px]">
            <p className="font-medium text-[var(--text-primary)]">On iOS Safari:</p>
            <ol className="space-y-2 text-[var(--text-secondary)] list-decimal list-inside">
              <li className="flex items-center gap-2">
                <span>Tap</span>
                <Share className="w-3.5 h-3.5 text-[var(--text-primary)] inline shrink-0" />
                <span>Share in your Safari toolbar.</span>
              </li>
              <li className="flex items-center gap-2">
                <span>Choose</span>
                <PlusSquare className="w-3.5 h-3.5 text-[var(--text-primary)] inline shrink-0" />
                <span>&quot;Add to Home Screen&quot;.</span>
              </li>
              <li>Tap &quot;Add&quot; in the top right corner.</li>
            </ol>
          </div>
        ) : (
          <div className="p-4 rounded-[14px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] space-y-1.5 text-[13px]">
            <p className="font-medium text-[var(--text-primary)]">On Android or Desktop:</p>
            <p className="text-[var(--text-secondary)] leading-relaxed">
              Open your browser menu and select{' '}
              <strong className="font-medium text-[var(--text-primary)]">&quot;Install app&quot;</strong>{' '}
              or{' '}
              <strong className="font-medium text-[var(--text-primary)]">&quot;Add to Home screen&quot;</strong>.
            </p>
          </div>
        )}

        <div className="pt-3 border-t border-[var(--divider-subtle)] flex items-center justify-center gap-1.5 text-[11.5px] text-[var(--text-tertiary)]">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          <span>Standalone web app container</span>
        </div>
      </div>
    </LiquidGlassDialog>
  );
};
