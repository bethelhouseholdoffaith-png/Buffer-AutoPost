import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Bell,
  Calendar,
  FolderOpen,
  Plus,
  Search,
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
      ? 'Impressions'
      : viewsMetric
      ? 'Video Views'
      : likesMetric
      ? 'Reactions'
      : 'Reach & Views';

    return {
      scheduledCount,
      publishedThisMonth,
      pausedChannels,
      primaryMetric,
      primaryMetricLabel,
    };
  }, [posts, channels, analytics, currentMonthPrefix]);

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
  }, [posts, keyStatus, rateLimit, kpis.scheduledCount, nextOpenTimeLabel, onNavigateTab, onOpenKeyModal]);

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

    const hasAnyActivity = buckets.some((b) => b.scheduled + b.published > 0);
    const maxVal = Math.max(1, ...buckets.map((b) => b.scheduled + b.published));
    return { buckets, maxVal, hasAnyActivity };
  }, [posts, chartWindow]);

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
    <div className="flex-1 h-full overflow-y-auto px-4 sm:px-7 py-5 sm:py-7 pb-28 md:pb-10 space-y-6">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-[12px] font-medium text-[var(--text-tertiary)]">
            {appName} ·{' '}
            {new Date().toLocaleDateString(undefined, {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
            })}
          </p>
          <h1 className="text-[28px] sm:text-[32px] apple-title text-[var(--text-primary)]">
            Welcome back, {currentUser.displayName}
          </h1>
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
              className="relative w-10 h-10 rounded-[12px] border border-[var(--control-border)] bg-[var(--control-bg)] hover:bg-[var(--control-bg-hover)] text-[var(--text-primary)] flex items-center justify-center transition-colors cursor-pointer backdrop-blur-xl"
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
            variant="accent"
            size="md"
            isLight={isLight}
            liquidGlass={glassEnabled}
            icon={<Plus className="w-4 h-4" strokeWidth={2} />}
            onClick={onOpenUpload}
          >
            New Post
          </LiquidGlassButton>

          <button
            type="button"
            onClick={onOpenSettings}
            title="Account & Appearance Studio"
            aria-label="Open Account and Appearance Settings"
            className="h-10 px-2.5 rounded-[12px] border border-[var(--control-border)] bg-[var(--control-bg)] hover:bg-[var(--control-bg-hover)] text-[var(--text-primary)] flex items-center gap-2 transition-colors cursor-pointer backdrop-blur-xl"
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
      </div>

      {/* 4 Frosted KPI Cards — layered glass depth */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <LiquidGlassSurface
          material="frosted"
          enabled={glassEnabled}
          isLight={isLight}
          className="p-5 hover:-translate-y-0.5 transition-transform duration-200"
        >
          <p className="text-[12px] font-medium text-[var(--text-secondary)]">
            Connected Channels
          </p>
          <div className="mt-2.5 text-[32px] font-semibold tabular-nums tracking-[-0.03em] leading-none text-[var(--text-primary)]">
            {channels.length}
          </div>
          <p className="mt-2 text-[12px] text-[var(--text-tertiary)]">
            {keyStatus.hasBufferKey
              ? kpis.pausedChannels > 0
                ? `${kpis.pausedChannels} queue paused`
                : 'All queues active'
              : 'Buffer not connected'}
          </p>
        </LiquidGlassSurface>

        <LiquidGlassSurface
          material="frosted"
          enabled={glassEnabled}
          isLight={isLight}
          className="p-5 hover:-translate-y-0.5 transition-transform duration-200"
        >
          <p className="text-[12px] font-medium text-[var(--text-secondary)]">
            Queued Upcoming
          </p>
          <div className="mt-2.5 text-[32px] font-semibold tabular-nums tracking-[-0.03em] leading-none text-[var(--text-primary)]">
            {kpis.scheduledCount}
          </div>
          <p className="mt-2 text-[12px] text-[var(--text-tertiary)] truncate">
            Next slot · {nextOpenTimeLabel}
          </p>
        </LiquidGlassSurface>

        <LiquidGlassSurface
          material="frosted"
          enabled={glassEnabled}
          isLight={isLight}
          className="p-5 hover:-translate-y-0.5 transition-transform duration-200"
        >
          <p className="text-[12px] font-medium text-[var(--text-secondary)]">
            Published This Month
          </p>
          <div className="mt-2.5 text-[32px] font-semibold tabular-nums tracking-[-0.03em] leading-none text-[var(--text-primary)]">
            {kpis.publishedThisMonth}
          </div>
          <p className="mt-2 text-[12px] text-[var(--text-tertiary)]">
            Verified sentAt timestamps
          </p>
        </LiquidGlassSurface>

        <LiquidGlassSurface
          material="frosted"
          enabled={glassEnabled}
          isLight={isLight}
          className="p-5 hover:-translate-y-0.5 transition-transform duration-200"
        >
          <p className="text-[12px] font-medium text-[var(--text-secondary)]">
            {kpis.primaryMetricLabel}
          </p>
          <div className="mt-2.5 text-[32px] font-semibold tabular-nums tracking-[-0.03em] leading-none text-[var(--text-primary)]">
            {loadingAnalytics
              ? '—'
              : kpis.primaryMetric && typeof kpis.primaryMetric.value === 'number'
              ? new Intl.NumberFormat().format(kpis.primaryMetric.value)
              : '—'}
          </div>
          <p className="mt-2 text-[12px] text-[var(--text-tertiary)]">
            {!keyStatus.hasBufferKey
              ? 'Connect Buffer to sync'
              : kpis.primaryMetric
              ? `Last ${chartWindow === '7d' ? '7' : '30'} days`
              : 'Unavailable via Buffer API'}
          </p>
        </LiquidGlassSurface>
      </div>

      {/* Main Content Row */}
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
                Scheduled and published posts by date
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
              <div className="w-full h-full flex items-center justify-center text-[13px] text-[var(--text-tertiary)]">
                No scheduled or published posts in this window.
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
                          className="w-full rounded-[4px] bg-[var(--accent)] opacity-85 group-hover:opacity-100 transition-opacity"
                        />
                      )}
                      {pubPct > 0 && (
                        <div
                          style={{ height: `${Math.max(8, pubPct)}%` }}
                          className="w-full rounded-[4px] bg-[var(--semantic-green)] opacity-85 group-hover:opacity-100 transition-opacity"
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
              <span>Analytics</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </LiquidGlassSurface>

        {/* Channel Distribution */}
        <LiquidGlassSurface
          material="frosted"
          enabled={glassEnabled}
          isLight={isLight}
          className="p-5 sm:p-6 flex flex-col justify-between"
        >
          <div>
            <div className="mb-5">
              <h2 className="text-[15px] apple-section-title text-[var(--text-primary)]">
                Channels
              </h2>
              <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                Posts tracked per connected platform
              </p>
            </div>

            {filteredChannels.length === 0 ? (
              <div className="py-8 text-center space-y-3">
                <p className="text-[13px] text-[var(--text-secondary)]">
                  {channels.length === 0
                    ? 'No channels connected yet.'
                    : 'No channels match your search.'}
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
                          className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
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
            <span>Lifetime totals unavailable</span>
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

      {/* Recent Posts List */}
      <LiquidGlassSurface material="frosted" enabled={glassEnabled} isLight={isLight} className="p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-[15px] apple-section-title text-[var(--text-primary)]">
              Recent Posts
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
                : 'No posts yet. Upload a video or sync history from Buffer.'}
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
                      className="cursor-pointer transition-colors hover:bg-[var(--control-bg)]"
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
