import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, ChevronDown, Search } from 'lucide-react';
import { DOC_ARTICLES } from './docsData';
import { WebsiteLayout } from './WebsiteLayout';
import { navigateToPath } from '../../utils/router';

interface DocsPageProps {
  docSlug?: string;
  isAuthenticated: boolean;
  userDisplayName?: string;
  onNavigate?: (path: string) => void;
}

export const DocsPage: React.FC<DocsPageProps> = ({
  docSlug,
  isAuthenticated,
  userDisplayName,
  onNavigate,
}) => {
  const [query, setQuery] = useState('');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const go = (path: string) => {
    setMobileNavOpen(false);
    if (onNavigate) onNavigate(path);
    else navigateToPath(path);
  };

  const filteredArticles = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return DOC_ARTICLES;
    return DOC_ARTICLES.filter(
      (doc) =>
        doc.title.toLowerCase().includes(q) ||
        doc.summary.toLowerCase().includes(q) ||
        doc.category.toLowerCase().includes(q) ||
        doc.sections.some(
          (s) =>
            s.heading.toLowerCase().includes(q) ||
            s.body.some((b) => b.toLowerCase().includes(q)) ||
            (s.bullets || []).some((b) => b.toLowerCase().includes(q))
        )
    );
  }, [query]);

  const activeArticle = useMemo(() => {
    const matched = docSlug ? DOC_ARTICLES.find((a) => a.slug === docSlug) : undefined;
    return matched || filteredArticles[0] || DOC_ARTICLES[0];
  }, [docSlug, filteredArticles]);

  const currentIdx = DOC_ARTICLES.findIndex((a) => a.slug === activeArticle.slug);
  const prevArticle = currentIdx > 0 ? DOC_ARTICLES[currentIdx - 1] : null;
  const nextArticle =
    currentIdx >= 0 && currentIdx < DOC_ARTICLES.length - 1 ? DOC_ARTICLES[currentIdx + 1] : null;

  useEffect(() => {
    document.title = `${activeArticle.title} — Docs — BufferPlus`;
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) {
      metaDesc.setAttribute('content', activeArticle.summary);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeArticle.title, activeArticle.summary, activeArticle.slug]);

  const categories = ['Getting Started', 'Scheduling & Calendar', 'AI & Video', 'Account & Support'] as const;

  return (
    <WebsiteLayout
      activePath="/docs"
      isAuthenticated={isAuthenticated}
      userDisplayName={userDisplayName}
      onNavigate={go}
    >
      <div className="space-y-8">
        {/* Header & Search */}
        <section className="frosted-glass rounded-[28px] border border-white/[0.12] p-6 sm:p-10 space-y-5">
          <div className="max-w-2xl space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/50">
              Documentation
            </p>
            <h1 className="text-3xl sm:text-4xl font-semibold text-white tracking-tight">
              BufferPlus Documentation
            </h1>
            <p className="text-sm sm:text-base text-white/70 leading-relaxed">
              Step-by-step guides covering onboarding, Buffer connection, scheduling, analytics, Cloudflare & Gemini AI setup, and troubleshooting.
            </p>
          </div>

          <div className="relative max-w-xl">
            <Search className="w-4 h-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search documentation guides (e.g., Buffer, Gemini, sentAt, calendar)..."
              aria-label="Search documentation"
              className="w-full rounded-2xl bg-black/35 border border-white/15 pl-10 pr-4 py-3 text-sm text-white placeholder-white/40 focus:outline-none focus:border-white/50 transition-colors"
            />
          </div>
        </section>

        {/* Responsive Guide Picker for Mobile */}
        <div className="lg:hidden">
          <button
            type="button"
            onClick={() => setMobileNavOpen((v) => !v)}
            className="w-full frosted-glass rounded-2xl border border-white/[0.14] px-4 py-3 flex items-center justify-between text-sm font-medium text-white cursor-pointer"
          >
            <span className="flex items-center gap-2 truncate">
              <BookOpen className="w-4 h-4 text-white/65 shrink-0" />
              <span className="truncate">{activeArticle.title}</span>
            </span>
            <ChevronDown
              className={`w-4 h-4 text-white/65 shrink-0 transition-transform ${
                mobileNavOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {mobileNavOpen && (
            <div className="mt-2 frosted-glass rounded-2xl border border-white/[0.12] p-3 space-y-1 max-h-80 overflow-y-auto">
              {filteredArticles.map((article) => (
                <button
                  key={article.slug}
                  type="button"
                  onClick={() => go(`/docs/${article.slug}`)}
                  className={`w-full text-left px-3 py-2 rounded-xl text-xs font-medium cursor-pointer transition-colors ${
                    article.slug === activeArticle.slug
                      ? 'bg-white text-[#0C0D10]'
                      : 'text-white/75 hover:bg-white/[0.08] hover:text-white'
                  }`}
                >
                  {article.title}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Main 2-Column Docs Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Desktop Sidebar TOC */}
          <aside className="hidden lg:block lg:col-span-4 frosted-glass rounded-3xl border border-white/[0.12] p-5 space-y-5 sticky top-24">
            {categories.map((cat) => {
              const items = filteredArticles.filter((a) => a.category === cat);
              if (items.length === 0) return null;
              return (
                <div key={cat} className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/45 px-2.5">
                    {cat}
                  </p>
                  <div className="space-y-0.5">
                    {items.map((article) => {
                      const active = article.slug === activeArticle.slug;
                      return (
                        <button
                          key={article.slug}
                          type="button"
                          onClick={() => go(`/docs/${article.slug}`)}
                          className={`w-full text-left px-3 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                            active
                              ? 'bg-white text-[#0C0D10]'
                              : 'text-white/70 hover:text-white hover:bg-white/[0.07]'
                          }`}
                        >
                          {article.title}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {filteredArticles.length === 0 && (
              <p className="text-xs text-white/55 px-2 py-4">
                No guides matched “{query}”. Clear search to inspect all {DOC_ARTICLES.length} topics.
              </p>
            )}
          </aside>

          {/* Active Article Content */}
          <article className="lg:col-span-8 frosted-glass rounded-3xl border border-white/[0.12] p-6 sm:p-10 space-y-7">
            <header className="space-y-3 pb-6 border-b border-white/[0.09]">
              <div className="flex flex-wrap items-center gap-3 text-xs text-white/55">
                <span className="font-semibold uppercase tracking-[0.14em]">{activeArticle.category}</span>
                <span>·</span>
                <span>{activeArticle.readTime}</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight">
                {activeArticle.title}
              </h2>
              <p className="text-sm sm:text-base text-white/75 leading-relaxed">
                {activeArticle.summary}
              </p>
            </header>

            {activeArticle.steps && activeArticle.steps.length > 0 && (
              <section className="solid-surface rounded-2xl p-5 border border-white/[0.09] space-y-3">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-white/55">
                  Step-by-step
                </p>
                <ol className="space-y-2.5 text-sm text-white/80">
                  {activeArticle.steps.map((step, i) => (
                    <li key={i} className="flex items-start gap-3">
                      <span className="w-5 h-5 rounded-full bg-white/[0.1] border border-white/[0.15] text-[11px] font-mono text-white flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                        {i + 1}
                      </span>
                      <span className="leading-relaxed">{step}</span>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            <div className="space-y-6">
              {activeArticle.sections.map((sec, sIdx) => (
                <section key={sIdx} className="space-y-2.5">
                  <h3 className="text-lg font-semibold text-white">{sec.heading}</h3>
                  {sec.body.map((para, pIdx) => (
                    <p key={pIdx} className="text-sm text-white/72 leading-relaxed">
                      {para}
                    </p>
                  ))}
                  {sec.bullets && sec.bullets.length > 0 && (
                    <ul className="space-y-2 pl-5 list-disc text-sm text-white/72 leading-relaxed pt-1">
                      {sec.bullets.map((b, bIdx) => (
                        <li key={bIdx}>{b}</li>
                      ))}
                    </ul>
                  )}
                </section>
              ))}
            </div>

            {/* Previous / Next Navigation */}
            <footer className="pt-6 border-t border-white/[0.09] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              {prevArticle ? (
                <button
                  type="button"
                  onClick={() => go(`/docs/${prevArticle.slug}`)}
                  className="inline-flex items-center gap-2 text-xs font-medium text-white/75 hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{prevArticle.title}</span>
                </button>
              ) : (
                <span />
              )}

              {nextArticle ? (
                <button
                  type="button"
                  onClick={() => go(`/docs/${nextArticle.slug}`)}
                  className="inline-flex items-center gap-2 text-xs font-semibold text-white hover:underline cursor-pointer sm:ml-auto"
                >
                  <span>Next: {nextArticle.title}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => go('/contact')}
                  className="inline-flex items-center gap-2 text-xs font-semibold text-white hover:underline cursor-pointer sm:ml-auto"
                >
                  <span>Need help? Contact support</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </footer>
          </article>
        </div>
      </div>
    </WebsiteLayout>
  );
};
