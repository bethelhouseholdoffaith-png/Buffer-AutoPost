import React from 'react';
import {
  Calendar,
  Clock,
  Plus,
  RefreshCw,
  Share2,
  Trash2,
} from 'lucide-react';
import { BufferChannel, KeyStatus } from '../types';
import { PlatformIcon, getPlatformDisplayName } from './PlatformIcon';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { LiquidGlassButton } from './LiquidGlassButton';
import { useAppearance } from '../context/AppearanceContext';

interface SocialAccountsViewProps {
  channels: BufferChannel[];
  keyStatus: KeyStatus;
  weeklyPostCounts?: Record<string, number>;
  isRefreshing?: boolean;
  onAddAccount: () => void;
  onRefreshChannels: () => void;
  onOpenCalendarForChannel: (channelId: string) => void;
  onRemoveChannel?: (channelId: string) => Promise<void> | void;
}

export const SocialAccountsView: React.FC<SocialAccountsViewProps> = ({
  channels,
  keyStatus,
  weeklyPostCounts = {},
  isRefreshing = false,
  onAddAccount,
  onRefreshChannels,
  onOpenCalendarForChannel,
  onRemoveChannel,
}) => {
  const { appearance, isLight } = useAppearance();
  const glassEnabled = appearance.enableLiquidGlass;

  const describeSchedule = (ch: BufferChannel): string => {
    const postingDays = (ch.postingSchedule || []).filter((d) => !d.paused && d.times?.length > 0);
    if (postingDays.length > 0) {
      const slotCount = postingDays.reduce((sum, d) => sum + d.times.length, 0);
      return `${slotCount} weekly slot${slotCount === 1 ? '' : 's'} across ${postingDays.length} day${
        postingDays.length === 1 ? '' : 's'
      }`;
    }
    const rawSlots = (ch.schedules || []).filter((s) => !s.paused && s.times?.length > 0);
    if (rawSlots.length > 0) {
      return `${rawSlots.length} configured queue rule${rawSlots.length === 1 ? '' : 's'}`;
    }
    return 'Default Buffer schedule';
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden pb-24 md:pb-0">
      {/* Header Toolbar */}
      <div className="px-4 sm:px-7 py-5 border-b border-[var(--divider-subtle)] shrink-0">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-[26px] sm:text-[28px] apple-title text-[var(--text-primary)]">
              Social Accounts
            </h1>
            <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">
              Manage Buffer-connected channels, queue schedules, and posting readiness.
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            {keyStatus.hasBufferKey && (
              <LiquidGlassButton
                variant="secondary"
                size="md"
                isLight={isLight}
                liquidGlass={glassEnabled}
                disabled={isRefreshing}
                onClick={onRefreshChannels}
                icon={
                  <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                }
              >
                {isRefreshing ? 'Syncing…' : 'Sync Channels'}
              </LiquidGlassButton>
            )}

            <LiquidGlassButton
              variant="accent"
              size="md"
              isLight={isLight}
              liquidGlass={glassEnabled}
              onClick={onAddAccount}
              icon={<Plus className="w-4 h-4" strokeWidth={2} />}
            >
              Add Account
            </LiquidGlassButton>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-7 py-6 pb-28 md:pb-10">
        {channels.length === 0 ? (
          <LiquidGlassSurface
            material="frosted"
            enabled={glassEnabled}
            isLight={isLight}
            className="p-8 text-center space-y-4 max-w-md mx-auto my-10"
          >
            <div className="w-12 h-12 rounded-[14px] bg-[var(--control-bg)] border border-[var(--divider-subtle)] flex items-center justify-center text-[var(--text-secondary)] mx-auto">
              <Share2 className="w-5 h-5" strokeWidth={1.75} />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
                No connected social accounts
              </h2>
              <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                {keyStatus.hasBufferKey
                  ? 'Your Buffer account is connected, but no publishing channels were returned. Sync again or check channel permissions in Buffer.'
                  : 'Connect your Buffer account in Settings to sync your YouTube, Instagram, TikTok, and LinkedIn channels.'}
              </p>
            </div>
            <div className="flex items-center justify-center gap-2.5">
              <LiquidGlassButton
                variant="accent"
                size="md"
                isLight={isLight}
                liquidGlass={glassEnabled}
                onClick={onAddAccount}
                icon={<Plus className="w-4 h-4" />}
              >
                Add Account
              </LiquidGlassButton>
              {keyStatus.hasBufferKey && (
                <LiquidGlassButton
                  variant="secondary"
                  size="md"
                  isLight={isLight}
                  liquidGlass={glassEnabled}
                  disabled={isRefreshing}
                  onClick={onRefreshChannels}
                >
                  Sync Channels
                </LiquidGlassButton>
              )}
            </div>
          </LiquidGlassSurface>
        ) : (
          <div className="max-w-5xl space-y-4">
            {/* Summary Strip */}
            <div className="grid grid-cols-3 border border-[var(--divider-subtle)] rounded-[14px] bg-[var(--control-bg)] divide-x divide-[var(--divider-subtle)]">
              <div className="px-4 py-3">
                <div className="text-[11px] font-medium text-[var(--text-tertiary)]">
                  Connected Channels
                </div>
                <div className="text-[20px] font-semibold tabular-nums mt-0.5 text-[var(--text-primary)]">
                  {channels.length}
                </div>
              </div>
              <div className="px-4 py-3">
                <div className="text-[11px] font-medium text-[var(--text-tertiary)]">
                  Active Queues
                </div>
                <div className="text-[20px] font-semibold tabular-nums mt-0.5 text-[var(--text-primary)]">
                  {channels.filter((c) => !c.isQueuePaused).length}
                </div>
              </div>
              <div className="px-4 py-3">
                <div className="text-[11px] font-medium text-[var(--text-tertiary)]">
                  Paused Queues
                </div>
                <div className="text-[20px] font-semibold tabular-nums mt-0.5 text-[var(--text-primary)]">
                  {channels.filter((c) => c.isQueuePaused).length}
                </div>
              </div>
            </div>

            {/* Channel Table / Clean List */}
            <LiquidGlassSurface
              material="solid"
              enabled={glassEnabled}
              isLight={isLight}
              className="overflow-hidden"
            >
              <div className="px-5 py-3.5 border-b border-[var(--divider-subtle)] flex items-center justify-between gap-2">
                <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                  Connected Accounts
                </span>
                <span className="text-[12px] text-[var(--text-tertiary)] tabular-nums">
                  {channels.length} {channels.length === 1 ? 'account' : 'accounts'}
                </span>
              </div>

              <div className="divide-y divide-[var(--divider-subtle)]">
                {channels.map((ch) => {
                  const platformLabel = getPlatformDisplayName(ch.service);
                  const weeklyCount = weeklyPostCounts[ch.id] || 0;
                  const weeklyGoal = ch.postingGoal || 5;
                  const rawHandle =
                    ch.handle ||
                    (ch.displayName ? `@${ch.displayName}` : ch.name ? `@${ch.name}` : '');
                  const handle = rawHandle
                    ? rawHandle.startsWith('@')
                      ? rawHandle
                      : `@${rawHandle}`
                    : '';

                  return (
                    <div
                      key={ch.id}
                      className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[var(--control-bg)] transition-colors"
                    >
                      <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                        <div className="w-10 h-10 rounded-[11px] bg-[var(--control-bg)] border border-[var(--divider-subtle)] flex items-center justify-center shrink-0">
                          <PlatformIcon service={ch.service} size={20} />
                        </div>

                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                              {ch.name}
                            </p>
                            <span
                              className={`text-[11.5px] font-medium ${
                                ch.isQueuePaused
                                  ? 'text-[var(--semantic-amber)]'
                                  : 'text-[var(--semantic-green)]'
                              }`}
                            >
                              {ch.isQueuePaused ? 'Paused' : 'Active'}
                            </span>
                          </div>

                          <p className="text-[12px] text-[var(--text-secondary)] truncate">
                            {platformLabel}
                            {handle ? ` · ${handle}` : ''}
                            {ch.timezone ? ` · ${ch.timezone}` : ''}
                          </p>

                          <div className="flex items-center gap-3 text-[11.5px] text-[var(--text-tertiary)] pt-0.5 flex-wrap">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              <span>{describeSchedule(ch)}</span>
                            </span>
                            <span className="tabular-nums">
                              This week: {weeklyCount}/{weeklyGoal} posts
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                        <LiquidGlassButton
                          size="sm"
                          variant="secondary"
                          isLight={isLight}
                          liquidGlass={glassEnabled}
                          onClick={() => onOpenCalendarForChannel(ch.id)}
                          icon={<Calendar className="w-3.5 h-3.5" />}
                        >
                          Schedule
                        </LiquidGlassButton>

                        {onRemoveChannel && (
                          <button
                            type="button"
                            onClick={() => onRemoveChannel(ch.id)}
                            title={`Remove ${ch.name} from workspace`}
                            aria-label={`Remove ${ch.name}`}
                            className="w-8 h-8 min-w-[36px] min-h-[36px] rounded-[9px] flex items-center justify-center text-[var(--text-tertiary)] hover:text-[var(--semantic-red)] hover:bg-[var(--semantic-red-soft)] transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </LiquidGlassSurface>
          </div>
        )}
      </div>
    </div>
  );
};
