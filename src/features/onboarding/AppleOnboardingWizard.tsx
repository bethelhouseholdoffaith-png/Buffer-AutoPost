import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Layers,
  Lock,
  Mail,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  User,
} from 'lucide-react';
import {
  AppearancePresetId,
  AppearanceSettings,
  AuthSnapshot,
  AuthUser,
  BufferChannel,
  BuiltinWallpaperId,
  KeyStatus,
  OrganizationPublicMatch,
} from '../../types';
import {
  APPEARANCE_PRESETS,
  BUILTIN_WALLPAPERS,
  applyAppearancePreset,
  getBuiltinWallpaperPath,
} from '../../styles/appearanceTheme';
import { useAppearance } from '../../context/AppearanceContext';
import { LiquidGlassSurface } from '../../components/LiquidGlassSurface';
import { LiquidGlassButton } from '../../components/LiquidGlassButton';
import {
  LiquidGlassInput,
  LiquidGlassSegmentedControl,
} from '../../components/LiquidGlassPrimitives';
import {
  acceptInvitation,
  bootstrapFirstAdmin,
  checkEmailAvailability,
  connectBufferKey,
  connectGeminiKey,
  importBufferMonthlyHistory,
  markWelcomeAnimationSeen,
  previewInvitation,
  registerAccount,
  resolveBackendAssetUrl,
  saveCloudPreferences,
  searchOrganizationsPublic,
  updateOnboardingProgress,
} from '../../services/studioApi';
import { LEGAL_POLICY_VERSION } from '../legal/legalContent';
import { navigateToPath } from '../../utils/router';

const SESSION_DRAFT_KEY = 'autobuffer_onboarding_draft_v1';

interface NonSensitiveOnboardingDraft {
  displayName: string;
  email: string;
  companyName: string;
  step: number;
}

function readDraft(): NonSensitiveOnboardingDraft | null {
  try {
    const raw = sessionStorage.getItem(SESSION_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return {
      displayName: typeof parsed.displayName === 'string' ? parsed.displayName : '',
      email: typeof parsed.email === 'string' ? parsed.email : '',
      companyName: typeof parsed.companyName === 'string' ? parsed.companyName : '',
      step: typeof parsed.step === 'number' ? Math.min(4, Math.max(1, parsed.step)) : 1,
    };
  } catch {
    return null;
  }
}

function writeDraft(draft: NonSensitiveOnboardingDraft): void {
  try {
    // Strictly persist non-sensitive pre-account fields ONLY (never passwords or API keys)
    sessionStorage.setItem(
      SESSION_DRAFT_KEY,
      JSON.stringify({
        displayName: draft.displayName,
        email: draft.email,
        companyName: draft.companyName,
        step: Math.min(4, Math.max(1, draft.step)),
      })
    );
  } catch {
    // ignore storage failures
  }
}

function clearDraft(): void {
  try {
    sessionStorage.removeItem(SESSION_DRAFT_KEY);
  } catch {
    // ignore
  }
}

const STEP_META = [
  { step: 1, title: 'Email Address', label: 'Account' },
  { step: 2, title: 'Your Name', label: 'Profile' },
  { step: 3, title: 'Password', label: 'Security' },
  { step: 4, title: 'Organization', label: 'Workspace' },
  { step: 5, title: 'Buffer API Key', label: 'Publishing' },
  { step: 6, title: 'Gemini API Key', label: 'AI Studio' },
  { step: 7, title: 'Choose Your Theme', label: 'Appearance' },
];

interface AppleOnboardingWizardProps {
  existingUser?: AuthUser | null;
  existingKeyStatus?: KeyStatus;
  existingChannels?: BufferChannel[];
  needsAdminBootstrap?: boolean;
  initialInviteCode?: string | null;
  onSwitchToSignIn?: (prefillEmail?: string) => void;
  onRegisteredUser?: (snapshot: AuthSnapshot) => void;
  onCompleteOnboarding: (payload: {
    user: AuthUser;
    appearance: AppearanceSettings;
    keyStatus: KeyStatus;
    channels?: BufferChannel[];
    importedPosts?: any[];
  }) => void;
}

export const AppleOnboardingWizard: React.FC<AppleOnboardingWizardProps> = ({
  existingUser = null,
  existingKeyStatus,
  existingChannels = [],
  needsAdminBootstrap = false,
  initialInviteCode = null,
  onSwitchToSignIn,
  onRegisteredUser,
  onCompleteOnboarding,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const {
    appearance,
    savedAppearance,
    isLight,
    setPreviewAppearance,
    commitAppearance,
  } = useAppearance();

  const initialDraft = !existingUser ? readDraft() : null;

  const [step, setStep] = useState<number>(() => {
    if (existingUser) {
      return Math.max(5, Math.min(7, existingUser.onboardingStep || 5));
    }
    return initialDraft?.step || 1;
  });
  const [direction, setDirection] = useState<1 | -1>(1);

  // Step 1-4 fields
  const [displayName, setDisplayName] = useState(
    existingUser?.displayName || initialDraft?.displayName || ''
  );
  const [email, setEmail] = useState(existingUser?.email || initialDraft?.email || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [companyName, setCompanyName] = useState(
    existingUser?.companyName || initialDraft?.companyName || ''
  );

  // Step 1 email availability check state
  const [emailCheckState, setEmailCheckState] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');

  // Step 4 organization search / join-or-create state
  const [orgMatches, setOrgMatches] = useState<OrganizationPublicMatch[]>([]);
  const [orgSearchDone, setOrgSearchDone] = useState(false);
  const [orgSearching, setOrgSearching] = useState(false);
  const [matchedOrgCandidate, setMatchedOrgCandidate] = useState<OrganizationPublicMatch | null>(null);
  const [orgJoinMode, setOrgJoinMode] = useState<'search' | 'confirm' | 'invite' | 'create'>(
    initialInviteCode ? 'invite' : 'search'
  );
  const [inviteCodeInput, setInviteCodeInput] = useState(initialInviteCode || '');
  const [rejectedOrgIds, setRejectedOrgIds] = useState<string[]>([]);

  // Authenticated state during steps 5-7
  const [authedUser, setAuthedUser] = useState<AuthUser | null>(existingUser);
  const [keyStatus, setKeyStatus] = useState<KeyStatus>(
    existingKeyStatus || { hasBufferKey: false, hasGeminiKey: false }
  );
  const [connectedChannels, setConnectedChannels] = useState<BufferChannel[]>(existingChannels);
  const [importedPosts, setImportedPosts] = useState<any[] | undefined>(undefined);

  // Step 5-6 transient inputs (never saved to localStorage/sessionStorage)
  const [bufferKeyInput, setBufferKeyInput] = useState('');
  const [geminiKeyInput, setGeminiKeyInput] = useState('');
  const [historyImportStatus, setHistoryImportStatus] = useState<{
    running: boolean;
    summary?: string;
    warning?: string;
  }>({ running: false });

  // Step 7 preview state
  const [selectedAppearance, setSelectedAppearance] = useState<AppearanceSettings>(
    savedAppearance
  );
  const [isExitingToStudio, setIsExitingToStudio] = useState(false);

  const [isBusy, setIsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [conflictEmailExists, setConflictEmailExists] = useState(false);

  // Keep draft updated before account creation
  useEffect(() => {
    if (!authedUser && step <= 4) {
      writeDraft({ displayName, email, companyName, step });
    }
  }, [authedUser, displayName, email, companyName, step]);

  // Apply live CSS preview during Step 7
  useEffect(() => {
    if (step === 7) {
      setPreviewAppearance(selectedAppearance);
    } else {
      setPreviewAppearance(null);
    }
  }, [step, selectedAppearance, setPreviewAppearance]);

  const goToStep = (next: number) => {
    setDirection(next >= step ? 1 : -1);
    setErrorMsg(null);
    setConflictEmailExists(false);
    setStep(next);
  };

  const handleNext = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErrorMsg(null);
    setConflictEmailExists(false);

    if (step === 1) {
      const cleanedEmail = email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanedEmail)) {
        setErrorMsg('Please enter a valid email address.');
        return;
      }
      setIsBusy(true);
      setEmailCheckState('checking');
      try {
        const res = await checkEmailAvailability(cleanedEmail);
        if (res.success && res.valid === false) {
          setEmailCheckState('idle');
          setErrorMsg(res.error || 'Please enter a valid email address.');
          return;
        }
        if (res.success && res.available === false) {
          setEmailCheckState('taken');
          setConflictEmailExists(true);
          setErrorMsg('An account already exists for this email address.');
          return;
        }
        setEmailCheckState('available');
        setEmail(cleanedEmail);
        goToStep(2);
      } catch {
        setEmailCheckState('idle');
        goToStep(2);
      } finally {
        setIsBusy(false);
      }
      return;
    }

    if (step === 2) {
      if (displayName.trim().length < 2) {
        setErrorMsg('Please enter your name (at least 2 characters).');
        return;
      }
      goToStep(3);
      return;
    }

    if (step === 3) {
      if (password.length < 8) {
        setErrorMsg('Password must be at least 8 characters long.');
        return;
      }
      goToStep(4);
      return;
    }

    if (step === 4) {
      const cleanedCompany = companyName.trim();
      const usingInvite = orgJoinMode === 'invite' && inviteCodeInput.trim().length > 0;

      if (orgJoinMode === 'confirm' && matchedOrgCandidate) {
        setErrorMsg('Please choose Yes (with an invite code) or No to continue.');
        return;
      }

      if (orgJoinMode === 'search' && !usingInvite) {
        if (cleanedCompany.length < 2) {
          setErrorMsg('Enter an organization or brand name to search.');
          return;
        }
        setOrgSearching(true);
        try {
          const searchRes = await searchOrganizationsPublic(cleanedCompany);
          const filtered = (searchRes.organizations || []).filter(
            (o) => !rejectedOrgIds.includes(o.id)
          );
          setOrgMatches(filtered);
          setOrgSearchDone(true);
          if (filtered.length > 0) {
            setMatchedOrgCandidate(filtered[0]);
            setOrgJoinMode('confirm');
            return;
          }
          setOrgJoinMode('create');
        } catch {
          setOrgJoinMode('create');
        } finally {
          setOrgSearching(false);
        }
      }

      if (usingInvite) {
        const rawCode = inviteCodeInput.trim();
        setIsBusy(true);
        try {
          const prev = await previewInvitation(rawCode);
          if (!prev.valid) {
            setErrorMsg(prev.reason || 'That invite link or code is invalid or expired.');
            return;
          }
        } catch {
          setErrorMsg('Could not validate that invite code right now.');
          return;
        } finally {
          setIsBusy(false);
        }
      } else if (cleanedCompany.length < 2) {
        setErrorMsg('Please enter your organization or studio name.');
        return;
      }

      if (authedUser) {
        if (usingInvite) {
          setIsBusy(true);
          const acc = await acceptInvitation(inviteCodeInput.trim(), matchedOrgCandidate?.id);
          setIsBusy(false);
          if (!acc.success) {
            setErrorMsg(acc.error || 'Could not join organization with that invite.');
            return;
          }
        }
        await updateOnboardingProgress({ companyName: cleanedCompany || undefined, onboardingStep: 5 });
        goToStep(5);
        return;
      }

      setIsBusy(true);
      try {
        const res = needsAdminBootstrap
          ? await bootstrapFirstAdmin(displayName.trim(), email.trim(), password, cleanedCompany || 'AutoBuffer')
          : await registerAccount(displayName.trim(), email.trim(), password, cleanedCompany, {
              skipPersonalOrg: usingInvite,
              acceptedTermsVersion: LEGAL_POLICY_VERSION,
              acceptedPrivacyVersion: LEGAL_POLICY_VERSION,
            });

        if (!res.success || !res.user) {
          if ((res as any).status === 409) {
            setConflictEmailExists(true);
          }
          setErrorMsg(res.error || 'Could not create your account.');
          return;
        }

        if (usingInvite) {
          const acc = await acceptInvitation(inviteCodeInput.trim(), matchedOrgCandidate?.id);
          if (!acc.success) {
            setErrorMsg(acc.error || 'Account created, but invite code could not be accepted.');
            return;
          }
        }

        clearDraft();
        setPassword('');
        setAuthedUser(res.user);
        onRegisteredUser?.(res);
        goToStep(5);
      } catch {
        setErrorMsg('Could not reach the studio server. Check your connection.');
      } finally {
        setIsBusy(false);
      }
      return;
    }

    if (step === 5) {
      // If already connected and user left input empty, continue smoothly
      if (keyStatus.hasBufferKey && !bufferKeyInput.trim()) {
        await updateOnboardingProgress({ onboardingStep: 6 });
        goToStep(6);
        return;
      }

      if (!bufferKeyInput.trim()) {
        setErrorMsg('Enter your Buffer API key or click Skip for now.');
        return;
      }

      setIsBusy(true);
      try {
        const conn = await connectBufferKey(bufferKeyInput);
        if (!conn.success) {
          setErrorMsg(conn.error || 'Could not verify Buffer API key.');
          return;
        }
        setBufferKeyInput('');
        setKeyStatus((prev) => ({ ...prev, hasBufferKey: true }));
        setConnectedChannels(conn.channels || []);

        // Automatically import current-month historical published posts (strictly using sentAt)
        setHistoryImportStatus({ running: true, summary: 'Syncing current month post history...' });
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
        const importRes = await importBufferMonthlyHistory(tz);
        if (importRes.success) {
          if (importRes.posts) setImportedPosts(importRes.posts);
          const summaryMsg =
            importRes.importedCount > 0
              ? `Imported ${importRes.importedCount} published post${importRes.importedCount === 1 ? '' : 's'} for ${importRes.monthLabel || 'this month'}.`
              : `No new published posts found for ${importRes.monthLabel || 'this month'}.`;
          const warningMsg = importRes.partial
            ? `Some channels stopped early due to Buffer rate limits (${importRes.retryAfterSeconds ? `retry in ${importRes.retryAfterSeconds}s` : 'you can retry from Calendar anytime'}).`
            : importRes.channelWarnings?.[0];
          setHistoryImportStatus({
            running: false,
            summary: summaryMsg,
            warning: warningMsg,
          });
        } else {
          setHistoryImportStatus({
            running: false,
            warning: importRes.error || 'History sync skipped; you can sync anytime in Calendar.',
          });
        }

        await updateOnboardingProgress({ onboardingStep: 6 });
        goToStep(6);
      } catch {
        setErrorMsg('Buffer connection error. Please verify your key and retry.');
      } finally {
        setIsBusy(false);
      }
      return;
    }

    if (step === 6) {
      if (keyStatus.hasGeminiKey && !geminiKeyInput.trim()) {
        await updateOnboardingProgress({ onboardingStep: 7 });
        goToStep(7);
        return;
      }

      if (!geminiKeyInput.trim()) {
        setErrorMsg('Enter your Gemini API key or click Skip for now.');
        return;
      }

      setIsBusy(true);
      try {
        const conn = await connectGeminiKey(geminiKeyInput);
        if (!conn.success) {
          setErrorMsg(conn.error || 'Could not verify Gemini API key.');
          return;
        }
        setGeminiKeyInput('');
        setKeyStatus((prev) => ({ ...prev, hasGeminiKey: true }));
        await updateOnboardingProgress({ onboardingStep: 7 });
        goToStep(7);
      } catch {
        setErrorMsg('Could not verify Gemini API key.');
      } finally {
        setIsBusy(false);
      }
      return;
    }

    if (step === 7) {
      setIsBusy(true);
      try {
        await commitAppearance(selectedAppearance);
        if (companyName.trim()) {
          await saveCloudPreferences({ appName: companyName.trim() });
        }
        const doneRes = await updateOnboardingProgress({
          onboardingStep: 7,
          onboardingCompleted: true,
        });
        await markWelcomeAnimationSeen();

        const finalUser: AuthUser = {
          ...(doneRes.user || authedUser!),
          onboardingCompleted: true,
          onboardingStep: 7,
          hasSeenWelcome: true,
        };

        setIsExitingToStudio(true);
        window.setTimeout(
          () => {
            onCompleteOnboarding({
              user: finalUser,
              appearance: selectedAppearance,
              keyStatus,
              channels: connectedChannels,
              importedPosts,
            });
          },
          prefersReducedMotion ? 120 : 420
        );
      } catch {
        setErrorMsg('Could not finalize setup. Please try again.');
        setIsBusy(false);
      }
    }
  };

  const handleSkipStep = async () => {
    setErrorMsg(null);
    if (step === 5) {
      await updateOnboardingProgress({ onboardingStep: 6 });
      goToStep(6);
    } else if (step === 6) {
      await updateOnboardingProgress({ onboardingStep: 7 });
      goToStep(7);
    }
  };

  const handleSelectPreset = (presetId: Exclude<AppearancePresetId, 'custom'>) => {
    setSelectedAppearance((prev) => applyAppearancePreset(prev, presetId));
  };

  const handleSelectWallpaper = (builtinId: BuiltinWallpaperId) => {
    setSelectedAppearance((prev) => ({
      ...prev,
      wallpaper: {
        ...prev.wallpaper,
        sourceType: 'builtin',
        builtinId,
      },
    }));
  };

  const slideVariants = {
    enter: (dir: number) =>
      prefersReducedMotion
        ? { opacity: 0 }
        : {
            x: dir > 0 ? 44 : -44,
            opacity: 0,
            scale: 0.97,
            filter: 'blur(6px)',
          },
    center: {
      x: 0,
      opacity: 1,
      scale: 1,
      filter: 'blur(0px)',
    },
    exit: (dir: number) =>
      prefersReducedMotion
        ? { opacity: 0 }
        : {
            x: dir > 0 ? -44 : 44,
            opacity: 0,
            scale: 0.97,
            filter: 'blur(6px)',
          },
  };

  const currentMeta = STEP_META[step - 1] || STEP_META[0];
  const progressPct = Math.round((step / 7) * 100);

  return (
    <motion.div
      animate={
        isExitingToStudio
          ? prefersReducedMotion
            ? { opacity: 0 }
            : { opacity: 0, scale: 1.04, filter: 'blur(10px)' }
          : { opacity: 1, scale: 1, filter: 'blur(0px)' }
      }
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      className="min-h-screen w-screen flex flex-col justify-between p-4 sm:p-8 select-none overflow-y-auto"
    >
      {/* Top Bar + Segmented Apple Progress Indicator */}
      <header className="max-w-3xl w-full mx-auto flex flex-col gap-4 pt-safe">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-9 h-9 rounded-[11px] font-semibold flex items-center justify-center text-[14px] border ${
                isLight
                  ? 'bg-[#1d1d1f] text-white border-black/10'
                  : 'bg-white/95 text-[#0b0d12] border-white/30'
              }`}
            >
              A
            </div>
            <div>
              <span className="text-[14px] font-semibold tracking-[-0.02em] block leading-none text-[var(--text-primary)]">
                {companyName.trim() || 'AutoBuffer Studio'}
              </span>
              <span className="text-[11.5px] text-[var(--text-tertiary)] block mt-1">
                {needsAdminBootstrap ? 'Administrator Workspace Setup' : 'Workspace Setup'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!authedUser && onSwitchToSignIn && (
              <LiquidGlassButton
                variant="ghost"
                size="sm"
                isLight={isLight}
                liquidGlass={appearance.enableLiquidGlass}
                onClick={() => onSwitchToSignIn(email)}
              >
                Sign in instead
              </LiquidGlassButton>
            )}
            <span className="text-[12px] font-medium tabular-nums text-[var(--text-secondary)]">
              Step {step} of 7
            </span>
          </div>
        </div>

        {/* Calm 7-segment progress track */}
        <div className="space-y-1.5">
          <div className="grid grid-cols-7 gap-1.5">
            {STEP_META.map((item) => {
              const completed = item.step < step;
              const current = item.step === step;
              return (
                <div
                  key={item.step}
                  className={`h-[3px] rounded-full transition-colors duration-300 ${
                    completed
                      ? 'bg-[var(--text-primary)]'
                      : current
                      ? 'bg-[var(--accent)]'
                      : 'bg-[var(--control-bg-active)]'
                  }`}
                />
              );
            })}
          </div>
          <div className="flex items-center justify-between text-[11.5px]">
            <span className="text-[var(--text-secondary)] font-medium">
              {currentMeta.label} · {currentMeta.title}
            </span>
            <span className="tabular-nums text-[var(--text-tertiary)]">
              {progressPct}%
            </span>
          </div>
        </div>
      </header>

      {/* Main Centered One-Field-At-A-Time Glass Card */}
      <main className="flex-1 flex items-center justify-center py-6">
        <div className={`w-full ${step === 7 ? 'max-w-3xl' : 'max-w-lg'}`}>
          <LiquidGlassSurface
            material="frosted"
            enabled={appearance.enableLiquidGlass}
            isLight={isLight}
            elevated
            className="p-6 sm:p-9"
          >
            <form onSubmit={handleNext} className="space-y-6">
              <AnimatePresence mode="wait" custom={direction}>
                <motion.div
                  key={step}
                  custom={direction}
                  variants={slideVariants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={{
                    duration: prefersReducedMotion ? 0.08 : 0.28,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="space-y-5"
                >
                  {step === 1 && (
                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
                          Get Started
                        </span>
                        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                          What email should we use?
                        </h1>
                        <p className={`text-xs sm:text-sm ${isLight ? 'text-slate-600' : 'text-slate-300/85'}`}>
                          Used to sign in and sync your encrypted studio settings across devices.
                        </p>
                      </div>
                      <div className="space-y-2.5">
                        <LiquidGlassInput
                          autoFocus
                          type="email"
                          required
                          autoComplete="email"
                          isLight={isLight}
                          liquidGlass={appearance.enableLiquidGlass}
                          leadingIcon={<Mail className="w-4 h-4" />}
                          value={email}
                          onChange={(e) => {
                            setEmail(e.target.value);
                            setEmailCheckState('idle');
                            setConflictEmailExists(false);
                            setErrorMsg(null);
                          }}
                          placeholder="you@company.com"
                          className="py-3 text-sm"
                        />
                        {onSwitchToSignIn && (
                          <p className="text-[12px] text-[var(--text-secondary)] pl-1">
                            Already have an account?{' '}
                            <button
                              type="button"
                              onClick={() => onSwitchToSignIn(email)}
                              className="font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                            >
                              Sign in
                            </button>
                          </p>
                        )}
                        {emailCheckState === 'checking' && (
                          <p className="text-[11.5px] text-[var(--text-tertiary)] pl-1">
                            Checking availability...
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {step === 2 && (
                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
                          Personal Profile
                        </span>
                        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                          What’s your name?
                        </h1>
                        <p className={`text-xs sm:text-sm ${isLight ? 'text-slate-600' : 'text-slate-300/85'}`}>
                          This is how AutoBuffer Studio greets you across your workspace.
                        </p>
                      </div>
                      <LiquidGlassInput
                        autoFocus
                        type="text"
                        required
                        minLength={2}
                        isLight={isLight}
                        liquidGlass={appearance.enableLiquidGlass}
                        leadingIcon={<User className="w-4 h-4" />}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Jordan Rivera"
                        className="py-3 text-sm"
                      />
                    </div>
                  )}

                  {step === 3 && (
                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
                          Secure Access
                        </span>
                        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                          Create a strong password
                        </h1>
                        <p className={`text-xs sm:text-sm ${isLight ? 'text-slate-600' : 'text-slate-300/85'}`}>
                          Minimum 8 characters. Protected with salted scrypt hashing on our backend.
                        </p>
                      </div>
                      <LiquidGlassInput
                        autoFocus
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        isLight={isLight}
                        liquidGlass={appearance.enableLiquidGlass}
                        leadingIcon={<Lock className="w-4 h-4" />}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="At least 8 characters"
                        className="py-3 text-sm"
                        trailingAction={
                          <button
                            type="button"
                            onClick={() => setShowPassword((v) => !v)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            className={`p-1.5 rounded-lg cursor-pointer ${
                              isLight ? 'text-slate-600 hover:bg-slate-900/10' : 'text-slate-300 hover:bg-white/10'
                            }`}
                          >
                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        }
                      />
                    </div>
                  )}

                  {step === 4 && (
                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
                          Organization
                        </span>
                        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                          {orgJoinMode === 'confirm'
                            ? 'Is this the organization you’re looking for?'
                            : orgJoinMode === 'invite'
                            ? 'Enter your invite link or code'
                            : 'Find or create your organization'}
                        </h1>
                        <p className={`text-xs sm:text-sm ${isLight ? 'text-slate-600' : 'text-slate-300/85'}`}>
                          {orgJoinMode === 'confirm'
                            ? 'Joining an existing team requires a valid invitation link or code.'
                            : orgJoinMode === 'invite'
                            ? 'Paste the invitation link or code shared by your organization admin.'
                            : 'We’ll check if your team already exists before creating a new workspace.'}
                        </p>
                      </div>

                      {(orgJoinMode === 'search' || orgJoinMode === 'create') && (
                        <div className="space-y-3">
                          <LiquidGlassInput
                            autoFocus
                            type="text"
                            required
                            minLength={2}
                            isLight={isLight}
                            liquidGlass={appearance.enableLiquidGlass}
                            leadingIcon={<Building2 className="w-4 h-4" />}
                            value={companyName}
                            onChange={(e) => {
                              setCompanyName(e.target.value);
                              if (orgJoinMode === 'create') setOrgJoinMode('search');
                              setOrgSearchDone(false);
                            }}
                            placeholder="Northstar Media"
                            className="py-3 text-sm"
                          />
                          {orgSearchDone && orgJoinMode === 'create' && (
                            <p className="text-xs text-[var(--text-secondary)]">
                              No matching organization found for “{companyName}”. Click Create Account to start a new workspace with you as Owner.
                            </p>
                          )}
                          <button
                            type="button"
                            onClick={() => setOrgJoinMode('invite')}
                            className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                          >
                            Have an invitation link or code instead?
                          </button>
                        </div>
                      )}

                      {orgJoinMode === 'confirm' && matchedOrgCandidate && (
                        <div className="space-y-4">
                          <div className="rounded-2xl bg-black/25 border border-white/[0.14] p-4 flex items-center gap-4">
                            {matchedOrgCandidate.logoUrl ? (
                              <img
                                src={resolveBackendAssetUrl(matchedOrgCandidate.logoUrl)}
                                alt={matchedOrgCandidate.name}
                                className="w-12 h-12 rounded-xl object-cover border border-white/20 shrink-0"
                              />
                            ) : (
                              <div className="w-12 h-12 rounded-xl bg-[#0A84FF]/20 border border-[#0A84FF]/35 flex items-center justify-center shrink-0">
                                <Building2 className="w-6 h-6 text-[#58a6ff]" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="text-base font-semibold text-white truncate">
                                {matchedOrgCandidate.name}
                              </p>
                              {matchedOrgCandidate.description && (
                                <p className="text-xs text-white/65 line-clamp-2">
                                  {matchedOrgCandidate.description}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2.5">
                            <LiquidGlassButton
                              type="button"
                              variant="accent"
                              size="md"
                              isLight={isLight}
                              liquidGlass={appearance.enableLiquidGlass}
                              onClick={() => {
                                setErrorMsg(null);
                                setOrgJoinMode('invite');
                              }}
                            >
                              Yes, join with invite
                            </LiquidGlassButton>
                            <LiquidGlassButton
                              type="button"
                              variant="secondary"
                              size="md"
                              isLight={isLight}
                              liquidGlass={appearance.enableLiquidGlass}
                              onClick={() => {
                                setErrorMsg(null);
                                const nextRejected = [...rejectedOrgIds, matchedOrgCandidate.id];
                                setRejectedOrgIds(nextRejected);
                                const remaining = orgMatches.filter(
                                  (o) => !nextRejected.includes(o.id)
                                );
                                if (remaining.length > 0) {
                                  setMatchedOrgCandidate(remaining[0]);
                                } else {
                                  setMatchedOrgCandidate(null);
                                  setOrgJoinMode('create');
                                }
                              }}
                            >
                              No, not this one
                            </LiquidGlassButton>
                          </div>
                        </div>
                      )}

                      {orgJoinMode === 'invite' && (
                        <div className="space-y-3">
                          <LiquidGlassInput
                            autoFocus
                            type="text"
                            required
                            isLight={isLight}
                            liquidGlass={appearance.enableLiquidGlass}
                            leadingIcon={<KeyRound className="w-4 h-4" />}
                            value={inviteCodeInput}
                            onChange={(e) => setInviteCodeInput(e.target.value)}
                            placeholder="https://.../invite/CODE or CODE"
                            className="py-3 text-sm"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              setInviteCodeInput('');
                              setMatchedOrgCandidate(null);
                              setOrgJoinMode('search');
                            }}
                            className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            ← Create a new organization instead
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {step === 5 && (
                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
                          Publishing Integration
                        </span>
                        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                          Connect your Buffer API key
                        </h1>
                        <p className={`text-xs sm:text-sm ${isLight ? 'text-slate-600' : 'text-slate-300/85'}`}>
                          Encrypted on the server using AES-256-GCM. Connecting automatically imports your published posts for the current month.
                        </p>
                      </div>

                      {keyStatus.hasBufferKey && (
                        <div className="p-3.5 rounded-2xl border border-emerald-400/35 bg-emerald-500/15 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 text-xs font-semibold text-emerald-300">
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span>
                              Buffer connected ({connectedChannels.length} channel
                              {connectedChannels.length === 1 ? '' : 's'})
                            </span>
                          </div>
                          <span className="text-[10px] opacity-80">Enter new key below to replace</span>
                        </div>
                      )}

                      <LiquidGlassInput
                        autoFocus={!keyStatus.hasBufferKey}
                        type="password"
                        isLight={isLight}
                        liquidGlass={appearance.enableLiquidGlass}
                        leadingIcon={<KeyRound className="w-4 h-4" />}
                        value={bufferKeyInput}
                        onChange={(e) => setBufferKeyInput(e.target.value)}
                        placeholder={
                          keyStatus.hasBufferKey
                            ? 'Already configured — leave blank to keep'
                            : 'Paste Buffer API Token'
                        }
                        className="py-3 text-sm"
                      />

                      {historyImportStatus.summary && (
                        <div className="p-3 rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] text-xs text-[var(--accent)] flex items-center gap-2">
                          <Calendar className="w-4 h-4 shrink-0" />
                          <span>{historyImportStatus.summary}</span>
                        </div>
                      )}
                      {historyImportStatus.warning && (
                        <div
                          className={`p-3 rounded-xl border border-amber-500/35 bg-amber-500/12 text-xs ${
                            isLight ? 'text-amber-900' : 'text-amber-200'
                          }`}
                        >
                          {historyImportStatus.warning}
                        </div>
                      )}
                    </div>
                  )}

                  {step === 6 && (
                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
                          Video Intelligence
                        </span>
                        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                          Connect your Gemini API key
                        </h1>
                        <p className={`text-xs sm:text-sm ${isLight ? 'text-slate-600' : 'text-slate-300/85'}`}>
                          Powers AI video analysis, grounded titles, captions, and hashtags when uploading content.
                        </p>
                      </div>

                      {keyStatus.hasGeminiKey && (
                        <div className="p-3.5 rounded-2xl border border-emerald-400/35 bg-emerald-500/15 flex items-center justify-between gap-3">
                          <div
                            className={`flex items-center gap-2.5 text-xs font-semibold ${
                              isLight ? 'text-emerald-800' : 'text-emerald-300'
                            }`}
                          >
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span>Gemini API key connected</span>
                          </div>
                          <span className="text-[10px] opacity-80">Enter new key below to replace</span>
                        </div>
                      )}

                      <LiquidGlassInput
                        autoFocus={!keyStatus.hasGeminiKey}
                        type="password"
                        isLight={isLight}
                        liquidGlass={appearance.enableLiquidGlass}
                        leadingIcon={<Sparkles className="w-4 h-4" />}
                        value={geminiKeyInput}
                        onChange={(e) => setGeminiKeyInput(e.target.value)}
                        placeholder={
                          keyStatus.hasGeminiKey
                            ? 'Already configured — leave blank to keep'
                            : 'Paste Gemini API Key (AIza...)'
                        }
                        className="py-3 text-sm"
                      />
                    </div>
                  )}

                  {step === 7 && (
                    <div className="space-y-5">
                      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                        <div className="space-y-1">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
                            Personalize Workspace
                          </span>
                          <h1 className="text-2xl font-extrabold tracking-tight">
                            Choose your theme
                          </h1>
                          <p className={`text-xs ${isLight ? 'text-slate-600' : 'text-slate-300/85'}`}>
                            Preview updates live across every surface. Fine-tune sliders anytime in Settings.
                          </p>
                        </div>

                        <LiquidGlassSegmentedControl<'dark' | 'light'>
                          value={selectedAppearance.appearanceMode === 'light' ? 'light' : 'dark'}
                          onChange={(mode) =>
                            setSelectedAppearance((prev) => ({
                              ...prev,
                              appearanceMode: mode,
                            }))
                          }
                          isLight={isLight}
                          liquidGlass={selectedAppearance.enableLiquidGlass}
                          options={[
                            { id: 'dark', label: 'Dark', icon: <Moon className="w-3.5 h-3.5" /> },
                            { id: 'light', label: 'Light', icon: <Sun className="w-3.5 h-3.5" /> },
                          ]}
                        />
                      </div>

                      {/* Interactive Preset Cards */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {APPEARANCE_PRESETS.map((preset) => {
                          const active = selectedAppearance.preset === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => handleSelectPreset(preset.id)}
                              className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                                active
                                  ? isLight
                                    ? 'bg-slate-900 text-white border-slate-900 shadow-lg'
                                    : 'bg-white/18 text-white border-white/60 shadow-[0_12px_30px_rgba(255,255,255,0.12)]'
                                  : isLight
                                  ? 'bg-white/55 border-white/75 text-slate-900 hover:bg-white/80'
                                  : 'bg-white/[0.06] border-white/15 text-slate-200 hover:bg-white/[0.11]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 mb-1.5">
                                <span className="text-xs font-extrabold">{preset.label}</span>
                                {active && <Check className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />}
                              </div>
                              <p className="text-[11px] opacity-75 leading-snug">
                                {preset.description}
                              </p>
                            </button>
                          );
                        })}
                      </div>

                      {/* Curated Photographic Wallpapers */}
                      <div className="space-y-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider opacity-70 block">
                          Photographic Backdrop
                        </span>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                          {BUILTIN_WALLPAPERS.map((wp) => {
                            const active =
                              selectedAppearance.wallpaper.sourceType === 'builtin' &&
                              selectedAppearance.wallpaper.builtinId === wp.id;
                            return (
                              <button
                                key={wp.id}
                                type="button"
                                onClick={() => handleSelectWallpaper(wp.id)}
                                className={`group relative rounded-2xl overflow-hidden border aspect-[16/10] cursor-pointer transition-all ${
                                  active
                                    ? 'ring-2 ring-[var(--accent)] border-white'
                                    : 'border-white/20 opacity-80 hover:opacity-100'
                                }`}
                              >
                                <img
                                  src={getBuiltinWallpaperPath(wp.id)}
                                  alt={wp.label}
                                  className="w-full h-full object-cover"
                                />
                                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent flex items-end p-2">
                                  <span className="text-[10px] font-bold text-white truncate">
                                    {wp.label}
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Live Mini Dashboard Preview showing real tiered materials */}
                      <div className="space-y-2">
                        <span className="text-[11.5px] font-medium text-[var(--text-secondary)] block">
                          Live Preview
                        </span>
                        <LiquidGlassSurface
                          material="frosted"
                          enabled={selectedAppearance.enableLiquidGlass}
                          isLight={selectedAppearance.appearanceMode === 'light'}
                          className="p-4"
                        >
                          <div className="flex items-center justify-between gap-3 mb-3">
                            <div className="flex items-center gap-2">
                              <Layers className="w-4 h-4 text-[var(--accent)]" />
                              <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                                {companyName.trim() || 'AutoBuffer Studio'}
                              </span>
                            </div>
                            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                              {selectedAppearance.enableLiquidGlass ? 'Liquid Glass' : 'Solid Surface'}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-2.5">
                            <div className="p-2.5 rounded-[12px] bg-[var(--control-bg)] border border-[var(--divider-subtle)]">
                              <div className="text-[11px] text-[var(--text-tertiary)]">Channels</div>
                              <div className="text-[15px] font-semibold tabular-nums mt-0.5 text-[var(--text-primary)]">
                                {connectedChannels.length}
                              </div>
                            </div>
                            <div className="p-2.5 rounded-[12px] bg-[var(--control-bg)] border border-[var(--divider-subtle)]">
                              <div className="text-[11px] text-[var(--text-tertiary)]">Imported</div>
                              <div className="text-[15px] font-semibold tabular-nums mt-0.5 text-[var(--text-primary)]">
                                {importedPosts ? importedPosts.length : 0}
                              </div>
                            </div>
                            <div className="p-2.5 rounded-[12px] bg-[var(--control-bg)] border border-[var(--divider-subtle)]">
                              <div className="text-[11px] text-[var(--text-tertiary)]">Blur</div>
                              <div className="text-[15px] font-semibold tabular-nums mt-0.5 text-[var(--text-primary)]">
                                {selectedAppearance.blur}px
                              </div>
                            </div>
                          </div>
                        </LiquidGlassSurface>
                      </div>
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>

              {errorMsg && (
                <div
                  role="alert"
                  className={`rounded-2xl border border-rose-500/35 bg-rose-500/12 px-4 py-3 text-xs flex items-center justify-between gap-3 ${
                    isLight ? 'text-rose-800' : 'text-rose-200'
                  }`}
                >
                  <span>{errorMsg}</span>
                  {conflictEmailExists && onSwitchToSignIn && (
                    <LiquidGlassButton
                      size="sm"
                      variant="secondary"
                      isLight={isLight}
                      onClick={() => onSwitchToSignIn(email)}
                    >
                      Sign In
                    </LiquidGlassButton>
                  )}
                </div>
              )}

              {/* Step Action Footer */}
              <div className="flex items-center justify-between gap-3 pt-2">
                <div>
                  {step > 1 && !(authedUser && step === 5) ? (
                    <LiquidGlassButton
                      variant="ghost"
                      size="md"
                      isLight={isLight}
                      liquidGlass={appearance.enableLiquidGlass}
                      icon={<ArrowLeft className="w-3.5 h-3.5" />}
                      onClick={() => goToStep(step - 1)}
                      disabled={isBusy}
                    >
                      Back
                    </LiquidGlassButton>
                  ) : (
                    <span className="text-[11px] opacity-65 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Encrypted cloud sync
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  {(step === 5 || step === 6) && (
                    <LiquidGlassButton
                      variant="ghost"
                      size="md"
                      isLight={isLight}
                      liquidGlass={appearance.enableLiquidGlass}
                      onClick={handleSkipStep}
                      disabled={isBusy}
                    >
                      Skip for now
                    </LiquidGlassButton>
                  )}

                  <LiquidGlassButton
                    type="submit"
                    variant="accent"
                    size="md"
                    isLight={isLight}
                    liquidGlass={appearance.enableLiquidGlass}
                    disabled={isBusy}
                    icon={
                      isBusy ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : step === 7 ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : undefined
                    }
                  >
                    {isBusy || orgSearching
                      ? step === 5
                        ? 'Connecting & Importing...'
                        : orgSearching
                        ? 'Searching...'
                        : 'Saving...'
                      : step === 4
                      ? orgJoinMode === 'search'
                        ? 'Check Organization'
                        : orgJoinMode === 'invite'
                        ? 'Verify & Create Account'
                        : authedUser
                        ? 'Continue'
                        : 'Create Account'
                      : step === 7
                      ? 'Finish & Enter Studio'
                      : 'Continue'}
                    {!isBusy && !orgSearching && step !== 7 && <ArrowRight className="w-3.5 h-3.5 ml-1" />}
                  </LiquidGlassButton>
                </div>
              </div>
            </form>
          </LiquidGlassSurface>
        </div>
      </main>

      <footer className="max-w-3xl w-full mx-auto text-center text-[11px] opacity-70 pb-safe space-y-1">
        {!authedUser && (
          <p>
            By creating an account, you agree to the{' '}
            <button
              type="button"
              onClick={() => navigateToPath('/terms')}
              className="underline hover:opacity-100 cursor-pointer"
            >
              Terms of Service
            </button>{' '}
            and{' '}
            <button
              type="button"
              onClick={() => navigateToPath('/privacy')}
              className="underline hover:opacity-100 cursor-pointer"
            >
              Privacy Policy
            </button>
            .
          </p>
        )}
        <p className="opacity-75">AutoBuffer Studio · Apple-Inspired Liquid Glass Workspace</p>
      </footer>
    </motion.div>
  );
};
