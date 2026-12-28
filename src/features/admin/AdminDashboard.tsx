import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  KeyRound,
  LogOut,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldOff,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import {
  AdminAuditLog,
  AdminStats,
  AdminUserSummary,
  AuthUser,
} from '../../types';
import {
  adminDeleteUser,
  adminIssueResetLink,
  adminReactivateUser,
  adminRevokeUserSessions,
  adminSuspendUser,
  adminUpdateUserRole,
  fetchAdminOverview,
  fetchAdminUsers,
} from '../../services/studioApi';
import { useAppearance } from '../../context/AppearanceContext';
import { LiquidGlassSurface } from '../../components/LiquidGlassSurface';
import { LiquidGlassButton } from '../../components/LiquidGlassButton';
import {
  LiquidGlassDialog,
  LiquidGlassInput,
  LiquidGlassSegmentedControl,
} from '../../components/LiquidGlassPrimitives';
import { WebsiteBuilder } from './WebsiteBuilder';
import { AdminAiProvidersPanel } from './AdminAiProvidersPanel';
import { AdminBackendStatusPanel } from './AdminBackendStatusPanel';
import {
  AdminFeatureFlagsPanel,
  AdminSupportInboxPanel,
  AdminSystemHealthPanel,
  AdminTeamsPanel,
  AdminUsageStatsPanel,
} from './AdminOperationsPanels';
import { AdminConnectedAccountsPrivacyPanel } from './AdminConnectedAccountsPrivacyPanel';
import { BufferPlusLogo } from '../../components/BufferPlusLogo';

interface AdminDashboardProps {
  currentUser: AuthUser;
  onBackToStudio: () => void;
  onLogoClick?: () => void;
  onLogout: () => Promise<void>;
}

function formatShortDate(ms: number | null | undefined): string {
  if (!ms) return 'Never';
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(ms));
  } catch {
    return '—';
  }
}

function formatDateTime(ms: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return '—';
  }
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  currentUser,
  onBackToStudio,
  onLogoClick,
  onLogout,
}) => {
  const { appearance, isLight } = useAppearance();
  const glassEnabled = appearance.enableLiquidGlass;

  const [activeTab, setActiveTab] = useState<
    'overview' | 'users' | 'teams' | 'ai' | 'website' | 'support' | 'controls' | 'backend' | 'audit'
  >('overview');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [users, setUsers] = useState<AdminUserSummary[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended' | 'admin'>('all');

  const [isLoading, setIsLoading] = useState(true);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [forbiddenError, setForbiddenError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<AdminUserSummary | null>(null);
  const [resetModalData, setResetModalData] = useState<{
    email: string;
    resetUrl: string;
    token: string;
  } | null>(null);
  const [copiedReset, setCopiedReset] = useState(false);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setErrorBanner(null);
    try {
      const [overviewRes, usersRes] = await Promise.all([
        fetchAdminOverview(),
        fetchAdminUsers({ q: searchQuery.trim(), status: statusFilter }),
      ]);

      if (overviewRes.status === 403 || usersRes.status === 403) {
        setForbiddenError(
          overviewRes.error || usersRes.error || 'Administrator privileges are required.'
        );
        setIsLoading(false);
        return;
      }

      if (overviewRes.success && overviewRes.stats) {
        setStats(overviewRes.stats);
        setAuditLogs(overviewRes.auditLogs || []);
      } else if (overviewRes.error) {
        setErrorBanner(overviewRes.error);
      }

      if (usersRes.success && usersRes.users) {
        setUsers(usersRes.users);
      } else if (usersRes.error) {
        setErrorBanner(usersRes.error);
      }
    } catch {
      setErrorBanner('Could not reach admin API.');
    } finally {
      setIsLoading(false);
    }
  }, [searchQuery, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSuspendToggle = async (u: AdminUserSummary) => {
    setBusyUserId(u.id);
    setErrorBanner(null);
    setActionNotice(null);
    const res =
      u.status === 'suspended' ? await adminReactivateUser(u.id) : await adminSuspendUser(u.id);
    setBusyUserId(null);

    if (!res.success) {
      setErrorBanner(res.error || 'Could not update user status.');
      return;
    }

    setActionNotice(
      u.status === 'suspended'
        ? `Reactivated ${u.email}.`
        : `Suspended ${u.email} and revoked active sessions.`
    );
    await loadData();
  };

  const handleRoleToggle = async (u: AdminUserSummary) => {
    const nextRole = u.role === 'admin' ? 'user' : 'admin';
    setBusyUserId(u.id);
    setErrorBanner(null);
    setActionNotice(null);
    const res = await adminUpdateUserRole(u.id, nextRole);
    setBusyUserId(null);

    if (!res.success) {
      setErrorBanner(res.error || 'Could not update role.');
      return;
    }

    setActionNotice(
      nextRole === 'admin'
        ? `Promoted ${u.email} to Administrator.`
        : `Removed administrator privileges from ${u.email}.`
    );
    await loadData();
  };

  const handleRevokeSessions = async (u: AdminUserSummary) => {
    setBusyUserId(u.id);
    setErrorBanner(null);
    setActionNotice(null);
    const res = await adminRevokeUserSessions(u.id);
    setBusyUserId(null);

    if (!res.success) {
      setErrorBanner(res.error || 'Could not revoke sessions.');
      return;
    }

    setActionNotice(`Revoked ${res.revokedCount ?? 0} active session(s) for ${u.email}.`);
    await loadData();
  };

  const handleIssueReset = async (u: AdminUserSummary) => {
    setBusyUserId(u.id);
    setErrorBanner(null);
    const res = await adminIssueResetLink(u.id);
    setBusyUserId(null);

    if (!res.success || !res.resetUrl || !res.token) {
      setErrorBanner(res.error || 'Could not issue password reset link.');
      return;
    }

    setCopiedReset(false);
    setResetModalData({
      email: u.email,
      resetUrl: res.resetUrl,
      token: res.token,
    });
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setBusyUserId(target.id);
    setErrorBanner(null);
    const res = await adminDeleteUser(target.id);
    setBusyUserId(null);
    setDeleteTarget(null);

    if (!res.success) {
      setErrorBanner(res.error || 'Could not delete user account.');
      return;
    }

    setActionNotice(`Deleted account ${target.email}.`);
    await loadData();
  };

  if (forbiddenError || currentUser.role !== 'admin') {
    return (
      <div className="min-h-screen w-screen text-[var(--text-primary)] flex items-center justify-center p-6">
        <LiquidGlassSurface
          material="frosted"
          enabled={glassEnabled}
          isLight={isLight}
          className="max-w-md w-full p-7 text-center space-y-4"
        >
          <ShieldAlert className="w-8 h-8 text-[var(--semantic-red)] mx-auto" />
          <div className="space-y-1.5">
            <h1 className="text-[18px] font-semibold text-[var(--text-primary)]">
              Administrator Access Required
            </h1>
            <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
              {forbiddenError ||
                'Your account does not have administrator permissions to view this console.'}
            </p>
          </div>
          <LiquidGlassButton
            variant="accent"
            size="md"
            isLight={isLight}
            liquidGlass={glassEnabled}
            onClick={onBackToStudio}
          >
            Return to Studio
          </LiquidGlassButton>
        </LiquidGlassSurface>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-screen text-[var(--text-primary)] flex flex-col">
      {/* Translucent Header */}
      <header className="translucent-surface border-b border-[var(--divider-subtle)] px-5 sm:px-8 py-3.5 shrink-0 sticky top-0 z-30" style={{ borderRadius: 0, borderTop: 'none', borderLeft: 'none', borderRight: 'none' }}>
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => (onLogoClick ? onLogoClick() : onBackToStudio())}
              className="flex items-center gap-2 shrink-0 cursor-pointer group"
              aria-label="BufferPlus authentication entry"
            >
              <div className="w-8 h-8 rounded-[10px] bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center transition-transform group-hover:scale-[1.03]">
                <BufferPlusLogo size={19} />
              </div>
              <span className="hidden sm:inline text-[14px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                BufferPlus
              </span>
            </button>
            <span className="hidden sm:inline text-[13px] text-[var(--text-tertiary)]" aria-hidden="true">/</span>
            <span className="hidden sm:inline text-[13px] text-[var(--text-secondary)] truncate">Admin</span>
            <LiquidGlassButton
              variant="secondary"
              size="sm"
              isLight={isLight}
              liquidGlass={glassEnabled}
              onClick={onBackToStudio}
              icon={<ArrowLeft className="w-3.5 h-3.5" />}
            >
              Studio
            </LiquidGlassButton>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden md:inline text-[12px] text-[var(--text-secondary)] truncate max-w-[220px] mr-1">
              {currentUser.email}
            </span>
            <LiquidGlassButton
              variant="secondary"
              size="sm"
              isLight={isLight}
              liquidGlass={glassEnabled}
              disabled={isLoading}
              onClick={() => loadData()}
              icon={<RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />}
            >
              Refresh
            </LiquidGlassButton>
            <LiquidGlassButton
              variant="ghost"
              size="sm"
              isLight={isLight}
              liquidGlass={glassEnabled}
              onClick={onLogout}
              icon={<LogOut className="w-3.5 h-3.5" />}
            >
              Sign Out
            </LiquidGlassButton>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-5 sm:px-8 py-6 sm:py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div>
            <h1 className="text-[26px] sm:text-[28px] apple-title text-[var(--text-primary)]">
              Administration
            </h1>
            <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">
              Registered accounts, active sessions, roles, and audit activity
            </p>
          </div>

          <div className="overflow-x-auto no-scrollbar max-w-full">
            <LiquidGlassSegmentedControl<
              'overview' | 'users' | 'teams' | 'ai' | 'website' | 'support' | 'controls' | 'backend' | 'audit'
            >
              value={activeTab}
              onChange={setActiveTab}
              isLight={isLight}
              liquidGlass={glassEnabled}
              options={[
                { id: 'overview', label: 'Overview' },
                { id: 'users', label: `Users (${stats?.totalUsers ?? users.length})` },
                { id: 'teams', label: 'Teams' },
                { id: 'ai', label: 'AI & Usage' },
                { id: 'website', label: 'Website Builder' },
                { id: 'support', label: 'Support' },
                { id: 'controls', label: 'Controls' },
                { id: 'backend', label: 'Backend' },
                { id: 'audit', label: `Audit (${auditLogs.length})` },
              ]}
            />
          </div>
        </div>

        {/* Frosted KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'Total Users', value: stats?.totalUsers ?? 0 },
            { label: 'Active', value: stats?.activeUsers ?? 0 },
            { label: 'Suspended', value: stats?.suspendedUsers ?? 0 },
            { label: 'New (7d)', value: stats?.newRegistrations7d ?? 0 },
            { label: 'Sessions', value: stats?.activeSessions ?? 0 },
            { label: 'Posts', value: stats?.totalScheduledPosts ?? 0 },
          ].map((stat) => (
            <LiquidGlassSurface
              key={stat.label}
              material="frosted"
              enabled={glassEnabled}
              isLight={isLight}
              className="px-4 py-3.5"
              style={{ borderRadius: '16px' }}
            >
              <p className="text-[11.5px] font-medium text-[var(--text-secondary)]">{stat.label}</p>
              <p className="text-[24px] font-semibold text-[var(--text-primary)] tabular-nums leading-tight mt-1">
                {stat.value}
              </p>
            </LiquidGlassSurface>
          ))}
        </div>

        {errorBanner && (
          <div
            role="alert"
            className="rounded-[12px] bg-[var(--semantic-red-soft)] px-4 py-2.5 text-[12.5px] text-[var(--semantic-red)] flex items-center justify-between gap-3"
          >
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="p-0.5 hover:opacity-80 cursor-pointer"
              aria-label="Dismiss error"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {actionNotice && (
          <div
            role="status"
            className="rounded-[12px] bg-[var(--semantic-green-soft)] px-4 py-2.5 text-[12.5px] text-[var(--semantic-green)] flex items-center justify-between gap-3"
          >
            <span>{actionNotice}</span>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              className="p-0.5 hover:opacity-80 cursor-pointer"
              aria-label="Dismiss notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {activeTab === 'overview' ? (
          <AdminSystemHealthPanel isLight={isLight} glassEnabled={glassEnabled} />
        ) : activeTab === 'teams' ? (
          <div className="space-y-6">
            <AdminTeamsPanel isLight={isLight} glassEnabled={glassEnabled} />
            <AdminConnectedAccountsPrivacyPanel isLight={isLight} glassEnabled={glassEnabled} />
          </div>
        ) : activeTab === 'support' ? (
          <AdminSupportInboxPanel isLight={isLight} glassEnabled={glassEnabled} />
        ) : activeTab === 'controls' ? (
          <AdminFeatureFlagsPanel isLight={isLight} glassEnabled={glassEnabled} />
        ) : activeTab === 'website' ? (
          <WebsiteBuilder />
        ) : activeTab === 'backend' ? (
          <AdminBackendStatusPanel isLight={isLight} glassEnabled={glassEnabled} />
        ) : activeTab === 'ai' ? (
          <div className="space-y-6">
            <AdminAiProvidersPanel
              isLight={isLight}
              glassEnabled={glassEnabled}
              onNotice={(msg) => {
                setErrorBanner(null);
                setActionNotice(msg);
              }}
              onError={(msg) => {
                setActionNotice(null);
                setErrorBanner(msg);
              }}
            />
            <AdminUsageStatsPanel isLight={isLight} glassEnabled={glassEnabled} />
          </div>
        ) : activeTab === 'users' ? (
          <LiquidGlassSurface
            material="solid"
            enabled={glassEnabled}
            isLight={isLight}
            className="overflow-hidden"
          >
            <div className="p-4 border-b border-[var(--divider-subtle)] flex flex-col md:flex-row md:items-center justify-between gap-3">
              <LiquidGlassInput
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search users by email or name"
                isLight={isLight}
                liquidGlass={false}
                leadingIcon={<Search className="w-3.5 h-3.5" />}
                containerClassName="flex-1 max-w-sm"
              />

              <LiquidGlassSegmentedControl<'all' | 'active' | 'suspended' | 'admin'>
                value={statusFilter}
                onChange={setStatusFilter}
                isLight={isLight}
                liquidGlass={false}
                options={[
                  { id: 'all', label: 'All' },
                  { id: 'active', label: 'Active' },
                  { id: 'suspended', label: 'Suspended' },
                  { id: 'admin', label: 'Admins' },
                ]}
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--divider-subtle)] text-[11.5px] font-medium text-[var(--text-tertiary)]">
                    <th className="py-3 px-4 font-medium">User</th>
                    <th className="py-3 px-3 font-medium">Role & Status</th>
                    <th className="py-3 px-3 font-medium">Registered</th>
                    <th className="py-3 px-3 font-medium">Last Login</th>
                    <th className="py-3 px-3 font-medium text-right">Sessions</th>
                    <th className="py-3 px-3 font-medium text-right">Posts</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--divider-subtle)] text-[13px]">
                  {users.map((u) => {
                    const isSelf = u.id === currentUser.id;
                    const isLastAdmin =
                      u.role === 'admin' &&
                      u.status === 'active' &&
                      (stats?.activeAdmins ?? 1) <= 1;
                    const isBusy = busyUserId === u.id;

                    return (
                      <tr key={u.id} className="hover:bg-[var(--control-bg)] transition-colors">
                        <td className="py-3 px-4 min-w-[200px]">
                          <p className="font-medium text-[var(--text-primary)] truncate">
                            {u.displayName}
                            {isSelf ? ' (You)' : ''}
                          </p>
                          <p className="text-[11.5px] text-[var(--text-tertiary)] truncate">
                            {u.email}
                          </p>
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5 text-[12px]">
                            <span
                              className={
                                u.role === 'admin'
                                  ? 'font-medium text-[var(--text-primary)]'
                                  : 'text-[var(--text-secondary)]'
                              }
                            >
                              {u.role === 'admin' ? 'Admin' : 'Member'}
                            </span>
                            <span aria-hidden="true" className="text-[var(--text-tertiary)]">
                              ·
                            </span>
                            <span
                              className={
                                u.status === 'suspended'
                                  ? 'text-[var(--semantic-red)] font-medium'
                                  : 'text-[var(--semantic-green)] font-medium'
                              }
                            >
                              {u.status === 'suspended' ? 'Suspended' : 'Active'}
                            </span>
                          </div>
                          <p className="text-[11px] text-[var(--text-tertiary)] mt-0.5">
                            Buffer {u.hasBufferKey ? '✓' : '—'} · Gemini {u.hasGeminiKey ? '✓' : '—'}
                          </p>
                        </td>

                        <td className="py-3 px-3 text-[12px] text-[var(--text-secondary)] tabular-nums whitespace-nowrap">
                          {formatShortDate(u.createdAt)}
                        </td>

                        <td className="py-3 px-3 text-[12px] text-[var(--text-secondary)] tabular-nums whitespace-nowrap">
                          {formatShortDate(u.lastLoginAt)}
                        </td>

                        <td className="py-3 px-3 text-right tabular-nums text-[var(--text-primary)]">
                          {u.activeSessions}
                        </td>

                        <td className="py-3 px-3 text-right tabular-nums text-[var(--text-primary)]">
                          {u.postCount}
                        </td>

                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <LiquidGlassButton
                              size="sm"
                              variant="secondary"
                              isLight={isLight}
                              liquidGlass={false}
                              disabled={isBusy || isSelf || (u.status === 'active' && isLastAdmin)}
                              onClick={() => handleSuspendToggle(u)}
                              title={
                                isSelf
                                  ? 'Cannot suspend your own account'
                                  : isLastAdmin
                                  ? 'Cannot suspend last active admin'
                                  : u.status === 'suspended'
                                  ? 'Reactivate account'
                                  : 'Suspend account'
                              }
                              icon={
                                u.status === 'suspended' ? (
                                  <UserCheck className="w-3 h-3 text-[var(--semantic-green)]" />
                                ) : (
                                  <UserX className="w-3 h-3 text-[var(--semantic-amber)]" />
                                )
                              }
                            >
                              {u.status === 'suspended' ? 'Restore' : 'Suspend'}
                            </LiquidGlassButton>

                            <button
                              type="button"
                              disabled={isBusy || (u.role === 'admin' && (isSelf || isLastAdmin))}
                              onClick={() => handleRoleToggle(u)}
                              title={u.role === 'admin' ? 'Remove admin role' : 'Promote to admin'}
                              className="w-8 h-8 rounded-[8px] border border-[var(--solid-border)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg-hover)] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                            >
                              {u.role === 'admin' ? (
                                <ShieldOff className="w-3.5 h-3.5" />
                              ) : (
                                <Shield className="w-3.5 h-3.5" />
                              )}
                            </button>

                            <LiquidGlassButton
                              size="sm"
                              variant="ghost"
                              isLight={isLight}
                              liquidGlass={false}
                              disabled={isBusy || u.activeSessions === 0}
                              onClick={() => handleRevokeSessions(u)}
                              title="Revoke active sessions"
                            >
                              Revoke
                            </LiquidGlassButton>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleIssueReset(u)}
                              title="Issue password reset link"
                              className="w-8 h-8 rounded-[8px] border border-[var(--solid-border)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg-hover)] disabled:opacity-35 cursor-pointer"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              disabled={isBusy || isSelf || isLastAdmin}
                              onClick={() => setDeleteTarget(u)}
                              title="Delete user account"
                              className="w-8 h-8 rounded-[8px] border border-[var(--solid-border)] flex items-center justify-center text-[var(--semantic-red)] hover:bg-[var(--semantic-red-soft)] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}

                  {!isLoading && users.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-[13px] text-[var(--text-tertiary)]">
                        No users match your current search or filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </LiquidGlassSurface>
        ) : (
          <LiquidGlassSurface
            material="solid"
            enabled={glassEnabled}
            isLight={isLight}
            className="overflow-hidden"
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--divider-subtle)] text-[11.5px] font-medium text-[var(--text-tertiary)]">
                    <th className="py-3 px-4 font-medium">Time</th>
                    <th className="py-3 px-3 font-medium">Action</th>
                    <th className="py-3 px-3 font-medium">Actor</th>
                    <th className="py-3 px-3 font-medium">Target</th>
                    <th className="py-3 px-4 font-medium text-right">IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--divider-subtle)] text-[13px]">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-[var(--control-bg)]">
                      <td className="py-2.5 px-4 text-[12px] text-[var(--text-secondary)] tabular-nums whitespace-nowrap">
                        {formatDateTime(log.createdAt)}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[12px] text-[var(--text-primary)] whitespace-nowrap">
                        {log.action}
                      </td>
                      <td className="py-2.5 px-3 text-[var(--text-secondary)]">
                        {log.actorEmail || 'System'}
                      </td>
                      <td className="py-2.5 px-3 text-[var(--text-secondary)]">
                        {log.targetEmail || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-[12px] text-[var(--text-tertiary)] tabular-nums">
                        {log.ipAddress || '—'}
                      </td>
                    </tr>
                  ))}
                  {auditLogs.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-[13px] text-[var(--text-tertiary)]">
                        No administrative actions recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </LiquidGlassSurface>
        )}
      </main>

      {/* Delete Confirmation Dialog */}
      <LiquidGlassDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete User Account"
        isLight={isLight}
        liquidGlass={glassEnabled}
        maxWidthClass="max-w-md"
      >
        {deleteTarget && (
          <div className="p-6 space-y-5">
            <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
              Permanently delete{' '}
              <strong className="font-medium text-[var(--text-primary)]">
                {deleteTarget.email}
              </strong>
              ? All active sessions, encrypted API credentials, saved channels, and scheduled post records belonging to this user will be removed.
            </p>
            <div className="flex items-center justify-end gap-2.5">
              <LiquidGlassButton
                variant="secondary"
                size="sm"
                isLight={isLight}
                liquidGlass={glassEnabled}
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </LiquidGlassButton>
              <LiquidGlassButton
                variant="danger"
                size="sm"
                isLight={isLight}
                liquidGlass={glassEnabled}
                onClick={handleConfirmDelete}
              >
                Delete Account
              </LiquidGlassButton>
            </div>
          </div>
        )}
      </LiquidGlassDialog>

      {/* Password Reset Link Dialog */}
      <LiquidGlassDialog
        isOpen={Boolean(resetModalData)}
        onClose={() => setResetModalData(null)}
        title="One-Time Password Reset Link"
        isLight={isLight}
        liquidGlass={glassEnabled}
        maxWidthClass="max-w-lg"
      >
        {resetModalData && (
          <div className="p-6 space-y-4">
            <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
              Share this single-use link privately with{' '}
              <strong className="font-medium text-[var(--text-primary)]">
                {resetModalData.email}
              </strong>
              . It expires in 30 minutes and revokes existing sessions upon completion.
            </p>
            <div className="p-3.5 rounded-[12px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] text-[12px] font-mono text-[var(--text-primary)] break-all">
              {resetModalData.resetUrl}
            </div>
            <div className="flex justify-end">
              <LiquidGlassButton
                variant="accent"
                size="md"
                isLight={isLight}
                liquidGlass={glassEnabled}
                icon={copiedReset ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                onClick={() => {
                  navigator.clipboard?.writeText(resetModalData.resetUrl);
                  setCopiedReset(true);
                }}
              >
                {copiedReset ? 'Copied Link' : 'Copy Reset Link'}
              </LiquidGlassButton>
            </div>
          </div>
        )}
      </LiquidGlassDialog>
    </div>
  );
};
