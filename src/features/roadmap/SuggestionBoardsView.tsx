import React, { useState } from 'react';
import {
  ArrowUp,
  Bell,
  MessageSquare,
  Plus,
  Search,
  Send,
  X,
} from 'lucide-react';
import {
  submitCommunitySuggestion,
  type CommunityRoadmapCategory,
  type CommunityRoadmapItem,
} from '../../services/studioApi';
import {
  CATEGORY_OPTIONS,
  ROADMAP_COLUMNS,
  ROADMAP_COLUMN_MAP,
  formatRelativeDate,
  getCategoryLabel,
} from './roadmapConstants';

interface SuggestionBoardsViewProps {
  items: CommunityRoadmapItem[];
  total: number;
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  categoryFilter: string;
  onCategoryChange: (cat: string) => void;
  statusFilter: string;
  onStatusChange: (status: string) => void;
  sortBy: 'votes' | 'newest' | 'updated';
  onSortChange: (sort: 'votes' | 'newest' | 'updated') => void;
  includePromoted: boolean;
  onIncludePromotedChange: (val: boolean) => void;
  loading: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  editMode: boolean;
  onRequireAuth: () => void;
  onOpenItem: (item: CommunityRoadmapItem) => void;
  onVoteItem: (item: CommunityRoadmapItem) => void;
  onPromoteItem?: (item: CommunityRoadmapItem) => void;
  onSuggestionCreated: (item: CommunityRoadmapItem) => void;
  externalOpenComposer?: boolean;
  onExternalComposerHandled?: () => void;
}

export const SuggestionBoardsView: React.FC<SuggestionBoardsViewProps> = ({
  items,
  total,
  page,
  totalPages,
  onPageChange,
  searchQuery,
  onSearchChange,
  categoryFilter,
  onCategoryChange,
  statusFilter,
  onStatusChange,
  sortBy,
  onSortChange,
  includePromoted,
  onIncludePromotedChange,
  loading,
  isAuthenticated,
  isAdmin,
  editMode,
  onRequireAuth,
  onOpenItem,
  onVoteItem,
  onPromoteItem,
  onSuggestionCreated,
  externalOpenComposer = false,
  onExternalComposerHandled,
}) => {
  const [composerOpen, setComposerOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<CommunityRoadmapCategory>('publishing');
  const [description, setDescription] = useState('');
  const [supportingInfo, setSupportingInfo] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const isModalVisible = composerOpen || externalOpenComposer;

  const closeComposer = () => {
    setComposerOpen(false);
    setSubmitError(null);
    onExternalComposerHandled?.();
  };

  const handleOpenComposer = () => {
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }
    setSubmitError(null);
    setComposerOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await submitCommunitySuggestion({
        title: title.trim(),
        category,
        description: description.trim(),
        supportingInfo: supportingInfo.trim() || undefined,
      });
      if (!res.success || !res.item) {
        setSubmitError(res.error || 'Could not submit suggestion.');
        return;
      }
      setTitle('');
      setDescription('');
      setSupportingInfo('');
      closeComposer();
      onSuggestionCreated(res.item);
    } catch {
      setSubmitError('Unable to reach the server right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Suggestion Boards
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Share new ideas, vote on community feedback, and follow suggestions as they enter review.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenComposer}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--text-primary)] text-[var(--surface-panel)] px-4 py-2.5 text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer shrink-0 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Submit Suggestion</span>
        </button>
      </div>

      {/* Filter & Sort Controls */}
      <div className="rounded-2xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-3 flex flex-col lg:flex-row items-stretch lg:items-center gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-[var(--text-tertiary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search for posts..."
            aria-label="Search suggestions"
            className="w-full rounded-lg border border-[var(--divider-subtle)] bg-[var(--surface-panel)] pl-9 pr-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:border-[var(--text-secondary)]"
          />
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <select
            value={sortBy}
            onChange={(e) => onSortChange(e.target.value as 'votes' | 'newest' | 'updated')}
            aria-label="Sort suggestions"
            className="rounded-lg border border-[var(--divider-subtle)] bg-[var(--surface-panel)] px-3 py-2 text-xs text-[var(--text-primary)]"
          >
            <option value="votes">Most votes</option>
            <option value="newest">Newest</option>
            <option value="updated">Recently updated</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => onCategoryChange(e.target.value)}
            aria-label="Filter suggestions by category"
            className="rounded-lg border border-[var(--divider-subtle)] bg-[var(--surface-panel)] px-3 py-2 text-xs text-[var(--text-primary)]"
          >
            <option value="all">All categories</option>
            {CATEGORY_OPTIONS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => onStatusChange(e.target.value)}
            aria-label="Filter suggestions by status"
            className="rounded-lg border border-[var(--divider-subtle)] bg-[var(--surface-panel)] px-3 py-2 text-xs text-[var(--text-primary)]"
          >
            <option value="all">All statuses</option>
            {ROADMAP_COLUMNS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] px-1 cursor-pointer select-none whitespace-nowrap">
            <input
              type="checkbox"
              checked={includePromoted}
              onChange={(e) => onIncludePromotedChange(e.target.checked)}
            />
            Show on roadmap
          </label>
        </div>
      </div>

      {/* Results List */}
      <div className="space-y-2.5">
        {loading ? (
          <div className="rounded-2xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] py-12 text-center text-sm text-[var(--text-tertiary)]">
            Loading suggestions…
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-10 text-center space-y-2">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              No suggestions match this view yet.
            </p>
            <p className="text-xs text-[var(--text-tertiary)]">
              Submit the first community idea to enter review.
            </p>
          </div>
        ) : (
          items.map((item) => (
            <article
              key={item.id}
              className="rounded-2xl border border-[var(--divider-subtle)] bg-[var(--surface-panel)] hover:border-[var(--text-secondary)]/45 transition-colors p-4 flex items-start gap-3.5"
            >
              <button
                type="button"
                onClick={() => onVoteItem(item)}
                aria-label={`Vote for ${item.title}`}
                aria-pressed={item.userHasVoted}
                className={`w-12 shrink-0 rounded-xl border py-2 flex flex-col items-center justify-center transition-colors cursor-pointer ${
                  item.userHasVoted
                    ? 'bg-[var(--text-primary)] text-[var(--surface-panel)] border-[var(--text-primary)]'
                    : 'bg-[var(--control-bg)] text-[var(--text-primary)] border-[var(--divider-subtle)] hover:bg-[var(--control-bg-hover)]'
                }`}
              >
                <ArrowUp className="w-3.5 h-3.5" />
                <span className="text-xs font-semibold tabular-nums">{item.voteCount}</span>
              </button>

              <div className="flex-1 min-w-0 space-y-1.5">
                <button
                  type="button"
                  onClick={() => onOpenItem(item)}
                  className="text-left w-full space-y-1 cursor-pointer"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                      {item.title}
                    </h2>
                    {item.kind === 'roadmap' && (
                      <span className="text-[10.5px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md border border-[var(--divider-subtle)] bg-[var(--control-bg)] text-[var(--text-secondary)]">
                        On Roadmap · {ROADMAP_COLUMN_MAP[item.status]?.label}
                      </span>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
                    {item.description}
                  </p>
                </button>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[var(--text-tertiary)]">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="px-2 py-0.5 rounded border border-[var(--divider-subtle)] bg-[var(--control-bg)]">
                      {getCategoryLabel(item.category)}
                    </span>
                    <span>{ROADMAP_COLUMN_MAP[item.status]?.label}</span>
                    <span>· {formatRelativeDate(item.createdAt)}</span>
                    {item.userIsFollowing && (
                      <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                        <Bell className="w-3 h-3" />
                        Following
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    {item.commentCount > 0 && (
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <MessageSquare className="w-3.5 h-3.5" />
                        {item.commentCount}
                      </span>
                    )}
                    {isAdmin && editMode && item.kind === 'suggestion' && onPromoteItem && (
                      <button
                        type="button"
                        onClick={() => onPromoteItem(item)}
                        className="px-2.5 py-1 rounded-md border border-[var(--divider-subtle)] bg-[var(--control-bg)] hover:bg-[var(--control-bg-hover)] text-[var(--text-primary)] font-medium cursor-pointer"
                      >
                        Promote to Roadmap
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </article>
          ))
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-2 text-xs text-[var(--text-secondary)]">
          <span>
            Showing page {page} of {totalPages} ({total} total)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              className="px-3 py-1.5 rounded-lg border border-[var(--divider-subtle)] bg-[var(--control-bg)] disabled:opacity-40 cursor-pointer"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              className="px-3 py-1.5 rounded-lg border border-[var(--divider-subtle)] bg-[var(--control-bg)] disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Submit Suggestion Modal */}
      {isModalVisible && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Submit a suggestion"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeComposer();
          }}
        >
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-xl rounded-2xl border border-[var(--divider-subtle)] bg-[var(--surface-panel)] text-[var(--text-primary)] p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Submit a Suggestion</h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  New ideas enter Exploring for community feedback and team review.
                </p>
              </div>
              <button
                type="button"
                onClick={closeComposer}
                aria-label="Close suggestion form"
                className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[var(--control-bg-hover)] text-[var(--text-secondary)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="sm:col-span-2 space-y-1 block">
                <span className="text-xs font-medium text-[var(--text-secondary)]">Title</span>
                <input
                  type="text"
                  required
                  minLength={4}
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Short, clear feature idea"
                  className="w-full rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] px-3 py-2 text-sm text-[var(--text-primary)]"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-xs font-medium text-[var(--text-secondary)]">Category</span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as CommunityRoadmapCategory)}
                  className="w-full rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] px-3 py-2 text-sm text-[var(--text-primary)]"
                >
                  {CATEGORY_OPTIONS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="space-y-1 block">
              <span className="text-xs font-medium text-[var(--text-secondary)]">Description</span>
              <textarea
                required
                rows={4}
                minLength={15}
                maxLength={3000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What problem does this solve, and how would you use it?"
                className="w-full rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </label>

            <label className="space-y-1 block">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                Additional context (optional)
              </span>
              <textarea
                rows={2}
                maxLength={1500}
                value={supportingInfo}
                onChange={(e) => setSupportingInfo(e.target.value)}
                placeholder="Target platforms, links, or workflow notes…"
                className="w-full rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </label>

            {submitError && (
              <p className="text-xs text-rose-400" role="alert">
                {submitError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={closeComposer}
                className="px-4 py-2 rounded-xl text-xs font-medium border border-[var(--divider-subtle)] hover:bg-[var(--control-bg-hover)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--text-primary)] text-[var(--surface-panel)] disabled:opacity-60 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {submitting ? 'Submitting…' : 'Submit Suggestion'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
