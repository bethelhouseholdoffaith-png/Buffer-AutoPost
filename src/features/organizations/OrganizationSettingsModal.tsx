import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Building2,
  Check,
  Copy,
  Eye,
  EyeOff,
  ImagePlus,
  KeyRound,
  Link2,
  LogOut,
  Plus,
  Shield,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  OrganizationInvitation,
  OrganizationMember,
  OrganizationRole,
  OrganizationSummary,
} from '../../types/platform';
import {
  createOrganization,
  createOrgInvitation,
  deleteOrganization,
  fetchOrgInvitations,
  fetchOrgMembers,
  removeOrgMember,
  resolveBackendAssetUrl,
  revokeOrgInvitation,
  switchOrganization,
  updateOrganization,
  updateOrgMemberRole,
  uploadOrganizationLogo,
} from '../../services/studioApi';
import { getAppBasePath } from '../../utils/router';

interface OrganizationSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUserId: string;
  organizations: OrganizationSummary[];
  activeOrgId: string | null;
  onOrganizationsChanged: () => Promise<void>;
}

export const OrganizationSettingsModal: React.FC<OrganizationSettingsModalProps> = ({
  isOpen,
  onClose,
  currentUserId,
  organizations,
  activeOrgId,
  onOrganizationsChanged,
}) => {
  const [tab, setTab] = useState<'overview' | 'members' | 'invites' | 'create'>('overview');
  const [members, setMembers] = useState<OrganizationMember[]>([]);
  const [invites, setInvites] = useState<OrganizationInvitation[]>([]);
  const [loadingSub, setLoadingSub] = useState(false);

  const activeOrg = organizations.find((o) => o.id === activeOrgId) || organizations[0] || null;
  const isOwner = activeOrg?.role === 'owner';
  const canManage = activeOrg?.role === 'owner' || activeOrg?.role === 'admin';

  // Edit org form
  const [orgName, setOrgName] = useState(activeOrg?.name || '');
  const [orgDesc, setOrgDesc] = useState(activeOrg?.description || '');
  // Create org form
  const [newOrgName, setNewOrgName] = useState('');
  const [newOrgDesc, setNewOrgDesc] = useState('');
  const [newOrgBufferKey, setNewOrgBufferKey] = useState('');
  const [showNewOrgBufferKey, setShowNewOrgBufferKey] = useState(false);
  // Invite form
  const [inviteRole, setInviteRole] = useState<'admin' | 'editor' | 'viewer'>('editor');
  const [inviteMaxUses, setInviteMaxUses] = useState(5);
  const [inviteExpiryDays, setInviteExpiryDays] = useState(7);
  const [freshInviteUrl, setFreshInviteUrl] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (activeOrg) {
      setOrgName(activeOrg.name);
      setOrgDesc(activeOrg.description || '');
    }
  }, [activeOrg?.id, activeOrg?.name, activeOrg?.description]);

  const loadOrgDetails = useCallback(async () => {
    if (!activeOrg) return;
    setLoadingSub(true);
    try {
      const mRes = await fetchOrgMembers(activeOrg.id);
      if (mRes.success && mRes.members) setMembers(mRes.members);
      if (canManage) {
        const iRes = await fetchOrgInvitations(activeOrg.id);
        if (iRes.success && iRes.invitations) setInvites(iRes.invitations);
      } else {
        setInvites([]);
      }
    } finally {
      setLoadingSub(false);
    }
  }, [activeOrg?.id, canManage]);

  useEffect(() => {
    if (isOpen && activeOrg) {
      loadOrgDetails();
    }
  }, [isOpen, activeOrg?.id, loadOrgDetails]);

  if (!isOpen) return null;

  const handleSaveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg) return;
    setBusy(true);
    setNotice(null);
    const res = await updateOrganization(activeOrg.id, { name: orgName, description: orgDesc });
    setBusy(false);
    if (res.success) {
      await onOrganizationsChanged();
      setNotice({ kind: 'ok', text: 'Organization details updated.' });
    } else {
      setNotice({ kind: 'err', text: res.error || 'Could not update organization.' });
    }
  };

  const handleLogoUpload = async (file: File) => {
    if (!activeOrg) return;
    if (file.size > 512 * 1024) {
      setNotice({ kind: 'err', text: 'Organization logo must be 512 KB or smaller (PNG, JPEG, WebP).' });
      return;
    }
    setBusy(true);
    setNotice(null);
    const res = await uploadOrganizationLogo(activeOrg.id, file, file.name);
    setBusy(false);
    if (res.success) {
      await onOrganizationsChanged();
      setNotice({ kind: 'ok', text: 'Organization logo uploaded.' });
    } else {
      setNotice({ kind: 'err', text: res.error || 'Logo upload failed.' });
    }
  };

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newOrgName.trim().length < 2) {
      setNotice({ kind: 'err', text: 'Enter an organization name (at least 2 characters).' });
      return;
    }
    const cleanedToken = newOrgBufferKey.trim().replace(/^bearer\s+/i, '');
    if (!cleanedToken) {
      setNotice({
        kind: 'err',
        text: 'Enter a valid Buffer API key to verify and create this team workspace.',
      });
      return;
    }
    setBusy(true);
    setNotice(null);
    const res = await createOrganization({
      name: newOrgName.trim(),
      description: newOrgDesc.trim(),
      bufferToken: cleanedToken,
    });
    setBusy(false);
    if (res.success && res.organization) {
      await switchOrganization(res.organization.id);
      await onOrganizationsChanged();
      setNewOrgName('');
      setNewOrgDesc('');
      setNewOrgBufferKey('');
      setShowNewOrgBufferKey(false);
      setTab('overview');
      const channelCount = res.bufferConnection?.channelCount ?? 0;
      setNotice({
        kind: 'ok',
        text: `Verified Buffer (${channelCount} channel${channelCount === 1 ? '' : 's'}) and created "${res.organization.name}".`,
      });
    } else {
      setNotice({
        kind: 'err',
        text: res.error || 'Could not validate that Buffer API key or create the organization.',
      });
    }
  };

  const handleSwitch = async (orgId: string) => {
    if (orgId === activeOrg?.id) return;
    setBusy(true);
    setNotice(null);
    const res = await switchOrganization(orgId);
    setBusy(false);
    if (res.success) {
      await onOrganizationsChanged();
      setNotice({ kind: 'ok', text: 'Switched active organization.' });
    } else {
      setNotice({ kind: 'err', text: res.error || 'Could not switch organization.' });
    }
  };

  const handleRoleChange = async (userId: string, role: OrganizationRole) => {
    if (!activeOrg) return;
    setNotice(null);
    const res = await updateOrgMemberRole(activeOrg.id, userId, role);
    if (res.success) {
      await loadOrgDetails();
      await onOrganizationsChanged();
      setNotice({ kind: 'ok', text: `Member role updated to ${role}.` });
    } else {
      setNotice({ kind: 'err', text: res.error || 'Could not update role.' });
    }
  };

  const handleRemoveMember = async (userId: string) => {
    if (!activeOrg) return;
    setNotice(null);
    const res = await removeOrgMember(activeOrg.id, userId);
    if (res.success) {
      await loadOrgDetails();
      await onOrganizationsChanged();
      setNotice({ kind: 'ok', text: userId === currentUserId ? 'You left the organization.' : 'Member removed.' });
    } else {
      setNotice({ kind: 'err', text: res.error || 'Could not remove member.' });
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg) return;
    setBusy(true);
    setNotice(null);
    setFreshInviteUrl(null);
    const res = await createOrgInvitation(activeOrg.id, {
      role: inviteRole,
      maxUses: inviteMaxUses,
      expiresDays: inviteExpiryDays > 0 ? inviteExpiryDays : null,
    });
    setBusy(false);
    if (res.success && res.invitation) {
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const base = getAppBasePath();
      const url = res.invitation.code
        ? `${origin}${base}/invite/${encodeURIComponent(res.invitation.code)}`
        : res.invitation.inviteUrl || '';
      setFreshInviteUrl(url);
      await loadOrgDetails();
      setNotice({ kind: 'ok', text: 'Invite link created. Copy it now—the raw code is only shown once.' });
    } else {
      setNotice({ kind: 'err', text: res.error || 'Could not create invite.' });
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    if (!activeOrg) return;
    const res = await revokeOrgInvitation(activeOrg.id, inviteId);
    if (res.success) {
      await loadOrgDetails();
      setNotice({ kind: 'ok', text: 'Invitation revoked.' });
    } else {
      setNotice({ kind: 'err', text: res.error || 'Could not revoke invitation.' });
    }
  };

  const handleDeleteOrg = async () => {
    if (!activeOrg) return;
    setBusy(true);
    const res = await deleteOrganization(activeOrg.id);
    setBusy(false);
    if (res.success) {
      await onOrganizationsChanged();
      setNotice({ kind: 'ok', text: 'Organization deleted.' });
    } else {
      setNotice({ kind: 'err', text: res.error || 'Could not delete organization.' });
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-md flex items-center justify-center p-3 sm:p-6">
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 10 }}
        transition={{ duration: 0.22 }}
        className="w-full max-w-3xl liquid-glass rounded-[28px] border border-white/[0.16] shadow-[0_32px_80px_rgba(0,0,0,0.55)] overflow-hidden flex flex-col max-h-[88vh] text-white"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/[0.1] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#0A84FF]/20 border border-[#0A84FF]/40 flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4 text-[#58a6ff]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold truncate">
                {activeOrg ? activeOrg.name : 'Organizations'}
              </h2>
              <p className="text-xs text-white/55">
                {activeOrg ? `Your role: ${activeOrg.role}` : 'Manage teams & workspaces'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close organizations"
            className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.15] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 pt-3 pb-2 border-b border-white/[0.08] flex flex-wrap gap-1.5">
          {[
            { id: 'overview', label: 'Overview', icon: Building2 },
            { id: 'members', label: `Members (${members.length})`, icon: Users },
            ...(canManage ? [{ id: 'invites', label: 'Invitations', icon: Link2 }] : []),
            { id: 'create', label: 'New Organization', icon: Plus },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id as any);
                  setNotice(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#0A84FF] text-white'
                    : 'bg-white/[0.06] text-white/75 hover:bg-white/[0.12]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {notice && (
            <div
              className={`rounded-xl px-4 py-2.5 text-xs font-medium border ${
                notice.kind === 'ok'
                  ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
                  : 'bg-rose-500/15 border-rose-400/30 text-rose-200'
              }`}
            >
              {notice.text}
            </div>
          )}

          {tab === 'overview' && (
            <div className="space-y-6">
              {/* Switcher List */}
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-white/55">
                  Your Organizations ({organizations.length})
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {organizations.map((org) => {
                    const isActive = org.id === activeOrg?.id;
                    return (
                      <button
                        key={org.id}
                        type="button"
                        onClick={() => handleSwitch(org.id)}
                        className={`rounded-2xl p-3 border text-left flex items-center gap-3 transition-all cursor-pointer ${
                          isActive
                            ? 'bg-[#0A84FF]/18 border-[#0A84FF]/55'
                            : 'bg-black/25 border-white/[0.1] hover:bg-white/[0.08]'
                        }`}
                      >
                        {org.logoUrl ? (
                          <img
                            src={resolveBackendAssetUrl(org.logoUrl)}
                            alt={org.name}
                            className="w-10 h-10 rounded-xl object-cover border border-white/15 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-xl bg-white/[0.1] flex items-center justify-center shrink-0">
                            <Building2 className="w-5 h-5 text-white/80" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-white truncate">{org.name}</p>
                          <p className="text-[11px] text-white/55 capitalize">
                            {org.role} • {org.memberCount} {org.memberCount === 1 ? 'member' : 'members'}
                          </p>
                        </div>
                        {isActive && <Check className="w-4 h-4 text-[#58a6ff] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Active Org Settings */}
              {activeOrg && (
                <form onSubmit={handleSaveOrg} className="frosted-glass rounded-2xl p-5 border border-white/[0.12] space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      {activeOrg.logoUrl ? (
                        <img
                          src={resolveBackendAssetUrl(activeOrg.logoUrl)}
                          alt={activeOrg.name}
                          className="w-12 h-12 rounded-2xl object-cover border border-white/20"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-2xl bg-white/[0.1] flex items-center justify-center">
                          <Building2 className="w-6 h-6 text-white/80" />
                        </div>
                      )}
                      <div>
                        <p className="text-sm font-semibold">Team Workspace Profile</p>
                        <p className="text-[11px] text-white/55">Shown only in team switcher and invites. Platform BufferPlus branding stays locked.</p>
                      </div>
                    </div>
                    {canManage && (
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.1] hover:bg-white/[0.16] text-xs font-medium cursor-pointer">
                        <ImagePlus className="w-3.5 h-3.5" />
                        <span>Team Avatar</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleLogoUpload(f);
                            e.currentTarget.value = '';
                          }}
                        />
                      </label>
                    )}
                  </div>

                  <div className="space-y-3">
                    <input
                      type="text"
                      disabled={!canManage}
                      value={orgName}
                      onChange={(e) => setOrgName(e.target.value)}
                      placeholder="Organization name"
                      className="w-full rounded-xl bg-black/30 border border-white/15 px-3.5 py-2 text-sm text-white disabled:opacity-60"
                    />
                    <textarea
                      rows={2}
                      disabled={!canManage}
                      value={orgDesc}
                      onChange={(e) => setOrgDesc(e.target.value)}
                      placeholder="Short description"
                      className="w-full rounded-xl bg-black/30 border border-white/15 px-3.5 py-2 text-sm text-white disabled:opacity-60 resize-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {canManage ? (
                      <button
                        type="submit"
                        disabled={busy}
                        className="px-4 py-2 rounded-xl bg-[#0A84FF] hover:brightness-110 text-xs font-semibold text-white cursor-pointer"
                      >
                        Save Changes
                      </button>
                    ) : (
                      <span className="text-[11px] text-white/50">Read-only for {activeOrg.role} role</span>
                    )}

                    <div className="flex items-center gap-2">
                      {!isOwner && (
                        <button
                          type="button"
                          onClick={() => handleRemoveMember(currentUserId)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-rose-500/20 text-xs text-rose-300 cursor-pointer"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>Leave</span>
                        </button>
                      )}
                      {isOwner && organizations.length > 1 && (
                        <button
                          type="button"
                          onClick={handleDeleteOrg}
                          disabled={busy}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-xs text-rose-200 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete Organization</span>
                        </button>
                      )}
                    </div>
                  </div>
                </form>
              )}
            </div>
          )}

          {tab === 'members' && (
            <div className="space-y-2.5">
              {loadingSub ? (
                <p className="text-xs text-white/55 text-center py-8">Loading members...</p>
              ) : (
                members.map((m) => {
                  const isSelf = m.userId === currentUserId;
                  return (
                    <div
                      key={m.userId}
                      className="rounded-2xl bg-black/25 border border-white/[0.1] p-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white truncate">
                          {m.displayName} {isSelf && <span className="text-xs text-white/45">(you)</span>}
                        </p>
                        <p className="text-xs text-white/55 truncate">{m.email}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {canManage && m.role !== 'owner' ? (
                          <select
                            value={m.role}
                            onChange={(e) => handleRoleChange(m.userId, e.target.value as OrganizationRole)}
                            className="rounded-xl bg-[#101624] border border-white/15 px-2.5 py-1.5 text-xs text-white"
                          >
                            <option value="admin">Admin</option>
                            <option value="editor">Editor</option>
                            <option value="viewer">Viewer</option>
                            {isOwner && <option value="owner">Transfer Ownership</option>}
                          </select>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/[0.08] text-xs font-medium capitalize">
                            <Shield className="w-3 h-3 text-[#58a6ff]" />
                            {m.role}
                          </span>
                        )}
                        {canManage && !isSelf && m.role !== 'owner' && (
                          <button
                            type="button"
                            onClick={() => handleRemoveMember(m.userId)}
                            className="p-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 cursor-pointer"
                            aria-label="Remove member"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'invites' && canManage && (
            <div className="space-y-5">
              <form onSubmit={handleCreateInvite} className="frosted-glass rounded-2xl p-4 border border-white/[0.12] space-y-3">
                <p className="text-xs font-semibold text-white/85">Create Secure Invite Link</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <label className="space-y-1 block">
                    <span className="text-[11px] text-white/55">Role</span>
                    <select
                      value={inviteRole}
                      onChange={(e) => setInviteRole(e.target.value as 'admin' | 'editor' | 'viewer')}
                      className="w-full rounded-xl bg-[#101624] border border-white/15 px-2.5 py-2 text-xs text-white"
                    >
                      <option value="editor">Editor</option>
                      <option value="viewer">Viewer</option>
                      <option value="admin">Admin</option>
                    </select>
                  </label>
                  <label className="space-y-1 block">
                    <span className="text-[11px] text-white/55">Max Uses</span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={inviteMaxUses}
                      onChange={(e) => setInviteMaxUses(Number(e.target.value))}
                      className="w-full rounded-xl bg-black/30 border border-white/15 px-2.5 py-2 text-xs text-white"
                    />
                  </label>
                  <label className="space-y-1 block">
                    <span className="text-[11px] text-white/55">Expires (days)</span>
                    <input
                      type="number"
                      min={0}
                      max={90}
                      value={inviteExpiryDays}
                      onChange={(e) => setInviteExpiryDays(Number(e.target.value))}
                      className="w-full rounded-xl bg-black/30 border border-white/15 px-2.5 py-2 text-xs text-white"
                    />
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-xl bg-[#0A84FF] text-xs font-semibold text-white cursor-pointer"
                >
                  Generate Invite Link
                </button>
              </form>

              {freshInviteUrl && (
                <div className="rounded-2xl bg-emerald-500/12 border border-emerald-400/30 p-3.5 space-y-2">
                  <p className="text-[11px] font-medium text-emerald-200">
                    Share this link privately (token is hashed and cannot be viewed again):
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={freshInviteUrl}
                      className="flex-1 rounded-xl bg-black/40 border border-white/15 px-3 py-1.5 text-xs font-mono text-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(freshInviteUrl).catch(() => {});
                        setCopiedInvite(true);
                        setTimeout(() => setCopiedInvite(false), 1800);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/[0.15] text-xs font-medium text-white cursor-pointer"
                    >
                      {copiedInvite ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedInvite ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                {invites.length === 0 ? (
                  <p className="text-xs text-white/50 text-center py-4">No invitations created yet.</p>
                ) : (
                  invites.map((inv) => (
                    <div
                      key={inv.id}
                      className="rounded-xl bg-black/25 border border-white/[0.09] px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-white capitalize">
                          {inv.role} invite • {inv.usesCount}/{inv.maxUses} used
                        </p>
                        <p className="text-[11px] text-white/50">
                          Status: {inv.status}
                          {inv.expiresAt ? ` • Expires ${new Date(inv.expiresAt).toLocaleDateString()}` : ''}
                        </p>
                      </div>
                      {inv.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => handleRevokeInvite(inv.id)}
                          className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 cursor-pointer"
                        >
                          Revoke
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'create' && (
            <form onSubmit={handleCreateOrg} className="space-y-4 max-w-md">
              <p className="text-sm text-white/75">
                Create a separate team workspace with its own members, roles, and encrypted Buffer connection.
              </p>
              <label className="space-y-1 block">
                <span className="text-xs text-white/70">Organization Name</span>
                <input
                  type="text"
                  required
                  value={newOrgName}
                  onChange={(e) => setNewOrgName(e.target.value)}
                  placeholder="Acme Media Team"
                  className="w-full rounded-xl bg-black/30 border border-white/15 px-3.5 py-2.5 text-sm text-white"
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-xs text-white/70">Description (optional)</span>
                <textarea
                  rows={2}
                  value={newOrgDesc}
                  onChange={(e) => setNewOrgDesc(e.target.value)}
                  placeholder="What does this team publish?"
                  className="w-full rounded-xl bg-black/30 border border-white/15 px-3.5 py-2.5 text-sm text-white resize-none"
                />
              </label>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="new-org-buffer-key" className="text-xs text-white/70 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-white/60" />
                    <span>Buffer API Key (required)</span>
                  </label>
                  <a
                    href="https://publish.buffer.com/settings/api"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] text-[#58a6ff] hover:underline"
                  >
                    Get Buffer key
                  </a>
                </div>
                <div className="relative">
                  <input
                    id="new-org-buffer-key"
                    type={showNewOrgBufferKey ? 'text' : 'password'}
                    required
                    autoComplete="off"
                    spellCheck={false}
                    value={newOrgBufferKey}
                    onChange={(e) => setNewOrgBufferKey(e.target.value)}
                    placeholder="Paste Buffer Personal Access Token"
                    className="w-full rounded-xl bg-black/30 border border-white/15 px-3.5 py-2.5 pr-10 text-sm font-mono text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewOrgBufferKey((v) => !v)}
                    aria-label={showNewOrgBufferKey ? 'Hide Buffer key' : 'Show Buffer key'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-white/60 hover:text-white cursor-pointer"
                  >
                    {showNewOrgBufferKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-white/55 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>Verified against Buffer so this team can load channels, queue slots, and schedule posts. Encrypted at rest.</span>
                </p>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2.5 rounded-xl bg-[#0A84FF] hover:brightness-110 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
              >
                {busy ? 'Verifying Buffer Key…' : 'Verify & Create Organization'}
              </button>
            </form>
          )}
        </div>
      </motion.div>
    </div>
  );
};
