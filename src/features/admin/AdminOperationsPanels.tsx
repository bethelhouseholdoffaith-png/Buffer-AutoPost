import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import {
  fetchAdminFeatureFlags,
  fetchAdminOrganizations,
  fetchAdminSupportInbox,
  fetchAdminSystemHealth,
  fetchAdminUsage,
  updateAdminFeatureFlags,
  updateAdminSupportStatus,
  type PlatformFlags,
} from '../../services/studioApi';
import { LiquidGlassSurface } from '../../components/LiquidGlassSurface';
import { LiquidGlassButton } from '../../components/LiquidGlassButton';
import { LiquidGlassInput, LiquidGlassToggle } from '../../components/LiquidGlassPrimitives';

interface PanelProps {
  isLight: boolean;
  glassEnabled: boolean;
}

export const AdminSystemHealthPanel: React.FC<PanelProps> = ({ isLight, glassEnabled }) => {
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchAdminSystemHealth>> | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetchAdminSystemHealth();
    setData(res);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-[18px] font-semibold text-[var(--text-primary)]">System Health</h2>
          <p className="text-[12.5px] text-[var(--text-secondary)]">Live database connectivity and platform capability checks (secrets never exposed).</p>
        </div>
        <LiquidGlassButton
          size="sm"
          variant="secondary"
          isLight={isLight}
          liquidGlass={glassEnabled}
          onClick={load}
          icon={<RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />}
        >
          Recheck
        </LiquidGlassButton>
      </div>

      {data?.database && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Database', value: data.database.status === 'healthy' ? 'Healthy' : 'Issue' },
            { label: 'DB Latency', value: `${data.database.latencyMs} ms` },
            { label: 'Teams', value: data.counts?.organizations ?? 0 },
            { label: 'Buffer Connections', value: data.counts?.bufferConnections ?? 0 },
            { label: 'Scheduled Posts', value: data.counts?.scheduledPosts ?? 0 },
            { label: 'AI Requests Logged', value: data.counts?.aiRequestsLogged ?? 0 },
            { label: 'Open Support Tickets', value: data.counts?.openSupportTickets ?? 0 },
            { label: 'DB Engine', value: data.database.usingTursoRemote ? 'Turso Cloud' : 'Local SQLite' },
          ].map((stat) => (
            <LiquidGlassSurface
              key={stat.label}
              material="frosted"
              enabled={glassEnabled}
              isLight={isLight}
              className="px-4 py-3.5"
              style={{ borderRadius: '14px' }}
            >
              <div className="text-[11.5px] text-[var(--text-secondary)]">{stat.label}</div>
              <div className="text-[18px] font-semibold tabular-nums text-[var(--text-primary)] mt-1">{stat.value}</div>
            </LiquidGlassSurface>
          ))}
        </div>
      )}

      {data?.capabilities && (
        <LiquidGlassSurface material="frosted" enabled={glassEnabled} isLight={isLight} className="p-4" style={{ borderRadius: '16px' }}>
          <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)] mb-3">Server Integrations</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[13px]">
            {Object.entries(data.capabilities).map(([key, enabled]) => (
              <div key={key} className="flex items-center justify-between rounded-[10px] border border-[var(--divider-subtle)] px-3 py-2">
                <span className="text-[var(--text-secondary)] capitalize">
                  {key.replace(/Configured$/, '').replace(/([A-Z])/g, ' $1')}
                </span>
                <span className={enabled ? 'text-[var(--semantic-green)] font-medium' : 'text-[var(--text-tertiary)]'}>
                  {enabled ? 'Configured' : 'Not configured'}
                </span>
              </div>
            ))}
          </div>
        </LiquidGlassSurface>
      )}
    </div>
  );
};

export const AdminTeamsPanel: React.FC<PanelProps> = ({ isLight, glassEnabled }) => {
  const [orgs, setOrgs] = useState<NonNullable<Awaited<ReturnType<typeof fetchAdminOrganizations>>['organizations']>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchAdminOrganizations().then((res) => {
      if (res.success && res.organizations) setOrgs(res.organizations);
      setLoading(false);
    });
  }, []);

  return (
    <LiquidGlassSurface material="frosted" enabled={glassEnabled} isLight={isLight} className="overflow-hidden" style={{ borderRadius: '18px' }}>
      <div className="px-5 py-4 border-b border-[var(--divider-subtle)]">
        <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">Teams & Workspaces</h2>
        <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5">Live counts across organizations, Buffer connections, shared AI keys, and posts.</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px]">
          <thead className="border-b border-[var(--divider-subtle)] text-[11.5px] text-[var(--text-tertiary)] uppercase tracking-[0.04em]">
            <tr>
              <th className="px-5 py-3">Workspace</th>
              <th className="px-4 py-3">Owner</th>
              <th className="px-4 py-3 text-right">Members</th>
              <th className="px-4 py-3 text-right">Buffer APIs</th>
              <th className="px-4 py-3 text-right">Shared AI Keys</th>
              <th className="px-4 py-3 text-right">Posts</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--divider-subtle)]">
            {loading ? (
              <tr><td colSpan={6} className="px-5 py-8 text-center text-[var(--text-tertiary)]">Loading teams…</td></tr>
            ) : orgs.length === 0 ? (
              <tr><td colSpan={6} className="px-5 py-8 text-center text-[var(--text-tertiary)]">No workspaces found.</td></tr>
            ) : (
              orgs.map((o) => (
                <tr key={o.id} className="hover:bg-[var(--control-bg)]">
                  <td className="px-5 py-3 font-medium text-[var(--text-primary)]">{o.name}</td>
                  <td className="px-4 py-3 text-[var(--text-secondary)]">{o.ownerEmail}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{o.memberCount}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{o.bufferConnections}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{o.sharedAiKeys}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{o.scheduledPosts}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </LiquidGlassSurface>
  );
};

export const AdminUsageStatsPanel: React.FC<PanelProps> = ({ isLight, glassEnabled }) => {
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchAdminUsage>> | null>(null);

  useEffect(() => {
    fetchAdminUsage().then(setData);
  }, []);

  return (
    <div className="space-y-4">
      <LiquidGlassSurface material="frosted" enabled={glassEnabled} isLight={isLight} className="p-5 space-y-3" style={{ borderRadius: '18px' }}>
        <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">AI Usage Breakdown (30d)</h2>
        {!data?.aiByProvider?.length ? (
          <p className="text-[12.5px] text-[var(--text-tertiary)]">No AI requests logged yet.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {data.aiByProvider.map((p) => (
              <div key={p.provider} className="rounded-[12px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-3.5">
                <div className="capitalize font-semibold text-[13.5px] text-[var(--text-primary)]">{p.provider}</div>
                <div className="text-[22px] font-semibold tabular-nums mt-1">{p.requests}</div>
                <div className="text-[11.5px] text-[var(--text-tertiary)] mt-0.5 tabular-nums">
                  {p.okCount} ok · {p.errorCount} err · {p.avgLatencyMs != null ? `${p.avgLatencyMs}ms` : '—'}
                </div>
              </div>
            ))}
          </div>
        )}
      </LiquidGlassSurface>

      <LiquidGlassSurface material="frosted" enabled={glassEnabled} isLight={isLight} className="overflow-hidden" style={{ borderRadius: '18px' }}>
        <div className="px-5 py-3.5 border-b border-[var(--divider-subtle)]">
          <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">Recent AI Activity</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12.5px]">
            <thead className="border-b border-[var(--divider-subtle)] text-[var(--text-tertiary)]">
              <tr>
                <th className="px-5 py-2.5">Provider</th>
                <th className="px-3 py-2.5">Task</th>
                <th className="px-3 py-2.5">Key Source</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">Latency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--divider-subtle)]">
              {!data?.recentAiLogs?.length ? (
                <tr><td colSpan={5} className="px-5 py-6 text-center text-[var(--text-tertiary)]">No AI calls recorded yet.</td></tr>
              ) : (
                data.recentAiLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-5 py-2.5 capitalize font-medium">{l.provider}</td>
                    <td className="px-3 py-2.5 text-[var(--text-secondary)]">{l.task}</td>
                    <td className="px-3 py-2.5 capitalize text-[var(--text-secondary)]">{l.keySource}</td>
                    <td className={`px-3 py-2.5 font-medium ${l.status === 'ok' ? 'text-[var(--semantic-green)]' : 'text-[var(--semantic-red)]'}`}>{l.status}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-[var(--text-tertiary)]">{l.latencyMs != null ? `${l.latencyMs}ms` : '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </LiquidGlassSurface>
    </div>
  );
};

export const AdminSupportInboxPanel: React.FC<PanelProps> = ({ isLight, glassEnabled }) => {
  const [contacts, setContacts] = useState<NonNullable<Awaited<ReturnType<typeof fetchAdminSupportInbox>>['contacts']>>([]);
  const [suggestions, setSuggestions] = useState<NonNullable<Awaited<ReturnType<typeof fetchAdminSupportInbox>>['suggestions']>>([]);
  const [tab, setTab] = useState<'contacts' | 'suggestions'>('contacts');

  const load = useCallback(async () => {
    const res = await fetchAdminSupportInbox();
    if (res.success) {
      setContacts(res.contacts || []);
      setSuggestions(res.suggestions || []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const changeStatus = async (type: 'contact' | 'suggestion', id: string, status: string) => {
    await updateAdminSupportStatus(type, id, status);
    await load();
  };

  return (
    <LiquidGlassSurface material="frosted" enabled={glassEnabled} isLight={isLight} className="p-5 space-y-4" style={{ borderRadius: '18px' }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <LiquidGlassButton size="sm" variant={tab === 'contacts' ? 'accent' : 'secondary'} isLight={isLight} liquidGlass={glassEnabled} onClick={() => setTab('contacts')}>
            Contact ({contacts.length})
          </LiquidGlassButton>
          <LiquidGlassButton size="sm" variant={tab === 'suggestions' ? 'accent' : 'secondary'} isLight={isLight} liquidGlass={glassEnabled} onClick={() => setTab('suggestions')}>
            Suggestions ({suggestions.length})
          </LiquidGlassButton>
        </div>
      </div>

      {tab === 'contacts' ? (
        contacts.length === 0 ? (
          <p className="text-[13px] text-[var(--text-tertiary)] py-6 text-center">No contact submissions yet.</p>
        ) : (
          <div className="space-y-2.5">
            {contacts.map((c) => (
              <div key={c.id} className="rounded-[12px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-3.5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-[13.5px] text-[var(--text-primary)]">{c.subject}</div>
                  <select
                    value={c.status}
                    onChange={(e) => changeStatus('contact', c.id, e.target.value)}
                    className="rounded-[8px] border border-[var(--divider-subtle)] bg-transparent px-2 py-1 text-[11.5px]"
                  >
                    <option value="open">Open</option>
                    <option value="in_progress">In Progress</option>
                    <option value="resolved">Resolved</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
                <div className="text-[12px] text-[var(--text-secondary)]">{c.name} · <a href={`mailto:${c.email}`} className="underline">{c.email}</a> · {c.category}</div>
                <p className="text-[12.5px] text-[var(--text-primary)]/90 whitespace-pre-wrap">{c.message}</p>
              </div>
            ))}
          </div>
        )
      ) : suggestions.length === 0 ? (
        <p className="text-[13px] text-[var(--text-tertiary)] py-6 text-center">No feature suggestions yet.</p>
      ) : (
        <div className="space-y-2.5">
          {suggestions.map((s) => (
            <div key={s.id} className="rounded-[12px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-3.5 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-[13.5px] text-[var(--text-primary)]">{s.title}</div>
                <select
                  value={s.status}
                  onChange={(e) => changeStatus('suggestion', s.id, e.target.value)}
                  className="rounded-[8px] border border-[var(--divider-subtle)] bg-transparent px-2 py-1 text-[11.5px]"
                >
                  <option value="received">Received</option>
                  <option value="planned">Planned</option>
                  <option value="in_progress">In Progress</option>
                  <option value="shipped">Shipped</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
              <div className="text-[12px] text-[var(--text-secondary)]">{s.userEmail} · {s.category}</div>
              <p className="text-[12.5px] text-[var(--text-primary)]/90 whitespace-pre-wrap">{s.description}</p>
            </div>
          ))}
        </div>
      )}
    </LiquidGlassSurface>
  );
};

export const AdminFeatureFlagsPanel: React.FC<PanelProps> = ({ isLight, glassEnabled }) => {
  const [flags, setFlags] = useState<PlatformFlags | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAdminFeatureFlags().then((res) => {
      if (res.success && res.flags) setFlags(res.flags);
    });
  }, []);

  const save = async (next: Partial<PlatformFlags>) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await updateAdminFeatureFlags(next);
    setSaving(false);
    if (!res.success || !res.flags) {
      setError(res.error || 'Could not update feature flags.');
      return;
    }
    setFlags(res.flags);
    setNotice('Feature flags saved and audit-logged.');
  };

  if (!flags) {
    return <div className="py-8 text-center text-[13px] text-[var(--text-tertiary)]">Loading platform controls…</div>;
  }

  const toggleRows: Array<{ key: keyof PlatformFlags; label: string; desc: string }> = [
    { key: 'maintenanceMode', label: 'Maintenance Mode', desc: 'Displays maintenance banner state on public runtime checks.' },
    { key: 'multiBufferPublishing', label: 'Multi-Buffer Publishing', desc: 'Allow teams to connect multiple Buffer API tokens per workspace.' },
    { key: 'sharedTeamAiKeys', label: 'Shared Team AI Keys', desc: 'Allow workspace admins to store shared encrypted AI provider keys.' },
    { key: 'youtubeTitleStudioEnabled', label: 'YouTube Title Studio', desc: 'Enable SEO title drafting inside post composer.' },
    { key: 'publicRegistrationEnabled', label: 'Public Registration', desc: 'Allow new visitors to create accounts via /register.' },
    { key: 'publicSuggestionsEnabled', label: 'Public Suggestions Form', desc: 'Allow visitors to submit roadmap suggestions.' },
  ];

  return (
    <LiquidGlassSurface material="frosted" enabled={glassEnabled} isLight={isLight} className="p-5 space-y-4" style={{ borderRadius: '18px' }}>
      <div>
        <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">Feature Flags & Maintenance</h2>
        <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5">Persisted server-side in platform settings. Every change is written to the admin audit log.</p>
      </div>

      {error && (
        <div className="rounded-[10px] bg-[var(--semantic-red-soft)] px-3 py-2 text-[12px] text-[var(--semantic-red)] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="rounded-[10px] bg-[var(--semantic-green-soft)] px-3 py-2 text-[12px] text-[var(--semantic-green)] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="divide-y divide-[var(--divider-subtle)]">
        {toggleRows.map((row) => (
          <div key={row.key} className="py-3 flex items-center justify-between gap-4">
            <div>
              <div className="text-[13.5px] font-medium text-[var(--text-primary)]">{row.label}</div>
              <div className="text-[12px] text-[var(--text-secondary)]">{row.desc}</div>
            </div>
            <LiquidGlassToggle
              checked={Boolean(flags[row.key])}
              disabled={saving}
              onChange={(val) => save({ [row.key]: val })}
              label={row.label}
            />
          </div>
        ))}
      </div>

      <div className="space-y-2 pt-2 border-t border-[var(--divider-subtle)]">
        <label className="text-[12px] font-medium text-[var(--text-secondary)]">Maintenance Banner Message</label>
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="flex-1">
            <LiquidGlassInput
              value={flags.maintenanceMessage}
              onChange={(e) => setFlags({ ...flags, maintenanceMessage: e.target.value })}
            />
          </div>
          <LiquidGlassButton
            size="md"
            variant="secondary"
            isLight={isLight}
            liquidGlass={glassEnabled}
            disabled={saving}
            onClick={() => save({ maintenanceMessage: flags.maintenanceMessage })}
          >
            Save Message
          </LiquidGlassButton>
        </div>
      </div>
    </LiquidGlassSurface>
  );
};
