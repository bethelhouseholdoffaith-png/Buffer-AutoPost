import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  CheckCircle2,
  Film,
  HelpCircle,
  MessageSquarePlus,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import type {
  WebsitePageContent,
  WebsitePageSlug,
  WebsiteSiteSettings,
} from '../../types/platform';
import { DEFAULT_SITE_SETTINGS, DEFAULT_WEBSITE_PAGES } from '../../../server/defaultSiteContent';
import { VERIFIED_BUFFER_PLATFORMS } from '../../../server/billingConfig';
import { fetchPublicWebsitePage } from '../../services/studioApi';
import { useAppearance } from '../../context/AppearanceContext';
import { isExternalHref, navigateToPath, toAppHref } from '../../utils/router';
import { PlatformIcon } from '../../components/PlatformIcon';
import { SectionRenderer } from './SectionRenderer';
import { WebsiteLayout } from './WebsiteLayout';
import { DashboardProductPreview } from './DashboardProductPreview';
import { PricingSection } from './PricingSection';

interface PublicWebsiteProps {
  slug: WebsitePageSlug;
  isAuthenticated: boolean;
  userDisplayName?: string;
  userEmail?: string;
  onNavigate?: (path: string) => void;
}

const AI_CAPABILITY_CARDS = [
  {
    name: 'Cloudflare Workers AI',
    mode: 'Server-hosted',
    capabilities: 'Text generation & YouTube SEO Title Studio',
    videoSupport: 'Does not analyze video files',
    notes: 'Ready out of the box using server credentials—no extra API key needed from you.',
  },
  {
    name: 'Google Gemini',
    mode: 'Bring Your Own Key',
    capabilities: 'Full video file analysis + SEO Title Studio',
    videoSupport: 'Analyzes dialogue, visuals & pacing',
    notes: 'Uploaded MP4, MOV, or WebM clips are inspected via the Gemini Files API with your encrypted key.',
  },
  {
    name: 'OpenAI & DeepSeek',
    mode: 'Bring Your Own Key',
    capabilities: 'YouTube SEO Title Studio text drafting',
    videoSupport: 'Text & title prompts only',
    notes: 'Connect either encrypted API key in Account Settings to switch generators inside Title Studio.',
  },
];

export const PublicWebsite: React.FC<PublicWebsiteProps> = ({
  slug,
  isAuthenticated,
  userDisplayName,
  userEmail,
  onNavigate,
}) => {
  const { effectiveReduceMotion } = useAppearance();
  const [settings, setSettings] = useState<WebsiteSiteSettings>(DEFAULT_SITE_SETTINGS);
  const [page, setPage] = useState<WebsitePageContent>(DEFAULT_WEBSITE_PAGES[slug]);

  const go = (path: string) => {
    if (isExternalHref(path)) {
      window.location.href = path;
      return;
    }
    if (onNavigate) onNavigate(path);
    else navigateToPath(path);
  };

  useEffect(() => {
    let active = true;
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
        // Offline / GitHub Pages static fallback keeps bundled BufferPlus defaults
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
    <WebsiteLayout
      activePath={currentPath}
      isAuthenticated={isAuthenticated}
      userDisplayName={userDisplayName}
      brandName={settings.brandName || 'BufferPlus'}
      footerNote={settings.footerNote}
      onNavigate={go}
    >
      <AnimatePresence mode="wait">
        <motion.div
          key={slug}
          initial={effectiveReduceMotion ? undefined : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={effectiveReduceMotion ? undefined : { opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="space-y-12"
        >
          {/* CMS-Backed Primary Page Sections */}
          <SectionRenderer
            sections={page.sections}
            theme={activeTheme}
            reduceMotion={effectiveReduceMotion}
            onNavigate={go}
            defaultEmail={userEmail}
            defaultName={userDisplayName}
          />

          {/* Interactive BufferPlus Product Preview + Platform & AI Sections on Home */}
          {slug === 'home' && (
            <>
              <section className="space-y-4">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/50">
                      Workspace Tour
                    </p>
                    <h2 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight mt-1">
                      Designed for fast daily publishing.
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => go('/docs')}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-white/75 hover:text-white cursor-pointer"
                  >
                    <span>Read setup guide</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                <DashboardProductPreview />
              </section>

              {/* Supported Social Channels */}
              <section className="frosted-glass rounded-[28px] border border-white/[0.12] p-6 sm:p-10 space-y-6">
                <div className="max-w-2xl space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/50">
                    Buffer Integrations
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight">
                    Publish across every Buffer-connected network.
                  </h2>
                  <p className="text-sm sm:text-base text-white/68 leading-relaxed">
                    BufferPlus dynamically exposes the social channels configured in your connected Buffer account—no manual duplicate setup required.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  {VERIFIED_BUFFER_PLATFORMS.map((platform) => (
                    <div
                      key={platform.id}
                      className="solid-surface rounded-2xl p-4 border border-white/[0.08] space-y-2"
                    >
                      <div className="flex items-center gap-2.5">
                        <PlatformIcon service={platform.id} size={22} />
                        <span className="text-sm font-semibold text-white">{platform.name}</span>
                      </div>
                      <p className="text-xs text-white/62 leading-relaxed">{platform.notes}</p>
                    </div>
                  ))}
                </div>
              </section>

              {/* Verified AI Providers & Video Understanding */}
              <section className="space-y-5">
                <div className="max-w-2xl space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/50">
                    Hybrid AI Capabilities
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight">
                    Clear separation between text generation and real video analysis.
                  </h2>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                  {AI_CAPABILITY_CARDS.map((card) => (
                    <div
                      key={card.name}
                      className="frosted-glass rounded-3xl p-6 border border-white/[0.12] flex flex-col gap-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/50">
                          {card.mode}
                        </span>
                        <Sparkles className="w-4 h-4 text-white/65" />
                      </div>
                      <h3 className="text-lg font-semibold text-white">{card.name}</h3>
                      <p className="text-xs font-medium text-emerald-300">{card.capabilities}</p>
                      <p className="text-xs text-white/55">{card.videoSupport}</p>
                      <p className="text-xs sm:text-sm text-white/70 leading-relaxed mt-auto pt-2 border-t border-white/[0.08]">
                        {card.notes}
                      </p>
                    </div>
                  ))}
                </div>
              </section>

              {/* Mobile & Coming Soon Android Section */}
              <section className="frosted-glass rounded-[28px] border border-white/[0.12] p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                <div className="lg:col-span-8 space-y-3">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/50">
                    Mobile Access
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight">
                    Works on mobile browsers today. Android app coming soon.
                  </h2>
                  <p className="text-sm sm:text-base text-white/70 leading-relaxed">
                    Access your queue, analytics, and settings cleanly from iOS and Android browsers or install the Progressive Web App directly to your home screen. A signed Android release APK / Play Store distribution is actively in progress and tracked on our public roadmap.
                  </p>
                </div>
                <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col gap-3 lg:items-end">
                  <a
                    href={toAppHref('/roadmap')}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-3 text-sm font-semibold bg-white text-[#0C0D10] hover:bg-white/90 transition-colors cursor-pointer"
                  >
                    <Smartphone className="w-4 h-4" />
                    <span>View Release Roadmap</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => go('/faq')}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-3 text-sm font-medium bg-white/[0.08] border border-white/[0.14] text-white hover:bg-white/[0.14] transition-colors cursor-pointer"
                  >
                    <HelpCircle className="w-4 h-4" />
                    <span>Read Mobile FAQ</span>
                  </button>
                </div>
              </section>
            </>
          )}

          {/* Features Deep Breakdown */}
          {slug === 'features' && (
            <>
              <section className="frosted-glass rounded-[28px] border border-white/[0.12] p-6 sm:p-10 space-y-6">
                <div className="max-w-2xl space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/50">
                    Supported Social Networks
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-semibold text-white">
                    Channels verified against Buffer GraphQL
                  </h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  {VERIFIED_BUFFER_PLATFORMS.map((platform) => (
                    <div
                      key={platform.id}
                      className="solid-surface rounded-2xl p-4 border border-white/[0.08] space-y-2"
                    >
                      <div className="flex items-center gap-2.5">
                        <PlatformIcon service={platform.id} size={22} />
                        <span className="text-sm font-semibold text-white">{platform.name}</span>
                      </div>
                      <p className="text-xs text-white/62 leading-relaxed">{platform.notes}</p>
                    </div>
                  ))}
                </div>
              </section>

              <section className="frosted-glass rounded-[28px] border border-white/[0.12] p-6 sm:p-10 space-y-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div className="max-w-2xl space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/50">
                      AI & Video Architecture
                    </p>
                    <h2 className="text-2xl sm:text-3xl font-semibold text-white">
                      Honest capability split across providers
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => go('/docs/using-ai-title-generation')}
                    className="text-xs font-medium text-white/75 hover:text-white cursor-pointer"
                  >
                    AI Title & Video Docs →
                  </button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                  {AI_CAPABILITY_CARDS.map((card) => (
                    <div
                      key={card.name}
                      className="solid-surface rounded-2xl p-5 border border-white/[0.1] space-y-2.5"
                    >
                      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/45">
                        {card.mode}
                      </p>
                      <h3 className="text-base font-semibold text-white">{card.name}</h3>
                      <p className="text-xs text-emerald-300 font-medium">{card.capabilities}</p>
                      <p className="text-xs text-white/55">{card.videoSupport}</p>
                      <p className="text-xs text-white/68 leading-relaxed pt-1">{card.notes}</p>
                    </div>
                  ))}
                </div>
              </section>

              <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="frosted-glass rounded-3xl p-6 border border-white/[0.12] space-y-3">
                  <div className="flex items-center gap-2 text-emerald-300 text-xs font-semibold">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Available Today</span>
                  </div>
                  <h3 className="text-lg font-semibold text-white">Core Studio & Organization Workflows</h3>
                  <ul className="space-y-2 text-xs sm:text-sm text-white/70">
                    <li>• Guided 4-step upload wizard with next open Buffer slot calculation</li>
                    <li>• Current-month published history import using verified sentAt timestamps</li>
                    <li>• Multi-user organizations (Owner, Admin, Editor, Viewer) with expiring invite links</li>
                    <li>• Cloud-synced Appearance Studio & Turso/IndexedDB custom wallpapers</li>
                  </ul>
                </div>

                <div className="frosted-glass rounded-3xl p-6 border border-white/[0.12] space-y-3">
                  <div className="flex items-center gap-2 text-amber-300 text-xs font-semibold">
                    <Film className="w-4 h-4" />
                    <span>Coming Soon</span>
                  </div>
                  <h3 className="text-lg font-semibold text-white">Upcoming Distribution & Billing Releases</h3>
                  <ul className="space-y-2 text-xs sm:text-sm text-white/70">
                    <li>• Signed Android APK & Google Play distribution (debug build pipeline already active)</li>
                    <li>• Self-serve Stripe subscription activation once merchant price IDs are enabled</li>
                    <li>• Extended multi-month analytics export reports</li>
                  </ul>
                  <button
                    type="button"
                    onClick={() => go('/suggestions')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-white pt-1 cursor-pointer hover:underline"
                  >
                    <MessageSquarePlus className="w-3.5 h-3.5" />
                    <span>Submit a feature suggestion</span>
                  </button>
                </div>
              </section>
            </>
          )}

          {/* Interactive Monthly / Yearly Pricing Matrix */}
          {slug === 'pricing' && (
            <PricingSection isAuthenticated={isAuthenticated} onNavigate={go} />
          )}

          {/* Contact Helpful Quick Links */}
          {slug === 'contact' && (
            <section className="frosted-glass rounded-3xl border border-white/[0.12] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-white">Looking for self-serve answers or want to suggest a feature?</p>
                <p className="text-xs text-white/65">
                  Browse step-by-step documentation, read our FAQ, or submit product suggestions directly.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => go('/docs')}
                  className="px-4 py-2 rounded-xl bg-white/[0.08] border border-white/[0.14] text-xs font-medium text-white hover:bg-white/[0.14] cursor-pointer"
                >
                  Docs
                </button>
                <button
                  type="button"
                  onClick={() => go('/faq')}
                  className="px-4 py-2 rounded-xl bg-white/[0.08] border border-white/[0.14] text-xs font-medium text-white hover:bg-white/[0.14] cursor-pointer"
                >
                  FAQ
                </button>
                <button
                  type="button"
                  onClick={() => go('/suggestions')}
                  className="px-4 py-2 rounded-xl bg-white text-[#0C0D10] text-xs font-semibold hover:bg-white/90 cursor-pointer"
                >
                  Suggestions
                </button>
              </div>
            </section>
          )}
        </motion.div>
      </AnimatePresence>
    </WebsiteLayout>
  );
};
