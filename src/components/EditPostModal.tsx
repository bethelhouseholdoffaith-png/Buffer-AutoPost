import React, { useState, useEffect } from 'react';
import {
  Calendar as CalendarIcon,
  Clock,
  Save,
  Lock,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { KeyStatus } from '../types';
import { ScheduledPostItem } from './CalendarGrid';
import { LiquidGlassButton } from './LiquidGlassButton';
import { LiquidGlassDialog } from './LiquidGlassPrimitives';
import { PlatformIcon } from './PlatformIcon';
import { AiTitleStudioModal } from './AiTitleStudioModal';
import { useAppearance } from '../context/AppearanceContext';
import { generateAiTextApi } from '../services/studioApi';

interface EditPostModalProps {
  post: ScheduledPostItem | null;
  theme?: 'black' | 'charcoal' | 'light';
  liquidGlass?: boolean;
  keyStatus?: KeyStatus;
  onOpenAiProviderSettings?: () => void;
  onClose: () => void;
  onSave: (updated: ScheduledPostItem) => Promise<void> | void;
}

const TIME_OPTIONS = [
  '8:00 AM', '9:00 AM', '10:00 AM', '11:00 AM', '12:00 PM',
  '1:00 PM', '2:00 PM', '3:00 PM', '4:00 PM', '5:00 PM',
  '6:00 PM', '7:00 PM', '8:00 PM', '9:00 PM', '10:00 PM',
];

export const EditPostModal: React.FC<EditPostModalProps> = ({
  post,
  theme = 'black',
  liquidGlass = true,
  keyStatus,
  onOpenAiProviderSettings,
  onClose,
  onSave,
}) => {
  const { appearance, isLight: appearanceIsLight } = useAppearance();
  const isLight = appearanceIsLight || theme === 'light';
  const glassEnabled = appearance.enableLiquidGlass ?? liquidGlass;

  const [title, setTitle] = useState('');
  const [dateKey, setDateKey] = useState('');
  const [time, setTime] = useState('9:00 AM');
  const [isSaving, setIsSaving] = useState(false);
  const [isRewriting, setIsRewriting] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [isTitleStudioOpen, setIsTitleStudioOpen] = useState(false);

  useEffect(() => {
    if (post) {
      setTitle(post.title);
      setDateKey(post.dateKey);
      setTime(post.time.replace(/^0(\d:)/, '$1'));
      setIsSaving(false);
      setIsRewriting(false);
      setAiError(null);
      setIsTitleStudioOpen(false);
    }
  }, [post]);

  const handleRewriteWithAi = async () => {
    if (!post || !title.trim() || isRewriting) return;
    setIsRewriting(true);
    setAiError(null);
    try {
      const res = await generateAiTextApi({
        task: 'rewrite',
        input: title.trim(),
        platform: post.service,
      });
      if (!res.success || !res.text) {
        setAiError(res.error || 'Could not rewrite caption right now.');
        return;
      }
      setTitle(res.text);
    } catch {
      setAiError('Could not reach AI text service.');
    } finally {
      setIsRewriting(false);
    }
  };

  const isReadOnlyHistory = Boolean(post?.isImported || post?.status === 'published');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!post || isReadOnlyHistory) return;
    setIsSaving(true);
    try {
      await onSave({
        ...post,
        title: title.trim() || post.title,
        dateKey: dateKey || post.dateKey,
        time: time || post.time,
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
    <LiquidGlassDialog
      isOpen={Boolean(post)}
      onClose={() => {
        if (!isSaving) onClose();
      }}
      isLight={isLight}
      liquidGlass={glassEnabled}
      maxWidthClass="max-w-md"
      title={
        isReadOnlyHistory
          ? post?.isImported
            ? 'Imported Buffer Post'
            : 'Published Post'
          : 'Edit Scheduled Post'
      }
      subtitle={
        post ? `${post.channelName} · ${post.dateKey}${post.time ? ` at ${post.time}` : ''}` : undefined
      }
    >
      {post && isReadOnlyHistory ? (
        <div className="p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 text-[13px]">
            <span className="flex items-center gap-2 font-medium text-[var(--text-primary)]">
              <PlatformIcon service={post.service} size={16} />
              <span>{post.channelName}</span>
            </span>
            <span className="text-[12px] font-medium text-[var(--semantic-green)]">
              Published
            </span>
          </div>

          {post.videoUrl && (
            <div className="rounded-[14px] overflow-hidden border border-[var(--divider-subtle)] bg-black/80 aspect-video">
              <video
                src={post.videoUrl}
                controls
                preload="metadata"
                className="w-full h-full object-contain"
              />
            </div>
          )}

          <div className="p-4 rounded-[14px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] space-y-1.5">
            <span className="text-[11px] font-medium text-[var(--text-tertiary)] block">
              Caption
            </span>
            <p className="text-[13.5px] font-normal leading-relaxed whitespace-pre-wrap text-[var(--text-primary)]">
              {post.caption || post.title || 'No caption text'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 text-[13px]">
            <div className="p-3 rounded-[12px] border border-[var(--divider-subtle)] bg-[var(--control-bg)]">
              <span className="text-[11px] text-[var(--text-tertiary)] block">Published Date</span>
              <strong className="font-medium tabular-nums mt-0.5 block text-[var(--text-primary)]">
                {post.dateKey}
              </strong>
            </div>
            <div className="p-3 rounded-[12px] border border-[var(--divider-subtle)] bg-[var(--control-bg)]">
              <span className="text-[11px] text-[var(--text-tertiary)] block">Sent Time</span>
              <strong className="font-medium tabular-nums mt-0.5 block text-[var(--text-primary)]">
                {post.publishedAt
                  ? new Date(post.publishedAt).toLocaleTimeString([], {
                      hour: 'numeric',
                      minute: '2-digit',
                    })
                  : post.time || '—'}
              </strong>
            </div>
          </div>

          <div className="flex items-start gap-2 text-[11.5px] text-[var(--text-tertiary)]">
            <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>
              Historical published posts are read-only and never modify existing Buffer queues.
            </span>
          </div>

          <div className="pt-2 border-t border-[var(--divider-subtle)] flex justify-end">
            <LiquidGlassButton
              variant="accent"
              size="md"
              isLight={isLight}
              liquidGlass={glassEnabled}
              onClick={onClose}
            >
              Done
            </LiquidGlassButton>
          </div>
        </div>
      ) : (
        post && (
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="edit-post-title"
                  className="block text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  Post Title / Caption
                </label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setIsTitleStudioOpen(true)}
                    className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--text-primary)] hover:opacity-80 cursor-pointer transition"
                    title="Open multi-provider AI Title Studio"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>AI Title Studio</span>
                  </button>
                  <button
                    type="button"
                    disabled={isRewriting || !title.trim()}
                    onClick={handleRewriteWithAi}
                    className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-45 cursor-pointer transition"
                    title="Rewrite caption text using server-side Cloudflare Workers AI"
                  >
                    <Sparkles className={`w-3.5 h-3.5 ${isRewriting ? 'animate-pulse' : ''}`} />
                    <span>{isRewriting ? 'Rewriting…' : 'Rewrite with AI'}</span>
                  </button>
                </div>
              </div>
              <textarea
                id="edit-post-title"
                rows={4}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (aiError) setAiError(null);
                }}
                className="w-full px-3.5 py-2.5 text-[13.5px] rounded-[12px] border border-[var(--control-border)] bg-[var(--control-bg)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-border)] focus:ring-2 focus:ring-[var(--accent-soft)] transition resize-none"
              />
              {aiError && (
                <p role="alert" className="text-[11.5px] text-[var(--semantic-red)]">
                  {aiError}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="edit-post-date"
                  className="flex items-center gap-1 text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  <CalendarIcon className="w-3.5 h-3.5" />
                  <span>Date</span>
                </label>
                <input
                  id="edit-post-date"
                  type="date"
                  value={dateKey}
                  onChange={(e) => setDateKey(e.target.value)}
                  className="w-full px-3 py-2 rounded-[11px] border border-[var(--control-border)] bg-[var(--control-bg)] text-[var(--text-primary)] text-[13px] tabular-nums focus:outline-none focus:border-[var(--accent-border)]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="edit-post-time"
                  className="flex items-center gap-1 text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Time</span>
                </label>
                <select
                  id="edit-post-time"
                  value={TIME_OPTIONS.includes(time) ? time : TIME_OPTIONS[1]}
                  onChange={(e) => setTime(e.target.value)}
                  className="w-full px-3 py-2 rounded-[11px] border border-[var(--control-border)] bg-[var(--control-bg)] text-[var(--text-primary)] text-[13px] tabular-nums focus:outline-none focus:border-[var(--accent-border)]"
                >
                  {!TIME_OPTIONS.includes(time) && <option value={time}>{time}</option>}
                  {TIME_OPTIONS.map((t) => (
                    <option key={t} value={t} className="text-black">
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--divider-subtle)] flex items-center justify-between gap-2">
              <LiquidGlassButton
                variant="ghost"
                size="sm"
                isLight={isLight}
                liquidGlass={glassEnabled}
                disabled={isSaving}
                onClick={onClose}
              >
                Cancel
              </LiquidGlassButton>

              <LiquidGlassButton
                type="submit"
                variant="accent"
                size="md"
                isLight={isLight}
                liquidGlass={glassEnabled}
                disabled={isSaving}
                icon={<Save className="w-3.5 h-3.5" />}
              >
                {isSaving ? 'Saving…' : 'Save Changes'}
              </LiquidGlassButton>
            </div>
          </form>
        )
      )}
    </LiquidGlassDialog>

    <AiTitleStudioModal
      isOpen={isTitleStudioOpen}
      onClose={() => setIsTitleStudioOpen(false)}
      onSelectTitle={(selectedTitle) => {
        setTitle(selectedTitle);
        setAiError(null);
      }}
      keyStatus={keyStatus || { hasBufferKey: false, hasGeminiKey: false }}
      defaultTopic={title}
      defaultExistingTitle={title}
      defaultChannelName={post?.channelName}
      defaultPlatform={post?.service}
      onOpenAiProviderSettings={
        onOpenAiProviderSettings
          ? () => {
              setIsTitleStudioOpen(false);
              onClose();
              onOpenAiProviderSettings();
            }
          : undefined
      }
    />
    </>
  );
};
