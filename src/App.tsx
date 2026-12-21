import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Menu, Upload, AlertCircle, X, Shield, Sparkles } from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { CalendarGrid, ScheduledPostItem } from './components/CalendarGrid';
import { UploadWizardModal } from './components/UploadWizardModal';
import { SettingsModal, AppSettings } from './components/SettingsModal';
import { EditPostModal } from './components/EditPostModal';
import { OnboardingModal } from './features/onboarding/OnboardingModal';
import { AppleOnboardingWizard } from './features/onboarding/AppleOnboardingWizard';
import { WelcomeAnimation } from './components/WelcomeAnimation';
import { InstallPwaModal } from './components/InstallPwaModal';
import { MobileBottomNav, StudioTab } from './components/MobileBottomNav';
import { LiquidGlassButton } from './components/LiquidGlassButton';
import { LiquidGlassSurface } from './components/LiquidGlassSurface';
import { HomeDashboardView } from './components/HomeDashboardView';
import { ContentLibraryView } from './components/ContentLibraryView';
import { AnalyticsView } from './components/AnalyticsView';
import { AuthScreen } from './features/auth/AuthScreen';
import { AdminDashboard } from './features/admin/AdminDashboard';
import { AppearanceProvider, useAppearance } from './context/AppearanceContext';
import { DEFAULT_APPEARANCE_SETTINGS, toStudioTheme } from './styles/appearanceTheme';
import {
  AppearanceSettings,
  AuthSnapshot,
  AuthUser,
  BufferChannel,
  BufferPlanTier,
  BufferRateLimitInfo,
  KeyStatus,
} from './types';
import { findNextBufferSpot, getLocalDateKey } from './utils/bufferSchedule';
import {
  clearIntegrationKey,
  createCloudPost,
  deleteBufferPostRemote,
  deleteCloudPost,
  fetchCurrentSession,
  importBufferMonthlyHistory,
  loadBufferBootstrap as fetchBufferBootstrap,
  logoutSession,
  markWelcomeAnimationSeen,
  saveCloudPreferences,
  scrubLegacyBrowserSecrets,
  updateBufferPostRemote,
  updateCloudPost,
} from './services/studioApi';

const DEFAULT_SETTINGS: AppSettings = {
  appName: 'AutoBuffer',
  appSubtitle: 'Video Schedule Studio',
  avatarUrl: '',
  theme: 'black',
  liquidGlass: true,
};

function isAdminRoutePath(): boolean {
  if (typeof window === 'undefined') return false;
  const p = window.location.pathname.replace(/\/+$/, '');
  return p.endsWith('/admin') || window.location.hash === '#/admin';
}

function getBasePathPrefix(): string {
  if (typeof window === 'undefined') return '/';
  let p = window.location.pathname;
  if (p.endsWith('/admin/')) p = p.slice(0, -'/admin/'.length) + '/';
  else if (p.endsWith('/admin')) p = p.slice(0, -'/admin'.length) || '/';
  else if (p.endsWith('/index.html')) p = p.slice(0, -'index.html'.length);
  if (!p.endsWith('/')) p += '/';
  return p;
}

function readResetTokenFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  return params.get('resetToken');
}

export default function App() {
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [cloudAppearance, setCloudAppearance] = useState<AppearanceSettings | undefined>(undefined);

  return (
    <AppearanceProvider userId={authUser?.id} initialAppearance={cloudAppearance}>
      <AppWorkspace
        authUser={authUser}
        setAuthUser={setAuthUser}
        setCloudAppearance={setCloudAppearance}
      />
    </AppearanceProvider>
  );
}

interface AppWorkspaceProps {
  authUser: AuthUser | null;
  setAuthUser: React.Dispatch<React.SetStateAction<AuthUser | null>>;
  setCloudAppearance: React.Dispatch<React.SetStateAction<AppearanceSettings | undefined>>;
}

function AppWorkspace({ authUser, setAuthUser, setCloudAppearance }: AppWorkspaceProps) {
  const prefersReducedMotion = useReducedMotion();
  const { appearance, isLight, setSavedAppearance } = useAppearance();
  const glassEnabled = appearance.enableLiquidGlass;
  const studioTheme = toStudioTheme(appearance.appearanceMode);

  // Authentication & Routing State
  const [authLoaded, setAuthLoaded] = useState(false);
  const [backendReachable, setBackendReachable] = useState(true);
  const [needsAdminBootstrap, setNeedsAdminBootstrap] = useState(false);
  const [initialResetToken, setInitialResetToken] = useState<string | null>(() =>
    readResetTokenFromUrl()
  );
  const [currentView, setCurrentView] = useState<'studio' | 'admin'>(() =>
    isAdminRoutePath() ? 'admin' : 'studio'
  );

  // Welcome Animation State (shown on every authenticated app open / refresh / sign-in)
  const [welcomeState, setWelcomeState] = useState<{
    active: boolean;
    isNewUser: boolean;
  }>({ active: false, isNewUser: false });

  // Cloud-Synced Studio Settings
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);

  // Per-User Encrypted Integration Key Status
  const [keyStatus, setKeyStatus] = useState<KeyStatus>({
    hasBufferKey: false,
    hasGeminiKey: false,
  });

  // Channels, Scheduled Posts & Rate Limits
  const [channels, setChannels] = useState<BufferChannel[]>([]);
  const [scheduledPosts, setScheduledPosts] = useState<ScheduledPostItem[]>([]);
  const [bufferPlan] = useState<BufferPlanTier>('free');
  const [rateLimit, setRateLimit] = useState<BufferRateLimitInfo>({});
  const [isRefreshingChannels, setIsRefreshingChannels] = useState(false);
  const [isSyncingHistory, setIsSyncingHistory] = useState(false);
  const [appBanner, setAppBanner] = useState<string | null>(null);

  // Selected Channel Filter & Unified 8-View Navigation Tab
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>('all');
  const [activeTab, setActiveTab] = useState<StudioTab>('home');

  // Modals & Drawers
  const [isKeyModalOpen, setIsKeyModalOpen] = useState(false);
  const [keyModalInitialStep, setKeyModalInitialStep] = useState<1 | 2>(1);
  const [isUploadWizardOpen, setIsUploadWizardOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<ScheduledPostItem | null>(null);

  // Calendar Month & Target Date
  const [currentCalendarDate, setCurrentCalendarDate] = useState<Date>(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [targetDateKey, setTargetDateKey] = useState<string>(() => getLocalDateKey(new Date()));
  const [targetTime, setTargetTime] = useState<string | undefined>(undefined);

  // Scrub legacy plaintext localStorage keys immediately
  useEffect(() => {
    scrubLegacyBrowserSecrets();
  }, []);

  // Listen for browser back/forward navigation between Studio and /admin
  useEffect(() => {
    const handlePop = () => {
      setCurrentView(isAdminRoutePath() ? 'admin' : 'studio');
    };
    window.addEventListener('popstate', handlePop);
    return () => window.removeEventListener('popstate', handlePop);
  }, []);

  const navigateToAdmin = useCallback(() => {
    const base = getBasePathPrefix();
    window.history.pushState(null, '', `${base}admin`);
    setCurrentView('admin');
  }, []);

  const navigateToStudio = useCallback(() => {
    const base = getBasePathPrefix();
    window.history.pushState(null, '', base);
    setCurrentView('studio');
  }, []);

  const loadBufferBootstrap = useCallback(async (forceRefresh = false) => {
    setIsRefreshingChannels(true);
    try {
      const data = await fetchBufferBootstrap(forceRefresh);
      if (data.success) {
        setChannels(data.channels);
        if (data.rateLimit) setRateLimit(data.rateLimit);
      } else if (data.unauthorized) {
        setKeyStatus((prev) => ({ ...prev, hasBufferKey: false }));
        setChannels([]);
      } else if (data.error) {
        setAppBanner(data.error);
      }
    } catch {
      setAppBanner('Could not reach Buffer GraphQL proxy.');
    } finally {
      setIsRefreshingChannels(false);
    }
  }, []);

  const hydrateAuthenticatedSnapshot = useCallback(
    (snapshot: AuthSnapshot, options?: { triggerWelcome?: boolean }) => {
      if (!snapshot.user) return;
      setAuthUser(snapshot.user);

      if (snapshot.preferences) {
        setSettings({
          appName:
            snapshot.preferences.appName || snapshot.user.companyName || DEFAULT_SETTINGS.appName,
          appSubtitle: snapshot.preferences.appSubtitle || DEFAULT_SETTINGS.appSubtitle,
          avatarUrl: snapshot.preferences.avatarUrl || '',
          theme: snapshot.preferences.theme || 'black',
          liquidGlass: snapshot.preferences.liquidGlass ?? true,
        });
        setIsSidebarCollapsed(Boolean(snapshot.preferences.sidebarCollapsed));

        if (snapshot.preferences.appearance) {
          setCloudAppearance(snapshot.preferences.appearance);
          setSavedAppearance(snapshot.preferences.appearance);
        } else {
          setCloudAppearance(DEFAULT_APPEARANCE_SETTINGS);
          setSavedAppearance(DEFAULT_APPEARANCE_SETTINGS);
        }
      } else {
        setSettings({
          ...DEFAULT_SETTINGS,
          appName: snapshot.user.companyName || DEFAULT_SETTINGS.appName,
        });
        setIsSidebarCollapsed(false);
        setCloudAppearance(DEFAULT_APPEARANCE_SETTINGS);
        setSavedAppearance(DEFAULT_APPEARANCE_SETTINGS);
      }

      const nextKeyStatus = snapshot.keyStatus || { hasBufferKey: false, hasGeminiKey: false };
      setKeyStatus(nextKeyStatus);
      setChannels(Array.isArray(snapshot.channels) ? snapshot.channels : []);
      setScheduledPosts(
        Array.isArray(snapshot.scheduledPosts) ? snapshot.scheduledPosts : []
      );
      setSelectedChannelId('all');
      setAppBanner(null);

      // Clear ?resetToken from URL cleanly after login/reset
      if (window.location.search.includes('resetToken=')) {
        const cleanUrl = window.location.pathname + window.location.hash;
        window.history.replaceState(null, '', cleanUrl);
        setInitialResetToken(null);
      }

      const needsOnboarding = snapshot.user.onboardingCompleted === false;
      if (!needsOnboarding && options?.triggerWelcome !== false) {
        setWelcomeState({
          active: true,
          isNewUser: Boolean(snapshot.isNewUser || !snapshot.user.hasSeenWelcome),
        });
      }

      if (nextKeyStatus.hasBufferKey) {
        loadBufferBootstrap(false);
      }
    },
    [loadBufferBootstrap, setAuthUser, setCloudAppearance, setSavedAppearance]
  );

  const bootSession = useCallback(async () => {
    const snap = await fetchCurrentSession();
    setBackendReachable(snap.backendReachable);
    setNeedsAdminBootstrap(Boolean(snap.needsAdminBootstrap));

    if (snap.authenticated && snap.user) {
      hydrateAuthenticatedSnapshot(snap, { triggerWelcome: true });
    } else {
      setAuthUser(null);
      setCloudAppearance(undefined);
    }
    setAuthLoaded(true);
  }, [hydrateAuthenticatedSnapshot, setAuthUser, setCloudAppearance]);

  useEffect(() => {
    bootSession();
  }, [bootSession]);

  const handleLogout = async () => {
    await logoutSession();
    setAuthUser(null);
    setCloudAppearance(undefined);
    setChannels([]);
    setScheduledPosts([]);
    setKeyStatus({ hasBufferKey: false, hasGeminiKey: false });
    setRateLimit({});
    setWelcomeState({ active: false, isNewUser: false });
    setSettings(DEFAULT_SETTINGS);
    navigateToStudio();
  };

  const handleWelcomeComplete = useCallback(() => {
    setWelcomeState((prev) => ({ ...prev, active: false }));
    if (authUser && !authUser.hasSeenWelcome) {
      markWelcomeAnimationSeen();
      setAuthUser((prev) => (prev ? { ...prev, hasSeenWelcome: true } : prev));
    }
  }, [authUser, setAuthUser]);

  const handleSaveSettings = async (newSettings: AppSettings) => {
    setSettings(newSettings);
    await saveCloudPreferences(newSettings);
  };

  const handleToggleSidebarCollapse = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      saveCloudPreferences({ sidebarCollapsed: next });
      return next;
    });
  };

  const nextOpenSpot = useMemo(() => {
    return findNextBufferSpot(channels, selectedChannelId, scheduledPosts);
  }, [channels, selectedChannelId, scheduledPosts]);

  const handleSelectTab = (tab: StudioTab) => {
    if (tab === 'settings') {
      setIsSettingsOpen(true);
      return;
    }
    if (tab === 'create-post') {
      setTargetDateKey(nextOpenSpot.dateKey);
      setTargetTime(undefined);
      setIsUploadWizardOpen(true);
      return;
    }
    setActiveTab(tab);
  };

  const weeklyPostCounts = useMemo(() => {
    const now = new Date();
    const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
    const endOfWeek = new Date(startOfWeek);
    endOfWeek.setDate(startOfWeek.getDate() + 6);
    const startKey = getLocalDateKey(startOfWeek);
    const endKey = getLocalDateKey(endOfWeek);

    const counts: Record<string, number> = {};
    for (const ch of channels) counts[ch.id] = 0;

    for (const post of scheduledPosts) {
      if (post.dateKey >= startKey && post.dateKey <= endKey) {
        if (post.channelId === 'all') {
          for (const ch of channels) counts[ch.id] = (counts[ch.id] || 0) + 1;
        } else {
          counts[post.channelId] = (counts[post.channelId] || 0) + 1;
        }
      }
    }
    return counts;
  }, [channels, scheduledPosts]);

  const handleOpenKeyModal = (step: 1 | 2 = 1) => {
    setKeyModalInitialStep(step);
    setIsKeyModalOpen(true);
  };

  const handleBufferConnected = (payload: {
    channels: BufferChannel[];
    rateLimit?: BufferRateLimitInfo;
  }) => {
    setChannels(payload.channels);
    if (payload.rateLimit) setRateLimit(payload.rateLimit);
    setKeyStatus((prev) => ({ ...prev, hasBufferKey: true }));
    setAppBanner(null);
  };

  const handleGeminiConnected = () => {
    setKeyStatus((prev) => ({ ...prev, hasGeminiKey: true }));
    setAppBanner(null);
  };

  const handleKeyCleared = (target: 'buffer' | 'gemini', updatedStatus: KeyStatus) => {
    setKeyStatus(updatedStatus);
    if (target === 'buffer') {
      setChannels([]);
      setRateLimit({});
      setSelectedChannelId('all');
    }
  };

  const handleClearIntegrationKey = async (target: 'buffer' | 'gemini') => {
    const updatedStatus = await clearIntegrationKey(target);
    handleKeyCleared(target, updatedStatus);
  };

  const handleSyncMonthHistory = async () => {
    if (!keyStatus.hasBufferKey || isSyncingHistory) return;
    setIsSyncingHistory(true);
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      const res = await importBufferMonthlyHistory(tz);
      if (res.rateLimit) setRateLimit(res.rateLimit);
      if (res.posts) {
        setScheduledPosts(res.posts);
      }
      if (!res.success) {
        setAppBanner(res.error || 'Could not import Buffer history.');
      } else if (res.partial) {
        setAppBanner(
          `Imported ${res.importedCount} posts (stopped early due to Buffer rate limits${
            res.retryAfterSeconds ? `; retry in ${res.retryAfterSeconds}s` : ''
          }).`
        );
      } else if (res.importedCount > 0) {
        setAppBanner(
          `Imported ${res.importedCount} published post${
            res.importedCount === 1 ? '' : 's'
          } for ${res.monthLabel || 'this month'} using verified sentAt timestamps.`
        );
      } else {
        setAppBanner(
          `Monthly history up to date (${res.skippedCount} already synced for ${
            res.monthLabel || 'this month'
          }).`
        );
      }
    } catch {
      setAppBanner('Could not reach Buffer history sync endpoint.');
    } finally {
      setIsSyncingHistory(false);
    }
  };

  const handleOpenUploadForDate = (dateKey: string, time?: string) => {
    setTargetDateKey(dateKey);
    setTargetTime(time);
    setIsUploadWizardOpen(true);
  };

  const handlePostQueued = async (
    newPost: ScheduledPostItem,
    updatedRateLimit?: BufferRateLimitInfo
  ) => {
    setScheduledPosts((prev) => [newPost, ...prev]);
    if (updatedRateLimit) {
      setRateLimit(updatedRateLimit);
    }
    await createCloudPost(newPost);
  };

  const handleDeletePost = async (post: ScheduledPostItem) => {
    if (post.isImported) {
      setAppBanner('Imported published posts are read-only history and cannot be deleted from Buffer here.');
      return;
    }
    const bufferIds = post.bufferPostIds ? Object.values(post.bufferPostIds) : [];
    setScheduledPosts((prev) => prev.filter((p) => p.id !== post.id));
    await deleteCloudPost(post.id);

    if (keyStatus.hasBufferKey && bufferIds.length > 0) {
      try {
        const results = await Promise.all(bufferIds.map((id) => deleteBufferPostRemote(id)));
        const latestRate = results.find((r) => r?.rateLimit)?.rateLimit;
        if (latestRate) setRateLimit(latestRate);
      } catch {
        setAppBanner('Removed from your studio; could not reach Buffer API to delete remote post.');
      }
    }
  };

  const handleSaveEditedPost = async (updated: ScheduledPostItem) => {
    if (updated.isImported || updated.status === 'published') return;
    const bufferIds = updated.bufferPostIds ? Object.values(updated.bufferPostIds) : [];

    if (keyStatus.hasBufferKey && bufferIds.length > 0) {
      const [y, m, d] = updated.dateKey.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      const match = updated.time.match(/(\d+):(\d+)\s*(AM|PM)/i);
      if (match) {
        let h = parseInt(match[1], 10);
        const min = parseInt(match[2], 10);
        const isPM = match[3].toUpperCase() === 'PM';
        if (isPM && h < 12) h += 12;
        if (!isPM && h === 12) h = 0;
        dt.setHours(h, min, 0, 0);
      }

      const data = await updateBufferPostRemote(bufferIds[0], {
        text: updated.title,
        dueAt: dt.toISOString(),
      });
      if (data.rateLimit) setRateLimit(data.rateLimit);

      if (!data.success) {
        setAppBanner(data.error || 'Buffer GraphQL API could not update this post remotely.');
        return;
      }
    }

    setScheduledPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    await updateCloudPost(updated.id, updated);
  };

  const handleDuplicateDraft = async (post: ScheduledPostItem) => {
    const duplicated: ScheduledPostItem = {
      ...post,
      id: `draft-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      title: `${post.title} (Draft Copy)`,
      status: 'draft',
      isImported: false,
      bufferPostId: undefined,
      bufferPostIds: undefined,
      createdAt: Date.now(),
    };
    setScheduledPosts((prev) => [duplicated, ...prev]);
    await createCloudPost(duplicated);
  };

  if (!authLoaded) {
    return (
      <div className="h-screen w-screen flex items-center justify-center font-sans">
        <LiquidGlassSurface enabled={glassEnabled} isLight={isLight} className="px-6 py-4">
          <span className="text-xs font-bold tracking-tight">Loading studio...</span>
        </LiquidGlassSurface>
      </div>
    );
  }

  // Unauthenticated or password reset link view
  if (!authUser || initialResetToken) {
    return (
      <AuthScreen
        backendReachable={backendReachable}
        needsAdminBootstrap={needsAdminBootstrap}
        initialResetToken={initialResetToken}
        onBackendConnected={bootSession}
        onAuthenticated={(snapshot) =>
          hydrateAuthenticatedSnapshot(snapshot, { triggerWelcome: true })
        }
      />
    );
  }

  // Resume incomplete multi-step Apple Onboarding across refreshes or new devices
  if (authUser.onboardingCompleted === false) {
    return (
      <AppleOnboardingWizard
        existingUser={authUser}
        existingKeyStatus={keyStatus}
        existingChannels={channels}
        onCompleteOnboarding={({
          user,
          appearance: nextApp,
          keyStatus: nextKeys,
          channels: nextChannels,
          importedPosts,
        }) => {
          setAuthUser(user);
          setCloudAppearance(nextApp);
          setSavedAppearance(nextApp);
          setKeyStatus(nextKeys);
          if (nextChannels) setChannels(nextChannels);
          if (importedPosts) setScheduledPosts(importedPosts);
          setSettings((prev) => ({
            ...prev,
            appName: user.companyName || prev.appName,
            theme: toStudioTheme(nextApp.appearanceMode),
            liquidGlass: nextApp.enableLiquidGlass,
          }));
        }}
      />
    );
  }

  return (
    <div className={`min-h-screen w-screen relative ${isLight ? 'text-slate-900' : 'text-white'}`}>
      {/* Full-Screen Theme-Matched Liquid Glass Bubble Welcome Transition */}
      {welcomeState.active && (
        <WelcomeAnimation
          displayName={authUser.displayName}
          isNewUser={welcomeState.isNewUser}
          onComplete={handleWelcomeComplete}
        />
      )}

      {/* /admin Dedicated Administrator Console */}
      {currentView === 'admin' ? (
        <AdminDashboard
          currentUser={authUser}
          onBackToStudio={navigateToStudio}
          onLogout={handleLogout}
        />
      ) : (
        <div className="h-screen w-screen flex flex-col md:flex-row font-sans overflow-hidden select-none">
          {/* Quick API Key Modal (when triggered later from settings/banner) */}
          <OnboardingModal
            isOpen={isKeyModalOpen}
            isFirstVisitBlocking={false}
            initialStep={keyModalInitialStep}
            keyStatus={keyStatus}
            theme={studioTheme}
            liquidGlass={glassEnabled}
            onClose={() => setIsKeyModalOpen(false)}
            onBufferConnected={handleBufferConnected}
            onGeminiConnected={handleGeminiConnected}
            onKeyCleared={handleKeyCleared}
          />

          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="flex-1 flex flex-col md:flex-row h-full w-full overflow-hidden"
          >
            {/* Mobile Top Liquid Glass Bar */}
            <header className="md:hidden px-3 pt-safe shrink-0 z-30">
              <LiquidGlassSurface
                enabled={glassEnabled}
                isLight={isLight}
                elevated
                className="px-3.5 py-2.5 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIsMobileSidebarOpen(true)}
                    className={`p-2 rounded-xl border cursor-pointer ${
                      isLight
                        ? 'border-slate-900/15 text-slate-900 hover:bg-white/70'
                        : 'border-white/20 text-white hover:bg-white/10'
                    }`}
                    aria-label="Open Platforms Menu"
                  >
                    <Menu className="w-4 h-4" />
                  </button>
                  <div className="flex items-center gap-2">
                    <div
                      className={`w-7 h-7 rounded-xl font-black flex items-center justify-center text-xs overflow-hidden ${
                        isLight ? 'bg-slate-900 text-white' : 'bg-white text-slate-950'
                      }`}
                    >
                      {settings.avatarUrl ? (
                        <img
                          src={settings.avatarUrl}
                          alt="Logo"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span>{settings.appName.charAt(0) || 'B'}</span>
                      )}
                    </div>
                    <span className="font-extrabold text-sm">{settings.appName}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {authUser.role === 'admin' && (
                    <button
                      type="button"
                      onClick={navigateToAdmin}
                      aria-label="Open Admin Console"
                      className={`p-2 rounded-xl border cursor-pointer ${
                        isLight ? 'border-slate-900/15' : 'border-white/20'
                      }`}
                    >
                      <Shield className="w-4 h-4" />
                    </button>
                  )}
                  <LiquidGlassButton
                    size="sm"
                    variant="primary"
                    isLight={isLight}
                    liquidGlass={glassEnabled}
                    icon={<Upload className="w-3.5 h-3.5" />}
                    onClick={() => {
                      setTargetDateKey(nextOpenSpot.dateKey);
                      setTargetTime(undefined);
                      setIsUploadWizardOpen(true);
                    }}
                  >
                    Upload
                  </LiquidGlassButton>
                </div>
              </LiquidGlassSurface>
            </header>

            {/* Collapsible Floating Liquid Glass Left Sidebar */}
            <Sidebar
              currentUser={authUser}
              channels={channels}
              selectedChannelId={selectedChannelId}
              onSelectChannel={(id) => setSelectedChannelId(id || 'all')}
              onOpenUpload={() => {
                setTargetDateKey(nextOpenSpot.dateKey);
                setTargetTime(undefined);
                setIsUploadWizardOpen(true);
              }}
              onOpenKeyModal={handleOpenKeyModal}
              onOpenSettings={() => setIsSettingsOpen(true)}
              onOpenInstall={() => setIsInstallModalOpen(true)}
              onOpenAdmin={authUser.role === 'admin' ? navigateToAdmin : undefined}
              onLogout={handleLogout}
              onRefreshChannels={() => loadBufferBootstrap(true)}
              isRefreshingChannels={isRefreshingChannels}
              keyStatus={keyStatus}
              isMobileOpen={isMobileSidebarOpen}
              onCloseMobile={() => setIsMobileSidebarOpen(false)}
              isCollapsed={isSidebarCollapsed}
              onToggleCollapse={handleToggleSidebarCollapse}
              appName={settings.appName}
              appSubtitle={settings.appSubtitle}
              avatarUrl={settings.avatarUrl}
              bufferPlan={bufferPlan}
              weeklyPostCounts={weeklyPostCounts}
              rateLimit={rateLimit}
              theme={studioTheme}
              activeTab={activeTab}
              onSelectTab={handleSelectTab}
            />

            {/* Floating Mobile Dock */}
            <MobileBottomNav
              activeTab={activeTab}
              onSelectTab={handleSelectTab}
              onOpenInstall={() => setIsInstallModalOpen(true)}
              theme={studioTheme}
              liquidGlass={glassEnabled}
            />

            {/* Main Workspace Viewport */}
            <main className="flex-1 flex flex-col h-full overflow-hidden relative">
              {(!keyStatus.hasBufferKey || !keyStatus.hasGeminiKey) && (
                <div className="px-4 sm:px-7 pt-3 shrink-0">
                  <LiquidGlassSurface
                    enabled={glassEnabled}
                    isLight={isLight}
                    className="px-4 py-2.5 text-xs flex items-center justify-between gap-3"
                  >
                    <span className="opacity-90">
                      {!keyStatus.hasBufferKey && !keyStatus.hasGeminiKey
                        ? 'Connect your Buffer and Gemini API keys to sync channels and analyze videos.'
                        : !keyStatus.hasBufferKey
                        ? 'Connect your Buffer API key to load your channels and schedule.'
                        : 'Connect your Gemini API key to generate grounded video titles automatically.'}
                    </span>
                    <LiquidGlassButton
                      size="sm"
                      variant="primary"
                      isLight={isLight}
                      liquidGlass={glassEnabled}
                      onClick={() => handleOpenKeyModal(!keyStatus.hasBufferKey ? 1 : 2)}
                    >
                      Connect Keys
                    </LiquidGlassButton>
                  </LiquidGlassSurface>
                </div>
              )}

              {appBanner && (
                <div className="px-4 sm:px-7 pt-2 shrink-0">
                  <LiquidGlassSurface
                    enabled={glassEnabled}
                    isLight={isLight}
                    className="px-4 py-2.5 text-xs flex items-center justify-between gap-3 border-amber-400/35"
                  >
                    <div className="flex items-center gap-2 text-amber-200">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                      <span>{appBanner}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAppBanner(null)}
                      aria-label="Dismiss notice"
                      className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </LiquidGlassSurface>
                </div>
              )}

              {activeTab === 'home' ? (
                <HomeDashboardView
                  currentUser={authUser}
                  appName={settings.appName}
                  channels={channels}
                  posts={scheduledPosts}
                  keyStatus={keyStatus}
                  rateLimit={rateLimit}
                  nextOpenTimeLabel={nextOpenSpot.label}
                  onEditPost={(post) => setEditingPost(post)}
                  onOpenUpload={() => {
                    setTargetDateKey(nextOpenSpot.dateKey);
                    setTargetTime(undefined);
                    setIsUploadWizardOpen(true);
                  }}
                  onOpenSettings={() => setIsSettingsOpen(true)}
                  onOpenKeyModal={handleOpenKeyModal}
                  onNavigateTab={handleSelectTab}
                />
              ) : activeTab === 'library' ? (
                <ContentLibraryView
                  posts={scheduledPosts}
                  channels={channels}
                  theme={studioTheme}
                  liquidGlass={glassEnabled}
                  onEditPost={(post) => setEditingPost(post)}
                  onDeletePost={handleDeletePost}
                  onDuplicateDraft={handleDuplicateDraft}
                  onOpenUpload={() => {
                    setTargetDateKey(nextOpenSpot.dateKey);
                    setTargetTime(undefined);
                    setIsUploadWizardOpen(true);
                  }}
                />
              ) : activeTab === 'ai-studio' ? (
                <div className="flex-1 p-5 sm:p-8 overflow-y-auto space-y-5 font-sans pb-24 md:pb-8">
                  <div>
                    <h2 className="text-xl font-extrabold tracking-tight">
                      AI Studio & Video Grounding
                    </h2>
                    <p className="text-xs opacity-75 mt-1">
                      Generate grounded video titles, captions, hashtags, and variations using Gemini API.
                    </p>
                  </div>
                  <LiquidGlassSurface
                    enabled={glassEnabled}
                    isLight={isLight}
                    className="p-6 space-y-4 max-w-2xl"
                  >
                    <div className="flex items-center gap-2.5">
                      <Sparkles className="w-4 h-4 text-amber-400" />
                      <h3 className="text-sm font-extrabold">Gemini API Integration Status</h3>
                    </div>
                    <p className="text-xs opacity-80 leading-relaxed">
                      {keyStatus.hasGeminiKey
                        ? 'Your Gemini API key is encrypted and active on the backend. Launch Upload Video anytime to analyze footage and generate grounded titles.'
                        : 'Gemini API key is not yet connected. Connect your key below to unlock automated AI video inspection and title generation.'}
                    </p>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      {!keyStatus.hasGeminiKey ? (
                        <LiquidGlassButton
                          isLight={isLight}
                          liquidGlass={glassEnabled}
                          onClick={() => handleOpenKeyModal(2)}
                        >
                          Connect Gemini Key
                        </LiquidGlassButton>
                      ) : (
                        <LiquidGlassButton
                          isLight={isLight}
                          liquidGlass={glassEnabled}
                          onClick={() => {
                            setTargetDateKey(nextOpenSpot.dateKey);
                            setTargetTime(undefined);
                            setIsUploadWizardOpen(true);
                          }}
                        >
                          Analyze & Schedule Video
                        </LiquidGlassButton>
                      )}
                    </div>
                  </LiquidGlassSurface>
                </div>
              ) : activeTab === 'analytics' ? (
                <AnalyticsView
                  channels={channels}
                  keyStatus={keyStatus}
                  theme={studioTheme}
                  liquidGlass={glassEnabled}
                  onOpenKeyModal={handleOpenKeyModal}
                />
              ) : activeTab === 'social' ? (
                <div className="flex-1 p-5 sm:p-8 overflow-y-auto space-y-5 font-sans pb-24 md:pb-8">
                  <div>
                    <h2 className="text-xl font-extrabold tracking-tight">
                      Connected Social Accounts
                    </h2>
                    <p className="text-xs opacity-75 mt-1">
                      Manage your Buffer-connected channels and platforms.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {channels.length === 0 ? (
                      <LiquidGlassSurface
                        enabled={glassEnabled}
                        isLight={isLight}
                        className="p-8 text-center space-y-3 col-span-full"
                      >
                        <p className="text-xs opacity-75">
                          No social channels connected via Buffer yet.
                        </p>
                        <LiquidGlassButton
                          isLight={isLight}
                          liquidGlass={glassEnabled}
                          onClick={() => handleOpenKeyModal(1)}
                        >
                          Connect Buffer Account
                        </LiquidGlassButton>
                      </LiquidGlassSurface>
                    ) : (
                      channels.map((ch) => (
                        <LiquidGlassSurface
                          key={ch.id}
                          enabled={glassEnabled}
                          isLight={isLight}
                          className="p-4 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center font-bold shrink-0">
                              {ch.service.charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-extrabold truncate">{ch.name}</p>
                              <p className="text-[11px] opacity-70 capitalize truncate">
                                {ch.service} {ch.isQueuePaused ? '· Paused' : ''}
                              </p>
                            </div>
                          </div>
                          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-400/30 shrink-0">
                            Connected
                          </span>
                        </LiquidGlassSurface>
                      ))
                    )}
                  </div>
                </div>
              ) : (
                <CalendarGrid
                  currentDate={currentCalendarDate}
                  onPrevMonth={() =>
                    setCurrentCalendarDate(
                      (d) => new Date(d.getFullYear(), d.getMonth() - 1, 1)
                    )
                  }
                  onNextMonth={() =>
                    setCurrentCalendarDate(
                      (d) => new Date(d.getFullYear(), d.getMonth() + 1, 1)
                    )
                  }
                  onToday={() => {
                    const now = new Date();
                    setCurrentCalendarDate(new Date(now.getFullYear(), now.getMonth(), 1));
                  }}
                  scheduledPosts={
                    selectedChannelId && selectedChannelId !== 'all'
                      ? scheduledPosts.filter(
                          (p) => p.channelId === selectedChannelId || p.channelId === 'all'
                        )
                      : scheduledPosts
                  }
                  nextOpenDateKey={nextOpenSpot.dateKey}
                  nextOpenTime={nextOpenSpot.time}
                  nextOpenTimeLabel={nextOpenSpot.label}
                  onOpenUploadForDate={handleOpenUploadForDate}
                  onEditPost={(post) => setEditingPost(post)}
                  onDeletePost={handleDeletePost}
                  onSyncMonthHistory={handleSyncMonthHistory}
                  isSyncingHistory={isSyncingHistory}
                  hasBufferKey={keyStatus.hasBufferKey}
                  channels={channels}
                  selectedChannelId={selectedChannelId}
                  theme={studioTheme}
                />
              )}
            </main>

            {/* 4-Step Upload Wizard Modal */}
            <UploadWizardModal
              isOpen={isUploadWizardOpen}
              onClose={() => setIsUploadWizardOpen(false)}
              channels={channels}
              selectedChannelId={selectedChannelId}
              nextBufferSpotLabel={nextOpenSpot.label}
              defaultDateKey={targetDateKey || nextOpenSpot.dateKey}
              defaultTime={targetTime || nextOpenSpot.time}
              keyStatus={keyStatus}
              theme={studioTheme}
              liquidGlass={glassEnabled}
              onPostQueued={handlePostQueued}
              onOpenKeyModal={handleOpenKeyModal}
            />

            {/* Edit Scheduled Post / Read-Only Historical Post Modal */}
            <EditPostModal
              post={editingPost}
              theme={studioTheme}
              liquidGlass={glassEnabled}
              onClose={() => setEditingPost(null)}
              onSave={handleSaveEditedPost}
            />

            {/* Account & Live Appearance Studio Settings Modal */}
            <SettingsModal
              isOpen={isSettingsOpen}
              onClose={() => setIsSettingsOpen(false)}
              currentUser={authUser}
              onUserUpdated={(updated) => setAuthUser(updated)}
              onLogout={handleLogout}
              settings={settings}
              onSaveSettings={handleSaveSettings}
              keyStatus={keyStatus}
              channels={channels}
              onChannelsUpdated={(next) => setChannels(next)}
              rateLimit={rateLimit}
              onOpenKeyOnboarding={handleOpenKeyModal}
              onClearIntegrationKey={handleClearIntegrationKey}
              onRuntimeChanged={bootSession}
            />

            {/* Install PWA Modal */}
            <InstallPwaModal
              isOpen={isInstallModalOpen}
              onClose={() => setIsInstallModalOpen(false)}
              theme={studioTheme}
              liquidGlass={glassEnabled}
            />
          </motion.div>
        </div>
      )}
    </div>
  );
}
