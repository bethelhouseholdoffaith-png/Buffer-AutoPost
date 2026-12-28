import React, { useEffect, useState } from 'react';
import { RefreshCw, CheckCircle2 } from 'lucide-react';
import {
  fetchNotificationPrefs,
  fetchUsageSummary,
  saveNotificationPrefs,
  type NotificationPreferences,
  type UsageSummaryData,
} from '../../services/studioApi';
import { LiquidGlassButton } from '../../components/LiquidGlassButton';
import { LiquidGlassToggle } from '../../components/LiquidGlassPrimitives';

export const UsagePanel: React.FC<{ isLight: boolean; glassEnabled: boolean }> = ({
  isLight,
  glassEnabled,
}) => {
  const [data, setData] = useState<UsageSummaryData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const res = await fetchUsageSummary();
    if (res.success && res.posts && res.ai) {
      setData({
        windowDays: res.windowDays || 30,
        posts: res.posts,
        publishDestinations: res.publishDestinations || {},
        bufferConnections: res.bufferConnections || 0,
        connectedChannels: res.connectedChannels || 0,
        wallpaperBytes: res.wallpaperBytes || 0,
        ai: res.ai,
      });
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-[16px] font-semibold text-[var(--text-primary)]">
            Workspace Usage
          </h3>
          <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5">
            Live measurable activity from your workspace database over the past 30 days.
          </p>
        </div>
        <LiquidGlassButton
          size="sm"
          variant="secondary"
          isLight={isLight}
          liquidGlass={glassEnabled}
          onClick={load}
          icon={<RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />}
        >
          Refresh
        </LiquidGlassButton>
      </div>

      {loading && !data ? (
        <div className="py-10 text-center text-[13px] text-[var(--text-tertiary)]">
          Loading real usage metrics…
        </div>
      ) : data ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'AI Requests (30d)', value: data.ai.totalRequests30d },
              { label: 'Scheduled Posts', value: data.posts.scheduled || 0 },
              { label: 'Buffer Connections', value: data.bufferConnections },
              { label: 'Connected Channels', value: data.connectedChannels },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-[14px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] px-4 py-3.5"
              >
                <div className="text-[11.5px] text-[var(--text-tertiary)]">{stat.label}</div>
                <div className="text-[22px] font-semibold tabular-nums text-[var(--text-primary)] mt-1">
                  {stat.value}
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-[14px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-4 space-y-3">
            <h4 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
              AI Requests by Provider (30 days)
            </h4>
            {data.ai.byProvider.length === 0 ? (
              <p className="text-[12.5px] text-[var(--text-tertiary)]">
                No AI generation requests have been recorded for this workspace in the last 30 days.
              </p>
            ) : (
              <div className="divide-y divide-[var(--divider-subtle)]">
                {data.ai.byProvider.map((row) => (
                  <div key={row.provider} className="py-2.5 flex items-center justify-between text-[13px]">
                    <span className="capitalize font-medium text-[var(--text-primary)]">{row.provider}</span>
                    <div className="flex items-center gap-4 tabular-nums text-[var(--text-secondary)]">
                      <span>{row.requests} req</span>
                      <span className="text-[12px] text-[var(--text-tertiary)]">
                        {row.avgLatencyMs != null ? `${row.avgLatencyMs} ms avg` : '—'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12.5px]">
            <div className="rounded-[14px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-4 space-y-1.5">
              <div className="font-semibold text-[var(--text-primary)]">Publishing Destinations</div>
              <div className="flex justify-between text-[var(--text-secondary)]">
                <span>Scheduled</span>
                <span className="tabular-nums">{data.publishDestinations.scheduled || 0}</span>
              </div>
              <div className="flex justify-between text-[var(--text-secondary)]">
                <span>Failed</span>
                <span className="tabular-nums">{data.publishDestinations.failed || 0}</span>
              </div>
            </div>
            <div className="rounded-[14px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-4 space-y-1.5">
              <div className="font-semibold text-[var(--text-primary)]">Storage</div>
              <div className="flex justify-between text-[var(--text-secondary)]">
                <span>Custom Wallpaper</span>
                <span className="tabular-nums">
                  {data.wallpaperBytes > 0 ? `${(data.wallpaperBytes / 1024).toFixed(1)} KB` : 'None'}
                </span>
              </div>
              <div className="flex justify-between text-[var(--text-secondary)]">
                <span>Published Archive</span>
                <span className="tabular-nums">{data.posts.published || 0} posts</span>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export const NotificationsPanel: React.FC = () => {
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    fetchNotificationPrefs().then((res) => {
      if (res.success && res.notifications) setPrefs(res.notifications);
    });
  }, []);

  const toggle = async (key: keyof NotificationPreferences, value: boolean) => {
    if (!prefs) return;
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    setSavedNotice(false);
    const res = await saveNotificationPrefs(next);
    if (res.success) {
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1800);
    }
  };

  const rows: Array<{ key: keyof NotificationPreferences; label: string; desc: string }> = [
    { key: 'inAppPublishAlerts', label: 'In-app publishing alerts', desc: 'Show instant banners when posts succeed or fail across destinations.' },
    { key: 'inAppAiUsageAlerts', label: 'In-app AI notices', desc: 'Warn when falling back across team or server AI providers.' },
    { key: 'emailPublishFailures', label: 'Email on publish failure', desc: 'Preference stored for outbound delivery when mail service is enabled.' },
    { key: 'emailTeamInvites', label: 'Email for team invites', desc: 'Notify about new workspace invitations and member role updates.' },
    { key: 'emailWeeklyDigest', label: 'Weekly schedule digest', desc: 'Summary of upcoming scheduled posts for the week ahead.' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-[16px] font-semibold text-[var(--text-primary)]">Notifications</h3>
          <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5">
            Synced preferences stored securely in your account profile.
          </p>
        </div>
        {savedNotice && (
          <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--semantic-green)] font-medium">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Saved
          </span>
        )}
      </div>

      {!prefs ? (
        <div className="py-8 text-center text-[13px] text-[var(--text-tertiary)]">
          Loading notification preferences…
        </div>
      ) : (
        <div className="divide-y divide-[var(--divider-subtle)] rounded-[14px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] px-4">
          {rows.map((row) => (
            <div key={row.key} className="py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-[13.5px] font-medium text-[var(--text-primary)]">{row.label}</div>
                <div className="text-[12px] text-[var(--text-secondary)] mt-0.5">{row.desc}</div>
              </div>
              <LiquidGlassToggle
                checked={prefs[row.key]}
                onChange={(val) => toggle(row.key, val)}
                label={row.label}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
