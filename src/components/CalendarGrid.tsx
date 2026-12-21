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
  History,
  RefreshCw,
  CheckCircle2,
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

  // Right-click (and touch long-press) context menu state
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

  const weekRows = Math.ceil(cells.length / 7);

  return (
    <div className="flex-1 flex flex-col h-full font-sans overflow-hidden relative p-2 sm:p-4 pb-24 md:pb-4">
      <LiquidGlassSurface
        enabled={glassEnabled}
        isLight={isLight}
        className="flex-1 flex flex-col h-full overflow-hidden"
      >
        {/* Calendar Navigation Header */}
        <div
          className={`px-3 sm:px-5 py-3 border-b flex items-center justify-between flex-wrap gap-2 shrink-0 ${
            isLight ? 'border-slate-900/10 bg-white/30' : 'border-white/10 bg-white/[0.03]'
          }`}
        >
          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onPrevMonth}
                className={`p-1.5 rounded-xl border transition cursor-pointer ${
                  isLight
                    ? 'border-slate-900/15 hover:bg-white/70 text-slate-800'
                    : 'border-white/15 hover:bg-white/15 text-slate-200'
                }`}
                title="Previous Month"
                aria-label="Previous Month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <h2 className="text-sm sm:text-base font-extrabold tracking-tight px-2 tabular-nums">
                {monthName}
              </h2>
              <button
                type="button"
                onClick={onNextMonth}
                className={`p-1.5 rounded-xl border transition cursor-pointer ${
                  isLight
                    ? 'border-slate-900/15 hover:bg-white/70 text-slate-800'
                    : 'border-white/15 hover:bg-white/15 text-slate-200'
                }`}
                title="Next Month"
                aria-label="Next Month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <LiquidGlassButton
              size="sm"
              variant={isViewingCurrentMonth ? 'primary' : 'secondary'}
              isLight={isLight}
              liquidGlass={glassEnabled}
              onClick={onToday}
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
                {isSyncingHistory ? 'Syncing Month...' : 'Sync Month History'}
              </LiquidGlassButton>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs tabular-nums opacity-80">
            <span>Next Open Spot</span>
            <span aria-hidden="true">·</span>
            <strong className="font-bold">{nextOpenTimeLabel}</strong>
          </div>
        </div>

        {/* Paused Queue Feedback Notice */}
        {pausedNotice && (
          <div
            role="status"
            className={`px-4 py-2 border-b flex items-center justify-between text-xs shrink-0 ${
              isLight
                ? 'bg-amber-50/75 border-amber-300/40 text-amber-950'
                : 'bg-amber-500/10 border-amber-400/25 text-amber-100'
            }`}
          >
            <span className="flex items-center gap-2">
              <PauseCircle className="w-3.5 h-3.5 shrink-0 opacity-75" />
              <span>{pausedNotice}</span>
            </span>
            <button
              type="button"
              onClick={() => setPausedNotice(null)}
              className="p-0.5 rounded hover:bg-white/10 cursor-pointer"
              aria-label="Dismiss notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Weekday Column Headers */}
        <div
          className={`grid grid-cols-7 border-b text-[11px] font-bold tracking-wide shrink-0 ${
            isLight ? 'border-slate-900/10 bg-white/25' : 'border-white/10 bg-white/[0.02]'
          }`}
        >
          {daysOfWeek.map((day, idx) => (
            <div
              key={day}
              className={`py-2 text-center border-r last:border-r-0 opacity-70 ${
                isLight ? 'border-slate-900/10' : 'border-white/10'
              }`}
            >
              <span className="hidden md:inline">{day}</span>
              <span className="md:hidden">{shortDaysOfWeek[idx]}</span>
            </div>
          ))}
        </div>

        {/* Dynamic Viewport Grid */}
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
                  className={`min-w-0 border-r border-b ${
                    isLight
                      ? 'border-slate-900/10 bg-slate-900/[0.03]'
                      : 'border-white/10 bg-black/15'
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
                className={`min-w-0 p-1.5 sm:p-2 border-r border-b flex flex-col justify-between gap-1.5 transition group/cell relative ${
                  isLight ? 'border-slate-900/10' : 'border-white/10'
                } ${
                  cell.isToday
                    ? isLight
                      ? 'ring-2 ring-inset ring-slate-900/70 bg-white/45'
                      : 'ring-2 ring-inset ring-white/80 bg-white/[0.09]'
                    : isNextSpotDay
                    ? isLight
                      ? 'ring-1 ring-inset ring-sky-500/45 bg-sky-50/40'
                      : 'ring-1 ring-inset ring-sky-400/45 bg-sky-400/[0.06]'
                    : isLight
                    ? 'hover:bg-white/35'
                    : 'hover:bg-white/[0.04]'
                }`}
              >
                {/* Day Header */}
                <div className="flex items-center justify-between gap-1 text-xs min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`font-bold tabular-nums shrink-0 ${
                        cell.isToday
                          ? isLight
                            ? 'px-1.5 py-0.5 rounded-md bg-slate-900 text-white text-[11px] leading-none'
                            : 'px-1.5 py-0.5 rounded-md bg-white text-slate-950 text-[11px] leading-none'
                          : 'text-[11px] sm:text-xs opacity-90'
                      }`}
                    >
                      {cell.dayNumber}
                    </span>

                    {isNextSpotDay && (
                      <span className="hidden md:inline-block text-[10px] font-bold text-sky-400 truncate">
                        Next
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenUploadForDate(cell.dateKey)}
                    title={`Schedule post for ${cell.dateKey}`}
                    aria-label={`Schedule post for ${cell.dateKey}`}
                    className={`opacity-0 group-hover/cell:opacity-100 focus:opacity-100 p-1 rounded-lg transition cursor-pointer shrink-0 ${
                      isLight
                        ? 'bg-slate-900/10 hover:bg-slate-900 hover:text-white text-slate-700'
                        : 'bg-white/10 hover:bg-white hover:text-slate-950 text-slate-200'
                    }`}
                  >
                    <Plus className="w-3 h-3 stroke-[2.5]" />
                  </button>
                </div>

                {/* Scheduled & Imported Published Posts */}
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
                            ? 'Imported published post · Click to view details'
                            : 'Click or right-click to Edit / Delete'
                        }
                        className={`min-w-0 p-1.5 rounded-xl border transition cursor-pointer space-y-0.5 backdrop-blur-md ${
                          isPublished
                            ? isLight
                              ? 'border-emerald-500/35 bg-emerald-500/12 hover:border-emerald-600/60'
                              : 'border-emerald-400/30 bg-emerald-500/12 hover:border-emerald-300/60'
                            : isLight
                            ? 'border-white/80 bg-white/65 hover:border-slate-900/40'
                            : 'border-white/15 bg-white/[0.08] hover:border-white/45'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 text-[9px] sm:text-[10px] min-w-0">
                          <div className="flex items-center gap-1 min-w-0">
                            {post.channelId === 'all' ? (
                              <Globe className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
                            ) : (
                              <PlatformIcon service={post.service} size={12} />
                            )}
                            <span className="font-bold truncate">{post.channelName}</span>
                          </div>
                          <span className="font-mono tabular-nums shrink-0 text-[8px] sm:text-[9px] opacity-80">
                            {post.time}
                          </span>
                        </div>

                        <p className="text-[10px] sm:text-[11px] font-semibold whitespace-normal break-words leading-snug line-clamp-2">
                          {post.title}
                        </p>

                        {isPublished && (
                          <div className="flex items-center gap-1 text-[9px] font-bold text-emerald-400 pt-0.5">
                            {post.isImported ? (
                              <>
                                <History className="w-2.5 h-2.5 shrink-0" />
                                <span className="truncate">Imported · Sent</span>
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                                <span>Published</span>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Active & Paused Buffer Posting Schedule Slots */}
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
                                `${cell.dateKey} at ${slot.formattedTime} is paused in Buffer. Unpause this day or channel queue in Buffer to schedule into it.`
                              )
                            }
                            title={`Paused in Buffer (${slot.formattedTime})`}
                            aria-label={`${slot.formattedTime} Paused`}
                            className={`text-[8px] sm:text-[10px] font-medium tabular-nums px-1.5 py-0.5 rounded-lg border border-dashed opacity-50 transition cursor-not-allowed flex items-center gap-1 ${
                              isLight ? 'border-slate-900/25' : 'border-white/20'
                            }`}
                          >
                            <span>{slot.formattedTime}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold">Paused</span>
                          </button>
                        );
                      }

                      return (
                        <button
                          key={slot.rawTime}
                          type="button"
                          onClick={() => onOpenUploadForDate(cell.dateKey, slot.formattedTime)}
                          title={`Queue into Buffer ${slot.formattedTime} schedule slot`}
                          className={`text-[8px] sm:text-[10px] font-semibold tabular-nums px-1.5 py-0.5 rounded-lg border transition cursor-pointer ${
                            isExactNextSlot
                              ? isLight
                                ? 'border-slate-900/50 bg-slate-900 text-white'
                                : 'border-sky-300/60 bg-sky-400/20 text-sky-200 hover:bg-sky-400 hover:text-slate-950'
                              : isLight
                              ? 'border-slate-900/15 bg-white/50 text-slate-700 hover:bg-slate-900 hover:text-white'
                              : 'border-white/15 bg-white/[0.05] text-slate-300 hover:bg-white hover:text-slate-950'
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

      {/* Right-Click Context Menu */}
      {contextMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            top: Math.min(contextMenu.y, window.innerHeight - 120),
            left: Math.min(contextMenu.x, window.innerWidth - 180),
          }}
          className="fixed z-50 w-44"
        >
          <LiquidGlassSurface enabled={glassEnabled} isLight={isLight} elevated className="py-1.5">
            {contextMenu.post.isImported || contextMenu.post.status === 'published' ? (
              <button
                type="button"
                onClick={() => {
                  const target = contextMenu.post;
                  setContextMenu(null);
                  onEditPost(target);
                }}
                className={`w-full px-3.5 py-2 flex items-center gap-2.5 text-xs font-semibold text-left cursor-pointer ${
                  isLight ? 'hover:bg-slate-900 hover:text-white' : 'hover:bg-white hover:text-slate-950'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>View Post Details</span>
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
                  className={`w-full px-3.5 py-2 flex items-center gap-2.5 text-xs font-semibold text-left cursor-pointer ${
                    isLight
                      ? 'hover:bg-slate-900 hover:text-white'
                      : 'hover:bg-white hover:text-slate-950'
                  }`}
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
                  className="w-full px-3.5 py-2 flex items-center gap-2.5 text-xs font-semibold text-rose-400 hover:bg-rose-500 hover:text-white transition text-left cursor-pointer"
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
