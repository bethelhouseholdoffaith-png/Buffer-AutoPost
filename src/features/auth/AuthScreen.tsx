import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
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
  BackendConnectionStatus,
  completePasswordReset,
  loginWithEmail,
  requestPasswordReset,
} from '../../services/studioApi';
import { useAppearance } from '../../context/AppearanceContext';
import { LiquidGlassSurface } from '../../components/LiquidGlassSurface';
import { LiquidGlassButton } from '../../components/LiquidGlassButton';
import { LiquidGlassInput } from '../../components/LiquidGlassPrimitives';
import { BufferPlusLogo } from '../../components/BufferPlusLogo';
import { AppleOnboardingWizard } from '../onboarding/AppleOnboardingWizard';
import { toStudioTheme } from '../../styles/appearanceTheme';
import { navigateToPath } from '../../utils/router';

type AuthMode = 'login' | 'register' | 'forgot' | 'reset';

interface AuthScreenProps {
  backendReachable: boolean;
  backendStatus?: BackendConnectionStatus;
  backendError?: string | null;
  needsAdminBootstrap: boolean;
  initialResetToken?: string | null;
  initialMode?: 'login' | 'register';
  initialInviteCode?: string | null;
  onBackToSite?: () => void;
  onModeChange?: (mode: 'login' | 'register') => void;
  onAuthenticated: (snapshot: AuthSnapshot) => void;
  onBackendConnected: () => Promise<void>;
  authenticatedUser?: { displayName: string; email: string } | null;
  onContinueToDashboard?: () => void;
  onSignOut?: () => Promise<void>;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  backendReachable,
  backendStatus,
  backendError,
  needsAdminBootstrap,
  initialResetToken = null,
  initialMode,
  initialInviteCode = null,
  onBackToSite,
  onModeChange,
  onAuthenticated,
  onBackendConnected,
  authenticatedUser = null,
  onContinueToDashboard,
  onSignOut,
}) => {
  const { appearance, isLight } = useAppearance();
  const [mode, setMode] = useState<AuthMode>(() => {
    if (initialResetToken) return 'reset';
    if (needsAdminBootstrap) return 'register';
    if (initialMode) return initialMode;
    return 'register';
  });

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetToken, setResetToken] = useState(initialResetToken || '');
  const [showPassword, setShowPassword] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const [isRetryingBackend, setIsRetryingBackend] = useState(false);

  const effectiveBackendStatus: BackendConnectionStatus = backendReachable
    ? 'connected'
    : backendStatus || 'unreachable';

  useEffect(() => {
    if (initialResetToken) {
      setResetToken(initialResetToken);
      setMode('reset');
    } else if (initialMode && mode !== 'forgot' && mode !== 'reset') {
      setMode(initialMode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialResetToken, initialMode]);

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

  // Show dedicated signed-in entry card when user explicitly visits /auth (e.g., via top-left logo)
  if (authenticatedUser && !initialResetToken) {
    return (
      <div className="min-h-screen w-screen flex flex-col justify-between p-4 sm:p-6 select-none">
        <header className="max-w-5xl w-full mx-auto flex items-center justify-between gap-4 pt-safe">
          <button
            type="button"
            onClick={() => navigateToPath('/')}
            className="inline-flex items-center gap-2.5 cursor-pointer group"
            aria-label="BufferPlus home"
          >
            <div className="w-8 h-8 rounded-[10px] bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center">
              <BufferPlusLogo size={20} />
            </div>
            <span className="text-[14.5px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              BufferPlus
            </span>
          </button>
          <span />
        </header>

        <main className="flex-1 flex items-center justify-center py-6">
          <LiquidGlassSurface
            material="frosted"
            enabled={appearance.enableLiquidGlass}
            isLight={isLight}
            elevated
            className="w-full max-w-[390px] p-6 sm:p-7 space-y-5 text-center"
          >
            <div className="w-12 h-12 rounded-[15px] bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center mx-auto">
              <BufferPlusLogo size={26} />
            </div>
            <div className="space-y-1">
              <h1 className="text-[19px] font-semibold tracking-tight text-[var(--text-primary)]">
                Signed in as {authenticatedUser.displayName || 'Creator'}
              </h1>
              <p className="text-[12.5px] text-[var(--text-secondary)]">
                {authenticatedUser.email}
              </p>
            </div>
            <div className="space-y-2.5 pt-1">
              <LiquidGlassButton
                type="button"
                variant="accent"
                size="lg"
                isLight={isLight}
                liquidGlass={appearance.enableLiquidGlass}
                className="w-full"
                onClick={() => onContinueToDashboard?.()}
              >
                <span>Open Dashboard</span>
                <ArrowRight className="w-3.5 h-3.5 ml-1" />
              </LiquidGlassButton>
              {onSignOut && (
                <LiquidGlassButton
                  type="button"
                  variant="secondary"
                  size="md"
                  isLight={isLight}
                  liquidGlass={appearance.enableLiquidGlass}
                  className="w-full"
                  onClick={() => {
                    onSignOut();
                  }}
                >
                  Sign Out &amp; Switch Account
                </LiquidGlassButton>
              )}
            </div>
          </LiquidGlassSurface>
        </main>

        <footer className="max-w-5xl w-full mx-auto text-center text-[11px] text-[var(--text-tertiary)] pb-safe">
          BufferPlus · Giving Buffer the tools it needs
        </footer>
      </div>
    );
  }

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
              appName: 'BufferPlus',
              appSubtitle: 'Giving Buffer the tools it needs',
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

  const handleRetryBackend = async () => {
    setIsRetryingBackend(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      await onBackendConnected();
    } finally {
      setIsRetryingBackend(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!backendReachable) {
      setErrorMsg(
        effectiveBackendStatus === 'misconfigured'
          ? 'This deployment is missing its configured backend URL. Please contact the site administrator.'
          : 'The studio backend is currently unavailable. Please retry in a moment.'
      );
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
      {/* Top Bar with Clickable BufferPlus Logo */}
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between gap-4 pt-safe">
        <button
          type="button"
          onClick={() => navigateToPath('/')}
          className="inline-flex items-center gap-2.5 cursor-pointer group"
          aria-label="BufferPlus home"
        >
          <div className="w-8 h-8 rounded-[10px] bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center transition-transform group-hover:scale-[1.03]">
            <BufferPlusLogo size={20} />
          </div>
          <span className="text-[14.5px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            BufferPlus
          </span>
        </button>

        {onBackToSite ? (
          <button
            type="button"
            onClick={onBackToSite}
            className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            <span>Explore website</span>
          </button>
        ) : (
          <span />
        )}
      </header>

      {/* Vertically & Horizontally Centered Compact Login Panel */}
      <main className="flex-1 flex items-center justify-center py-6">
        <div className="w-full max-w-[380px] space-y-4">
          {!backendReachable && (
            <LiquidGlassSurface
              material="frosted"
              enabled={appearance.enableLiquidGlass}
              isLight={isLight}
              elevated
              className="p-4"
            >
              <div role="alert" className="space-y-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-[var(--semantic-amber)] shrink-0 mt-0.5" />
                  <div className="space-y-1 min-w-0">
                    <p className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                      {effectiveBackendStatus === 'misconfigured'
                        ? 'Backend Configuration Required'
                        : 'Backend Temporarily Unavailable'}
                    </p>
                    <p className="text-[11.5px] text-[var(--text-secondary)] leading-relaxed">
                      {backendError ||
                        (effectiveBackendStatus === 'misconfigured'
                          ? 'This deployment is missing its canonical backend API URL (VITE_API_BASE_URL). A site administrator must configure it in deployment settings and rebuild.'
                          : 'The configured studio backend server did not respond. It may be starting up or temporarily offline.')}
                    </p>
                  </div>
                </div>
                <LiquidGlassButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  isLight={isLight}
                  liquidGlass={appearance.enableLiquidGlass}
                  disabled={isRetryingBackend}
                  onClick={handleRetryBackend}
                  icon={<RefreshCw className={`w-3.5 h-3.5 ${isRetryingBackend ? 'animate-spin' : ''}`} />}
                >
                  {isRetryingBackend ? 'Checking…' : 'Retry Connection'}
                </LiquidGlassButton>
              </div>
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
                <div className="w-9 h-9 rounded-[11px] bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center shrink-0">
                  <BufferPlusLogo size={22} />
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
                    BufferPlus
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
                  disabled={isSubmitting || !backendReachable}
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
