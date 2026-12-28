import React, { useState } from 'react';
import { ArrowUpRight, Plus, Trash2, X } from 'lucide-react';
import {
  adminCreateChangelogEntry,
  adminDeleteChangelogEntry,
  type CommunityChangelogEntry,
  type CommunityRoadmapCategory,
  type CommunityRoadmapItem,
} from '../../services/studioApi';
import { CATEGORY_OPTIONS, getCategoryLabel } from './roadmapConstants';

interface WhatsNewViewProps {
  entries: CommunityChangelogEntry[];
  loading: boolean;
  isAdmin: boolean;
  editMode: boolean;
  releasedItems: CommunityRoadmapItem[];
  onOpenRoadmapSlug: (slug: string) => void;
  onChanged: () => void;
  prefillRoadmapItem?: CommunityRoadmapItem | null;
  onPrefillHandled?: () => void;
}

export const WhatsNewView: React.FC<WhatsNewViewProps> = ({
  entries,
  loading,
  isAdmin,
  editMode,
  releasedItems,
  onOpenRoadmapSlug,
  onChanged,
  prefillRoadmapItem = null,
  onPrefillHandled,
}) => {
  const [composerOpen, setComposerOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<CommunityRoadmapCategory>('platform');
  const [roadmapItemId, setRoadmapItemId] = useState('');
  const [releaseDate, setReleaseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [imageUrl, setImageUrl] = useState('');
  const [published, setPublished] = useState(true);
  const [previewMode, setPreviewMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activePrefill = prefillRoadmapItem;
  const isModalOpen = composerOpen || Boolean(activePrefill);

  React.useEffect(() => {
    if (activePrefill) {
      setTitle(activePrefill.title);
      setDescription(activePrefill.description);
      setCategory(activePrefill.category);
      setRoadmapItemId(activePrefill.id);
      setReleaseDate(new Date().toISOString().slice(0, 10));
      setPublished(true);
      setPreviewMode(false);
      setError(null);
    }
  }, [activePrefill]);

  const closeComposer = () => {
    setComposerOpen(false);
    setPreviewMode(false);
    setError(null);
    onPrefillHandled?.();
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await adminCreateChangelogEntry({
        title: title.trim(),
        description: description.trim(),
        category,
        roadmapItemId: roadmapItemId || null,
        imageUrl: imageUrl.trim() || null,
        published,
        releaseDate,
      });
      if (!res.success) {
        setError(res.error || "Could not save What's New entry.");
        return;
      }
      setTitle('');
      setDescription('');
      setImageUrl('');
      setRoadmapItemId('');
      closeComposer();
      onChanged();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await adminDeleteChangelogEntry(id);
    if (res.success) onChanged();
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            What&apos;s New
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Completed features and shipped product updates across BufferPlus.
          </p>
        </div>

        {isAdmin && editMode && (
          <button
            type="button"
            onClick={() => {
              setTitle('');
              setDescription('');
              setCategory('platform');
              setRoadmapItemId('');
              setImageUrl('');
              setPublished(true);
              setPreviewMode(false);
              setComposerOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--text-primary)] text-[var(--surface-panel)] px-4 py-2.5 text-sm font-semibold hover:opacity-90 cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>New Update</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="rounded-2xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] py-12 text-center text-sm text-[var(--text-tertiary)]">
          Loading release notes…
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-2xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-10 text-center text-sm text-[var(--text-secondary)]">
          No published updates yet.
        </div>
      ) : (
        <div className="space-y-4">
          {entries.map((entry) => (
            <article
              key={entry.id}
              className="rounded-2xl border border-[var(--divider-subtle)] bg-[var(--surface-panel)] p-5 sm:p-6 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-tertiary)]">
                <div className="flex flex-wrap items-center gap-2">
                  <time className="font-mono tabular-nums text-[var(--text-secondary)]">
                    {entry.releaseDate}
                  </time>
                  <span>·</span>
                  <span className="px-2 py-0.5 rounded border border-[var(--divider-subtle)] bg-[var(--control-bg)]">
                    {getCategoryLabel(entry.category)}
                  </span>
                  {!entry.published && (
                    <span className="px-2 py-0.5 rounded border border-[var(--divider-subtle)] text-[var(--text-secondary)]">
                      Draft
                    </span>
                  )}
                </div>

                {isAdmin && editMode && (
                  <button
                    type="button"
                    onClick={() => handleDelete(entry.id)}
                    aria-label={`Delete ${entry.title}`}
                    className="text-[var(--text-tertiary)] hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <h2 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                {entry.title}
              </h2>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed whitespace-pre-wrap">
                {entry.description}
              </p>

              {entry.imageUrl && (
                <img
                  src={entry.imageUrl}
                  alt={entry.title}
                  className="w-full max-h-80 object-cover rounded-xl border border-[var(--divider-subtle)]"
                />
              )}

              {entry.roadmapItemSlug && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => onOpenRoadmapSlug(entry.roadmapItemSlug!)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline underline-offset-4 cursor-pointer"
                  >
                    <span>View roadmap item: {entry.roadmapItemTitle || entry.title}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {/* Admin What's New Composer */}
      {isAdmin && isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Publish What's New entry"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeComposer();
          }}
        >
          <form
            onSubmit={handlePublish}
            className="w-full max-w-xl rounded-2xl border border-[var(--divider-subtle)] bg-[var(--surface-panel)] text-[var(--text-primary)] p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Publish What&apos;s New Entry</h2>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setPreviewMode((v) => !v)}
                  className="text-xs underline text-[var(--text-secondary)] cursor-pointer"
                >
                  {previewMode ? 'Edit' : 'Preview'}
                </button>
                <button
                  type="button"
                  onClick={closeComposer}
                  aria-label="Close update modal"
                  className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[var(--control-bg-hover)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {previewMode ? (
              <div className="rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-4 space-y-2">
                <p className="text-xs font-mono text-[var(--text-tertiary)]">
                  {releaseDate} · {getCategoryLabel(category)} · {published ? 'Published' : 'Draft'}
                </p>
                <h3 className="text-base font-semibold">{title || 'Untitled update'}</h3>
                <p className="text-sm text-[var(--text-secondary)] whitespace-pre-wrap">{description}</p>
              </div>
            ) : (
              <>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Update title"
                  className="w-full rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] px-3 py-2 text-sm"
                />
                <textarea
                  required
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe what shipped (only claim features that are actually released)…"
                  className="w-full rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] px-3 py-2 text-sm"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as CommunityRoadmapCategory)}
                    className="rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] px-3 py-2 text-sm"
                  >
                    {CATEGORY_OPTIONS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    value={releaseDate}
                    onChange={(e) => setReleaseDate(e.target.value)}
                    className="rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] px-3 py-2 text-sm"
                  />
                </div>
                <select
                  value={roadmapItemId}
                  onChange={(e) => setRoadmapItemId(e.target.value)}
                  className="w-full rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] px-3 py-2 text-sm"
                >
                  <option value="">Optional: Link to released roadmap item…</option>
                  {releasedItems.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="Optional HTTPS image URL"
                  className="w-full rounded-xl border border-[var(--divider-subtle)] bg-[var(--control-bg)] px-3 py-2 text-sm"
                />
                <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={published}
                    onChange={(e) => setPublished(e.target.checked)}
                  />
                  Publish immediately
                </label>
              </>
            )}

            {error && <p className="text-xs text-rose-400">{error}</p>}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={closeComposer}
                className="px-4 py-2 rounded-xl text-xs border border-[var(--divider-subtle)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--text-primary)] text-[var(--surface-panel)] disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Saving…' : published ? 'Publish Update' : 'Save Draft'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
