import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowUpRight,
  Bell,
  Calendar,
  Check,
  Clock,
  Copy,
  FolderOpen,
  KeyRound,
  Lightbulb,
  Plus,
  Search,
  Sparkles,
  Upload,
  Video,
} from 'lucide-react';
import {
  AiTextTask,
  AuthUser,
  BufferAnalyticsData,
  BufferChannel,
  BufferRateLimitInfo,
  KeyStatus,
} from '../types';
import { ScheduledPostItem } from './CalendarGrid';
import { useAppearance } from '../context/AppearanceContext';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { LiquidGlassButton } from './LiquidGlassButton';
import {
  LiquidGlassInput,
  LiquidGlassSegmentedControl,
} from './LiquidGlassPrimitives';
import { PlatformIcon } from './PlatformIcon';
import { LoadingSkeleton } from './LoadingSkeleton';
import { fetchBufferAnalytics, generateAiTextApi } from '../services/studioApi';
import { StudioTab } from './MobileBottomNav';
import { getLocalDateKey } from '../utils/bufferSchedule';

interface HomeDashboardViewProps {
  currentUser: AuthUser;
  appName: string;
  channels: BufferChannel[];
  posts: ScheduledPostItem[];
  keyStatus: KeyStatus;
  rateLimit?: BufferRateLimitInfo;
  nextOpenTimeLabel: string;
  onEditPost: (post: ScheduledPostItem) => void;
  onOpenUpload: () => void;
  onOpenSettings: () => void;
  onOpenKeyModal: (step?: 1 | 2) => void;
  onNavigateTab: (tab: StudioTab) => void;
}

const CONTENT_IDEA_TEMPLATES: Array<{
  id: string;
  label: string;
  task: AiTextTask;
  prompt: string;
}> = [
  {
    id: 'behind-scenes',
    label: 'Behind the scenes',
    task: 'caption',
    prompt: 'Write a short, authentic behind-the-scenes caption for a new video reel sharing how we built this project.',
  },
  {
    id: 'quick-tip',
    label: '3-step quick tip',
    task: 'variations',
    prompt: 'Create 3 concise social hook variations for a quick educational video teaching one practical workflow tip.',
  },
  {
    id: 'launch-update',
    label: 'Product or video announcement',
    task: 'caption',
    prompt: 'Draft a clear, engaging launch caption announcing a new video upload without hype or exclamation spam.',
  },
  {
    id: 'polish-hook',
    label: 'Tighten a draft',
    task: 'rewrite',
    prompt: 'Here is our newest video — check it out and let us know what you think in the comments below!',
  },
];

export const HomeDashboardView: React.FC<HomeDashboardViewProps> = ({
  currentUser,
  appName,
  channels,
  posts,
  keyStatus,
  rateLimit = {},
  nextOpenTimeLabel,
  onEditPost,
  onOpenUpload,
  onOpenSettings,
  onOpenKeyModal,
  onNavigateTab,
}) => {
  const { appearance, isLight, effectiveReduceMotion } = useAppearance();
  const osReducedMotion = useReducedMotion();
  const reduceMotion = effectiveReduceMotion || Boolean(osReducedMotion);
  const glassEnabled = appearance.enableLiquidGlass;

  const [searchQuery, setSearchQuery] = useState('');
  const [chartWindow, setChartWindow] = useState<'7d' | '30d'>('30d');
  const [isAlertsOpen, setIsAlertsOpen] = useState(false);
  const alertsRef = useRef<HTMLDivElement>(null);

  const [analytics, setAnalytics] = useState<BufferAnalyticsData | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);

  // Cloudflare AI Writing Shortcuts state
  const [aiTask, setAiTask] = useState<AiTextTask>('caption');
  const [aiInput, setAiInput] = useState('');
  const [aiOutput, setAiOutput] = useState('');
  const [aiVariations, setAiVariations] = useState<string[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiCopied, setAiCopied] = useState(false);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (alertsRef.current && !alertsRef.current.contains(e.target as Node)) {
        setIsAlertsOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    if (!keyStatus.hasBufferKey) {
      setAnalytics(null);
      return;
    }
    let cancelled = false;
    setLoadingAnalytics(true);
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - (chartWindow === '7d' ? 7 : 30));

    fetchBufferAnalytics({
      startDate: start.toISOString(),
      endDate: end.toISOString(),
    })
      .then((res) => {
        if (!cancelled) setAnalytics(res);
      })
      .catch(() => {
        if (!cancelled) setAnalytics(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingAnalytics(false);
      });

    return () => {
      cancelled = true;
    };
  }, [keyStatus.hasBufferKey, chartWindow]);

  const now = new Date();
  const todayKey = getLocalDateKey(now);
  const currentMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  const kpis = useMemo(() => {
    const scheduledCount = posts.filter((p) => (p.status || 'scheduled') === 'scheduled').length;
    const draftCount = posts.filter((p) => (p.status || '').toLowerCase() === 'draft').length;
    const failedCount = posts.filter((p) => (p.status || '').toLowerCase() === 'failed').length;
    const publishedThisMonth = posts.filter((p) => {
      const st = (p.status || '').toLowerCase();
      return (st === 'published' || st === 'sent') && p.dateKey.startsWith(currentMonthPrefix);
    }).length;
    const scheduledToday = posts.filter(
      (p) => p.dateKey === todayKey && (p.status || 'scheduled') === 'scheduled'
    ).length;
    const publishedToday = posts.filter((p) => {
      const st = (p.status || '').toLowerCase();
      return p.dateKey === todayKey && (st === 'published' || st === 'sent');
    }).length;
    const pausedChannels = channels.filter((c) => c.isQueuePaused).length;

    const metrics = analytics?.metrics || [];
    const impressionsMetric = metrics.find((m) => m.type === 'impressions');
    const viewsMetric = metrics.find((m) => m.type === 'views' || m.type === 'viewers');
    const likesMetric = metrics.find((m) => m.type === 'likes' || m.type === 'reactions');

    const primaryMetric = impressionsMetric || viewsMetric || likesMetric || null;
    const primaryMetricLabel = impressionsMetric
      ? 'Impressions'
      : viewsMetric
      ? 'Video Views'
      : likesMetric
      ? 'Reactions'
      : 'Reach & Views';

    return {
      scheduledCount,
      draftCount,
      failedCount,
      publishedThisMonth,
      scheduledToday,
      publishedToday,
      pausedChannels,
      primaryMetric,
      primaryMetricLabel,
    };
  }, [posts, channels, analytics, currentMonthPrefix, todayKey]);

  const alerts = useMemo(() => {
    const list: Array<{
      id: string;
      severity: 'warn' | 'error' | 'info';
      title: string;
      detail: string;
      actionLabel?: string;
      onAction?: () => void;
    }> = [];

    if (kpis.failedCount > 0) {
      const firstFailed = posts.find((p) => p.status === 'failed');
      list.push({
        id: 'failed-posts',
        severity: 'error',
        title: `${kpis.failedCount} failed post${kpis.failedCount === 1 ? '' : 's'}`,
        detail: firstFailed?.title || 'Review failed dispatch in Content Library.',
        actionLabel: 'Inspect',
        onAction: () => {
          setIsAlertsOpen(false);
          onNavigateTab('library');
        },
      });
    }

    if (!keyStatus.hasBufferKey) {
      list.push({
        id: 'missing-buffer',
        severity: 'warn',
        title: 'Buffer API not connected',
        detail: 'Connect Buffer to load channels, schedules, and analytics.',
        actionLabel: 'Connect',
        onAction: () => {
          setIsAlertsOpen(false);
          onOpenKeyModal(1);
        },
      });
    }

    if (!keyStatus.hasGeminiKey) {
      list.push({
        id: 'missing-gemini',
        severity: 'info',
        title: 'Gemini AI disconnected',
        detail: 'Connect Gemini to unlock automated video analysis.',
        actionLabel: 'Connect',
        onAction: () => {
          setIsAlertsOpen(false);
          onOpenKeyModal(2);
        },
      });
    }

    if (
      typeof rateLimit.remaining15m === 'number' &&
      typeof rateLimit.limit15m === 'number' &&
      rateLimit.remaining15m <= Math.max(5, Math.floor(rateLimit.limit15m * 0.15))
    ) {
      list.push({
        id: 'rate-limit',
        severity: 'warn',
        title: 'Buffer rate limit running low',
        detail: `${rateLimit.remaining15m} of ${rateLimit.limit15m} requests left.`,
      });
    }

    if (kpis.scheduledCount > 0) {
      list.push({
        id: 'upcoming-queue',
        severity: 'info',
        title: `${kpis.scheduledCount} queued video${kpis.scheduledCount === 1 ? '' : 's'}`,
        detail: `Next open spot: ${nextOpenTimeLabel}`,
        actionLabel: 'Calendar',
        onAction: () => {
          setIsAlertsOpen(false);
          onNavigateTab('calendar');
        },
      });
    }

    return list;
  }, [posts, keyStatus, rateLimit, kpis.failedCount, kpis.scheduledCount, nextOpenTimeLabel, onNavigateTab, onOpenKeyModal]);

  const timelineBuckets = useMemo(() => {
    const days = chartWindow === '7d' ? 7 : 14;
    const buckets: Array<{ dateKey: string; label: string; scheduled: number; published: number }> = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateKey = getLocalDateKey(d);
      const label = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      buckets.push({ dateKey, label, scheduled: 0, published: 0 });
    }

    const bucketMap = new Map(buckets.map((b) => [b.dateKey, b]));
    for (const p of posts) {
      const target = bucketMap.get(p.dateKey);
      if (target) {
        const st = (p.status || 'scheduled').toLowerCase();
        if (st === 'published' || st === 'sent') {
          target.published += 1;
        } else {
          target.scheduled += 1;
        }
      }
    }

    const hasAnyActivity = buckets.some((b) => b.scheduled + b.published > 0);
    const maxVal = Math.max(1, ...buckets.map((b) => b.scheduled + b.published));
    return { buckets, maxVal, hasAnyActivity };
  }, [posts, chartWindow]);

  const upcomingPosts = useMemo(() => {
    return posts
      .filter((p) => (p.status || 'scheduled') === 'scheduled' && p.dateKey >= todayKey)
      .sort((a, b) => (a.dateKey + (a.time || '')).localeCompare(b.dateKey + (b.time || '')))
      .slice(0, 5);
  }, [posts, todayKey]);

  const filteredRecentPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? posts.filter(
          (p) =>
            (p.title || '').toLowerCase().includes(q) ||
            (p.channelName || '').toLowerCase().includes(q) ||
            (p.service || '').toLowerCase().includes(q) ||
            (p.status || '').toLowerCase().includes(q)
        )
      : posts;
    return [...list]
      .sort((a, b) => {
        const scoreA = a.publishedAt || a.createdAt || new Date(a.dateKey).getTime() || 0;
        const scoreB = b.publishedAt || b.createdAt || new Date(b.dateKey).getTime() || 0;
        return scoreB - scoreA;
      })
      .slice(0, 8);
  }, [posts, searchQuery]);

  const filteredChannels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return channels;
    return channels.filter(
      (c) =>
        (c.name || '').toLowerCase().includes(q) ||
        (c.service || '').toLowerCase().includes(q)
    );
  }, [channels, searchQuery]);

  const handleGenerateAiShortcut = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = aiInput.trim();
    if (!text || aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    setAiOutput('');
    setAiVariations([]);
    setAiCopied(false);

    try {
      const res = await generateAiTextApi({
        task: aiTask,
        input: text,
      });
      if (!res.success) {
        setAiError(res.error || 'AI text service is unavailable right now.');
        return;
      }
      if (Array.isArray(res.variations) && res.variations.length > 0) {
        setAiVariations(res.variations);
        setAiOutput(res.variations.join('\n\n'));
      } else {
        setAiOutput(res.text || '');
      }
    } catch {
      setAiError('Could not reach the AI text service.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleCopyAiOutput = async () => {
    if (!aiOutput) return;
    try {
      await navigator.clipboard.writeText(aiOutput);
      setAiCopied(true);
      window.setTimeout(() => setAiCopied(false), 1800);
    } catch {
      // ignore clipboard failures in restricted iframes
    }
  };

  const sectionEnter = reduceMotion
    ? {}
    : {
        initial: { opacity: 0, y: 12 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.62, ease: [0.22, 1, 0.36, 1] as const },
      };

  const isBrandNewUser =
    !keyStatus.hasBufferKey && !keyStatus.hasGeminiKey && posts.length === 0;

  return (
    <div className="flex-1 h-full overflow-y-auto px-4 sm:px-7 py-5 sm:py-7 pb-28 md:pb-10 space-y-6">
      {/* Header Row */}
      <motion.div
        {...sectionEnter}
        className="flex flex-col lg:flex-row lg:items-end justify-between gap-4"
      >
        <div className="space-y-1">
          <p className="text-[12px] font-medium text-[var(--text-tertiary)]">
            {appName} ·{' '}
            {now.toLocaleDateString(undefined, {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
            })}
          </p>
          <h1 className="text-[28px] sm:text-[32px] apple-title text-[var(--text-primary)]">
            Welcome back, {currentUser.displayName}
          </h1>
          <p className="text-[13px] text-[var(--text-secondary)]">
            Today: {kpis.scheduledToday} scheduled · {kpis.publishedToday} published · Next open slot: {nextOpenTimeLabel}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          <LiquidGlassInput
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search posts or channels"
            isLight={isLight}
            liquidGlass={glassEnabled}
            leadingIcon={<Search className="w-3.5 h-3.5" />}
            containerClassName="w-full sm:w-56"
          />

          {/* Alerts Popover Trigger */}
          <div ref={alertsRef} className="relative">
            <button
              type="button"
              onClick={() => setIsAlertsOpen((v) => !v)}
              aria-label="Workspace alerts"
              className="relative w-10 h-10 rounded-[12px] border border-[var(--control-border)] bg-[var(--control-bg)] hover:bg-[var(--control-bg-hover)] text-[var(--text-primary)] flex items-center justify-center transition-colors duration-240 cursor-pointer backdrop-blur-xl"
            >
              <Bell className="w-[16px] h-[16px]" strokeWidth={1.8} />
              {alerts.length > 0 && (
                <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[var(--accent)]" />
              )}
            </button>

            {isAlertsOpen && (
              <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] z-50">
                <LiquidGlassSurface
                  material="liquid"
                  enabled={glassEnabled}
                  isLight={isLight}
                  elevated
                  className="p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                      Activity
                    </span>
                    <span className="text-[11px] text-[var(--text-tertiary)] tabular-nums">
                      {alerts.length} {alerts.length === 1 ? 'item' : 'items'}
                    </span>
                  </div>
                  {alerts.length === 0 ? (
                    <p className="text-[12.5px] text-[var(--text-secondary)] py-2">
                      Everything is healthy across your connected channels.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto no-scrollbar">
                      {alerts.map((al) => (
                        <div
                          key={al.id}
                          className="p-3 rounded-[12px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] flex items-start justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p
                              className={`text-[12.5px] font-medium leading-snug ${
                                al.severity === 'error'
                                  ? 'text-[var(--semantic-red)]'
                                  : al.severity === 'warn'
                                  ? 'text-[var(--semantic-amber)]'
                                  : 'text-[var(--text-primary)]'
                              }`}
                            >
                              {al.title}
                            </p>
                            <p className="text-[11.5px] text-[var(--text-secondary)] mt-0.5 leading-snug">
                              {al.detail}
                            </p>
                          </div>
                          {al.actionLabel && al.onAction && (
                            <LiquidGlassButton
                              size="sm"
                              variant="secondary"
                              isLight={isLight}
                              liquidGlass={glassEnabled}
                              onClick={al.onAction}
                            >
                              {al.actionLabel}
                            </LiquidGlassButton>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </LiquidGlassSurface>
              </div>
            )}
          </div>

          <LiquidGlassButton
            variant="secondary"
            size="md"
            isLight={isLight}
            liquidGlass={glassEnabled}
            icon={<Upload className="w-4 h-4" strokeWidth={2} />}
            onClick={onOpenUpload}
          >
            Upload
          </LiquidGlassButton>

          <LiquidGlassButton
            variant="accent"
            size="md"
            isLight={isLight}
            liquidGlass={glassEnabled}
            icon={<Plus className="w-4 h-4" strokeWidth={2} />}
            onClick={onOpenUpload}
          >
            Create Post
          </LiquidGlassButton>

          <button
            type="button"
            onClick={onOpenSettings}
            title="Account & Appearance Studio"
            aria-label="Open Account and Appearance Settings"
            className="h-10 px-2.5 rounded-[12px] border border-[var(--control-border)] bg-[var(--control-bg)] hover:bg-[var(--control-bg-hover)] text-[var(--text-primary)] flex items-center gap-2 transition-colors duration-240 cursor-pointer backdrop-blur-xl"
          >
            <span
              className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-semibold ${
                isLight ? 'bg-[#1d1d1f] text-white' : 'bg-white/90 text-[#0b0d12]'
              }`}
            >
              {(currentUser.displayName || 'U').charAt(0).toUpperCase()}
            </span>
          </button>
        </div>
      </motion.div>

      {/* Onboarding Prompts for Unconfigured Accounts */}
      {(isBrandNewUser || !keyStatus.hasBufferKey || !keyStatus.hasGeminiKey) && (
        <LiquidGlassSurface
          material="frosted"
          enabled={glassEnabled}
          isLight={isLight}
          className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
        >
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--text-primary)]">
              <KeyRound className="w-4 h-4 text-[var(--accent)] shrink-0" />
              <span>
                {isBrandNewUser
                  ? 'Finish setting up your studio workspace'
                  : !keyStatus.hasBufferKey
                  ? 'Connect Buffer to sync social accounts and analytics'
                  : 'Connect Gemini to enable automated video analysis'}
              </span>
            </div>
            <p className="text-[12.5px] text-[var(--text-secondary)]">
              API credentials are encrypted on the backend and scoped to your account.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {!keyStatus.hasBufferKey && (
              <LiquidGlassButton
                size="sm"
                variant="accent"
                isLight={isLight}
                liquidGlass={glassEnabled}
                onClick={() => onOpenKeyModal(1)}
              >
                Connect Buffer
              </LiquidGlassButton>
            )}
            {!keyStatus.hasGeminiKey && (
              <LiquidGlassButton
                size="sm"
                variant="secondary"
                isLight={isLight}
                liquidGlass={glassEnabled}
                onClick={() => onOpenKeyModal(2)}
              >
                Connect Gemini
              </LiquidGlassButton>
            )}
          </div>
        </LiquidGlassSurface>
      )}

      {/* 4 Frosted KPI Cards — layered glass depth */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <LiquidGlassSurface
          material="frosted"
          enabled={glassEnabled}
          isLight={isLight}
          className="p-5 hover:-translate-y-0.5 transition-transform duration-380"
        >
          <p className="text-[12px] font-medium text-[var(--text-secondary)]">
            Connected Accounts
          </p>
          <div className="mt-2.5 text-[32px] font-semibold tabular-nums tracking-[-0.03em] leading-none text-[var(--text-primary)]">
            {channels.length}
          </div>
          <p className="mt-2 text-[12px] text-[var(--text-tertiary)]">
            {keyStatus.hasBufferKey
              ? kpis.pausedChannels > 0
                ? `${kpis.pausedChannels} queue paused`
                : channels.length === 0
                ? 'No channels found in Buffer'
                : 'All queues active'
              : 'Buffer not connected'}
          </p>
        </LiquidGlassSurface>

        <LiquidGlassSurface
          material="frosted"
          enabled={glassEnabled}
          isLight={isLight}
          className="p-5 hover:-translate-y-0.5 transition-transform duration-380"
        >
          <p className="text-[12px] font-medium text-[var(--text-secondary)]">
            Scheduled Posts
          </p>
          <div className="mt-2.5 text-[32px] font-semibold tabular-nums tracking-[-0.03em] leading-none text-[var(--text-primary)]">
            {kpis.scheduledCount}
          </div>
          <p className="mt-2 text-[12px] text-[var(--text-tertiary)] truncate">
            {kpis.draftCount > 0 ? `${kpis.draftCount} draft${kpis.draftCount === 1 ? '' : 's'} · ` : ''}
            Next: {nextOpenTimeLabel}
          </p>
        </LiquidGlassSurface>

        <LiquidGlassSurface
          material="frosted"
          enabled={glassEnabled}
          isLight={isLight}
          className="p-5 hover:-translate-y-0.5 transition-transform duration-380"
        >
          <p className="text-[12px] font-medium text-[var(--text-secondary)]">
            Published This Month
          </p>
          <div className="mt-2.5 text-[32px] font-semibold tabular-nums tracking-[-0.03em] leading-none text-[var(--text-primary)]">
            {kpis.publishedThisMonth}
          </div>
          <p className="mt-2 text-[12px] text-[var(--text-tertiary)]">
            {kpis.failedCount > 0
              ? `${kpis.failedCount} failed post${kpis.failedCount === 1 ? '' : 's'}`
              : 'Verified sentAt timestamps'}
          </p>
        </LiquidGlassSurface>

        <LiquidGlassSurface
          material="frosted"
          enabled={glassEnabled}
          isLight={isLight}
          className="p-5 hover:-translate-y-0.5 transition-transform duration-380"
        >
          <p className="text-[12px] font-medium text-[var(--text-secondary)]">
            {kpis.primaryMetricLabel}
          </p>
          <div className="mt-2.5 text-[32px] font-semibold tabular-nums tracking-[-0.03em] leading-none text-[var(--text-primary)]">
            {loadingAnalytics ? (
              <LoadingSkeleton className="h-8 w-24" />
            ) : kpis.primaryMetric && typeof kpis.primaryMetric.value === 'number' ? (
              new Intl.NumberFormat().format(kpis.primaryMetric.value)
            ) : (
              '—'
            )}
          </div>
          <p className="mt-2 text-[12px] text-[var(--text-tertiary)]">
            {!keyStatus.hasBufferKey
              ? 'Connect Buffer to sync'
              : loadingAnalytics
              ? 'Loading from Buffer…'
              : kpis.primaryMetric
              ? `Last ${chartWindow === '7d' ? '7' : '30'} days`
              : 'No analytics returned'}
          </p>
        </LiquidGlassSurface>
      </div>

      {/* Main Content Row: Publishing Activity & Connected Platforms */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <LiquidGlassSurface
          material="frosted"
          enabled={glassEnabled}
          isLight={isLight}
          className="p-5 sm:p-6 xl:col-span-2"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
            <div>
              <h2 className="text-[15px] apple-section-title text-[var(--text-primary)]">
                Publishing Activity
              </h2>
              <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                Real scheduled and published posts by date
              </p>
            </div>
            <LiquidGlassSegmentedControl<'7d' | '30d'>
              value={chartWindow}
              onChange={setChartWindow}
              isLight={isLight}
              liquidGlass={glassEnabled}
              options={[
                { id: '7d', label: '7 Days' },
                { id: '30d', label: '30 Days' },
              ]}
            />
          </div>

          <div className="h-44 flex items-end gap-2 pt-2 pb-2 border-b border-[var(--divider-subtle)]">
            {!timelineBuckets.hasAnyActivity ? (
              <div className="w-full h-full flex flex-col items-center justify-center text-center gap-2 text-[13px] text-[var(--text-tertiary)]">
                <span>No scheduled or published posts in this window yet.</span>
                <LiquidGlassButton
                  size="sm"
                  variant="secondary"
                  isLight={isLight}
                  liquidGlass={glassEnabled}
                  onClick={onOpenUpload}
                >
                  Schedule Your First Post
                </LiquidGlassButton>
              </div>
            ) : (
              timelineBuckets.buckets.map((b) => {
                const total = b.scheduled + b.published;
                const pubPct = total > 0 ? Math.round((b.published / timelineBuckets.maxVal) * 100) : 0;
                const schPct = total > 0 ? Math.round((b.scheduled / timelineBuckets.maxVal) * 100) : 0;
                return (
                  <div
                    key={b.dateKey}
                    className="flex-1 flex flex-col items-center justify-end h-full gap-1.5 group"
                    title={`${b.label}: ${b.published} published, ${b.scheduled} scheduled`}
                  >
                    <div className="w-full max-w-[18px] flex-1 flex flex-col justify-end gap-[2px]">
                      {schPct > 0 && (
                        <div
                          style={{ height: `${Math.max(8, schPct)}%` }}
                          className="w-full rounded-[4px] bg-[var(--accent)] opacity-85 group-hover:opacity-100 transition-opacity duration-240"
                        />
                      )}
                      {pubPct > 0 && (
                        <div
                          style={{ height: `${Math.max(8, pubPct)}%` }}
                          className="w-full rounded-[4px] bg-[var(--semantic-green)] opacity-85 group-hover:opacity-100 transition-opacity duration-240"
                        />
                      )}
                      {total === 0 && (
                        <div className="w-full h-[2px] rounded-full bg-[var(--divider-subtle)]" />
                      )}
                    </div>
                    <span className="text-[10px] text-[var(--text-tertiary)] tabular-nums hidden sm:block truncate max-w-full">
                      {b.label.split(' ')[1]}
                    </span>
                  </div>
                );
              })
            )}
          </div>

          <div className="flex items-center justify-between pt-3.5 text-[12px]">
            <div className="flex items-center gap-4 text-[var(--text-secondary)]">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--semantic-green)]" />
                Published
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />
                Scheduled
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('analytics')}
              className="font-medium text-[var(--accent)] hover:underline flex items-center gap-0.5 cursor-pointer"
            >
              <span>Performance Overview</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </LiquidGlassSurface>

        {/* Connected Platform / Account Overview */}
        <LiquidGlassSurface
          material="frosted"
          enabled={glassEnabled}
          isLight={isLight}
          className="p-5 sm:p-6 flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-2 mb-5">
              <div>
                <h2 className="text-[15px] apple-section-title text-[var(--text-primary)]">
                  Platforms &amp; Accounts
                </h2>
                <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                  Posts tracked per connected channel
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('social')}
                className="text-[12px] font-medium text-[var(--accent)] hover:underline cursor-pointer shrink-0"
              >
                Manage
              </button>
            </div>

            {filteredChannels.length === 0 ? (
              <div className="py-8 text-center space-y-3">
                <p className="text-[13px] text-[var(--text-secondary)]">
                  {channels.length === 0
                    ? 'No social accounts connected yet.'
                    : 'No accounts match your search.'}
                </p>
                {channels.length === 0 && (
                  <LiquidGlassButton
                    size="sm"
                    variant="secondary"
                    isLight={isLight}
                    liquidGlass={glassEnabled}
                    onClick={() => onOpenKeyModal(1)}
                  >
                    Connect Buffer
                  </LiquidGlassButton>
                )}
              </div>
            ) : (
              <div className="space-y-3.5">
                {filteredChannels.slice(0, 5).map((ch) => {
                  const count = posts.filter(
                    (p) => p.channelId === ch.id || p.channelId === 'all'
                  ).length;
                  const ratio =
                    posts.length > 0 ? Math.min(100, Math.round((count / posts.length) * 100)) : 0;
                  return (
                    <div key={ch.id} className="space-y-1.5">
                      <div className="flex items-center justify-between text-[13px]">
                        <span className="flex items-center gap-2 min-w-0 font-medium text-[var(--text-primary)]">
                          <PlatformIcon service={ch.service} size={15} />
                          <span className="truncate">{ch.name}</span>
                        </span>
                        <span className="tabular-nums text-[12px] text-[var(--text-secondary)] shrink-0">
                          {count}
                        </span>
                      </div>
                      <div className="h-[4px] rounded-full bg-[var(--control-bg-active)] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[var(--accent)] transition-all duration-500"
                          style={{ width: `${count > 0 ? Math.max(6, ratio) : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pt-4 mt-5 border-t border-[var(--divider-subtle)] flex items-center justify-between text-[12px] text-[var(--text-tertiary)]">
            <span>{channels.length} connected</span>
            <button
              type="button"
              onClick={() => onNavigateTab('calendar')}
              className="font-medium text-[var(--text-primary)] hover:text-[var(--accent)] flex items-center gap-1 transition-colors cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Calendar</span>
            </button>
          </div>
        </LiquidGlassSurface>
      </div>

      {/* Upcoming Scheduled Posts & AI Writing Shortcuts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Upcoming Scheduled Posts */}
        <LiquidGlassSurface
          material="frosted"
          enabled={glassEnabled}
          isLight={isLight}
          className="p-5 sm:p-6 flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-[15px] apple-section-title text-[var(--text-primary)]">
                  Upcoming Scheduled Posts
                </h2>
                <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                  Next posts queued to publish
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('calendar')}
                className="text-[12px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
              >
                Open Calendar
              </button>
            </div>

            {upcomingPosts.length === 0 ? (
              <div className="py-9 text-center space-y-3">
                <Clock className="w-6 h-6 mx-auto text-[var(--text-tertiary)]" strokeWidth={1.6} />
                <p className="text-[13px] text-[var(--text-secondary)]">
                  Nothing queued yet. Schedule a video to fill your next open slot.
                </p>
                <LiquidGlassButton
                  size="sm"
                  variant="secondary"
                  isLight={isLight}
                  liquidGlass={glassEnabled}
                  onClick={onOpenUpload}
                >
                  Create Post
                </LiquidGlassButton>
              </div>
            ) : (
              <div className="divide-y divide-[var(--divider-subtle)]">
                {upcomingPosts.map((post) => (
                  <button
                    key={post.id}
                    type="button"
                    onClick={() => onEditPost(post)}
                    className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-[var(--control-bg)] px-2 -mx-2 rounded-[10px] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PlatformIcon service={post.service} size={16} />
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                          {post.title || 'Untitled Post'}
                        </p>
                        <p className="text-[11.5px] text-[var(--text-tertiary)] truncate">
                          {post.channelName}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11.5px] tabular-nums text-[var(--text-secondary)] shrink-0">
                      {post.dateKey}
                      {post.time ? ` · ${post.time}` : ''}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </LiquidGlassSurface>

        {/* AI Writing Shortcuts (Cloudflare Workers AI) + Content Ideas */}
        <LiquidGlassSurface
          material="frosted"
          enabled={glassEnabled}
          isLight={isLight}
          className="p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-[15px] apple-section-title text-[var(--text-primary)] flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.8} />
                <span>AI Writing Shortcuts</span>
              </h2>
              <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                Draft captions and hooks via Cloudflare Workers AI (no personal Gemini key needed)
              </p>
            </div>
          </div>

          <LiquidGlassSegmentedControl<AiTextTask>
            value={aiTask}
            onChange={setAiTask}
            isLight={isLight}
            liquidGlass={glassEnabled}
            options={[
              { id: 'caption', label: 'Caption' },
              { id: 'rewrite', label: 'Rewrite' },
              { id: 'variations', label: 'Variations' },
              { id: 'custom', label: 'Custom' },
            ]}
          />

          <form onSubmit={handleGenerateAiShortcut} className="space-y-2.5">
            <textarea
              rows={2}
              value={aiInput}
              onChange={(e) => setAiInput(e.target.value)}
              placeholder="Paste a rough caption, video topic, or choose an idea prompt below…"
              className="w-full rounded-[12px] border border-[var(--control-border)] bg-[var(--control-bg)] px-3.5 py-2.5 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] outline-none focus:border-[var(--accent-border)] focus:ring-2 focus:ring-[var(--accent-soft)] resize-none transition"
            />
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] text-[var(--text-tertiary)] flex items-center gap-1">
                <Lightbulb className="w-3 h-3" />
                Idea starter prompts
              </span>
              <LiquidGlassButton
                type="submit"
                size="sm"
                variant="accent"
                isLight={isLight}
                liquidGlass={glassEnabled}
                disabled={aiLoading || !aiInput.trim()}
              >
                {aiLoading ? 'Generating…' : 'Generate'}
              </LiquidGlassButton>
            </div>
          </form>

          {/* Content Idea Starter Prompts */}
          <div className="flex flex-wrap gap-1.5">
            {CONTENT_IDEA_TEMPLATES.map((idea) => (
              <button
                key={idea.id}
                type="button"
                onClick={() => {
                  setAiTask(idea.task);
                  setAiInput(idea.prompt);
                  setAiError(null);
                }}
                className="px-2.5 py-1.5 rounded-[9px] text-[11.5px] font-medium bg-[var(--control-bg)] hover:bg-[var(--control-bg-hover)] border border-[var(--divider-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
              >
                {idea.label}
              </button>
            ))}
          </div>

          {aiError && (
            <p role="alert" className="text-[12px] text-[var(--semantic-red)] bg-[var(--semantic-red-soft)] rounded-[10px] px-3 py-2">
              {aiError}
            </p>
          )}

          {aiOutput && (
            <div className="p-3.5 rounded-[12px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[var(--text-tertiary)]">
                  Cloudflare AI draft
                </span>
                <button
                  type="button"
                  onClick={handleCopyAiOutput}
                  className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
                >
                  {aiCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{aiCopied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              {aiVariations.length > 0 ? (
                <ul className="space-y-1.5 text-[12.5px] text-[var(--text-primary)] list-disc list-inside">
                  {aiVariations.map((v, idx) => (
                    <li key={idx}>{v}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-[12.5px] text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed">
                  {aiOutput}
                </p>
              )}
            </div>
          )}
        </LiquidGlassSurface>
      </div>

      {/* Recent Publishing Activity List */}
      <LiquidGlassSurface material="frosted" enabled={glassEnabled} isLight={isLight} className="p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-[15px] apple-section-title text-[var(--text-primary)]">
              Recent Publishing Activity
            </h2>
            <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
              Select a post to edit or inspect imported history
            </p>
          </div>
          <LiquidGlassButton
            variant="secondary"
            size="sm"
            isLight={isLight}
            liquidGlass={glassEnabled}
            icon={<FolderOpen className="w-3.5 h-3.5" />}
            onClick={() => onNavigateTab('library')}
          >
            Library
          </LiquidGlassButton>
        </div>

        {filteredRecentPosts.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <Video className="w-7 h-7 mx-auto text-[var(--text-tertiary)]" strokeWidth={1.6} />
            <p className="text-[13px] text-[var(--text-secondary)]">
              {searchQuery
                ? `No posts matched "${searchQuery}".`
                : 'No posts yet. Upload a video or sync published history from Buffer.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b border-[var(--divider-subtle)] text-[11.5px] font-medium text-[var(--text-tertiary)]">
                  <th className="pb-2.5 pr-4 font-medium">Title</th>
                  <th className="pb-2.5 pr-4 font-medium">Channel</th>
                  <th className="pb-2.5 pr-4 font-medium">Status</th>
                  <th className="pb-2.5 font-medium text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--divider-subtle)]">
                {filteredRecentPosts.map((post) => {
                  const st = (post.status || 'scheduled').toLowerCase();
                  const statusTone =
                    st === 'published' || st === 'sent'
                      ? 'text-[var(--semantic-green)]'
                      : st === 'failed'
                      ? 'text-[var(--semantic-red)]'
                      : st === 'draft'
                      ? 'text-[var(--semantic-amber)]'
                      : 'text-[var(--accent)]';
                  return (
                    <tr
                      key={post.id}
                      onClick={() => onEditPost(post)}
                      className="cursor-pointer transition-colors duration-200 hover:bg-[var(--control-bg)]"
                    >
                      <td className="py-3 pr-4 max-w-xs truncate font-medium text-[var(--text-primary)]">
                        {post.title || 'Untitled Post'}
                      </td>
                      <td className="py-3 pr-4">
                        <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                          <PlatformIcon service={post.service} size={14} />
                          <span className="truncate max-w-[140px]">{post.channelName}</span>
                        </span>
                      </td>
                      <td className="py-3 pr-4">
                        <span className={`text-[12px] font-medium ${statusTone}`}>
                          {post.isImported
                            ? 'Published · Imported'
                            : st.charAt(0).toUpperCase() + st.slice(1)}
                        </span>
                      </td>
                      <td className="py-3 tabular-nums text-[12px] text-[var(--text-secondary)] whitespace-nowrap text-right">
                        {post.dateKey}
                        {post.time ? ` · ${post.time}` : ''}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </LiquidGlassSurface>
    </div>
  );
};
