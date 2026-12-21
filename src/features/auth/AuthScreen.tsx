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
  Server,
  ShieldCheck,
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
import {
  LiquidGlassInput,
  LiquidGlassSegmentedControl,
} from '../../components/LiquidGlassPrimitives';
import { AppleOnboardingWizard } from '../onboarding/AppleOnboardingWizard';
import { toStudioTheme } from '../../styles/appearanceTheme';

type AuthMode = 'login' | 'register' | 'forgot' | 'reset';

interface AuthScreenProps {
  backendReachable: boolean;
  needsAdminBootstrap: boolean;
  initialResetToken?: string | null;
  onAuthenticated: (snapshot: AuthSnapshot) => void;
  onBackendConnected: () => Promise<void>;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  backendReachable,
  needsAdminBootstrap,
  initialResetToken = null,
  onAuthenticated,
  onBackendConnected,
}) => {
  const { appearance, isLight } = useAppearance();
  const [mode, setMode] = useState<AuthMode>(() => {
    if (initialResetToken) return 'reset';
    if (needsAdminBootstrap) return 'register';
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
    }
  }, [initialResetToken]);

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
  };

  // Launch the full-screen 7-step Apple Onboarding Wizard for Create Account or First-Time Admin Bootstrap
  if (mode === 'register' && backendReachable) {
    return (
      <AppleOnboardingWizard
        needsAdminBootstrap={needsAdminBootstrap}
        onSwitchToSignIn={(prefillEmail) => switchMode('login', prefillEmail)}
        onCompleteOnboarding={({ user, appearance: nextApp, keyStatus, channels, importedPosts }) => {
          onAuthenticated({
            authenticated: true,
            isNewUser: false,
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
      setErrorMsg('Connect a Studio backend server URL first to sign in or register.');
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
    <div className="min-h-screen w-screen flex flex-col justify-between p-5 sm:p-8 select-none">
      {/* Top Brand Header */}
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between gap-4 pt-safe">
        <div className="flex items-center gap-3">
          <div
            className={`w-9 h-9 rounded-2xl font-black flex items-center justify-center text-sm shadow-lg ${
              isLight ? 'bg-slate-900 text-white' : 'bg-white text-slate-950'
            }`}
          >
            B
          </div>
          <div>
            <span
              className={`text-sm font-extrabold tracking-tight block leading-none ${
                isLight ? 'text-slate-900' : 'text-white'
              }`}
            >
              AutoBuffer Studio
            </span>
            <span
              className={`text-[11px] font-medium block mt-1 ${
                isLight ? 'text-slate-600' : 'text-slate-300/80'
              }`}
            >
              Cloud Video Scheduling Workspace
            </span>
          </div>
        </div>

        <LiquidGlassButton
          variant="secondary"
          size="sm"
          isLight={isLight}
          liquidGlass={appearance.enableLiquidGlass}
          icon={<Server className="w-3.5 h-3.5" />}
          onClick={() => setShowServerPanel((v) => !v)}
        >
          {backendReachable ? 'Backend Connected' : 'Connect Backend'}
        </LiquidGlassButton>
      </header>

      {/* Main Centered Glass Auth Card */}
      <main className="flex-1 flex items-center justify-center py-8">
        <div className="w-full max-w-[440px] space-y-4">
          {showServerPanel && (
            <LiquidGlassSurface
              enabled={appearance.enableLiquidGlass}
              isLight={isLight}
              elevated
              className="p-5"
            >
              <form onSubmit={handleTestBackend} className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-bold">Studio Backend Server URL</h2>
                  <span className="text-[11px] opacity-75">
                    {backendReachable ? 'Online' : 'Required for GitHub Pages'}
                  </span>
                </div>
                <p className="text-xs opacity-80 leading-relaxed">
                  Enter your deployed HTTPS AutoBuffer backend URL (for example on Render) so sessions and encrypted API keys sync securely across devices.
                </p>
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
                    variant="primary"
                    size="md"
                    isLight={isLight}
                    liquidGlass={appearance.enableLiquidGlass}
                    disabled={isTestingBackend}
                  >
                    {isTestingBackend ? 'Testing...' : 'Connect'}
                  </LiquidGlassButton>
                </div>
              </form>
            </LiquidGlassSurface>
          )}

          <LiquidGlassSurface
            enabled={appearance.enableLiquidGlass}
            isLight={isLight}
            elevated
            className="p-6 sm:p-7"
          >
            <div className="space-y-6">
              {(mode === 'login' || mode === 'register') && (
                <LiquidGlassSegmentedControl<'login' | 'register'>
                  className="w-full grid grid-cols-2"
                  value={mode}
                  onChange={(next) => switchMode(next)}
                  isLight={isLight}
                  liquidGlass={appearance.enableLiquidGlass}
                  options={[
                    { id: 'login', label: 'Sign In' },
                    { id: 'register', label: 'Create Account' },
                  ]}
                />
              )}

              <div className="space-y-1.5">
                <h1 className="text-xl font-extrabold tracking-tight">
                  {mode === 'login'
                    ? 'Sign in to your studio'
                    : mode === 'forgot'
                    ? 'Reset your password'
                    : 'Set a new password'}
                </h1>
                <p className={`text-xs leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-300/85'}`}>
                  {mode === 'login'
                    ? 'Access your scheduled videos, encrypted Buffer & Gemini keys, and connected channels from any device.'
                    : mode === 'forgot'
                    ? 'Enter your account email to request a password reset link.'
                    : 'Enter your new password below. All previous sessions will be signed out.'}
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode !== 'reset' && (
                  <div className="space-y-1.5">
                    <label htmlFor="auth-email" className="block text-xs font-semibold opacity-90">
                      Email Address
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
                    <label htmlFor="auth-reset-token" className="block text-xs font-semibold opacity-90">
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
                      placeholder="Paste your password reset token"
                      className="font-mono"
                    />
                  </div>
                )}

                {mode !== 'forgot' && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label htmlFor="auth-password" className="block text-xs font-semibold opacity-90">
                        {mode === 'reset' ? 'New Password' : 'Password'}
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => switchMode('forgot')}
                          className="text-[11px] font-medium opacity-75 hover:opacity-100 hover:underline cursor-pointer"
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
                      placeholder={mode === 'login' ? 'Enter your password' : 'Minimum 8 characters'}
                      trailingAction={
                        <button
                          type="button"
                          onClick={() => setShowPassword((s) => !s)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="p-1 opacity-75 hover:opacity-100 cursor-pointer"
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
                      className="block text-xs font-semibold opacity-90"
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
                    className="text-xs text-rose-300 bg-rose-500/15 border border-rose-400/35 rounded-xl px-3.5 py-2.5"
                  >
                    {errorMsg}
                  </div>
                )}

                {infoMsg && (
                  <div
                    role="status"
                    className="text-xs text-emerald-300 bg-emerald-500/15 border border-emerald-400/35 rounded-xl px-3.5 py-2.5 flex items-start gap-2"
                  >
                    <Check className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{infoMsg}</span>
                  </div>
                )}

                <LiquidGlassButton
                  type="submit"
                  variant="primary"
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
                    <span>Please wait...</span>
                  ) : (
                    <>
                      <span>
                        {mode === 'login'
                          ? 'Sign In'
                          : mode === 'forgot'
                          ? 'Request Reset Link'
                          : 'Update Password & Sign In'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 ml-1" />
                    </>
                  )}
                </LiquidGlassButton>
              </form>

              {/* Footer mode links */}
              <div
                className={`pt-3 border-t flex items-center justify-between text-xs opacity-80 ${
                  isLight ? 'border-slate-900/10' : 'border-white/10'
                }`}
              >
                {(mode === 'forgot' || mode === 'reset') && (
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="flex items-center gap-1.5 hover:underline cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to sign in</span>
                  </button>
                )}

                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => switchMode('reset')}
                    className="hover:underline cursor-pointer"
                  >
                    Have a reset token?
                  </button>
                )}

                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className="font-bold hover:underline cursor-pointer text-sky-400"
                  >
                    {needsAdminBootstrap ? 'Start Admin Setup →' : 'Create new workspace →'}
                  </button>
                )}
              </div>
            </div>
          </LiquidGlassSurface>

          <p className="text-[11px] opacity-70 flex items-center justify-center gap-1.5 text-center">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>
              HttpOnly secure session cookies · API credentials encrypted at rest on backend
            </span>
          </p>
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-center text-[11px] opacity-55 pb-safe">
        AutoBuffer Video Studio
      </footer>
    </div>
  );
};
