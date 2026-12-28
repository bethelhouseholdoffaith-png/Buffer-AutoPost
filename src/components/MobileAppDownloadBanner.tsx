import React, { useEffect, useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { fetchPublicCapabilities } from '../services/studioApi';
import { isNativeOrStandaloneApp } from '../utils/capacitor';

const DISMISS_STORAGE_KEY = 'bufferplus_android_banner_dismissed_v1';

interface MobileReleaseMeta {
  androidAppStatus: 'available' | 'preview' | 'coming_soon';
  androidReleaseVersion?: string | null;
  androidReleaseChannel?: 'production' | 'preview' | null;
  androidDownloadUrl?: string | null;
  androidReleasesPageUrl?: string | null;
  androidBuildNotes?: string;
}

function isMobileBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  if (isNativeOrStandaloneApp()) return false;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const mobileUa = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  return mobileUa || window.innerWidth < 768;
}

export const MobileAppDownloadBanner: React.FC = () => {
  const [visible, setVisible] = useState(false);
  const [release, setRelease] = useState<MobileReleaseMeta | null>(null);

  useEffect(() => {
    if (!isMobileBrowser()) return;
    try {
      if (localStorage.getItem(DISMISS_STORAGE_KEY) === '1') return;
    } catch {
      // ignore storage failures
    }

    let cancelled = false;
    setVisible(true);

    fetchPublicCapabilities()
      .then((res) => {
        if (cancelled || !res?.success || !res?.mobile) return;
        const m = res.mobile;
        setRelease({
          androidAppStatus:
            m.androidAppStatus === 'available' || m.androidAppStatus === 'preview'
              ? m.androidAppStatus
              : 'coming_soon',
          androidReleaseVersion: m.androidReleaseVersion || null,
          androidReleaseChannel: m.androidReleaseChannel || null,
          androidDownloadUrl:
            typeof m.androidDownloadUrl === 'string' && /^https:\/\//i.test(m.androidDownloadUrl)
              ? m.androidDownloadUrl
              : null,
          androidReleasesPageUrl:
            typeof m.androidReleasesPageUrl === 'string' && /^https:\/\//i.test(m.androidReleasesPageUrl)
              ? m.androidReleasesPageUrl
              : null,
          androidBuildNotes: m.androidBuildNotes || undefined,
        });
      })
      .catch(() => {
        // Keep honest fallback copy if capabilities endpoint is unreachable
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (!visible || isNativeOrStandaloneApp()) return null;

  const handleDismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(DISMISS_STORAGE_KEY, '1');
    } catch {
      // ignore storage failures
    }
  };

  const hasDownload = Boolean(release?.androidDownloadUrl);
  const isPreview = release?.androidAppStatus === 'preview';
  const isProduction = release?.androidAppStatus === 'available';

  return (
    <div
      role="region"
      aria-label="BufferPlus mobile app"
      className="md:hidden px-3 pt-2.5 shrink-0"
    >
      <div className="max-w-7xl mx-auto rounded-2xl border border-white/[0.14] bg-[#14161b]/92 backdrop-blur-md px-3.5 py-2.5 flex items-center gap-3 shadow-[0_10px_30px_rgba(0,0,0,0.28)]">
        <div className="w-9 h-9 rounded-xl bg-white/[0.1] border border-white/[0.12] flex items-center justify-center shrink-0 text-white">
          <Smartphone className="w-4 h-4" />
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] font-semibold text-white truncate">
            {isProduction
              ? `BufferPlus Android${release?.androidReleaseVersion ? ` ${release.androidReleaseVersion}` : ''}`
              : isPreview
              ? `BufferPlus Android Preview${release?.androidReleaseVersion ? ` ${release.androidReleaseVersion}` : ''}`
              : 'BufferPlus for Android'}
          </p>
          <p className="text-[11px] text-white/65 leading-snug line-clamp-2">
            {hasDownload
              ? isProduction
                ? 'Signed release available via GitHub Releases.'
                : 'Preview debug build available for testing via GitHub Releases.'
              : 'Android release coming soon. Use BufferPlus on web or install as a PWA.'}
          </p>
        </div>

        {hasDownload && release?.androidDownloadUrl ? (
          <a
            href={release.androidDownloadUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-white text-[#0C0D10] px-3 py-1.5 text-[11.5px] font-semibold shrink-0 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isPreview ? 'Preview' : 'Download'}</span>
          </a>
        ) : release?.androidReleasesPageUrl ? (
          <a
            href={release.androidReleasesPageUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-xl bg-white/[0.12] border border-white/[0.18] text-white px-2.5 py-1.5 text-[11px] font-medium shrink-0 whitespace-nowrap"
          >
            Releases
          </a>
        ) : (
          <span className="text-[10.5px] font-medium text-white/70 bg-white/[0.08] border border-white/[0.12] px-2.5 py-1 rounded-lg shrink-0 whitespace-nowrap">
            Coming soon
          </span>
        )}

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss Android app banner"
          className="w-7 h-7 rounded-lg flex items-center justify-center text-white/55 hover:text-white hover:bg-white/[0.08] shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
