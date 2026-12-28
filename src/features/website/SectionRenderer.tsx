import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  BarChart3,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Globe,
  KeyRound,
  Layers,
  Lock,
  Mail,
  Send,
  ShieldCheck,
  Sparkles,
  Upload,
  Users,
  Video,
  Zap,
} from 'lucide-react';
import type {
  WebsiteButton,
  WebsiteSection,
  WebsiteSectionBackground,
  WebsiteThemeConfig,
} from '../../types/platform';
import { submitContactForm } from '../../services/studioApi';
import { isExternalHref, navigateToPath, toAppHref } from '../../utils/router';
import { resolveWebsiteMediaUrl } from './mediaMap';

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  upload: Upload,
  sparkles: Sparkles,
  calendar: Calendar,
  chart: BarChart3,
  users: Users,
  layers: Layers,
  shield: ShieldCheck,
  lock: Lock,
  key: KeyRound,
  zap: Zap,
  globe: Globe,
  mail: Mail,
  video: Video,
};

function getSafeHref(raw?: string): string {
  if (!raw) return '/';
  const t = raw.trim();
  if (/^https?:\/\//i.test(t) || /^mailto:/i.test(t)) return t;
  if (t.startsWith('/') && !t.startsWith('//')) return t;
  return '/';
}

function getHeadingFontClass(theme?: WebsiteThemeConfig): string {
  if (theme?.headingFont === 'editorial') return 'font-serif tracking-tight';
  if (theme?.headingFont === 'geometric') return 'tracking-[-0.03em]';
  return 'tracking-[-0.025em]';
}

function getSectionSurfaceClass(bg: WebsiteSectionBackground = 'transparent', theme?: WebsiteThemeConfig): string {
  const isSolid = theme?.surfaceStyle === 'solid';
  switch (bg) {
    case 'glass':
      return isSolid
        ? 'bg-[#121620]/95 border border-white/10 shadow-[0_24px_60px_rgba(0,0,0,0.45)]'
        : 'liquid-glass border border-white/[0.14] shadow-[0_28px_70px_rgba(0,0,0,0.38)]';
    case 'dark':
      return 'bg-[#080c14]/75 backdrop-blur-xl border border-white/[0.08] shadow-[0_20px_50px_rgba(0,0,0,0.42)]';
    case 'accent':
      return 'bg-[#14161D]/90 backdrop-blur-md border border-white/[0.14] shadow-[0_14px_36px_rgba(0,0,0,0.34)]';
    case 'wallpaper':
      return 'bg-white/[0.04] backdrop-blur-md border border-white/[0.10]';
    default:
      return '';
  }
}

interface ActionButtonProps {
  button?: WebsiteButton;
  accentColor?: string;
  onNavigate?: (path: string) => void;
  previewMode?: boolean;
}

const ActionButton: React.FC<ActionButtonProps> = ({ button, accentColor, onNavigate, previewMode }) => {
  if (!button || !button.label) return null;
  const href = getSafeHref(button.href);
  const external = isExternalHref(href);
  const openInNewTab = external || href === '/roadmap' || href.startsWith('/roadmap/');

  const variantClasses =
    button.variant === 'accent'
      ? 'text-white border border-white/25 shadow-[0_12px_30px_rgba(10,132,255,0.35),inset_0_1px_0_rgba(255,255,255,0.35)] hover:brightness-110'
      : button.variant === 'primary'
      ? 'bg-white text-[#0b101a] border border-white/60 shadow-[0_10px_28px_rgba(0,0,0,0.28)] hover:bg-white/90'
      : button.variant === 'ghost'
      ? 'text-white/85 hover:text-white hover:bg-white/10 border border-transparent'
      : 'bg-white/[0.09] text-white border border-white/[0.18] backdrop-blur-xl hover:bg-white/[0.16] shadow-[0_8px_24px_rgba(0,0,0,0.22),inset_0_1px_0_rgba(255,255,255,0.22)]';

  const handleClick = (e: React.MouseEvent) => {
    if (previewMode) {
      e.preventDefault();
      return;
    }
    if (!openInNewTab) {
      e.preventDefault();
      if (onNavigate) onNavigate(href);
      else navigateToPath(href);
    }
  };

  return (
    <a
      href={toAppHref(href)}
      onClick={handleClick}
      target={openInNewTab ? '_blank' : undefined}
      rel={openInNewTab ? 'noopener noreferrer' : undefined}
      className={`inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-3 text-sm font-semibold transition-all duration-200 active:scale-[0.98] whitespace-nowrap cursor-pointer ${variantClasses}`}
      style={
        button.variant === 'accent'
          ? { backgroundColor: accentColor || '#0A84FF' }
          : undefined
      }
    >
      <span>{button.label}</span>
      {button.variant !== 'ghost' && <ArrowRight className="w-4 h-4 opacity-85" />}
    </a>
  );
};

const ContactFormBlock: React.FC<{
  section: WebsiteSection;
  accentColor: string;
  previewMode?: boolean;
  defaultEmail?: string;
  defaultName?: string;
}> = ({ section, accentColor, previewMode, defaultEmail = '', defaultName = '' }) => {
  const initialCategory = (() => {
    if (typeof window === 'undefined') return 'general' as const;
    const raw = new URLSearchParams(window.location.search).get('category')?.toLowerCase();
    if (raw === 'technical' || raw === 'bug' || raw === 'billing' || raw === 'feature') {
      return raw;
    }
    return 'general' as const;
  })();

  const [name, setName] = useState(defaultName);
  const [email, setEmail] = useState(defaultEmail);
  const [category, setCategory] = useState<'general' | 'technical' | 'bug' | 'billing' | 'feature'>(
    initialCategory
  );
  const [subject, setSubject] = useState('');
  const [company, setCompany] = useState('');
  const [message, setMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (previewMode) {
      setFeedback({ kind: 'ok', text: 'Preview mode: messages are saved when viewing the live site.' });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await submitContactForm({
        name,
        email,
        category,
        subject,
        company,
        message,
        website: honeypot,
      });
      if (res.success) {
        const refText = res.id ? ` Reference ID: ${res.id.slice(0, 8)}.` : '';
        setFeedback({
          kind: 'ok',
          text: `${res.message || 'Your message has been saved.'}${refText}`,
        });
        setSubject('');
        setCompany('');
        setMessage('');
      } else {
        setFeedback({ kind: 'err', text: res.error || 'Could not send message. Please try again.' });
      }
    } catch {
      setFeedback({ kind: 'err', text: 'Unable to reach the server right now. Please try again shortly.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
      <div className="lg:col-span-5 space-y-4">
        {section.eyebrow && (
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/55">
            {section.eyebrow}
          </p>
        )}
        <h2 className="text-3xl sm:text-4xl font-semibold text-white leading-tight">{section.heading}</h2>
        {section.subheading && <p className="text-base text-white/72 leading-relaxed">{section.subheading}</p>}
        {section.body && <p className="text-sm text-white/60 leading-relaxed pt-1">{section.body}</p>}
        <div className="solid-surface rounded-2xl p-4 space-y-2 border border-white/[0.1] text-xs text-white/65">
          <p className="font-semibold text-white/85">How support requests are handled</p>
          <p className="leading-relaxed">
            Every valid inquiry is stored in the BufferPlus database for admin review. Direct email notifications dispatch when server mail delivery is configured.
          </p>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="lg:col-span-7 frosted-glass rounded-3xl p-6 sm:p-8 border border-white/[0.15] space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.35)]"
      >
        {/* Honeypot anti-spam trap */}
        <div className="hidden" aria-hidden="true">
          <label>
            Website
            <input
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-white/75">Name</span>
            <input
              type="text"
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              className="w-full rounded-xl bg-black/30 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder-white/35 focus:outline-none focus:border-white/50 transition-colors"
            />
          </label>
          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-white/75">Reply Email</span>
            <input
              type="email"
              required
              maxLength={160}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              className="w-full rounded-xl bg-black/30 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder-white/35 focus:outline-none focus:border-white/50 transition-colors"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-white/75">Category</span>
            <select
              value={category}
              onChange={(e) =>
                setCategory(
                  e.target.value as 'general' | 'technical' | 'bug' | 'billing' | 'feature'
                )
              }
              className="w-full rounded-xl bg-black/40 border border-white/15 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-white/50 transition-colors"
            >
              <option value="general">General question</option>
              <option value="technical">Technical support</option>
              <option value="bug">Bug report</option>
              <option value="billing">Billing question</option>
              <option value="feature">Feature request</option>
            </select>
          </label>

          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-white/75">Organization (optional)</span>
            <input
              type="text"
              maxLength={120}
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="Studio, team, or brand"
              className="w-full rounded-xl bg-black/30 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder-white/35 focus:outline-none focus:border-white/50 transition-colors"
            />
          </label>
        </div>

        <label className="space-y-1.5 block">
          <span className="text-xs font-medium text-white/75">Subject</span>
          <input
            type="text"
            required
            maxLength={140}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Brief summary of your question or issue"
            className="w-full rounded-xl bg-black/30 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder-white/35 focus:outline-none focus:border-white/50 transition-colors"
          />
        </label>

        <label className="space-y-1.5 block">
          <span className="text-xs font-medium text-white/75">Message</span>
          <textarea
            required
            rows={4}
            maxLength={3000}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Share details, relevant steps, or questions about BufferPlus..."
            className="w-full rounded-xl bg-black/30 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder-white/35 focus:outline-none focus:border-white/50 transition-colors resize-y"
          />
        </label>

        {feedback && (
          <div
            role="status"
            className={`rounded-xl px-4 py-3 text-sm flex items-center gap-2.5 border ${
              feedback.kind === 'ok'
                ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
                : 'bg-rose-500/15 border-rose-400/30 text-rose-200'
            }`}
          >
            {feedback.kind === 'ok' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
            <span>{feedback.text}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center justify-center gap-2 rounded-2xl px-6 py-3 text-sm font-semibold text-[#0C0D10] bg-white hover:bg-white/90 active:scale-[0.98] transition-all disabled:opacity-60 cursor-pointer"
        >
          <Send className="w-4 h-4" />
          <span>{submitting ? 'Sending...' : 'Send Message'}</span>
        </button>
      </form>
    </div>
  );
};

interface FaqItemProps {
  title: string;
  description: string;
}

const FaqAccordionItem: React.FC<FaqItemProps> = ({ title, description }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="frosted-glass rounded-2xl border border-white/[0.12] overflow-hidden transition-colors hover:border-white/[0.22]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left cursor-pointer"
      >
        <span className="text-sm sm:text-base font-medium text-white">{title}</span>
        <ChevronDown
          className={`w-4 h-4 text-white/65 shrink-0 transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>
      {open && (
        <div className="px-5 pb-4 text-sm text-white/70 leading-relaxed border-t border-white/[0.06] pt-3">
          {description}
        </div>
      )}
    </div>
  );
};

export interface SectionRendererProps {
  sections: WebsiteSection[];
  theme?: WebsiteThemeConfig;
  reduceMotion?: boolean;
  onNavigate?: (path: string) => void;
  previewMode?: boolean;
  selectedSectionId?: string | null;
  onSelectSection?: (id: string) => void;
  defaultEmail?: string;
  defaultName?: string;
}

export const SectionRenderer: React.FC<SectionRendererProps> = ({
  sections,
  theme,
  reduceMotion = false,
  onNavigate,
  previewMode = false,
  selectedSectionId,
  onSelectSection,
  defaultEmail,
  defaultName,
}) => {
  const defaultAccent = theme?.accentColor || '#0A84FF';
  const headingFont = getHeadingFontClass(theme);

  return (
    <div className="space-y-8 sm:space-y-12">
      {sections.map((section, idx) => {
        const accent = section.accentColor || defaultAccent;
        const resolvedImg = resolveWebsiteMediaUrl(section.imageUrl);
        const surfaceClass = getSectionSurfaceClass(section.background || 'transparent', theme);
        const hasBox = Boolean(surfaceClass);
        const isSelected = previewMode && selectedSectionId === section.id;

        const motionProps = reduceMotion
          ? {}
          : {
              initial: { opacity: 0, y: 18 },
              whileInView: { opacity: 1, y: 0 },
              viewport: { once: true, amount: 0.15 },
              transition: { duration: 0.48, delay: Math.min(idx * 0.04, 0.16), ease: [0.22, 1, 0.36, 1] as [number, number, number, number] },
            };

        const wrapperProps = previewMode && onSelectSection
          ? {
              onClick: (e: React.MouseEvent) => {
                e.stopPropagation();
                onSelectSection(section.id);
              },
            }
          : {};

        return (
          <motion.section
            key={section.id}
            {...motionProps}
            {...wrapperProps}
            className={`relative rounded-[28px] transition-all duration-200 ${
              hasBox ? `${surfaceClass} p-6 sm:p-10 lg:p-12` : 'py-6 sm:py-10 px-2 sm:px-4'
            } ${
              previewMode
                ? `cursor-pointer ${
                    isSelected
                      ? 'ring-2 ring-[#0A84FF] ring-offset-2 ring-offset-[#0a0f1c]/70'
                      : 'hover:ring-1 hover:ring-white/30'
                  }`
                : ''
            }`}
          >
            {section.type === 'hero' && (
              <div
                className={`grid grid-cols-1 ${
                  resolvedImg ? 'lg:grid-cols-12 gap-8 lg:gap-12 items-center' : 'max-w-3xl mx-auto text-center'
                }`}
              >
                <div
                  className={`${
                    resolvedImg
                      ? section.imagePosition === 'left'
                        ? 'lg:col-span-6 lg:order-2'
                        : 'lg:col-span-6'
                      : ''
                  } space-y-5`}
                >
                  {section.eyebrow && (
                    <p
                      className="text-xs font-semibold uppercase tracking-[0.22em]"
                      style={{ color: accent }}
                    >
                      {section.eyebrow}
                    </p>
                  )}
                  <h1
                    className={`text-4xl sm:text-5xl lg:text-[3.4rem] font-semibold text-white leading-[1.06] ${headingFont}`}
                    style={section.textColor ? { color: section.textColor } : undefined}
                  >
                    {section.heading}
                  </h1>
                  {section.subheading && (
                    <p className="text-base sm:text-lg text-white/75 leading-relaxed max-w-xl">
                      {section.subheading}
                    </p>
                  )}
                  <div
                    className={`flex flex-wrap items-center gap-3 pt-2 ${
                      !resolvedImg ? 'justify-center' : ''
                    }`}
                  >
                    <ActionButton
                      button={section.primaryButton}
                      accentColor={accent}
                      onNavigate={onNavigate}
                      previewMode={previewMode}
                    />
                    <ActionButton
                      button={section.secondaryButton}
                      accentColor={accent}
                      onNavigate={onNavigate}
                      previewMode={previewMode}
                    />
                  </div>
                </div>

                {resolvedImg && (
                  <div
                    className={`lg:col-span-6 ${
                      section.imagePosition === 'left' ? 'lg:order-1' : ''
                    }`}
                  >
                    <div className="relative rounded-[24px] overflow-hidden border border-white/[0.16] shadow-[0_30px_70px_rgba(0,0,0,0.48)] aspect-[16/10] bg-black/30">
                      <img
                        src={resolvedImg}
                        alt={section.imageAlt || section.heading}
                        className="w-full h-full object-cover"
                      />
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-white/[0.06]" />
                    </div>
                  </div>
                )}
              </div>
            )}

            {section.type === 'feature_grid' && (
              <div className="space-y-8">
                <div className="max-w-2xl space-y-3">
                  {section.eyebrow && (
                    <p className="text-xs font-semibold uppercase tracking-[0.22em]" style={{ color: accent }}>
                      {section.eyebrow}
                    </p>
                  )}
                  <h2 className={`text-3xl sm:text-4xl font-semibold text-white leading-tight ${headingFont}`}>
                    {section.heading}
                  </h2>
                  {section.subheading && (
                    <p className="text-base text-white/70 leading-relaxed">{section.subheading}</p>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {(section.items || []).map((item) => {
                    const IconComp = ICON_MAP[item.icon || 'sparkles'] || Sparkles;
                    return (
                      <div
                        key={item.id}
                        className="frosted-glass rounded-2xl p-6 border border-white/[0.12] hover:border-white/[0.22] transition-colors duration-150 flex flex-col gap-3"
                      >
                        <div className="flex items-center justify-between">
                          <div
                            className="w-10 h-10 rounded-xl flex items-center justify-center border border-white/[0.18] bg-white/[0.08]"
                            style={{ color: accent }}
                          >
                            <IconComp className="w-5 h-5" />
                          </div>
                          {item.eyebrow && (
                            <span className="text-[11px] font-mono text-white/45 tracking-wider">
                              {item.eyebrow}
                            </span>
                          )}
                        </div>
                        <h3 className="text-base font-semibold text-white leading-snug pt-1">
                          {item.title}
                        </h3>
                        <p className="text-sm text-white/68 leading-relaxed">{item.description}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {section.type === 'showcase_split' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
                {resolvedImg && (
                  <div
                    className={`lg:col-span-6 ${
                      section.imagePosition === 'right' ? 'lg:order-2' : ''
                    }`}
                  >
                    <div className="relative rounded-[24px] overflow-hidden border border-white/[0.16] shadow-[0_26px_65px_rgba(0,0,0,0.45)] aspect-[4/3] bg-black/30">
                      <img
                        src={resolvedImg}
                        alt={section.imageAlt || section.heading}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </div>
                )}

                <div
                  className={`${resolvedImg ? 'lg:col-span-6' : 'lg:col-span-12 max-w-3xl'} ${
                    section.imagePosition === 'right' ? 'lg:order-1' : ''
                  } space-y-4`}
                >
                  {section.eyebrow && (
                    <p className="text-xs font-semibold uppercase tracking-[0.22em]" style={{ color: accent }}>
                      {section.eyebrow}
                    </p>
                  )}
                  <h2 className={`text-3xl sm:text-4xl font-semibold text-white leading-tight ${headingFont}`}>
                    {section.heading}
                  </h2>
                  {section.subheading && (
                    <p className="text-base text-white/78 leading-relaxed">{section.subheading}</p>
                  )}
                  {section.body && (
                    <p className="text-sm sm:text-base text-white/68 leading-relaxed">{section.body}</p>
                  )}
                  {(section.primaryButton || section.secondaryButton) && (
                    <div className="flex flex-wrap gap-3 pt-2">
                      <ActionButton
                        button={section.primaryButton}
                        accentColor={accent}
                        onNavigate={onNavigate}
                        previewMode={previewMode}
                      />
                      <ActionButton
                        button={section.secondaryButton}
                        accentColor={accent}
                        onNavigate={onNavigate}
                        previewMode={previewMode}
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {section.type === 'steps' && (
              <div className="space-y-8">
                <div className="max-w-2xl space-y-3">
                  {section.eyebrow && (
                    <p className="text-xs font-semibold uppercase tracking-[0.22em]" style={{ color: accent }}>
                      {section.eyebrow}
                    </p>
                  )}
                  <h2 className={`text-3xl sm:text-4xl font-semibold text-white leading-tight ${headingFont}`}>
                    {section.heading}
                  </h2>
                  {section.subheading && (
                    <p className="text-base text-white/70 leading-relaxed">{section.subheading}</p>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  {(section.items || []).map((item, i) => (
                    <div
                      key={item.id}
                      className="frosted-glass rounded-2xl p-6 border border-white/[0.13] space-y-3"
                    >
                      <span
                        className="inline-flex items-center justify-center w-9 h-9 rounded-full text-sm font-semibold border border-white/20 bg-white/[0.08]"
                        style={{ color: accent }}
                      >
                        {item.eyebrow || `0${i + 1}`}
                      </span>
                      <h3 className="text-base font-semibold text-white">{item.title}</h3>
                      <p className="text-sm text-white/68 leading-relaxed">{item.description}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {section.type === 'pricing_cards' && (
              <div className="space-y-8">
                <div className="max-w-2xl space-y-3">
                  {section.eyebrow && (
                    <p className="text-xs font-semibold uppercase tracking-[0.22em]" style={{ color: accent }}>
                      {section.eyebrow}
                    </p>
                  )}
                  <h2 className={`text-3xl sm:text-4xl font-semibold text-white leading-tight ${headingFont}`}>
                    {section.heading}
                  </h2>
                  {section.subheading && (
                    <p className="text-base text-white/70 leading-relaxed">{section.subheading}</p>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {(section.items || []).map((item) => (
                    <div
                      key={item.id}
                      className="frosted-glass rounded-3xl p-7 border border-white/[0.15] flex flex-col gap-5 shadow-[0_20px_50px_rgba(0,0,0,0.34)]"
                    >
                      <div className="space-y-1.5">
                        {item.eyebrow && (
                          <p className="text-xs uppercase tracking-[0.18em] font-semibold" style={{ color: accent }}>
                            {item.eyebrow}
                          </p>
                        )}
                        <h3 className="text-xl font-semibold text-white">{item.title}</h3>
                        {item.meta && <p className="text-lg font-medium text-white/90">{item.meta}</p>}
                        <p className="text-sm text-white/68 leading-relaxed pt-1">{item.description}</p>
                      </div>

                      {item.bullets && item.bullets.length > 0 && (
                        <ul className="space-y-2.5 flex-1">
                          {item.bullets.map((bullet, bIdx) => (
                            <li key={bIdx} className="flex items-start gap-2.5 text-sm text-white/80">
                              <Check className="w-4 h-4 shrink-0 mt-0.5" style={{ color: accent }} />
                              <span>{bullet}</span>
                            </li>
                          ))}
                        </ul>
                      )}

                      {item.button && (
                        <div className="pt-2">
                          <ActionButton
                            button={item.button}
                            accentColor={accent}
                            onNavigate={onNavigate}
                            previewMode={previewMode}
                          />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {section.type === 'faq' && (
              <div className="max-w-3xl mx-auto space-y-6">
                <div className="text-center space-y-2.5">
                  {section.eyebrow && (
                    <p className="text-xs font-semibold uppercase tracking-[0.22em]" style={{ color: accent }}>
                      {section.eyebrow}
                    </p>
                  )}
                  <h2 className={`text-3xl sm:text-4xl font-semibold text-white ${headingFont}`}>
                    {section.heading}
                  </h2>
                  {section.subheading && (
                    <p className="text-sm sm:text-base text-white/70">{section.subheading}</p>
                  )}
                </div>
                <div className="space-y-3">
                  {(section.items || []).map((item) => (
                    <FaqAccordionItem key={item.id} title={item.title} description={item.description} />
                  ))}
                </div>
              </div>
            )}

            {section.type === 'text_story' && (
              <div className="max-w-3xl space-y-4">
                {section.eyebrow && (
                  <p className="text-xs font-semibold uppercase tracking-[0.22em]" style={{ color: accent }}>
                    {section.eyebrow}
                  </p>
                )}
                <h2 className={`text-3xl sm:text-4xl font-semibold text-white leading-tight ${headingFont}`}>
                  {section.heading}
                </h2>
                {section.subheading && (
                  <p className="text-lg text-white/78 leading-relaxed">{section.subheading}</p>
                )}
                {section.body && (
                  <div className="text-sm sm:text-base text-white/70 leading-relaxed whitespace-pre-line">
                    {section.body}
                  </div>
                )}
              </div>
            )}

            {section.type === 'cta_banner' && (
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
                <div className="space-y-2 max-w-2xl">
                  {section.eyebrow && (
                    <p className="text-xs font-semibold uppercase tracking-[0.22em]" style={{ color: accent }}>
                      {section.eyebrow}
                    </p>
                  )}
                  <h2 className={`text-2xl sm:text-3xl font-semibold text-white ${headingFont}`}>
                    {section.heading}
                  </h2>
                  {section.subheading && (
                    <p className="text-sm sm:text-base text-white/75 leading-relaxed">
                      {section.subheading}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <ActionButton
                    button={section.primaryButton}
                    accentColor={accent}
                    onNavigate={onNavigate}
                    previewMode={previewMode}
                  />
                  <ActionButton
                    button={section.secondaryButton}
                    accentColor={accent}
                    onNavigate={onNavigate}
                    previewMode={previewMode}
                  />
                </div>
              </div>
            )}

            {section.type === 'contact_form' && (
              <ContactFormBlock
                section={section}
                accentColor={accent}
                previewMode={previewMode}
                defaultEmail={defaultEmail}
                defaultName={defaultName}
              />
            )}
          </motion.section>
        );
      })}
    </div>
  );
};
