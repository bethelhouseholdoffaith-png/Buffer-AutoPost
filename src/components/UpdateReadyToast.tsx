import React from 'react';
import { Download, ExternalLink, RotateCcw, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { LiquidGlassButton } from './LiquidGlassButton';
import { useAppUpdater } from '../services/updaterService';

interface UpdateReadyToastProps {
  isLight: boolean;
  glassEnabled: boolean;
  onOpenAbout: () => void;
}

export const UpdateReadyToast: React.FC<UpdateReadyToastProps> = ({
  isLight,
  glassEnabled,
  onOpenAbout,
}) => {
  const updater = useAppUpdater();
  const { state } = updater;

  if (!state.toastVisible || state.platform === 'web') {
    return null;
  }

  const isDesktop = state.platform === 'windows-desktop';
  const isReadyToRestart = isDesktop && state.status === 'ready-to-restart';
  const isDownloading = state.status === 'downloading' || state.status === 'verifying';
  const isPermissionRequired =
    state.platform === 'android' && state.status === 'permission-required';

  const targetVersion =
    state.preparedDesktopVersion || state.latestRelease?.displayVersion || 'New version';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 left-4 sm:left-auto sm:w-[390px] z-[60] pointer-events-auto"
    >
      <LiquidGlassSurface
        material="frosted"
        enabled={glassEnabled}
        isLight={isLight}
        elevated
        className="p-4 space-y-3 border border-[var(--divider-subtle)]"
        style={{ borderRadius: '16px' }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-[10px] bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center shrink-0 mt-0.5">
              {isPermissionRequired || state.status === 'error' ? (
                <ShieldAlert className="w-4 h-4 text-[var(--semantic-amber)]" />
              ) : isReadyToRestart ? (
                <ShieldCheck className="w-4 h-4 text-[var(--semantic-green)]" />
              ) : (
                <Download className="w-4 h-4 text-[var(--text-primary)]" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                {isReadyToRestart
                  ? 'BufferPlus update ready'
                  : isPermissionRequired
                  ? 'Allow BufferPlus updates'
                  : isDownloading
                  ? `Updating BufferPlus · ${targetVersion}`
                  : `Update available · ${targetVersion}`}
              </p>
              <p className="text-[11.5px] text-[var(--text-secondary)] mt-0.5 leading-snug">
                {isReadyToRestart
                  ? `Version ${targetVersion} has been verified in the background. Restart when you are ready.`
                  : isPermissionRequired
                  ? 'Enable Android app update permission so BufferPlus can launch the verified installer.'
                  : state.error
                  ? state.error
                  : state.latestRelease?.summary || 'A newer BufferPlus release is available.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Dismiss update notification"
            onClick={() =>
              isReadyToRestart ? updater.restartLaterDesktop() : updater.dismissNotice()
            }
            className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg-hover)] cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {isDownloading && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] tabular-nums text-[var(--text-tertiary)]">
              <span>Downloading &amp; verifying…</span>
              <span>
                {state.downloadProgress.percent !== null
                  ? `${state.downloadProgress.percent}%`
                  : ''}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-[var(--divider-subtle)] overflow-hidden">
              <div
                className="h-full bg-[var(--accent)] transition-all duration-200"
                style={{
                  width: `${
                    state.downloadProgress.percent !== null
                      ? Math.max(5, state.downloadProgress.percent)
                      : 35
                  }%`,
                }}
              />
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
          <button
            type="button"
            onClick={onOpenAbout}
            className="text-[11.5px] font-medium text-[var(--text-tertiary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            View Details
          </button>

          <div className="flex items-center gap-2">
            {isReadyToRestart && (
              <>
                <LiquidGlassButton
                  size="sm"
                  variant="ghost"
                  isLight={isLight}
                  liquidGlass={glassEnabled}
                  onClick={() => updater.restartLaterDesktop()}
                >
                  Restart Later
                </LiquidGlassButton>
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
              </>
            )}

            {state.platform === 'android' && state.status === 'available' && (
              <>
                <LiquidGlassButton
                  size="sm"
                  variant="ghost"
                  isLight={isLight}
                  liquidGlass={glassEnabled}
                  onClick={() => updater.dismissNotice()}
                >
                  Later
                </LiquidGlassButton>
                <LiquidGlassButton
                  size="sm"
                  variant="accent"
                  isLight={isLight}
                  liquidGlass={glassEnabled}
                  icon={<Download className="w-3.5 h-3.5" />}
                  onClick={() => updater.startAndroidDownload()}
                >
                  Update Now
                </LiquidGlassButton>
              </>
            )}

            {state.platform === 'android' && isDownloading && (
              <LiquidGlassButton
                size="sm"
                variant="ghost"
                isLight={isLight}
                liquidGlass={glassEnabled}
                onClick={() => updater.cancelAndroidDownload()}
              >
                Cancel
              </LiquidGlassButton>
            )}

            {isPermissionRequired && (
              <LiquidGlassButton
                size="sm"
                variant="accent"
                isLight={isLight}
                liquidGlass={glassEnabled}
                onClick={() => updater.grantAndroidPermission()}
              >
                Allow Permission
              </LiquidGlassButton>
            )}

            {!isReadyToRestart &&
              (state.status === 'error' ||
                (isDesktop && state.status === 'available')) &&
              state.latestRelease?.htmlUrl && (
                <a
                  href={state.latestRelease.htmlUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[10px] border border-[var(--divider-subtle)] bg-[var(--control-bg-hover)] text-[11.5px] font-medium text-[var(--text-primary)]"
                >
                  <span>GitHub Release</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
          </div>
        </div>
      </LiquidGlassSurface>
    </div>
  );
};
