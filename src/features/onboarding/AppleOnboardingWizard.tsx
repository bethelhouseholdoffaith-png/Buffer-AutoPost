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
  Lock,
  Mail,
  Moon,
  RefreshCw,
  Server,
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
  getRuntimeInfo,
  importBufferMonthlyHistory,
  markWelcomeAnimationSeen,
  previewInvitation,
  registerAccount,
  resolveBackendAssetUrl,
  resolveStudioBackend,
  saveCloudPreferences,
  searchOrganizationsPublic,
  testAndSaveBackendUrl,
  updateOnboardingProgress,
} from '../../services/studioApi';
import { LEGAL_POLICY_VERSION } from '../legal/legalContent';
import { navigateToPath } from '../../utils/router';

const SESSION_DRAFT_KEY = 'autobuffer_onboarding_draft_v2';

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
  { step: 1, title: 'Your Name', label: 'Profile' },
  { step: 2, title: 'Email & Password', label: 'Account' },
  { step: 3, title: 'Business or Channel', label: 'Workspace' },
  { step: 4, title: 'Backend Connection', label: 'Infrastructure' },
  { step: 5, title: 'Social Accounts', label: 'Buffer' },
  { step: 6, title: 'AI Providers', label: 'AI Setup' },
  { step: 7, title: 'Theme & Complete', label: 'Finish' },
];

interface AppleOnboardingWizardProps {
  existingUser?: AuthUser | null;
  existingKeyStatus?: KeyStatus;
  existingChannels?: BufferChannel[];
  needsAdminBootstrap?: boolean;
  initialInviteCode?: string | null;
  onSwitchToSignIn?: (prefillEmail?: string) => void;
  onRegisteredUser?: (snapshot: AuthSnapshot) => void;
  onUserUpdated?: (user: AuthUser) => void;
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
  onUserUpdated,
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
      return Math.max(4, Math.min(7, existingUser.onboardingStep || 5));
    }
    return initialDraft?.step || 1;
  });
  const [direction, setDirection] = useState<1 | -1>(1);

  // Step 1-3 fields
  const [displayName, setDisplayName] = useState(
    existingUser?.displayName || initialDraft?.displayName || ''
  );
  const [email, setEmail] = useState(existingUser?.email || initialDraft?.email || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [companyName, setCompanyName] = useState(
    existingUser?.companyName || initialDraft?.companyName || ''
  );

  // Step 2 email availability check state
  const [emailCheckState, setEmailCheckState] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');

  // Step 3 organization search / join-or-create state
  const [orgMatches, setOrgMatches] = useState<OrganizationPublicMatch[]>([]);
  const [orgSearchDone, setOrgSearchDone] = useState(false);
  const [orgSearching, setOrgSearching] = useState(false);
  const [matchedOrgCandidate, setMatchedOrgCandidate] = useState<OrganizationPublicMatch | null>(null);
  const [orgJoinMode, setOrgJoinMode] = useState<'search' | 'confirm' | 'invite' | 'create'>(
    initialInviteCode ? 'invite' : 'search'
  );
  const [inviteCodeInput, setInviteCodeInput] = useState(initialInviteCode || '');
  const [rejectedOrgIds, setRejectedOrgIds] = useState<string[]>([]);

  // Step 4 Backend setup & auto-detection state
  const [backendStatus, setBackendStatus] = useState<'checking' | 'connected' | 'unreachable'>(() =>
    getRuntimeInfo().mode === 'backend' ? 'connected' : 'checking'
  );
  const [customBackendUrl, setCustomBackendUrl] = useState(() => getRuntimeInfo().backendUrl || '');
  const [showCustomBackendInput, setShowCustomBackendInput] = useState(false);
  const [isTestingBackend, setIsTestingBackend] = useState(false);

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

  // Probe live backend when Step 4 opens
  useEffect(() => {
    if (step !== 4) return;
    let active = true;
    setBackendStatus('checking');
    resolveStudioBackend()
      .then((res) => {
        if (!active) return;
        setBackendStatus(res.connected ? 'connected' : 'unreachable');
        if (res.backendUrl) setCustomBackendUrl(res.backendUrl);
      })
      .catch(() => {
        if (!active) return;
        setBackendStatus('unreachable');
      });
    return () => {
      active = false;
    };
  }, [step]);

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

  const persistAuthStep = async (nextStep: number, extra?: { companyName?: string; onboardingCompleted?: boolean }) => {
    if (!authedUser) return null;
    try {
      const res = await updateOnboardingProgress({
        onboardingStep: nextStep,
        onboardingCompleted: extra?.onboardingCompleted,
        companyName: extra?.companyName,
      });
      if (res.success && res.user) {
        setAuthedUser(res.user);
        onUserUpdated?.(res.user);
        return res.user;
      }
    } catch {
      // Non-blocking step save; user can still proceed locally
    }
    return null;
  };

  const handleTestCustomBackend = async () => {
    if (isTestingBackend) return;
    setErrorMsg(null);
    setIsTestingBackend(true);
    try {
      const res = await testAndSaveBackendUrl(customBackendUrl);
      if (res.success) {
        setBackendStatus('connected');
      } else {
        setBackendStatus('unreachable');
        setErrorMsg(res.error || 'Could not reach the specified backend URL.');
      }
    } catch {
      setBackendStatus('unreachable');
      setErrorMsg('Failed to test backend URL.');
    } finally {
      setIsTestingBackend(false);
    }
  };

  const createBackendAccountIfNeeded = async (): Promise<boolean> => {
    if (authedUser) return true;
    const cleanedCompany = companyName.trim();
    const usingInvite = orgJoinMode === 'invite' && inviteCodeInput.trim().length > 0;

    if (displayName.trim().length < 2) {
      setErrorMsg('Please go back to Step 1 and enter your name.');
      return false;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim().toLowerCase())) {
      setErrorMsg('Please go back to Step 2 and enter a valid email address.');
      return false;
    }
    if (password.length < 8) {
      setErrorMsg('Please go back to Step 2 and set a password (at least 8 characters).');
      return false;
    }

    const res = needsAdminBootstrap
      ? await bootstrapFirstAdmin(
          displayName.trim(),
          email.trim(),
          password,
          cleanedCompany || 'AutoBuffer'
        )
      : await registerAccount(displayName.trim(), email.trim(), password, cleanedCompany || displayName.trim(), {
          skipPersonalOrg: usingInvite,
          acceptedTermsVersion: LEGAL_POLICY_VERSION,
          acceptedPrivacyVersion: LEGAL_POLICY_VERSION,
        });

    if (!res.success || !res.user) {
      if ((res as any).status === 409) {
        setConflictEmailExists(true);
      }
      setErrorMsg(res.error || 'Could not create your account.');
      return false;
    }

    if (usingInvite) {
      const acc = await acceptInvitation(inviteCodeInput.trim(), matchedOrgCandidate?.id);
      if (!acc.success) {
        setErrorMsg(acc.error || 'Account created, but invite code could not be accepted.');
        return false;
      }
    }

    clearDraft();
    setPassword('');
    setAuthedUser(res.user);
    onRegisteredUser?.(res);
    return true;
  };

  const handleNext = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isBusy || orgSearching) return;
    setErrorMsg(null);
    setConflictEmailExists(false);

    // Step 1: Name
    if (step === 1) {
      if (displayName.trim().length < 2) {
        setErrorMsg('Please enter your name (at least 2 characters).');
        return;
      }
      goToStep(2);
      return;
    }

    // Step 2: Email + Password
    if (step === 2) {
      const cleanedEmail = email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanedEmail)) {
        setErrorMsg('Please enter a valid email address.');
        return;
      }
      if (!authedUser && password.length < 8) {
        setErrorMsg('Password must be at least 8 characters long.');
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
        if (res.success && res.available === false && !authedUser) {
          setEmailCheckState('taken');
          setConflictEmailExists(true);
          setErrorMsg('An account already exists for this email address.');
          return;
        }
        setEmailCheckState('available');
        setEmail(cleanedEmail);
        goToStep(3);
      } catch {
        setEmailCheckState('idle');
        setEmail(cleanedEmail);
        goToStep(3);
      } finally {
        setIsBusy(false);
      }
      return;
    }

    // Step 3: Account / Business / Channel Name
    if (step === 3) {
      const cleanedCompany = companyName.trim();
      const usingInvite = orgJoinMode === 'invite' && inviteCodeInput.trim().length > 0;

      if (orgJoinMode === 'confirm' && matchedOrgCandidate) {
        setErrorMsg('Please choose Yes (with an invite code) or No to continue.');
        return;
      }

      if (orgJoinMode === 'search' && !usingInvite) {
        if (cleanedCompany.length < 2) {
          setErrorMsg('Enter your business, studio, or channel name (at least 2 characters).');
          return;
        }
        if (backendStatus === 'connected' || getRuntimeInfo().mode === 'backend') {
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
        setErrorMsg('Please enter your account, business, or channel name.');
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
        await persistAuthStep(4, { companyName: cleanedCompany || undefined });
      }
      goToStep(4);
      return;
    }

    // Step 4: Backend availability & setup info -> creates backend account if needed & moves to Step 5
    if (step === 4) {
      setIsBusy(true);
      try {
        if (backendStatus !== 'connected') {
          const probe = await resolveStudioBackend();
          if (!probe.connected) {
            setBackendStatus('unreachable');
            setErrorMsg(
              'Backend is currently unreachable. Connect your backend URL below or click Skip for now to finish appearance setup.'
            );
            return;
          }
          setBackendStatus('connected');
        }

        const ok = await createBackendAccountIfNeeded();
        if (!ok) return;

        await persistAuthStep(5, { companyName: companyName.trim() || undefined });
        goToStep(5);
      } catch {
        setErrorMsg('Could not connect to studio server. Check your connection or skip for now.');
      } finally {
        setIsBusy(false);
      }
      return;
    }

    // Step 5: Buffer Social Account Connection
    if (step === 5) {
      if (keyStatus.hasBufferKey && !bufferKeyInput.trim()) {
        setIsBusy(true);
        await persistAuthStep(6);
        setIsBusy(false);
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

        await persistAuthStep(6);
        goToStep(6);
      } catch {
        setErrorMsg('Buffer connection error. Please verify your key and retry.');
      } finally {
        setIsBusy(false);
      }
      return;
    }

    // Step 6: AI Provider Setup
    if (step === 6) {
      if (!geminiKeyInput.trim()) {
        setIsBusy(true);
        await persistAuthStep(7);
        setIsBusy(false);
        goToStep(7);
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
        await persistAuthStep(7);
        goToStep(7);
      } catch {
        setErrorMsg('Could not verify Gemini API key.');
      } finally {
        setIsBusy(false);
      }
      return;
    }

    // Step 7: Completion & Theme Selection
    if (step === 7) {
      setIsBusy(true);
      try {
        await commitAppearance(selectedAppearance);
        if (companyName.trim()) {
          await saveCloudPreferences({ appName: companyName.trim() });
        }
        const doneRes = authedUser
          ? await updateOnboardingProgress({
              onboardingStep: 7,
              onboardingCompleted: true,
            })
          : { success: true, user: undefined };

        if (authedUser) {
          await markWelcomeAnimationSeen();
        }

        const fallbackUser: AuthUser = authedUser || {
          id: `local-${Date.now()}`,
          email: email.trim(),
          displayName: displayName.trim() || 'Studio Creator',
          companyName: companyName.trim() || 'AutoBuffer Studio',
          role: 'user',
          status: 'active',
          hasSeenWelcome: true,
          onboardingCompleted: true,
          onboardingStep: 7,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          lastLoginAt: Date.now(),
        };

        const finalUser: AuthUser = {
          ...(doneRes.user || fallbackUser),
          onboardingCompleted: true,
          onboardingStep: 7,
          hasSeenWelcome: true,
        };

        clearDraft();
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
          prefersReducedMotion ? 80 : 200
        );
      } catch {
        setErrorMsg('Could not finalize setup. Please try again.');
        setIsBusy(false);
      }
    }
  };

  // Single-click Skip handler: strictly advances forward & syncs parent user cleanly
  const handleSkipStep = async () => {
    if (isBusy) return;
    setErrorMsg(null);
    setConflictEmailExists(false);
    setIsBusy(true);
    try {
      if (step === 4) {
        if (backendStatus === 'connected' && !authedUser) {
          const ok = await createBackendAccountIfNeeded();
          if (!ok) {
            goToStep(7);
            return;
          }
          await persistAuthStep(5, { companyName: companyName.trim() || undefined });
          goToStep(5);
          return;
        }
        if (authedUser) {
          await persistAuthStep(5);
          goToStep(5);
          return;
        }
        // Static / offline mode skips integrations directly to Theme selection
        goToStep(7);
        return;
      }

      if (step === 5) {
        await persistAuthStep(6);
        goToStep(6);
        return;
      }

      if (step === 6) {
        await persistAuthStep(7);
        goToStep(7);
      }
    } finally {
      setIsBusy(false);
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
        : { x: dir > 0 ? 28 : -28, opacity: 0 },
    center: {
      x: 0,
      opacity: 1,
    },
    exit: (dir: number) =>
      prefersReducedMotion
        ? { opacity: 0 }
        : { x: dir > 0 ? -24 : 24, opacity: 0 },
  };

  const currentMeta = STEP_META[step - 1] || STEP_META[0];
  const progressPct = Math.round((step / 7) * 100);

  return (
    <motion.div
      animate={isExitingToStudio ? { opacity: 0 } : { opacity: 1 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className="min-h-screen w-screen flex flex-col justify-between p-4 sm:p-8 select-none overflow-y-auto"
    >
      {/* Top Bar + Segmented Progress Indicator */}
      <header className="max-w-3xl w-full mx-auto flex flex-col gap-4 pt-safe">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-9 h-9 rounded-[11px] font-semibold flex items-center justify-center text-[14px] border ${
                isLight
                  ? 'bg-[#18181b] text-white border-black/10'
                  : 'bg-white text-[#0b0d12] border-white/30'
              }`}
            >
              A
            </div>
            <div>
              <span className="text-[14px] font-semibold tracking-[-0.02em] block leading-none text-[var(--text-primary)]">
                {companyName.trim() || 'AutoBuffer Studio'}
              </span>
              <span className="text-[11.5px] text-[var(--text-tertiary)] block mt-1">
                {needsAdminBootstrap ? 'Administrator Setup' : 'Workspace Setup'}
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

        {/* 7-step progress bar */}
        <div className="space-y-1.5">
          <div className="grid grid-cols-7 gap-1.5">
            {STEP_META.map((item) => {
              const completed = item.step < step;
              const current = item.step === step;
              return (
                <div
                  key={item.step}
                  className={`h-[3px] rounded-full transition-colors duration-200 ${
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

      {/* Main Centered Onboarding Card */}
      <main className="flex-1 flex items-center justify-center py-6">
        <div className={`w-full ${step === 7 ? 'max-w-3xl' : 'max-w-lg'}`}>
          <LiquidGlassSurface
            material="frosted"
            enabled={appearance.enableLiquidGlass}
            isLight={isLight}
            elevated
            className="p-6 sm:p-8"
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
                    duration: prefersReducedMotion ? 0.08 : 0.2,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="space-y-5"
                >
                  {/* STEP 1: Your Name */}
                  {step === 1 && (
                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                          Step 1 · Profile
                        </span>
                        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                          What is your name?
                        </h1>
                        <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                          Used on your studio profile and team collaboration history.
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

                  {/* STEP 2: Email Address & Password */}
                  {step === 2 && (
                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                          Step 2 · Account Credentials
                        </span>
                        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                          Your email and password
                        </h1>
                        <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                          Used to sign in and keep your studio settings synced across devices.
                        </p>
                      </div>

                      <div className="space-y-3">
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

                        {!authedUser && (
                          <LiquidGlassInput
                            type={showPassword ? 'text' : 'password'}
                            required
                            minLength={8}
                            autoComplete="new-password"
                            isLight={isLight}
                            liquidGlass={appearance.enableLiquidGlass}
                            leadingIcon={<Lock className="w-4 h-4" />}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Create password (min. 8 characters)"
                            className="py-3 text-sm"
                            trailingAction={
                              <button
                                type="button"
                                onClick={() => setShowPassword((v) => !v)}
                                aria-label={showPassword ? 'Hide password' : 'Show password'}
                                className="p-1.5 rounded-lg cursor-pointer text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                              >
                                {showPassword ? (
                                  <EyeOff className="w-4 h-4" />
                                ) : (
                                  <Eye className="w-4 h-4" />
                                )}
                              </button>
                            }
                          />
                        )}

                        {emailCheckState === 'checking' && (
                          <p className="text-[11.5px] text-[var(--text-tertiary)] pl-1">
                            Checking availability…
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* STEP 3: Account / Business / Channel Name */}
                  {step === 3 && (
                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                          Step 3 · Workspace Identity
                        </span>
                        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                          {orgJoinMode === 'confirm'
                            ? 'Join existing workspace?'
                            : orgJoinMode === 'invite'
                            ? 'Enter invitation code'
                            : 'Business or channel name'}
                        </h1>
                        <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                          {orgJoinMode === 'confirm'
                            ? 'Joining a shared workspace requires an invitation link or code.'
                            : orgJoinMode === 'invite'
                            ? 'Paste the invitation code provided by your workspace admin.'
                            : 'Name your studio, business, or primary creator channel.'}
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
                              No existing workspace matched “{companyName}”. Continuing will create a new workspace.
                            </p>
                          )}
                          <button
                            type="button"
                            onClick={() => setOrgJoinMode('invite')}
                            className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline cursor-pointer"
                          >
                            Have an invitation link or code instead?
                          </button>
                        </div>
                      )}

                      {orgJoinMode === 'confirm' && matchedOrgCandidate && (
                        <div className="space-y-4">
                          <div className="rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-4 flex items-center gap-4">
                            {matchedOrgCandidate.logoUrl ? (
                              <img
                                src={resolveBackendAssetUrl(matchedOrgCandidate.logoUrl)}
                                alt={matchedOrgCandidate.name}
                                className="w-11 h-11 rounded-lg object-cover border border-[var(--divider-subtle)] shrink-0"
                              />
                            ) : (
                              <div className="w-11 h-11 rounded-lg bg-[var(--control-bg-hover)] border border-[var(--divider-subtle)] flex items-center justify-center shrink-0">
                                <Building2 className="w-5 h-5 text-[var(--text-secondary)]" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                                {matchedOrgCandidate.name}
                              </p>
                              {matchedOrgCandidate.description && (
                                <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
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
                              No, create new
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
                            ← Create a new workspace instead
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* STEP 4: Backend Availability & Setup Info */}
                  {step === 4 && (
                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                          Step 4 · Studio Infrastructure
                        </span>
                        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                          Backend service availability
                        </h1>
                        <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                          The AutoBuffer backend securely stores your encrypted API tokens, handles Buffer post scheduling, and runs server-side AI requests so private keys stay off your device.
                        </p>
                      </div>

                      <div className="rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-4 space-y-2.5">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <Server className="w-4 h-4 text-[var(--text-secondary)]" />
                            <span className="text-[13px] font-medium text-[var(--text-primary)]">
                              Backend Status
                            </span>
                          </div>
                          <span
                            className={`text-[12px] font-medium ${
                              backendStatus === 'connected'
                                ? 'text-[var(--semantic-green)]'
                                : backendStatus === 'checking'
                                ? 'text-[var(--text-secondary)]'
                                : 'text-[var(--semantic-amber)]'
                            }`}
                          >
                            {backendStatus === 'connected'
                              ? 'Connected & Ready'
                              : backendStatus === 'checking'
                              ? 'Checking…'
                              : 'Not Reachable'}
                          </span>
                        </div>

                        <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed">
                          {backendStatus === 'connected'
                            ? customBackendUrl
                              ? `Connected to ${customBackendUrl}. Server credentials remain private on the server.`
                              : 'Connected to the active same-origin studio server. No private server keys are needed here.'
                            : 'No studio backend responded at the default address. You can point to your deployed Render/HTTPS backend URL below or skip for now.'}
                        </p>

                        <button
                          type="button"
                          onClick={() => setShowCustomBackendInput((v) => !v)}
                          className="text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline cursor-pointer"
                        >
                          {showCustomBackendInput ? 'Hide custom backend URL' : 'Configure custom backend URL'}
                        </button>
                      </div>

                      {(showCustomBackendInput || backendStatus === 'unreachable') && (
                        <div className="flex gap-2">
                          <LiquidGlassInput
                            type="url"
                            isLight={isLight}
                            liquidGlass={appearance.enableLiquidGlass}
                            value={customBackendUrl}
                            onChange={(e) => setCustomBackendUrl(e.target.value)}
                            placeholder="https://your-autobuffer-api.onrender.com"
                            containerClassName="flex-1"
                          />
                          <LiquidGlassButton
                            type="button"
                            variant="secondary"
                            size="md"
                            isLight={isLight}
                            liquidGlass={appearance.enableLiquidGlass}
                            disabled={isTestingBackend}
                            onClick={handleTestCustomBackend}
                          >
                            {isTestingBackend ? 'Testing…' : 'Test'}
                          </LiquidGlassButton>
                        </div>
                      )}
                    </div>
                  )}

                  {/* STEP 5: Social Account Connection (Buffer) */}
                  {step === 5 && (
                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                          Step 5 · Social Accounts
                        </span>
                        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                          Connect your Buffer account
                        </h1>
                        <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                          Connect Buffer to sync your channels, queue slots, and this month’s published posts. Your token is encrypted on the server.
                        </p>
                      </div>

                      {keyStatus.hasBufferKey && (
                        <div className="p-3.5 rounded-xl border border-[color-mix(in_srgb,var(--semantic-green)_32%,transparent)] bg-[var(--semantic-green-soft)] flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2 text-xs font-medium text-[var(--semantic-green)]">
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span>
                              Buffer connected ({connectedChannels.length} channel
                              {connectedChannels.length === 1 ? '' : 's'})
                            </span>
                          </div>
                          <span className="text-[11px] text-[var(--text-secondary)]">
                            Optional: replace below
                          </span>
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
                            ? 'Already connected — leave blank to continue'
                            : 'Paste Buffer API Token'
                        }
                        className="py-3 text-sm"
                      />

                      {historyImportStatus.summary && (
                        <div className="p-3 rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] text-xs text-[var(--text-primary)] flex items-center gap-2">
                          <Calendar className="w-4 h-4 shrink-0" />
                          <span>{historyImportStatus.summary}</span>
                        </div>
                      )}
                      {historyImportStatus.warning && (
                        <div className="p-3 rounded-xl border border-[color-mix(in_srgb,var(--semantic-amber)_35%,transparent)] bg-[var(--semantic-amber-soft)] text-xs text-[var(--text-primary)]">
                          {historyImportStatus.warning}
                        </div>
                      )}
                    </div>
                  )}

                  {/* STEP 6: AI Provider Setup */}
                  {step === 6 && (
                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                          Step 6 · AI Providers
                        </span>
                        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                          Configure AI providers
                        </h1>
                        <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                          Cloudflare Workers AI runs automatically on the server for captions and YouTube SEO titles with no personal key required. Optionally connect Gemini for full video understanding; ChatGPT and DeepSeek can also be connected anytime in Settings.
                        </p>
                      </div>

                      {keyStatus.hasGeminiKey && (
                        <div className="p-3.5 rounded-xl border border-[color-mix(in_srgb,var(--semantic-green)_32%,transparent)] bg-[var(--semantic-green-soft)] flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2 text-xs font-medium text-[var(--semantic-green)]">
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span>Gemini API key connected</span>
                          </div>
                          <span className="text-[11px] text-[var(--text-secondary)]">
                            Optional: replace below
                          </span>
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
                            ? 'Already connected — leave blank to continue'
                            : 'Optional: Paste Gemini API Key (AIza...)'
                        }
                        className="py-3 text-sm"
                      />
                    </div>
                  )}

                  {/* STEP 7: Theme & Completion */}
                  {step === 7 && (
                    <div className="space-y-5">
                      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                        <div className="space-y-1">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                            Step 7 · Finalize
                          </span>
                          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                            Choose your starting theme
                          </h1>
                          <p className="text-xs text-[var(--text-secondary)]">
                            You can customize every detail later in Settings → Themes → Custom.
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

                      {/* Curated Theme Presets */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {APPEARANCE_PRESETS.slice(0, 3).map((preset) => {
                          const active = selectedAppearance.preset === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => handleSelectPreset(preset.id)}
                              className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[var(--nav-active-bg)] border-[var(--accent-border)] text-[var(--text-primary)]'
                                  : 'bg-[var(--control-bg)] border-[var(--divider-subtle)] text-[var(--text-secondary)] hover:bg-[var(--control-bg-hover)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 mb-1.5">
                                <span className="text-xs font-semibold">{preset.label}</span>
                                {active && <Check className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />}
                              </div>
                              <p className="text-[11px] opacity-80 leading-snug">
                                {preset.description}
                              </p>
                            </button>
                          );
                        })}
                      </div>

                      {/* Curated Photographic Backdrops */}
                      <div className="space-y-2">
                        <span className="text-[11.5px] font-medium text-[var(--text-secondary)] block">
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
                                className={`group relative rounded-xl overflow-hidden border aspect-[16/10] cursor-pointer transition-opacity ${
                                  active
                                    ? 'ring-2 ring-[var(--accent)] border-white opacity-100'
                                    : 'border-[var(--divider-subtle)] opacity-75 hover:opacity-100'
                                }`}
                              >
                                <img
                                  src={getBuiltinWallpaperPath(wp.id)}
                                  alt={wp.label}
                                  className="w-full h-full object-cover"
                                />
                                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent flex items-end p-2">
                                  <span className="text-[10px] font-medium text-white truncate">
                                    {wp.label}
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-xl border border-[color-mix(in_srgb,var(--semantic-red)_35%,transparent)] bg-[var(--semantic-red-soft)] px-4 py-3 text-xs text-[var(--text-primary)] flex items-center justify-between gap-3"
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
                    <span className="text-[11px] text-[var(--text-tertiary)] flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Encrypted cloud sync
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  {(step === 4 || step === 5 || step === 6) && (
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
                    disabled={isBusy || orgSearching}
                    icon={
                      isBusy || orgSearching ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : step === 7 ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : undefined
                    }
                  >
                    {isBusy || orgSearching
                      ? step === 5
                        ? 'Connecting…'
                        : orgSearching
                        ? 'Checking…'
                        : 'Saving…'
                      : step === 4
                      ? authedUser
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

      <footer className="max-w-3xl w-full mx-auto text-center text-[11px] text-[var(--text-tertiary)] pb-safe space-y-1">
        {!authedUser && (
          <p>
            By creating an account, you agree to the{' '}
            <button
              type="button"
              onClick={() => navigateToPath('/terms')}
              className="underline hover:text-[var(--text-primary)] cursor-pointer"
            >
              Terms of Service
            </button>{' '}
            and{' '}
            <button
              type="button"
              onClick={() => navigateToPath('/privacy')}
              className="underline hover:text-[var(--text-primary)] cursor-pointer"
            >
              Privacy Policy
            </button>
            .
          </p>
        )}
        <p>AutoBuffer Studio · Social Media Workspace</p>
      </footer>
    </motion.div>
  );
};
