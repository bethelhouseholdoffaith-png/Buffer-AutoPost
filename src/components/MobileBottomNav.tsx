import React from 'react';
import {
  Home,
  Calendar,
  Plus,
  BarChart3,
  FolderOpen,
  Settings,
} from 'lucide-react';
import { LiquidGlassNavbar } from './LiquidGlassChrome';
import { useAppearance } from '../context/AppearanceContext';

export type StudioTab =
  | 'home'
  | 'calendar'
  | 'analytics'
  | 'library'
  | 'social'
  | 'settings'
  | 'create-post';

interface MobileBottomNavProps {
  activeTab: StudioTab;
  onSelectTab: (tab: StudioTab) => void;
  onOpenInstall?: () => void;
  theme?: 'black' | 'charcoal' | 'light';
  liquidGlass?: boolean;
}

/**
 * Dedicated thumb-zone mobile dock exposing all 6 core mobile app destinations
 * in one tap: Dashboard, Calendar, Create/Schedule, Analytics, Library, Settings.
 */
export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectTab,
  theme = 'black',
  liquidGlass = true,
}) => {
  const { appearance, isLight: appearanceIsLight } = useAppearance();
  const isLight = appearanceIsLight || theme === 'light';
  const glassEnabled = appearance.enableLiquidGlass ?? liquidGlass;

  const items: Array<{ id: StudioTab; label: string; icon: React.ReactNode; isCreate?: boolean }> = [
    { id: 'home', label: 'Home', icon: <Home className="w-[17px] h-[17px]" strokeWidth={1.85} /> },
    { id: 'calendar', label: 'Calendar', icon: <Calendar className="w-[17px] h-[17px]" strokeWidth={1.85} /> },
    { id: 'create-post', label: 'Create', icon: <Plus className="w-[18px] h-[18px]" strokeWidth={2.3} />, isCreate: true },
    { id: 'analytics', label: 'Analytics', icon: <BarChart3 className="w-[17px] h-[17px]" strokeWidth={1.85} /> },
    { id: 'library', label: 'Library', icon: <FolderOpen className="w-[17px] h-[17px]" strokeWidth={1.85} /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-[17px] h-[17px]" strokeWidth={1.85} /> },
  ];

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 md:hidden px-2 pt-1 pb-safe pointer-events-none">
      <div className="pointer-events-auto max-w-[460px] mx-auto">
        <LiquidGlassNavbar
          as="nav"
          aria-label="Primary Mobile Navigation"
          enabled={glassEnabled}
          elevated
          className="px-1 py-1.5 rounded-[18px]"
          style={{ borderRadius: '18px' }}
        >
          <div className="grid grid-cols-6 gap-0.5 items-center">
            {items.map((item) => {
              const isActive = activeTab === item.id;
              if (item.isCreate) {
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectTab('create-post')}
                    aria-label="Create or schedule post"
                    className="min-h-[48px] flex flex-col items-center justify-center cursor-pointer"
                  >
                    <span
                      className={`w-10 h-10 rounded-[13px] flex items-center justify-center transition-transform active:scale-95 ${
                        isLight ? 'bg-[#111216] text-white' : 'bg-white text-[#0A0B0E]'
                      }`}
                    >
                      {item.icon}
                    </span>
                  </button>
                );
              }

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`min-h-[48px] flex flex-col items-center justify-center rounded-[12px] transition-colors duration-150 cursor-pointer ${
                    isActive
                      ? 'bg-[var(--nav-active-bg)] text-[var(--accent)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {item.icon}
                  <span
                    className={`text-[9.5px] mt-0.5 tracking-[-0.01em] truncate max-w-full px-0.5 ${
                      isActive ? 'font-semibold' : 'font-medium'
                    }`}
                  >
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </LiquidGlassNavbar>
      </div>
    </div>
  );
};
