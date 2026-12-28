import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Plus,
  RefreshCw,
  Trash2,
  KeyRound,
} from 'lucide-react';
import {
  addOrgBufferConnection,
  deleteOrgBufferConnection,
  fetchOrgBufferConnections,
  testOrgBufferConnection,
  type OrgBufferConnectionItem,
} from '../../services/studioApi';
import { PlatformIcon } from '../../components/PlatformIcon';
import { LiquidGlassButton } from '../../components/LiquidGlassButton';
import { LiquidGlassInput } from '../../components/LiquidGlassPrimitives';

interface TeamConnectionsPanelProps {
  isLight: boolean;
  glassEnabled: boolean;
  onConnectionsChanged?: () => void;
}

export const TeamConnectionsPanel: React.FC<TeamConnectionsPanelProps> = ({
  isLight,
  glassEnabled,
  onConnectionsChanged,
}) => {
  const [connections, setConnections] = useState<OrgBufferConnectionItem[]>([]);
  const [role, setRole] = useState<string>('viewer');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [label, setLabel] = useState('');
  const [token, setToken] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchOrgBufferConnections();
    if (res.success && res.connections) {
      setConnections(res.connections);
      if (res.role) setRole(res.role);
    } else if (res.error) {
      setError(res.error);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const canAdd = role === 'owner' || role === 'admin' || role === 'editor';

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!token.trim()) {
      setError('Paste a Buffer Personal Access Token to connect.');
      return;
    }
    setAdding(true);
    const res = await addOrgBufferConnection({
      label: label.trim() || 'Team Buffer Account',
      token: token.trim(),
    });
    setAdding(false);
    if (!res.success) {
      setError(res.error || 'Could not verify Buffer token.');
      return;
    }
    setLabel('');
    setToken('');
    setShowAddForm(false);
    setNotice(`Connected "${res.connection?.label || 'Buffer'}" and synced ${res.connection?.channelCount ?? 0} channel(s).`);
    await load();
    onConnectionsChanged?.();
  };

  const handleTest = async (conn: OrgBufferConnectionItem) => {
    setBusyId(conn.id);
    setError(null);
    setNotice(null);
    const res = await testOrgBufferConnection(conn.id);
    setBusyId(null);
    if (!res.success) {
      setError(res.error || `Failed to verify ${conn.label}.`);
    } else {
      setNotice(`${conn.label} is healthy (${res.channelCount ?? 0} channel(s) synced).`);
    }
    await load();
    onConnectionsChanged?.();
  };

  const handleDelete = async (conn: OrgBufferConnectionItem) => {
    setBusyId(conn.id);
    setError(null);
    setNotice(null);
    const res = await deleteOrgBufferConnection(conn.id);
    setBusyId(null);
    if (!res.success) {
      setError(res.error || 'Could not remove connection.');
      return;
    }
    setNotice(`Removed "${conn.label}" from this workspace.`);
    await load();
    onConnectionsChanged?.();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
            Team Buffer API Connections
          </h3>
          <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5">
            Multiple team members can connect separate Buffer accounts to the same workspace for unified multi-channel publishing.
          </p>
        </div>
        <div className="flex items-center gap-2">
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
          {canAdd && (
            <LiquidGlassButton
              size="sm"
              variant="accent"
              isLight={isLight}
              liquidGlass={glassEnabled}
              onClick={() => setShowAddForm((v) => !v)}
              icon={<Plus className="w-3.5 h-3.5" />}
            >
              Add Buffer API
            </LiquidGlassButton>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-[12px] bg-[var(--semantic-red-soft)] px-3.5 py-2.5 text-[12.5px] text-[var(--semantic-red)] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="rounded-[12px] bg-[var(--semantic-green-soft)] px-3.5 py-2.5 text-[12.5px] text-[var(--semantic-green)] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {showAddForm && (
        <form
          onSubmit={handleAdd}
          className="rounded-[14px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-4 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[12px] font-medium text-[var(--text-secondary)]">
                Connection Label
              </label>
              <LiquidGlassInput
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Hax's Buffer or Brand Main"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[12px] font-medium text-[var(--text-secondary)]">
                Buffer API Token (encrypted server-side)
              </label>
              <LiquidGlassInput
                type="password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste Personal Access Token"
                autoComplete="off"
              />
            </div>
          </div>
          <div className="flex items-center justify-end gap-2">
            <LiquidGlassButton
              type="button"
              size="sm"
              variant="ghost"
              isLight={isLight}
              liquidGlass={glassEnabled}
              onClick={() => {
                setShowAddForm(false);
                setToken('');
              }}
            >
              Cancel
            </LiquidGlassButton>
            <LiquidGlassButton
              type="submit"
              size="sm"
              variant="accent"
              isLight={isLight}
              liquidGlass={glassEnabled}
              disabled={adding}
            >
              {adding ? 'Verifying…' : 'Verify & Connect'}
            </LiquidGlassButton>
          </div>
        </form>
      )}

      {loading ? (
        <div className="text-[12.5px] text-[var(--text-tertiary)] py-6 text-center">
          Loading team Buffer connections…
        </div>
      ) : connections.length === 0 ? (
        <div className="rounded-[14px] border border-dashed border-[var(--divider-subtle)] p-6 text-center space-y-2">
          <KeyRound className="w-5 h-5 mx-auto text-[var(--text-tertiary)]" />
          <p className="text-[13px] font-medium text-[var(--text-primary)]">
            No named team Buffer connections yet
          </p>
          <p className="text-[12px] text-[var(--text-secondary)]">
            Add one or more Buffer tokens so your whole team can publish across every connected channel from one composer.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {connections.map((conn) => (
            <div
              key={conn.id}
              className="rounded-[14px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-4 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                      {conn.label}
                    </span>
                    <span
                      className={`text-[11px] font-medium ${
                        conn.status === 'connected'
                          ? 'text-[var(--semantic-green)]'
                          : 'text-[var(--semantic-amber)]'
                      }`}
                    >
                      {conn.status === 'connected' ? 'Connected' : 'Needs attention'}
                    </span>
                  </div>
                  <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                    Owner: {conn.ownerName} · {conn.channelCount} channel{conn.channelCount === 1 ? '' : 's'}
                    {conn.lastValidatedAt
                      ? ` · Checked ${new Date(conn.lastValidatedAt).toLocaleDateString()}`
                      : ''}
                  </p>
                  {conn.lastError && (
                    <p className="text-[11.5px] text-[var(--semantic-red)] mt-1">
                      {conn.lastError}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <LiquidGlassButton
                    size="sm"
                    variant="secondary"
                    isLight={isLight}
                    liquidGlass={glassEnabled}
                    disabled={busyId === conn.id}
                    onClick={() => handleTest(conn)}
                  >
                    {busyId === conn.id ? 'Checking…' : 'Sync'}
                  </LiquidGlassButton>
                  {conn.canManage && (
                    <button
                      type="button"
                      disabled={busyId === conn.id}
                      onClick={() => handleDelete(conn)}
                      aria-label={`Remove ${conn.label}`}
                      className="w-8 h-8 rounded-[10px] flex items-center justify-center text-[var(--text-tertiary)] hover:text-[var(--semantic-red)] hover:bg-[var(--semantic-red-soft)] transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {conn.channels.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--divider-subtle)]">
                  {conn.channels.map((ch) => (
                    <span
                      key={ch.id}
                      className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--text-secondary)] bg-[var(--app-bg-elevated,rgba(255,255,255,0.04))] px-2.5 py-1 rounded-[8px] border border-[var(--divider-subtle)]"
                    >
                      <PlatformIcon service={ch.service} className="w-3.5 h-3.5" />
                      <span className="truncate max-w-[140px]">{ch.name}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
