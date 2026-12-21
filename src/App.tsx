import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { AnimatePresence, motion } from 'motion/react';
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
import { LiquidGlassNavbar } from './components/LiquidGlassChrome';
import { PlatformIcon } from './components/PlatformIcon';
import { HomeDashboardView } from './components/HomeDashboardView';
import { ContentLibraryView } from './components/ContentLibraryView';
import { AnalyticsView } from './components/AnalyticsView';
import { AuthScreen } from './features/auth/AuthScreen';
import { AdminDashboard } from './features/admin/AdminDashboard';
import { PublicWebsite } from './features/website/PublicWebsite';
import { LegalPage } from './features/legal/LegalPage';
import { InviteAcceptPage } from './features/organizations/InviteAcceptPage';
import { OrganizationSettingsModal } from './features/organizations/OrganizationSettingsModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { usePWAInstall } from './hooks/usePWAInstall';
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
  OrganizationSummary,
} from './types';
import { findNextBufferSpot, getLocalDateKey } from './utils/bufferSchedule';
import {
  AppRoute,
  DashboardTab,
  navigateToPath,
  parseRoute,
  restorePendingSpaPath,
  routeToPath,
} from './utils/router';
import {
  acceptInvitation,
  clearIntegrationKey,
  createCloudPost,
  deleteBufferPostRemote,
  deleteCloudPost,
  fetchCurrentSession,
  fetchOrganizations,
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

function studioTabToDashboardTab(tab: StudioTab): DashboardTab {
  switch (tab) {
    case 'home':
      return 'home';
    case 'library':
      return 'library';
    case 'ai-studio':
      return 'ai';
    case 'calendar':
      return 'calendar';
    case 'analytics':
      return 'analytics';
    case 'social':
      return 'channels';
    case 'settings':
      return 'settings';
    case 'create-post':
      return 'studio';
    default:
      return 'home';
  }
}

function dashboardTabToStudioTab(tab: DashboardTab): StudioTab {
  switch (tab) {
    case 'library':
      return 'library';
    case 'ai':
      return 'ai-studio';
    case 'calendar':
      return 'calendar';
    case 'analytics':
      return 'analytics';
    case 'channels':
      return 'social';
    default:
      return 'home';
  }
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
  const { appearance, isLight, effectiveReduceMotion, setSavedAppearance } = useAppearance();
  const pwa = usePWAInstall();
  const glassEnabled = appearance.enableLiquidGlass;
  const studioTheme = toStudioTheme(appearance.appearanceMode);

  // Authentication & SPA Routing State
  const [authLoaded, setAuthLoaded] = useState(false);
  const [backendReachable, setBackendReachable] = useState(true);
  const [needsAdminBootstrap, setNeedsAdminBootstrap] = useState(false);
  const [initialResetToken, setInitialResetToken] = useState<string | null>(() =>
    readResetTokenFromUrl()
  );
  const [route, setRoute] = useState<AppRoute>(() => {
    const restored = restorePendingSpaPath();
    return parseRoute(restored || window.location.pathname);
  });
  const [pendingInviteCode, setPendingInviteCode] = useState<string | null>(() => {
    const initial = parseRoute(window.location.pathname);
    return initial.kind === 'invite' ? initial.code : null;
  });

  // Organization State
  const [organizations, setOrganizations] = useState<OrganizationSummary[]>([]);
  const [activeOrgId, setActiveOrgId] = useState<string | null>(null);
  const [isOrgModalOpen, setIsOrgModalOpen] = useState(false);

  // Derived view & active tab from SPA route
  const currentView: 'studio' | 'admin' =
    route.kind === 'dashboard' && route.tab === 'admin' ? 'admin' : 'studio';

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

  // Selected Channel Filter & Unified Navigation Tab
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>('all');
  const [activeTab, setActiveTab] = useState<StudioTab>(() => {
    const initial = parseRoute(window.location.pathname);
    return initial.kind === 'dashboard' ? dashboardTabToStudioTab(initial.tab) : 'home';
  });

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

  // Listen for SPA navigation & browser back/forward
  useEffect(() => {
    const handlePop = () => {
      const next = parseRoute(window.location.pathname);
      setRoute(next);
      if (next.kind === 'dashboard') {
        if (next.tab === 'settings') {
          setIsSettingsOpen(true);
        } else if (next.tab === 'studio') {
          setIsUploadWizardOpen(true);
        } else if (next.tab !== 'admin') {
          setActiveTab(dashboardTabToStudioTab(next.tab));
        }
      }
      if (next.kind === 'public') {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    };
    window.addEventListener('popstate', handlePop);
    return () => window.removeEventListener('popstate', handlePop);
  }, []);

  const navigateToAdmin = useCallback(() => {
    navigateToPath('/dashboard/admin');
  }, []);

  const navigateToStudio = useCallback(() => {
    navigateToPath('/dashboard');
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
      setOrganizations(Array.isArray(snapshot.organizations) ? snapshot.organizations : []);
      setActiveOrgId(snapshot.activeOrgId ?? snapshot.user.activeOrgId ?? null);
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

      // Auto-accept pending invite code after authenticating
      if (pendingInviteCode) {
        const codeToJoin = pendingInviteCode;
        setPendingInviteCode(null);
        acceptInvitation(codeToJoin)
          .then((res) => {
            if (res.success) {
              fetchOrganizations().then((orgRes) => {
                if (orgRes.success && orgRes.organizations) {
                  setOrganizations(orgRes.organizations);
                  setActiveOrgId(orgRes.activeOrgId ?? res.organizationId ?? null);
                }
              });
              setAppBanner(`Joined ${res.organizationName || 'organization'}.`);
            }
          })
          .catch(() => {
            // Invite error is non-blocking after sign-in
          });
      }

      // Redirect away from /login or /register straight to /dashboard after sign-in
      const activeRoute = parseRoute(window.location.pathname);
      if (!needsOnboarding && (activeRoute.kind === 'login' || activeRoute.kind === 'register')) {
        navigateToPath('/dashboard', true);
      }
    },
    [loadBufferBootstrap, pendingInviteCode, setAuthUser, setCloudAppearance, setSavedAppearance]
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
      setOrganizations([]);
      setActiveOrgId(null);
    }
    setAuthLoaded(true);
  }, [hydrateAuthenticatedSnapshot, setAuthUser, setCloudAppearance]);

  const refreshOrganizations = useCallback(async () => {
    const orgRes = await fetchOrganizations();
    if (orgRes.success && orgRes.organizations) {
      setOrganizations(orgRes.organizations);
      setActiveOrgId(orgRes.activeOrgId ?? null);
    }
    const snap = await fetchCurrentSession();
    if (snap.authenticated && snap.user) {
      hydrateAuthenticatedSnapshot(snap, { triggerWelcome: false });
    }
  }, [hydrateAuthenticatedSnapshot]);

  useEffect(() => {
    bootSession();
  }, [bootSession]);

  const handleLogout = async () => {
    await logoutSession();
    setAuthUser(null);
    setCloudAppearance(undefined);
    setChannels([]);
    setScheduledPosts([]);
    setOrganizations([]);
    setActiveOrgId(null);
    setKeyStatus({ hasBufferKey: false, hasGeminiKey: false });
    setRateLimit({});
    setWelcomeState({ active: false, isNewUser: false });
    setSettings(DEFAULT_SETTINGS);
    navigateToPath('/');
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
    navigateToPath(routeToPath({ kind: 'dashboard', tab: studioTabToDashboardTab(tab) }));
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
    const res = await createCloudPost(newPost);
    if (!res.success) {
      setScheduledPosts((prev) => prev.filter((p) => p.id !== newPost.id));
      setAppBanner(res.error || 'Could not save this post to your organization.');
    }
  };

  const handleDeletePost = async (post: ScheduledPostItem) => {
    if (post.isImported) {
      setAppBanner('Imported published posts are read-only history and cannot be deleted from Buffer here.');
      return;
    }
    const bufferIds = post.bufferPostIds ? Object.values(post.bufferPostIds) : [];
    const previousPosts = scheduledPosts;
    setScheduledPosts((prev) => prev.filter((p) => p.id !== post.id));
    const res = await deleteCloudPost(post.id);
    if (!res.success) {
      setScheduledPosts(previousPosts);
      setAppBanner(res.error || 'Could not delete this post from your organization.');
      return;
    }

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

    const previousPosts = scheduledPosts;
    setScheduledPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    const res = await updateCloudPost(updated.id, updated);
    if (!res.success) {
      setScheduledPosts(previousPosts);
      setAppBanner(res.error || 'Could not update this post in your organization.');
    }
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
    const res = await createCloudPost(duplicated);
    if (!res.success) {
      setScheduledPosts((prev) => prev.filter((p) => p.id !== duplicated.id));
      setAppBanner(res.error || 'Could not create a draft copy in your organization.');
    }
  };

  // Redirect unauthenticated users hitting /dashboard/* to /login
  useEffect(() => {
    if (authLoaded && !authUser && route.kind === 'dashboard') {
      navigateToPath('/login', true);
    }
  }, [authLoaded, authUser, route.kind]);

  // Redirect non-admin users away from /dashboard/admin
  useEffect(() => {
    if (authLoaded && authUser && route.kind === 'dashboard' && route.tab === 'admin' && authUser.role !== 'admin') {
      navigateToPath('/dashboard', true);
    }
  }, [authLoaded, authUser, route]);

  // Redirect already-authenticated users off /login or /register to /dashboard
  useEffect(() => {
    if (
      authLoaded &&
      authUser &&
      !initialResetToken &&
      (route.kind === 'login' || route.kind === 'register')
    ) {
      navigateToPath('/dashboard', true);
    }
  }, [authLoaded, authUser, initialResetToken, route.kind]);

  if (!authLoaded) {
    return (
      <div className="h-screen w-screen flex items-center justify-center">
        <LiquidGlassSurface
          material="frosted"
          enabled={glassEnabled}
          isLight={isLight}
          className="px-6 py-3.5"
        >
          <span className="text-[13px] font-medium text-[var(--text-secondary)]">
            Loading studio…
          </span>
        </LiquidGlassSurface>
      </div>
    );
  }

  // Legal pages (/privacy, /terms) accessible whether signed in or signed out
  if (route.kind === 'legal' && !initialResetToken) {
    return (
      <AnimatePresence mode="wait">
        <motion.div
          key={`route-legal-${route.page}`}
          initial={effectiveReduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={effectiveReduceMotion ? undefined : { opacity: 0 }}
          transition={{ duration: effectiveReduceMotion ? 0.1 : 0.48, ease: [0.22, 1, 0.36, 1] }}
        >
          <LegalPage
            page={route.page}
            isAuthenticated={Boolean(authUser)}
            onNavigate={navigateToPath}
          />
        </motion.div>
      </AnimatePresence>
    );
  }

  // Public marketing website (/, /about, /features, /pricing, /contact)
  if (route.kind === 'public' && !initialResetToken) {
    return (
      <AnimatePresence mode="wait">
        <motion.div
          key="route-public"
          initial={effectiveReduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={effectiveReduceMotion ? undefined : { opacity: 0 }}
          transition={{ duration: effectiveReduceMotion ? 0.1 : 0.52, ease: [0.22, 1, 0.36, 1] }}
        >
          <PublicWebsite
            slug={route.slug}
            isAuthenticated={Boolean(authUser)}
            userDisplayName={authUser?.displayName}
            onNavigate={navigateToPath}
          />
        </motion.div>
      </AnimatePresence>
    );
  }

  // Organization Invitation Acceptance Page (/invite/:code)
  if (route.kind === 'invite' && !initialResetToken) {
    return (
      <AnimatePresence mode="wait">
        <motion.div
          key={`route-invite-${route.code}`}
          initial={effectiveReduceMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={effectiveReduceMotion ? undefined : { opacity: 0, y: -8 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        >
          <InviteAcceptPage
            code={route.code}
            isAuthenticated={Boolean(authUser)}
            onAccepted={async () => {
              await refreshOrganizations();
            }}
            onSignInWithInvite={(code) => {
              setPendingInviteCode(code);
              navigateToPath('/login');
            }}
            onRegisterWithInvite={(code) => {
              setPendingInviteCode(code);
              navigateToPath('/register');
            }}
          />
        </motion.div>
      </AnimatePresence>
    );
  }

  // Unauthenticated, /login, /register, or password reset link view
  if (!authUser || initialResetToken || route.kind === 'login' || route.kind === 'register') {
    if (authUser && !initialResetToken && (route.kind === 'login' || route.kind === 'register')) {
      return null;
    }
    return (
      <AnimatePresence mode="wait">
        <motion.div
          key="route-auth"
          initial={effectiveReduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={effectiveReduceMotion ? undefined : { opacity: 0 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        >
          <AuthScreen
            backendReachable={backendReachable}
            needsAdminBootstrap={needsAdminBootstrap}
            initialResetToken={initialResetToken}
            initialMode={route.kind === 'register' ? 'register' : 'login'}
            initialInviteCode={pendingInviteCode}
            onBackToSite={() => navigateToPath('/')}
            onModeChange={(nextMode) => navigateToPath(nextMode === 'register' ? '/register' : '/login', true)}
            onBackendConnected={bootSession}
            onAuthenticated={(snapshot) =>
              hydrateAuthenticatedSnapshot(snapshot, { triggerWelcome: true })
            }
          />
        </motion.div>
      </AnimatePresence>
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
    <div className="min-h-screen w-screen relative text-[var(--text-primary)]">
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
            initial={effectiveReduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="flex-1 flex flex-col md:flex-row h-full w-full overflow-hidden"
          >
            {/* Mobile Top Liquid Glass Bar */}
            <header className="md:hidden px-3 pt-safe shrink-0 z-30">
              <LiquidGlassNavbar
                as="div"
                enabled={glassEnabled}
                elevated
                className="px-3 py-2 flex items-center justify-between gap-2 rounded-[18px]"
                style={{ borderRadius: '18px' }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setIsMobileSidebarOpen(true)}
                    className="w-10 h-10 rounded-[12px] flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--control-bg-hover)] transition-colors cursor-pointer shrink-0"
                    aria-label="Open Workspace Menu"
                  >
                    <Menu className="w-[18px] h-[18px]" strokeWidth={1.8} />
                  </button>
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className={`w-7 h-7 rounded-[9px] font-semibold flex items-center justify-center text-[12px] overflow-hidden shrink-0 ${
                        isLight ? 'bg-[#1d1d1f] text-white' : 'bg-white/95 text-[#0b0d12]'
                      }`}
                    >
                      {settings.avatarUrl ? (
                        <img
                          src={settings.avatarUrl}
                          alt="Logo"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span>{settings.appName.charAt(0) || 'A'}</span>
                      )}
                    </div>
                    <span className="font-semibold text-[14px] tracking-[-0.015em] truncate text-[var(--text-primary)]">
                      {settings.appName}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {authUser.role === 'admin' && (
                    <button
                      type="button"
                      onClick={navigateToAdmin}
                      aria-label="Open Admin Console"
                      className="w-9 h-9 rounded-[10px] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg-hover)] transition-colors cursor-pointer"
                    >
                      <Shield className="w-4 h-4" strokeWidth={1.8} />
                    </button>
                  )}
                  <LiquidGlassButton
                    size="sm"
                    variant="accent"
                    isLight={isLight}
                    liquidGlass={glassEnabled}
                    icon={<Upload className="w-3.5 h-3.5" strokeWidth={2} />}
                    onClick={() => {
                      setTargetDateKey(nextOpenSpot.dateKey);
                      setTargetTime(undefined);
                      setIsUploadWizardOpen(true);
                    }}
                  >
                    Upload
                  </LiquidGlassButton>
                </div>
              </LiquidGlassNavbar>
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
              onOpenInstall={pwa.isInstalled ? undefined : () => setIsInstallModalOpen(true)}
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
              organizations={organizations}
              activeOrgId={activeOrgId}
              onOpenOrganizations={() => setIsOrgModalOpen(true)}
            />

            {/* Floating Mobile Dock */}
            <MobileBottomNav
              activeTab={activeTab}
              onSelectTab={handleSelectTab}
              onOpenInstall={pwa.isInstalled ? undefined : () => setIsInstallModalOpen(true)}
              theme={studioTheme}
              liquidGlass={glassEnabled}
            />

            {/* Main Workspace Viewport */}
            <main className="flex-1 flex flex-col h-full overflow-hidden relative">
              {(!keyStatus.hasBufferKey || !keyStatus.hasGeminiKey) && (
                <div className="px-4 sm:px-7 pt-3 shrink-0">
                  <LiquidGlassSurface
                    material="frosted"
                    enabled={glassEnabled}
                    isLight={isLight}
                    className="px-4 py-2.5 text-[13px] flex flex-wrap items-center justify-between gap-3"
                    style={{ borderRadius: '14px' }}
                  >
                    <span className="text-[var(--text-secondary)]">
                      {!keyStatus.hasBufferKey && !keyStatus.hasGeminiKey
                        ? 'Connect your Buffer and Gemini API keys to sync channels and analyze videos.'
                        : !keyStatus.hasBufferKey
                        ? 'Connect your Buffer API key to load your channels and schedule.'
                        : 'Connect your Gemini API key to generate grounded video titles automatically.'}
                    </span>
                    <LiquidGlassButton
                      size="sm"
                      variant="accent"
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
                    material="frosted"
                    enabled={glassEnabled}
                    isLight={isLight}
                    className="px-4 py-2.5 text-[13px] flex items-center justify-between gap-3"
                    style={{ borderRadius: '14px' }}
                  >
                    <div className="flex items-center gap-2 text-[var(--text-primary)] min-w-0">
                      <AlertCircle className="w-4 h-4 shrink-0 text-[var(--semantic-amber)]" />
                      <span className="truncate sm:whitespace-normal">{appBanner}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAppBanner(null)}
                      aria-label="Dismiss notice"
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--control-bg-hover)] cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </LiquidGlassSurface>
                </div>
              )}

              <ErrorBoundary
                inline
                fallbackTitle="Workspace view unavailable"
                fallbackMessage="This section encountered an error while rendering. Return to Home or try again."
                onGoHome={() => handleSelectTab('home')}
              >
                <AnimatePresence mode="wait">
                  <motion.div
                    key={`tab-${activeTab}`}
                    initial={effectiveReduceMotion ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={effectiveReduceMotion ? undefined : { opacity: 0, y: -6 }}
                    transition={{ duration: effectiveReduceMotion ? 0.1 : 0.48, ease: [0.22, 1, 0.36, 1] }}
                    className="flex-1 flex flex-col min-h-0 overflow-hidden"
                  >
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
                    <div className="flex-1 p-5 sm:p-8 overflow-y-auto space-y-6 pb-28 md:pb-10">
                      <div>
                        <h2 className="text-[26px] apple-title text-[var(--text-primary)]">
                          AI Studio
                        </h2>
                        <p className="text-[13px] text-[var(--text-secondary)] mt-1">
                          Generate grounded video titles, captions, and variations from your uploaded footage.
                        </p>
                      </div>
                      <LiquidGlassSurface
                        material="frosted"
                        enabled={glassEnabled}
                        isLight={isLight}
                        className="p-6 space-y-4 max-w-xl"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <Sparkles className="w-[18px] h-[18px] text-[var(--accent)]" strokeWidth={1.8} />
                            <h3 className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                              Gemini Integration
                            </h3>
                          </div>
                          <span
                            className={`text-[12px] font-medium ${
                              keyStatus.hasGeminiKey
                                ? 'text-[var(--semantic-green)]'
                                : 'text-[var(--text-tertiary)]'
                            }`}
                          >
                            {keyStatus.hasGeminiKey ? 'Connected' : 'Not Connected'}
                          </span>
                        </div>
                        <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                          {keyStatus.hasGeminiKey
                            ? 'Your Gemini API key is encrypted on the backend and ready to inspect footage, summarize visual content, and propose publish-ready titles.'
                            : 'Connect your Gemini API key to unlock automated video analysis and grounded title generation during uploads.'}
                        </p>
                        <div className="pt-1 flex items-center gap-2.5 flex-wrap">
                          {!keyStatus.hasGeminiKey ? (
                            <LiquidGlassButton
                              variant="accent"
                              isLight={isLight}
                              liquidGlass={glassEnabled}
                              onClick={() => handleOpenKeyModal(2)}
                            >
                              Connect Gemini Key
                            </LiquidGlassButton>
                          ) : (
                            <LiquidGlassButton
                              variant="accent"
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
                      posts={scheduledPosts}
                      keyStatus={keyStatus}
                      theme={studioTheme}
                      liquidGlass={glassEnabled}
                      onOpenKeyModal={handleOpenKeyModal}
                    />
                  ) : activeTab === 'social' ? (
                    <div className="flex-1 p-5 sm:p-8 overflow-y-auto space-y-6 pb-28 md:pb-10">
                      <div>
                        <h2 className="text-[26px] apple-title text-[var(--text-primary)]">
                          Social Accounts
                        </h2>
                        <p className="text-[13px] text-[var(--text-secondary)] mt-1">
                          Buffer-connected publishing channels and queue status.
                        </p>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-4xl">
                        {channels.length === 0 ? (
                          <LiquidGlassSurface
                            material="frosted"
                            enabled={glassEnabled}
                            isLight={isLight}
                            className="p-8 text-center space-y-3 col-span-full"
                          >
                            <p className="text-[13px] text-[var(--text-secondary)]">
                              No social channels connected via Buffer yet.
                            </p>
                            <LiquidGlassButton
                              variant="accent"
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
                              material="frosted"
                              enabled={glassEnabled}
                              isLight={isLight}
                              className="p-4 flex items-center justify-between gap-3"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-10 h-10 rounded-[12px] bg-[var(--control-bg)] border border-[var(--divider-subtle)] flex items-center justify-center shrink-0">
                                  <PlatformIcon service={ch.service} size={20} />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-[14px] font-medium truncate text-[var(--text-primary)]">
                                    {ch.name}
                                  </p>
                                  <p className="text-[12px] text-[var(--text-secondary)] capitalize truncate">
                                    {ch.service}
                                    {ch.isQueuePaused ? ' · Paused' : ''}
                                  </p>
                                </div>
                              </div>
                              <span
                                className={`text-[12px] font-medium shrink-0 ${
                                  ch.isQueuePaused
                                    ? 'text-[var(--semantic-amber)]'
                                    : 'text-[var(--semantic-green)]'
                                }`}
                              >
                                {ch.isQueuePaused ? 'Paused' : 'Connected'}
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
                </motion.div>
              </AnimatePresence>
              </ErrorBoundary>
            </main>

            {/* 4-Step Upload Wizard Modal */}
            <ErrorBoundary
              fallbackTitle="Upload wizard unavailable"
              fallbackMessage="We safely stopped the upload wizard after an unexpected error. Your existing posts are safe."
              onClose={() => setIsUploadWizardOpen(false)}
              onGoHome={() => {
                setIsUploadWizardOpen(false);
                handleSelectTab('home');
              }}
            >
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
            </ErrorBoundary>

            {/* Edit Scheduled Post / Read-Only Historical Post Modal */}
            <ErrorBoundary
              fallbackTitle="Post editor unavailable"
              onClose={() => setEditingPost(null)}
            >
              <EditPostModal
                post={editingPost}
                theme={studioTheme}
                liquidGlass={glassEnabled}
                onClose={() => setEditingPost(null)}
                onSave={handleSaveEditedPost}
              />
            </ErrorBoundary>

            {/* Account & Live Appearance Studio Settings Modal */}
            <ErrorBoundary
              fallbackTitle="Settings unavailable"
              onClose={() => setIsSettingsOpen(false)}
            >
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
            </ErrorBoundary>

            {/* Install PWA Modal */}
            <InstallPwaModal
              isOpen={isInstallModalOpen}
              onClose={() => setIsInstallModalOpen(false)}
              pwa={pwa}
              theme={studioTheme}
              liquidGlass={glassEnabled}
            />

            {/* Organizations, Members & Invite Management Modal */}
            <OrganizationSettingsModal
              isOpen={isOrgModalOpen}
              onClose={() => setIsOrgModalOpen(false)}
              currentUserId={authUser.id}
              organizations={organizations}
              activeOrgId={activeOrgId}
              onOrganizationsChanged={refreshOrganizations}
            />
          </motion.div>
        </div>
      )}
    </div>
  );
}
