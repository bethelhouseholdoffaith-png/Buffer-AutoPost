import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Shield, User, X } from 'lucide-react';
import { BufferPlusLogo } from '../../components/BufferPlusLogo';
import {
  adminCreateRoadmapItem,
  adminUpdateRoadmapItem,
  fetchRoadmapBoard,
  fetchRoadmapChangelog,
  fetchRoadmapSuggestions,
  toggleRoadmapFollow,
  toggleRoadmapVote,
  type CommunityChangelogEntry,
  type CommunityRoadmapCategory,
  type CommunityRoadmapItem,
  type CommunityRoadmapStatus,
} from '../../services/studioApi';
import { navigateToPath, toAppHref } from '../../utils/router';
import { RoadmapBoardView } from './RoadmapBoardView';
import { RoadmapDetailModal } from './RoadmapDetailModal';
import { SuggestionBoardsView } from './SuggestionBoardsView';
import { WhatsNewView } from './WhatsNewView';
import {
  CATEGORY_OPTIONS,
  ROADMAP_COLUMNS,
  consumePendingRoadmapAction,
  savePendingRoadmapAction,
  type PendingRoadmapAction,
} from './roadmapConstants';

export type RoadmapPortalTab = 'board' | 'suggestions' | 'whats-new';

interface RoadmapPortalProps {
  initialTab?: RoadmapPortalTab;
  initialItemSlug?: string;
  isAuthenticated: boolean;
  userRole?: string;
  userDisplayName?: string;
  onNavigate?: (path: string) => void;
}

const EMPTY_COUNTS: Record<CommunityRoadmapStatus, number> = {
  exploring: 0,
  planned: 0,
  in_progress: 0,
  beta: 0,
  released: 0,
};

export const RoadmapPortal: React.FC<RoadmapPortalProps> = ({
  initialTab = 'board',
  initialItemSlug,
  isAuthenticated,
  userRole,
  userDisplayName,
  onNavigate,
}) => {
  const isAdmin = isAuthenticated && userRole === 'admin';
  const go = useCallback(
    (path: string) => {
      if (onNavigate) onNavigate(path);
      else navigateToPath(path);
    },
    [onNavigate]
  );

  const [activeTab, setActiveTab] = useState<RoadmapPortalTab>(initialTab);
  const [editMode, setEditMode] = useState(false);

  // Board state
  const [boardItems, setBoardItems] = useState<CommunityRoadmapItem[]>([]);
  const [boardCounts, setBoardCounts] =
    useState<Record<CommunityRoadmapStatus, number>>(EMPTY_COUNTS);
  const [boardSearch, setBoardSearch] = useState('');
  const [boardCategory, setBoardCategory] = useState('all');
  const [boardLoading, setBoardLoading] = useState(true);

  // Suggestions state
  const [suggestions, setSuggestions] = useState<CommunityRoadmapItem[]>([]);
  const [sugTotal, setSugTotal] = useState(0);
  const [sugPage, setSugPage] = useState(1);
  const [sugTotalPages, setSugTotalPages] = useState(1);
  const [sugSearch, setSugSearch] = useState('');
  const [sugCategory, setSugCategory] = useState('all');
  const [sugStatus, setSugStatus] = useState('all');
  const [sugSort, setSugSort] = useState<'votes' | 'newest' | 'updated'>('votes');
  const [sugIncludePromoted, setSugIncludePromoted] = useState(false);
  const [sugLoading, setSugLoading] = useState(false);
  const [openSuggestionComposer, setOpenSuggestionComposer] = useState(false);

  // What's New state
  const [changelog, setChangelog] = useState<CommunityChangelogEntry[]>([]);
  const [changelogLoading, setChangelogLoading] = useState(false);
  const [prefillWhatsNewItem, setPrefillWhatsNewItem] = useState<CommunityRoadmapItem | null>(null);

  // Detail modal
  const [selectedSlug, setSelectedSlug] = useState<string | null>(initialItemSlug || null);

  // Auth gate modal for signed-out interactions
  const [authPrompt, setAuthPrompt] = useState<{
    action: PendingRoadmapAction;
    label: string;
  } | null>(null);

  // Admin Create Card Modal
  const [createCardOpen, setCreateCardOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newCategory, setNewCategory] = useState<CommunityRoadmapCategory>('publishing');
  const [newStatus, setNewStatus] = useState<CommunityRoadmapStatus>('exploring');
  const [newPublished, setNewPublished] = useState(true);
  const [newPinned, setNewPinned] = useState(false);
  const [creatingCard, setCreatingCard] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [portalNotice, setPortalNotice] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setSelectedSlug(initialItemSlug || null);
  }, [initialItemSlug]);

  useEffect(() => {
    document.title =
      activeTab === 'suggestions'
        ? 'Suggestion Boards — BufferPlus'
        : activeTab === 'whats-new'
        ? "What's New — BufferPlus"
        : 'Roadmap — BufferPlus';
  }, [activeTab]);

  const loadBoard = useCallback(async () => {
    setBoardLoading(true);
    try {
      const res = await fetchRoadmapBoard({
        q: boardSearch.trim() || undefined,
        category: boardCategory !== 'all' ? boardCategory : undefined,
        includeDrafts: isAdmin && editMode,
      });
      if (res.success) {
        setBoardItems(res.items || []);
        setBoardCounts(res.counts || EMPTY_COUNTS);
      }
    } finally {
      setBoardLoading(false);
    }
  }, [boardSearch, boardCategory, isAdmin, editMode]);

  const loadSuggestions = useCallback(async () => {
    setSugLoading(true);
    try {
      const res = await fetchRoadmapSuggestions({
        q: sugSearch.trim() || undefined,
        category: sugCategory !== 'all' ? sugCategory : undefined,
        status: sugStatus !== 'all' ? sugStatus : undefined,
        sort: sugSort,
        page: sugPage,
        limit: 20,
        includePromoted: sugIncludePromoted,
        includeHidden: isAdmin && editMode,
      });
      if (res.success) {
        setSuggestions(res.items || []);
        setSugTotal(res.pagination?.total || 0);
        setSugTotalPages(res.pagination?.totalPages || 1);
      }
    } finally {
      setSugLoading(false);
    }
  }, [sugSearch, sugCategory, sugStatus, sugSort, sugPage, sugIncludePromoted, isAdmin, editMode]);

  const loadChangelog = useCallback(async () => {
    setChangelogLoading(true);
    try {
      const res = await fetchRoadmapChangelog({
        page: 1,
        limit: 30,
        includeDrafts: isAdmin && editMode,
      });
      if (res.success) {
        setChangelog(res.entries || []);
      }
    } finally {
      setChangelogLoading(false);
    }
  }, [isAdmin, editMode]);

  useEffect(() => {
    const t = setTimeout(() => loadBoard(), boardSearch ? 180 : 0);
    return () => clearTimeout(t);
  }, [loadBoard, boardSearch]);

  useEffect(() => {
    if (activeTab === 'suggestions') {
      const t = setTimeout(() => loadSuggestions(), sugSearch ? 180 : 0);
      return () => clearTimeout(t);
    }
  }, [activeTab, loadSuggestions, sugSearch]);

  useEffect(() => {
    if (activeTab === 'whats-new') loadChangelog();
  }, [activeTab, loadChangelog]);

  // Resume intended action right after authentication!
  useEffect(() => {
    if (!isAuthenticated) return;
    const pending = consumePendingRoadmapAction();
    if (!pending) return;

    if (pending.type === 'submit_suggestion') {
      setActiveTab('suggestions');
      setOpenSuggestionComposer(true);
      setPortalNotice('Signed in — you can now submit your suggestion.');
      return;
    }

    setActiveTab(pending.returnTab);
    setSelectedSlug(pending.itemSlug);

    if (pending.type === 'vote') {
      toggleRoadmapVote(pending.itemId, 'add').then((res) => {
        if (res.success) {
          loadBoard();
          if (pending.returnTab === 'suggestions') loadSuggestions();
          setPortalNotice('Signed in — your vote was recorded.');
        }
      });
    } else if (pending.type === 'follow') {
      toggleRoadmapFollow(pending.itemId).then((res) => {
        if (res.success) {
          loadBoard();
          if (pending.returnTab === 'suggestions') loadSuggestions();
          setPortalNotice('Signed in — following updates on this item.');
        }
      });
    } else if (pending.type === 'comment') {
      setPortalNotice('Signed in — you can now post your comment.');
    }
  }, [isAuthenticated, loadBoard, loadSuggestions]);

  const switchTab = (tab: RoadmapPortalTab) => {
    setActiveTab(tab);
    setSelectedSlug(null);
    if (tab === 'board') go('/roadmap');
    else if (tab === 'suggestions') go('/roadmap/suggestions');
    else go('/roadmap/whats-new');
  };

  const openItem = (item: CommunityRoadmapItem) => {
    setSelectedSlug(item.slug);
    window.history.pushState(null, '', toAppHref(`/roadmap/${encodeURIComponent(item.slug)}`));
  };

  const closeDetailModal = () => {
    setSelectedSlug(null);
    const base =
      activeTab === 'suggestions'
        ? '/roadmap/suggestions'
        : activeTab === 'whats-new'
        ? '/roadmap/whats-new'
        : '/roadmap';
    window.history.replaceState(null, '', toAppHref(base));
  };

  const requestAuth = (action: PendingRoadmapAction, label: string) => {
    savePendingRoadmapAction(action);
    setAuthPrompt({ action, label });
  };

  const handleVote = async (item: CommunityRoadmapItem, sourceTab: 'board' | 'suggestions') => {
    if (!isAuthenticated) {
      requestAuth(
        { type: 'vote', itemId: item.id, itemSlug: item.slug, returnTab: sourceTab },
        `vote on "${item.title}"`
      );
      return;
    }
    const res = await toggleRoadmapVote(item.id);
    if (res.success && typeof res.voteCount === 'number') {
      const updater = (list: CommunityRoadmapItem[]) =>
        list.map((row) =>
          row.id === item.id
            ? { ...row, userHasVoted: Boolean(res.voted), voteCount: res.voteCount! }
            : row
        );
      setBoardItems(updater);
      setSuggestions(updater);
    }
  };

  const handleQuickMove = async (item: CommunityRoadmapItem, nextStatus: CommunityRoadmapStatus) => {
    if (!isAdmin || item.status === nextStatus) return;
    const res = await adminUpdateRoadmapItem(item.id, { status: nextStatus });
    if (res.success && res.item) {
      loadBoard();
      if (nextStatus === 'released') {
        setPrefillWhatsNewItem(res.item);
        setActiveTab('whats-new');
      }
    }
  };

  const handlePromoteSuggestion = async (item: CommunityRoadmapItem) => {
    if (!isAdmin) return;
    const res = await adminUpdateRoadmapItem(item.id, {
      kind: 'roadmap',
      status: item.status || 'planned',
    });
    if (res.success) {
      setPortalNotice(`Promoted "${item.title}" to the official roadmap without creating a duplicate.`);
      loadSuggestions();
      loadBoard();
    }
  };

  const handleCreateCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setCreatingCard(true);
    setCreateError(null);
    try {
      const res = await adminCreateRoadmapItem({
        title: newTitle.trim(),
        description: newDesc.trim(),
        category: newCategory,
        status: newStatus,
        kind: 'roadmap',
        isPublished: newPublished,
        isPinned: newPinned,
      });
      if (!res.success) {
        setCreateError(res.error || 'Could not create roadmap card.');
        return;
      }
      setCreateCardOpen(false);
      setNewTitle('');
      setNewDesc('');
      setNewPublished(true);
      setNewPinned(false);
      loadBoard();
    } finally {
      setCreatingCard(false);
    }
  };

  const navigateToAuthWithReturn = (mode: 'login' | 'register') => {
    setAuthPrompt(null);
    go(mode === 'login' ? '/login' : '/register');
  };

  const releasedBoardItems = boardItems.filter((i) => i.status === 'released');

  return (
    <div className="min-h-screen w-full overflow-x-hidden flex flex-col bg-[var(--app-bg)] text-[var(--text-primary)]">
      {/* Minimal Community Roadmap Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-[var(--divider-subtle)] bg-[var(--surface-panel)]/92 backdrop-blur-md">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          {/* Left: BufferPlus Logo */}
          <button
            type="button"
            onClick={() => go('/')}
            className="flex items-center gap-2 shrink-0 cursor-pointer"
            aria-label="BufferPlus home"
          >
            <BufferPlusLogo size={20} />
            <span className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)] whitespace-nowrap">
              BufferPlus
            </span>
          </button>

          {/* Center: Primary 3 Destinations */}
          <nav
            className="hidden md:flex items-center gap-1"
            aria-label="Roadmap navigation"
          >
            {[
              { id: 'suggestions' as const, label: 'Suggestion Boards' },
              { id: 'board' as const, label: 'Roadmap' },
              { id: 'whats-new' as const, label: "What's New" },
            ].map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => switchTab(tab.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[var(--text-primary)] text-[var(--surface-panel)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg-hover)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Right: Admin Edit Toggle + Account Control */}
          <div className="flex items-center gap-2 shrink-0">
            {isAdmin && (
              <button
                type="button"
                onClick={() => setEditMode((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  editMode
                    ? 'bg-[var(--text-primary)] text-[var(--surface-panel)] border-[var(--text-primary)]'
                    : 'bg-[var(--control-bg)] text-[var(--text-secondary)] border-[var(--divider-subtle)] hover:text-[var(--text-primary)]'
                }`}
              >
                {editMode ? <Shield className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
                <span>{editMode ? 'Editing' : 'Edit Roadmap'}</span>
              </button>
            )}

            {isAuthenticated ? (
              <button
                type="button"
                onClick={() => go('/dashboard')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--divider-subtle)] bg-[var(--control-bg)] hover:bg-[var(--control-bg-hover)] text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
              >
                <User className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{userDisplayName || 'Account'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => go('/login')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--text-primary)] text-[var(--surface-panel)] hover:opacity-90 cursor-pointer whitespace-nowrap"
              >
                Sign in
              </button>
            )}
          </div>
        </div>

        {/* Mobile Tab Strip */}
        <div className="md:hidden px-3 pb-2.5 flex items-center gap-1 overflow-x-auto">
          {[
            { id: 'suggestions' as const, label: 'Suggestion Boards' },
            { id: 'board' as const, label: 'Roadmap' },
            { id: 'whats-new' as const, label: "What's New" },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => switchTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[var(--text-primary)] text-[var(--surface-panel)]'
                    : 'text-[var(--text-secondary)] bg-[var(--control-bg)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1600px] mx-auto px-4 sm:px-6 py-6 space-y-4">
        {portalNotice && (
          <div className="rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] px-4 py-2.5 text-xs text-[var(--text-primary)] flex items-center justify-between gap-3">
            <span>{portalNotice}</span>
            <button
              type="button"
              onClick={() => setPortalNotice(null)}
              aria-label="Dismiss notice"
              className="text-[var(--text-tertiary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {activeTab === 'board' && (
          <RoadmapBoardView
            items={boardItems}
            counts={boardCounts}
            searchQuery={boardSearch}
            onSearchChange={setBoardSearch}
            categoryFilter={boardCategory}
            onCategoryChange={setBoardCategory}
            loading={boardLoading}
            isAdmin={isAdmin}
            editMode={editMode}
            onOpenItem={openItem}
            onVoteItem={(item) => handleVote(item, 'board')}
            onQuickMoveStatus={handleQuickMove}
            onOpenCreateCard={(status) => {
              setNewStatus(status);
              setCreateCardOpen(true);
            }}
          />
        )}

        {activeTab === 'suggestions' && (
          <SuggestionBoardsView
            items={suggestions}
            total={sugTotal}
            page={sugPage}
            totalPages={sugTotalPages}
            onPageChange={setSugPage}
            searchQuery={sugSearch}
            onSearchChange={(q) => {
              setSugSearch(q);
              setSugPage(1);
            }}
            categoryFilter={sugCategory}
            onCategoryChange={(c) => {
              setSugCategory(c);
              setSugPage(1);
            }}
            statusFilter={sugStatus}
            onStatusChange={(s) => {
              setSugStatus(s);
              setSugPage(1);
            }}
            sortBy={sugSort}
            onSortChange={setSugSort}
            includePromoted={sugIncludePromoted}
            onIncludePromotedChange={setSugIncludePromoted}
            loading={sugLoading}
            isAuthenticated={isAuthenticated}
            isAdmin={isAdmin}
            editMode={editMode}
            onRequireAuth={() =>
              requestAuth({ type: 'submit_suggestion', returnTab: 'suggestions' }, 'submit a suggestion')
            }
            onOpenItem={openItem}
            onVoteItem={(item) => handleVote(item, 'suggestions')}
            onPromoteItem={handlePromoteSuggestion}
            onSuggestionCreated={() => {
              setPortalNotice('Suggestion submitted to Exploring for review.');
              loadSuggestions();
            }}
            externalOpenComposer={openSuggestionComposer}
            onExternalComposerHandled={() => setOpenSuggestionComposer(false)}
          />
        )}

        {activeTab === 'whats-new' && (
          <WhatsNewView
            entries={changelog}
            loading={changelogLoading}
            isAdmin={isAdmin}
            editMode={editMode}
            releasedItems={releasedBoardItems}
            onOpenRoadmapSlug={(slug) => {
              setActiveTab('board');
              setSelectedSlug(slug);
              window.history.pushState(null, '', toAppHref(`/roadmap/${encodeURIComponent(slug)}`));
            }}
            onChanged={loadChangelog}
            prefillRoadmapItem={prefillWhatsNewItem}
            onPrefillHandled={() => setPrefillWhatsNewItem(null)}
          />
        )}
      </main>

      {/* Shareable Detail Modal */}
      {selectedSlug && (
        <RoadmapDetailModal
          itemIdOrSlug={selectedSlug}
          isAuthenticated={isAuthenticated}
          isAdmin={isAdmin}
          editMode={editMode}
          allItemsForMerge={[...boardItems, ...suggestions]}
          onClose={closeDetailModal}
          onRequireAuth={(actionType, item) =>
            requestAuth(
              {
                type: actionType,
                itemId: item.id,
                itemSlug: item.slug,
                returnTab: activeTab === 'suggestions' ? 'suggestions' : 'board',
              },
              `${actionType} on "${item.title}"`
            )
          }
          onItemChanged={() => {
            loadBoard();
            if (activeTab === 'suggestions') loadSuggestions();
          }}
          onRequestPublishWhatsNew={(item) => {
            closeDetailModal();
            setPrefillWhatsNewItem(item);
            setActiveTab('whats-new');
          }}
        />
      )}

      {/* Signed-Out Auth Requirement Modal */}
      {authPrompt && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Sign in required"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAuthPrompt(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--divider-subtle)] bg-[var(--surface-panel)] text-[var(--text-primary)] p-6 space-y-4 shadow-2xl">
            <div className="space-y-1.5">
              <h2 className="text-lg font-semibold">Free BufferPlus account required</h2>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                Sign in or create a free account to {authPrompt.label}. No paid subscription is required, and we&apos;ll bring you right back here afterwards.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => navigateToAuthWithReturn('login')}
                className="py-2.5 px-4 rounded-xl text-sm font-semibold bg-[var(--text-primary)] text-[var(--surface-panel)] hover:opacity-90 cursor-pointer"
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => navigateToAuthWithReturn('register')}
                className="py-2.5 px-4 rounded-xl text-sm font-medium border border-[var(--divider-subtle)] bg-[var(--control-bg)] hover:bg-[var(--control-bg-hover)] text-[var(--text-primary)] cursor-pointer"
              >
                Create Account
              </button>
            </div>
            <button
              type="button"
              onClick={() => setAuthPrompt(null)}
              className="w-full text-xs text-[var(--text-tertiary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Continue browsing
            </button>
          </div>
        </div>
      )}

      {/* Admin Create Roadmap Card Modal */}
      {isAdmin && createCardOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Create roadmap card"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCreateCardOpen(false);
          }}
        >
          <form
            onSubmit={handleCreateCard}
            className="w-full max-w-lg rounded-2xl border border-[var(--divider-subtle)] bg-[var(--surface-panel)] text-[var(--text-primary)] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">New Roadmap Card</h2>
              <button
                type="button"
                onClick={() => setCreateCardOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[var(--control-bg-hover)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              type="text"
              required
              minLength={3}
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Card title"
              className="w-full rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] px-3 py-2 text-sm"
            />
            <textarea
              rows={4}
              required
              minLength={5}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Describe the feature or milestone…"
              className="w-full rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <select
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value as CommunityRoadmapStatus)}
                className="rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] px-3 py-2 text-sm"
              >
                {ROADMAP_COLUMNS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as CommunityRoadmapCategory)}
                className="rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] px-3 py-2 text-sm"
              >
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)]">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newPublished}
                  onChange={(e) => setNewPublished(e.target.checked)}
                />
                Publish immediately
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newPinned}
                  onChange={(e) => setNewPinned(e.target.checked)}
                />
                Pin to top
              </label>
            </div>

            {createError && <p className="text-xs text-rose-400">{createError}</p>}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCreateCardOpen(false)}
                className="px-4 py-2 rounded-xl text-xs border border-[var(--divider-subtle)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingCard}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--text-primary)] text-[var(--surface-panel)] disabled:opacity-60 cursor-pointer"
              >
                {creatingCard ? 'Creating…' : 'Create Card'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
