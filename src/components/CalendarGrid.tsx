import React, { useState, useEffect, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Globe,
  Edit3,
  Trash2,
  PauseCircle,
  X,
  RefreshCw,
  Eye,
} from 'lucide-react';
import { BufferChannel, PlatformPostOptions } from '../types';
import { PlatformIcon } from './PlatformIcon';
import { getBufferScheduleSlotsForDate, getLocalDateKey } from '../utils/bufferSchedule';
import { useAppearance } from '../context/AppearanceContext';
import { LiquidGlassButton } from './LiquidGlassButton';
import { LiquidGlassSurface } from './LiquidGlassSurface';

export interface ScheduledPostItem {
  id: string;
  bufferPostIds?: Record<string, string>;
  bufferPostId?: string;
  isImported?: boolean;
  importedAt?: number;
  publishedAt?: number;
  channelId: string;
  channelName: string;
  service: string;
  avatar?: string;
  time: string;
  title: string;
  dateKey: string; // "YYYY-MM-DD" (Local Time)
  videoUrl?: string;
  platformOptions?: PlatformPostOptions;
  status?: 'draft' | 'scheduled' | 'published' | 'failed';
  mediaType?: 'video' | 'image';
  caption?: string;
  createdAt?: number;
  updatedAt?: number;
}

interface CalendarGridProps {
  currentDate: Date;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onToday: () => void;
  scheduledPosts: ScheduledPostItem[];
  nextOpenDateKey: string;
  nextOpenTime: string;
  nextOpenTimeLabel: string;
  onOpenUploadForDate: (dateKey: string, time?: string) => void;
  onEditPost: (post: ScheduledPostItem) => void;
  onDeletePost: (post: ScheduledPostItem) => void;
  onSyncMonthHistory?: () => Promise<void> | void;
  isSyncingHistory?: boolean;
  hasBufferKey?: boolean;
  channels?: BufferChannel[];
  selectedChannelId?: string | null;
  theme?: 'black' | 'charcoal' | 'light';
}

export const CalendarGrid: React.FC<CalendarGridProps> = ({
  currentDate,
  onPrevMonth,
  onNextMonth,
  onToday,
  scheduledPosts,
  nextOpenDateKey,
  nextOpenTime,
  nextOpenTimeLabel,
  onOpenUploadForDate,
  onEditPost,
  onDeletePost,
  onSyncMonthHistory,
  isSyncingHistory = false,
  hasBufferKey = false,
  channels = [],
  selectedChannelId = 'all',
  theme = 'black',
}) => {
  const { appearance, isLight: appearanceIsLight } = useAppearance();
  const glassEnabled = appearance.enableLiquidGlass;
  const isLight = appearanceIsLight || theme === 'light';

  const daysOfWeek = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const shortDaysOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const [viewMode, setViewMode] = useState<'month' | 'week'>('month');
  const [weekAnchorDate, setWeekAnchorDate] = useState<Date>(() => new Date());
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    post: ScheduledPostItem;
  } | null>(null);
  const [pausedNotice, setPausedNotice] = useState<string | null>(null);
  const longPressTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const closeMenu = () => setContextMenu(null);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setContextMenu(null);
        setPausedNotice(null);
      }
    };
    window.addEventListener('click', closeMenu);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('click', closeMenu);
      window.removeEventListener('keydown', handleKey);
    };
  }, []);

  const now = new Date();
  const todayLocalKey = getLocalDateKey(now);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const monthName = currentDate.toLocaleString('default', {
    month: 'long',
    year: 'numeric',
  });

  const isViewingCurrentMonth = year === now.getFullYear() && month === now.getMonth();

  const firstDayOfWeek = new Date(year, month, 1).getDay();
  const daysInCurrentMonth = new Date(year, month + 1, 0).getDate();

  type CalendarCell =
    | { isEmpty: true; key: string }
    | {
        isEmpty: false;
        key: string;
        date: Date;
        dateKey: string;
        dayNumber: number;
        isToday: boolean;
      };

  const cells: CalendarCell[] = [];

  if (viewMode === 'week') {
    const anchor = new Date(
      weekAnchorDate.getFullYear(),
      weekAnchorDate.getMonth(),
      weekAnchorDate.getDate()
    );
    const startOfWeek = new Date(anchor);
    startOfWeek.setDate(anchor.getDate() - anchor.getDay());
    for (let i = 0; i < 7; i++) {
      const d = new Date(startOfWeek);
      d.setDate(startOfWeek.getDate() + i);
      const dateKey = getLocalDateKey(d);
      cells.push({
        isEmpty: false,
        key: dateKey,
        date: d,
        dateKey,
        dayNumber: d.getDate(),
        isToday: dateKey === todayLocalKey,
      });
    }
  } else {
    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push({ isEmpty: true, key: `empty-start-${year}-${month}-${i}` });
    }

    for (let day = 1; day <= daysInCurrentMonth; day++) {
      const d = new Date(year, month, day);
      const dateKey = getLocalDateKey(d);
      cells.push({
        isEmpty: false,
        key: dateKey,
        date: d,
        dateKey,
        dayNumber: day,
        isToday: dateKey === todayLocalKey,
      });
    }

    const trailingCount = (7 - (cells.length % 7)) % 7;
    for (let i = 0; i < trailingCount; i++) {
      cells.push({ isEmpty: true, key: `empty-end-${year}-${month}-${i}` });
    }
  }

  const weekRows = Math.max(1, Math.ceil(cells.length / 7));

  const visibleDateKeys = new Set(
    cells.filter((c): c is Exclude<CalendarCell, { isEmpty: true }> => !c.isEmpty).map((c) => c.dateKey)
  );
  const visiblePostsCount = scheduledPosts.filter((p) => visibleDateKeys.has(p.dateKey)).length;

  const weekLabel = (() => {
    const validCells = cells.filter((c): c is Exclude<CalendarCell, { isEmpty: true }> => !c.isEmpty);
    if (validCells.length === 0) return monthName;
    const first = validCells[0].date;
    const last = validCells[validCells.length - 1].date;
    return `${first.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${last.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })}`;
  })();

  const handlePrevPeriod = () => {
    if (viewMode === 'week') {
      setWeekAnchorDate((d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - 7));
    } else {
      onPrevMonth();
    }
  };

  const handleNextPeriod = () => {
    if (viewMode === 'week') {
      setWeekAnchorDate((d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7));
    } else {
      onNextMonth();
    }
  };

  const handleTodayPeriod = () => {
    setWeekAnchorDate(new Date());
    onToday();
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden relative p-3 sm:p-5 pb-24 md:pb-5">
      <LiquidGlassSurface
        material="frosted"
        enabled={glassEnabled}
        isLight={isLight}
        className="flex-1 flex flex-col h-full overflow-hidden"
      >
        {/* Header Bar */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--divider-subtle)] flex items-center justify-between flex-wrap gap-3 shrink-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handlePrevPeriod}
                className="w-8 h-8 rounded-[9px] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg-hover)] transition-colors cursor-pointer"
                title={viewMode === 'week' ? 'Previous Week' : 'Previous Month'}
                aria-label={viewMode === 'week' ? 'Previous Week' : 'Previous Month'}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <h2 className="text-[15px] sm:text-[17px] apple-section-title px-2 tabular-nums text-[var(--text-primary)] min-w-[156px] text-center">
                {viewMode === 'week' ? weekLabel : monthName}
              </h2>
              <button
                type="button"
                onClick={handleNextPeriod}
                className="w-8 h-8 rounded-[9px] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg-hover)] transition-colors cursor-pointer"
                title={viewMode === 'week' ? 'Next Week' : 'Next Month'}
                aria-label={viewMode === 'week' ? 'Next Week' : 'Next Month'}
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div
              role="group"
              aria-label="Calendar View Mode"
              className="inline-flex items-center p-0.5 rounded-[10px] border border-[var(--divider-subtle)] bg-[var(--control-bg)]"
            >
              {(['month', 'week'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setViewMode(mode);
                    if (mode === 'week') {
                      const inCurrent =
                        currentDate.getFullYear() === now.getFullYear() &&
                        currentDate.getMonth() === now.getMonth();
                      setWeekAnchorDate(inCurrent ? new Date() : new Date(year, month, 1));
                    }
                  }}
                  className={`px-2.5 py-1 rounded-[8px] text-[12px] font-medium capitalize transition-colors cursor-pointer ${
                    viewMode === mode
                      ? 'bg-[var(--nav-active-bg)] text-[var(--text-primary)] border border-[var(--nav-active-border)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>

            <LiquidGlassButton
              size="sm"
              variant={isViewingCurrentMonth ? 'secondary' : 'ghost'}
              isLight={isLight}
              liquidGlass={glassEnabled}
              onClick={handleTodayPeriod}
            >
              Today
            </LiquidGlassButton>

            {hasBufferKey && onSyncMonthHistory && (
              <LiquidGlassButton
                size="sm"
                variant="secondary"
                isLight={isLight}
                liquidGlass={glassEnabled}
                disabled={isSyncingHistory}
                onClick={onSyncMonthHistory}
                icon={
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isSyncingHistory ? 'animate-spin' : ''}`}
                  />
                }
              >
                {isSyncingHistory ? 'Syncing…' : 'Sync Month'}
              </LiquidGlassButton>
            )}
          </div>

          <div className="flex items-center gap-3 flex-wrap text-[12px] tabular-nums text-[var(--text-secondary)]">
            <span>
              Next open slot ·{' '}
              <strong className="font-medium text-[var(--text-primary)]">{nextOpenTimeLabel}</strong>
            </span>
          </div>
        </div>

        {/* Empty Period Helper Banner */}
        {visiblePostsCount === 0 && (
          <div className="px-4 sm:px-5 py-2 border-b border-[var(--divider-subtle)] bg-[var(--control-bg)] flex items-center justify-between gap-3 text-[12px] text-[var(--text-secondary)] shrink-0">
            <span>
              No posts scheduled or published for this {viewMode}. Click any time slot or create a new post.
            </span>
            <button
              type="button"
              onClick={() => onOpenUploadForDate(nextOpenDateKey, nextOpenTime)}
              className="font-medium text-[var(--accent)] hover:underline cursor-pointer shrink-0"
            >
              Schedule Post
            </button>
          </div>
        )}

        {/* Paused Queue Notice */}
        {pausedNotice && (
          <div
            role="status"
            className="px-4 py-2 border-b border-[var(--divider-subtle)] bg-[var(--semantic-amber-soft)] text-[var(--text-primary)] flex items-center justify-between text-[12px] shrink-0"
          >
            <span className="flex items-center gap-2">
              <PauseCircle className="w-3.5 h-3.5 shrink-0 text-[var(--semantic-amber)]" />
              <span>{pausedNotice}</span>
            </span>
            <button
              type="button"
              onClick={() => setPausedNotice(null)}
              className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-[var(--control-bg-hover)] cursor-pointer"
              aria-label="Dismiss notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Weekday Headers */}
        <div className="grid grid-cols-7 border-b border-[var(--divider-subtle)] text-[11px] font-medium text-[var(--text-tertiary)] shrink-0">
          {daysOfWeek.map((day, idx) => (
            <div
              key={day}
              className="py-2 text-center border-r last:border-r-0 border-[var(--divider-subtle)]"
            >
              <span className="hidden md:inline">{day}</span>
              <span className="md:hidden">{shortDaysOfWeek[idx]}</span>
            </div>
          ))}
        </div>

        {/* Calendar Grid */}
        <div
          className="flex-1 grid grid-cols-7 overflow-y-auto"
          style={{
            gridTemplateRows: `repeat(${weekRows}, minmax(max-content, 1fr))`,
          }}
        >
          {cells.map((cell) => {
            if (cell.isEmpty) {
              return (
                <div
                  key={cell.key}
                  className={`min-w-0 border-r border-b border-[var(--divider-subtle)] ${
                    isLight ? 'bg-slate-900/[0.025]' : 'bg-black/[0.12]'
                  }`}
                />
              );
            }

            const postsForDate = scheduledPosts.filter((p) => p.dateKey === cell.dateKey);
            const isNextSpotDay = cell.dateKey === nextOpenDateKey;
            const scheduleSlots = getBufferScheduleSlotsForDate(
              cell.date,
              channels,
              selectedChannelId
            );
            const occupiedTimes = new Set(
              postsForDate.map((p) => p.time.trim().replace(/^0/, '').toUpperCase())
            );
            const remainingSlots = scheduleSlots.filter(
              (slot) => !occupiedTimes.has(slot.formattedTime.replace(/^0/, '').toUpperCase())
            );

            return (
              <div
                key={cell.key}
                className={`min-w-0 p-1.5 sm:p-2 border-r border-b border-[var(--divider-subtle)] flex flex-col justify-between gap-1.5 transition-colors group/cell relative ${
                  cell.isToday
                    ? 'bg-[var(--control-bg-hover)]'
                    : isNextSpotDay
                    ? 'bg-[var(--accent-soft)]'
                    : 'hover:bg-[var(--control-bg)]'
                }`}
              >
                {/* Day Number Header */}
                <div className="flex items-center justify-between gap-1 min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`tabular-nums shrink-0 ${
                        cell.isToday
                          ? 'w-6 h-6 rounded-full bg-[var(--accent)] text-white text-[11px] font-semibold flex items-center justify-center'
                          : 'text-[11.5px] font-medium text-[var(--text-secondary)] pl-0.5'
                      }`}
                    >
                      {cell.dayNumber}
                    </span>
                    {isNextSpotDay && !cell.isToday && (
                      <span className="hidden md:inline-block text-[10px] font-medium text-[var(--accent)] truncate">
                        Next
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenUploadForDate(cell.dateKey)}
                    title={`Schedule post for ${cell.dateKey}`}
                    aria-label={`Schedule post for ${cell.dateKey}`}
                    className="opacity-0 group-hover/cell:opacity-100 focus:opacity-100 w-6 h-6 rounded-[7px] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg-active)] transition-all cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" strokeWidth={2} />
                  </button>
                </div>

                {/* Posts */}
                <div className="space-y-1 flex-1 min-w-0">
                  {postsForDate.map((post) => {
                    const isPublished =
                      post.status === 'published' || Boolean(post.isImported);

                    return (
                      <div
                        key={post.id}
                        onClick={() => onEditPost(post)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setContextMenu({ x: e.clientX, y: e.clientY, post });
                        }}
                        onTouchStart={(e) => {
                          const touch = e.touches[0];
                          const tx = touch.clientX;
                          const ty = touch.clientY;
                          longPressTimerRef.current = window.setTimeout(() => {
                            setContextMenu({ x: tx, y: ty, post });
                          }, 480);
                        }}
                        onTouchEnd={() => {
                          if (longPressTimerRef.current) {
                            clearTimeout(longPressTimerRef.current);
                            longPressTimerRef.current = null;
                          }
                        }}
                        onTouchMove={() => {
                          if (longPressTimerRef.current) {
                            clearTimeout(longPressTimerRef.current);
                            longPressTimerRef.current = null;
                          }
                        }}
                        title={
                          isPublished
                            ? 'Published post · Click to inspect'
                            : 'Click to edit or right-click for actions'
                        }
                        className={`min-w-0 p-1.5 rounded-[10px] border transition-colors cursor-pointer space-y-0.5 ${
                          isPublished
                            ? 'border-[color-mix(in_srgb,var(--semantic-green)_24%,transparent)] bg-[var(--semantic-green-soft)] hover:brightness-105'
                            : 'border-[var(--divider-subtle)] bg-[var(--control-bg)] hover:bg-[var(--control-bg-hover)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 text-[9.5px] min-w-0">
                          <div className="flex items-center gap-1 min-w-0">
                            {post.channelId === 'all' ? (
                              <Globe className="w-2.5 h-2.5 shrink-0 text-[var(--text-secondary)]" />
                            ) : (
                              <PlatformIcon service={post.service} size={11} />
                            )}
                            <span className="font-medium truncate text-[var(--text-primary)]">
                              {post.channelName}
                            </span>
                          </div>
                          <span className="tabular-nums shrink-0 text-[9px] text-[var(--text-tertiary)]">
                            {post.time}
                          </span>
                        </div>

                        <p className="text-[10.5px] font-medium whitespace-normal break-words leading-snug line-clamp-2 text-[var(--text-primary)]">
                          {post.title}
                        </p>

                        {isPublished && (
                          <p className="text-[9px] font-medium text-[var(--semantic-green)] truncate">
                            {post.isImported ? 'Imported · Sent' : 'Published'}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Queue Slots */}
                {remainingSlots.length > 0 && (
                  <div className="pt-0.5 flex flex-wrap gap-1 min-w-0">
                    {remainingSlots.map((slot) => {
                      const isExactNextSlot =
                        !slot.paused &&
                        isNextSpotDay &&
                        slot.formattedTime.replace(/^0/, '').toUpperCase() ===
                          nextOpenTime.trim().replace(/^0/, '').toUpperCase();

                      if (slot.paused) {
                        return (
                          <button
                            key={`${slot.rawTime}-paused`}
                            type="button"
                            onClick={() =>
                              setPausedNotice(
                                `${cell.dateKey} at ${slot.formattedTime} is paused in Buffer.`
                              )
                            }
                            title={`Paused in Buffer (${slot.formattedTime})`}
                            className="text-[9px] sm:text-[10px] font-normal tabular-nums px-1.5 py-0.5 rounded-[7px] border border-dashed border-[var(--divider-subtle)] text-[var(--text-tertiary)] opacity-60 cursor-not-allowed"
                          >
                            {slot.formattedTime}
                          </button>
                        );
                      }

                      return (
                        <button
                          key={slot.rawTime}
                          type="button"
                          onClick={() => onOpenUploadForDate(cell.dateKey, slot.formattedTime)}
                          title={`Queue into Buffer ${slot.formattedTime} slot`}
                          className={`text-[9px] sm:text-[10px] font-medium tabular-nums px-1.5 py-0.5 rounded-[7px] border transition-colors cursor-pointer ${
                            isExactNextSlot
                              ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white'
                              : 'border-[var(--divider-subtle)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg-hover)]'
                          }`}
                        >
                          {slot.formattedTime}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </LiquidGlassSurface>

      {/* Floating Liquid Context Menu */}
      {contextMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            top: Math.min(contextMenu.y, window.innerHeight - 120),
            left: Math.min(contextMenu.x, window.innerWidth - 180),
          }}
          className="fixed z-50 w-44"
        >
          <LiquidGlassSurface
            material="liquid"
            enabled={glassEnabled}
            isLight={isLight}
            elevated
            className="p-1.5 rounded-[14px]"
            style={{ borderRadius: '14px' }}
          >
            {contextMenu.post.isImported || contextMenu.post.status === 'published' ? (
              <button
                type="button"
                onClick={() => {
                  const target = contextMenu.post;
                  setContextMenu(null);
                  onEditPost(target);
                }}
                className="w-full px-3 py-2 rounded-[9px] flex items-center gap-2.5 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--control-bg-hover)] text-left cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>View Details</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const target = contextMenu.post;
                    setContextMenu(null);
                    onEditPost(target);
                  }}
                  className="w-full px-3 py-2 rounded-[9px] flex items-center gap-2.5 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--control-bg-hover)] text-left cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit Post</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = contextMenu.post;
                    setContextMenu(null);
                    onDeletePost(target);
                  }}
                  className="w-full px-3 py-2 rounded-[9px] flex items-center gap-2.5 text-[12.5px] font-medium text-[var(--semantic-red)] hover:bg-[var(--semantic-red-soft)] transition-colors text-left cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Post</span>
                </button>
              </>
            )}
          </LiquidGlassSurface>
        </div>
      )}
    </div>
  );
};
