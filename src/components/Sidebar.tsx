import React from 'react';
import {
  AuthUser,
  BufferChannel,
  BufferPlanTier,
  BufferRateLimitInfo,
  KeyStatus,
} from '../types';
import { PlatformIcon } from './PlatformIcon';
import {
  Upload,
  KeyRound,
  ChevronRight,
  Check,
  X,
  Globe,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  ExternalLink,
  ArrowUpRight,
  RefreshCw,
  Shield,
  LogOut,
  Download,
  Home,
  FolderOpen,
  Sparkles,
  PlusCircle,
  Calendar,
  BarChart3,
  Share2,
} from 'lucide-react';
import { StudioTab } from './MobileBottomNav';
import { useAppearance } from '../context/AppearanceContext';
import { LiquidGlassButton } from './LiquidGlassButton';
import { LiquidGlassSurface } from './LiquidGlassSurface';

interface SidebarProps {
  currentUser: AuthUser;
  channels: BufferChannel[];
  selectedChannelId: string | null;
  onSelectChannel: (id: string | null) => void;
  onOpenUpload: () => void;
  onOpenKeyModal: (step?: 1 | 2) => void;
  onOpenSettings: () => void;
  onOpenAdmin?: () => void;
  onOpenInstall?: () => void;
  onLogout: () => Promise<void>;
  onRefreshChannels?: () => void;
  isRefreshingChannels?: boolean;
  keyStatus: KeyStatus;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  appName?: string;
  appSubtitle?: string;
  avatarUrl?: string;
  bufferPlan?: BufferPlanTier;
  weeklyPostCounts?: Record<string, number>;
  rateLimit?: BufferRateLimitInfo;
  theme?: 'black' | 'charcoal' | 'light';
  activeTab: StudioTab;
  onSelectTab: (tab: StudioTab) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentUser,
  channels,
  selectedChannelId,
  onSelectChannel,
  onOpenUpload,
  onOpenKeyModal,
  onOpenSettings,
  onOpenAdmin,
  onOpenInstall,
  onLogout,
  onRefreshChannels,
  isRefreshingChannels = false,
  keyStatus,
  isMobileOpen,
  onCloseMobile,
  isCollapsed,
  onToggleCollapse,
  appName = 'AutoBuffer',
  appSubtitle = 'Video Schedule Studio',
  avatarUrl = '',
  bufferPlan = 'free',
  weeklyPostCounts = {},
  rateLimit = {},
  theme = 'black',
  activeTab,
  onSelectTab,
}) => {
  const { appearance, isLight: appearanceIsLight } = useAppearance();
  const isLight = appearanceIsLight || theme === 'light';
  const glassEnabled = appearance.enableLiquidGlass;
  const isAllSelected = selectedChannelId === null || selectedChannelId === 'all';
  const bothConnected = keyStatus.hasBufferKey && keyStatus.hasGeminiKey;

  const planLabels: Record<BufferPlanTier, { label: string; badgeClass: string }> = {
    free: {
      label: 'Free Plan',
      badgeClass: 'opacity-70',
    },
    essentials: {
      label: 'Essentials Plan',
      badgeClass: 'opacity-85',
    },
    team: {
      label: 'Team Plan',
      badgeClass: 'font-bold text-sky-400',
    },
  };

  const activePlan = planLabels[bufferPlan] || planLabels.free;

  const rateLimitSummary =
    typeof rateLimit.remaining15m === 'number'
      ? `${rateLimit.remaining15m}${rateLimit.limit15m ? `/${rateLimit.limit15m}` : ''} req left`
      : keyStatus.hasBufferKey
      ? 'GraphQL active'
      : 'Connect keys to start';

  const renderSidebarContent = (collapsed: boolean) => (
    <LiquidGlassSurface
      enabled={glassEnabled}
      isLight={isLight}
      elevated
      className="h-full w-full flex flex-col justify-between overflow-hidden"
    >
      <div
        className={`flex flex-col h-full justify-between font-sans transition-all duration-200 overflow-y-auto ${
          collapsed ? 'p-2.5 items-center' : 'p-4'
        }`}
      >
        <div className={`space-y-3.5 ${collapsed ? 'w-full flex flex-col items-center' : 'w-full'}`}>
          {/* App Profile, Name & Collapse Toggle */}
          <div
            className={`flex items-center pb-3 border-b w-full ${
              isLight ? 'border-slate-900/10' : 'border-white/10'
            } ${collapsed ? 'justify-center flex-col gap-2' : 'justify-between'}`}
          >
            <div className={`flex items-center gap-2.5 min-w-0 ${collapsed ? 'justify-center' : ''}`}>
              <div
                className={`w-9 h-9 rounded-2xl font-black flex items-center justify-center text-sm shadow-md overflow-hidden shrink-0 border ${
                  isLight
                    ? 'bg-slate-900 text-white border-black/10'
                    : 'bg-white text-slate-950 border-white/25'
                }`}
              >
                {avatarUrl ? (
                  <img src={avatarUrl} alt={appName} className="w-full h-full object-cover" />
                ) : (
                  <span>{appName.charAt(0) || 'B'}</span>
                )}
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <h1 className="text-sm font-extrabold tracking-tight leading-none truncate">
                    {appName}
                  </h1>
                  <p className="text-[11px] opacity-65 mt-1 font-medium truncate">
                    {appSubtitle}
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              {!collapsed && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className={`p-1.5 rounded-xl transition cursor-pointer ${
                    isLight ? 'hover:bg-slate-900/10' : 'hover:bg-white/10'
                  }`}
                  title="Account & Appearance Settings"
                  aria-label="Open Settings"
                >
                  <Settings className="w-4 h-4 opacity-75" />
                </button>
              )}

              <button
                type="button"
                onClick={onToggleCollapse}
                className={`hidden md:inline-flex p-1.5 rounded-xl transition cursor-pointer ${
                  isLight ? 'hover:bg-slate-900/10' : 'hover:bg-white/10'
                }`}
                title={collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
                aria-label={collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
              >
                {collapsed ? (
                  <PanelLeftOpen className="w-4 h-4 opacity-75" />
                ) : (
                  <PanelLeftClose className="w-4 h-4 opacity-75" />
                )}
              </button>

              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close menu"
                className="md:hidden p-1.5 rounded-xl cursor-pointer hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Buffer Plan & Upgrade Row */}
          {!collapsed && (
            <div className="flex items-center justify-between gap-2 px-0.5 text-[11px]">
              <span className={`font-semibold ${activePlan.badgeClass}`}>{activePlan.label}</span>
              <a
                href="https://buffer.com/pricing"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold flex items-center gap-0.5 opacity-75 hover:opacity-100 hover:underline"
              >
                <span>{bufferPlan === 'team' ? 'Manage' : 'Upgrade'}</span>
                <ArrowUpRight className="w-3 h-3" />
              </a>
            </div>
          )}

          {/* Unified 8-View Navigation Menu */}
          <nav
            aria-label="Workspace Navigation"
            className={`space-y-1 ${collapsed ? 'w-full flex flex-col items-center' : 'w-full'}`}
          >
            {!collapsed && (
              <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider opacity-55">
                Workspace
              </div>
            )}
            {[
              { id: 'home' as StudioTab, label: 'Home Dashboard', icon: <Home className="w-4 h-4 shrink-0" /> },
              { id: 'library' as StudioTab, label: 'Content Library', icon: <FolderOpen className="w-4 h-4 shrink-0" /> },
              { id: 'ai-studio' as StudioTab, label: 'AI Studio', icon: <Sparkles className="w-4 h-4 shrink-0 text-amber-400" /> },
              { id: 'create-post' as StudioTab, label: 'Create Post', icon: <PlusCircle className="w-4 h-4 shrink-0" /> },
              { id: 'calendar' as StudioTab, label: 'Calendar Schedule', icon: <Calendar className="w-4 h-4 shrink-0" /> },
              { id: 'analytics' as StudioTab, label: 'Analytics Hub', icon: <BarChart3 className="w-4 h-4 shrink-0 text-emerald-400" /> },
              { id: 'social' as StudioTab, label: 'Social Accounts', icon: <Share2 className="w-4 h-4 shrink-0" /> },
              { id: 'settings' as StudioTab, label: 'Studio Settings', icon: <Settings className="w-4 h-4 shrink-0" /> },
            ].map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectTab(item.id);
                    onCloseMobile();
                  }}
                  title={item.label}
                  className={`flex items-center rounded-2xl text-xs font-bold transition-all cursor-pointer border ${
                    collapsed ? 'w-10 h-10 justify-center p-0' : 'w-full justify-between px-3 py-2'
                  } ${
                    isActive
                      ? isLight
                        ? 'bg-slate-900 text-white border-slate-900 shadow-md'
                        : 'bg-white/92 text-slate-950 border-white shadow-[0_6px_20px_rgba(255,255,255,0.2)]'
                      : isLight
                      ? 'border-transparent text-slate-700 hover:bg-white/60 hover:text-slate-950'
                      : 'border-transparent text-slate-300 hover:bg-white/[0.1] hover:text-white'
                  }`}
                >
                  <span className={`flex items-center gap-2.5 min-w-0 ${collapsed ? 'justify-center' : ''}`}>
                    {item.icon}
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </span>
                  {!collapsed && isActive && <ChevronRight className="w-3 h-3 opacity-60 shrink-0" />}
                </button>
              );
            })}
          </nav>

          {/* Primary Upload Action */}
          <div className={collapsed ? 'w-full flex justify-center pt-1' : 'w-full pt-1'}>
            <LiquidGlassButton
              variant="accent"
              size={collapsed ? 'sm' : 'md'}
              isLight={isLight}
              liquidGlass={glassEnabled}
              onClick={() => {
                onOpenUpload();
                onCloseMobile();
              }}
              title="Upload Video"
              className={collapsed ? 'w-10 h-10 !p-0' : 'w-full'}
              icon={<Upload className="w-4 h-4 shrink-0" />}
            >
              {!collapsed ? 'Upload Video' : ''}
            </LiquidGlassButton>
          </div>

          {/* Platforms List */}
          <div className={`space-y-1 ${collapsed ? 'w-full flex flex-col items-center' : 'w-full'}`}>
            {!collapsed && (
              <div className="flex items-center justify-between px-2 pt-1 pb-1 text-[11px] font-bold opacity-65">
                <span className="tabular-nums">Channels ({channels.length})</span>
                <div className="flex items-center gap-2">
                  {keyStatus.hasBufferKey && onRefreshChannels && (
                    <button
                      type="button"
                      onClick={onRefreshChannels}
                      disabled={isRefreshingChannels}
                      title="Refresh Buffer channels and schedule"
                      aria-label="Refresh channels"
                      className="p-0.5 rounded transition cursor-pointer hover:opacity-100"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${isRefreshingChannels ? 'animate-spin' : ''}`}
                      />
                    </button>
                  )}
                  {!isAllSelected && (
                    <button
                      type="button"
                      onClick={() => onSelectChannel('all')}
                      className="hover:underline text-[11px] cursor-pointer"
                    >
                      All
                    </button>
                  )}
                </div>
              </div>
            )}

            <div
              className={`space-y-1 overflow-y-auto ${
                collapsed
                  ? 'max-h-48 flex flex-col items-center w-full'
                  : 'max-h-52 pr-0.5 w-full'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  onSelectChannel('all');
                  onCloseMobile();
                }}
                title="All Channels"
                className={`flex items-center rounded-2xl text-xs font-semibold transition cursor-pointer border ${
                  collapsed ? 'w-10 h-10 justify-center p-0' : 'w-full justify-between px-3 py-2'
                } ${
                  isAllSelected
                    ? isLight
                      ? 'bg-white/85 border-white text-slate-950 shadow-sm'
                      : 'bg-white/15 border-white/25 text-white'
                    : 'border-transparent opacity-75 hover:opacity-100 hover:bg-white/[0.07]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Globe className="w-4 h-4 shrink-0" />
                  {!collapsed && <span className="truncate">All Channels</span>}
                </div>
                {!collapsed && isAllSelected && <Check className="w-3.5 h-3.5 stroke-[2.5] shrink-0" />}
              </button>

              {channels.map((ch) => {
                const isSelected = selectedChannelId === ch.id;
                const channelTitle = ch.name || 'Channel';
                const rawHandle =
                  ch.handle ||
                  (ch.displayName
                    ? `@${ch.displayName}`
                    : `@${channelTitle.toLowerCase().replace(/[^a-z0-9_]/g, '')}`);
                const channelHandle = rawHandle.startsWith('@') ? rawHandle : `@${rawHandle}`;
                const weeklyGoal = ch.postingGoal || 5;
                const currentWeekPosts = weeklyPostCounts[ch.id] || 0;

                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      onSelectChannel(isSelected ? 'all' : ch.id);
                      onCloseMobile();
                    }}
                    title={`${channelTitle} (${channelHandle})${ch.isQueuePaused ? ' · Queue Paused' : ''} · ${currentWeekPosts}/${weeklyGoal}/wk`}
                    className={`flex items-center rounded-2xl text-xs transition text-left cursor-pointer border ${
                      collapsed
                        ? 'w-10 h-10 justify-center p-0 relative'
                        : 'w-full justify-between px-2.5 py-2 gap-2'
                    } ${
                      isSelected
                        ? isLight
                          ? 'bg-white/85 border-white text-slate-950 font-bold shadow-sm'
                          : 'bg-white/16 border-white/30 text-white font-bold'
                        : 'border-transparent opacity-80 hover:opacity-100 hover:bg-white/[0.07]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PlatformIcon service={ch.service} size={18} />
                      {!collapsed && (
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold leading-tight">
                            {channelTitle}
                          </p>
                          <p className="text-[10px] opacity-65 truncate font-medium">
                            {ch.isQueuePaused ? `${channelHandle} · Paused` : channelHandle}
                          </p>
                        </div>
                      )}
                    </div>

                    {!collapsed && (
                      <span
                        className="text-[10px] font-semibold tabular-nums shrink-0 opacity-75"
                        title={`Weekly Posting Goal: ${currentWeekPosts} of ${weeklyGoal} posts`}
                      >
                        {currentWeekPosts}/{weeklyGoal}
                      </span>
                    )}
                  </button>
                );
              })}

              {!collapsed && channels.length === 0 && (
                <p className="px-2.5 py-2 text-[11px] opacity-65">
                  {keyStatus.hasBufferKey
                    ? 'No channels found in this Buffer account.'
                    : 'Connect Buffer to load your channels and weekly slots.'}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Connection Status, Admin Link & Account Bar */}
        <div
          className={`pt-3 mt-3 border-t space-y-2 ${
            isLight ? 'border-slate-900/10' : 'border-white/10'
          } ${collapsed ? 'w-full flex flex-col items-center' : 'w-full'}`}
        >
          {currentUser.role === 'admin' && onOpenAdmin && (
            <LiquidGlassButton
              size="sm"
              variant="secondary"
              isLight={isLight}
              liquidGlass={glassEnabled}
              onClick={() => {
                onOpenAdmin();
                onCloseMobile();
              }}
              title="Admin Console (/admin)"
              className={collapsed ? 'w-10 h-10 !p-0' : 'w-full justify-between'}
              icon={<Shield className="w-3.5 h-3.5 shrink-0" />}
            >
              {!collapsed ? 'Admin Console' : ''}
            </LiquidGlassButton>
          )}

          {onOpenInstall && (
            <LiquidGlassButton
              size="sm"
              variant="secondary"
              isLight={isLight}
              liquidGlass={glassEnabled}
              onClick={() => {
                onOpenInstall();
                onCloseMobile();
              }}
              title="Install App"
              className={collapsed ? 'w-10 h-10 !p-0' : 'w-full justify-between'}
              icon={<Download className="w-3.5 h-3.5 shrink-0 text-emerald-400" />}
            >
              {!collapsed ? 'Install PWA App' : ''}
            </LiquidGlassButton>
          )}

          {!collapsed && (
            <a
              href="https://publish.buffer.com/settings/api"
              target="_blank"
              rel="noopener noreferrer"
              className="w-full flex items-center justify-between px-2.5 py-1 rounded-lg text-[11px] font-medium opacity-70 hover:opacity-100 hover:underline transition"
            >
              <span>Manage Buffer API Key</span>
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
          )}

          {/* API Connection Status */}
          <button
            type="button"
            onClick={() => {
              onOpenKeyModal(!keyStatus.hasBufferKey ? 1 : !keyStatus.hasGeminiKey ? 2 : 1);
              onCloseMobile();
            }}
            title={
              bothConnected
                ? `Buffer & Gemini Connected · ${rateLimitSummary}`
                : 'Configure Buffer & Gemini API Keys'
            }
            className={`flex items-center rounded-2xl text-xs font-semibold border transition cursor-pointer ${
              collapsed ? 'w-10 h-10 justify-center p-0' : 'w-full justify-between p-2.5'
            } ${
              isLight
                ? 'bg-white/60 border-white/80 hover:bg-white/85'
                : 'bg-white/[0.06] border-white/14 hover:bg-white/[0.12]'
            }`}
          >
            <div className={`flex items-center min-w-0 ${collapsed ? 'justify-center' : 'gap-2.5'}`}>
              <KeyRound
                className={`w-3.5 h-3.5 shrink-0 ${
                  bothConnected ? 'text-emerald-400' : 'opacity-70'
                }`}
              />

              {!collapsed && (
                <div className="min-w-0 text-left">
                  <span className="font-bold block text-xs leading-none">
                    API Connections
                  </span>
                  <p className="text-[10px] opacity-65 mt-1 truncate tabular-nums">
                    Buffer: {keyStatus.hasBufferKey ? 'Connected' : 'Missing'} · Gemini:{' '}
                    {keyStatus.hasGeminiKey ? 'Connected' : 'Missing'}
                  </p>
                </div>
              )}
            </div>
            {!collapsed && <ChevronRight className="w-3.5 h-3.5 opacity-60 shrink-0" />}
          </button>

          {/* Signed-in User Summary & Logout */}
          {!collapsed ? (
            <div
              className={`pt-2 border-t flex items-center justify-between gap-2 ${
                isLight ? 'border-slate-900/10' : 'border-white/10'
              }`}
            >
              <button
                type="button"
                onClick={onOpenSettings}
                className="min-w-0 text-left flex-1 cursor-pointer group"
                title="Open account settings"
              >
                <p className="text-xs font-bold truncate group-hover:underline">
                  {currentUser.displayName}
                </p>
                <p className="text-[10px] opacity-65 truncate">{currentUser.email}</p>
              </button>
              <button
                type="button"
                onClick={onLogout}
                title="Sign out"
                aria-label="Sign out"
                className="p-2 rounded-xl transition cursor-pointer shrink-0 opacity-75 hover:opacity-100 hover:bg-rose-500/15 hover:text-rose-400"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onLogout}
              title="Sign out"
              className="p-2 rounded-xl transition cursor-pointer opacity-75 hover:opacity-100 hover:text-rose-400"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </LiquidGlassSurface>
  );

  return (
    <>
      <aside
        className={`hidden md:flex flex-col shrink-0 h-screen sticky top-0 p-3 pr-0 transition-all duration-200 ${
          isCollapsed ? 'w-[86px]' : 'w-72'
        }`}
      >
        {renderSidebarContent(isCollapsed)}
      </aside>

      {isMobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex p-3">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-sm"
            onClick={onCloseMobile}
          />
          <div className="relative w-72 max-w-[84vw] h-full z-10">
            {renderSidebarContent(false)}
          </div>
        </div>
      )}
    </>
  );
};
