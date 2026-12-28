import React, { useState, useEffect } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { BufferChannel, BufferRateLimitInfo, KeyStatus } from '../../types';
import { LiquidGlassSurface } from '../../components/LiquidGlassSurface';
import { clearIntegrationKey, connectBufferKey } from '../../services/studioApi';

interface OnboardingModalProps {
  isOpen: boolean;
  isFirstVisitBlocking: boolean;
  keyStatus: KeyStatus;
  theme?: 'black' | 'charcoal' | 'light';
  liquidGlass?: boolean;
  onClose?: () => void;
  onBufferConnected: (payload: {
    channels: BufferChannel[];
    rateLimit?: BufferRateLimitInfo;
    maskedKey?: string;
  }) => void;
  onKeyCleared: (target: 'buffer', updatedStatus: KeyStatus) => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  isOpen,
  isFirstVisitBlocking,
  keyStatus,
  theme = 'black',
  liquidGlass = false,
  onClose,
  onBufferConnected,
  onKeyCleared,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const isLight = theme === 'light';

  const [bufferInput, setBufferInput] = useState('');
  const [showBufferKey, setShowBufferKey] = useState(false);
  const [isValidating, setIsValidating] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setBufferInput('');
      setShowBufferKey(false);
      setConfirmDisconnect(false);
      setErrorMsg(null);
      setSuccessMsg(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || isFirstVisitBlocking || !onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isValidating) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isFirstVisitBlocking, isValidating, onClose]);

  if (!isOpen) return null;

  const handleSubmitBuffer = async (e: React.FormEvent) => {
    e.preventDefault();
    const submitted = bufferInput.trim();
    if (!submitted) {
      setErrorMsg('Please enter your Buffer API key.');
      return;
    }

    setIsValidating(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const result = await connectBufferKey(submitted);
      setBufferInput('');
      setShowBufferKey(false);

      if (!result.success) {
        setErrorMsg(result.error || 'Buffer key could not be verified. Check the key and try again.');
        setIsValidating(false);
        return;
      }

      onBufferConnected({
        channels: result.channels || [],
        rateLimit: result.rateLimit,
        maskedKey: result.maskedKey,
      });

      setIsValidating(false);
      setSuccessMsg('Buffer API key verified and encrypted on your account.');
      setTimeout(() => {
        onClose?.();
      }, 360);
    } catch {
      setBufferInput('');
      setShowBufferKey(false);
      setIsValidating(false);
      setErrorMsg('Buffer key could not be verified. Check the key and try again.');
    }
  };

  const handleClearBuffer = async () => {
    setIsClearing(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const updated = await clearIntegrationKey('buffer');
      onKeyCleared('buffer', updated);
      setConfirmDisconnect(false);
      setSuccessMsg('Buffer key disconnected.');
    } catch {
      setErrorMsg('Could not disconnect key. Please try again.');
    } finally {
      setIsClearing(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-heading"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/75 backdrop-blur-md"
    >
      <motion.div
        initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.985 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-md"
      >
        <LiquidGlassSurface
          enabled={liquidGlass}
          isLight={isLight}
          className="rounded-2xl overflow-hidden"
        >
          <div
            className={`px-6 py-4 border-b flex items-center justify-between ${
              isLight ? 'border-neutral-200' : 'border-[#1d1f26]'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <span
                className={`text-xs font-semibold tracking-wide ${
                  isLight ? 'text-neutral-700' : 'text-[#c9ccd4]'
                }`}
              >
                Buffer Integration
              </span>
            </div>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                disabled={isValidating}
                aria-label="Close Buffer setup"
                className={`p-1.5 rounded-lg transition cursor-pointer ${
                  isLight
                    ? 'text-neutral-500 hover:text-black hover:bg-neutral-100'
                    : 'text-[#8e929c] hover:text-white hover:bg-white/5'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <form onSubmit={handleSubmitBuffer} className="p-6 space-y-6">
            <div className="space-y-4">
              <div className="space-y-1.5">
                <h2
                  id="onboarding-heading"
                  className={`text-xl font-bold tracking-tight ${
                    isLight ? 'text-neutral-950' : 'text-white'
                  }`}
                >
                  Connect Buffer
                </h2>
                <p
                  className={`text-xs leading-relaxed ${
                    isLight ? 'text-neutral-600' : 'text-[#9ea3ae]'
                  }`}
                >
                  Your Buffer API key syncs connected channels, queue slots, analytics, and video
                  publishing across your devices.
                </p>
              </div>

              {keyStatus.hasBufferKey && (
                <div
                  className={`px-3.5 py-2.5 rounded-xl border space-y-2 text-xs ${
                    isLight
                      ? 'border-neutral-200 bg-neutral-50 text-neutral-800'
                      : 'border-[#252832] bg-[#12141a] text-[#e5e5e5]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 font-medium">
                      <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      <span>
                        Connected{keyStatus.bufferKeyMask ? ` (${keyStatus.bufferKeyMask})` : ''}
                      </span>
                    </span>
                    {!confirmDisconnect && (
                      <button
                        type="button"
                        disabled={isClearing}
                        onClick={() => setConfirmDisconnect(true)}
                        className="text-rose-500 hover:underline font-medium flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                  {confirmDisconnect && (
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
                      <span className="text-[11px] opacity-80">Remove stored Buffer key?</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmDisconnect(false)}
                          className="text-[11px] font-medium hover:underline cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isClearing}
                          onClick={handleClearBuffer}
                          className="text-[11px] font-semibold text-rose-500 hover:underline cursor-pointer"
                        >
                          {isClearing ? 'Removing…' : 'Confirm'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="buffer-api-key-input"
                    className={`text-xs font-semibold ${
                      isLight ? 'text-neutral-800' : 'text-[#d4d4d8]'
                    }`}
                  >
                    Buffer API Key
                  </label>
                  <a
                    href="https://publish.buffer.com/settings/api"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`text-[11px] font-medium flex items-center gap-1 hover:underline ${
                      isLight
                        ? 'text-neutral-600 hover:text-black'
                        : 'text-[#9ea3ae] hover:text-white'
                    }`}
                  >
                    <span>Get Buffer key</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                <div className="relative">
                  <input
                    id="buffer-api-key-input"
                    type={showBufferKey ? 'text' : 'password'}
                    autoComplete="off"
                    spellCheck={false}
                    value={bufferInput}
                    onChange={(e) => {
                      setBufferInput(e.target.value);
                      setErrorMsg(null);
                    }}
                    placeholder={
                      keyStatus.hasBufferKey
                        ? 'Enter a new Buffer key to replace existing'
                        : 'Paste your Buffer Personal Access Token'
                    }
                    className={`w-full px-3.5 py-2.5 pr-11 text-xs font-mono rounded-xl border transition focus:outline-none ${
                      isLight
                        ? 'border-neutral-300 bg-white text-neutral-900 focus:border-black placeholder:text-neutral-400'
                        : 'border-[#282b34] bg-[#121318] text-white focus:border-white placeholder:text-[#555966]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowBufferKey((s) => !s)}
                    aria-label={showBufferKey ? 'Hide key' : 'Show key'}
                    className={`absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md cursor-pointer ${
                      isLight
                        ? 'text-neutral-500 hover:text-black'
                        : 'text-[#8e929c] hover:text-white'
                    }`}
                  >
                    {showBufferKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                <p
                  className={`text-[11px] flex items-center gap-1.5 ${
                    isLight ? 'text-neutral-500' : 'text-[#7b808c]'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>Encrypted with AES-256-GCM at rest and kept strictly on the server.</span>
                </p>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/25 rounded-xl px-3.5 py-2.5"
                >
                  {errorMsg}
                </div>
              )}

              {successMsg && (
                <p className="text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3.5 py-2.5">
                  {successMsg}
                </p>
              )}
            </div>

            <div className="pt-2 flex items-center justify-end gap-3">
              {onClose && !isFirstVisitBlocking && (
                <button
                  type="button"
                  disabled={isValidating}
                  onClick={onClose}
                  className={`px-4 py-2 rounded-xl text-xs font-medium cursor-pointer ${
                    isLight ? 'text-neutral-600 hover:text-black' : 'text-[#9ea3ae] hover:text-white'
                  }`}
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={isValidating}
                className={`px-5 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer disabled:opacity-50 active:scale-[0.98] ${
                  isLight
                    ? 'bg-black text-white hover:bg-neutral-800'
                    : 'bg-white text-black hover:bg-neutral-200'
                }`}
              >
                {isValidating ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Verifying...</span>
                  </>
                ) : (
                  <>
                    <span>{keyStatus.hasBufferKey ? 'Update Buffer Key' : 'Connect Buffer'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </div>
          </form>
        </LiquidGlassSurface>
      </motion.div>
    </div>
  );
};
