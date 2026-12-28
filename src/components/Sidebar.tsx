import React from 'react';
import {
  AuthUser,
  BufferChannel,
  BufferPlanTier,
  BufferRateLimitInfo,
  KeyStatus,
  OrganizationSummary,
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
  Calendar,
  BarChart3,
  Building2,
  Share2,
} from 'lucide-react';
import { StudioTab } from './MobileBottomNav';
import { useAppearance } from '../context/AppearanceContext';
import { LiquidGlassButton } from './LiquidGlassButton';
import { LiquidGlassSidebar } from './LiquidGlassChrome';
import { BufferPlusLogo } from './BufferPlusLogo';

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
  organizations?: OrganizationSummary[];
  activeOrgId?: string | null;
  onOpenOrganizations?: () => void;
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
  organizations = [],
  activeOrgId = null,
  onOpenOrganizations,
}) => {
  const { appearance, isLight: appearanceIsLight } = useAppearance();
  const isLight = appearanceIsLight || theme === 'light';
  const glassEnabled = appearance.enableLiquidGlass;
  const isAllSelected = selectedChannelId === null || selectedChannelId === 'all';
  const bothConnected = keyStatus.hasBufferKey && keyStatus.hasGeminiKey;

  const planLabels: Record<BufferPlanTier, { label: string; toneClass: string }> = {
    free: { label: 'Free Plan', toneClass: 'text-[var(--text-tertiary)]' },
    essentials: { label: 'Essentials Plan', toneClass: 'text-[var(--text-secondary)]' },
    team: { label: 'Team Plan', toneClass: 'text-[var(--accent)] font-medium' },
  };

  const activePlan = planLabels[bufferPlan] || planLabels.free;

  const rateLimitSummary =
    typeof rateLimit.remaining15m === 'number'
      ? `${rateLimit.remaining15m}${rateLimit.limit15m ? `/${rateLimit.limit15m}` : ''} req left`
      : keyStatus.hasBufferKey
      ? 'GraphQL active'
      : 'Connect keys to start';

  const navItems: { id: StudioTab; label: string; icon: React.ReactNode }[] = [
    { id: 'home', label: 'Home', icon: <Home className="w-[16px] h-[16px] shrink-0" strokeWidth={1.8} /> },
    { id: 'calendar', label: 'Calendar', icon: <Calendar className="w-[16px] h-[16px] shrink-0" strokeWidth={1.8} /> },
    { id: 'analytics', label: 'Analytics', icon: <BarChart3 className="w-[16px] h-[16px] shrink-0" strokeWidth={1.8} /> },
    { id: 'library', label: 'Library', icon: <FolderOpen className="w-[16px] h-[16px] shrink-0" strokeWidth={1.8} /> },
    { id: 'social', label: 'Social Accounts', icon: <Share2 className="w-[16px] h-[16px] shrink-0" strokeWidth={1.8} /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-[16px] h-[16px] shrink-0" strokeWidth={1.8} /> },
  ];

  const renderSidebarContent = (collapsed: boolean, mobileDrawer = false) => (
    <LiquidGlassSidebar
      enabled={glassEnabled}
      className={`h-full w-full flex flex-col justify-between overflow-hidden ${
        mobileDrawer ? 'rounded-[22px] border border-[var(--translucent-border)]' : ''
      }`}
      style={
        mobileDrawer
          ? {
              borderRadius: 'var(--glass-radius, 22px)',
              borderTop: '1px solid var(--translucent-border)',
              borderLeft: '1px solid var(--translucent-border)',
              borderBottom: '1px solid var(--translucent-border)',
            }
          : undefined
      }
    >
      <div
        className={`flex flex-col h-full justify-between overflow-y-auto no-scrollbar ${
          collapsed ? 'px-2.5 py-4 items-center' : 'px-3.5 py-4'
        }`}
      >
        <div className={`space-y-4 ${collapsed ? 'w-full flex flex-col items-center' : 'w-full'}`}>
          {/* Brand Header */}
          <div
            className={`flex items-center pb-3 border-b border-[var(--divider-subtle)] w-full ${
              collapsed ? 'justify-center flex-col gap-2' : 'justify-between gap-2'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                onSelectTab('home');
                onCloseMobile();
              }}
              className={`flex items-center gap-2.5 min-w-0 text-left cursor-pointer group ${
                collapsed ? 'justify-center' : ''
              }`}
              aria-label="Go to Dashboard"
            >
              <div
                className={`w-8 h-8 rounded-[10px] font-semibold flex items-center justify-center text-[13px] overflow-hidden shrink-0 border transition-transform group-hover:scale-[1.03] ${
                  isLight
                    ? 'bg-[#1d1d1f] text-white border-black/10'
                    : 'bg-white/95 text-[#0b0d12] border-white/30'
                }`}
              >
                {avatarUrl ? (
                  <img src={avatarUrl} alt={appName} className="w-full h-full object-cover" />
                ) : (
                  <BufferPlusLogo
                    size={20}
                    markColor={isLight ? '#FFFFFF' : '#0B0D12'}
                    sparkleColor={isLight ? '#FFFFFF' : '#0B0D12'}
                  />
                )}
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <h1 className="text-[14px] font-semibold tracking-[-0.02em] leading-tight truncate text-[var(--text-primary)]">
                    {appName}
                  </h1>
                  <p className="text-[11px] text-[var(--text-tertiary)] truncate leading-tight mt-0.5">
                    {appSubtitle}
                  </p>
                </div>
              )}
            </button>

            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={onToggleCollapse}
                className="hidden md:inline-flex w-7 h-7 items-center justify-center rounded-[8px] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] transition-colors cursor-pointer"
                title={collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
                aria-label={collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
              >
                {collapsed ? (
                  <PanelLeftOpen className="w-4 h-4" strokeWidth={1.7} />
                ) : (
                  <PanelLeftClose className="w-4 h-4" strokeWidth={1.7} />
                )}
              </button>

              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close menu"
                className="md:hidden w-8 h-8 inline-flex items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Active Organization Trigger */}
          {onOpenOrganizations && (
            <button
              type="button"
              onClick={() => {
                onOpenOrganizations();
                onCloseMobile();
              }}
              title="Switch or manage organization"
              className={`w-full flex items-center rounded-[11px] bg-[var(--control-bg)] hover:bg-[var(--control-bg-hover)] border border-[var(--divider-subtle)] transition-colors cursor-pointer ${
                collapsed ? 'w-10 h-10 justify-center p-0 mx-auto' : 'justify-between px-2.5 py-2 gap-2'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Building2 className="w-4 h-4 text-[var(--accent)] shrink-0" strokeWidth={1.8} />
                {!collapsed && (
                  <span className="min-w-0 text-left">
                    <span className="block text-[12px] font-medium text-[var(--text-primary)] truncate leading-tight">
                      {(organizations.find((o) => o.id === activeOrgId) || organizations[0])?.name ||
                        'Workspace'}
                    </span>
                    <span className="block text-[10px] text-[var(--text-tertiary)] capitalize leading-tight">
                      {(organizations.find((o) => o.id === activeOrgId) || organizations[0])?.role ||
                        'owner'}{' '}
                      · Team &amp; Invites
                    </span>
                  </span>
                )}
              </span>
              {!collapsed && <ChevronRight className="w-3.5 h-3.5 text-[var(--text-tertiary)] shrink-0" />}
            </button>
          )}

          {/* Primary Upload Action */}
          <div className={collapsed ? 'w-full flex justify-center' : 'w-full'}>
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
              className={collapsed ? 'w-10 h-10 !p-0 rounded-[12px]' : 'w-full'}
              icon={<Upload className="w-[15px] h-[15px] shrink-0" strokeWidth={2} />}
            >
              {!collapsed ? 'Upload Video' : undefined}
            </LiquidGlassButton>
          </div>

          {/* Unified 8-View Workspace Navigation */}
          <nav
            aria-label="Workspace Navigation"
            className={`space-y-0.5 ${collapsed ? 'w-full flex flex-col items-center' : 'w-full'}`}
          >
            {!collapsed && (
              <div className="px-2.5 pb-1.5 text-[11px] font-medium text-[var(--text-tertiary)]">
                Workspace
              </div>
            )}
            {navItems.map((item) => {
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
                  className={`flex items-center rounded-[10px] text-[13px] transition-colors duration-150 cursor-pointer border ${
                    collapsed ? 'w-10 h-10 justify-center p-0' : 'w-full justify-between px-2.5 py-[7px]'
                  } ${
                    isActive
                      ? 'bg-[var(--nav-active-bg)] border-[var(--nav-active-border)] text-[var(--text-primary)] font-medium'
                      : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--control-bg)] hover:text-[var(--text-primary)] font-normal'
                  }`}
                >
                  <span className={`flex items-center gap-2.5 min-w-0 ${collapsed ? 'justify-center' : ''}`}>
                    <span className={isActive ? 'text-[var(--accent)]' : 'opacity-80'}>
                      {item.icon}
                    </span>
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Connected Channels */}
          <div
            className={`space-y-1 pt-2 border-t border-[var(--divider-subtle)] ${
              collapsed ? 'w-full flex flex-col items-center' : 'w-full'
            }`}
          >
            {!collapsed && (
              <div className="flex items-center justify-between px-2.5 pb-1 text-[11px] font-medium text-[var(--text-tertiary)]">
                <span className="tabular-nums">Channels ({channels.length})</span>
                <div className="flex items-center gap-2">
                  {keyStatus.hasBufferKey && onRefreshChannels && (
                    <button
                      type="button"
                      onClick={onRefreshChannels}
                      disabled={isRefreshingChannels}
                      title="Refresh Buffer channels and schedule"
                      aria-label="Refresh channels"
                      className="p-0.5 rounded hover:text-[var(--text-primary)] transition-colors cursor-pointer"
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
                      className="hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                    >
                      All
                    </button>
                  )}
                </div>
              </div>
            )}

            <div
              className={`space-y-0.5 overflow-y-auto no-scrollbar ${
                collapsed ? 'max-h-44 flex flex-col items-center w-full' : 'max-h-48 w-full'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  onSelectChannel('all');
                  onCloseMobile();
                }}
                title="All Channels"
                className={`flex items-center rounded-[10px] text-[13px] transition-colors cursor-pointer border ${
                  collapsed ? 'w-10 h-10 justify-center p-0' : 'w-full justify-between px-2.5 py-[6px]'
                } ${
                  isAllSelected
                    ? 'bg-[var(--nav-active-bg)] border-[var(--nav-active-border)] text-[var(--text-primary)] font-medium'
                    : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--control-bg)] hover:text-[var(--text-primary)]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Globe className="w-[15px] h-[15px] shrink-0 opacity-80" strokeWidth={1.7} />
                  {!collapsed && <span className="truncate">All Channels</span>}
                </div>
                {!collapsed && isAllSelected && (
                  <Check className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" strokeWidth={2.2} />
                )}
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
                    title={`${channelTitle} (${channelHandle})${ch.isQueuePaused ? ' · Paused' : ''} · ${currentWeekPosts}/${weeklyGoal}/wk`}
                    className={`flex items-center rounded-[10px] text-[12px] transition-colors text-left cursor-pointer border ${
                      collapsed
                        ? 'w-10 h-10 justify-center p-0 relative'
                        : 'w-full justify-between px-2.5 py-[6px] gap-2'
                    } ${
                      isSelected
                        ? 'bg-[var(--nav-active-bg)] border-[var(--nav-active-border)] text-[var(--text-primary)] font-medium'
                        : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--control-bg)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <PlatformIcon service={ch.service} size={16} />
                      {!collapsed && (
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[12.5px] font-medium leading-tight text-[var(--text-primary)]">
                            {channelTitle}
                          </p>
                          <p className="text-[11px] text-[var(--text-tertiary)] truncate">
                            {ch.isQueuePaused ? `${channelHandle} · Paused` : channelHandle}
                          </p>
                        </div>
                      )}
                    </div>

                    {!collapsed && (
                      <span className="text-[11px] tabular-nums shrink-0 text-[var(--text-tertiary)]">
                        {currentWeekPosts}/{weeklyGoal}
                      </span>
                    )}
                  </button>
                );
              })}

              {!collapsed && channels.length === 0 && (
                <p className="px-2.5 py-2 text-[11px] text-[var(--text-tertiary)] leading-relaxed">
                  {keyStatus.hasBufferKey
                    ? 'No channels found in this Buffer account.'
                    : 'Connect Buffer to load your channels.'}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Status & Account */}
        <div
          className={`pt-3 mt-3 border-t border-[var(--divider-subtle)] space-y-2 ${
            collapsed ? 'w-full flex flex-col items-center' : 'w-full'
          }`}
        >
          {!collapsed && (
            <div className="flex items-center justify-between px-2 text-[11px]">
              <span className={activePlan.toneClass}>{activePlan.label}</span>
              <a
                href="https://buffer.com/pricing"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-0.5 transition-colors"
              >
                <span>{bufferPlan === 'team' ? 'Manage' : 'Upgrade'}</span>
                <ArrowUpRight className="w-3 h-3" />
              </a>
            </div>
          )}

          {currentUser.role === 'admin' && onOpenAdmin && (
            <button
              type="button"
              onClick={() => {
                onOpenAdmin();
                onCloseMobile();
              }}
              title="Admin Console"
              className={`flex items-center rounded-[10px] text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] transition-colors cursor-pointer ${
                collapsed ? 'w-10 h-10 justify-center p-0' : 'w-full justify-between px-2.5 py-[7px]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Shield className="w-[15px] h-[15px]" strokeWidth={1.7} />
                {!collapsed && <span>Admin Console</span>}
              </span>
              {!collapsed && <ChevronRight className="w-3.5 h-3.5 opacity-50" />}
            </button>
          )}

          {onOpenInstall && (
            <button
              type="button"
              onClick={() => {
                onOpenInstall();
                onCloseMobile();
              }}
              title="Install App"
              className={`flex items-center rounded-[10px] text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] transition-colors cursor-pointer ${
                collapsed ? 'w-10 h-10 justify-center p-0' : 'w-full justify-between px-2.5 py-[7px]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Download className="w-[15px] h-[15px]" strokeWidth={1.7} />
                {!collapsed && <span>Install App</span>}
              </span>
            </button>
          )}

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
            className={`flex items-center rounded-[12px] text-[12px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] hover:bg-[var(--control-bg-hover)] transition-colors cursor-pointer ${
              collapsed ? 'w-10 h-10 justify-center p-0' : 'w-full justify-between px-2.5 py-2'
            }`}
          >
            <div className={`flex items-center min-w-0 ${collapsed ? 'justify-center' : 'gap-2.5'}`}>
              <KeyRound
                className={`w-[15px] h-[15px] shrink-0 ${
                  bothConnected ? 'text-[var(--semantic-green)]' : 'text-[var(--text-tertiary)]'
                }`}
                strokeWidth={1.75}
              />
              {!collapsed && (
                <div className="min-w-0 text-left">
                  <span className="font-medium block text-[12px] leading-tight text-[var(--text-primary)]">
                    API Connections
                  </span>
                  <p className="text-[10.5px] text-[var(--text-tertiary)] mt-0.5 truncate tabular-nums">
                    {bothConnected
                      ? rateLimitSummary
                      : `Buffer ${keyStatus.hasBufferKey ? '✓' : '—'} · Gemini ${
                          keyStatus.hasGeminiKey ? '✓' : '—'
                        }`}
                  </p>
                </div>
              )}
            </div>
            {!collapsed && <ChevronRight className="w-3.5 h-3.5 text-[var(--text-tertiary)] shrink-0" />}
          </button>

          {!collapsed && (
            <a
              href="https://publish.buffer.com/settings/api"
              target="_blank"
              rel="noopener noreferrer"
              className="w-full flex items-center justify-between px-2.5 py-1 rounded-[8px] text-[11px] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition-colors"
            >
              <span>Buffer API Settings</span>
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
          )}

          {!collapsed ? (
            <div className="pt-2 border-t border-[var(--divider-subtle)] flex items-center justify-between gap-2 px-1">
              <button
                type="button"
                onClick={onOpenSettings}
                className="min-w-0 text-left flex-1 cursor-pointer group"
                title="Open account settings"
              >
                <p className="text-[12.5px] font-medium truncate text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors">
                  {currentUser.displayName}
                </p>
                <p className="text-[11px] text-[var(--text-tertiary)] truncate">
                  {currentUser.email}
                </p>
              </button>
              <button
                type="button"
                onClick={onLogout}
                title="Sign out"
                aria-label="Sign out"
                className="w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 text-[var(--text-tertiary)] hover:text-[var(--semantic-red)] hover:bg-[var(--semantic-red-soft)]"
              >
                <LogOut className="w-[15px] h-[15px]" strokeWidth={1.75} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onLogout}
              title="Sign out"
              aria-label="Sign out"
              className="w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer text-[var(--text-tertiary)] hover:text-[var(--semantic-red)] hover:bg-[var(--semantic-red-soft)]"
            >
              <LogOut className="w-4 h-4" strokeWidth={1.75} />
            </button>
          )}
        </div>
      </div>
    </LiquidGlassSidebar>
  );

  return (
    <>
      <div
        className={`hidden md:flex flex-col shrink-0 h-screen sticky top-0 p-3 pr-1 transition-[width] duration-200 ease-out ${
          isCollapsed ? 'w-[84px]' : 'w-[264px]'
        }`}
      >
        {renderSidebarContent(isCollapsed, false)}
      </div>

      {isMobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex p-3">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-sm"
            onClick={onCloseMobile}
          />
          <div className="relative w-[276px] max-w-[84vw] h-full z-10">
            {renderSidebarContent(false, true)}
          </div>
        </div>
      )}
    </>
  );
};
