import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Info, RefreshCw, Server, TriangleAlert } from 'lucide-react';
import {
  getRuntimeInfo,
  probeBackendHealthDetailed,
  RuntimeInfoSnapshot,
} from '../../services/studioApi';
import { LiquidGlassSurface } from '../../components/LiquidGlassSurface';
import { LiquidGlassButton } from '../../components/LiquidGlassButton';

interface AdminBackendStatusPanelProps {
  isLight: boolean;
  glassEnabled: boolean;
}

export const AdminBackendStatusPanel: React.FC<AdminBackendStatusPanelProps> = ({
  isLight,
  glassEnabled,
}) => {
  const [runtime, setRuntime] = useState<RuntimeInfoSnapshot>(() => getRuntimeInfo());
  const [checking, setChecking] = useState(false);

  const runHealthCheck = useCallback(async () => {
    setChecking(true);
    try {
      await probeBackendHealthDetailed();
      setRuntime(getRuntimeInfo());
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    setRuntime(getRuntimeInfo());
  }, []);

  const originLabel =
    runtime.configSource === 'env' && runtime.backendUrl
      ? runtime.backendUrl
      : runtime.configSource === 'same-origin'
      ? typeof window !== 'undefined'
        ? `${window.location.origin} (same-origin)`
        : 'Same-origin server'
      : 'Not configured';

  const sourceLabel =
    runtime.configSource === 'env'
      ? 'Build-time VITE_API_BASE_URL'
      : runtime.configSource === 'same-origin'
      ? 'Same-origin server'
      : 'None detected';

  const isHealthy = runtime.status === 'connected';

  return (
    <div className="space-y-4">
      <LiquidGlassSurface
        material="solid"
        enabled={glassEnabled}
        isLight={isLight}
        className="p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-[10px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] flex items-center justify-center shrink-0">
              <Server className="w-4 h-4 text-[var(--text-primary)]" />
            </div>
            <div>
              <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                Backend Connection & Runtime Status
              </h2>
              <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5">
                Read-only diagnostics for the canonical API endpoint used by all users on this deployment.
              </p>
            </div>
          </div>

          <LiquidGlassButton
            variant="secondary"
            size="sm"
            isLight={isLight}
            liquidGlass={false}
            disabled={checking}
            onClick={runHealthCheck}
            icon={<RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />}
          >
            {checking ? 'Checking…' : 'Check Health'}
          </LiquidGlassButton>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-[12px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-3.5 space-y-1">
            <p className="text-[11px] font-medium text-[var(--text-tertiary)]">Status</p>
            <div className="flex items-center gap-1.5 text-[13px] font-semibold">
              {isHealthy ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-[var(--semantic-green)] shrink-0" />
                  <span className="text-[var(--semantic-green)]">Connected</span>
                </>
              ) : (
                <>
                  <TriangleAlert className="w-3.5 h-3.5 text-[var(--semantic-amber)] shrink-0" />
                  <span className="text-[var(--semantic-amber)]">
                    {runtime.status === 'misconfigured' ? 'Config Missing' : 'Unreachable'}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="rounded-[12px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-3.5 space-y-1">
            <p className="text-[11px] font-medium text-[var(--text-tertiary)]">Config Source</p>
            <p className="text-[13px] font-medium text-[var(--text-primary)] truncate">
              {sourceLabel}
            </p>
          </div>

          <div className="rounded-[12px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-3.5 space-y-1">
            <p className="text-[11px] font-medium text-[var(--text-tertiary)]">Health Latency</p>
            <p className="text-[13px] font-medium text-[var(--text-primary)] tabular-nums">
              {runtime.latencyMs !== null ? `${runtime.latencyMs} ms` : '—'}
            </p>
          </div>

          <div className="rounded-[12px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-3.5 space-y-1">
            <p className="text-[11px] font-medium text-[var(--text-tertiary)]">Server Text AI</p>
            <p className="text-[13px] font-medium text-[var(--text-primary)]">
              {runtime.textAiConfigured === null
                ? '—'
                : runtime.textAiConfigured
                ? 'Configured'
                : 'Not configured'}
            </p>
          </div>
        </div>

        <div className="rounded-[12px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-4 space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[12.5px]">
            <span className="text-[var(--text-tertiary)]">Canonical API Origin</span>
            <span className="font-mono text-[12px] text-[var(--text-primary)] break-all">
              {originLabel}
            </span>
          </div>
          {runtime.model && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[12.5px] pt-2 border-t border-[var(--divider-subtle)]">
              <span className="text-[var(--text-tertiary)]">Video Analysis Model</span>
              <span className="font-mono text-[12px] text-[var(--text-primary)]">
                {runtime.model}
              </span>
            </div>
          )}
          {runtime.configError && (
            <p className="text-[12px] text-[var(--semantic-amber)] pt-2 border-t border-[var(--divider-subtle)]">
              {runtime.configError}
            </p>
          )}
        </div>

        <div className="rounded-[12px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-4 flex items-start gap-2.5">
          <Info className="w-4 h-4 text-[var(--text-tertiary)] shrink-0 mt-0.5" />
          <div className="text-[12px] text-[var(--text-secondary)] leading-relaxed space-y-1">
            <p>
              The backend API URL is intentionally read-only here so the frontend never depends on
              reaching its current backend in order to change which backend it calls.
            </p>
            <p>
              To update the canonical endpoint for GitHub Pages or Android APK builds, set the{' '}
              <span className="font-mono text-[var(--text-primary)]">VITE_API_BASE_URL</span>{' '}
              repository variable in GitHub Actions (Settings → Secrets and variables → Actions →
              Variables) and re-run the deployment workflow. No API keys, database credentials, or
              secrets belong in frontend variables.
            </p>
          </div>
        </div>
      </LiquidGlassSurface>
    </div>
  );
};
