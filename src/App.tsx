import React, { useState, useEffect, useMemo, useCallback, Suspense, lazy } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Menu, Upload, AlertCircle, X, Shield } from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { ScheduledPostItem } from './components/CalendarGrid';
import type { AppSettings, SettingsModalSection } from './components/SettingsModal';
import { MobileBottomNav, StudioTab } from './components/MobileBottomNav';
import { LiquidGlassButton } from './components/LiquidGlassButton';
import { LiquidGlassSurface } from './components/LiquidGlassSurface';
import { LiquidGlassNavbar } from './components/LiquidGlassChrome';
import { BufferPlusLogo } from './components/BufferPlusLogo';
import { MobileAppDownloadBanner } from './components/MobileAppDownloadBanner';
import { HomeDashboardView } from './components/HomeDashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { usePWAInstall } from './hooks/usePWAInstall';
import { isNativeOrStandaloneApp } from './utils/capacitor';
import { peekPendingRoadmapAction } from './features/roadmap/roadmapConstants';
import { UpdateReadyToast } from './components/UpdateReadyToast';
import { useAppUpdater } from './services/updaterService';

const CalendarGrid = lazy(() => import('./components/CalendarGrid').then((m) => ({ default: m.CalendarGrid })));
const UploadWizardModal = lazy(() => import('./components/UploadWizardModal').then((m) => ({ default: m.UploadWizardModal })));
const SettingsModal = lazy(() => import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal })));
const EditPostModal = lazy(() => import('./components/EditPostModal').then((m) => ({ default: m.EditPostModal })));
const OnboardingModal = lazy(() => import('./features/onboarding/OnboardingModal').then((m) => ({ default: m.OnboardingModal })));
const AppleOnboardingWizard = lazy(() => import('./features/onboarding/AppleOnboardingWizard').then((m) => ({ default: m.AppleOnboardingWizard })));
const WelcomeAnimation = lazy(() => import('./components/WelcomeAnimation').then((m) => ({ default: m.WelcomeAnimation })));
const InstallPwaModal = lazy(() => import('./components/InstallPwaModal').then((m) => ({ default: m.InstallPwaModal })));
const ContentLibraryView = lazy(() => import('./components/ContentLibraryView').then((m) => ({ default: m.ContentLibraryView })));
const AnalyticsView = lazy(() => import('./components/AnalyticsView').then((m) => ({ default: m.AnalyticsView })));
const SocialAccountsView = lazy(() => import('./components/SocialAccountsView').then((m) => ({ default: m.SocialAccountsView })));
const AuthScreen = lazy(() => import('./features/auth/AuthScreen').then((m) => ({ default: m.AuthScreen })));
const AdminDashboard = lazy(() => import('./features/admin/AdminDashboard').then((m) => ({ default: m.AdminDashboard })));
const PublicWebsite = lazy(() => import('./features/website/PublicWebsite').then((m) => ({ default: m.PublicWebsite })));
const DocsPage = lazy(() => import('./features/website/DocsPage').then((m) => ({ default: m.DocsPage })));
const RoadmapPage = lazy(() => import('./features/website/RoadmapPage').then((m) => ({ default: m.RoadmapPage })));
const SuggestionsPage = lazy(() => import('./features/website/SuggestionsPage').then((m) => ({ default: m.SuggestionsPage })));
const FaqPage = lazy(() => import('./features/website/FaqPage').then((m) => ({ default: m.FaqPage })));
const LegalPage = lazy(() => import('./features/legal/LegalPage').then((m) => ({ default: m.LegalPage })));
const NotFoundPage = lazy(() => import('./features/website/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));
const InviteAcceptPage = lazy(() => import('./features/organizations/InviteAcceptPage').then((m) => ({ default: m.InviteAcceptPage })));
const OrganizationSettingsModal = lazy(() => import('./features/organizations/OrganizationSettingsModal').then((m) => ({ default: m.OrganizationSettingsModal })));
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
  BackendConnectionStatus,
  scrubLegacyBrowserSecrets,
  updateBufferPostRemote,
  updateCloudPost,
} from './services/studioApi';

const WELCOME_PLAYED_SESSION_KEY = 'bufferplus_welcome_played_v1';

function isMobileViewportOrApp(): boolean {
  if (isNativeOrStandaloneApp()) return true;
  if (typeof window === 'undefined') return false;
  return window.innerWidth < 768;
}

function shouldPlayDesktopWelcome(needsOnboarding: boolean): boolean {
  if (needsOnboarding || typeof window === 'undefined') return false;
  if (isMobileViewportOrApp()) return false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  try {
    return sessionStorage.getItem(WELCOME_PLAYED_SESSION_KEY) !== '1';
  } catch {
    return false;
  }
}

function markSessionWelcomePlayed(): void {
  try {
    sessionStorage.setItem(WELCOME_PLAYED_SESSION_KEY, '1');
  } catch {
    // ignore storage failures
  }
}

const DEFAULT_SETTINGS: AppSettings = {
  appName: 'BufferPlus',
  appSubtitle: 'Giving Buffer the tools it needs',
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
  useAppUpdater();
  const glassEnabled = appearance.enableLiquidGlass;
  const studioTheme = toStudioTheme(appearance.appearanceMode);

  // Authentication & SPA Routing State
  const [authLoaded, setAuthLoaded] = useState(false);
  const [backendReachable, setBackendReachable] = useState(true);
  const [backendStatus, setBackendStatus] = useState<BackendConnectionStatus>('connected');
  const [backendError, setBackendError] = useState<string | null>(null);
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
    hasOpenaiKey: false,
    hasDeepseekKey: false,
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
  const [isUploadWizardOpen, setIsUploadWizardOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsInitialSection, setSettingsInitialSection] =
    useState<SettingsModalSection>('themes');
  const [settingsReturnTab, setSettingsReturnTab] = useState<StudioTab | null>(null);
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

  // Desktop keyboard shortcuts (Ctrl/Cmd+, for Settings, Ctrl/Cmd+N for New Upload, Escape to close)
  useEffect(() => {
    if (!authUser) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key === ',') {
        e.preventDefault();
        setSettingsInitialSection('themes');
        setIsSettingsOpen(true);
        return;
      }
      if (mod && e.key.toLowerCase() === 'n' && !isTyping) {
        e.preventDefault();
        setIsUploadWizardOpen(true);
        return;
      }
      if (e.key === 'Escape') {
        if (isSettingsOpen) setIsSettingsOpen(false);
        else if (isOrgModalOpen) setIsOrgModalOpen(false);
        else if (isInstallModalOpen) setIsInstallModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authUser, isSettingsOpen, isOrgModalOpen, isInstallModalOpen]);

  // Listen for SPA navigation & browser back/forward
  useEffect(() => {
    const handlePop = () => {
      const next = parseRoute(window.location.pathname);
      setRoute(next);
      if (next.kind === 'dashboard') {
        if (next.tab === 'settings') {
          setSettingsInitialSection('themes');
          setSettingsReturnTab(null);
          setIsSettingsOpen(true);
        } else if (next.tab === 'studio') {
          setIsUploadWizardOpen(true);
        } else if (next.tab !== 'admin') {
          setActiveTab(dashboardTabToStudioTab(next.tab));
        }
      }
      if (
        next.kind === 'public' ||
        next.kind === 'docs' ||
        next.kind === 'roadmap' ||
        next.kind === 'suggestions' ||
        next.kind === 'faq'
      ) {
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
          appName: DEFAULT_SETTINGS.appName,
          appSubtitle: DEFAULT_SETTINGS.appSubtitle,
          avatarUrl: '',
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
        setSettings(DEFAULT_SETTINGS);
        setIsSidebarCollapsed(false);
        setCloudAppearance(DEFAULT_APPEARANCE_SETTINGS);
        setSavedAppearance(DEFAULT_APPEARANCE_SETTINGS);
      }

      const nextKeyStatus: KeyStatus = snapshot.keyStatus || {
        hasBufferKey: false,
        hasGeminiKey: false,
        hasOpenaiKey: false,
        hasDeepseekKey: false,
      };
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
      if (options?.triggerWelcome && shouldPlayDesktopWelcome(needsOnboarding)) {
        markSessionWelcomePlayed();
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

      // Redirect away from /login or /register straight back to pending roadmap action or /dashboard
      const activeRoute = parseRoute(window.location.pathname);
      if (!needsOnboarding && (activeRoute.kind === 'login' || activeRoute.kind === 'register')) {
        const pendingRoadmap = peekPendingRoadmapAction();
        if (pendingRoadmap) {
          const returnPath =
            pendingRoadmap.type === 'submit_suggestion'
              ? '/roadmap/suggestions'
              : `/roadmap/${encodeURIComponent(pendingRoadmap.itemSlug)}`;
          navigateToPath(returnPath, true);
        } else {
          navigateToPath('/dashboard', true);
        }
      }
    },
    [loadBufferBootstrap, pendingInviteCode, setAuthUser, setCloudAppearance, setSavedAppearance]
  );

  const bootSession = useCallback(async () => {
    const snap = await fetchCurrentSession();
    setBackendReachable(snap.backendReachable);
    setBackendStatus(snap.backendStatus);
    setBackendError(snap.backendError || null);
    setNeedsAdminBootstrap(Boolean(snap.needsAdminBootstrap));

    if (snap.authenticated && snap.user) {
      hydrateAuthenticatedSnapshot(snap, {
        triggerWelcome: shouldPlayDesktopWelcome(snap.user.onboardingCompleted === false),
      });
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
    setKeyStatus({
      hasBufferKey: false,
      hasGeminiKey: false,
      hasOpenaiKey: false,
      hasDeepseekKey: false,
    });
    setRateLimit({});
    setWelcomeState({ active: false, isNewUser: false });
    setSettings(DEFAULT_SETTINGS);
    try {
      sessionStorage.removeItem(WELCOME_PLAYED_SESSION_KEY);
    } catch {
      // ignore storage failures
    }
    navigateToPath('/register');
  };

  const handleWelcomeComplete = useCallback(() => {
    markSessionWelcomePlayed();
    setWelcomeState((prev) => ({ ...prev, active: false }));
    if (authUser && !authUser.hasSeenWelcome) {
      markWelcomeAnimationSeen();
      setAuthUser((prev) => (prev ? { ...prev, hasSeenWelcome: true } : prev));
    }
  }, [authUser, setAuthUser]);

  const handleSaveSettings = async (newSettings: AppSettings) => {
    const lockedSettings: AppSettings = {
      ...newSettings,
      appName: DEFAULT_SETTINGS.appName,
      appSubtitle: DEFAULT_SETTINGS.appSubtitle,
      avatarUrl: '',
    };
    setSettings(lockedSettings);
    await saveCloudPreferences({
      theme: lockedSettings.theme,
      liquidGlass: lockedSettings.liquidGlass,
    });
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

  const openSettings = (
    section: SettingsModalSection = 'themes',
    returnToTab: StudioTab | null = null
  ) => {
    setSettingsInitialSection(section);
    setSettingsReturnTab(returnToTab);
    setIsSettingsOpen(true);
  };

  const handleSelectTab = (tab: StudioTab) => {
    if (tab === 'settings') {
      openSettings('themes');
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

  const handleOpenKeyModal = () => {
    setIsKeyModalOpen(true);
  };

  const handleBufferConnected = (payload: {
    channels: BufferChannel[];
    rateLimit?: BufferRateLimitInfo;
    maskedKey?: string;
  }) => {
    setChannels(payload.channels);
    if (payload.rateLimit) setRateLimit(payload.rateLimit);
    setKeyStatus((prev) => ({
      ...prev,
      hasBufferKey: true,
      bufferKeyMask: payload.maskedKey ?? prev.bufferKeyMask,
    }));
    setAppBanner(null);
  };

  const handleKeyCleared = (
    target: 'buffer' | 'gemini' | 'openai' | 'deepseek',
    updatedStatus: KeyStatus
  ) => {
    setKeyStatus(updatedStatus);
    if (target === 'buffer') {
      setChannels([]);
      setRateLimit({});
      setSelectedChannelId('all');
    }
  };

  const handleClearIntegrationKey = async (
    target: 'buffer' | 'gemini' | 'openai' | 'deepseek'
  ) => {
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

  // Persist last safe dashboard path for returning mobile sessions
  useEffect(() => {
    if (!authUser || route.kind !== 'dashboard' || route.tab === 'admin') return;
    try {
      localStorage.setItem('bufferplus_last_route', routeToPath(route));
    } catch {
      // ignore storage errors
    }
  }, [authUser, route]);

  // Sync per-route HTML <title> and <meta name="description"> for SEO checklist
  useEffect(() => {
    const metaDesc = document.querySelector('meta[name="description"]');
    let title = 'BufferPlus — Giving Buffer the tools it needs';
    let desc =
      'Schedule posts across team Buffer accounts, inspect analytics, generate AI titles, and analyze videos in one workspace.';
    if (route.kind === 'public') {
      if (route.slug === 'features') {
        title = 'Features — BufferPlus';
        desc = 'Multi-account Buffer scheduling, AI writing tools, analytics, and team collaboration.';
      } else if (route.slug === 'pricing') {
        title = 'Pricing — BufferPlus';
        desc = 'Simple plans for creators and teams using BufferPlus.';
      } else if (route.slug === 'about') {
        title = 'About — BufferPlus';
        desc = 'Learn about BufferPlus and our mission: Giving Buffer the tools it needs.';
      } else if (route.slug === 'contact') {
        title = 'Contact — BufferPlus';
        desc = 'Reach the BufferPlus team for support, feedback, or business inquiries.';
      }
    } else if (route.kind === 'docs') {
      title = 'Documentation — BufferPlus';
      desc = 'Guides for connecting Buffer accounts, team roles, AI providers, and mobile install.';
    } else if (route.kind === 'roadmap') {
      title = 'Roadmap — BufferPlus';
    } else if (route.kind === 'faq') {
      title = 'FAQ — BufferPlus';
    } else if (route.kind === 'suggestions') {
      title = 'Suggestions — BufferPlus';
    } else if (route.kind === 'legal') {
      title = route.page === 'privacy' ? 'Privacy Policy — BufferPlus' : 'Terms of Service — BufferPlus';
    } else if (route.kind === 'auth') {
      title = 'Account Entry — BufferPlus';
    } else if (route.kind === 'login') {
      title = 'Sign In — BufferPlus';
    } else if (route.kind === 'register') {
      title = 'Create Account — BufferPlus';
    } else if (route.kind === 'not-found') {
      title = 'Page Not Found — BufferPlus';
    } else if (route.kind === 'dashboard') {
      title = route.tab === 'admin' ? 'Admin Console — BufferPlus' : 'Dashboard — BufferPlus';
    }
    document.title = title;
    if (metaDesc) metaDesc.setAttribute('content', desc);
  }, [route]);

  const routeFallback = (
    <div className="min-h-screen w-full flex items-center justify-center">
      <LiquidGlassSurface
        material="frosted"
        enabled={glassEnabled}
        isLight={isLight}
        className="px-6 py-4 flex items-center gap-3"
      >
        <BufferPlusLogo size={24} />
        <div className="flex flex-col">
          <span className="text-[13px] font-semibold tracking-tight text-[var(--text-primary)]">
            BufferPlus
          </span>
          <span className="text-[11px] text-[var(--text-tertiary)]">
            Loading workspace…
          </span>
        </div>
      </LiquidGlassSurface>
    </div>
  );

  if (!authLoaded) {
    return routeFallback;
  }

  // Custom 404 page for unknown paths
  if (route.kind === 'not-found' && !initialResetToken) {
    return (
      <Suspense fallback={routeFallback}>
        <NotFoundPage path={route.path} isAuthenticated={Boolean(authUser)} />
      </Suspense>
    );
  }

  // Dedicated /auth entry page (when clicking the top-left BufferPlus logo)
  if (route.kind === 'auth' && !initialResetToken) {
    return (
      <AnimatePresence mode="wait">
        <motion.div
          key="route-auth-entry"
          initial={effectiveReduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={effectiveReduceMotion ? undefined : { opacity: 0 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        >
          <MobileAppDownloadBanner />
          <Suspense fallback={routeFallback}>
            <AuthScreen
              backendReachable={backendReachable}
              backendStatus={backendStatus}
              backendError={backendError}
              needsAdminBootstrap={needsAdminBootstrap}
              initialMode="register"
              initialInviteCode={pendingInviteCode}
              authenticatedUser={
                authUser
                  ? { displayName: authUser.displayName, email: authUser.email }
                  : null
              }
              onContinueToDashboard={() => navigateToPath('/dashboard')}
              onSignOut={handleLogout}
              onBackToSite={() => navigateToPath('/')}
              onModeChange={(nextMode) =>
                navigateToPath(nextMode === 'register' ? '/register' : '/login', true)
              }
              onBackendConnected={bootSession}
              onAuthenticated={(snapshot) =>
                hydrateAuthenticatedSnapshot(snapshot, {
                  triggerWelcome: shouldPlayDesktopWelcome(
                    snapshot.user?.onboardingCompleted === false
                  ),
                })
              }
            />
          </Suspense>
        </motion.div>
      </AnimatePresence>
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
          <Suspense fallback={routeFallback}>
            <LegalPage
              page={route.page}
              isAuthenticated={Boolean(authUser)}
              onNavigate={navigateToPath}
            />
          </Suspense>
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
          transition={{ duration: effectiveReduceMotion ? 0.1 : 0.42, ease: [0.22, 1, 0.36, 1] }}
        >
          <Suspense fallback={routeFallback}>
            <PublicWebsite
              slug={route.slug}
              isAuthenticated={Boolean(authUser)}
              userDisplayName={authUser?.displayName}
              userEmail={authUser?.email}
              onNavigate={navigateToPath}
            />
          </Suspense>
        </motion.div>
      </AnimatePresence>
    );
  }

  // Documentation Portal (/docs, /docs/:slug)
  if (route.kind === 'docs' && !initialResetToken) {
    return (
      <AnimatePresence mode="wait">
        <motion.div
          key="route-docs"
          initial={effectiveReduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={effectiveReduceMotion ? undefined : { opacity: 0 }}
          transition={{ duration: effectiveReduceMotion ? 0.1 : 0.35, ease: [0.22, 1, 0.36, 1] }}
        >
          <Suspense fallback={routeFallback}>
            <DocsPage
              docSlug={route.docSlug}
              isAuthenticated={Boolean(authUser)}
              userDisplayName={authUser?.displayName}
              onNavigate={navigateToPath}
            />
          </Suspense>
        </motion.div>
      </AnimatePresence>
    );
  }

  // Public Roadmap (/roadmap, /roadmap/:slug, /roadmap/suggestions, /roadmap/whats-new)
  if (route.kind === 'roadmap' && !initialResetToken) {
    return (
      <AnimatePresence mode="wait">
        <motion.div
          key="route-roadmap"
          initial={effectiveReduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={effectiveReduceMotion ? undefined : { opacity: 0 }}
          transition={{ duration: effectiveReduceMotion ? 0.1 : 0.25, ease: [0.22, 1, 0.36, 1] }}
        >
          <Suspense fallback={routeFallback}>
            <RoadmapPage
              initialTab={route.tab || 'board'}
              initialItemSlug={route.itemSlug}
              isAuthenticated={Boolean(authUser)}
              userRole={authUser?.role}
              userDisplayName={authUser?.displayName}
              onNavigate={navigateToPath}
            />
          </Suspense>
        </motion.div>
      </AnimatePresence>
    );
  }

  // Product Suggestions (/suggestions)
  if (route.kind === 'suggestions' && !initialResetToken) {
    return (
      <AnimatePresence mode="wait">
        <motion.div
          key="route-suggestions"
          initial={effectiveReduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={effectiveReduceMotion ? undefined : { opacity: 0 }}
          transition={{ duration: effectiveReduceMotion ? 0.1 : 0.35, ease: [0.22, 1, 0.36, 1] }}
        >
          <Suspense fallback={routeFallback}>
            <SuggestionsPage
              isAuthenticated={Boolean(authUser)}
              userDisplayName={authUser?.displayName}
              userEmail={authUser?.email}
              onNavigate={navigateToPath}
            />
          </Suspense>
        </motion.div>
      </AnimatePresence>
    );
  }

  // Frequently Asked Questions (/faq)
  if (route.kind === 'faq' && !initialResetToken) {
    return (
      <AnimatePresence mode="wait">
        <motion.div
          key="route-faq"
          initial={effectiveReduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={effectiveReduceMotion ? undefined : { opacity: 0 }}
          transition={{ duration: effectiveReduceMotion ? 0.1 : 0.35, ease: [0.22, 1, 0.36, 1] }}
        >
          <Suspense fallback={routeFallback}>
            <FaqPage
              isAuthenticated={Boolean(authUser)}
              userDisplayName={authUser?.displayName}
              onNavigate={navigateToPath}
            />
          </Suspense>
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
          <Suspense fallback={routeFallback}>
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
          </Suspense>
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
          <MobileAppDownloadBanner />
          <Suspense fallback={routeFallback}>
            <AuthScreen
              backendReachable={backendReachable}
              backendStatus={backendStatus}
              backendError={backendError}
              needsAdminBootstrap={needsAdminBootstrap}
              initialResetToken={initialResetToken}
              initialMode={route.kind === 'login' ? 'login' : 'register'}
              initialInviteCode={pendingInviteCode}
              onBackToSite={() => navigateToPath('/')}
              onModeChange={(nextMode) => navigateToPath(nextMode === 'register' ? '/register' : '/login', true)}
              onBackendConnected={bootSession}
              onAuthenticated={(snapshot) =>
                hydrateAuthenticatedSnapshot(snapshot, {
                  triggerWelcome: shouldPlayDesktopWelcome(
                    snapshot.user?.onboardingCompleted === false
                  ),
                })
              }
            />
          </Suspense>
        </motion.div>
      </AnimatePresence>
    );
  }

  // Resume incomplete multi-step Apple Onboarding across refreshes or new devices
  if (authUser.onboardingCompleted === false) {
    return (
      <Suspense fallback={routeFallback}>
        <AppleOnboardingWizard
          existingUser={authUser}
          existingKeyStatus={keyStatus}
          existingChannels={channels}
          onUserUpdated={(updatedUser) => setAuthUser(updatedUser)}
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
            setSettings({
              appName: DEFAULT_SETTINGS.appName,
              appSubtitle: DEFAULT_SETTINGS.appSubtitle,
              avatarUrl: '',
              theme: toStudioTheme(nextApp.appearanceMode),
              liquidGlass: nextApp.enableLiquidGlass,
            });
            if (shouldPlayDesktopWelcome(false)) {
              markSessionWelcomePlayed();
              setWelcomeState({ active: true, isNewUser: true });
            }
          }}
        />
      </Suspense>
    );
  }

  return (
    <div className="min-h-screen w-screen relative text-[var(--text-primary)]">
      {/* Full-Screen Theme-Matched Liquid Glass Bubble Welcome Transition */}
      {welcomeState.active && (
        <Suspense fallback={null}>
          <WelcomeAnimation
            displayName={authUser.displayName}
            isNewUser={welcomeState.isNewUser}
            onComplete={handleWelcomeComplete}
          />
        </Suspense>
      )}

      {/* /admin Dedicated Administrator Console */}
      {currentView === 'admin' ? (
        <Suspense fallback={routeFallback}>
          <AdminDashboard
            currentUser={authUser}
            onBackToStudio={navigateToStudio}
            onLogoClick={() => navigateToPath('/')}
            onLogout={handleLogout}
          />
        </Suspense>
      ) : (
        <div className="h-screen w-screen flex flex-col md:flex-row font-sans overflow-hidden select-none">
          {/* Quick Buffer Key Modal (when triggered later from settings/banner) */}
          <Suspense fallback={null}>
            <OnboardingModal
              isOpen={isKeyModalOpen}
              isFirstVisitBlocking={false}
              keyStatus={keyStatus}
              theme={studioTheme}
              liquidGlass={glassEnabled}
              onClose={() => setIsKeyModalOpen(false)}
              onBufferConnected={handleBufferConnected}
              onKeyCleared={handleKeyCleared}
            />
          </Suspense>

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
                  <button
                    type="button"
                    onClick={() => navigateToPath('/')}
                    className="flex items-center gap-2 min-w-0 cursor-pointer"
                    aria-label="BufferPlus home"
                  >
                    <div className="w-7 h-7 rounded-[9px] flex items-center justify-center border border-[var(--divider-subtle)] bg-[var(--control-bg)] overflow-hidden shrink-0">
                      <BufferPlusLogo size={18} />
                    </div>
                    <span className="font-semibold text-[14px] tracking-[-0.015em] truncate text-[var(--text-primary)]">
                      BufferPlus
                    </span>
                  </button>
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
              onOpenSettings={() => openSettings('themes')}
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
              onLogoClick={() => navigateToPath('/')}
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
              {!keyStatus.hasBufferKey && (
                <div className="px-4 sm:px-7 pt-3 shrink-0">
                  <LiquidGlassSurface
                    material="frosted"
                    enabled={glassEnabled}
                    isLight={isLight}
                    className="px-4 py-2.5 text-[13px] flex flex-wrap items-center justify-between gap-3"
                    style={{ borderRadius: '14px' }}
                  >
                    <span className="text-[var(--text-secondary)]">
                      Connect your Buffer API key to load your channels, queue slots, and analytics.
                    </span>
                    <LiquidGlassButton
                      size="sm"
                      variant="accent"
                      isLight={isLight}
                      liquidGlass={glassEnabled}
                      onClick={() => handleOpenKeyModal()}
                    >
                      Connect Buffer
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
                    initial={effectiveReduceMotion ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={effectiveReduceMotion ? undefined : { opacity: 0 }}
                    transition={{ duration: effectiveReduceMotion ? 0.08 : 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="flex-1 flex flex-col min-h-0 overflow-hidden"
                  >
                  <Suspense fallback={routeFallback}>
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
                      onOpenSettings={() => openSettings('themes')}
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
                    <SocialAccountsView
                      channels={channels}
                      keyStatus={keyStatus}
                      weeklyPostCounts={weeklyPostCounts}
                      isRefreshing={isRefreshingChannels}
                      onAddAccount={() => openSettings('integrations', 'social')}
                      onRefreshChannels={() => loadBufferBootstrap(true)}
                      onOpenCalendarForChannel={(channelId) => {
                        setSelectedChannelId(channelId);
                        handleSelectTab('calendar');
                      }}
                    />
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
                  </Suspense>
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
              <Suspense fallback={null}>
                {isUploadWizardOpen && (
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
                    onOpenAiProviderSettings={() => openSettings('ai-providers')}
                  />
                )}
              </Suspense>
            </ErrorBoundary>

            {/* Edit Scheduled Post / Read-Only Historical Post Modal */}
            <ErrorBoundary
              fallbackTitle="Post editor unavailable"
              onClose={() => setEditingPost(null)}
            >
              <Suspense fallback={null}>
                {editingPost && (
                  <EditPostModal
                    post={editingPost}
                    theme={studioTheme}
                    liquidGlass={glassEnabled}
                    keyStatus={keyStatus}
                    onOpenAiProviderSettings={() => openSettings('ai-providers')}
                    onClose={() => setEditingPost(null)}
                    onSave={handleSaveEditedPost}
                  />
                )}
              </Suspense>
            </ErrorBoundary>

            {/* Account & Live Appearance Studio Settings Modal */}
            <ErrorBoundary
              fallbackTitle="Settings unavailable"
              onClose={() => setIsSettingsOpen(false)}
            >
              <Suspense fallback={null}>
                {isSettingsOpen && (
                  <SettingsModal
                    isOpen={isSettingsOpen}
                    initialSection={settingsInitialSection}
                    onClose={() => {
                      setIsSettingsOpen(false);
                      if (settingsReturnTab) {
                        setActiveTab(settingsReturnTab);
                        setSettingsReturnTab(null);
                      }
                    }}
                    currentUser={authUser}
                    onUserUpdated={(updated) => setAuthUser(updated)}
                    onLogout={handleLogout}
                    settings={settings}
                    onSaveSettings={handleSaveSettings}
                    keyStatus={keyStatus}
                    onKeyStatusUpdated={(next) => setKeyStatus(next)}
                    channels={channels}
                    onChannelsUpdated={(next) => setChannels(next)}
                    rateLimit={rateLimit}
                    onOpenKeyOnboarding={handleOpenKeyModal}
                    onClearIntegrationKey={handleClearIntegrationKey}
                    onRuntimeChanged={bootSession}
                  />
                )}
              </Suspense>
            </ErrorBoundary>

            {/* Install PWA Modal */}
            <Suspense fallback={null}>
              {isInstallModalOpen && (
                <InstallPwaModal
                  isOpen={isInstallModalOpen}
                  onClose={() => setIsInstallModalOpen(false)}
                  pwa={pwa}
                  theme={studioTheme}
                  liquidGlass={glassEnabled}
                />
              )}
            </Suspense>

            {/* Organizations, Members & Invite Management Modal */}
            <Suspense fallback={null}>
              {isOrgModalOpen && (
                <OrganizationSettingsModal
                  isOpen={isOrgModalOpen}
                  onClose={() => setIsOrgModalOpen(false)}
                  currentUserId={authUser.id}
                  organizations={organizations}
                  activeOrgId={activeOrgId}
                  onOrganizationsChanged={refreshOrganizations}
                />
              )}
            </Suspense>
          </motion.div>

          <UpdateReadyToast
            isLight={isLight}
            glassEnabled={glassEnabled}
            onOpenAbout={() => openSettings('about')}
          />
        </div>
      )}
    </div>
  );
}
