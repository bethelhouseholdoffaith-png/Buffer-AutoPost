import React from 'react';
import { ArrowUp, MessageSquare, Pin, Plus, Search } from 'lucide-react';
import type {
  CommunityRoadmapItem,
  CommunityRoadmapStatus,
} from '../../services/studioApi';
import {
  CATEGORY_OPTIONS,
  ROADMAP_COLUMNS,
  getCategoryLabel,
} from './roadmapConstants';

interface RoadmapBoardViewProps {
  items: CommunityRoadmapItem[];
  counts: Record<CommunityRoadmapStatus, number>;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  categoryFilter: string;
  onCategoryChange: (cat: string) => void;
  loading: boolean;
  isAdmin: boolean;
  editMode: boolean;
  onOpenItem: (item: CommunityRoadmapItem) => void;
  onVoteItem: (item: CommunityRoadmapItem) => void;
  onQuickMoveStatus?: (item: CommunityRoadmapItem, nextStatus: CommunityRoadmapStatus) => void;
  onOpenCreateCard?: (defaultStatus: CommunityRoadmapStatus) => void;
}

export const RoadmapBoardView: React.FC<RoadmapBoardViewProps> = ({
  items,
  counts,
  searchQuery,
  onSearchChange,
  categoryFilter,
  onCategoryChange,
  loading,
  isAdmin,
  editMode,
  onOpenItem,
  onVoteItem,
  onQuickMoveStatus,
  onOpenCreateCard,
}) => {
  const hasFilters = Boolean(searchQuery.trim()) || categoryFilter !== 'all';

  return (
    <div className="space-y-5">
      {/* Search Bar & Subtle Category Filter */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-[var(--text-tertiary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search for posts..."
            aria-label="Search roadmap posts"
            className="w-full rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] pl-10 pr-4 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:border-[var(--text-secondary)] transition-colors"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => onCategoryChange(e.target.value)}
          aria-label="Filter roadmap by category"
          className="rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--text-secondary)] sm:w-48 shrink-0"
        >
          <option value="all">All categories</option>
          {CATEGORY_OPTIONS.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.label}
            </option>
          ))}
        </select>

        {isAdmin && editMode && onOpenCreateCard && (
          <button
            type="button"
            onClick={() => onOpenCreateCard('exploring')}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--text-primary)] text-[var(--surface-panel)] px-4 py-2.5 text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>New Card</span>
          </button>
        )}
      </div>

      {/* No-results state */}
      {!loading && items.length === 0 && hasFilters && (
        <div className="rounded-2xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-8 text-center space-y-2">
          <p className="text-sm font-medium text-[var(--text-primary)]">
            No roadmap posts matched &ldquo;{searchQuery || getCategoryLabel(categoryFilter)}&rdquo;.
          </p>
          <p className="text-xs text-[var(--text-tertiary)]">
            Try clearing your search term or switching categories.
          </p>
          <button
            type="button"
            onClick={() => {
              onSearchChange('');
              onCategoryChange('all');
            }}
            className="mt-2 inline-flex px-3.5 py-1.5 rounded-lg text-xs font-medium border border-[var(--divider-subtle)] hover:bg-[var(--control-bg-hover)] text-[var(--text-primary)] cursor-pointer"
          >
            Clear filters
          </button>
        </div>
      )}

      {/* Five-Column Horizontal Kanban Board (overflow confined to board container) */}
      <div className="overflow-x-auto pb-4 -mx-1 px-1">
        <div className="grid grid-cols-5 gap-3.5 min-w-[1120px] xl:min-w-0 items-start">
          {ROADMAP_COLUMNS.map((col) => {
            const colItems = items.filter((item) => item.status === col.id);
            const colCount = counts[col.id] ?? colItems.length;

            return (
              <section
                key={col.id}
                aria-label={`${col.label} column`}
                className="rounded-2xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] flex flex-col max-h-[calc(100vh-220px)] min-h-[340px]"
              >
                {/* Column Heading */}
                <div className="px-3.5 py-3 border-b border-[var(--divider-subtle)] flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <h2 className="text-[11.5px] font-semibold tracking-[0.09em] text-[var(--text-primary)] truncate">
                      {col.heading}
                    </h2>
                    <span className="text-[11px] font-mono tabular-nums text-[var(--text-tertiary)] px-1.5 py-0.5 rounded-md border border-[var(--divider-subtle)] bg-[var(--surface-panel)]">
                      {colCount}
                    </span>
                  </div>
                  {isAdmin && editMode && onOpenCreateCard && (
                    <button
                      type="button"
                      onClick={() => onOpenCreateCard(col.id)}
                      aria-label={`Add item to ${col.label}`}
                      className="w-6 h-6 rounded-md flex items-center justify-center text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg-hover)] cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Independently Scrollable Card Stack */}
                <div className="p-2.5 space-y-2.5 overflow-y-auto flex-1">
                  {loading ? (
                    <div className="py-8 text-center text-xs text-[var(--text-tertiary)]">
                      Loading…
                    </div>
                  ) : colItems.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[var(--divider-subtle)] px-3 py-8 text-center text-xs text-[var(--text-tertiary)]">
                      {col.emptyText}
                    </div>
                  ) : (
                    colItems.map((item) => (
                      <article
                        key={item.id}
                        className="group rounded-xl border border-[var(--divider-subtle)] bg-[var(--surface-panel)] hover:border-[var(--text-secondary)]/45 transition-colors p-3 space-y-2"
                      >
                        <div className="flex items-start gap-2.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onVoteItem(item);
                            }}
                            aria-label={`Vote for ${item.title} (${item.voteCount} votes)`}
                            aria-pressed={item.userHasVoted}
                            className={`w-10 shrink-0 rounded-lg border py-1.5 flex flex-col items-center justify-center transition-colors cursor-pointer ${
                              item.userHasVoted
                                ? 'bg-[var(--text-primary)] text-[var(--surface-panel)] border-[var(--text-primary)]'
                                : 'bg-[var(--control-bg)] text-[var(--text-primary)] border-[var(--divider-subtle)] hover:bg-[var(--control-bg-hover)]'
                            }`}
                          >
                            <ArrowUp className="w-3 h-3" />
                            <span className="text-[11px] font-semibold tabular-nums leading-tight">
                              {item.voteCount}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onOpenItem(item)}
                            className="flex-1 min-w-0 text-left space-y-1 cursor-pointer"
                          >
                            <div className="flex items-center gap-1.5">
                              {item.isPinned && (
                                <Pin className="w-3 h-3 text-[var(--text-tertiary)] shrink-0" />
                              )}
                              {item.hasRecentUpdate && (
                                <span
                                  className="w-1.5 h-1.5 rounded-full bg-[var(--text-primary)] shrink-0"
                                  title="Recent update"
                                />
                              )}
                              <h3 className="text-[13px] font-semibold text-[var(--text-primary)] leading-snug line-clamp-2">
                                {item.title}
                              </h3>
                            </div>
                            <p className="text-[11.5px] text-[var(--text-secondary)] leading-relaxed line-clamp-2">
                              {item.description}
                            </p>
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 text-[10.5px] text-[var(--text-tertiary)]">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="px-1.5 py-0.5 rounded border border-[var(--divider-subtle)] bg-[var(--control-bg)] truncate">
                              {getCategoryLabel(item.category)}
                            </span>
                            {!item.isPublished && (
                              <span className="px-1.5 py-0.5 rounded border border-[var(--divider-subtle)] text-[var(--text-secondary)]">
                                Draft
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {item.commentCount > 0 && (
                              <span className="inline-flex items-center gap-1 tabular-nums">
                                <MessageSquare className="w-3 h-3" />
                                {item.commentCount}
                              </span>
                            )}
                          </div>
                        </div>

                        {isAdmin && editMode && onQuickMoveStatus && (
                          <div className="pt-1.5 border-t border-[var(--divider-subtle)] flex items-center justify-between gap-2">
                            <select
                              value={item.status}
                              onChange={(e) =>
                                onQuickMoveStatus(item, e.target.value as CommunityRoadmapStatus)
                              }
                              aria-label={`Move ${item.title} to column`}
                              className="flex-1 rounded-md border border-[var(--divider-subtle)] bg-[var(--control-bg)] px-2 py-1 text-[10.5px] text-[var(--text-primary)]"
                            >
                              {ROADMAP_COLUMNS.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => onOpenItem(item)}
                              className="text-[10.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                            >
                              Edit
                            </button>
                          </div>
                        )}
                      </article>
                    ))
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
};
