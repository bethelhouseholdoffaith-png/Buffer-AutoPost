import React, { useState, useEffect } from 'react';
import {
  X,
  Calendar as CalendarIcon,
  Clock,
  Save,
  History,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import { ScheduledPostItem } from './CalendarGrid';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { LiquidGlassButton } from './LiquidGlassButton';
import { PlatformIcon } from './PlatformIcon';
import { useAppearance } from '../context/AppearanceContext';

interface EditPostModalProps {
  post: ScheduledPostItem | null;
  theme?: 'black' | 'charcoal' | 'light';
  liquidGlass?: boolean;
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

  useEffect(() => {
    if (post) {
      setTitle(post.title);
      setDateKey(post.dateKey);
      setTime(post.time.replace(/^0(\d:)/, '$1'));
      setIsSaving(false);
    }
  }, [post]);

  useEffect(() => {
    if (!post) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [post, isSaving, onClose]);

  if (!post) return null;

  const isReadOnlyHistory = Boolean(post.isImported || post.status === 'published');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnlyHistory) return;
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
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isReadOnlyHistory ? 'Published Post Details' : 'Edit Scheduled Post'}
      onClick={onClose}
      className="fixed inset-0 z-50 overflow-y-auto bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 select-none"
    >
      <div className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <LiquidGlassSurface
          enabled={glassEnabled}
          isLight={isLight}
          elevated
          className="overflow-hidden font-sans"
        >
          {isReadOnlyHistory ? (
            <div>
              <div
                className={`px-6 py-4 border-b flex items-center justify-between ${
                  isLight ? 'border-slate-900/10' : 'border-white/10'
                }`}
              >
                <div className="flex items-center gap-2">
                  {post.isImported ? (
                    <History className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  )}
                  <h3 className="text-xs font-extrabold uppercase tracking-wider">
                    {post.isImported ? 'Imported Buffer Post' : 'Published Post'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close modal"
                  className="p-1.5 rounded-xl hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-4">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-2 font-bold">
                    <PlatformIcon service={post.service} size={16} />
                    <span>{post.channelName}</span>
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
                    Published
                  </span>
                </div>

                {post.videoUrl && (
                  <div className="rounded-2xl overflow-hidden border border-white/15 bg-black/40 aspect-video">
                    <video
                      src={post.videoUrl}
                      controls
                      preload="metadata"
                      className="w-full h-full object-contain"
                    />
                  </div>
                )}

                <div className="p-4 rounded-2xl border border-white/15 bg-white/[0.05] space-y-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider opacity-65 block">
                    Caption / Content
                  </span>
                  <p className="text-sm font-semibold leading-relaxed whitespace-pre-wrap">
                    {post.caption || post.title || 'No caption text'}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-2xl border border-white/12 bg-white/[0.04]">
                    <span className="text-[10px] opacity-65 block">Published Date</span>
                    <strong className="font-bold tabular-nums mt-0.5 block">
                      {post.dateKey}
                    </strong>
                  </div>
                  <div className="p-3 rounded-2xl border border-white/12 bg-white/[0.04]">
                    <span className="text-[10px] opacity-65 block">Sent Time</span>
                    <strong className="font-bold tabular-nums mt-0.5 block">
                      {post.publishedAt
                        ? new Date(post.publishedAt).toLocaleTimeString([], {
                            hour: 'numeric',
                            minute: '2-digit',
                          })
                        : post.time || '--'}
                    </strong>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-[11px] opacity-70">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Historical published posts are read-only and never modify existing Buffer queues.
                  </span>
                </div>
              </div>

              <div
                className={`px-6 py-4 border-t flex justify-end ${
                  isLight ? 'border-slate-900/10' : 'border-white/10'
                }`}
              >
                <LiquidGlassButton
                  variant="primary"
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
            <form onSubmit={handleSubmit}>
              <div
                className={`px-6 py-4 border-b flex items-center justify-between ${
                  isLight ? 'border-slate-900/10' : 'border-white/10'
                }`}
              >
                <h3 className="text-xs font-extrabold uppercase tracking-wider">
                  Edit Scheduled Post
                </h3>
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSaving}
                  aria-label="Close modal"
                  className="p-1.5 rounded-xl hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="edit-post-title"
                    className="block text-[11px] font-bold uppercase tracking-wider opacity-75"
                  >
                    Post Title / Caption
                  </label>
                  <textarea
                    id="edit-post-title"
                    rows={3}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className={`w-full px-3.5 py-2.5 text-sm font-semibold rounded-2xl border focus:outline-none transition resize-none ${
                      isLight
                        ? 'border-white/80 bg-white/70 text-slate-900 focus:border-sky-400'
                        : 'border-white/16 bg-white/[0.07] text-white focus:border-white/40'
                    }`}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="edit-post-date"
                      className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider opacity-75"
                    >
                      <CalendarIcon className="w-3 h-3" />
                      <span>Date</span>
                    </label>
                    <input
                      id="edit-post-date"
                      type="date"
                      value={dateKey}
                      onChange={(e) => setDateKey(e.target.value)}
                      className={`w-full px-3 py-2 rounded-2xl border text-xs font-bold tabular-nums focus:outline-none ${
                        isLight
                          ? 'border-white/80 bg-white/70 text-slate-900'
                          : 'border-white/16 bg-white/[0.07] text-white'
                      }`}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="edit-post-time"
                      className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider opacity-75"
                    >
                      <Clock className="w-3 h-3" />
                      <span>Time</span>
                    </label>
                    <select
                      id="edit-post-time"
                      value={TIME_OPTIONS.includes(time) ? time : TIME_OPTIONS[1]}
                      onChange={(e) => setTime(e.target.value)}
                      className={`w-full px-3 py-2 rounded-2xl border text-xs font-bold tabular-nums focus:outline-none ${
                        isLight
                          ? 'border-white/80 bg-white/70 text-slate-900'
                          : 'border-white/16 bg-white/[0.07] text-white'
                      }`}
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
              </div>

              <div
                className={`px-6 py-4 border-t flex items-center justify-between ${
                  isLight ? 'border-slate-900/10' : 'border-white/10'
                }`}
              >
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
                  variant="primary"
                  size="md"
                  isLight={isLight}
                  liquidGlass={glassEnabled}
                  disabled={isSaving}
                  icon={<Save className="w-3.5 h-3.5" />}
                >
                  {isSaving ? 'Saving...' : 'Save Changes'}
                </LiquidGlassButton>
              </div>
            </form>
          )}
        </LiquidGlassSurface>
      </div>
    </div>
  );
};
