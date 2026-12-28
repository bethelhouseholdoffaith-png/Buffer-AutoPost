import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Building2, CheckCircle2, Shield, XCircle } from 'lucide-react';
import type { OrganizationInvitationPreview } from '../../types/platform';
import {
  acceptInvitation,
  previewInvitation,
  resolveBackendAssetUrl,
} from '../../services/studioApi';
import { useAppearance } from '../../context/AppearanceContext';
import { navigateToPath } from '../../utils/router';

interface InviteAcceptPageProps {
  code: string;
  isAuthenticated: boolean;
  onAccepted: (orgId: string) => Promise<void>;
  onSignInWithInvite: (code: string) => void;
  onRegisterWithInvite: (code: string) => void;
}

export const InviteAcceptPage: React.FC<InviteAcceptPageProps> = ({
  code,
  isAuthenticated,
  onAccepted,
  onSignInWithInvite,
  onRegisterWithInvite,
}) => {
  const { effectiveReduceMotion } = useAppearance();
  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState<OrganizationInvitationPreview | null>(null);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [joinedOrgName, setJoinedOrgName] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    previewInvitation(code)
      .then((res) => {
        if (!active) return;
        setPreview(res);
      })
      .catch(() => {
        if (!active) return;
        setPreview({ valid: false, reason: 'Could not verify this invitation right now.' });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [code]);

  const handleAccept = async () => {
    setJoining(true);
    setError(null);
    const res = await acceptInvitation(code);
    setJoining(false);
    if (res.success && res.organizationId) {
      setJoinedOrgName(res.organizationName || preview?.organizationName || 'the organization');
      await onAccepted(res.organizationId);
      setTimeout(() => navigateToPath('/dashboard'), 900);
    } else {
      setError(res.error || 'Could not accept invitation.');
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 relative z-10 text-white">
      <motion.div
        initial={effectiveReduceMotion ? undefined : { opacity: 0, y: 14, scale: 0.98 }}
        animate={effectiveReduceMotion ? undefined : { opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-md liquid-glass rounded-[28px] border border-white/[0.16] p-7 sm:p-8 shadow-[0_32px_80px_rgba(0,0,0,0.5)] space-y-6"
      >
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigateToPath('/')}
            className="inline-flex items-center gap-2 text-xs text-white/75 hover:text-white cursor-pointer"
          >
            <span>← BufferPlus</span>
          </button>
          <span className="text-[11px] uppercase tracking-[0.18em] text-white/45 font-semibold">
            Invitation
          </span>
        </div>

        {loading ? (
          <div className="py-10 text-center text-sm text-white/65">Verifying invitation...</div>
        ) : joinedOrgName ? (
          <div className="py-6 text-center space-y-3">
            <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
            <h1 className="text-xl font-semibold text-white">Welcome to {joinedOrgName}</h1>
            <p className="text-sm text-white/65">Opening your workspace...</p>
          </div>
        ) : !preview?.valid ? (
          <div className="py-6 text-center space-y-4">
            <XCircle className="w-12 h-12 text-rose-400 mx-auto" />
            <h1 className="text-xl font-semibold text-white">Invitation unavailable</h1>
            <p className="text-sm text-white/65 leading-relaxed">
              {preview?.reason || 'This invite link may be expired, revoked, or already used.'}
            </p>
            <button
              type="button"
              onClick={() => navigateToPath(isAuthenticated ? '/dashboard' : '/')}
              className="px-5 py-2.5 rounded-2xl bg-white/[0.12] hover:bg-white/[0.2] text-sm font-medium text-white border border-white/15 cursor-pointer"
            >
              {isAuthenticated ? 'Go to Dashboard' : 'Return Home'}
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex items-center gap-4">
              {preview.organizationLogoUrl ? (
                <img
                  src={resolveBackendAssetUrl(preview.organizationLogoUrl)}
                  alt={preview.organizationName || 'Organization logo'}
                  className="w-14 h-14 rounded-2xl object-cover border border-white/20 shrink-0"
                />
              ) : (
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#0A84FF]/80 to-[#5E5CE6]/80 border border-white/20 flex items-center justify-center shrink-0">
                  <Building2 className="w-7 h-7 text-white" />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs text-white/55">You’ve been invited to join</p>
                <h1 className="text-xl font-semibold text-white truncate">
                  {preview.organizationName}
                </h1>
                {preview.organizationDescription && (
                  <p className="text-xs text-white/60 line-clamp-2 mt-0.5">
                    {preview.organizationDescription}
                  </p>
                )}
              </div>
            </div>

            <div className="rounded-2xl bg-black/25 border border-white/[0.1] p-4 space-y-1.5 text-xs text-white/75">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-white/60">
                  <Shield className="w-3.5 h-3.5 text-[#0A84FF]" />
                  Assigned role
                </span>
                <span className="font-semibold text-white capitalize">{preview.role}</span>
              </div>
              {preview.expiresAt && (
                <div className="flex items-center justify-between">
                  <span className="text-white/60">Expires</span>
                  <span>{new Date(preview.expiresAt).toLocaleDateString()}</span>
                </div>
              )}
              {typeof preview.remainingUses === 'number' && (
                <div className="flex items-center justify-between">
                  <span className="text-white/60">Remaining uses</span>
                  <span>{preview.remainingUses}</span>
                </div>
              )}
            </div>

            {error && (
              <div className="rounded-xl bg-rose-500/15 border border-rose-400/30 px-3.5 py-2.5 text-xs text-rose-200">
                {error}
              </div>
            )}

            {isAuthenticated ? (
              <button
                type="button"
                disabled={joining}
                onClick={handleAccept}
                className="w-full py-3 rounded-2xl bg-[#0A84FF] hover:brightness-110 text-white text-sm font-semibold border border-white/25 shadow-[0_10px_28px_rgba(10,132,255,0.35)] inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                <span>{joining ? 'Joining...' : `Join ${preview.organizationName}`}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => onRegisterWithInvite(code)}
                  className="w-full py-3 rounded-2xl bg-[#0A84FF] hover:brightness-110 text-white text-sm font-semibold border border-white/25 shadow-[0_10px_28px_rgba(10,132,255,0.35)] cursor-pointer"
                >
                  Create Account &amp; Join
                </button>
                <button
                  type="button"
                  onClick={() => onSignInWithInvite(code)}
                  className="w-full py-2.5 rounded-2xl bg-white/[0.09] hover:bg-white/[0.16] text-white text-sm font-medium border border-white/15 cursor-pointer"
                >
                  Sign In to Existing Account
                </button>
              </div>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
};
