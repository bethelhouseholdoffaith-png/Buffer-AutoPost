import React, { useEffect, useState } from 'react';
import { ExternalLink, Lock, ShieldAlert } from 'lucide-react';
import { fetchAdminConnectedAccountsPrivacyAudit } from '../../services/studioApi';
import { LiquidGlassSurface } from '../../components/LiquidGlassSurface';
import { toAppHref } from '../../utils/router';

interface AdminConnectedAccountsPrivacyPanelProps {
  isLight: boolean;
  glassEnabled: boolean;
}

export const AdminConnectedAccountsPrivacyPanel: React.FC<
  AdminConnectedAccountsPrivacyPanelProps
> = ({ isLight, glassEnabled }) => {
  const [data, setData] = useState<{
    policyVersion?: string;
    policyCoverageConfirmed?: boolean;
    gapSummary?: string;
    aggregateCountsOnly?: {
      usersWithEncryptedBufferToken: number;
      organizationBufferConnections: number;
    };
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetchAdminConnectedAccountsPrivacyAudit()
      .then((res) => {
        if (!active || !res.success) return;
        setData(res);
      })
      .catch(() => {
        // Keep safe empty state
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <LiquidGlassSurface
      material="solid"
      enabled={glassEnabled}
      isLight={isLight}
      className="p-5 sm:p-6 space-y-4"
      style={{ borderRadius: '18px' }}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] flex items-center justify-center shrink-0">
            <ShieldAlert className="w-4 h-4 text-[var(--semantic-amber)]" />
          </div>
          <div className="space-y-1">
            <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
              Connected Social Accounts — Privacy Policy Gate
            </h3>
            <p className="text-[12px] text-[var(--text-tertiary)]">
              Policy version inspected:{' '}
              <span className="font-mono text-[var(--text-secondary)]">
                {data?.policyVersion || '2026-12-20-draft-v1'}
              </span>
            </p>
          </div>
        </div>

        <a
          href={toAppHref('/privacy')}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline underline-offset-4"
        >
          <span>Review Privacy Policy</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      {loading ? (
        <p className="text-xs text-[var(--text-tertiary)]">Checking policy coverage…</p>
      ) : (
        <>
          <div className="rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-3.5 text-xs text-[var(--text-secondary)] leading-relaxed flex items-start gap-2.5">
            <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[var(--text-tertiary)]" />
            <span>
              {data?.gapSummary ||
                'Cross-user connected social handle browsing is disabled because the current draft Privacy Policy and Terms do not explicitly cover platform-admin visibility of individual connected accounts.'}
            </span>
          </div>

          {data?.aggregateCountsOnly && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-3.5">
                <p className="text-[var(--text-tertiary)]">Users with encrypted Buffer token</p>
                <p className="text-xl font-semibold text-[var(--text-primary)] tabular-nums mt-1">
                  {data.aggregateCountsOnly.usersWithEncryptedBufferToken}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-3.5">
                <p className="text-[var(--text-tertiary)]">Organization Buffer connections</p>
                <p className="text-xl font-semibold text-[var(--text-primary)] tabular-nums mt-1">
                  {data.aggregateCountsOnly.organizationBufferConnections}
                </p>
              </div>
            </div>
          )}
        </>
      )}
    </LiquidGlassSurface>
  );
};
