import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  ExternalLink,
  Globe,
  GripVertical,
  History,
  ImagePlus,
  Inbox,
  Layout,
  Monitor,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  WebsiteAssetItem,
  WebsiteButton,
  WebsitePageContent,
  WebsitePageSlug,
  WebsiteSection,
  WebsiteSectionBackground,
  WebsiteSectionItem,
  WebsiteSectionType,
  WebsiteSiteSettings,
  WebsiteVersionSummary,
} from '../../types/platform';
import {
  deleteWebsiteAsset,
  fetchAdminWebsiteData,
  fetchWebsiteVersions,
  publishWebsitePage,
  restoreWebsiteVersion,
  saveWebsiteDraft,
  saveWebsiteSettings,
  uploadWebsiteAsset,
  type AdminWebsitePageBundle,
  type ContactSubmissionItem,
} from '../../services/studioApi';
import { SectionRenderer } from '../website/SectionRenderer';
import { BUILTIN_IMAGE_OPTIONS, resolveWebsiteMediaUrl } from '../website/mediaMap';
import { navigateToPath } from '../../utils/router';

const PAGE_LABELS: Record<WebsitePageSlug, string> = {
  home: 'Home',
  about: 'About',
  features: 'Features',
  pricing: 'Pricing',
  contact: 'Contact',
};

const SECTION_TYPE_OPTIONS: Array<{ type: WebsiteSectionType; label: string }> = [
  { type: 'hero', label: 'Hero Banner' },
  { type: 'feature_grid', label: 'Feature Grid' },
  { type: 'showcase_split', label: 'Image + Text Split' },
  { type: 'steps', label: 'Steps / Workflow' },
  { type: 'pricing_cards', label: 'Pricing Cards' },
  { type: 'faq', label: 'FAQ Accordion' },
  { type: 'cta_banner', label: 'Call to Action Banner' },
  { type: 'text_story', label: 'Story / Text Block' },
  { type: 'contact_form', label: 'Contact Form' },
];

const BACKGROUND_OPTIONS: Array<{ value: WebsiteSectionBackground; label: string }> = [
  { value: 'transparent', label: 'Clear (over wallpaper)' },
  { value: 'glass', label: 'Liquid Glass panel' },
  { value: 'dark', label: 'Deep Dark card' },
  { value: 'accent', label: 'Accent Gradient' },
  { value: 'wallpaper', label: 'Soft Tint' },
];

function createEmptySection(type: WebsiteSectionType): WebsiteSection {
  const id = `sec-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const base: WebsiteSection = {
    id,
    type,
    eyebrow: 'Section',
    heading: type === 'hero' ? 'New headline' : 'Section heading',
    subheading: 'Describe the value or detail clearly in one or two sentences.',
    background: type === 'hero' || type === 'cta_banner' ? 'glass' : 'transparent',
  };

  if (type === 'hero' || type === 'showcase_split') {
    base.imageUrl = 'builtin:hero_studio';
    base.imageAlt = 'BufferPlus visual';
    base.imagePosition = 'right';
    base.primaryButton = { label: 'Create Account', href: '/register', variant: 'accent' };
  }
  if (type === 'cta_banner') {
    base.primaryButton = { label: 'Get Started', href: '/register', variant: 'accent' };
  }
  if (type === 'feature_grid' || type === 'steps' || type === 'faq' || type === 'pricing_cards') {
    base.items = [
      {
        id: `item-${Date.now().toString(36)}-1`,
        eyebrow: '01',
        title: type === 'faq' ? 'Common question' : 'First item',
        description: 'Clear, factual description grounded in what BufferPlus actually does.',
        icon: 'sparkles',
        bullets: type === 'pricing_cards' ? ['Core feature included'] : undefined,
        meta: type === 'pricing_cards' ? 'Free to start' : undefined,
      },
    ];
  }
  if (type === 'text_story' || type === 'showcase_split') {
    base.body = 'Add supporting copy here. Formatting uses plain text only—no HTML or scripts.';
  }
  return base;
}

export const WebsiteBuilder: React.FC = () => {
  const [mode, setMode] = useState<'pages' | 'navigation' | 'messages'>('pages');
  const [pages, setPages] = useState<Record<WebsitePageSlug, AdminWebsitePageBundle> | null>(null);
  const [activeSlug, setActiveSlug] = useState<WebsitePageSlug>('home');
  const [draftPage, setDraftPage] = useState<WebsitePageContent | null>(null);
  const [settingsDraft, setSettingsDraft] = useState<WebsiteSiteSettings | null>(null);
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [pageDirty, setPageDirty] = useState(false);
  const [assets, setAssets] = useState<WebsiteAssetItem[]>([]);
  const [messages, setMessages] = useState<ContactSubmissionItem[]>([]);

  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [showAddMenu, setShowAddMenu] = useState(false);

  const [versionsOpen, setVersionsOpen] = useState(false);
  const [versions, setVersions] = useState<WebsiteVersionSummary[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const activeSlugRef = useRef<WebsitePageSlug>(activeSlug);
  activeSlugRef.current = activeSlug;

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setNotice(null);
    try {
      const res = await fetchAdminWebsiteData();
      if (!res.success || !res.pages || res.pages.length === 0) {
        const msg = res.error || 'Could not load website builder data.';
        setLoadError(msg);
        setNotice({ kind: 'err', text: msg });
        return;
      }
      const map = {} as Record<WebsitePageSlug, AdminWebsitePageBundle>;
      for (const p of res.pages) {
        if (p && p.slug) map[p.slug] = p;
      }
      const currentSlug = activeSlugRef.current;
      const targetSlug = map[currentSlug] ? currentSlug : (Object.keys(map)[0] as WebsitePageSlug);
      if (targetSlug && targetSlug !== currentSlug) {
        setActiveSlug(targetSlug);
      }
      const activeBundle = targetSlug ? map[targetSlug] : undefined;
      setPages(map);
      setDraftPage(activeBundle?.draft ? structuredClone(activeBundle.draft) : null);
      setSelectedSectionId(activeBundle?.draft?.sections?.[0]?.id || null);
      if (res.settings?.draft) setSettingsDraft(structuredClone(res.settings.draft));
      setAssets(res.assets || []);
      setMessages(res.contactSubmissions || []);
      setPageDirty(false);
      setSettingsDirty(false);
    } catch (err) {
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      const msg = `Could not reach the website editor API${detail}. Check your connection and retry.`;
      setLoadError(msg);
      setNotice({ kind: 'err', text: msg });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const selectPage = (slug: WebsitePageSlug) => {
    setActiveSlug(slug);
    if (pages && pages[slug]) {
      setDraftPage(structuredClone(pages[slug].draft));
      setSelectedSectionId(pages[slug].draft.sections[0]?.id || null);
      setPageDirty(false);
    }
    setNotice(null);
  };

  const selectedSection =
    draftPage?.sections.find((s) => s.id === selectedSectionId) || null;

  const updateDraft = (updater: (prev: WebsitePageContent) => WebsitePageContent) => {
    setDraftPage((prev) => {
      if (!prev) return prev;
      setPageDirty(true);
      return updater(prev);
    });
  };

  const updateSection = (sectionId: string, patch: Partial<WebsiteSection>) => {
    updateDraft((prev) => ({
      ...prev,
      sections: prev.sections.map((s) => (s.id === sectionId ? { ...s, ...patch } : s)),
    }));
  };

  const moveSection = (from: number, to: number) => {
    if (!draftPage || to < 0 || to >= draftPage.sections.length || from === to) return;
    updateDraft((prev) => {
      const next = [...prev.sections];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return { ...prev, sections: next };
    });
  };

  const addSection = (type: WebsiteSectionType) => {
    const newSec = createEmptySection(type);
    updateDraft((prev) => ({
      ...prev,
      sections: [...prev.sections, newSec],
    }));
    setSelectedSectionId(newSec.id);
    setShowAddMenu(false);
  };

  const duplicateSection = (sectionId: string) => {
    if (!draftPage) return;
    const idx = draftPage.sections.findIndex((s) => s.id === sectionId);
    if (idx === -1) return;
    const copy: WebsiteSection = structuredClone(draftPage.sections[idx]);
    copy.id = `sec-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    copy.items = copy.items?.map((it, i) => ({
      ...it,
      id: `item-${Date.now().toString(36)}-${i}`,
    }));
    updateDraft((prev) => {
      const next = [...prev.sections];
      next.splice(idx + 1, 0, copy);
      return { ...prev, sections: next };
    });
    setSelectedSectionId(copy.id);
  };

  const removeSection = (sectionId: string) => {
    updateDraft((prev) => {
      const next = prev.sections.filter((s) => s.id !== sectionId);
      if (selectedSectionId === sectionId) {
        setSelectedSectionId(next[0]?.id || null);
      }
      return { ...prev, sections: next };
    });
  };

  const handleSaveDraft = async () => {
    if (!draftPage) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await saveWebsiteDraft(activeSlug, draftPage);
      if (res.success && res.page) {
        setDraftPage(res.page);
        setPages((prev) =>
          prev
            ? {
                ...prev,
                [activeSlug]: {
                  ...prev[activeSlug],
                  draft: res.page!,
                  hasUnpublishedChanges: true,
                },
              }
            : prev
        );
        setPageDirty(false);
        setNotice({
          kind: 'ok',
          text: `Draft saved for ${PAGE_LABELS[activeSlug]}. Public visitors won’t see it until you publish.`,
        });
      } else {
        setNotice({ kind: 'err', text: res.error || 'Could not save draft.' });
      }
    } catch (err) {
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      setNotice({ kind: 'err', text: `Network error saving draft${detail}.` });
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    if (!draftPage) return;
    setPublishing(true);
    setNotice(null);
    try {
      const res = await publishWebsitePage(activeSlug, draftPage);
      if (res.success && res.page) {
        setDraftPage(res.page);
        setPages((prev) =>
          prev
            ? {
                ...prev,
                [activeSlug]: {
                  ...prev[activeSlug],
                  draft: res.page!,
                  published: res.page!,
                  currentVersion: res.version || (prev[activeSlug].currentVersion || 1) + 1,
                  hasUnpublishedChanges: false,
                },
              }
            : prev
        );
        setPageDirty(false);
        setNotice({
          kind: 'ok',
          text: `Published ${PAGE_LABELS[activeSlug]} (version ${res.version || 'latest'}) live.`,
        });
      } else {
        setNotice({ kind: 'err', text: res.error || 'Could not publish page.' });
      }
    } catch (err) {
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      setNotice({ kind: 'err', text: `Network error publishing page${detail}.` });
    } finally {
      setPublishing(false);
    }
  };

  const openVersions = async () => {
    setVersionsOpen(true);
    setLoadingVersions(true);
    try {
      const res = await fetchWebsiteVersions(activeSlug);
      if (res.success) {
        setVersions(res.versions || []);
      } else {
        setVersions([]);
        setNotice({ kind: 'err', text: res.error || 'Could not load version history.' });
      }
    } catch (err) {
      setVersions([]);
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      setNotice({ kind: 'err', text: `Network error loading version history${detail}.` });
    } finally {
      setLoadingVersions(false);
    }
  };

  const handleRestoreVersion = async (versionId: string) => {
    setNotice(null);
    try {
      const res = await restoreWebsiteVersion(activeSlug, versionId);
      if (res.success && res.page) {
        setDraftPage(res.page);
        setPages((prev) =>
          prev
            ? {
                ...prev,
                [activeSlug]: {
                  ...prev[activeSlug],
                  draft: res.page!,
                  published: res.page!,
                  currentVersion: res.version || prev[activeSlug].currentVersion || 1,
                  hasUnpublishedChanges: false,
                },
              }
            : prev
        );
        setSelectedSectionId(res.page.sections[0]?.id || null);
        setPageDirty(false);
        setVersionsOpen(false);
        setNotice({ kind: 'ok', text: `Restored previous version live on ${PAGE_LABELS[activeSlug]}.` });
      } else {
        setNotice({ kind: 'err', text: res.error || 'Restore failed.' });
      }
    } catch (err) {
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      setNotice({ kind: 'err', text: `Network error restoring version${detail}.` });
    }
  };

  const handleSaveSettings = async (publishNow: boolean) => {
    if (!settingsDraft) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await saveWebsiteSettings(settingsDraft, publishNow);
      if (res.success && res.settings) {
        setSettingsDraft(res.settings);
        setSettingsDirty(false);
        setNotice({
          kind: 'ok',
          text: publishNow ? 'Navigation and theme published live.' : 'Navigation draft saved.',
        });
      } else {
        setNotice({ kind: 'err', text: res.error || 'Failed to save site settings.' });
      }
    } catch (err) {
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      setNotice({ kind: 'err', text: `Network error saving site settings${detail}.` });
    } finally {
      setSaving(false);
    }
  };

  const handleAssetUpload = async (file: File) => {
    if (file.size > 1024 * 1024) {
      setNotice({ kind: 'err', text: 'Image must be 1 MB or smaller (PNG, JPEG, or WebP).' });
      return;
    }
    setUploadingAsset(true);
    setNotice(null);
    try {
      const res = await uploadWebsiteAsset(file, file.name);
      if (res.success && res.asset) {
        setAssets((prev) => [res.asset!, ...prev]);
        if (selectedSectionId) {
          updateSection(selectedSectionId, { imageUrl: res.asset.url });
        }
        setNotice({ kind: 'ok', text: `Uploaded "${res.asset.filename}" and attached to this section.` });
      } else {
        setNotice({ kind: 'err', text: res.error || 'Image upload failed.' });
      }
    } catch (err) {
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      setNotice({ kind: 'err', text: `Network error uploading image${detail}.` });
    } finally {
      setUploadingAsset(false);
    }
  };

  const handleDeleteAsset = async (assetId: string) => {
    setNotice(null);
    try {
      const res = await deleteWebsiteAsset(assetId);
      if (res.success) {
        setAssets((prev) => prev.filter((a) => a.id !== assetId));
        setNotice({ kind: 'ok', text: 'Image removed.' });
      } else {
        setNotice({ kind: 'err', text: res.error || 'Failed to delete image.' });
      }
    } catch (err) {
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      setNotice({ kind: 'err', text: `Network error deleting image${detail}.` });
    }
  };

  if (loading) {
    return (
      <div className="liquid-glass rounded-2xl p-10 text-center text-sm text-[var(--text-secondary)]">
        Loading website builder...
      </div>
    );
  }

  if (loadError && !pages) {
    return (
      <div className="liquid-glass rounded-2xl border border-rose-400/30 p-8 text-center space-y-4">
        <p className="text-sm font-medium text-rose-200">{loadError}</p>
        <button
          type="button"
          onClick={loadAll}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#0A84FF] hover:brightness-110 text-white border border-white/20 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="liquid-glass rounded-2xl border border-white/[0.14] p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'pages', label: 'Pages', icon: Layout },
            { id: 'navigation', label: 'Nav & Theme', icon: Globe },
            { id: 'messages', label: `Messages (${messages.length})`, icon: Inbox },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id as any)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0A84FF] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]'
                    : 'bg-white/[0.06] text-white/75 hover:bg-white/[0.12] hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigateToPath(activeSlug === 'home' ? '/' : `/${activeSlug}`)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-white/[0.07] hover:bg-white/[0.13] text-white/85 border border-white/[0.12] cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>View Live</span>
          </button>

          {mode === 'pages' && draftPage && (
            <>
              <div className="flex rounded-xl bg-black/30 p-0.5 border border-white/[0.1]">
                <button
                  type="button"
                  onClick={() => setViewport('desktop')}
                  aria-label="Desktop preview"
                  className={`p-1.5 rounded-lg cursor-pointer ${
                    viewport === 'desktop' ? 'bg-white/[0.16] text-white' : 'text-white/55'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewport('mobile')}
                  aria-label="Mobile preview"
                  className={`p-1.5 rounded-lg cursor-pointer ${
                    viewport === 'mobile' ? 'bg-white/[0.16] text-white' : 'text-white/55'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={openVersions}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-white/[0.07] hover:bg-white/[0.13] text-white border border-white/[0.12] cursor-pointer"
              >
                <History className="w-3.5 h-3.5" />
                <span>History</span>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={handleSaveDraft}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white/[0.12] hover:bg-white/[0.2] text-white border border-white/[0.16] disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : pageDirty ? 'Save Draft*' : 'Save Draft'}</span>
              </button>

              <button
                type="button"
                disabled={publishing}
                onClick={handlePublish}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[#0A84FF] hover:brightness-110 text-white border border-white/25 shadow-[0_6px_18px_rgba(10,132,255,0.35)] disabled:opacity-50 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{publishing ? 'Publishing...' : 'Publish Live'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs font-medium border ${
            notice.kind === 'ok'
              ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
              : 'bg-rose-500/15 border-rose-400/30 text-rose-200'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* PAGES EDITOR */}
      {mode === 'pages' && pages && draftPage && (
        <div className="space-y-4">
          {/* Page selector */}
          <div className="flex flex-wrap items-center gap-2">
            {(Object.keys(PAGE_LABELS) as WebsitePageSlug[]).map((slug) => {
              const bundle = pages[slug];
              const active = slug === activeSlug;
              return (
                <button
                  key={slug}
                  type="button"
                  onClick={() => selectPage(slug)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-2 border transition-all cursor-pointer ${
                    active
                      ? 'bg-white/[0.16] text-white border-white/25 shadow-sm'
                      : 'bg-white/[0.04] text-white/70 border-white/[0.08] hover:bg-white/[0.09]'
                  }`}
                >
                  <span>{PAGE_LABELS[slug]}</span>
                  {bundle?.hasUnpublishedChanges && (
                    <span className="w-2 h-2 rounded-full bg-amber-400" title="Unpublished draft changes" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            {/* Left: Section Outline + Add/Reorder */}
            <div className="xl:col-span-3 frosted-glass rounded-2xl border border-white/[0.13] p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-white/70">
                  Sections ({draftPage.sections.length})
                </h3>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowAddMenu((v) => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0A84FF]/90 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add</span>
                  </button>
                  {showAddMenu && (
                    <div className="absolute right-0 mt-1.5 w-48 liquid-glass rounded-xl border border-white/[0.18] p-1.5 z-30 shadow-2xl space-y-0.5">
                      {SECTION_TYPE_OPTIONS.map((opt) => (
                        <button
                          key={opt.type}
                          type="button"
                          onClick={() => addSection(opt.type)}
                          className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-white/85 hover:bg-white/[0.12] cursor-pointer"
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-1.5 max-h-[540px] overflow-y-auto pr-0.5">
                {draftPage.sections.map((sec, idx) => {
                  const selected = sec.id === selectedSectionId;
                  return (
                    <div
                      key={sec.id}
                      draggable
                      onDragStart={() => setDragIndex(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (dragIndex !== null && dragIndex !== idx) {
                          moveSection(dragIndex, idx);
                        }
                        setDragIndex(null);
                      }}
                      onClick={() => setSelectedSectionId(sec.id)}
                      className={`group rounded-xl px-2.5 py-2 border flex items-center gap-2 cursor-pointer transition-colors ${
                        selected
                          ? 'bg-[#0A84FF]/20 border-[#0A84FF]/60 text-white'
                          : 'bg-black/20 border-white/[0.08] text-white/75 hover:bg-white/[0.06]'
                      }`}
                    >
                      <GripVertical className="w-3.5 h-3.5 opacity-45 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="text-[12px] font-medium truncate">{sec.heading || 'Untitled'}</p>
                        <p className="text-[10px] uppercase tracking-wider text-white/45">
                          {sec.type.replace('_', ' ')}
                        </p>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          aria-label="Move section up"
                          disabled={idx === 0}
                          onClick={(e) => {
                            e.stopPropagation();
                            moveSection(idx, idx - 1);
                          }}
                          className="p-1 rounded hover:bg-white/10 disabled:opacity-25 cursor-pointer"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          aria-label="Move section down"
                          disabled={idx === draftPage.sections.length - 1}
                          onClick={(e) => {
                            e.stopPropagation();
                            moveSection(idx, idx + 1);
                          }}
                          className="p-1 rounded hover:bg-white/10 disabled:opacity-25 cursor-pointer"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Page SEO Meta */}
              <div className="pt-3 border-t border-white/[0.08] space-y-2">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-white/55">
                  Page SEO
                </p>
                <input
                  type="text"
                  value={draftPage.title}
                  onChange={(e) => updateDraft((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Page title"
                  className="w-full rounded-lg bg-black/30 border border-white/12 px-2.5 py-1.5 text-xs text-white"
                />
                <textarea
                  rows={2}
                  value={draftPage.seoDescription}
                  onChange={(e) => updateDraft((p) => ({ ...p, seoDescription: e.target.value }))}
                  placeholder="Meta description"
                  className="w-full rounded-lg bg-black/30 border border-white/12 px-2.5 py-1.5 text-xs text-white resize-none"
                />
              </div>
            </div>

            {/* Center: Live Preview Canvas */}
            <div className="xl:col-span-5 frosted-glass rounded-2xl border border-white/[0.13] p-3 overflow-hidden">
              <div className="flex items-center justify-between px-2 pb-2 text-[11px] text-white/55">
                <span>Live Preview (click a section to edit)</span>
                <span>{viewport === 'mobile' ? '390px Mobile' : 'Full Width'}</span>
              </div>
              <div
                className={`mx-auto rounded-2xl bg-[#070b14]/85 border border-white/[0.08] p-4 max-h-[680px] overflow-y-auto transition-all ${
                  viewport === 'mobile' ? 'max-w-[390px]' : 'w-full'
                }`}
              >
                <SectionRenderer
                  sections={draftPage.sections}
                  theme={draftPage.theme}
                  reduceMotion
                  previewMode
                  selectedSectionId={selectedSectionId}
                  onSelectSection={setSelectedSectionId}
                />
              </div>
            </div>

            {/* Right: Property Inspector */}
            <div className="xl:col-span-4 frosted-glass rounded-2xl border border-white/[0.13] p-4 space-y-4 max-h-[720px] overflow-y-auto">
              {selectedSection ? (
                <>
                  <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                    <div>
                      <p className="text-xs font-semibold text-white">Edit Section</p>
                      <p className="text-[11px] text-white/50 capitalize">
                        {selectedSection.type.replace('_', ' ')}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => duplicateSection(selectedSection.id)}
                        className="p-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-white/80 cursor-pointer"
                        title="Duplicate section"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeSection(selectedSection.id)}
                        className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 cursor-pointer"
                        title="Delete section"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <label className="block space-y-1">
                      <span className="text-[11px] text-white/65">Eyebrow / Label</span>
                      <input
                        type="text"
                        value={selectedSection.eyebrow || ''}
                        onChange={(e) =>
                          updateSection(selectedSection.id, { eyebrow: e.target.value })
                        }
                        className="w-full rounded-xl bg-black/30 border border-white/15 px-3 py-2 text-xs text-white"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px] text-white/65">Heading</span>
                      <input
                        type="text"
                        value={selectedSection.heading || ''}
                        onChange={(e) =>
                          updateSection(selectedSection.id, { heading: e.target.value })
                        }
                        className="w-full rounded-xl bg-black/30 border border-white/15 px-3 py-2 text-xs text-white"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px] text-white/65">Subheading</span>
                      <textarea
                        rows={2}
                        value={selectedSection.subheading || ''}
                        onChange={(e) =>
                          updateSection(selectedSection.id, { subheading: e.target.value })
                        }
                        className="w-full rounded-xl bg-black/30 border border-white/15 px-3 py-2 text-xs text-white resize-y"
                      />
                    </label>

                    {(selectedSection.type === 'showcase_split' ||
                      selectedSection.type === 'text_story' ||
                      selectedSection.type === 'contact_form') && (
                      <label className="block space-y-1">
                        <span className="text-[11px] text-white/65">Body Copy</span>
                        <textarea
                          rows={4}
                          value={selectedSection.body || ''}
                          onChange={(e) =>
                            updateSection(selectedSection.id, { body: e.target.value })
                          }
                          className="w-full rounded-xl bg-black/30 border border-white/15 px-3 py-2 text-xs text-white resize-y"
                        />
                      </label>
                    )}

                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="block space-y-1">
                        <span className="text-[11px] text-white/65">Background Style</span>
                        <select
                          value={selectedSection.background || 'transparent'}
                          onChange={(e) =>
                            updateSection(selectedSection.id, {
                              background: e.target.value as WebsiteSectionBackground,
                            })
                          }
                          className="w-full rounded-xl bg-[#101624] border border-white/15 px-2.5 py-2 text-xs text-white"
                        >
                          {BACKGROUND_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block space-y-1">
                        <span className="text-[11px] text-white/65">Accent Color</span>
                        <input
                          type="color"
                          value={selectedSection.accentColor || draftPage.theme.accentColor || '#0A84FF'}
                          onChange={(e) =>
                            updateSection(selectedSection.id, { accentColor: e.target.value })
                          }
                          className="w-full h-[34px] rounded-xl bg-black/30 border border-white/15 px-1 cursor-pointer"
                        />
                      </label>
                    </div>

                    {/* Image controls for hero / split */}
                    {(selectedSection.type === 'hero' || selectedSection.type === 'showcase_split') && (
                      <div className="space-y-2.5 pt-2 border-t border-white/[0.08]">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-medium text-white/75">Image</span>
                          <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.09] hover:bg-white/[0.15] text-[11px] text-white cursor-pointer">
                            <ImagePlus className="w-3 h-3" />
                            <span>{uploadingAsset ? 'Uploading...' : 'Upload ≤1MB'}</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              className="hidden"
                              disabled={uploadingAsset}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) handleAssetUpload(file);
                                e.currentTarget.value = '';
                              }}
                            />
                          </label>
                        </div>

                        <input
                          type="text"
                          value={selectedSection.imageUrl || ''}
                          onChange={(e) =>
                            updateSection(selectedSection.id, { imageUrl: e.target.value })
                          }
                          placeholder="builtin:hero_studio or https://..."
                          className="w-full rounded-xl bg-black/30 border border-white/15 px-3 py-1.5 text-xs text-white"
                        />

                        <div className="grid grid-cols-3 gap-1.5">
                          {BUILTIN_IMAGE_OPTIONS.map((img) => (
                            <button
                              key={img.token}
                              type="button"
                              onClick={() => updateSection(selectedSection.id, { imageUrl: img.token })}
                              className={`rounded-lg overflow-hidden border h-12 cursor-pointer ${
                                selectedSection.imageUrl === img.token
                                  ? 'border-[#0A84FF] ring-1 ring-[#0A84FF]'
                                  : 'border-white/10'
                              }`}
                              title={img.label}
                            >
                              <img src={img.preview} alt={img.label} className="w-full h-full object-cover" />
                            </button>
                          ))}
                        </div>

                        {assets.length > 0 && (
                          <div className="space-y-1">
                            <p className="text-[10px] text-white/45 uppercase tracking-wider">Uploaded Assets</p>
                            <div className="flex flex-wrap gap-1.5">
                              {assets.map((asset) => (
                                <div key={asset.id} className="relative group">
                                  <button
                                    type="button"
                                    onClick={() => updateSection(selectedSection.id, { imageUrl: asset.url })}
                                    className="w-14 h-10 rounded-lg overflow-hidden border border-white/15 cursor-pointer block"
                                    title={asset.filename}
                                  >
                                    <img
                                      src={resolveWebsiteMediaUrl(asset.url)}
                                      alt={asset.filename}
                                      className="w-full h-full object-cover"
                                    />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteAsset(asset.id)}
                                    className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-600 text-white text-[9px] hidden group-hover:flex items-center justify-center cursor-pointer"
                                    aria-label="Delete uploaded image"
                                  >
                                    ×
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={selectedSection.imageAlt || ''}
                            onChange={(e) =>
                              updateSection(selectedSection.id, { imageAlt: e.target.value })
                            }
                            placeholder="Alt text"
                            className="rounded-xl bg-black/30 border border-white/15 px-2.5 py-1.5 text-xs text-white"
                          />
                          <select
                            value={selectedSection.imagePosition || 'right'}
                            onChange={(e) =>
                              updateSection(selectedSection.id, {
                                imagePosition: e.target.value as 'left' | 'right',
                              })
                            }
                            className="rounded-xl bg-[#101624] border border-white/15 px-2.5 py-1.5 text-xs text-white"
                          >
                            <option value="right">Image Right</option>
                            <option value="left">Image Left</option>
                          </select>
                        </div>
                      </div>
                    )}

                    {/* Buttons */}
                    {(selectedSection.type === 'hero' ||
                      selectedSection.type === 'cta_banner' ||
                      selectedSection.type === 'showcase_split') && (
                      <div className="space-y-2 pt-2 border-t border-white/[0.08]">
                        <span className="text-[11px] font-medium text-white/75 block">Primary Button</span>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            placeholder="Button label"
                            value={selectedSection.primaryButton?.label || ''}
                            onChange={(e) => {
                              const label = e.target.value;
                              const prevBtn: WebsiteButton = selectedSection.primaryButton || {
                                label: '',
                                href: '/register',
                                variant: 'accent',
                              };
                              updateSection(selectedSection.id, {
                                primaryButton: label ? { ...prevBtn, label } : undefined,
                              });
                            }}
                            className="rounded-xl bg-black/30 border border-white/15 px-2.5 py-1.5 text-xs text-white"
                          />
                          <input
                            type="text"
                            placeholder="/register or https://..."
                            value={selectedSection.primaryButton?.href || ''}
                            onChange={(e) => {
                              const prevBtn: WebsiteButton = selectedSection.primaryButton || {
                                label: 'Learn more',
                                href: '/features',
                                variant: 'accent',
                              };
                              updateSection(selectedSection.id, {
                                primaryButton: { ...prevBtn, href: e.target.value },
                              });
                            }}
                            className="rounded-xl bg-black/30 border border-white/15 px-2.5 py-1.5 text-xs text-white"
                          />
                        </div>
                      </div>
                    )}

                    {/* Items editor */}
                    {(selectedSection.type === 'feature_grid' ||
                      selectedSection.type === 'steps' ||
                      selectedSection.type === 'faq' ||
                      selectedSection.type === 'pricing_cards') && (
                      <div className="space-y-2.5 pt-2 border-t border-white/[0.08]">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-medium text-white/75">
                            Items ({selectedSection.items?.length || 0})
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const nextItem: WebsiteSectionItem = {
                                id: `item-${Date.now().toString(36)}`,
                                title: 'New item',
                                description: 'Item description',
                                icon: 'sparkles',
                              };
                              updateSection(selectedSection.id, {
                                items: [...(selectedSection.items || []), nextItem],
                              });
                            }}
                            className="text-[11px] text-[#58a6ff] hover:underline cursor-pointer"
                          >
                            + Add item
                          </button>
                        </div>

                        <div className="space-y-2">
                          {(selectedSection.items || []).map((item, itemIdx) => (
                            <div
                              key={item.id}
                              className="rounded-xl bg-black/25 border border-white/[0.09] p-2.5 space-y-1.5"
                            >
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={item.title}
                                  onChange={(e) => {
                                    const next = [...(selectedSection.items || [])];
                                    next[itemIdx] = { ...item, title: e.target.value };
                                    updateSection(selectedSection.id, { items: next });
                                  }}
                                  className="flex-1 rounded-lg bg-black/30 border border-white/12 px-2 py-1 text-xs text-white"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = (selectedSection.items || []).filter(
                                      (_, i) => i !== itemIdx
                                    );
                                    updateSection(selectedSection.id, { items: next });
                                  }}
                                  className="p-1 text-rose-300 hover:bg-rose-500/20 rounded cursor-pointer"
                                  aria-label="Remove item"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                              <textarea
                                rows={2}
                                value={item.description}
                                onChange={(e) => {
                                  const next = [...(selectedSection.items || [])];
                                  next[itemIdx] = { ...item, description: e.target.value };
                                  updateSection(selectedSection.id, { items: next });
                                }}
                                className="w-full rounded-lg bg-black/30 border border-white/12 px-2 py-1 text-[11px] text-white/90 resize-y"
                              />
                              {selectedSection.type === 'pricing_cards' && (
                                <input
                                  type="text"
                                  value={item.meta || ''}
                                  placeholder="Price / availability label"
                                  onChange={(e) => {
                                    const next = [...(selectedSection.items || [])];
                                    next[itemIdx] = { ...item, meta: e.target.value };
                                    updateSection(selectedSection.id, { items: next });
                                  }}
                                  className="w-full rounded-lg bg-black/30 border border-white/12 px-2 py-1 text-[11px] text-white"
                                />
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <p className="text-xs text-white/50">Select a section from the left or click it in the preview to edit.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* NAVIGATION & THEME EDITOR */}
      {mode === 'navigation' && settingsDraft && (
        <div className="frosted-glass rounded-2xl border border-white/[0.14] p-6 space-y-6 max-w-3xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1 block">
              <span className="text-xs text-white/70">Brand Name</span>
              <input
                type="text"
                value={settingsDraft.brandName}
                onChange={(e) => {
                  setSettingsDraft({ ...settingsDraft, brandName: e.target.value });
                  setSettingsDirty(true);
                }}
                className="w-full rounded-xl bg-black/30 border border-white/15 px-3 py-2 text-sm text-white"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-xs text-white/70">Primary Accent Color</span>
              <input
                type="color"
                value={settingsDraft.theme.accentColor}
                onChange={(e) => {
                  setSettingsDraft({
                    ...settingsDraft,
                    theme: { ...settingsDraft.theme, accentColor: e.target.value },
                  });
                  setSettingsDirty(true);
                }}
                className="w-full h-[38px] rounded-xl bg-black/30 border border-white/15 px-1 cursor-pointer"
              />
            </label>
          </div>

          <label className="space-y-1 block">
            <span className="text-xs text-white/70">Footer Note</span>
            <textarea
              rows={2}
              value={settingsDraft.footerNote}
              onChange={(e) => {
                setSettingsDraft({ ...settingsDraft, footerNote: e.target.value });
                setSettingsDirty(true);
              }}
              className="w-full rounded-xl bg-black/30 border border-white/15 px-3 py-2 text-sm text-white"
            />
          </label>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white/80">Navigation Links</span>
              <button
                type="button"
                onClick={() => {
                  setSettingsDraft({
                    ...settingsDraft,
                    navLinks: [
                      ...settingsDraft.navLinks,
                      { id: `nav-${Date.now().toString(36)}`, label: 'New Link', href: '/features' },
                    ],
                  });
                  setSettingsDirty(true);
                }}
                className="text-xs text-[#58a6ff] hover:underline cursor-pointer"
              >
                + Add Link
              </button>
            </div>
            <div className="space-y-2">
              {settingsDraft.navLinks.map((link, idx) => (
                <div key={link.id} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={link.label}
                    onChange={(e) => {
                      const next = [...settingsDraft.navLinks];
                      next[idx] = { ...link, label: e.target.value };
                      setSettingsDraft({ ...settingsDraft, navLinks: next });
                      setSettingsDirty(true);
                    }}
                    className="flex-1 rounded-xl bg-black/30 border border-white/15 px-3 py-1.5 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={link.href}
                    onChange={(e) => {
                      const next = [...settingsDraft.navLinks];
                      next[idx] = { ...link, href: e.target.value };
                      setSettingsDraft({ ...settingsDraft, navLinks: next });
                      setSettingsDirty(true);
                    }}
                    className="flex-1 rounded-xl bg-black/30 border border-white/15 px-3 py-1.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsDraft({
                        ...settingsDraft,
                        navLinks: settingsDraft.navLinks.filter((_, i) => i !== idx),
                      });
                      setSettingsDirty(true);
                    }}
                    className="p-2 text-rose-300 hover:bg-rose-500/20 rounded-xl cursor-pointer"
                    aria-label="Delete link"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveSettings(false)}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-white/[0.12] hover:bg-white/[0.18] text-white border border-white/15 cursor-pointer"
            >
              {settingsDirty ? 'Save Draft*' : 'Save Draft'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveSettings(true)}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#0A84FF] hover:brightness-110 text-white border border-white/25 cursor-pointer"
            >
              Publish Nav & Theme
            </button>
          </div>
        </div>
      )}

      {/* CONTACT SUBMISSIONS INBOX */}
      {mode === 'messages' && (
        <div className="frosted-glass rounded-2xl border border-white/[0.14] divide-y divide-white/[0.08]">
          {messages.length === 0 ? (
            <div className="p-10 text-center text-sm text-white/55">
              No contact form messages yet.
            </div>
          ) : (
            messages.map((msg) => (
              <div key={msg.id} className="p-5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-white">{msg.name}</p>
                    <p className="text-xs text-white/60">
                      {msg.email}
                      {msg.company ? ` • ${msg.company}` : ''}
                    </p>
                  </div>
                  <span className="text-[11px] text-white/45">
                    {new Date(msg.createdAt).toLocaleString()}
                  </span>
                </div>
                <p className="text-sm text-white/80 leading-relaxed whitespace-pre-line">{msg.message}</p>
              </div>
            ))
          )}
        </div>
      )}

      {/* REVISION HISTORY MODAL */}
      {versionsOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="liquid-glass rounded-3xl border border-white/[0.18] w-full max-w-lg p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">
                {PAGE_LABELS[activeSlug]} — Published History
              </h3>
              <button
                type="button"
                onClick={() => setVersionsOpen(false)}
                className="text-xs text-white/60 hover:text-white cursor-pointer"
              >
                Close
              </button>
            </div>
            {loadingVersions ? (
              <p className="text-xs text-white/60 py-6 text-center">Loading revisions...</p>
            ) : versions.length === 0 ? (
              <p className="text-xs text-white/60 py-6 text-center">No published revisions yet.</p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {versions.map((v) => (
                  <div
                    key={v.id}
                    className="rounded-xl bg-black/25 border border-white/[0.1] p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white">
                        Version {v.versionNumber} — {v.summary}
                      </p>
                      <p className="text-[11px] text-white/50">
                        {new Date(v.publishedAt).toLocaleString()}
                        {v.publishedByEmail ? ` • ${v.publishedByEmail}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRestoreVersion(v.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.1] hover:bg-white/[0.18] text-[11px] font-medium text-white shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Restore</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
