import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, MessageSquarePlus } from 'lucide-react';
import type { RoadmapItem, RoadmapStatus } from '../../types/platform';
import { fetchPublicCapabilities } from '../../services/studioApi';
import { FALLBACK_ROADMAP_ITEMS, ROADMAP_STATUS_META } from './roadmapData';
import { WebsiteLayout } from './WebsiteLayout';
import { navigateToPath } from '../../utils/router';

interface RoadmapPageProps {
  isAuthenticated: boolean;
  userDisplayName?: string;
  onNavigate?: (path: string) => void;
}

const FILTER_OPTIONS: Array<{ id: 'all' | RoadmapStatus; label: string }> = [
  { id: 'all', label: 'All Milestones' },
  { id: 'completed', label: 'Completed' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'planned', label: 'Planned' },
  { id: 'considering', label: 'Considering' },
];

export const RoadmapPage: React.FC<RoadmapPageProps> = ({
  isAuthenticated,
  userDisplayName,
  onNavigate,
}) => {
  const [items, setItems] = useState<RoadmapItem[]>(FALLBACK_ROADMAP_ITEMS);
  const [filter, setFilter] = useState<'all' | RoadmapStatus>('all');

  const go = (path: string) => {
    if (onNavigate) onNavigate(path);
    else navigateToPath(path);
  };

  useEffect(() => {
    document.title = 'Roadmap — BufferPlus';
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) {
      metaDesc.setAttribute(
        'content',
        'Inspect completed capabilities, active work in progress, and planned updates for BufferPlus.'
      );
    }

    let active = true;
    fetchPublicCapabilities()
      .then((res) => {
        if (!active || !res.success || !Array.isArray(res.roadmap)) return;
        setItems(res.roadmap);
      })
      .catch(() => {
        // Keep bundled roadmap config
      });
    return () => {
      active = false;
    };
  }, []);

  const visibleStatuses = useMemo<RoadmapStatus[]>(() => {
    const order: RoadmapStatus[] = ['completed', 'in_progress', 'planned', 'considering'];
    return filter === 'all' ? order : [filter];
  }, [filter]);

  return (
    <WebsiteLayout
      activePath="/roadmap"
      isAuthenticated={isAuthenticated}
      userDisplayName={userDisplayName}
      onNavigate={go}
    >
      <div className="space-y-10">
        {/* Hero */}
        <section className="frosted-glass rounded-[28px] border border-white/[0.12] p-6 sm:p-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/50">
              Product Roadmap
            </p>
            <h1 className="text-3xl sm:text-4xl font-semibold text-white tracking-tight">
              Where BufferPlus is headed next.
            </h1>
            <p className="text-sm sm:text-base text-white/70 leading-relaxed">
              Every completed item below reflects active functionality in BufferPlus today, alongside real work in progress such as signed Android release packaging and self-serve Stripe billing activation.
            </p>
          </div>

          <button
            type="button"
            onClick={() => go('/suggestions')}
            className="inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-3 text-sm font-semibold bg-white text-[#0C0D10] hover:bg-white/90 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <MessageSquarePlus className="w-4 h-4" />
            <span>Suggest a Feature</span>
          </button>
        </section>

        {/* Status Filter Bar */}
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Roadmap status filter">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={`px-4 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                filter === opt.id
                  ? 'bg-white text-[#0C0D10]'
                  : 'bg-white/[0.06] border border-white/[0.12] text-white/70 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Grouped Milestone Sections */}
        <div className="space-y-8">
          {visibleStatuses.map((status) => {
            const groupItems = items.filter((item) => item.status === status);
            if (groupItems.length === 0) return null;
            const meta = ROADMAP_STATUS_META[status];

            return (
              <section key={status} className="space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2 border-b border-white/[0.09]">
                  <div className="flex items-center gap-2.5">
                    <span className={`w-2 h-2 rounded-full ${meta.dotClass}`} aria-hidden="true" />
                    <h2 className="text-xl font-semibold text-white">{meta.label}</h2>
                    <span className="text-xs font-mono text-white/45 tabular-nums">
                      ({groupItems.length})
                    </span>
                  </div>
                  <p className="text-xs text-white/55">{meta.description}</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {groupItems.map((item) => (
                    <div
                      key={item.id}
                      className="frosted-glass rounded-2xl p-5 border border-white/[0.12] space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/45">
                          {item.area}
                        </span>
                        <span className={`text-[11px] font-medium ${meta.textClass}`}>
                          {meta.label}
                        </span>
                      </div>
                      <h3 className="text-base font-semibold text-white">{item.title}</h3>
                      <p className="text-xs sm:text-sm text-white/70 leading-relaxed">
                        {item.summary}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>

        {/* Bottom Suggestion Callout */}
        <section className="solid-surface rounded-3xl border border-white/[0.1] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-white">Missing an integration or workflow?</h2>
            <p className="text-xs sm:text-sm text-white/65">
              Send product ideas straight to the BufferPlus roadmap intake database.
            </p>
          </div>
          <button
            type="button"
            onClick={() => go('/suggestions')}
            className="inline-flex items-center gap-2 rounded-2xl px-5 py-2.5 text-sm font-semibold bg-white/[0.09] border border-white/[0.16] text-white hover:bg-white/[0.15] transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>Open Suggestions</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </section>
      </div>
    </WebsiteLayout>
  );
};
