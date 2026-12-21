import React, { useState, useMemo } from 'react';
import {
  Search,
  Filter,
  Grid,
  List,
  Copy,
  Edit3,
  Trash2,
  Calendar,
  Clock,
  Video,
  Image as ImageIcon,
  Plus,
  Play,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Upload,
} from 'lucide-react';
import { BufferChannel } from '../types';
import { ScheduledPostItem } from './CalendarGrid';
import { PlatformIcon } from './PlatformIcon';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { LiquidGlassButton } from './LiquidGlassButton';

export type ContentCategory = 'all' | 'draft' | 'scheduled' | 'published' | 'failed';
export type SortOption = 'newest' | 'oldest' | 'schedule_asc' | 'schedule_desc' | 'title_az';

interface ContentLibraryViewProps {
  posts: ScheduledPostItem[];
  channels: BufferChannel[];
  theme?: 'black' | 'charcoal' | 'light';
  liquidGlass?: boolean;
  onEditPost: (post: ScheduledPostItem) => void;
  onDeletePost: (post: ScheduledPostItem) => void;
  onDuplicateDraft?: (post: ScheduledPostItem) => void;
  onOpenUpload: () => void;
}

export const ContentLibraryView: React.FC<ContentLibraryViewProps> = ({
  posts,
  channels,
  theme = 'black',
  liquidGlass = false,
  onEditPost,
  onDeletePost,
  onDuplicateDraft,
  onOpenUpload,
}) => {
  const isLight = theme === 'light';
  const [activeCategory, setActiveCategory] = useState<ContentCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedChannelFilter, setSelectedChannelFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  // Compute category counts
  const counts = useMemo(() => {
    const c = { all: posts.length, draft: 0, scheduled: 0, published: 0, failed: 0 };
    for (const p of posts) {
      const st = (p.status || 'scheduled').toLowerCase();
      if (st === 'draft') c.draft++;
      else if (st === 'published' || st === 'sent') c.published++;
      else if (st === 'failed' || st === 'error') c.failed++;
      else c.scheduled++;
    }
    return c;
  }, [posts]);

  // Filter and sort posts
  const filteredPosts = useMemo(() => {
    return posts
      .filter((p) => {
        const postStatus = (p.status || 'scheduled').toLowerCase();
        if (activeCategory === 'draft' && postStatus !== 'draft') return false;
        if (activeCategory === 'scheduled' && postStatus !== 'scheduled') return false;
        if (
          activeCategory === 'published' &&
          postStatus !== 'published' &&
          postStatus !== 'sent'
        )
          return false;
        if (
          activeCategory === 'failed' &&
          postStatus !== 'failed' &&
          postStatus !== 'error'
        )
          return false;

        if (selectedChannelFilter !== 'all' && p.channelId !== selectedChannelFilter) {
          return false;
        }

        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchTitle = (p.title || '').toLowerCase().includes(q);
          const matchCaption = (p.caption || '').toLowerCase().includes(q);
          const matchChannel = (p.channelName || '').toLowerCase().includes(q);
          if (!matchTitle && !matchCaption && !matchChannel) return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'newest') {
          return (b.createdAt || 0) - (a.createdAt || 0);
        }
        if (sortBy === 'oldest') {
          return (a.createdAt || 0) - (b.createdAt || 0);
        }
        if (sortBy === 'schedule_asc') {
          const dtA = `${a.dateKey} ${a.time || '00:00'}`;
          const dtB = `${b.dateKey} ${b.time || '00:00'}`;
          return dtA.localeCompare(dtB);
        }
        if (sortBy === 'schedule_desc') {
          const dtA = `${a.dateKey} ${a.time || '00:00'}`;
          const dtB = `${b.dateKey} ${b.time || '00:00'}`;
          return dtB.localeCompare(dtA);
        }
        if (sortBy === 'title_az') {
          return (a.title || '').localeCompare(b.title || '');
        }
        return 0;
      });
  }, [posts, activeCategory, selectedChannelFilter, searchQuery, sortBy]);

  const getStatusBadge = (status?: string, isImported?: boolean) => {
    const s = (status || 'scheduled').toLowerCase();
    if (s === 'draft') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
          <FileText className="w-2.5 h-2.5" />
          <span>Draft</span>
        </span>
      );
    }
    if (s === 'published' || s === 'sent') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
          <CheckCircle2 className="w-2.5 h-2.5" />
          <span>{isImported ? 'Published · Imported' : 'Published'}</span>
        </span>
      );
    }
    if (s === 'failed' || s === 'error') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-300 border border-rose-500/30">
          <AlertTriangle className="w-2.5 h-2.5" />
          <span>Failed</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
        <Clock className="w-2.5 h-2.5" />
        <span>Scheduled</span>
      </span>
    );
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden font-sans pb-24 md:pb-4">
      {/* Header toolbar */}
      <div
        className={`px-4 md:px-8 py-5 border-b shrink-0 backdrop-blur-xl ${
          isLight ? 'bg-white/45 border-slate-900/10 text-slate-900' : 'bg-white/[0.04] border-white/10 text-white'
        }`}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl md:text-2xl font-black tracking-tight text-white flex items-center gap-2.5">
              <span>Content Library</span>
              <span className="px-2 py-0.5 rounded-md text-xs font-bold bg-white/10 text-white/80 border border-white/10">
                {posts.length} {posts.length === 1 ? 'item' : 'items'}
              </span>
            </h1>
            <p className="text-xs text-[#9ea3ae] mt-1">
              Organize, search, preview, and manage your drafts, scheduled queue, and published media.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <LiquidGlassButton
              variant="primary"
              size="sm"
              isLight={isLight}
              liquidGlass={liquidGlass}
              onClick={onOpenUpload}
              icon={<Plus className="w-4 h-4" />}
            >
              Create Post / Upload
            </LiquidGlassButton>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-2 mt-5 overflow-x-auto no-scrollbar pb-1">
          {[
            { id: 'all' as ContentCategory, label: 'All Items', count: counts.all },
            { id: 'draft' as ContentCategory, label: 'Drafts', count: counts.draft },
            { id: 'scheduled' as ContentCategory, label: 'Scheduled', count: counts.scheduled },
            { id: 'published' as ContentCategory, label: 'Published', count: counts.published },
            { id: 'failed' as ContentCategory, label: 'Failed', count: counts.failed },
          ].map((cat) => {
            const isActive = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-2 shrink-0 cursor-pointer border ${
                  isActive
                    ? isLight
                      ? 'bg-black text-white border-black shadow-sm'
                      : 'bg-white text-black border-white shadow-sm'
                    : isLight
                    ? 'bg-neutral-100 text-neutral-600 border-neutral-200 hover:text-black'
                    : 'bg-[#12141a] text-[#8e929c] border-[#22242c] hover:text-white hover:border-[#323642]'
                }`}
              >
                <span>{cat.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-md text-[10px] font-mono ${
                    isActive
                      ? isLight
                        ? 'bg-white/20 text-white'
                        : 'bg-black/15 text-black'
                      : 'bg-black/20 text-[#71717a]'
                  }`}
                >
                  {cat.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div
        className={`px-4 md:px-8 py-3 border-b flex flex-col md:flex-row md:items-center justify-between gap-3 shrink-0 backdrop-blur-xl ${
          isLight ? 'bg-white/30 border-slate-900/10' : 'bg-white/[0.02] border-white/10'
        }`}
      >
        <div className="flex items-center gap-2.5 flex-1 min-w-0">
          <div className="relative flex-1 max-w-md">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#737373]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by title, caption, channel..."
              className={`w-full pl-9 pr-3 py-1.5 text-xs rounded-xl border focus:outline-none transition ${
                isLight
                  ? 'bg-white border-neutral-300 text-black placeholder:text-neutral-400 focus:border-black'
                  : 'bg-[#15171e] border-[#282b36] text-white placeholder:text-[#6e727e] focus:border-white/40'
              }`}
            />
          </div>

          {/* Platform Filter Dropdown */}
          <div className="flex items-center gap-1.5 shrink-0">
            <Filter className="w-3.5 h-3.5 text-[#737373]" />
            <select
              value={selectedChannelFilter}
              onChange={(e) => setSelectedChannelFilter(e.target.value)}
              className={`text-xs rounded-xl py-1.5 px-2.5 border focus:outline-none cursor-pointer ${
                isLight
                  ? 'bg-white border-neutral-300 text-black'
                  : 'bg-[#15171e] border-[#282b36] text-white'
              }`}
            >
              <option value="all">All Channels</option>
              {channels.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.name} ({ch.service})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Sort & View Toggle */}
        <div className="flex items-center gap-2 self-end md:self-auto shrink-0">
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className={`text-xs rounded-xl py-1.5 px-2.5 border focus:outline-none cursor-pointer ${
              isLight
                ? 'bg-white border-neutral-300 text-black'
                : 'bg-[#15171e] border-[#282b36] text-white'
            }`}
          >
            <option value="newest">Sort: Newest</option>
            <option value="oldest">Sort: Oldest</option>
            <option value="schedule_asc">Scheduled Date (Soonest)</option>
            <option value="schedule_desc">Scheduled Date (Latest)</option>
            <option value="title_az">Title (A - Z)</option>
          </select>

          <div
            className={`flex items-center p-0.5 rounded-xl border ${
              isLight ? 'bg-white border-neutral-300' : 'bg-[#15171e] border-[#282b36]'
            }`}
          >
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              title="Grid View"
              className={`p-1.5 rounded-lg transition cursor-pointer ${
                viewMode === 'grid'
                  ? isLight
                    ? 'bg-black text-white'
                    : 'bg-white text-black'
                  : 'text-[#737373] hover:text-white'
              }`}
            >
              <Grid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              title="List View"
              className={`p-1.5 rounded-lg transition cursor-pointer ${
                viewMode === 'list'
                  ? isLight
                    ? 'bg-black text-white'
                    : 'bg-white text-black'
                  : 'text-[#737373] hover:text-white'
              }`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto p-4 md:p-8">
        {filteredPosts.length === 0 ? (
          <div className="h-96 flex flex-col items-center justify-center text-center p-6 space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-[#737373]">
              <FileText className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-white">No content found</h3>
            <p className="text-xs text-[#8e929c] max-w-sm leading-relaxed">
              {searchQuery
                ? `No posts matched "${searchQuery}". Try adjusting your search query or filters.`
                : activeCategory === 'draft'
                ? 'You have no draft posts saved yet. Create a new draft or upload a video.'
                : activeCategory === 'scheduled'
                ? 'No scheduled posts pending in your queue. Upload media to schedule your next post.'
                : activeCategory === 'published'
                ? 'No published posts recorded yet. Once posts are dispatched via Buffer, they will appear here.'
                : 'Your content library is currently empty. Click below to upload and schedule your first video or post.'}
            </p>
            <LiquidGlassButton
              variant="secondary"
              size="sm"
              isLight={isLight}
              liquidGlass={liquidGlass}
              onClick={onOpenUpload}
              icon={<Upload className="w-3.5 h-3.5" />}
            >
              Upload Content Now
            </LiquidGlassButton>
          </div>
        ) : viewMode === 'grid' ? (
          /* Grid View */
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredPosts.map((post) => (
              <LiquidGlassSurface
                key={post.id}
                enabled={liquidGlass}
                isLight={isLight}
                className="rounded-2xl border overflow-hidden flex flex-col justify-between group transition duration-200 hover:border-white/30"
              >
                <div>
                  {/* Media Preview Header */}
                  <div className="relative aspect-video bg-[#08090b] overflow-hidden border-b border-[#1c1e24] flex items-center justify-center">
                    {post.videoUrl ? (
                      <div className="relative w-full h-full flex items-center justify-center group-hover:scale-105 transition-transform duration-300">
                        <video
                          src={post.videoUrl}
                          className="w-full h-full object-cover"
                          preload="metadata"
                        />
                        <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                          <div className="w-9 h-9 rounded-full bg-white/20 backdrop-blur-md border border-white/30 flex items-center justify-center text-white">
                            <Play className="w-4 h-4 fill-white ml-0.5" />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center text-[#555a68] space-y-1">
                        <Video className="w-8 h-8 opacity-40" />
                        <span className="text-[10px] font-mono">No video preview</span>
                      </div>
                    )}

                    <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                      <div className="p-1 rounded-lg bg-black/70 backdrop-blur-md border border-white/20">
                        <PlatformIcon service={post.service} className="w-3.5 h-3.5" />
                      </div>
                      <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-black/70 backdrop-blur-md border border-white/10 text-white truncate max-w-[120px]">
                        {post.channelName}
                      </span>
                    </div>

                    <div className="absolute top-2.5 right-2.5">
                      {getStatusBadge(post.status, post.isImported)}
                    </div>
                  </div>

                  {/* Body Info */}
                  <div className="p-4 space-y-2">
                    <h4
                      className="text-xs font-bold text-white line-clamp-2 leading-snug group-hover:text-white transition"
                      title={post.title}
                    >
                      {post.title || 'Untitled Post'}
                    </h4>

                    {post.caption && post.caption !== post.title && (
                      <p className="text-[11px] text-[#8e929c] line-clamp-2 leading-relaxed">
                        {post.caption}
                      </p>
                    )}

                    <div className="pt-2 flex items-center gap-3 text-[11px] text-[#717684]">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-[#555a68]" />
                        <span>{post.dateKey}</span>
                      </span>
                      {post.time && (
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3 text-[#555a68]" />
                          <span>{post.time}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Footer Action Buttons */}
                <div
                  className={`p-3 border-t flex items-center justify-between gap-1.5 ${
                    isLight ? 'border-neutral-200 bg-neutral-50' : 'border-[#1a1c24] bg-[#0c0d12]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onEditPost(post)}
                    className="flex-1 py-1.5 px-2 rounded-xl text-[11px] font-bold transition flex items-center justify-center gap-1.5 border border-[#282b36] bg-[#14161e] text-white hover:border-white/40 cursor-pointer"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>Edit</span>
                  </button>

                  {onDuplicateDraft && (
                    <button
                      type="button"
                      onClick={() => onDuplicateDraft(post)}
                      title="Duplicate as draft"
                      className="p-2 rounded-xl border border-[#282b36] bg-[#14161e] text-[#8e929c] hover:text-white hover:border-white/40 transition cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onDeletePost(post)}
                    title="Delete post"
                    className="p-2 rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-300 hover:bg-rose-500/25 transition cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </LiquidGlassSurface>
            ))}
          </div>
        ) : (
          /* List View */
          <div className="space-y-2">
            {filteredPosts.map((post) => (
              <LiquidGlassSurface
                key={post.id}
                enabled={liquidGlass}
                isLight={isLight}
                className="rounded-2xl border p-3 md:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 group transition hover:border-white/30"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-14 h-14 rounded-xl bg-[#090a0d] border border-[#22242c] overflow-hidden shrink-0 flex items-center justify-center relative">
                    {post.videoUrl ? (
                      <video src={post.videoUrl} className="w-full h-full object-cover" />
                    ) : (
                      <Video className="w-5 h-5 text-[#444854]" />
                    )}
                    <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                      <PlatformIcon service={post.service} className="w-4 h-4 text-white" />
                    </div>
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      {getStatusBadge(post.status, post.isImported)}
                      <span className="text-[11px] text-[#717684] truncate">
                        {post.channelName} ({post.service})
                      </span>
                    </div>
                    <h4
                      className="text-xs font-bold text-white truncate max-w-xl group-hover:underline"
                      onClick={() => onEditPost(post)}
                    >
                      {post.title || 'Untitled Post'}
                    </h4>
                    <p className="text-[11px] text-[#8e929c] flex items-center gap-2">
                      <span>{post.dateKey}</span>
                      {post.time && <span>at {post.time}</span>}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end md:self-auto shrink-0">
                  <button
                    type="button"
                    onClick={() => onEditPost(post)}
                    className="py-1.5 px-3 rounded-xl text-xs font-bold border border-[#282b36] bg-[#14161e] text-white hover:border-white/40 transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  {onDuplicateDraft && (
                    <button
                      type="button"
                      onClick={() => onDuplicateDraft(post)}
                      title="Duplicate as draft"
                      className="p-2 rounded-xl border border-[#282b36] bg-[#14161e] text-[#8e929c] hover:text-white transition cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeletePost(post)}
                    title="Delete post"
                    className="p-2 rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-300 hover:bg-rose-500/25 transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </LiquidGlassSurface>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
