import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, Check, Copy, FileText, ShieldCheck, AlertCircle } from 'lucide-react';
import {
  LEGAL_EFFECTIVE_DATE,
  LEGAL_LAST_UPDATED,
  LEGAL_POLICY_VERSION,
  PRIVACY_POLICY_DOCUMENT,
  TERMS_OF_SERVICE_DOCUMENT,
} from './legalContent';
import { useAppearance } from '../../context/AppearanceContext';
import { LiquidGlassSurface } from '../../components/LiquidGlassSurface';
import { LiquidGlassButton } from '../../components/LiquidGlassButton';
import { BufferPlusLogo } from '../../components/BufferPlusLogo';

interface LegalPageProps {
  page: 'privacy' | 'terms';
  onNavigate: (path: string) => void;
  isAuthenticated?: boolean;
}

export const LegalPage: React.FC<LegalPageProps> = ({
  page,
  onNavigate,
  isAuthenticated = false,
}) => {
  const doc = page === 'privacy' ? PRIVACY_POLICY_DOCUMENT : TERMS_OF_SERVICE_DOCUMENT;
  const { appearance, isLight, effectiveReduceMotion } = useAppearance();
  const osReducedMotion = useReducedMotion();
  const reduceMotion = effectiveReduceMotion || Boolean(osReducedMotion);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    document.title = `${doc.title} — BufferPlus`;
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [doc.title]);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="min-h-screen w-full relative z-10 text-[var(--text-primary)] flex flex-col">
      {/* Sticky Liquid Glass Header */}
      <header className="sticky top-0 z-30 px-4 sm:px-6 pt-3 sm:pt-4">
        <div className="max-w-5xl mx-auto">
          <LiquidGlassSurface
            material="liquid"
            enabled={appearance.enableLiquidGlass}
            isLight={isLight}
            elevated
            className="px-4 sm:px-5 h-14 flex items-center justify-between gap-3 rounded-[18px]"
            style={{ borderRadius: '18px' }}
          >
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => onNavigate('/')}
                className="flex items-center gap-2 shrink-0 cursor-pointer group"
                aria-label="BufferPlus home"
              >
                <div className="w-7 h-7 rounded-[9px] bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center transition-transform group-hover:scale-[1.03]">
                  <BufferPlusLogo size={17} />
                </div>
                <span className="hidden sm:inline text-[13.5px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                  BufferPlus
                </span>
              </button>
              <span className="text-[13px] font-medium text-[var(--text-tertiary)]">
                ·
              </span>
              <span className="text-[13px] font-semibold truncate">
                {doc.title}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate(page === 'privacy' ? '/terms' : '/privacy')}
                className="px-3 py-1.5 rounded-[10px] text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] transition-colors cursor-pointer"
              >
                {page === 'privacy' ? 'Terms of Service' : 'Privacy Policy'}
              </button>
              <LiquidGlassButton
                variant="secondary"
                size="sm"
                isLight={isLight}
                liquidGlass={appearance.enableLiquidGlass}
                icon={copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                onClick={handleCopyUrl}
              >
                {copiedLink ? 'Copied' : 'Copy Link'}
              </LiquidGlassButton>
            </div>
          </LiquidGlassSurface>
        </div>
      </header>

      <main className="flex-1 px-4 sm:px-6 py-8 sm:py-12">
        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0.1 : 0.62, ease: [0.22, 1, 0.36, 1] }}
          className="max-w-5xl mx-auto space-y-6"
        >
          {/* Draft Review Notice */}
          <div
            role="note"
            className="rounded-[16px] border border-[color-mix(in_srgb,var(--semantic-amber)_35%,transparent)] bg-[var(--semantic-amber-soft)] px-4 py-3.5 flex items-start gap-3 text-[12.5px] leading-relaxed"
          >
            <AlertCircle className="w-4 h-4 text-[var(--semantic-amber)] shrink-0 mt-0.5" />
            <div className="space-y-0.5 text-[var(--text-primary)]">
              <p className="font-semibold">Draft document — attorney review required</p>
              <p className="text-[var(--text-secondary)]">
                Technical practices reflect the current BufferPlus codebase. Replace all{' '}
                <code className="font-mono text-[11.5px]">[PLACEHOLDER]</code> entries with your verified legal entity, address, contact email, retention periods, and governing law before publishing live.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
            {/* Table of Contents */}
            <aside className="lg:sticky lg:top-24">
              <LiquidGlassSurface
                material="frosted"
                enabled={appearance.enableLiquidGlass}
                isLight={isLight}
                className="p-4 space-y-3"
              >
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                  Contents
                </p>
                <nav className="flex flex-col gap-1" aria-label="Document sections">
                  {doc.sections.map((section) => (
                    <a
                      key={section.id}
                      href={`#${section.id}`}
                      className="text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] px-2.5 py-1.5 rounded-[8px] transition-colors"
                    >
                      {section.heading}
                    </a>
                  ))}
                </nav>
              </LiquidGlassSurface>
            </aside>

            {/* Legal Document Body */}
            <article className="lg:col-span-3">
              <LiquidGlassSurface
                material="frosted"
                enabled={appearance.enableLiquidGlass}
                isLight={isLight}
                className="p-6 sm:p-9 space-y-8"
              >
                <header className="space-y-3 pb-6 border-b border-[var(--divider-subtle)]">
                  <div className="inline-flex items-center gap-2 text-[12px] font-medium text-[var(--accent)]">
                    {page === 'privacy' ? (
                      <ShieldCheck className="w-4 h-4" />
                    ) : (
                      <FileText className="w-4 h-4" />
                    )}
                    <span>BufferPlus Legal</span>
                  </div>
                  <h1 className="text-[28px] sm:text-[34px] apple-title text-[var(--text-primary)]">
                    {doc.title}
                  </h1>
                  <p className="text-[14px] text-[var(--text-secondary)] leading-relaxed">
                    {doc.subtitle}
                  </p>
                  <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-[12px] text-[var(--text-tertiary)] pt-1">
                    <span>Effective: {LEGAL_EFFECTIVE_DATE}</span>
                    <span>Last Updated: {LEGAL_LAST_UPDATED}</span>
                    <span>Version: {LEGAL_POLICY_VERSION}</span>
                  </div>
                </header>

                <div className="space-y-7">
                  {doc.sections.map((section) => (
                    <section key={section.id} id={section.id} className="space-y-3 scroll-mt-24">
                      <h2 className="text-[17px] apple-section-title text-[var(--text-primary)]">
                        {section.heading}
                      </h2>
                      {section.paragraphs.map((p, idx) => (
                        <p
                          key={idx}
                          className="text-[13.5px] leading-relaxed text-[var(--text-secondary)]"
                        >
                          {p}
                        </p>
                      ))}
                      {section.bullets && section.bullets.length > 0 && (
                        <ul className="space-y-2 pl-5 list-disc text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
                          {section.bullets.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      )}
                    </section>
                  ))}
                </div>

                <footer className="pt-6 border-t border-[var(--divider-subtle)] flex flex-wrap items-center justify-between gap-3 text-[12px] text-[var(--text-tertiary)]">
                  <span>BufferPlus · Draft Policy ({LEGAL_POLICY_VERSION})</span>
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => onNavigate('/privacy')}
                      className={`hover:text-[var(--text-primary)] cursor-pointer ${
                        page === 'privacy' ? 'text-[var(--text-primary)] font-semibold' : ''
                      }`}
                    >
                      Privacy Policy
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('/terms')}
                      className={`hover:text-[var(--text-primary)] cursor-pointer ${
                        page === 'terms' ? 'text-[var(--text-primary)] font-semibold' : ''
                      }`}
                    >
                      Terms of Service
                    </button>
                  </div>
                </footer>
              </LiquidGlassSurface>
            </article>
          </div>
        </motion.div>
      </main>
    </div>
  );
};
