import React, { useState, useMemo } from 'react';
import {
  Search,
  Grid,
  List,
  Copy,
  Edit3,
  Trash2,
  Calendar,
  Clock,
  Video,
  Plus,
  Play,
  FileText,
  Upload,
} from 'lucide-react';
import { BufferChannel } from '../types';
import { ScheduledPostItem } from './CalendarGrid';
import { PlatformIcon } from './PlatformIcon';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { LiquidGlassButton } from './LiquidGlassButton';
import {
  LiquidGlassDropdown,
  LiquidGlassInput,
  LiquidGlassSegmentedControl,
} from './LiquidGlassPrimitives';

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
  liquidGlass = true,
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
        if (sortBy === 'newest') return (b.createdAt || 0) - (a.createdAt || 0);
        if (sortBy === 'oldest') return (a.createdAt || 0) - (b.createdAt || 0);
        if (sortBy === 'schedule_asc') {
          return `${a.dateKey} ${a.time || '00:00'}`.localeCompare(
            `${b.dateKey} ${b.time || '00:00'}`
          );
        }
        if (sortBy === 'schedule_desc') {
          return `${b.dateKey} ${b.time || '00:00'}`.localeCompare(
            `${a.dateKey} ${a.time || '00:00'}`
          );
        }
        if (sortBy === 'title_az') return (a.title || '').localeCompare(b.title || '');
        return 0;
      });
  }, [posts, activeCategory, selectedChannelFilter, searchQuery, sortBy]);

  const getStatusMeta = (status?: string, isImported?: boolean) => {
    const s = (status || 'scheduled').toLowerCase();
    if (s === 'draft') {
      return { label: 'Draft', colorClass: 'text-[var(--semantic-amber)]' };
    }
    if (s === 'published' || s === 'sent') {
      return {
        label: isImported ? 'Published · Imported' : 'Published',
        colorClass: 'text-[var(--semantic-green)]',
      };
    }
    if (s === 'failed' || s === 'error') {
      return { label: 'Failed', colorClass: 'text-[var(--semantic-red)]' };
    }
    return { label: 'Scheduled', colorClass: 'text-[var(--accent)]' };
  };

  const channelOptions = useMemo(
    () => [
      { value: 'all', label: 'All Channels' },
      ...channels.map((ch) => ({
        value: ch.id,
        label: ch.name,
        subtitle: ch.service,
      })),
    ],
    [channels]
  );

  const sortOptions: { value: SortOption; label: string }[] = [
    { value: 'newest', label: 'Newest First' },
    { value: 'oldest', label: 'Oldest First' },
    { value: 'schedule_asc', label: 'Soonest Scheduled' },
    { value: 'schedule_desc', label: 'Latest Scheduled' },
    { value: 'title_az', label: 'Title A–Z' },
  ];

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden pb-24 md:pb-0">
      {/* Header Toolbar */}
      <div className="px-4 sm:px-7 py-5 border-b border-[var(--divider-subtle)] shrink-0 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-[26px] sm:text-[28px] apple-title text-[var(--text-primary)]">
              Library
            </h1>
            <p className="text-[13px] text-[var(--text-secondary)] mt-0.5 tabular-nums">
              {posts.length} {posts.length === 1 ? 'item' : 'items'} across drafts, queue, and published history
            </p>
          </div>

          <LiquidGlassButton
            variant="accent"
            size="md"
            isLight={isLight}
            liquidGlass={liquidGlass}
            onClick={onOpenUpload}
            icon={<Plus className="w-4 h-4" strokeWidth={2} />}
          >
            New Post
          </LiquidGlassButton>
        </div>

        {/* Category Segmented Control */}
        <LiquidGlassSegmentedControl<ContentCategory>
          value={activeCategory}
          onChange={setActiveCategory}
          isLight={isLight}
          liquidGlass={liquidGlass}
          options={[
            { id: 'all', label: `All (${counts.all})` },
            { id: 'draft', label: `Drafts (${counts.draft})` },
            { id: 'scheduled', label: `Scheduled (${counts.scheduled})` },
            { id: 'published', label: `Published (${counts.published})` },
            { id: 'failed', label: `Failed (${counts.failed})` },
          ]}
        />
      </div>

      {/* Filter & Search Bar */}
      <div className="px-4 sm:px-7 py-3 border-b border-[var(--divider-subtle)] flex flex-col md:flex-row md:items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 flex-1 min-w-0 flex-wrap sm:flex-nowrap">
          <LiquidGlassInput
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search title, caption, or channel"
            isLight={isLight}
            liquidGlass={liquidGlass}
            leadingIcon={<Search className="w-3.5 h-3.5" />}
            containerClassName="flex-1 max-w-sm min-w-[200px]"
          />
          <LiquidGlassDropdown
            options={channelOptions}
            value={selectedChannelFilter}
            onChange={setSelectedChannelFilter}
            isLight={isLight}
            liquidGlass={liquidGlass}
            className="w-44 shrink-0"
          />
        </div>

        <div className="flex items-center gap-2 self-end md:self-auto shrink-0">
          <LiquidGlassDropdown
            options={sortOptions}
            value={sortBy}
            onChange={setSortBy}
            isLight={isLight}
            liquidGlass={liquidGlass}
            className="w-44"
          />

          <div className="flex items-center p-[3px] rounded-[10px] border border-[var(--divider-subtle)] bg-[var(--control-bg)]">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              title="Grid View"
              aria-label="Grid view"
              className={`w-8 h-8 rounded-[7px] flex items-center justify-center transition-colors cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-[var(--nav-active-bg)] text-[var(--text-primary)]'
                  : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Grid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              title="List View"
              aria-label="List view"
              className={`w-8 h-8 rounded-[7px] flex items-center justify-center transition-colors cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-[var(--nav-active-bg)] text-[var(--text-primary)]'
                  : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-7 py-6 pb-28 md:pb-10">
        {filteredPosts.length === 0 ? (
          <div className="h-80 flex flex-col items-center justify-center text-center p-6 space-y-3">
            <div className="w-12 h-12 rounded-[14px] bg-[var(--control-bg)] border border-[var(--divider-subtle)] flex items-center justify-center text-[var(--text-tertiary)]">
              <FileText className="w-5 h-5" strokeWidth={1.7} />
            </div>
            <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
              No content found
            </h3>
            <p className="text-[13px] text-[var(--text-secondary)] max-w-sm leading-relaxed">
              {searchQuery
                ? `No posts matched "${searchQuery}". Try adjusting your filters.`
                : 'Upload a video or sync your Buffer history to populate your library.'}
            </p>
            <LiquidGlassButton
              variant="secondary"
              size="sm"
              isLight={isLight}
              liquidGlass={liquidGlass}
              onClick={onOpenUpload}
              icon={<Upload className="w-3.5 h-3.5" />}
            >
              Upload Video
            </LiquidGlassButton>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredPosts.map((post) => {
              const statusMeta = getStatusMeta(post.status, post.isImported);
              return (
                <LiquidGlassSurface
                  key={post.id}
                  material="frosted"
                  enabled={liquidGlass}
                  isLight={isLight}
                  className="flex flex-col justify-between group"
                >
                  <div>
                    {/* Preview */}
                    <div className="relative aspect-video bg-black/75 overflow-hidden border-b border-[var(--divider-subtle)] flex items-center justify-center">
                      {post.videoUrl ? (
                        <div className="relative w-full h-full flex items-center justify-center group-hover:scale-[1.03] transition-transform duration-300">
                          <video
                            src={post.videoUrl}
                            className="w-full h-full object-cover"
                            preload="metadata"
                          />
                          <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                            <div className="w-9 h-9 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center text-white">
                              <Play className="w-4 h-4 fill-white ml-0.5" />
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center justify-center text-white/40 gap-1">
                          <Video className="w-7 h-7" strokeWidth={1.5} />
                          <span className="text-[11px]">No preview</span>
                        </div>
                      )}

                      <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 px-2 py-1 rounded-[8px] bg-black/60 backdrop-blur-md text-white">
                        <PlatformIcon service={post.service} size={13} />
                        <span className="text-[11px] font-medium truncate max-w-[115px]">
                          {post.channelName}
                        </span>
                      </div>
                    </div>

                    {/* Details */}
                    <div className="p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11.5px]">
                        <span className={`font-medium ${statusMeta.colorClass}`}>
                          {statusMeta.label}
                        </span>
                        <span className="text-[var(--text-tertiary)] tabular-nums">
                          {post.dateKey}
                        </span>
                      </div>

                      <h4
                        className="text-[13.5px] font-medium text-[var(--text-primary)] line-clamp-2 leading-snug"
                        title={post.title}
                      >
                        {post.title || 'Untitled Post'}
                      </h4>

                      {post.caption && post.caption !== post.title && (
                        <p className="text-[12px] text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
                          {post.caption}
                        </p>
                      )}

                      {post.time && (
                        <p className="text-[11.5px] text-[var(--text-tertiary)] flex items-center gap-1 pt-0.5 tabular-nums">
                          <Clock className="w-3 h-3" />
                          <span>{post.time}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Flat Hairline Action Footer */}
                  <div className="px-4 py-3 border-t border-[var(--divider-subtle)] flex items-center justify-between gap-1.5">
                    <LiquidGlassButton
                      size="sm"
                      variant="secondary"
                      isLight={isLight}
                      liquidGlass={liquidGlass}
                      onClick={() => onEditPost(post)}
                      icon={<Edit3 className="w-3 h-3" />}
                      className="flex-1"
                    >
                      {post.isImported || post.status === 'published' ? 'Inspect' : 'Edit'}
                    </LiquidGlassButton>

                    {onDuplicateDraft && (
                      <button
                        type="button"
                        onClick={() => onDuplicateDraft(post)}
                        title="Duplicate as draft"
                        aria-label="Duplicate as draft"
                        className="w-8 h-8 rounded-[9px] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg-hover)] transition-colors cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onDeletePost(post)}
                      title="Delete post"
                      aria-label="Delete post"
                      className="w-8 h-8 rounded-[9px] flex items-center justify-center text-[var(--text-tertiary)] hover:text-[var(--semantic-red)] hover:bg-[var(--semantic-red-soft)] transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </LiquidGlassSurface>
              );
            })}
          </div>
        ) : (
          <div className="space-y-2">
            {filteredPosts.map((post) => {
              const statusMeta = getStatusMeta(post.status, post.isImported);
              return (
                <LiquidGlassSurface
                  key={post.id}
                  material="frosted"
                  enabled={liquidGlass}
                  isLight={isLight}
                  className="p-3.5 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-14 h-14 rounded-[12px] bg-black/75 overflow-hidden shrink-0 flex items-center justify-center relative">
                      {post.videoUrl ? (
                        <video src={post.videoUrl} className="w-full h-full object-cover" />
                      ) : (
                        <Video className="w-5 h-5 text-white/40" strokeWidth={1.6} />
                      )}
                      <div className="absolute bottom-1 right-1 p-1 rounded-[6px] bg-black/65 backdrop-blur-md">
                        <PlatformIcon service={post.service} size={11} />
                      </div>
                    </div>

                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 text-[11.5px]">
                        <span className={`font-medium ${statusMeta.colorClass}`}>
                          {statusMeta.label}
                        </span>
                        <span className="text-[var(--text-tertiary)]">·</span>
                        <span className="text-[var(--text-secondary)] truncate">
                          {post.channelName}
                        </span>
                      </div>
                      <h4
                        onClick={() => onEditPost(post)}
                        className="text-[14px] font-medium text-[var(--text-primary)] truncate max-w-xl cursor-pointer hover:text-[var(--accent)] transition-colors"
                      >
                        {post.title || 'Untitled Post'}
                      </h4>
                      <p className="text-[12px] text-[var(--text-tertiary)] flex items-center gap-1.5 tabular-nums">
                        <Calendar className="w-3 h-3" />
                        <span>
                          {post.dateKey}
                          {post.time ? ` · ${post.time}` : ''}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 self-end sm:self-auto shrink-0">
                    <LiquidGlassButton
                      size="sm"
                      variant="secondary"
                      isLight={isLight}
                      liquidGlass={liquidGlass}
                      onClick={() => onEditPost(post)}
                      icon={<Edit3 className="w-3 h-3" />}
                    >
                      {post.isImported || post.status === 'published' ? 'Inspect' : 'Edit'}
                    </LiquidGlassButton>
                    {onDuplicateDraft && (
                      <button
                        type="button"
                        onClick={() => onDuplicateDraft(post)}
                        title="Duplicate as draft"
                        aria-label="Duplicate as draft"
                        className="w-8 h-8 rounded-[9px] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg-hover)] transition-colors cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeletePost(post)}
                      title="Delete post"
                      aria-label="Delete post"
                      className="w-8 h-8 rounded-[9px] flex items-center justify-center text-[var(--text-tertiary)] hover:text-[var(--semantic-red)] hover:bg-[var(--semantic-red-soft)] transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </LiquidGlassSurface>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
