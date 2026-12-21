import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  FolderOpen,
  History,
  Plus,
  Search,
  Sparkles,
  Users,
  Video,
} from 'lucide-react';
import {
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
import { fetchBufferAnalytics } from '../services/studioApi';
import { StudioTab } from './MobileBottomNav';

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
  const { appearance, isLight } = useAppearance();
  const glassEnabled = appearance.enableLiquidGlass;

  const [searchQuery, setSearchQuery] = useState('');
  const [chartWindow, setChartWindow] = useState<'7d' | '30d'>('30d');
  const [isAlertsOpen, setIsAlertsOpen] = useState(false);
  const alertsRef = useRef<HTMLDivElement>(null);

  const [analytics, setAnalytics] = useState<BufferAnalyticsData | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);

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

  // Compute real studio KPIs
  const now = new Date();
  const currentMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  const kpis = useMemo(() => {
    const scheduledCount = posts.filter((p) => (p.status || 'scheduled') === 'scheduled').length;
    const publishedThisMonth = posts.filter((p) => {
      const st = (p.status || '').toLowerCase();
      return (st === 'published' || st === 'sent') && p.dateKey.startsWith(currentMonthPrefix);
    }).length;
    const pausedChannels = channels.filter((c) => c.isQueuePaused).length;

    const metrics = analytics?.metrics || [];
    const impressionsMetric = metrics.find((m) => m.type === 'impressions');
    const viewsMetric = metrics.find((m) => m.type === 'views' || m.type === 'viewers');
    const likesMetric = metrics.find((m) => m.type === 'likes' || m.type === 'reactions');

    const primaryMetric = impressionsMetric || viewsMetric || likesMetric || null;
    const primaryMetricLabel = impressionsMetric
      ? 'Impressions (Buffer)'
      : viewsMetric
      ? 'Video Views (Buffer)'
      : likesMetric
      ? 'Reactions (Buffer)'
      : 'Buffer Reach / Engagement';

    return {
      scheduledCount,
      publishedThisMonth,
      pausedChannels,
      primaryMetric,
      primaryMetricLabel,
    };
  }, [posts, channels, analytics, currentMonthPrefix]);

  // Real alerts/activity feed derived strictly from application state
  const alerts = useMemo(() => {
    const list: Array<{
      id: string;
      severity: 'warn' | 'error' | 'info';
      title: string;
      detail: string;
      actionLabel?: string;
      onAction?: () => void;
    }> = [];

    const failedPosts = posts.filter((p) => p.status === 'failed');
    if (failedPosts.length > 0) {
      list.push({
        id: 'failed-posts',
        severity: 'error',
        title: `${failedPosts.length} failed post${failedPosts.length === 1 ? '' : 's'}`,
        detail: failedPosts[0].title || 'Review failed dispatch in Content Library.',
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
        detail: 'Connect Gemini to unlock automated video inspection and title generation.',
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
        detail: `${rateLimit.remaining15m} of ${rateLimit.limit15m} requests left in the 15-min window.`,
      });
    }

    if (kpis.scheduledCount > 0) {
      list.push({
        id: 'upcoming-queue',
        severity: 'info',
        title: `${kpis.scheduledCount} queued video${kpis.scheduledCount === 1 ? '' : 's'}`,
        detail: `Next open publishing spot: ${nextOpenTimeLabel}`,
        actionLabel: 'Calendar',
        onAction: () => {
          setIsAlertsOpen(false);
          onNavigateTab('calendar');
        },
      });
    }

    return list;
  }, [posts, keyStatus, rateLimit, kpis.scheduledCount, nextOpenTimeLabel, onNavigateTab, onOpenKeyModal]);

  // Daily posting activity series from real posts across last 7d or 30d
  const timelineBuckets = useMemo(() => {
    const days = chartWindow === '7d' ? 7 : 14;
    const buckets: Array<{ dateKey: string; label: string; scheduled: number; published: number }> = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const dateKey = `${y}-${m}-${day}`;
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

    const maxVal = Math.max(
      1,
      ...buckets.map((b) => b.scheduled + b.published)
    );
    return { buckets, maxVal };
  }, [posts, chartWindow]);

  // Filter posts + channels by Home search bar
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

  return (
    <div className="flex-1 h-full overflow-y-auto px-4 sm:px-7 py-5 sm:py-7 pb-28 md:pb-10 space-y-6 select-none">
      {/* Top Floating Header Row: Greeting + Search + Alerts + Profile */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-sky-400">
            <span>{appName}</span>
            <span aria-hidden="true">·</span>
            <span>{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Welcome back, {currentUser.displayName}
          </h1>
          <p className={`text-xs ${isLight ? 'text-slate-600' : 'text-slate-300/80'}`}>
            Overview of your publishing pipeline, Buffer channel health, and current-month output.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
          <LiquidGlassInput
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search posts or channels..."
            isLight={isLight}
            liquidGlass={glassEnabled}
            leadingIcon={<Search className="w-3.5 h-3.5" />}
            containerClassName="w-full sm:w-64"
          />

          {/* Alerts Popover Trigger */}
          <div ref={alertsRef} className="relative">
            <button
              type="button"
              onClick={() => setIsAlertsOpen((v) => !v)}
              aria-label="Workspace alerts"
              className={`relative min-h-[40px] min-w-[40px] rounded-2xl border flex items-center justify-center transition cursor-pointer ${
                glassEnabled
                  ? isLight
                    ? 'bg-white/65 border-white/80 text-slate-800 hover:bg-white/90 backdrop-blur-xl'
                    : 'bg-white/[0.08] border-white/18 text-white hover:bg-white/[0.14] backdrop-blur-xl'
                  : isLight
                  ? 'bg-white border-neutral-300 text-neutral-800'
                  : 'bg-[#141720] border-[#262936] text-white'
              }`}
            >
              <Bell className="w-4 h-4" />
              {alerts.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-sky-400 text-slate-950 text-[10px] font-black flex items-center justify-center tabular-nums shadow">
                  {alerts.length}
                </span>
              )}
            </button>

            {isAlertsOpen && (
              <div className="absolute right-0 mt-2 w-80 z-50">
                <LiquidGlassSurface
                  enabled={glassEnabled}
                  isLight={isLight}
                  elevated
                  className="p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold">Activity & Alerts</span>
                    <span className="text-[10px] opacity-70 tabular-nums">
                      {alerts.length} item{alerts.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  {alerts.length === 0 ? (
                    <p className="text-xs opacity-70 py-2">
                      Everything looks healthy across your connected channels.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto">
                      {alerts.map((al) => (
                        <div
                          key={al.id}
                          className={`p-2.5 rounded-xl border flex items-start justify-between gap-2 text-xs ${
                            al.severity === 'error'
                              ? 'border-rose-400/35 bg-rose-500/10'
                              : al.severity === 'warn'
                              ? 'border-amber-400/35 bg-amber-500/10'
                              : isLight
                              ? 'border-slate-900/10 bg-white/60'
                              : 'border-white/12 bg-white/[0.05]'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="font-bold leading-snug">{al.title}</p>
                            <p className="text-[11px] opacity-75 mt-0.5 leading-snug">{al.detail}</p>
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
            variant="primary"
            size="md"
            isLight={isLight}
            liquidGlass={glassEnabled}
            icon={<Plus className="w-4 h-4" />}
            onClick={onOpenUpload}
          >
            New Post
          </LiquidGlassButton>

          {/* Profile Trigger */}
          <button
            type="button"
            onClick={onOpenSettings}
            title="Account & Appearance Studio"
            className={`min-h-[40px] px-3 rounded-2xl border flex items-center gap-2 transition cursor-pointer ${
              glassEnabled
                ? isLight
                  ? 'bg-white/65 border-white/80 text-slate-900 hover:bg-white/90 backdrop-blur-xl'
                  : 'bg-white/[0.08] border-white/18 text-white hover:bg-white/[0.14] backdrop-blur-xl'
                : isLight
                ? 'bg-white border-neutral-300 text-neutral-900'
                : 'bg-[#141720] border-[#262936] text-white'
            }`}
          >
            <span
              className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-black ${
                isLight ? 'bg-slate-900 text-white' : 'bg-white text-slate-950'
              }`}
            >
              {(currentUser.displayName || 'U').charAt(0).toUpperCase()}
            </span>
            <span className="hidden sm:inline text-xs font-bold max-w-[110px] truncate">
              {currentUser.displayName}
            </span>
          </button>
        </div>
      </div>

      {/* 4 Floating Liquid Glass KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <LiquidGlassSurface enabled={glassEnabled} isLight={isLight} className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider opacity-70">
              Connected Channels
            </span>
            <Users className="w-4 h-4 text-sky-400" />
          </div>
          <div className="mt-3 text-3xl font-extrabold tabular-nums tracking-tight">
            {channels.length}
          </div>
          <p className="mt-1.5 text-[11px] opacity-75">
            {keyStatus.hasBufferKey
              ? kpis.pausedChannels > 0
                ? `${kpis.pausedChannels} queue paused in Buffer`
                : 'All queues active'
              : 'Buffer key not connected'}
          </p>
        </LiquidGlassSurface>

        <LiquidGlassSurface enabled={glassEnabled} isLight={isLight} className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider opacity-70">
              Queued Upcoming
            </span>
            <Clock className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="mt-3 text-3xl font-extrabold tabular-nums tracking-tight">
            {kpis.scheduledCount}
          </div>
          <p className="mt-1.5 text-[11px] opacity-75 truncate">
            Next open slot: {nextOpenTimeLabel}
          </p>
        </LiquidGlassSurface>

        <LiquidGlassSurface enabled={glassEnabled} isLight={isLight} className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider opacity-70">
              Published This Month
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="mt-3 text-3xl font-extrabold tabular-nums tracking-tight">
            {kpis.publishedThisMonth}
          </div>
          <p className="mt-1.5 text-[11px] opacity-75">
            Verified via Buffer sentAt timestamps
          </p>
        </LiquidGlassSurface>

        <LiquidGlassSurface enabled={glassEnabled} isLight={isLight} className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider opacity-70">
              {kpis.primaryMetricLabel}
            </span>
            <BarChart3 className="w-4 h-4 text-amber-400" />
          </div>
          <div className="mt-3 text-3xl font-extrabold tabular-nums tracking-tight">
            {loadingAnalytics
              ? '...'
              : kpis.primaryMetric && typeof kpis.primaryMetric.value === 'number'
              ? new Intl.NumberFormat().format(kpis.primaryMetric.value)
              : '--'}
          </div>
          <p className="mt-1.5 text-[11px] opacity-75">
            {!keyStatus.hasBufferKey
              ? 'Connect Buffer to sync metrics'
              : kpis.primaryMetric
              ? `Synced from Buffer (${chartWindow.toUpperCase()})`
              : 'Unavailable for current channels via Buffer API'}
          </p>
        </LiquidGlassSurface>
      </div>

      {/* Main Content Row: Primary Timeline Chart + Secondary Channel Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <LiquidGlassSurface enabled={glassEnabled} isLight={isLight} className="p-5 sm:p-6 xl:col-span-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="text-sm font-extrabold tracking-tight">
                Publishing & Queue Activity
              </h2>
              <p className="text-[11px] opacity-75 mt-0.5">
                Real scheduled and published posts distributed by date.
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

          <div className="h-48 flex items-end gap-2 pt-4 pb-2 border-b border-white/10">
            {timelineBuckets.buckets.map((b) => {
              const total = b.scheduled + b.published;
              const pubPct = total > 0 ? Math.round((b.published / timelineBuckets.maxVal) * 100) : 0;
              const schPct = total > 0 ? Math.round((b.scheduled / timelineBuckets.maxVal) * 100) : 0;
              return (
                <div
                  key={b.dateKey}
                  className="flex-1 flex flex-col items-center justify-end h-full gap-1.5 group"
                  title={`${b.label}: ${b.published} published, ${b.scheduled} scheduled`}
                >
                  <div className="w-full max-w-[20px] flex-1 flex flex-col justify-end gap-0.5">
                    {schPct > 0 && (
                      <div
                        style={{ height: `${Math.max(8, schPct)}%` }}
                        className="w-full rounded-t-md bg-sky-400/85 group-hover:bg-sky-300 transition-all"
                      />
                    )}
                    {pubPct > 0 && (
                      <div
                        style={{ height: `${Math.max(8, pubPct)}%` }}
                        className="w-full rounded-t-md bg-emerald-400/85 group-hover:bg-emerald-300 transition-all"
                      />
                    )}
                    {total === 0 && (
                      <div className="w-full h-1.5 rounded-full bg-white/10" />
                    )}
                  </div>
                  <span className="text-[9px] opacity-60 tabular-nums hidden sm:block truncate max-w-full">
                    {b.label.split(' ')[1]}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between pt-3 text-[11px] opacity-75">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                Published
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-sky-400" />
                Scheduled
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('analytics')}
              className="font-bold text-sky-400 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>Full Analytics</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </LiquidGlassSurface>

        {/* Secondary Channel Output Breakdown */}
        <LiquidGlassSurface enabled={glassEnabled} isLight={isLight} className="p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-extrabold tracking-tight">Channel Distribution</h2>
                <p className="text-[11px] opacity-75 mt-0.5">
                  Posts tracked per connected platform
                </p>
              </div>
              <Sparkles className="w-4 h-4 text-amber-400" />
            </div>

            {filteredChannels.length === 0 ? (
              <div className="py-8 text-center space-y-3">
                <p className="text-xs opacity-70">
                  {channels.length === 0
                    ? 'No channels connected yet.'
                    : 'No channels match your search filter.'}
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
              <div className="space-y-3">
                {filteredChannels.slice(0, 5).map((ch) => {
                  const count = posts.filter(
                    (p) => p.channelId === ch.id || p.channelId === 'all'
                  ).length;
                  const ratio = posts.length > 0 ? Math.min(100, Math.round((count / posts.length) * 100)) : 0;
                  return (
                    <div key={ch.id} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-2 min-w-0 font-semibold">
                          <PlatformIcon service={ch.service} size={14} />
                          <span className="truncate">{ch.name}</span>
                        </span>
                        <span className="tabular-nums font-bold opacity-85 shrink-0">
                          {count} post{count === 1 ? '' : 's'}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-300"
                          style={{ width: `${Math.max(4, ratio)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pt-4 mt-4 border-t border-white/10 flex items-center justify-between text-[11px] opacity-75">
            <span>Lifetime followers: Unavailable via Buffer API</span>
            <button
              type="button"
              onClick={() => onNavigateTab('calendar')}
              className="font-bold hover:underline flex items-center gap-1 cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Calendar</span>
            </button>
          </div>
        </LiquidGlassSurface>
      </div>

      {/* Recent Posts Table */}
      <LiquidGlassSurface enabled={glassEnabled} isLight={isLight} className="p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-sm font-extrabold tracking-tight">Recent Studio & Buffer Posts</h2>
            <p className="text-[11px] opacity-75 mt-0.5">
              Click any item to edit scheduled posts or inspect imported published posts.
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
            Open Library
          </LiquidGlassButton>
        </div>

        {filteredRecentPosts.length === 0 ? (
          <div className="py-10 text-center space-y-3">
            <Video className="w-8 h-8 mx-auto opacity-45" />
            <p className="text-xs opacity-75">
              {searchQuery
                ? `No posts matched "${searchQuery}".`
                : 'No posts yet. Upload a video or connect Buffer to import this month’s history.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className={`border-b text-[11px] font-bold opacity-65 ${isLight ? 'border-slate-900/10' : 'border-white/10'}`}>
                  <th className="pb-2.5 pr-4">Title / Caption</th>
                  <th className="pb-2.5 pr-4">Channel</th>
                  <th className="pb-2.5 pr-4">Status</th>
                  <th className="pb-2.5">Date & Time</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isLight ? 'divide-slate-900/10' : 'divide-white/10'}`}>
                {filteredRecentPosts.map((post) => {
                  const st = (post.status || 'scheduled').toLowerCase();
                  return (
                    <tr
                      key={post.id}
                      onClick={() => onEditPost(post)}
                      className={`cursor-pointer transition-colors ${
                        isLight ? 'hover:bg-slate-900/[0.04]' : 'hover:bg-white/[0.05]'
                      }`}
                    >
                      <td className="py-3 pr-4 max-w-xs truncate font-semibold">
                        {post.title || 'Untitled Post'}
                      </td>
                      <td className="py-3 pr-4">
                        <span className="inline-flex items-center gap-1.5 opacity-90">
                          <PlatformIcon service={post.service} size={14} />
                          <span className="truncate max-w-[140px]">{post.channelName}</span>
                        </span>
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            st === 'published' || st === 'sent'
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
                              : st === 'failed'
                              ? 'bg-rose-500/15 text-rose-300 border-rose-400/30'
                              : st === 'draft'
                              ? 'bg-amber-500/15 text-amber-300 border-amber-400/30'
                              : 'bg-sky-500/15 text-sky-300 border-sky-400/30'
                          }`}
                        >
                          {post.isImported ? (
                            <>
                              <History className="w-2.5 h-2.5" />
                              <span>Published · Imported</span>
                            </>
                          ) : st === 'failed' ? (
                            <>
                              <AlertTriangle className="w-2.5 h-2.5" />
                              <span>Failed</span>
                            </>
                          ) : (
                            <span className="capitalize">{st}</span>
                          )}
                        </span>
                      </td>
                      <td className="py-3 tabular-nums opacity-80 whitespace-nowrap">
                        {post.dateKey} {post.time ? `· ${post.time}` : ''}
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
