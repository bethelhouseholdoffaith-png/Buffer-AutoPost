import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { FAQ_ENTRIES, type FaqEntry } from './faqData';
import { WebsiteLayout } from './WebsiteLayout';
import { navigateToPath } from '../../utils/router';

interface FaqPageProps {
  isAuthenticated: boolean;
  userDisplayName?: string;
  onNavigate?: (path: string) => void;
}

const TOPICS: Array<'All' | FaqEntry['topic']> = [
  'All',
  'Platform',
  'Buffer',
  'AI & Video',
  'Pricing & Mobile',
  'Privacy & Support',
];

export const FaqPage: React.FC<FaqPageProps> = ({
  isAuthenticated,
  userDisplayName,
  onNavigate,
}) => {
  const [query, setQuery] = useState('');
  const [topic, setTopic] = useState<'All' | FaqEntry['topic']>('All');
  const [openId, setOpenId] = useState<string | null>(FAQ_ENTRIES[0].id);

  const go = (path: string) => {
    if (onNavigate) onNavigate(path);
    else navigateToPath(path);
  };

  useEffect(() => {
    document.title = 'FAQ — BufferPlus';
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) {
      metaDesc.setAttribute(
        'content',
        'Answers to common questions about BufferPlus, Buffer connections, AI title studio, video analysis, pricing, mobile access, and privacy.'
      );
    }
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FAQ_ENTRIES.filter((entry) => {
      const matchesTopic = topic === 'All' || entry.topic === topic;
      const matchesQuery =
        !q ||
        entry.question.toLowerCase().includes(q) ||
        entry.answer.toLowerCase().includes(q);
      return matchesTopic && matchesQuery;
    });
  }, [query, topic]);

  return (
    <WebsiteLayout
      activePath="/faq"
      isAuthenticated={isAuthenticated}
      userDisplayName={userDisplayName}
      onNavigate={go}
    >
      <div className="max-w-4xl mx-auto space-y-8">
        {/* Hero & Filter */}
        <section className="frosted-glass rounded-[28px] border border-white/[0.12] p-6 sm:p-10 space-y-5">
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/50">
              Frequently Asked Questions
            </p>
            <h1 className="text-3xl sm:text-4xl font-semibold text-white tracking-tight">
              Clear answers about how BufferPlus works.
            </h1>
            <p className="text-sm sm:text-base text-white/70 leading-relaxed">
              Every response reflects live codebase behavior across Buffer GraphQL, AI providers, mobile access, and privacy controls.
            </p>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter questions..."
              aria-label="Filter FAQ questions"
              className="w-full rounded-2xl bg-black/35 border border-white/15 pl-10 pr-4 py-3 text-sm text-white placeholder-white/40 focus:outline-none focus:border-white/50 transition-colors"
            />
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="FAQ categories">
            {TOPICS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTopic(t)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  topic === t
                    ? 'bg-white text-[#0C0D10]'
                    : 'bg-white/[0.06] border border-white/[0.12] text-white/70 hover:text-white'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </section>

        {/* Accordion List */}
        <div className="space-y-3">
          {filtered.map((item) => {
            const isOpen = openId === item.id;
            return (
              <div
                key={item.id}
                className="frosted-glass rounded-2xl border border-white/[0.12] overflow-hidden"
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenId(isOpen ? null : item.id)}
                  className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left cursor-pointer"
                >
                  <div className="space-y-1">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/45">
                      {item.topic}
                    </span>
                    <p className="text-sm sm:text-base font-medium text-white">{item.question}</p>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-white/60 shrink-0 transition-transform duration-150 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-6 pb-5 pt-3 border-t border-white/[0.08] text-sm text-white/72 leading-relaxed">
                    {item.answer}
                  </div>
                )}
              </div>
            );
          })}

          {filtered.length === 0 && (
            <div className="frosted-glass rounded-2xl border border-white/[0.12] p-8 text-center text-sm text-white/65">
              No FAQ entries matched “{query}”.
            </div>
          )}
        </div>

        {/* Helpful Legal & Support Footer Links */}
        <section className="solid-surface rounded-3xl border border-white/[0.1] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="text-xs sm:text-sm text-white/68">
            Need legal details or direct assistance? Review policies or reach out anytime.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => go('/privacy')}
              className="text-xs font-medium text-white/75 hover:text-white cursor-pointer"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => go('/terms')}
              className="text-xs font-medium text-white/75 hover:text-white cursor-pointer"
            >
              Terms of Service
            </button>
            <button
              type="button"
              onClick={() => go('/contact')}
              className="px-4 py-2 rounded-xl bg-white text-[#0C0D10] text-xs font-semibold hover:bg-white/90 cursor-pointer"
            >
              Contact Support
            </button>
          </div>
        </section>
      </div>
    </WebsiteLayout>
  );
};
