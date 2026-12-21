import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Menu, X } from 'lucide-react';
import type {
  WebsitePageContent,
  WebsitePageSlug,
  WebsiteSiteSettings,
} from '../../types/platform';
import { DEFAULT_SITE_SETTINGS, DEFAULT_WEBSITE_PAGES } from '../../../server/defaultSiteContent';
import { fetchPublicWebsitePage } from '../../services/studioApi';
import { useAppearance } from '../../context/AppearanceContext';
import { isExternalHref, navigateToPath } from '../../utils/router';
import { SectionRenderer } from './SectionRenderer';

interface PublicWebsiteProps {
  slug: WebsitePageSlug;
  isAuthenticated: boolean;
  userDisplayName?: string;
  onNavigate?: (path: string) => void;
}

export const PublicWebsite: React.FC<PublicWebsiteProps> = ({
  slug,
  isAuthenticated,
  userDisplayName,
  onNavigate,
}) => {
  const { effectiveReduceMotion } = useAppearance();
  const [settings, setSettings] = useState<WebsiteSiteSettings>(DEFAULT_SITE_SETTINGS);
  const [page, setPage] = useState<WebsitePageContent>(DEFAULT_WEBSITE_PAGES[slug]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const go = (path: string) => {
    setMobileMenuOpen(false);
    if (isExternalHref(path)) {
      window.location.href = path;
      return;
    }
    if (onNavigate) onNavigate(path);
    else navigateToPath(path);
  };

  useEffect(() => {
    let active = true;
    // Optimistically display matching fallback while checking published CMS content
    setPage(DEFAULT_WEBSITE_PAGES[slug]);

    fetchPublicWebsitePage(slug)
      .then((res) => {
        if (!active) return;
        if (res.success && res.page) {
          setPage(res.page);
        }
        if (res.success && res.settings) {
          setSettings(res.settings);
        }
      })
      .catch(() => {
        // Offline / static fallback gracefully keeps default published content
      });

    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    if (page?.title) {
      document.title = page.title;
    }
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc && page?.seoDescription) {
      metaDesc.setAttribute('content', page.seoDescription);
    }
  }, [page?.title, page?.seoDescription]);

  const currentPath = slug === 'home' ? '/' : `/${slug}`;
  const activeTheme = page?.theme || settings.theme;

  return (
    <div className="min-h-screen flex flex-col relative z-10 text-white">
      {/* Floating Apple-Style Top Navigation Bar */}
      <header className="sticky top-0 z-40 px-3 sm:px-6 pt-3 sm:pt-4">
        <div className="max-w-7xl mx-auto liquid-glass rounded-2xl border border-white/[0.15] px-4 sm:px-5 h-16 flex items-center justify-between gap-4 shadow-[0_18px_48px_rgba(0,0,0,0.34)]">
          {/* Left: Brand */}
          <button
            type="button"
            onClick={() => go('/')}
            className="flex items-center gap-2.5 shrink-0 cursor-pointer group"
          >
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#0A84FF] to-[#5E5CE6] border border-white/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] flex items-center justify-center">
              <span className="text-white font-bold text-sm tracking-tight">A</span>
            </div>
            <span className="text-[15px] font-semibold tracking-tight text-white group-hover:text-white/90 whitespace-nowrap">
              {settings.brandName}
            </span>
          </button>

          {/* Center: Navigation links */}
          <nav className="hidden md:flex items-center gap-1" aria-label="Primary navigation">
            {settings.navLinks.map((link) => {
              const isActive =
                link.href === currentPath || (link.href === '/' && currentPath === '/');
              return (
                <a
                  key={link.id}
                  href={link.href}
                  onClick={(e) => {
                    if (!isExternalHref(link.href)) {
                      e.preventDefault();
                      go(link.href);
                    }
                  }}
                  className={`px-3.5 py-2 rounded-xl text-[13px] font-medium whitespace-nowrap transition-all duration-200 ${
                    isActive
                      ? 'bg-white/[0.14] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                      : 'text-white/70 hover:text-white hover:bg-white/[0.08]'
                  }`}
                >
                  {link.label}
                </a>
              );
            })}
          </nav>

          {/* Right: Auth / Workspace CTA */}
          <div className="hidden md:flex items-center gap-2 shrink-0">
            {isAuthenticated ? (
              <button
                type="button"
                onClick={() => go('/dashboard')}
                className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-[13px] font-semibold text-white bg-[#0A84FF] border border-white/25 shadow-[0_8px_24px_rgba(10,132,255,0.34),inset_0_1px_0_rgba(255,255,255,0.35)] hover:brightness-110 active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
              >
                <span>{userDisplayName ? 'Open Dashboard' : 'Dashboard'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => go('/login')}
                  className="px-3.5 py-2 rounded-xl text-[13px] font-medium text-white/85 hover:text-white hover:bg-white/[0.09] transition-all whitespace-nowrap cursor-pointer"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => go('/register')}
                  className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[13px] font-semibold text-white bg-[#0A84FF] border border-white/25 shadow-[0_8px_24px_rgba(10,132,255,0.34),inset_0_1px_0_rgba(255,255,255,0.35)] hover:brightness-110 active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
                >
                  <span>Create Account</span>
                </button>
              </>
            )}
          </div>

          {/* Mobile Drawer Trigger */}
          <button
            type="button"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="md:hidden w-10 h-10 rounded-xl flex items-center justify-center bg-white/[0.08] border border-white/[0.14] text-white cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Mobile Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={effectiveReduceMotion ? undefined : { opacity: 0, y: -8, scale: 0.98 }}
              animate={effectiveReduceMotion ? undefined : { opacity: 1, y: 0, scale: 1 }}
              exit={effectiveReduceMotion ? undefined : { opacity: 0, y: -8, scale: 0.98 }}
              transition={{ duration: 0.2 }}
              className="md:hidden max-w-7xl mx-auto mt-2 liquid-glass rounded-2xl border border-white/[0.15] p-3 space-y-1 shadow-[0_24px_60px_rgba(0,0,0,0.5)]"
            >
              {settings.navLinks.map((link) => {
                const isActive = link.href === currentPath;
                return (
                  <button
                    key={link.id}
                    type="button"
                    onClick={() => go(link.href)}
                    className={`w-full text-left px-4 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                      isActive ? 'bg-white/[0.14] text-white' : 'text-white/75 hover:bg-white/[0.08] hover:text-white'
                    }`}
                  >
                    {link.label}
                  </button>
                );
              })}
              <div className="pt-2 mt-2 border-t border-white/[0.1] flex flex-col gap-2">
                {isAuthenticated ? (
                  <button
                    type="button"
                    onClick={() => go('/dashboard')}
                    className="w-full py-2.5 rounded-xl bg-[#0A84FF] text-white text-sm font-semibold cursor-pointer"
                  >
                    Open Dashboard
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => go('/login')}
                      className="w-full py-2.5 rounded-xl bg-white/[0.08] border border-white/[0.14] text-white text-sm font-medium cursor-pointer"
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => go('/register')}
                      className="w-full py-2.5 rounded-xl bg-[#0A84FF] text-white text-sm font-semibold cursor-pointer"
                    >
                      Create Account
                    </button>
                  </>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Main Content */}
      <main className="flex-1 px-4 sm:px-6 py-8 sm:py-12">
        <div className="max-w-7xl mx-auto">
          <AnimatePresence mode="wait">
            <motion.div
              key={slug}
              initial={effectiveReduceMotion ? undefined : { opacity: 0, y: 10 }}
              animate={effectiveReduceMotion ? undefined : { opacity: 1, y: 0 }}
              exit={effectiveReduceMotion ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            >
              <SectionRenderer
                sections={page.sections}
                theme={activeTheme}
                reduceMotion={effectiveReduceMotion}
                onNavigate={go}
              />
            </motion.div>
          </AnimatePresence>
        </div>
      </main>

      {/* Footer */}
      <footer className="px-4 sm:px-6 pb-8 pt-6">
        <div className="max-w-7xl mx-auto frosted-glass rounded-3xl border border-white/[0.12] px-6 sm:px-8 py-8 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="space-y-2 max-w-md">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-lg bg-gradient-to-br from-[#0A84FF] to-[#5E5CE6] flex items-center justify-center text-xs font-bold text-white">
                A
              </div>
              <span className="text-sm font-semibold text-white">{settings.brandName}</span>
            </div>
            <p className="text-xs text-white/60 leading-relaxed">{settings.footerNote}</p>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {settings.navLinks.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => go(link.href)}
                className="text-xs font-medium text-white/65 hover:text-white transition-colors cursor-pointer"
              >
                {link.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => go('/privacy')}
              className="text-xs font-medium text-white/55 hover:text-white transition-colors cursor-pointer"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => go('/terms')}
              className="text-xs font-medium text-white/55 hover:text-white transition-colors cursor-pointer"
            >
              Terms of Service
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
