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
  ShieldCheck,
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
  OrganizationInvitationPreview,
  OrganizationPublicMatch,
  SharedTeamResourcesSummary,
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
import { BufferPlusLogo } from '../../components/BufferPlusLogo';
import {
  LiquidGlassInput,
  LiquidGlassSegmentedControl,
} from '../../components/LiquidGlassPrimitives';
import {
  acceptInvitation,
  bootstrapFirstAdmin,
  checkEmailAvailability,
  connectBufferKey,
  importBufferMonthlyHistory,
  markWelcomeAnimationSeen,
  previewInvitation,
  registerAccount,
  resolveBackendAssetUrl,
  searchOrganizationsPublic,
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

const TOTAL_STEPS = 5;

const STEP_META = [
  { step: 1, title: 'Your Name', label: 'Profile' },
  { step: 2, title: 'Email & Password', label: 'Account' },
  { step: 3, title: 'Business or Team', label: 'Workspace' },
  { step: 4, title: 'Connect Buffer', label: 'Buffer' },
  { step: 5, title: 'Theme & Complete', label: 'Finish' },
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
      const rawStep = existingUser.onboardingStep || 4;
      if (rawStep >= 6 || (rawStep === 5 && existingKeyStatus?.hasBufferKey)) {
        return 5;
      }
      return 4;
    }
    return Math.min(4, initialDraft?.step || 1);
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
  const [invitePreview, setInvitePreview] = useState<OrganizationInvitationPreview | null>(null);
  const [inviteConfirmed, setInviteConfirmed] = useState(false);
  const [inviteChecking, setInviteChecking] = useState(false);
  const [joinedSharedResources, setJoinedSharedResources] = useState<SharedTeamResourcesSummary | null>(null);
  const [joinedTeamName, setJoinedTeamName] = useState<string | null>(null);
  const [rejectedOrgIds, setRejectedOrgIds] = useState<string[]>([]);

  // Authenticated state across steps 3-5
  const [authedUser, setAuthedUser] = useState<AuthUser | null>(existingUser);
  const [keyStatus, setKeyStatus] = useState<KeyStatus>(
    existingKeyStatus || { hasBufferKey: false, hasGeminiKey: false }
  );
  const [connectedChannels, setConnectedChannels] = useState<BufferChannel[]>(existingChannels);
  const [importedPosts, setImportedPosts] = useState<any[] | undefined>(undefined);

  // Step 4 transient Buffer key input (never saved to localStorage/sessionStorage)
  const [bufferKeyInput, setBufferKeyInput] = useState('');
  const [showBufferKey, setShowBufferKey] = useState(false);
  const [historyImportStatus, setHistoryImportStatus] = useState<{
    running: boolean;
    summary?: string;
    warning?: string;
  }>({ running: false });

  // Step 5 preview state
  const [selectedAppearance, setSelectedAppearance] = useState<AppearanceSettings>(
    savedAppearance
  );
  const [isExitingToStudio, setIsExitingToStudio] = useState(false);

  const [isBusy, setIsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [conflictEmailExists, setConflictEmailExists] = useState(false);

  const usingInvite =
    Boolean(joinedTeamName) || (orgJoinMode === 'invite' && inviteCodeInput.trim().length > 0 && inviteConfirmed);
  const requiresBufferKeyForStep4 = !usingInvite && !needsAdminBootstrap;

  // Keep draft updated before account creation
  useEffect(() => {
    if (!authedUser && step <= 4) {
      writeDraft({ displayName, email, companyName, step });
    }
  }, [authedUser, displayName, email, companyName, step]);

  // Apply live CSS preview during Step 5
  useEffect(() => {
    if (step === 5) {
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

  const persistAuthStep = async (
    nextStep: number,
    extra?: { companyName?: string; onboardingCompleted?: boolean }
  ) => {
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
      // Non-blocking step save
    }
    return null;
  };

  const syncInitialMonthlyHistory = async () => {
    try {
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
    } catch {
      setHistoryImportStatus({ running: false });
    }
  };

  const createBackendAccount = async (options: {
    skipPersonalOrg: boolean;
    bufferToken?: string;
    requireBufferKey?: boolean;
  }): Promise<AuthUser | null> => {
    if (authedUser) return authedUser;

    const cleanedCompany = companyName.trim();
    if (displayName.trim().length < 2) {
      setErrorMsg('Please go back to Step 1 and enter your name.');
      return null;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim().toLowerCase())) {
      setErrorMsg('Please go back to Step 2 and enter a valid email address.');
      return null;
    }
    if (password.length < 8) {
      setErrorMsg('Please go back to Step 2 and set a password (at least 8 characters).');
      return null;
    }

    const res = needsAdminBootstrap
      ? await bootstrapFirstAdmin(
          displayName.trim(),
          email.trim(),
          password,
          cleanedCompany || 'BufferPlus'
        )
      : await registerAccount(
          displayName.trim(),
          email.trim(),
          password,
          cleanedCompany || displayName.trim(),
          {
            skipPersonalOrg: options.skipPersonalOrg,
            bufferToken: options.bufferToken,
            requireBufferKey: options.requireBufferKey,
            acceptedTermsVersion: LEGAL_POLICY_VERSION,
            acceptedPrivacyVersion: LEGAL_POLICY_VERSION,
          }
        );

    if (!res.success || !res.user) {
      if ((res as any).status === 409) {
        setConflictEmailExists(true);
      }
      setErrorMsg(res.error || 'Could not create your account.');
      return null;
    }

    if (options.skipPersonalOrg && inviteCodeInput.trim()) {
      const acc = await acceptInvitation(
        inviteCodeInput.trim(),
        matchedOrgCandidate?.id || invitePreview?.organizationId
      );
      if (!acc.success) {
        setErrorMsg(acc.error || 'Account created, but invite code could not be accepted.');
        return null;
      }
      if (acc.sharedResources) setJoinedSharedResources(acc.sharedResources);
      if (acc.organizationName) setJoinedTeamName(acc.organizationName);
    }

    clearDraft();
    setPassword('');
    setAuthedUser(res.user);
    if (res.keyStatus) setKeyStatus(res.keyStatus);
    if (res.channels) setConnectedChannels(res.channels);
    onRegisteredUser?.(res);
    return res.user;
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

    // Step 3: Team Invitation or Workspace Creation
    if (step === 3) {
      const cleanedCompany = companyName.trim();
      const joiningWithInvite = orgJoinMode === 'invite' && inviteCodeInput.trim().length > 0;

      if (orgJoinMode === 'confirm' && matchedOrgCandidate) {
        setErrorMsg('Please choose Yes (with an invite code) or No to continue.');
        return;
      }

      if (orgJoinMode === 'search' && !joiningWithInvite) {
        if (cleanedCompany.length < 2) {
          setErrorMsg('Enter your business, studio, or channel name (at least 2 characters).');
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

      if (joiningWithInvite) {
        const rawCode = inviteCodeInput.trim();
        if (!invitePreview?.valid) {
          setInviteChecking(true);
          try {
            const prev = await previewInvitation(rawCode);
            if (!prev.valid) {
              setInvitePreview(prev);
              setInviteConfirmed(false);
              setErrorMsg(prev.reason || 'That invitation link or code is invalid, revoked, or expired.');
              return;
            }
            setInvitePreview(prev);
            if (prev.sharedResources) setJoinedSharedResources(prev.sharedResources);
            if (prev.organizationName) setJoinedTeamName(prev.organizationName);
            setInviteConfirmed(false);
            return;
          } catch {
            setErrorMsg('Could not validate that invite link right now.');
            return;
          } finally {
            setInviteChecking(false);
          }
        }
        if (!inviteConfirmed) {
          setErrorMsg('Please confirm joining the team above to continue.');
          return;
        }

        // Invited users create & join immediately so team's shared Buffer status loads cleanly in Step 4
        setIsBusy(true);
        try {
          if (!authedUser) {
            const created = await createBackendAccount({ skipPersonalOrg: true });
            if (!created) return;
          } else {
            const acc = await acceptInvitation(
              inviteCodeInput.trim(),
              matchedOrgCandidate?.id || invitePreview?.organizationId
            );
            if (!acc.success) {
              setErrorMsg(acc.error || 'Could not join team with that invite.');
              return;
            }
            if (acc.sharedResources) setJoinedSharedResources(acc.sharedResources);
            if (acc.organizationName) setJoinedTeamName(acc.organizationName);
            await persistAuthStep(4, { companyName: cleanedCompany || undefined });
          }
          goToStep(4);
        } finally {
          setIsBusy(false);
        }
        return;
      }

      if (cleanedCompany.length < 2) {
        setErrorMsg('Please enter your account, business, or channel name, or paste a team invitation link.');
        return;
      }

      if (authedUser) {
        await persistAuthStep(4, { companyName: cleanedCompany || undefined });
      }
      goToStep(4);
      return;
    }

    // Step 4: Connect Buffer Account (required for new teams, optional for invited members)
    if (step === 4) {
      const cleanedToken = bufferKeyInput.trim().replace(/^bearer\s+/i, '');

      // Case 1: New user creating their own workspace/team — require & verify Buffer key server-side with registration
      if (!authedUser) {
        if (!needsAdminBootstrap && !cleanedToken) {
          setErrorMsg('Enter and verify your Buffer API key to create your team workspace.');
          return;
        }
        setIsBusy(true);
        try {
          const created = await createBackendAccount({
            skipPersonalOrg: false,
            bufferToken: cleanedToken || undefined,
            requireBufferKey: !needsAdminBootstrap,
          });
          if (!created) return;

          setBufferKeyInput('');
          if (cleanedToken) {
            if (needsAdminBootstrap) {
              const conn = await connectBufferKey(cleanedToken);
              if (conn.success) {
                setKeyStatus((prev) => ({
                  ...prev,
                  hasBufferKey: true,
                  bufferKeyMask: conn.maskedKey ?? prev.bufferKeyMask,
                }));
                setConnectedChannels(conn.channels || []);
              }
            } else {
              setKeyStatus((prev) => ({ ...prev, hasBufferKey: true }));
            }
            await syncInitialMonthlyHistory();
          }

          await persistAuthStep(5);
          goToStep(5);
        } catch {
          setErrorMsg('Could not verify your Buffer API key. Please check the key and try again.');
        } finally {
          setIsBusy(false);
        }
        return;
      }

      // Case 2: Already signed-in user in Step 4 entering or keeping a Buffer key
      if (keyStatus.hasBufferKey && !cleanedToken) {
        setIsBusy(true);
        await persistAuthStep(5);
        setIsBusy(false);
        goToStep(5);
        return;
      }

      if (!cleanedToken) {
        if (requiresBufferKeyForStep4) {
          setErrorMsg('Enter a valid Buffer API key to finish creating your workspace.');
          return;
        }
        setIsBusy(true);
        await persistAuthStep(5);
        setIsBusy(false);
        goToStep(5);
        return;
      }

      setIsBusy(true);
      try {
        const conn = await connectBufferKey(cleanedToken);
        if (!conn.success) {
          setErrorMsg(conn.error || 'Could not verify Buffer API key. Check your token and try again.');
          return;
        }
        setBufferKeyInput('');
        setShowBufferKey(false);
        setKeyStatus((prev) => ({
          ...prev,
          hasBufferKey: true,
          bufferKeyMask: conn.maskedKey ?? prev.bufferKeyMask,
        }));
        setConnectedChannels(conn.channels || []);

        await syncInitialMonthlyHistory();
        await persistAuthStep(5);
        goToStep(5);
      } catch {
        setErrorMsg('Buffer connection error. Please verify your key and retry.');
      } finally {
        setIsBusy(false);
      }
      return;
    }

    // Step 5: Theme & Completion
    if (step === 5) {
      setIsBusy(true);
      try {
        await commitAppearance(selectedAppearance);
        const doneRes = authedUser
          ? await updateOnboardingProgress({
              onboardingStep: 5,
              onboardingCompleted: true,
            })
          : { success: true, user: undefined };

        if (authedUser) {
          await markWelcomeAnimationSeen();
        }

        const fallbackUser: AuthUser = authedUser || {
          id: `local-${Date.now()}`,
          email: email.trim(),
          displayName: displayName.trim() || 'Creator',
          companyName: companyName.trim() || joinedTeamName || 'BufferPlus',
          role: 'user',
          status: 'active',
          hasSeenWelcome: true,
          onboardingCompleted: true,
          onboardingStep: 5,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          lastLoginAt: Date.now(),
        };

        const finalUser: AuthUser = {
          ...(doneRes.user || fallbackUser),
          onboardingCompleted: true,
          onboardingStep: 5,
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

  // Skip handler only permitted in Step 4 when joining via valid team invite or admin bootstrap
  const handleSkipStep = async () => {
    if (isBusy || step !== 4 || requiresBufferKeyForStep4) return;
    setErrorMsg(null);
    setConflictEmailExists(false);
    setIsBusy(true);
    try {
      await persistAuthStep(5);
      goToStep(5);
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
  const progressPct = Math.round((step / TOTAL_STEPS) * 100);

  return (
    <motion.div
      animate={isExitingToStudio ? { opacity: 0 } : { opacity: 1 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className="min-h-screen w-screen flex flex-col justify-between p-4 sm:p-8 select-none overflow-y-auto"
    >
      {/* Top Bar + Segmented 5-Step Progress Indicator */}
      <header className="max-w-3xl w-full mx-auto flex flex-col gap-4 pt-safe">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigateToPath('/')}
            className="flex items-center gap-3 cursor-pointer group text-left"
            aria-label="BufferPlus home"
          >
            <div className="w-9 h-9 rounded-[11px] bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center transition-transform group-hover:scale-[1.03]">
              <BufferPlusLogo size={22} />
            </div>
            <div>
              <span className="text-[14.5px] font-semibold tracking-[-0.02em] block leading-none text-[var(--text-primary)]">
                BufferPlus
              </span>
              <span className="text-[11px] text-[var(--text-tertiary)] block mt-1">
                {needsAdminBootstrap ? 'Administrator Setup' : 'Create your account'}
              </span>
            </div>
          </button>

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
              Step {step} of {TOTAL_STEPS}
            </span>
          </div>
        </div>

        {/* 5-step progress bar */}
        <div className="space-y-1.5">
          <div className="grid grid-cols-5 gap-1.5">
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
        <div className={`w-full ${step === 5 ? 'max-w-3xl' : 'max-w-lg'}`}>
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
                          Used to sign in and keep your studio workspace synced across devices.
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

                  {/* STEP 3: Team Invitation Link or New Workspace */}
                  {step === 3 && (
                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                          Step 3 · Team or Personal Workspace
                        </span>
                        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                          {orgJoinMode === 'confirm'
                            ? 'Join existing workspace?'
                            : orgJoinMode === 'create' || orgJoinMode === 'search'
                            ? 'Do you have a team invitation link?'
                            : 'Verify your team invitation'}
                        </h1>
                        <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                          {orgJoinMode === 'confirm'
                            ? 'Joining a shared workspace requires an invitation link or code.'
                            : orgJoinMode === 'invite'
                            ? 'Paste the invitation link or code from your team admin to view team details before joining.'
                            : 'Join an existing team with an invite link (no personal Buffer key required), or create your own workspace.'}
                        </p>
                      </div>

                      {(orgJoinMode === 'search' || orgJoinMode === 'create') && (
                        <div className="space-y-3">
                          <div className="rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-3.5 space-y-2.5">
                            <p className="text-xs font-medium text-[var(--text-primary)]">
                              Have a team invitation link or code?
                            </p>
                            <div className="flex flex-col sm:flex-row gap-2">
                              <div className="flex-1 min-w-0">
                                <LiquidGlassInput
                                  type="text"
                                  isLight={isLight}
                                  liquidGlass={appearance.enableLiquidGlass}
                                  leadingIcon={<KeyRound className="w-4 h-4" />}
                                  value={inviteCodeInput}
                                  onChange={(e) => {
                                    setInviteCodeInput(e.target.value);
                                    setInvitePreview(null);
                                    setInviteConfirmed(false);
                                    if (e.target.value.trim()) setOrgJoinMode('invite');
                                  }}
                                  placeholder="https://.../invite/CODE or CODE"
                                  className="py-2.5 text-sm"
                                />
                              </div>
                              <LiquidGlassButton
                                type="button"
                                variant="secondary"
                                size="md"
                                isLight={isLight}
                                liquidGlass={appearance.enableLiquidGlass}
                                disabled={!inviteCodeInput.trim()}
                                onClick={() => {
                                  setErrorMsg(null);
                                  setOrgJoinMode('invite');
                                }}
                              >
                                Check Invite
                              </LiquidGlassButton>
                            </div>
                          </div>

                          <div className="flex items-center gap-3 text-[11px] uppercase tracking-wider text-[var(--text-tertiary)]">
                            <span className="h-px flex-1 bg-[var(--divider-subtle)]" />
                            <span>Or create a new team / workspace</span>
                            <span className="h-px flex-1 bg-[var(--divider-subtle)]" />
                          </div>

                          <LiquidGlassInput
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
                            placeholder="Your business, studio, or channel name"
                            className="py-3 text-sm"
                          />
                          {orgSearchDone && orgJoinMode === 'create' && (
                            <p className="text-xs text-[var(--text-secondary)]">
                              No existing workspace matched “{companyName}”. Next, connect your Buffer account to finish creating this workspace.
                            </p>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setErrorMsg(null);
                              setInviteCodeInput('');
                              setInvitePreview(null);
                              setInviteConfirmed(false);
                              if (companyName.trim().length < 2 && displayName.trim().length >= 2) {
                                setCompanyName(`${displayName.trim()}'s Workspace`);
                              }
                              setOrgJoinMode('create');
                            }}
                            className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline cursor-pointer"
                          >
                            Use my name &amp; create new workspace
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
                          <div className="flex flex-col sm:flex-row gap-2">
                            <div className="flex-1 min-w-0">
                              <LiquidGlassInput
                                autoFocus
                                type="text"
                                required
                                isLight={isLight}
                                liquidGlass={appearance.enableLiquidGlass}
                                leadingIcon={<KeyRound className="w-4 h-4" />}
                                value={inviteCodeInput}
                                onChange={(e) => {
                                  setInviteCodeInput(e.target.value);
                                  setInvitePreview(null);
                                  setInviteConfirmed(false);
                                  setErrorMsg(null);
                                }}
                                placeholder="https://.../invite/CODE or CODE"
                                className="py-3 text-sm"
                              />
                            </div>
                            <LiquidGlassButton
                              type="button"
                              variant="secondary"
                              size="md"
                              isLight={isLight}
                              liquidGlass={appearance.enableLiquidGlass}
                              disabled={inviteChecking || !inviteCodeInput.trim()}
                              onClick={async () => {
                                const rawCode = inviteCodeInput.trim();
                                if (!rawCode) return;
                                setErrorMsg(null);
                                setInviteChecking(true);
                                try {
                                  const prev = await previewInvitation(rawCode);
                                  setInvitePreview(prev);
                                  if (!prev.valid) {
                                    setInviteConfirmed(false);
                                    setErrorMsg(
                                      prev.reason ||
                                        'This invitation link or code is invalid, revoked, or expired.'
                                    );
                                    return;
                                  }
                                  if (prev.sharedResources) {
                                    setJoinedSharedResources(prev.sharedResources);
                                  }
                                  if (prev.organizationName) {
                                    setJoinedTeamName(prev.organizationName);
                                  }
                                  setInviteConfirmed(false);
                                } catch {
                                  setErrorMsg('Could not verify that invitation right now.');
                                } finally {
                                  setInviteChecking(false);
                                }
                              }}
                            >
                              {inviteChecking ? 'Checking…' : 'Verify Link'}
                            </LiquidGlassButton>
                          </div>

                          {invitePreview?.valid && (
                            <div className="rounded-xl border border-[color-mix(in_srgb,var(--semantic-green)_32%,transparent)] bg-[var(--control-bg)] p-4 space-y-3">
                              <div className="flex items-center gap-3">
                                {invitePreview.organizationLogoUrl ? (
                                  <img
                                    src={resolveBackendAssetUrl(invitePreview.organizationLogoUrl)}
                                    alt={invitePreview.organizationName || 'Team'}
                                    className="w-10 h-10 rounded-lg object-cover border border-[var(--divider-subtle)] shrink-0"
                                  />
                                ) : (
                                  <div className="w-10 h-10 rounded-lg bg-[var(--control-bg-hover)] border border-[var(--divider-subtle)] flex items-center justify-center shrink-0">
                                    <Building2 className="w-5 h-5 text-[var(--text-secondary)]" />
                                  </div>
                                )}
                                <div className="min-w-0 flex-1">
                                  <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                                    {invitePreview.organizationName}
                                  </p>
                                  <p className="text-xs text-[var(--text-secondary)]">
                                    Assigned Role:{' '}
                                    <span className="font-medium capitalize">
                                      {invitePreview.role || 'member'}
                                    </span>
                                    {typeof invitePreview.remainingUses === 'number'
                                      ? ` · ${invitePreview.remainingUses} invite use${invitePreview.remainingUses === 1 ? '' : 's'} left`
                                      : ''}
                                  </p>
                                </div>
                              </div>

                              <div className="rounded-lg border border-[var(--divider-subtle)] bg-[var(--surface-panel)] px-3 py-2 flex items-center gap-2 text-xs">
                                <CheckCircle2
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    invitePreview.sharedResources?.hasSharedBuffer
                                      ? 'text-[var(--semantic-green)]'
                                      : 'text-[var(--text-tertiary)]'
                                  }`}
                                />
                                <span className="text-[var(--text-secondary)]">
                                  {invitePreview.sharedResources?.hasSharedBuffer
                                    ? `Team Buffer connected (${invitePreview.sharedResources.sharedChannelCount ?? 0} channel${invitePreview.sharedResources.sharedChannelCount === 1 ? '' : 's'}) — no personal API key needed`
                                    : 'You can join immediately without your own Buffer API key'}
                                </span>
                              </div>

                              <label className="flex items-start gap-2.5 pt-1 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={inviteConfirmed}
                                  onChange={(e) => {
                                    setInviteConfirmed(e.target.checked);
                                    if (e.target.checked) setErrorMsg(null);
                                  }}
                                  className="mt-0.5 h-4 w-4 accent-[var(--accent)] cursor-pointer"
                                />
                                <span className="text-xs text-[var(--text-primary)] leading-snug">
                                  Confirm &amp; join <strong>{invitePreview.organizationName}</strong>
                                </span>
                              </label>
                            </div>
                          )}

                          {invitePreview && !invitePreview.valid && (
                            <p className="text-xs text-[var(--semantic-red)]">
                              {invitePreview.reason || 'This invitation link is invalid, revoked, or expired.'}
                            </p>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setInviteCodeInput('');
                              setInvitePreview(null);
                              setInviteConfirmed(false);
                              setJoinedSharedResources(null);
                              setJoinedTeamName(null);
                              setMatchedOrgCandidate(null);
                              setErrorMsg(null);
                              setOrgJoinMode('search');
                            }}
                            className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            ← Create a new team workspace instead
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* STEP 4: Connect Buffer */}
                  {step === 4 && (
                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                          Step 4 · Connect Buffer
                        </span>
                        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                          {requiresBufferKeyForStep4
                            ? 'Connect your Buffer account'
                            : 'Team Buffer connection ready'}
                        </h1>
                        <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                          {requiresBufferKeyForStep4
                            ? 'Buffer access is required to create a new team workspace so BufferPlus can sync your social channels, queue slots, and scheduled posts. Your key is encrypted server-side.'
                            : 'Because you joined an existing team via invitation, you can rely on your team’s authorized Buffer connection without entering a personal key.'}
                        </p>
                      </div>

                      {joinedTeamName && joinedSharedResources?.hasSharedBuffer ? (
                        <div className="p-3.5 rounded-xl border border-[color-mix(in_srgb,var(--semantic-green)_32%,transparent)] bg-[var(--semantic-green-soft)] space-y-1">
                          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--semantic-green)]">
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span>
                              Team Buffer active for {joinedTeamName} (
                              {joinedSharedResources.sharedChannelCount ?? 0} channel
                              {joinedSharedResources.sharedChannelCount === 1 ? '' : 's'})
                            </span>
                          </div>
                          <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                            Team credentials remain encrypted on the server and are never exposed. You can optionally add your own Buffer key below or continue directly.
                          </p>
                        </div>
                      ) : joinedTeamName ? (
                        <div className="p-3.5 rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] text-xs text-[var(--text-secondary)] leading-relaxed">
                          You joined <strong className="text-[var(--text-primary)]">{joinedTeamName}</strong>. A personal Buffer API key is optional—click Continue to pick your theme.
                        </div>
                      ) : null}

                      {keyStatus.hasBufferKey && (
                        <div className="p-3.5 rounded-xl border border-[color-mix(in_srgb,var(--semantic-green)_32%,transparent)] bg-[var(--semantic-green-soft)] flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2 text-xs font-medium text-[var(--semantic-green)]">
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span>
                              Buffer connected
                              {keyStatus.bufferKeyMask ? ` (${keyStatus.bufferKeyMask})` : ''}
                              {connectedChannels.length > 0
                                ? ` · ${connectedChannels.length} channel${connectedChannels.length === 1 ? '' : 's'}`
                                : ''}
                            </span>
                          </div>
                          <span className="text-[11px] text-[var(--text-secondary)]">
                            Verified
                          </span>
                        </div>
                      )}

                      <div className="space-y-2">
                        <LiquidGlassInput
                          autoFocus={requiresBufferKeyForStep4 && !keyStatus.hasBufferKey}
                          type={showBufferKey ? 'text' : 'password'}
                          required={requiresBufferKeyForStep4 && !keyStatus.hasBufferKey}
                          isLight={isLight}
                          liquidGlass={appearance.enableLiquidGlass}
                          leadingIcon={<KeyRound className="w-4 h-4" />}
                          value={bufferKeyInput}
                          onChange={(e) => {
                            setBufferKeyInput(e.target.value);
                            setErrorMsg(null);
                          }}
                          placeholder={
                            requiresBufferKeyForStep4 && !keyStatus.hasBufferKey
                              ? 'Paste your Buffer API Token (required)'
                              : 'Optional: Paste a personal Buffer API Token'
                          }
                          className="py-3 text-sm"
                          trailingAction={
                            <button
                              type="button"
                              onClick={() => setShowBufferKey((s) => !s)}
                              aria-label={showBufferKey ? 'Hide Buffer key' : 'Show Buffer key'}
                              className="p-1.5 rounded-lg cursor-pointer text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                            >
                              {showBufferKey ? (
                                <EyeOff className="w-4 h-4" />
                              ) : (
                                <Eye className="w-4 h-4" />
                              )}
                            </button>
                          }
                        />
                        <p className="text-[11px] text-[var(--text-tertiary)] flex items-center justify-between gap-2">
                          <span>Validated directly with Buffer before continuing.</span>
                          <a
                            href="https://publish.buffer.com/settings/api"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="underline hover:text-[var(--text-primary)] shrink-0"
                          >
                            Get Buffer API key
                          </a>
                        </p>
                      </div>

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

                  {/* STEP 5: Theme & Completion */}
                  {step === 5 && (
                    <div className="space-y-5">
                      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                        <div className="space-y-1">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                            Step 5 · Finalize
                          </span>
                          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                            Choose your starting theme
                          </h1>
                          <p className="text-xs text-[var(--text-secondary)]">
                            You can customize themes or connect AI providers anytime in Settings.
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
                  {step > 1 && !(authedUser && step === 4) ? (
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
                  {step === 4 && !requiresBufferKeyForStep4 && (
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
                    disabled={isBusy || orgSearching || inviteChecking}
                    icon={
                      isBusy || orgSearching || inviteChecking ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : step === 5 ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : undefined
                    }
                  >
                    {isBusy || orgSearching || inviteChecking
                      ? step === 4
                        ? 'Verifying Buffer…'
                        : orgSearching || inviteChecking
                        ? 'Checking…'
                        : 'Saving…'
                      : step === 4
                      ? !authedUser
                        ? 'Verify & Create Workspace'
                        : bufferKeyInput.trim()
                        ? 'Verify & Continue'
                        : 'Continue'
                      : step === 5
                      ? 'Finish & Enter BufferPlus'
                      : 'Continue'}
                    {!isBusy && !orgSearching && !inviteChecking && step !== 5 && (
                      <ArrowRight className="w-3.5 h-3.5 ml-1" />
                    )}
                  </LiquidGlassButton>
                </div>
              </div>
            </form>
          </LiquidGlassSurface>

          {!authedUser && onSwitchToSignIn && (
            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={() => onSwitchToSignIn(email || undefined)}
                className="text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
              >
                Already have an account?{' '}
                <span className="font-semibold underline underline-offset-4 text-[var(--text-primary)]">
                  Click here to log in.
                </span>
              </button>
            </div>
          )}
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
        <p>BufferPlus · Giving Buffer the tools it needs</p>
      </footer>
    </motion.div>
  );
};
