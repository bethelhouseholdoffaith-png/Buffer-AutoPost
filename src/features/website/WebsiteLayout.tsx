import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Menu, X } from 'lucide-react';
import { useAppearance } from '../../context/AppearanceContext';
import { isExternalHref, navigateToPath, toAppHref } from '../../utils/router';
import { BufferPlusLogo } from '../../components/BufferPlusLogo';
import { MobileAppDownloadBanner } from '../../components/MobileAppDownloadBanner';

export interface WebsiteLayoutProps {
  activePath: string;
  isAuthenticated: boolean;
  userDisplayName?: string;
  brandName?: string;
  footerNote?: string;
  onNavigate?: (path: string) => void;
  children: React.ReactNode;
}

const PRIMARY_NAV_LINKS = [
  { id: 'nav-home', label: 'Home', href: '/' },
  { id: 'nav-features', label: 'Features', href: '/features' },
  { id: 'nav-pricing', label: 'Pricing', href: '/pricing' },
  { id: 'nav-about', label: 'About', href: '/about' },
  { id: 'nav-docs', label: 'Docs', href: '/docs' },
  { id: 'nav-roadmap', label: 'Roadmap', href: '/roadmap' },
  { id: 'nav-contact', label: 'Contact', href: '/contact' },
];

export const WebsiteLayout: React.FC<WebsiteLayoutProps> = ({
  activePath,
  isAuthenticated,
  userDisplayName,
  brandName = 'BufferPlus',
  footerNote = 'Giving Buffer the tools it needs. API keys are encrypted server-side per account.',
  onNavigate,
  children,
}) => {
  const { effectiveReduceMotion } = useAppearance();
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

  const isNavActive = (href: string) => {
    if (href === '/') return activePath === '/' || activePath === '/home';
    return activePath === href || activePath.startsWith(`${href}/`);
  };

  return (
    <div className="min-h-screen flex flex-col relative z-10 text-white selection:bg-white selection:text-[#0C0D10]">
      <MobileAppDownloadBanner />
      {/* Header Navigation */}
      <header className="sticky top-0 z-40 px-3 sm:px-6 pt-3 sm:pt-4">
        <div className="max-w-7xl mx-auto liquid-glass rounded-2xl border border-white/[0.14] px-4 sm:px-5 h-16 flex items-center justify-between gap-4 shadow-[0_18px_48px_rgba(0,0,0,0.34)]">
          {/* Left: Clean Brand Wordmark */}
          <button
            type="button"
            onClick={() => go('/')}
            className="flex items-center gap-2.5 shrink-0 cursor-pointer group"
            aria-label="BufferPlus home"
          >
            <div className="w-8 h-8 rounded-xl bg-white text-[#0C0D10] flex items-center justify-center shadow-sm">
              <BufferPlusLogo size={20} markColor="#0C0D10" sparkleColor="#0C0D10" />
            </div>
            <span className="text-[15px] font-semibold tracking-tight text-white group-hover:text-white/90 whitespace-nowrap">
              {brandName}
            </span>
          </button>

          {/* Center: Single-line Primary Navigation */}
          <nav className="hidden lg:flex items-center gap-1" aria-label="Primary navigation">
            {PRIMARY_NAV_LINKS.map((link) => {
              const active = isNavActive(link.href);
              const isRoadmapLink = link.href === '/roadmap';
              return (
                <a
                  key={link.id}
                  href={toAppHref(link.href)}
                  target={isRoadmapLink ? '_blank' : undefined}
                  rel={isRoadmapLink ? 'noopener noreferrer' : undefined}
                  onClick={(e) => {
                    if (isRoadmapLink) return;
                    e.preventDefault();
                    go(link.href);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-[13px] font-medium whitespace-nowrap transition-colors duration-150 ${
                    active
                      ? 'bg-white/[0.14] text-white'
                      : 'text-white/70 hover:text-white hover:bg-white/[0.08]'
                  }`}
                >
                  {link.label}
                </a>
              );
            })}
          </nav>

          {/* Right: Auth / Dashboard CTAs */}
          <div className="hidden lg:flex items-center gap-2 shrink-0">
            {isAuthenticated ? (
              <button
                type="button"
                onClick={() => go('/dashboard')}
                className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-[13px] font-semibold text-[#0C0D10] bg-white hover:bg-white/90 transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>{userDisplayName ? 'Open Dashboard' : 'Dashboard'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => go('/login')}
                  className="px-3.5 py-2 rounded-xl text-[13px] font-medium text-white/85 hover:text-white hover:bg-white/[0.08] transition-colors whitespace-nowrap cursor-pointer"
                >
                  Log In
                </button>
                <button
                  type="button"
                  onClick={() => go('/register')}
                  className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[13px] font-semibold text-[#0C0D10] bg-white hover:bg-white/90 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>Get Started Free</span>
                </button>
              </>
            )}
          </div>

          {/* Mobile Drawer Trigger */}
          <button
            type="button"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="lg:hidden w-10 h-10 rounded-xl flex items-center justify-center bg-white/[0.08] border border-white/[0.14] text-white cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Mobile Navigation Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={effectiveReduceMotion ? undefined : { opacity: 0, y: -8, scale: 0.99 }}
              animate={effectiveReduceMotion ? undefined : { opacity: 1, y: 0, scale: 1 }}
              exit={effectiveReduceMotion ? undefined : { opacity: 0, y: -8, scale: 0.99 }}
              transition={{ duration: 0.18 }}
              className="lg:hidden max-w-7xl mx-auto mt-2 liquid-glass rounded-2xl border border-white/[0.15] p-3 space-y-1 shadow-[0_24px_60px_rgba(0,0,0,0.5)]"
            >
              {PRIMARY_NAV_LINKS.map((link) => {
                const active = isNavActive(link.href);
                if (link.href === '/roadmap') {
                  return (
                    <a
                      key={link.id}
                      href={toAppHref('/roadmap')}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setMobileMenuOpen(false)}
                      className={`block w-full text-left px-4 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-white/[0.14] text-white'
                          : 'text-white/75 hover:bg-white/[0.08] hover:text-white'
                      }`}
                    >
                      {link.label}
                    </a>
                  );
                }
                return (
                  <button
                    key={link.id}
                    type="button"
                    onClick={() => go(link.href)}
                    className={`w-full text-left px-4 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-white/[0.14] text-white'
                        : 'text-white/75 hover:bg-white/[0.08] hover:text-white'
                    }`}
                  >
                    {link.label}
                  </button>
                );
              })}
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => go('/suggestions')}
                  className="text-left px-4 py-2 rounded-xl text-xs font-medium text-white/65 hover:text-white hover:bg-white/[0.07] cursor-pointer"
                >
                  Suggestions
                </button>
                <button
                  type="button"
                  onClick={() => go('/faq')}
                  className="text-left px-4 py-2 rounded-xl text-xs font-medium text-white/65 hover:text-white hover:bg-white/[0.07] cursor-pointer"
                >
                  FAQ
                </button>
              </div>
              <div className="pt-2 mt-2 border-t border-white/[0.1] flex flex-col gap-2">
                {isAuthenticated ? (
                  <button
                    type="button"
                    onClick={() => go('/dashboard')}
                    className="w-full py-2.5 rounded-xl bg-white text-[#0C0D10] text-sm font-semibold cursor-pointer"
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
                      Log In
                    </button>
                    <button
                      type="button"
                      onClick={() => go('/register')}
                      className="w-full py-2.5 rounded-xl bg-white text-[#0C0D10] text-sm font-semibold cursor-pointer"
                    >
                      Get Started Free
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
        <div className="max-w-7xl mx-auto">{children}</div>
      </main>

      {/* Footer */}
      <footer className="px-4 sm:px-6 pb-8 pt-6 mt-auto">
        <div className="max-w-7xl mx-auto frosted-glass rounded-3xl border border-white/[0.12] px-6 sm:px-10 py-10">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pb-8 border-b border-white/[0.09]">
            <div className="md:col-span-5 space-y-3">
              <button
                type="button"
                onClick={() => go('/')}
                className="flex items-center gap-2.5 cursor-pointer group"
                aria-label="BufferPlus home"
              >
                <div className="w-7 h-7 rounded-lg bg-white text-[#0C0D10] flex items-center justify-center">
                  <BufferPlusLogo size={18} markColor="#0C0D10" sparkleColor="#0C0D10" />
                </div>
                <span className="text-sm font-semibold text-white group-hover:text-white/90">{brandName}</span>
              </button>
              <p className="text-xs font-medium text-white/80">Giving Buffer the tools it needs.</p>
              <p className="text-xs text-white/55 leading-relaxed max-w-sm">{footerNote}</p>
            </div>

            <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-6">
              <div className="space-y-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/45">
                  Product
                </p>
                <div className="flex flex-col items-start gap-2">
                  {[
                    { label: 'Features', href: '/features' },
                    { label: 'Pricing', href: '/pricing' },
                    { label: 'About', href: '/about' },
                    { label: isAuthenticated ? 'Open Dashboard' : 'Log In', href: isAuthenticated ? '/dashboard' : '/login' },
                  ].map((item) => (
                    <button
                      key={item.href}
                      type="button"
                      onClick={() => go(item.href)}
                      className="text-xs text-white/68 hover:text-white transition-colors cursor-pointer"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/45">
                  Resources
                </p>
                <div className="flex flex-col items-start gap-2">
                  {[
                    { label: 'Docs', href: '/docs' },
                    { label: 'Roadmap', href: '/roadmap' },
                    { label: 'Suggestions', href: '/suggestions' },
                    { label: 'FAQ', href: '/faq' },
                    { label: 'Contact', href: '/contact' },
                  ].map((item) =>
                    item.href === '/roadmap' ? (
                      <a
                        key={item.href}
                        href={toAppHref('/roadmap')}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-white/68 hover:text-white transition-colors cursor-pointer"
                      >
                        {item.label}
                      </a>
                    ) : (
                      <button
                        key={item.href}
                        type="button"
                        onClick={() => go(item.href)}
                        className="text-xs text-white/68 hover:text-white transition-colors cursor-pointer"
                      >
                        {item.label}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="space-y-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/45">
                  Legal
                </p>
                <div className="flex flex-col items-start gap-2">
                  <button
                    type="button"
                    onClick={() => go('/privacy')}
                    className="text-xs text-white/68 hover:text-white transition-colors cursor-pointer"
                  >
                    Privacy Policy
                  </button>
                  <button
                    type="button"
                    onClick={() => go('/terms')}
                    className="text-xs text-white/68 hover:text-white transition-colors cursor-pointer"
                  >
                    Terms of Service
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-white/48">
            <p>© {new Date().getFullYear()} {brandName}. Giving Buffer the tools it needs.</p>
            <p className="text-[11px]">Responsive web & PWA live · Android release app coming soon</p>
          </div>
        </div>
      </footer>
    </div>
  );
};
