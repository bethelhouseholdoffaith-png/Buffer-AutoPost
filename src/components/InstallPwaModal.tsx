import React, { useState, useEffect } from 'react';
import { X, Download, Smartphone, Share, PlusSquare, ShieldCheck } from 'lucide-react';
import { LiquidGlassSurface } from './LiquidGlassSurface';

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
  liquidGlass = false,
}) => {
  const [deferredPrompt, setDeferredPrompt] = useState<any | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const isLight = theme === 'light';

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

  if (!isOpen) return null;

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const result = await deferredPrompt.userChoice;
    if (result.outcome === 'accepted') {
      setIsInstalled(true);
    }
    setDeferredPrompt(null);
  };

  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 overflow-y-auto bg-black/85 backdrop-blur-md flex items-center justify-center p-4 select-none"
    >
      <div className="w-full max-w-md">
        <LiquidGlassSurface
          enabled={liquidGlass}
          isLight={isLight}
          className="rounded-2xl overflow-hidden"
        >
          {/* Header */}
          <div
            className={`px-6 py-4 border-b flex items-center justify-between ${
              isLight ? 'border-neutral-200' : 'border-[#1c1e24]'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <Smartphone className="w-4 h-4" />
              <h2 className="text-sm font-bold tracking-tight">Install AutoBuffer Studio</h2>
            </div>
            <button
              onClick={onClose}
              aria-label="Close install dialog"
              className={`p-1 rounded-lg transition cursor-pointer ${
                isLight ? 'text-neutral-500 hover:text-black' : 'text-[#737373] hover:text-white'
              }`}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="p-6 space-y-5">
            <div className="space-y-2 text-center">
              <div className="w-14 h-14 rounded-2xl bg-white text-black font-black flex items-center justify-center text-xl mx-auto shadow-lg">
                B
              </div>
              <h3 className="text-base font-bold text-white">Add to Home Screen</h3>
              <p className="text-xs text-[#9ea3ae] leading-relaxed">
                Launch AutoBuffer Video Studio instantly like a native app with full screen view, offline shell caching, and fast access.
              </p>
            </div>

            {isInstalled ? (
              <div className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-300 text-center font-semibold">
                AutoBuffer is already installed on your device!
              </div>
            ) : deferredPrompt ? (
              <button
                type="button"
                onClick={handleInstallClick}
                className={`w-full py-3 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer ${
                  isLight ? 'bg-black text-white hover:bg-neutral-800' : 'bg-white text-black hover:bg-neutral-200'
                }`}
              >
                <Download className="w-4 h-4" />
                <span>Install App Now</span>
              </button>
            ) : isIos ? (
              <div
                className={`p-4 rounded-xl border space-y-3 text-xs ${
                  isLight ? 'border-neutral-200 bg-neutral-50' : 'border-[#22242b] bg-[#111318]'
                }`}
              >
                <p className="font-semibold text-white">How to install on iOS Safari:</p>
                <ol className="space-y-2 text-[#9ea3ae] list-decimal list-inside">
                  <li className="flex items-center gap-2">
                    <span>Tap the</span>
                    <Share className="w-3.5 h-3.5 text-white inline shrink-0" />
                    <span>Share button in your Safari toolbar.</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span>Scroll down and tap</span>
                    <PlusSquare className="w-3.5 h-3.5 text-white inline shrink-0" />
                    <span>&quot;Add to Home Screen&quot;.</span>
                  </li>
                  <li>Tap &quot;Add&quot; in the top right corner.</li>
                </ol>
              </div>
            ) : (
              <div
                className={`p-4 rounded-xl border space-y-3 text-xs ${
                  isLight ? 'border-neutral-200 bg-neutral-50' : 'border-[#22242b] bg-[#111318]'
                }`}
              >
                <p className="font-semibold text-white">How to install on Android / Desktop:</p>
                <p className="text-[#9ea3ae] leading-relaxed">
                  Open your browser menu (three dots in the top right) and select <strong className="text-white">&quot;Install app&quot;</strong> or <strong className="text-white">&quot;Add to Home screen&quot;</strong>.
                </p>
              </div>
            )}

            <div className="pt-2 border-t border-[#1a1c24] flex items-center justify-center gap-1.5 text-[11px] text-[#7b808c]">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Secure standalone PWA container</span>
            </div>
          </div>
        </LiquidGlassSurface>
      </div>
    </div>
  );
};
