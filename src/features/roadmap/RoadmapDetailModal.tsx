import React, { useEffect, useState } from 'react';
import {
  ArrowUp,
  Bell,
  BellOff,
  Check,
  Clock,
  Copy,
  Eye,
  EyeOff,
  GitMerge,
  MessageSquare,
  Pencil,
  Pin,
  Send,
  Shield,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  adminDeleteRoadmapItem,
  adminMergeRoadmapItem,
  adminModerateRoadmapComment,
  adminUpdateRoadmapItem,
  fetchRoadmapItemDetail,
  postRoadmapComment,
  toggleRoadmapFollow,
  toggleRoadmapVote,
  type CommunityRoadmapCategory,
  type CommunityRoadmapComment,
  type CommunityRoadmapHistoryEntry,
  type CommunityRoadmapItem,
  type CommunityRoadmapStatus,
} from '../../services/studioApi';
import { toAppHref } from '../../utils/router';
import {
  CATEGORY_OPTIONS,
  ROADMAP_COLUMNS,
  ROADMAP_COLUMN_MAP,
  formatRelativeDate,
  getCategoryLabel,
} from './roadmapConstants';

interface RoadmapDetailModalProps {
  itemIdOrSlug: string;
  isAuthenticated: boolean;
  isAdmin: boolean;
  editMode: boolean;
  allItemsForMerge: CommunityRoadmapItem[];
  onClose: () => void;
  onRequireAuth: (actionType: 'vote' | 'follow' | 'comment', item: CommunityRoadmapItem) => void;
  onItemChanged: (updated?: CommunityRoadmapItem) => void;
  onRequestPublishWhatsNew?: (item: CommunityRoadmapItem) => void;
}

export const RoadmapDetailModal: React.FC<RoadmapDetailModalProps> = ({
  itemIdOrSlug,
  isAuthenticated,
  isAdmin,
  editMode,
  allItemsForMerge,
  onClose,
  onRequireAuth,
  onItemChanged,
  onRequestPublishWhatsNew,
}) => {
  const [item, setItem] = useState<CommunityRoadmapItem | null>(null);
  const [comments, setComments] = useState<CommunityRoadmapComment[]>([]);
  const [history, setHistory] = useState<CommunityRoadmapHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [commentBody, setCommentBody] = useState('');
  const [isOfficialReply, setIsOfficialReply] = useState(false);
  const [isUpdateNote, setIsUpdateNote] = useState(false);
  const [postingComment, setPostingComment] = useState(false);

  const [copiedLink, setCopiedLink] = useState(false);
  const [showAdminEdit, setShowAdminEdit] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editCategory, setEditCategory] = useState<CommunityRoadmapCategory>('other');
  const [editStatus, setEditStatus] = useState<CommunityRoadmapStatus>('exploring');
  const [editKind, setEditKind] = useState<'roadmap' | 'suggestion'>('roadmap');
  const [editPublished, setEditPublished] = useState(true);
  const [editPinned, setEditPinned] = useState(false);
  const [editStatusNote, setEditStatusNote] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);

  const [mergeTargetId, setMergeTargetId] = useState('');
  const [merging, setMerging] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const loadDetail = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchRoadmapItemDetail(itemIdOrSlug);
      if (!res.success || !res.item) {
        setError(res.error || 'Could not find this roadmap item.');
        setItem(null);
        return;
      }
      setItem(res.item);
      setComments(res.comments || []);
      setHistory(res.statusHistory || []);
      setEditTitle(res.item.title);
      setEditDesc(res.item.description);
      setEditCategory(res.item.category);
      setEditStatus(res.item.status);
      setEditKind(res.item.kind);
      setEditPublished(res.item.isPublished);
      setEditPinned(res.item.isPinned);
    } catch {
      setError('Unable to load item details right now.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemIdOrSlug]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleCopyShareUrl = () => {
    if (!item) return;
    const shareUrl = `${window.location.origin}${toAppHref(`/roadmap/${encodeURIComponent(item.slug)}`)}`;
    navigator.clipboard?.writeText(shareUrl).then(() => {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    });
  };

  const handleVote = async () => {
    if (!item) return;
    if (!isAuthenticated) {
      onRequireAuth('vote', item);
      return;
    }
    const res = await toggleRoadmapVote(item.id);
    if (res.success && typeof res.voteCount === 'number') {
      const updated: CommunityRoadmapItem = {
        ...item,
        userHasVoted: Boolean(res.voted),
        voteCount: res.voteCount,
      };
      setItem(updated);
      onItemChanged(updated);
    }
  };

  const handleFollow = async () => {
    if (!item) return;
    if (!isAuthenticated) {
      onRequireAuth('follow', item);
      return;
    }
    const res = await toggleRoadmapFollow(item.id);
    if (res.success) {
      const updated: CommunityRoadmapItem = {
        ...item,
        userIsFollowing: Boolean(res.following),
      };
      setItem(updated);
      onItemChanged(updated);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item) return;
    if (!isAuthenticated) {
      onRequireAuth('comment', item);
      return;
    }
    if (commentBody.trim().length < 2) return;
    setPostingComment(true);
    try {
      const res = await postRoadmapComment(item.id, {
        body: commentBody.trim(),
        isOfficial: isAdmin && isOfficialReply,
        isUpdate: isAdmin && isUpdateNote,
      });
      if (res.success && res.comment) {
        setComments((prev) => [...prev, res.comment!]);
        setCommentBody('');
        setIsOfficialReply(false);
        setIsUpdateNote(false);
        const updated: CommunityRoadmapItem = {
          ...item,
          commentCount: res.commentCount ?? item.commentCount + 1,
          hasRecentUpdate: item.hasRecentUpdate || (isAdmin && (isOfficialReply || isUpdateNote)),
        };
        setItem(updated);
        onItemChanged(updated);
      } else {
        setActionNotice(res.error || 'Could not post comment.');
      }
    } finally {
      setPostingComment(false);
    }
  };

  const handleSaveAdminEdit = async () => {
    if (!item || !isAdmin) return;
    setSavingEdit(true);
    setActionNotice(null);
    const wasReleased = item.status === 'released';
    try {
      const res = await adminUpdateRoadmapItem(item.id, {
        title: editTitle.trim(),
        description: editDesc.trim(),
        category: editCategory,
        status: editStatus,
        kind: editKind,
        isPublished: editPublished,
        isPinned: editPinned,
        statusNote: editStatusNote.trim() || undefined,
      });
      if (!res.success || !res.item) {
        setActionNotice(res.error || 'Could not save changes.');
        return;
      }
      setItem(res.item);
      setShowAdminEdit(false);
      setPreviewMode(false);
      setEditStatusNote('');
      setActionNotice('Changes saved.');
      onItemChanged(res.item);
      await loadDetail();
      if (!wasReleased && res.item.status === 'released' && onRequestPublishWhatsNew) {
        onRequestPublishWhatsNew(res.item);
      }
    } finally {
      setSavingEdit(false);
    }
  };

  const handleMerge = async () => {
    if (!item || !mergeTargetId || !isAdmin) return;
    setMerging(true);
    setActionNotice(null);
    try {
      const res = await adminMergeRoadmapItem(item.id, mergeTargetId);
      if (res.success) {
        onItemChanged();
        onClose();
      } else {
        setActionNotice(res.error || 'Could not merge duplicate.');
      }
    } finally {
      setMerging(false);
    }
  };

  const handleDelete = async () => {
    if (!item || !isAdmin) return;
    const res = await adminDeleteRoadmapItem(item.id);
    if (res.success) {
      onItemChanged();
      onClose();
    } else {
      setActionNotice(res.error || 'Could not delete item.');
    }
  };

  const handleModerateComment = async (comment: CommunityRoadmapComment) => {
    if (!item || !isAdmin) return;
    const res = await adminModerateRoadmapComment(item.id, comment.id, !comment.isHidden);
    if (res.success) {
      setComments((prev) =>
        prev.map((c) => (c.id === comment.id ? { ...c, isHidden: Boolean(res.isHidden) } : c))
      );
      if (typeof res.commentCount === 'number') {
        const updated = { ...item, commentCount: res.commentCount };
        setItem(updated);
        onItemChanged(updated);
      }
    }
  };

  const mergeCandidates = allItemsForMerge.filter((c) => item && c.id !== item.id && !c.mergedIntoId);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={item?.title || 'Roadmap item details'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border border-[var(--divider-subtle)] bg-[var(--surface-panel)] text-[var(--text-primary)] shadow-2xl overflow-hidden">
        {/* Top Modal Header */}
        <div className="px-5 py-3.5 border-b border-[var(--divider-subtle)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {item && (
              <>
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] px-2 py-0.5 rounded-md border border-[var(--divider-subtle)] bg-[var(--control-bg)] text-[var(--text-secondary)]">
                  {ROADMAP_COLUMN_MAP[item.status]?.label}
                </span>
                <span className="text-[11px] text-[var(--text-tertiary)] truncate">
                  {getCategoryLabel(item.category)}
                </span>
                {item.kind === 'suggestion' && (
                  <span className="text-[10.5px] font-medium px-2 py-0.5 rounded-md border border-[var(--divider-subtle)] text-[var(--text-tertiary)]">
                    Suggestion
                  </span>
                )}
                {!item.isPublished && (
                  <span className="text-[10.5px] font-medium px-2 py-0.5 rounded-md border border-[var(--divider-subtle)] text-[var(--text-tertiary)]">
                    Draft
                  </span>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {item && (
              <button
                type="button"
                onClick={handleCopyShareUrl}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-[var(--divider-subtle)] bg-[var(--control-bg)] hover:bg-[var(--control-bg-hover)] text-[var(--text-secondary)] cursor-pointer"
                title="Copy shareable link"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{copiedLink ? 'Copied' : 'Share'}</span>
              </button>
            )}
            {isAdmin && (editMode || showAdminEdit) && item && (
              <button
                type="button"
                onClick={() => setShowAdminEdit((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-[var(--divider-subtle)] bg-[var(--control-bg)] hover:bg-[var(--control-bg-hover)] text-[var(--text-primary)] cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>{showAdminEdit ? 'Close Edit' : 'Edit'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close detail dialog"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg-hover)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-6">
          {loading ? (
            <p className="text-sm text-[var(--text-secondary)] py-10 text-center">Loading details…</p>
          ) : error || !item ? (
            <p className="text-sm text-[var(--text-secondary)] py-10 text-center">{error || 'Item not found.'}</p>
          ) : (
            <>
              {actionNotice && (
                <div className="rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
                  {actionNotice}
                </div>
              )}

              {/* Admin Inline Editor */}
              {isAdmin && showAdminEdit ? (
                <div className="rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-4 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5" />
                      Admin Editor
                    </span>
                    <button
                      type="button"
                      onClick={() => setPreviewMode((v) => !v)}
                      className="text-xs underline text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      {previewMode ? 'Back to fields' : 'Preview changes'}
                    </button>
                  </div>

                  {previewMode ? (
                    <div className="rounded-xl border border-[var(--divider-subtle)] bg-[var(--surface-panel)] p-4 space-y-2">
                      <p className="text-[11px] uppercase tracking-wider text-[var(--text-tertiary)]">
                        {ROADMAP_COLUMN_MAP[editStatus]?.label} · {getCategoryLabel(editCategory)} ·{' '}
                        {editPublished ? 'Published' : 'Draft'}
                      </p>
                      <h3 className="text-lg font-semibold text-[var(--text-primary)]">{editTitle}</h3>
                      <p className="text-sm text-[var(--text-secondary)] whitespace-pre-wrap">{editDesc}</p>
                    </div>
                  ) : (
                    <>
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="w-full rounded-lg border border-[var(--divider-subtle)] bg-[var(--surface-panel)] px-3 py-2 text-sm text-[var(--text-primary)]"
                        placeholder="Title"
                      />
                      <textarea
                        rows={4}
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                        className="w-full rounded-lg border border-[var(--divider-subtle)] bg-[var(--surface-panel)] px-3 py-2 text-sm text-[var(--text-primary)]"
                        placeholder="Description"
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <select
                          value={editStatus}
                          onChange={(e) => setEditStatus(e.target.value as CommunityRoadmapStatus)}
                          className="rounded-lg border border-[var(--divider-subtle)] bg-[var(--surface-panel)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
                        >
                          {ROADMAP_COLUMNS.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                        <select
                          value={editCategory}
                          onChange={(e) => setEditCategory(e.target.value as CommunityRoadmapCategory)}
                          className="rounded-lg border border-[var(--divider-subtle)] bg-[var(--surface-panel)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
                        >
                          {CATEGORY_OPTIONS.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                        <select
                          value={editKind}
                          onChange={(e) => setEditKind(e.target.value as 'roadmap' | 'suggestion')}
                          className="rounded-lg border border-[var(--divider-subtle)] bg-[var(--surface-panel)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
                        >
                          <option value="roadmap">Official Roadmap</option>
                          <option value="suggestion">Suggestion Board</option>
                        </select>
                      </div>
                      <input
                        type="text"
                        value={editStatusNote}
                        onChange={(e) => setEditStatusNote(e.target.value)}
                        className="w-full rounded-lg border border-[var(--divider-subtle)] bg-[var(--surface-panel)] px-3 py-2 text-xs text-[var(--text-primary)]"
                        placeholder="Optional status change note (shown in status history)"
                      />
                      <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)]">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editPublished}
                            onChange={(e) => setEditPublished(e.target.checked)}
                          />
                          Published publicly
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editPinned}
                            onChange={(e) => setEditPinned(e.target.checked)}
                          />
                          Pin to top
                        </label>
                      </div>
                    </>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--divider-subtle)]">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={handleSaveAdminEdit}
                        className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--text-primary)] text-[var(--surface-panel)] cursor-pointer disabled:opacity-60"
                      >
                        {savingEdit ? 'Saving…' : 'Save Changes'}
                      </button>
                      {item.status === 'released' && onRequestPublishWhatsNew && (
                        <button
                          type="button"
                          onClick={() => onRequestPublishWhatsNew(item)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--divider-subtle)] hover:bg-[var(--control-bg-hover)] text-[var(--text-primary)] cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          Publish What&apos;s New
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleDelete}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>

                  {/* Merge duplicate */}
                  {mergeCandidates.length > 0 && (
                    <div className="pt-3 border-t border-[var(--divider-subtle)] flex flex-col sm:flex-row gap-2">
                      <select
                        value={mergeTargetId}
                        onChange={(e) => setMergeTargetId(e.target.value)}
                        className="flex-1 rounded-lg border border-[var(--divider-subtle)] bg-[var(--surface-panel)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                      >
                        <option value="">Merge duplicate into…</option>
                        {mergeCandidates.slice(0, 80).map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title} ({ROADMAP_COLUMN_MAP[c.status]?.label})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!mergeTargetId || merging}
                        onClick={handleMerge}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--divider-subtle)] hover:bg-[var(--control-bg-hover)] disabled:opacity-50 cursor-pointer"
                      >
                        <GitMerge className="w-3.5 h-3.5" />
                        {merging ? 'Merging…' : 'Merge'}
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row items-start gap-4">
                  {/* Left Vote Column */}
                  <button
                    type="button"
                    onClick={handleVote}
                    aria-pressed={item.userHasVoted}
                    className={`w-16 shrink-0 rounded-xl border py-2.5 flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                      item.userHasVoted
                        ? 'bg-[var(--text-primary)] text-[var(--surface-panel)] border-[var(--text-primary)]'
                        : 'bg-[var(--control-bg)] text-[var(--text-primary)] border-[var(--divider-subtle)] hover:bg-[var(--control-bg-hover)]'
                    }`}
                  >
                    <ArrowUp className="w-4 h-4" />
                    <span className="text-sm font-semibold tabular-nums">{item.voteCount}</span>
                  </button>

                  <div className="flex-1 min-w-0 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {item.isPinned && (
                        <Pin className="w-3.5 h-3.5 text-[var(--text-tertiary)] shrink-0" />
                      )}
                      <h2 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
                        {item.title}
                      </h2>
                    </div>
                    <p className="text-sm text-[var(--text-secondary)] leading-relaxed whitespace-pre-wrap">
                      {item.description}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <span className="text-xs text-[var(--text-tertiary)]">
                        Submitted by {item.authorDisplayName} · {formatRelativeDate(item.createdAt)}
                      </span>
                      <button
                        type="button"
                        onClick={handleFollow}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--divider-subtle)] bg-[var(--control-bg)] hover:bg-[var(--control-bg-hover)] text-[var(--text-primary)] cursor-pointer"
                      >
                        {item.userIsFollowing ? (
                          <>
                            <BellOff className="w-3.5 h-3.5" />
                            <span>Following</span>
                          </>
                        ) : (
                          <>
                            <Bell className="w-3.5 h-3.5" />
                            <span>Follow updates</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Status History */}
              {history.length > 0 && (
                <section className="space-y-2.5 pt-4 border-t border-[var(--divider-subtle)]">
                  <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--text-tertiary)] flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    Status History
                  </h3>
                  <div className="space-y-2">
                    {history.map((h) => (
                      <div
                        key={h.id}
                        className="text-xs text-[var(--text-secondary)] flex flex-wrap items-baseline justify-between gap-2"
                      >
                        <span>
                          Moved to{' '}
                          <strong className="text-[var(--text-primary)]">
                            {ROADMAP_COLUMN_MAP[h.toStatus as CommunityRoadmapStatus]?.label || h.toStatus}
                          </strong>
                          {h.note ? ` — ${h.note}` : ''}
                        </span>
                        <span className="text-[var(--text-tertiary)] tabular-nums">
                          {formatRelativeDate(h.createdAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Comments & Official Team Responses */}
              <section className="space-y-4 pt-4 border-t border-[var(--divider-subtle)]">
                <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--text-tertiary)] flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5" />
                  Discussion ({comments.filter((c) => !c.isHidden).length})
                </h3>

                <form onSubmit={handlePostComment} className="space-y-2.5">
                  <textarea
                    rows={2}
                    value={commentBody}
                    onChange={(e) => setCommentBody(e.target.value)}
                    onFocus={() => {
                      if (!isAuthenticated) onRequireAuth('comment', item);
                    }}
                    placeholder={
                      isAuthenticated
                        ? 'Add your feedback, use case, or question…'
                        : 'Sign in or create a free account to join the discussion…'
                    }
                    className="w-full rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:border-[var(--text-secondary)]"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
                      {isAdmin && (
                        <>
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={isOfficialReply}
                              onChange={(e) => setIsOfficialReply(e.target.checked)}
                            />
                            Official team response
                          </label>
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={isUpdateNote}
                              onChange={(e) => setIsUpdateNote(e.target.checked)}
                            />
                            Progress update
                          </label>
                        </>
                      )}
                    </div>
                    <button
                      type="submit"
                      disabled={postingComment || (isAuthenticated && commentBody.trim().length < 2)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--text-primary)] text-[var(--surface-panel)] hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{postingComment ? 'Posting…' : 'Post Comment'}</span>
                    </button>
                  </div>
                </form>

                {comments.length === 0 ? (
                  <p className="text-xs text-[var(--text-tertiary)] py-3">
                    No comments yet. Share how this feature would help your workflow.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {comments.map((c) => (
                      <div
                        key={c.id}
                        className={`rounded-xl border p-3.5 space-y-1.5 ${
                          c.isOfficial
                            ? 'border-[var(--text-primary)]/25 bg-[var(--control-bg-hover)]'
                            : 'border-[var(--divider-subtle)] bg-[var(--control-bg)]'
                        } ${c.isHidden ? 'opacity-50' : ''}`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-[var(--text-primary)]">
                              {c.authorDisplayName}
                            </span>
                            {c.isOfficial && (
                              <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[var(--text-primary)] text-[var(--surface-panel)]">
                                Official
                              </span>
                            )}
                            {c.isUpdate && (
                              <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded border border-[var(--divider-subtle)] text-[var(--text-secondary)]">
                                Update
                              </span>
                            )}
                            {c.isHidden && (
                              <span className="text-[10px] text-rose-400">Hidden</span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] text-[var(--text-tertiary)]">
                              {formatRelativeDate(c.createdAt)}
                            </span>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => handleModerateComment(c)}
                                title={c.isHidden ? 'Restore comment' : 'Hide comment'}
                                className="text-[var(--text-tertiary)] hover:text-[var(--text-primary)] cursor-pointer"
                              >
                                {c.isHidden ? (
                                  <Eye className="w-3.5 h-3.5" />
                                ) : (
                                  <EyeOff className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-sm text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed">
                          {c.body}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
