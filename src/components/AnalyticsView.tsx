import React, { useState, useEffect, useMemo } from 'react';
import {
  RefreshCw,
  AlertCircle,
  HelpCircle,
  ArrowUpRight,
  ShieldAlert,
  Info,
} from 'lucide-react';
import { BufferChannel, KeyStatus } from '../types';
import { ScheduledPostItem } from './CalendarGrid';
import { fetchBufferAnalytics } from '../services/studioApi';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { LiquidGlassButton } from './LiquidGlassButton';
import {
  LiquidGlassDropdown,
  LiquidGlassSegmentedControl,
} from './LiquidGlassPrimitives';
import { PlatformIcon } from './PlatformIcon';

export type DateRangePreset = '7d' | '30d' | '90d' | 'ytd';

interface AnalyticsViewProps {
  channels: BufferChannel[];
  posts?: ScheduledPostItem[];
  keyStatus: KeyStatus;
  theme?: 'black' | 'charcoal' | 'light';
  liquidGlass?: boolean;
  onOpenKeyModal: (step?: 1 | 2) => void;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  channels,
  posts: studioPosts = [],
  keyStatus,
  theme = 'black',
  liquidGlass = true,
  onOpenKeyModal,
}) => {
  const isLight = theme === 'light';

  const [dateRange, setDateRange] = useState<DateRangePreset>('30d');
  const [selectedChannelId, setSelectedChannelId] = useState<string>('all');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [metricsData, setMetricsData] = useState<any[]>([]);
  const [postsData, setPostsData] = useState<any[]>([]);
  const [metricsUpdatedAt, setMetricsUpdatedAt] = useState<string | null>(null);
  const [isDisconnected, setIsDisconnected] = useState<boolean>(!keyStatus.hasBufferKey);
  const [activeTooltip, setActiveTooltip] = useState<string | null>(null);

  const { startDate, endDate, startMs, endMs, rangeLabel } = useMemo(() => {
    const end = new Date();
    let start = new Date();
    let label = 'Last 30 Days';

    if (dateRange === '7d') {
      start.setDate(end.getDate() - 7);
      label = 'Last 7 Days';
    } else if (dateRange === '30d') {
      start.setDate(end.getDate() - 30);
      label = 'Last 30 Days';
    } else if (dateRange === '90d') {
      start.setDate(end.getDate() - 90);
      label = 'Last 90 Days';
    } else if (dateRange === 'ytd') {
      start = new Date(end.getFullYear(), 0, 1);
      label = 'Year to Date';
    }

    return {
      startDate: start.toISOString(),
      endDate: end.toISOString(),
      startMs: start.getTime(),
      endMs: end.getTime(),
      rangeLabel: label,
    };
  }, [dateRange]);

  const loadAnalytics = async () => {
    if (!keyStatus.hasBufferKey) {
      setIsDisconnected(true);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const channelIds =
        selectedChannelId !== 'all' ? [selectedChannelId] : undefined;
      const resp = await fetchBufferAnalytics({
        startDate,
        endDate,
        channelIds,
      });

      if (resp.disconnected) {
        setIsDisconnected(true);
      } else if (resp.error) {
        setError(resp.error);
      } else {
        setIsDisconnected(false);
        setMetricsData(resp.metrics || []);
        setPostsData(resp.posts || []);
        if (resp.metricsUpdatedAt) setMetricsUpdatedAt(resp.metricsUpdatedAt);
      }
    } catch (err: any) {
      setError(err?.message || 'Could not load analytics from Buffer.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics();
  }, [dateRange, selectedChannelId, keyStatus.hasBufferKey]);

  const metricsMap = useMemo(() => {
    const map = new Map<string, { value: number; unit?: string; description?: string; name: string }>();
    for (const m of metricsData) {
      if (m && m.type) {
        map.set(m.type, m);
      }
    }
    return map;
  }, [metricsData]);

  const metricCards = useMemo(() => {
    return [
      {
        id: 'impressions',
        title: 'Impressions',
        data: metricsMap.get('impressions'),
        description: 'Times your content was displayed on screen.',
        supportNotes: 'Instagram, Facebook, LinkedIn, X.',
      },
      {
        id: 'reach',
        title: 'Reach',
        data: metricsMap.get('reach'),
        description: 'Unique accounts that viewed your posts.',
        supportNotes: 'Instagram, Facebook, LinkedIn.',
      },
      {
        id: 'views',
        title: 'Video Views',
        data: metricsMap.get('views') || metricsMap.get('viewers'),
        description: 'Total video playbacks recorded.',
        supportNotes: 'YouTube, TikTok, Instagram Reels.',
      },
      {
        id: 'likes',
        title: 'Likes & Reactions',
        data: metricsMap.get('likes') || metricsMap.get('reactions'),
        description: 'Total likes, hearts, and reactions received.',
        supportNotes: 'Supported across active channels.',
      },
      {
        id: 'comments',
        title: 'Comments',
        data: metricsMap.get('comments'),
        description: 'Conversations and comments on your posts.',
        supportNotes: 'Supported across social networks.',
      },
      {
        id: 'shares',
        title: 'Shares & Reposts',
        data: metricsMap.get('shares') || metricsMap.get('reposts'),
        description: 'Times content was shared or reposted.',
        supportNotes: 'X, LinkedIn, Facebook, TikTok.',
      },
      {
        id: 'engagementRate',
        title: 'Engagement Rate',
        data: metricsMap.get('engagementRate'),
        isPercent: true,
        description: 'Interactions divided by impressions or reach.',
        supportNotes: 'Calculated directly by Buffer when available.',
      },
      {
        id: 'follows',
        title: 'Net New Follows',
        data: metricsMap.get('follows'),
        description: 'Followers attributed directly to published posts.',
        supportNotes: 'Lifetime totals are not exposed via Buffer API.',
      },
    ];
  }, [metricsMap]);

  // Real daily activity aggregated strictly from returned Buffer posts (and studio posts matching window).
  // Zero fabricated numbers or procedural bars.
  const trendData = useMemo(() => {
    const bucketCount = 14;
    const spanMs = Math.max(1, endMs - startMs);
    const stepMs = spanMs / bucketCount;

    const buckets = Array.from({ length: bucketCount }, (_, i) => {
      const bStart = startMs + i * stepMs;
      const d = new Date(bStart);
      return {
        label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        posts: 0,
        interactions: 0,
      };
    });

    let hasAnyInteractionData = false;
    let totalPostsInBuckets = 0;

    if (postsData.length > 0) {
      for (const p of postsData) {
        const tsRaw = p.sentAt || p.dueAt;
        if (!tsRaw) continue;
        const ts = new Date(tsRaw).getTime();
        if (Number.isNaN(ts) || ts < startMs || ts > endMs) continue;
        const idx = Math.min(bucketCount - 1, Math.max(0, Math.floor((ts - startMs) / stepMs)));
        buckets[idx].posts += 1;
        totalPostsInBuckets += 1;

        const pm = Array.isArray(p.metrics) ? p.metrics : [];
        const likes = pm.find((m: any) => m.type === 'likes' || m.type === 'reactions')?.value;
        const comments = pm.find((m: any) => m.type === 'comments')?.value;
        const shares = pm.find((m: any) => m.type === 'shares' || m.type === 'reposts')?.value;
        const sum =
          (typeof likes === 'number' ? likes : 0) +
          (typeof comments === 'number' ? comments : 0) +
          (typeof shares === 'number' ? shares : 0);
        if (
          typeof likes === 'number' ||
          typeof comments === 'number' ||
          typeof shares === 'number'
        ) {
          hasAnyInteractionData = true;
          buckets[idx].interactions += sum;
        }
      }
    } else if (studioPosts.length > 0) {
      for (const p of studioPosts) {
        if (
          selectedChannelId !== 'all' &&
          p.channelId !== selectedChannelId &&
          p.channelId !== 'all'
        ) {
          continue;
        }
        const ts = p.publishedAt || new Date(p.dateKey).getTime();
        if (Number.isNaN(ts) || ts < startMs || ts > endMs) continue;
        const idx = Math.min(bucketCount - 1, Math.max(0, Math.floor((ts - startMs) / stepMs)));
        buckets[idx].posts += 1;
        totalPostsInBuckets += 1;
      }
    }

    const maxPosts = Math.max(1, ...buckets.map((b) => b.posts));
    const maxInteractions = Math.max(1, ...buckets.map((b) => b.interactions));

    return {
      buckets,
      totalPostsInBuckets,
      hasAnyInteractionData,
      maxPosts,
      maxInteractions,
    };
  }, [postsData, studioPosts, selectedChannelId, startMs, endMs]);

  const formatValue = (val: number | undefined, isPercent = false): string => {
    if (typeof val !== 'number') return '—';
    if (isPercent) return `${(val > 1 ? val : val * 100).toFixed(1)}%`;
    return new Intl.NumberFormat().format(val);
  };

  const platformBreakdown = useMemo(() => {
    const byService = new Map<
      string,
      {
        service: string;
        channelsCount: number;
        postsCount: number;
        impressions: number | null;
        interactions: number | null;
      }
    >();

    for (const ch of channels) {
      if (selectedChannelId !== 'all' && ch.id !== selectedChannelId) continue;
      const key = (ch.service || 'other').toLowerCase();
      const entry = byService.get(key) || {
        service: key,
        channelsCount: 0,
        postsCount: 0,
        impressions: null,
        interactions: null,
      };
      entry.channelsCount += 1;
      byService.set(key, entry);
    }

    for (const p of postsData) {
      const key = String(p.channelService || 'other').toLowerCase();
      const entry = byService.get(key) || {
        service: key,
        channelsCount: 0,
        postsCount: 0,
        impressions: null,
        interactions: null,
      };
      entry.postsCount += 1;
      const pm = Array.isArray(p.metrics) ? p.metrics : [];
      const imp = pm.find((m: any) => m.type === 'impressions')?.value;
      const likes = pm.find((m: any) => m.type === 'likes' || m.type === 'reactions')?.value;
      const comments = pm.find((m: any) => m.type === 'comments')?.value;
      const shares = pm.find((m: any) => m.type === 'shares' || m.type === 'reposts')?.value;
      if (typeof imp === 'number') {
        entry.impressions = (entry.impressions ?? 0) + imp;
      }
      if (
        typeof likes === 'number' ||
        typeof comments === 'number' ||
        typeof shares === 'number'
      ) {
        const sum =
          (typeof likes === 'number' ? likes : 0) +
          (typeof comments === 'number' ? comments : 0) +
          (typeof shares === 'number' ? shares : 0);
        entry.interactions = (entry.interactions ?? 0) + sum;
      }
      byService.set(key, entry);
    }

    return Array.from(byService.values()).sort((a, b) => b.postsCount - a.postsCount);
  }, [channels, postsData, selectedChannelId]);

  const channelOptions = useMemo(
    () => [
      { value: 'all', label: 'All Channels' },
      ...channels.map((ch) => ({
        value: ch.id,
        label: ch.name,
        subtitle: ch.service,
      })),
    ],
    [channels]
  );

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden pb-24 md:pb-0">
      {/* Header Toolbar */}
      <div className="px-4 sm:px-7 py-5 border-b border-[var(--divider-subtle)] shrink-0">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-[26px] sm:text-[28px] apple-title text-[var(--text-primary)]">
              Analytics
            </h1>
            <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">
              Verified Buffer API metrics. Unavailable fields are clearly marked.
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <LiquidGlassDropdown
              options={channelOptions}
              value={selectedChannelId}
              onChange={setSelectedChannelId}
              isLight={isLight}
              liquidGlass={liquidGlass}
              className="w-44"
            />

            <LiquidGlassSegmentedControl<DateRangePreset>
              value={dateRange}
              onChange={setDateRange}
              isLight={isLight}
              liquidGlass={liquidGlass}
              options={[
                { id: '7d', label: '7D' },
                { id: '30d', label: '30D' },
                { id: '90d', label: '90D' },
                { id: 'ytd', label: 'YTD' },
              ]}
            />

            <button
              type="button"
              onClick={loadAnalytics}
              disabled={isLoading}
              title="Refresh Analytics"
              aria-label="Refresh Analytics"
              className="w-9 h-9 rounded-[10px] border border-[var(--control-border)] bg-[var(--control-bg)] hover:bg-[var(--control-bg-hover)] text-[var(--text-primary)] flex items-center justify-center transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-7 py-6 space-y-6 pb-28 md:pb-10">
        {isDisconnected ? (
          <LiquidGlassSurface
            material="frosted"
            enabled={liquidGlass}
            isLight={isLight}
            className="p-8 text-center space-y-4 max-w-md mx-auto my-12"
          >
            <div className="w-12 h-12 rounded-[14px] bg-[var(--semantic-amber-soft)] flex items-center justify-center text-[var(--semantic-amber)] mx-auto">
              <ShieldAlert className="w-6 h-6" strokeWidth={1.75} />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                Connect Buffer for Analytics
              </h2>
              <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                Connect your Buffer API key to sync verified impressions, reach, video views, and post interactions.
              </p>
            </div>
            <LiquidGlassButton
              variant="accent"
              size="md"
              isLight={isLight}
              liquidGlass={liquidGlass}
              onClick={() => onOpenKeyModal(1)}
              icon={<ArrowUpRight className="w-4 h-4" />}
            >
              Connect Buffer
            </LiquidGlassButton>
          </LiquidGlassSurface>
        ) : error ? (
          <LiquidGlassSurface
            material="frosted"
            enabled={liquidGlass}
            isLight={isLight}
            className="p-5 flex items-center justify-between gap-4"
          >
            <div className="flex items-center gap-2.5 text-[13px] text-[var(--semantic-red)]">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
            <LiquidGlassButton
              variant="secondary"
              size="sm"
              isLight={isLight}
              liquidGlass={liquidGlass}
              onClick={loadAnalytics}
            >
              Retry
            </LiquidGlassButton>
          </LiquidGlassSurface>
        ) : (
          <>
            {/* Calm Policy Strip */}
            <LiquidGlassSurface
              material="translucent"
              enabled={liquidGlass}
              isLight={isLight}
              className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[12.5px]"
              style={{ borderRadius: '14px' }}
            >
              <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                <Info className="w-4 h-4 text-[var(--accent)] shrink-0" />
                <span>
                  Showing verified metrics for{' '}
                  <strong className="font-medium text-[var(--text-primary)]">{rangeLabel}</strong>.
                  Unavailable fields are distinct from zero.
                </span>
              </div>
              {metricsUpdatedAt && (
                <span className="text-[11.5px] text-[var(--text-tertiary)] tabular-nums shrink-0">
                  Updated {new Date(metricsUpdatedAt).toLocaleTimeString()}
                </span>
              )}
            </LiquidGlassSurface>

            {/* Metric Summary Grid */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {metricCards.map((card) => {
                const isAvailable = Boolean(card.data);
                const hasValue = typeof card.data?.value === 'number';
                const isZero = hasValue && card.data?.value === 0;

                return (
                  <LiquidGlassSurface
                    key={card.id}
                    material="frosted"
                    enabled={liquidGlass}
                    isLight={isLight}
                    className="p-5 flex flex-col justify-between space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-medium text-[var(--text-secondary)] truncate">
                        {card.title}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveTooltip(activeTooltip === card.id ? null : card.id)
                        }
                        title={card.description}
                        aria-label={`About ${card.title}`}
                        className="text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer shrink-0"
                      >
                        <HelpCircle className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div>
                      {isLoading ? (
                        <div className="h-8 w-20 rounded-[8px] bg-[var(--control-bg-active)] animate-pulse" />
                      ) : isAvailable && hasValue ? (
                        <div className="space-y-1">
                          <p className="text-[28px] font-semibold tabular-nums tracking-[-0.03em] leading-none text-[var(--text-primary)]">
                            {formatValue(card.data?.value, card.isPercent)}
                          </p>
                          <p
                            className={`text-[11.5px] ${
                              isZero
                                ? 'text-[var(--text-tertiary)]'
                                : 'text-[var(--semantic-green)]'
                            }`}
                          >
                            {isZero ? 'Zero recorded' : 'Verified'}
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <p className="text-[24px] font-medium leading-none text-[var(--text-tertiary)]">
                            —
                          </p>
                          <p className="text-[11.5px] text-[var(--text-tertiary)]">
                            Unavailable
                          </p>
                        </div>
                      )}
                    </div>

                    {activeTooltip === card.id && (
                      <div className="pt-2.5 border-t border-[var(--divider-subtle)] text-[11.5px] text-[var(--text-secondary)] space-y-1">
                        <p>{card.description}</p>
                        <p className="text-[var(--text-tertiary)]">{card.supportNotes}</p>
                      </div>
                    )}
                  </LiquidGlassSurface>
                );
              })}
            </div>

            {/* Real Trend Overview Chart (Zero Fake Procedural Data) */}
            <LiquidGlassSurface
              material="frosted"
              enabled={liquidGlass}
              isLight={isLight}
              className="p-5 sm:p-6 space-y-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-[15px] apple-section-title text-[var(--text-primary)]">
                    Activity Trend ({rangeLabel})
                  </h3>
                  <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                    {trendData.hasAnyInteractionData
                      ? 'Posts dispatched and interactions aggregated from Buffer data'
                      : 'Posts recorded across this period (per-post interaction metrics unavailable)'}
                  </p>
                </div>
                <div className="flex items-center gap-4 text-[12px] text-[var(--text-secondary)]">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />
                    Posts
                  </span>
                  {trendData.hasAnyInteractionData && (
                    <span className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[var(--semantic-green)]" />
                      Interactions
                    </span>
                  )}
                </div>
              </div>

              <div className="h-44 w-full flex items-end gap-2 pt-4 pb-2 border-b border-[var(--divider-subtle)]">
                {isLoading ? (
                  <div className="w-full h-full flex items-center justify-center text-[13px] text-[var(--text-tertiary)]">
                    Loading metrics from Buffer…
                  </div>
                ) : trendData.totalPostsInBuckets === 0 ? (
                  <div className="w-full h-full flex items-center justify-center text-[13px] text-[var(--text-tertiary)] text-center px-4">
                    No post activity recorded in this date window. Publish posts or select a longer range.
                  </div>
                ) : (
                  trendData.buckets.map((bucket, idx) => {
                    const postPct =
                      bucket.posts > 0
                        ? Math.max(10, Math.round((bucket.posts / trendData.maxPosts) * 100))
                        : 0;
                    const intPct =
                      bucket.interactions > 0
                        ? Math.max(
                            10,
                            Math.round((bucket.interactions / trendData.maxInteractions) * 100)
                          )
                        : 0;
                    return (
                      <div
                        key={idx}
                        title={`${bucket.label}: ${bucket.posts} post${
                          bucket.posts === 1 ? '' : 's'
                        }${
                          trendData.hasAnyInteractionData
                            ? `, ${bucket.interactions} interactions`
                            : ''
                        }`}
                        className="flex-1 flex flex-col justify-end items-center h-full group"
                      >
                        <div className="w-full max-w-[18px] flex items-end justify-center gap-[3px] h-full">
                          {postPct > 0 ? (
                            <div
                              style={{ height: `${postPct}%` }}
                              className={`${
                                trendData.hasAnyInteractionData ? 'w-2' : 'w-3'
                              } rounded-[4px] bg-[var(--accent)] opacity-85 group-hover:opacity-100 transition-opacity`}
                            />
                          ) : (
                            <div className="w-2 h-[2px] rounded-full bg-[var(--divider-subtle)]" />
                          )}
                          {trendData.hasAnyInteractionData && intPct > 0 && (
                            <div
                              style={{ height: `${intPct}%` }}
                              className="w-2 rounded-[4px] bg-[var(--semantic-green)] opacity-85 group-hover:opacity-100 transition-opacity"
                            />
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="flex justify-between items-center text-[11px] text-[var(--text-tertiary)] tabular-nums">
                <span>{trendData.buckets[0]?.label || rangeLabel}</span>
                <span>
                  Peak: {trendData.maxPosts} post{trendData.maxPosts === 1 ? '' : 's'}
                  {trendData.hasAnyInteractionData ? ` · ${trendData.maxInteractions} interactions` : ''}
                </span>
                <span>Today</span>
              </div>
            </LiquidGlassSurface>

            {/* Platform Breakdown (Real Connected Channels & Verified Buffer Data Only) */}
            <LiquidGlassSurface
              material="solid"
              enabled={liquidGlass}
              isLight={isLight}
              className="p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-[15px] apple-section-title text-[var(--text-primary)]">
                    Platform Breakdown
                  </h3>
                  <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                    Posts and verified Buffer totals grouped by social platform
                  </p>
                </div>
                <span className="text-[12px] tabular-nums text-[var(--text-tertiary)]">
                  {platformBreakdown.length} platform{platformBreakdown.length === 1 ? '' : 's'}
                </span>
              </div>

              {platformBreakdown.length === 0 ? (
                <p className="py-6 text-center text-[13px] text-[var(--text-secondary)]">
                  Connect social channels in Social Accounts to view platform breakdowns.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead>
                      <tr className="border-b border-[var(--divider-subtle)] text-[11.5px] font-medium text-[var(--text-tertiary)]">
                        <th className="pb-2.5 pr-4 font-medium">Platform</th>
                        <th className="pb-2.5 pr-4 font-medium text-right">Accounts</th>
                        <th className="pb-2.5 pr-4 font-medium text-right">Tracked Posts</th>
                        <th className="pb-2.5 pr-4 font-medium text-right">Impressions</th>
                        <th className="pb-2.5 font-medium text-right">Interactions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--divider-subtle)]">
                      {platformBreakdown.map((row) => (
                        <tr key={row.service} className="hover:bg-[var(--control-bg)] transition-colors">
                          <td className="py-3 pr-4 capitalize font-medium text-[var(--text-primary)]">
                            <span className="inline-flex items-center gap-2">
                              <PlatformIcon service={row.service} size={15} />
                              <span>{row.service}</span>
                            </span>
                          </td>
                          <td className="py-3 pr-4 tabular-nums text-right text-[var(--text-secondary)]">
                            {row.channelsCount}
                          </td>
                          <td className="py-3 pr-4 tabular-nums text-right text-[var(--text-primary)]">
                            {row.postsCount}
                          </td>
                          <td className="py-3 pr-4 tabular-nums text-right text-[var(--text-primary)]">
                            {typeof row.impressions === 'number'
                              ? new Intl.NumberFormat().format(row.impressions)
                              : '—'}
                          </td>
                          <td className="py-3 tabular-nums text-right text-[var(--text-primary)]">
                            {typeof row.interactions === 'number'
                              ? new Intl.NumberFormat().format(row.interactions)
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </LiquidGlassSurface>

            {/* Lifetime Follower Limitation Note */}
            <LiquidGlassSurface
              material="translucent"
              enabled={liquidGlass}
              isLight={isLight}
              className="p-4 text-[12.5px] text-[var(--text-secondary)] space-y-1"
              style={{ borderRadius: '14px' }}
            >
              <p className="font-medium text-[var(--text-primary)]">
                Total Channel Followers · Unavailable via Buffer GraphQL API
              </p>
              <p className="text-[12px] leading-relaxed">
                Buffer reports net new follows attributed to individual posts, but does not expose lifetime account follower counts through its public developer API.
              </p>
            </LiquidGlassSurface>

            {/* Top Posts Table (Solid surface for clean dense legibility) */}
            <LiquidGlassSurface
              material="solid"
              enabled={liquidGlass}
              isLight={isLight}
              className="p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-[15px] apple-section-title text-[var(--text-primary)]">
                    Top Posts
                  </h3>
                  <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                    Posts and metrics returned from Buffer in this range
                  </p>
                </div>
                <span className="text-[12px] tabular-nums text-[var(--text-tertiary)]">
                  {postsData.length} {postsData.length === 1 ? 'post' : 'posts'}
                </span>
              </div>

              {postsData.length === 0 ? (
                <div className="py-10 text-center text-[13px] text-[var(--text-secondary)]">
                  No published posts with tracked metrics found in this date window.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead>
                      <tr className="border-b border-[var(--divider-subtle)] text-[11.5px] font-medium text-[var(--text-tertiary)]">
                        <th className="pb-2.5 pr-4 font-medium">Post</th>
                        <th className="pb-2.5 pr-4 font-medium">Channel</th>
                        <th className="pb-2.5 pr-4 font-medium">Status</th>
                        <th className="pb-2.5 pr-4 font-medium text-right">Impressions</th>
                        <th className="pb-2.5 pr-4 font-medium text-right">Interactions</th>
                        <th className="pb-2.5 font-medium text-right">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--divider-subtle)]">
                      {postsData.map((p) => {
                        const postMetrics = Array.isArray(p.metrics) ? p.metrics : [];
                        const impressions = postMetrics.find(
                          (m: any) => m.type === 'impressions'
                        )?.value;
                        const likes = postMetrics.find(
                          (m: any) => m.type === 'likes' || m.type === 'reactions'
                        )?.value;
                        const comments = postMetrics.find(
                          (m: any) => m.type === 'comments'
                        )?.value;
                        const hasInteractions =
                          typeof likes === 'number' || typeof comments === 'number';
                        const interactionsTotal =
                          (typeof likes === 'number' ? likes : 0) +
                          (typeof comments === 'number' ? comments : 0);

                        return (
                          <tr key={p.id} className="hover:bg-[var(--control-bg)] transition-colors">
                            <td className="py-3 pr-4 max-w-xs truncate font-medium text-[var(--text-primary)]">
                              {p.text || 'Untitled Post'}
                            </td>
                            <td className="py-3 pr-4 text-[var(--text-secondary)] capitalize">
                              <span className="inline-flex items-center gap-1.5">
                                <PlatformIcon service={p.channelService} size={14} />
                                <span>{p.channelService}</span>
                              </span>
                            </td>
                            <td className="py-3 pr-4">
                              <span className="text-[12px] font-medium text-[var(--semantic-green)] capitalize">
                                {p.status || 'Sent'}
                              </span>
                            </td>
                            <td className="py-3 pr-4 tabular-nums text-right text-[var(--text-primary)]">
                              {typeof impressions === 'number'
                                ? new Intl.NumberFormat().format(impressions)
                                : '—'}
                            </td>
                            <td className="py-3 pr-4 tabular-nums text-right text-[var(--text-primary)]">
                              {hasInteractions
                                ? new Intl.NumberFormat().format(interactionsTotal)
                                : '—'}
                            </td>
                            <td className="py-3 text-[var(--text-tertiary)] tabular-nums text-[12px] text-right whitespace-nowrap">
                              {p.sentAt || p.dueAt
                                ? new Date(p.sentAt || p.dueAt).toLocaleDateString()
                                : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </LiquidGlassSurface>
          </>
        )}
      </div>
    </div>
  );
};
