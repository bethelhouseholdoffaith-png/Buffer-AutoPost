import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { BufferPlusLogo } from '../../components/BufferPlusLogo';
import { LiquidGlassButton } from '../../components/LiquidGlassButton';
import {
  LiquidGlassSegmentedControl,
  LiquidGlassToggle,
} from '../../components/LiquidGlassPrimitives';
import {
  GITHUB_RELEASES_PAGE_URL,
  ReleaseChannel,
} from '../../config/releaseConfig';
import { formatRuntimePlatformLabel } from '../../utils/runtimePlatform';
import { useAppUpdater } from '../../services/updaterService';

interface AppAboutSectionProps {
  isLight: boolean;
  glassEnabled: boolean;
}

function formatCheckedTimestamp(iso: string | null): string {
  if (!iso) return 'Not checked yet';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Not checked yet';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

export const AppAboutSection: React.FC<AppAboutSectionProps> = ({
  isLight,
  glassEnabled,
}) => {
  const updater = useAppUpdater();
  const { state } = updater;
  const [showCurrentNotes, setShowCurrentNotes] = useState(true);
  const [showPreviousNotes, setShowPreviousNotes] = useState(false);

  const platformLabel = formatRuntimePlatformLabel(state.platform);
  const isChecking = state.status === 'checking';
  const isDownloading = state.status === 'downloading' || state.status === 'verifying';
  const isDesktopReady =
    state.platform === 'windows-desktop' &&
    (state.status === 'ready-to-restart' || Boolean(state.preparedDesktopVersion));

  const statusHeadline = (() => {
    switch (state.status) {
      case 'checking':
        return 'Checking for updates…';
      case 'ready-to-restart':
        return `Update ready (${state.preparedDesktopVersion || state.latestRelease?.displayVersion || 'verified'})`;
      case 'downloading':
        return `Downloading update${state.downloadProgress.percent !== null ? ` (${state.downloadProgress.percent}%)` : '…'}`;
      case 'verifying':
        return 'Verifying package integrity…';
      case 'permission-required':
        return 'Android install permission required';
      case 'installing':
        return 'Applying update…';
      case 'available':
        return `Update available: ${state.latestRelease?.displayVersion || ''}`;
      case 'up-to-date':
        return 'Up to date';
      case 'error':
        return 'Update check needs attention';
      default:
        return state.lastCheckedAt ? 'Ready' : 'Not checked yet';
    }
  })();

  const latestVersionDisplay = state.latestRelease?.displayVersion || state.installedVersion;
  const currentNotesRelease = state.currentReleaseNotes;
  const targetReleaseUrl =
    state.latestRelease?.htmlUrl ||
    state.recoveryActionUrl ||
    currentNotesRelease?.htmlUrl ||
    GITHUB_RELEASES_PAGE_URL;

  return (
    <div className="space-y-6">
      {/* 1. Application */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[12.5px] font-semibold text-[var(--text-primary)]">
            Application
          </h3>
          <span className="text-[11.5px] text-[var(--text-tertiary)] tabular-nums">
            {platformLabel}
          </span>
        </div>

        <div className="rounded-[14px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-[14px] bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center shrink-0">
              <BufferPlusLogo size={26} />
            </div>
            <div className="min-w-0">
              <p className="text-[15px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                {state.appName}
              </p>
              <p className="text-[12px] text-[var(--text-secondary)] tabular-nums mt-0.5">
                Installed version {state.installedVersion}
                {state.installedBuildCode !== null ? ` · Build ${state.installedBuildCode}` : ''}
              </p>
            </div>
          </div>

          <div className="shrink-0">
            <a
              href={targetReleaseUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            >
              <span>GitHub Releases</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        <div className="rounded-[14px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[12.5px] font-semibold text-[var(--text-primary)]">
              Release Channel
            </p>
            <p className="text-[11px] text-[var(--text-tertiary)] mt-0.5 leading-snug">
              {state.channel === 'beta'
                ? 'Beta receives pre-release updates such as v1-beta.2 and v1-beta.3.'
                : 'Stable receives verified production releases only (no beta prereleases).'}
            </p>
          </div>
          <div className="shrink-0">
            <LiquidGlassSegmentedControl<ReleaseChannel>
              value={state.channel}
              onChange={(next) => {
                updater.setChannel(next);
              }}
              isLight={isLight}
              liquidGlass={glassEnabled}
              options={[
                { id: 'beta', label: 'Beta' },
                { id: 'stable', label: 'Stable' },
              ]}
            />
          </div>
        </div>
      </section>

      {/* 2. Updates */}
      <section className="space-y-3 pt-4 border-t border-[var(--divider-subtle)]">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h3 className="text-[12.5px] font-semibold text-[var(--text-primary)]">
            Updates
          </h3>
          <LiquidGlassButton
            size="sm"
            variant="secondary"
            isLight={isLight}
            liquidGlass={glassEnabled}
            disabled={isChecking || isDownloading}
            onClick={() => updater.checkForUpdates(true)}
            icon={
              <RefreshCw
                className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`}
              />
            }
          >
            {isChecking ? 'Checking…' : 'Check for Updates'}
          </LiquidGlassButton>
        </div>

        <div className="rounded-[14px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-4 space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12px]">
            <div>
              <span className="text-[11px] text-[var(--text-tertiary)] block">
                Latest Available
              </span>
              <span className="font-semibold text-[var(--text-primary)] tabular-nums mt-0.5 block">
                {latestVersionDisplay}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-[var(--text-tertiary)] block">
                Last Checked
              </span>
              <span className="font-medium text-[var(--text-secondary)] tabular-nums mt-0.5 block">
                {formatCheckedTimestamp(state.lastCheckedAt)}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-[var(--text-tertiary)] block">
                Update Status
              </span>
              <span
                className={`font-semibold tabular-nums mt-0.5 inline-flex items-center gap-1.5 ${
                  state.status === 'error'
                    ? 'text-[var(--semantic-red)]'
                    : state.status === 'up-to-date'
                    ? 'text-[var(--semantic-green)]'
                    : state.status === 'ready-to-restart' || state.status === 'available'
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {state.status === 'up-to-date' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                {state.status === 'ready-to-restart' && <ShieldCheck className="w-3.5 h-3.5 shrink-0" />}
                {state.status === 'error' && <ShieldAlert className="w-3.5 h-3.5 shrink-0" />}
                <span>{statusHeadline}</span>
              </span>
            </div>
          </div>

          {state.statusMessage && (
            <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed border-t border-[var(--divider-subtle)] pt-3">
              {state.statusMessage}
            </p>
          )}

          {isDownloading && (
            <div className="space-y-2 border-t border-[var(--divider-subtle)] pt-3">
              <div className="flex items-center justify-between text-[11.5px] tabular-nums text-[var(--text-secondary)]">
                <span>
                  {formatBytes(state.downloadProgress.downloadedBytes)}
                  {state.downloadProgress.totalBytes
                    ? ` / ${formatBytes(state.downloadProgress.totalBytes)}`
                    : ''}
                </span>
                <span className="font-semibold text-[var(--text-primary)]">
                  {state.downloadProgress.percent !== null
                    ? `${state.downloadProgress.percent}%`
                    : 'Streaming…'}
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-[var(--divider-subtle)] overflow-hidden">
                <div
                  className="h-full bg-[var(--accent)] transition-all duration-200"
                  style={{
                    width: `${
                      state.downloadProgress.percent !== null
                        ? Math.max(4, state.downloadProgress.percent)
                        : 35
                    }%`,
                  }}
                />
              </div>
              {state.platform === 'android' && (
                <div className="flex justify-end">
                  <LiquidGlassButton
                    size="sm"
                    variant="ghost"
                    isLight={isLight}
                    liquidGlass={glassEnabled}
                    icon={<X className="w-3.5 h-3.5" />}
                    onClick={() => updater.cancelAndroidDownload()}
                  >
                    Cancel Download
                  </LiquidGlassButton>
                </div>
              )}
            </div>
          )}

          {state.platform === 'android' && state.status === 'permission-required' && (
            <div className="rounded-[12px] border border-[var(--divider-subtle)] bg-[var(--surface-elevated)] p-3 space-y-2.5">
              <p className="text-[12px] font-semibold text-[var(--text-primary)]">
                Permission needed to install Android update
              </p>
              <p className="text-[11.5px] text-[var(--text-secondary)] leading-relaxed">
                Android requires explicit permission for BufferPlus to install verified APK updates directly. You can enable &ldquo;Allow from this source&rdquo; in Android Settings, then return here to finish updating.
              </p>
              <div className="flex items-center gap-2 flex-wrap">
                <LiquidGlassButton
                  size="sm"
                  variant="accent"
                  isLight={isLight}
                  liquidGlass={glassEnabled}
                  onClick={() => updater.grantAndroidPermission()}
                >
                  Open Android Install Permission
                </LiquidGlassButton>
                <a
                  href={targetReleaseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline"
                >
                  Download manually from GitHub
                </a>
              </div>
            </div>
          )}

          {state.error && (
            <div className="rounded-[12px] border border-[var(--semantic-red)]/30 bg-[var(--semantic-red-soft)] p-3 space-y-1.5">
              <p className="text-[12px] text-[var(--semantic-red)] leading-snug">
                {state.error}
              </p>
              <a
                href={targetReleaseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--text-primary)] hover:underline"
              >
                <span>Open release on GitHub</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}

          {/* Action Bar for Available / Ready Updates */}
          {(isDesktopReady ||
            (state.platform === 'android' && state.updateAvailable && !isDownloading) ||
            (state.platform === 'windows-desktop' &&
              state.updateAvailable &&
              !isDesktopReady &&
              !isDownloading)) && (
            <div className="flex items-center justify-between gap-3 pt-3 border-t border-[var(--divider-subtle)] flex-wrap">
              <span className="text-[11.5px] text-[var(--text-secondary)]">
                {isDesktopReady
                  ? 'Verified installer prepared in background.'
                  : state.latestRelease?.summary || 'New update package ready.'}
              </span>

              <div className="flex items-center gap-2 shrink-0">
                {isDesktopReady && (
                  <LiquidGlassButton
                    size="sm"
                    variant="accent"
                    isLight={isLight}
                    liquidGlass={glassEnabled}
                    icon={<RotateCcw className="w-3.5 h-3.5" />}
                    onClick={() => updater.restartDesktopToUpdate()}
                  >
                    Restart to Update
                  </LiquidGlassButton>
                )}

                {state.platform === 'android' &&
                  state.updateAvailable &&
                  state.status !== 'permission-required' && (
                    <LiquidGlassButton
                      size="sm"
                      variant="accent"
                      isLight={isLight}
                      liquidGlass={glassEnabled}
                      icon={<Download className="w-3.5 h-3.5" />}
                      onClick={() => updater.startAndroidDownload()}
                    >
                      {state.downloadedApkPath ? 'Install Update' : 'Update Now'}
                    </LiquidGlassButton>
                  )}

                {state.platform === 'windows-desktop' &&
                  state.updateAvailable &&
                  !isDesktopReady && (
                    <a
                      href={targetReleaseUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] border border-[var(--divider-subtle)] bg-[var(--control-bg-hover)] text-[12px] font-medium text-[var(--text-primary)] hover:opacity-90"
                    >
                      <span>Download Installer</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
              </div>
            </div>
          )}
        </div>

        <div className="rounded-[14px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-3.5">
          <LiquidGlassToggle
            label="Automatic Update Checking"
            description={
              state.platform === 'windows-desktop'
                ? 'Automatically check for updates on launch and verify signed background downloads without interrupting your work.'
                : state.platform === 'android'
                ? 'Automatically check for compatible Android updates on launch and notify once per release.'
                : 'Check GitHub Releases automatically so you can view release notes and desktop/mobile builds.'
            }
            checked={state.autoCheckEnabled}
            isLight={isLight}
            onChange={(checked) => updater.setAutoCheck(checked)}
          />
        </div>
      </section>

      {/* 3. Release Notes */}
      <section className="space-y-3 pt-4 border-t border-[var(--divider-subtle)]">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[var(--text-primary)]">
            <FileText className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
            <span>Release Notes</span>
          </div>
          <div className="flex items-center gap-3 text-[11.5px]">
            <button
              type="button"
              onClick={() => setShowCurrentNotes((prev) => !prev)}
              className="font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {showCurrentNotes ? 'Hide current notes' : 'View current release notes'}
            </button>
            {state.previousReleases.length > 0 && (
              <button
                type="button"
                onClick={() => setShowPreviousNotes((prev) => !prev)}
                className="font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {showPreviousNotes
                  ? 'Hide previous releases'
                  : `View previous (${state.previousReleases.length})`}
              </button>
            )}
          </div>
        </div>

        {showCurrentNotes && (
          <div className="rounded-[14px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-semibold text-[var(--text-primary)] tabular-nums">
                {currentNotesRelease?.displayVersion || state.installedVersion} ·{' '}
                <span className="capitalize font-normal text-[var(--text-secondary)]">
                  {state.channel}
                </span>
              </span>
              <a
                href={currentNotesRelease?.htmlUrl || targetReleaseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <span>Open release</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <p className="text-[12px] text-[var(--text-secondary)] whitespace-pre-line leading-relaxed">
              {currentNotesRelease?.fullNotes ||
                `BufferPlus ${state.installedVersion} — Native Windows desktop app via Tauri 2, Android & desktop release channels, and Settings → About update management.`}
            </p>
          </div>
        )}

        {showPreviousNotes && state.previousReleases.length > 0 && (
          <div className="space-y-2">
            {state.previousReleases.slice(0, 6).map((rel) => (
              <div
                key={rel.tagName}
                className="rounded-[12px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-3.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-[var(--text-primary)] tabular-nums">
                    {rel.displayVersion}
                    {rel.publishedAt ? (
                      <span className="font-normal text-[var(--text-tertiary)]">
                        {' '}
                        · {new Date(rel.publishedAt).toLocaleDateString()}
                      </span>
                    ) : null}
                  </span>
                  <a
                    href={rel.htmlUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    <span>GitHub</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <p className="text-[11.5px] text-[var(--text-secondary)] whitespace-pre-line leading-relaxed">
                  {rel.fullNotes}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
