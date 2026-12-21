import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Lock,
  Mail,
  RefreshCw,
} from 'lucide-react';
import { AuthSnapshot } from '../../types';
import {
  completePasswordReset,
  getRuntimeInfo,
  loginWithEmail,
  requestPasswordReset,
  testAndSaveBackendUrl,
} from '../../services/studioApi';
import { useAppearance } from '../../context/AppearanceContext';
import { LiquidGlassSurface } from '../../components/LiquidGlassSurface';
import { LiquidGlassButton } from '../../components/LiquidGlassButton';
import { LiquidGlassInput } from '../../components/LiquidGlassPrimitives';
import { AppleOnboardingWizard } from '../onboarding/AppleOnboardingWizard';
import { toStudioTheme } from '../../styles/appearanceTheme';
import { navigateToPath } from '../../utils/router';

type AuthMode = 'login' | 'register' | 'forgot' | 'reset';

interface AuthScreenProps {
  backendReachable: boolean;
  needsAdminBootstrap: boolean;
  initialResetToken?: string | null;
  initialMode?: 'login' | 'register';
  initialInviteCode?: string | null;
  onBackToSite?: () => void;
  onModeChange?: (mode: 'login' | 'register') => void;
  onAuthenticated: (snapshot: AuthSnapshot) => void;
  onBackendConnected: () => Promise<void>;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  backendReachable,
  needsAdminBootstrap,
  initialResetToken = null,
  initialMode,
  initialInviteCode = null,
  onBackToSite,
  onModeChange,
  onAuthenticated,
  onBackendConnected,
}) => {
  const { appearance, isLight } = useAppearance();
  const [mode, setMode] = useState<AuthMode>(() => {
    if (initialResetToken) return 'reset';
    if (needsAdminBootstrap) return 'register';
    if (initialMode) return initialMode;
    return 'login';
  });

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetToken, setResetToken] = useState(initialResetToken || '');
  const [showPassword, setShowPassword] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const [showServerPanel, setShowServerPanel] = useState(!backendReachable);
  const [backendUrlInput, setBackendUrlInput] = useState(() => getRuntimeInfo().backendUrl);
  const [isTestingBackend, setIsTestingBackend] = useState(false);

  useEffect(() => {
    if (initialResetToken) {
      setResetToken(initialResetToken);
      setMode('reset');
    } else if (initialMode && mode !== 'forgot' && mode !== 'reset') {
      setMode(initialMode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialResetToken, initialMode]);

  useEffect(() => {
    if (!backendReachable) {
      setShowServerPanel(true);
    }
  }, [backendReachable]);

  const switchMode = (next: AuthMode, prefillEmail?: string) => {
    setMode(next);
    if (typeof prefillEmail === 'string' && prefillEmail) {
      setEmail(prefillEmail);
    }
    setErrorMsg(null);
    setInfoMsg(null);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    if (next === 'login' || next === 'register') {
      onModeChange?.(next);
    }
  };

  // Launch the dedicated 7-step Onboarding Wizard for Create Account or First-Time Admin Bootstrap
  if (mode === 'register') {
    return (
      <AppleOnboardingWizard
        needsAdminBootstrap={needsAdminBootstrap}
        initialInviteCode={initialInviteCode}
        onSwitchToSignIn={(prefillEmail) => switchMode('login', prefillEmail)}
        onCompleteOnboarding={({ user, appearance: nextApp, keyStatus, channels, importedPosts }) => {
          onAuthenticated({
            authenticated: true,
            isNewUser: true,
            user,
            keyStatus,
            channels,
            scheduledPosts: importedPosts,
            preferences: {
              appName: user.companyName || 'AutoBuffer',
              appSubtitle: 'Video Schedule Studio',
              avatarUrl: '',
              theme: toStudioTheme(nextApp.appearanceMode),
              liquidGlass: nextApp.enableLiquidGlass,
              sidebarCollapsed: false,
              appearance: nextApp,
            },
          });
        }}
      />
    );
  }

  const handleTestBackend = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsTestingBackend(true);
    setErrorMsg(null);
    setInfoMsg(null);
    const res = await testAndSaveBackendUrl(backendUrlInput);
    setIsTestingBackend(false);
    if (!res.success) {
      setErrorMsg(res.error || 'Could not reach the studio backend URL.');
      return;
    }
    setInfoMsg('Connected to AutoBuffer backend server.');
    setShowServerPanel(false);
    await onBackendConnected();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!backendReachable) {
      setShowServerPanel(true);
      setErrorMsg('Connect a Studio backend server URL first to sign in.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (mode === 'login') {
        const res = await loginWithEmail(email, password);
        if (!res.success || !res.user) {
          setErrorMsg(res.error || 'Invalid email or password.');
          return;
        }
        onAuthenticated(res);
      } else if (mode === 'forgot') {
        const res = await requestPasswordReset(email);
        if (!res.success) {
          setErrorMsg(res.error || 'Could not send reset request.');
          return;
        }
        setInfoMsg(
          res.message ||
            'If an account exists for that email, a password reset link has been processed.'
        );
      } else if (mode === 'reset') {
        if (password !== confirmPassword) {
          setErrorMsg('Passwords do not match.');
          return;
        }
        const res = await completePasswordReset(resetToken, password);
        if (!res.success || !res.user) {
          setErrorMsg(res.error || 'Invalid or expired reset link.');
          return;
        }
        onAuthenticated(res);
      }
    } catch {
      setErrorMsg('Could not reach authentication service. Check your connection.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-screen flex flex-col justify-between p-4 sm:p-6 select-none">
      {/* Subtle Top Link Row */}
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between gap-4 pt-safe">
        {onBackToSite ? (
          <button
            type="button"
            onClick={onBackToSite}
            className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to website</span>
          </button>
        ) : (
          <span />
        )}

        <button
          type="button"
          onClick={() => setShowServerPanel((v) => !v)}
          className="text-[12px] font-medium text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
        >
          {backendReachable ? 'Server' : 'Connect Backend'}
        </button>
      </header>

      {/* Vertically & Horizontally Centered Compact Login Panel */}
      <main className="flex-1 flex items-center justify-center py-6">
        <div className="w-full max-w-[380px] space-y-4">
          {showServerPanel && (
            <LiquidGlassSurface
              material="frosted"
              enabled={appearance.enableLiquidGlass}
              isLight={isLight}
              elevated
              className="p-4"
            >
              <form onSubmit={handleTestBackend} className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                    Studio Backend URL
                  </span>
                  <span className="text-[11px] text-[var(--text-tertiary)]">
                    {backendReachable ? 'Online' : 'Required'}
                  </span>
                </div>
                <div className="flex gap-2">
                  <LiquidGlassInput
                    type="url"
                    isLight={isLight}
                    liquidGlass={appearance.enableLiquidGlass}
                    value={backendUrlInput}
                    onChange={(e) => setBackendUrlInput(e.target.value)}
                    placeholder="https://your-autobuffer-api.onrender.com"
                    containerClassName="flex-1"
                  />
                  <LiquidGlassButton
                    type="submit"
                    variant="secondary"
                    size="sm"
                    isLight={isLight}
                    liquidGlass={appearance.enableLiquidGlass}
                    disabled={isTestingBackend}
                  >
                    {isTestingBackend ? 'Testing…' : 'Connect'}
                  </LiquidGlassButton>
                </div>
              </form>
            </LiquidGlassSurface>
          )}

          <LiquidGlassSurface
            material="frosted"
            enabled={appearance.enableLiquidGlass}
            isLight={isLight}
            elevated
            className="p-6 sm:p-7"
          >
            <div className="space-y-5">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-8 h-8 rounded-[9px] font-semibold flex items-center justify-center text-[13px] border shrink-0 ${
                    isLight
                      ? 'bg-[#18181b] text-white border-black/10'
                      : 'bg-white text-[#0b0d12] border-white/30'
                  }`}
                >
                  A
                </div>
                <div>
                  <h1 className="text-[19px] font-semibold tracking-tight text-[var(--text-primary)] leading-tight">
                    {mode === 'login'
                      ? 'Sign In'
                      : mode === 'forgot'
                      ? 'Reset Password'
                      : 'Set New Password'}
                  </h1>
                  <p className="text-[12px] text-[var(--text-tertiary)]">
                    AutoBuffer Studio
                  </p>
                </div>
              </div>

              {initialInviteCode && mode === 'login' && (
                <p className="text-[12px] text-[var(--text-primary)] bg-[var(--control-bg)] border border-[var(--divider-subtle)] rounded-[10px] px-3 py-2">
                  Sign in to accept your workspace invitation.
                </p>
              )}

              <form onSubmit={handleSubmit} className="space-y-3.5">
                {mode !== 'reset' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-email"
                      className="block text-[12px] font-medium text-[var(--text-secondary)]"
                    >
                      Email
                    </label>
                    <LiquidGlassInput
                      id="auth-email"
                      type="email"
                      required
                      autoComplete="email"
                      isLight={isLight}
                      liquidGlass={appearance.enableLiquidGlass}
                      leadingIcon={<Mail className="w-4 h-4" />}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@studio.com"
                    />
                  </div>
                )}

                {mode === 'reset' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-reset-token"
                      className="block text-[12px] font-medium text-[var(--text-secondary)]"
                    >
                      Reset Token
                    </label>
                    <LiquidGlassInput
                      id="auth-reset-token"
                      type="text"
                      required
                      isLight={isLight}
                      liquidGlass={appearance.enableLiquidGlass}
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      placeholder="Paste reset token"
                      className="font-mono"
                    />
                  </div>
                )}

                {mode !== 'forgot' && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="auth-password"
                        className="block text-[12px] font-medium text-[var(--text-secondary)]"
                      >
                        {mode === 'reset' ? 'New Password' : 'Password'}
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => switchMode('forgot')}
                          className="text-[11.5px] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <LiquidGlassInput
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={mode === 'login' ? 1 : 8}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      isLight={isLight}
                      liquidGlass={appearance.enableLiquidGlass}
                      leadingIcon={<Lock className="w-4 h-4" />}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'login' ? 'Password' : 'Minimum 8 characters'}
                      trailingAction={
                        <button
                          type="button"
                          onClick={() => setShowPassword((s) => !s)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="p-1 text-[var(--text-tertiary)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      }
                    />
                  </div>
                )}

                {mode === 'reset' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-confirm-password"
                      className="block text-[12px] font-medium text-[var(--text-secondary)]"
                    >
                      Confirm Password
                    </label>
                    <LiquidGlassInput
                      id="auth-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      isLight={isLight}
                      liquidGlass={appearance.enableLiquidGlass}
                      leadingIcon={<Lock className="w-4 h-4" />}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                    />
                  </div>
                )}

                {errorMsg && (
                  <div
                    role="alert"
                    className="text-[12.5px] text-[var(--semantic-red)] bg-[var(--semantic-red-soft)] rounded-[10px] px-3.5 py-2.5"
                  >
                    {errorMsg}
                  </div>
                )}

                {infoMsg && (
                  <div
                    role="status"
                    className="text-[12.5px] text-[var(--semantic-green)] bg-[var(--semantic-green-soft)] rounded-[10px] px-3.5 py-2.5 flex items-start gap-2"
                  >
                    <Check className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{infoMsg}</span>
                  </div>
                )}

                <LiquidGlassButton
                  type="submit"
                  variant="accent"
                  size="lg"
                  isLight={isLight}
                  liquidGlass={appearance.enableLiquidGlass}
                  disabled={isSubmitting}
                  className="w-full"
                  icon={
                    isSubmitting ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : undefined
                  }
                >
                  {isSubmitting ? (
                    <span>Signing in…</span>
                  ) : (
                    <>
                      <span>
                        {mode === 'login'
                          ? 'Sign In'
                          : mode === 'forgot'
                          ? 'Request Reset Link'
                          : 'Update Password'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 ml-1" />
                    </>
                  )}
                </LiquidGlassButton>
              </form>

              {(mode === 'forgot' || mode === 'reset') && (
                <div className="pt-2 border-t border-[var(--divider-subtle)] text-xs">
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="flex items-center gap-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to sign in</span>
                  </button>
                </div>
              )}
            </div>
          </LiquidGlassSurface>

          {/* Discreet Create Account Link Below Login Card */}
          <div className="text-center">
            <button
              type="button"
              onClick={() => switchMode('register')}
              className="text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline underline-offset-4 cursor-pointer"
            >
              {needsAdminBootstrap ? 'Set up administrator account' : 'Create Account'}
            </button>
          </div>
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-[var(--text-tertiary)] pb-safe">
        <button
          type="button"
          onClick={() => navigateToPath('/privacy')}
          className="hover:text-[var(--text-primary)] cursor-pointer"
        >
          Privacy Policy
        </button>
        <span aria-hidden="true">·</span>
        <button
          type="button"
          onClick={() => navigateToPath('/terms')}
          className="hover:text-[var(--text-primary)] cursor-pointer"
        >
          Terms of Service
        </button>
      </footer>
    </div>
  );
};
