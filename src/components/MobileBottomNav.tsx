import React from 'react';
import { Home, FolderOpen, Sparkles, PlusCircle, Calendar, BarChart3, Share2, Settings } from 'lucide-react';
import { LiquidGlassSurface } from './LiquidGlassSurface';

export type StudioTab = 'home' | 'library' | 'ai-studio' | 'create-post' | 'calendar' | 'analytics' | 'social' | 'settings';

interface MobileBottomNavProps {
  activeTab: StudioTab;
  onSelectTab: (tab: StudioTab) => void;
  theme?: 'black' | 'charcoal' | 'light';
  liquidGlass?: boolean;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectTab,
  theme = 'black',
  liquidGlass = false,
}) => {
  const isLight = theme === 'light';

  const navItems: { id: StudioTab; label: string; icon: React.ReactNode }[] = [
    { id: 'home', label: 'Home', icon: <Home className="w-4 h-4" /> },
    { id: 'library', label: 'Library', icon: <FolderOpen className="w-4 h-4" /> },
    { id: 'ai-studio', label: 'AI Studio', icon: <Sparkles className="w-4 h-4 text-amber-400" /> },
    { id: 'create-post', label: 'Create', icon: <PlusCircle className="w-4 h-4" /> },
    { id: 'calendar', label: 'Calendar', icon: <Calendar className="w-4 h-4" /> },
    { id: 'analytics', label: 'Analytics', icon: <BarChart3 className="w-4 h-4 text-emerald-400" /> },
    { id: 'social', label: 'Accounts', icon: <Share2 className="w-4 h-4" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
  ];

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 md:hidden p-3 pointer-events-none pb-[env(safe-area-inset-bottom)]">
      <div className="pointer-events-auto max-w-lg mx-auto">
        <LiquidGlassSurface
          enabled={liquidGlass}
          isLight={isLight}
          className="rounded-2xl shadow-2xl overflow-x-auto no-scrollbar flex items-center justify-around px-2 py-2"
        >
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex flex-col items-center justify-center py-1.5 px-2 rounded-xl transition cursor-pointer shrink-0 ${
                  isActive
                    ? isLight
                      ? 'bg-black text-white shadow-md'
                      : 'bg-white text-black shadow-md'
                    : isLight
                    ? 'text-neutral-600 hover:text-black'
                    : 'text-[#9ea3ae] hover:text-white'
                }`}
              >
                {item.icon}
                <span className="text-[10px] font-bold mt-1 tracking-tight truncate">{item.label}</span>
              </button>
            );
          })}
        </LiquidGlassSurface>
      </div>
    </div>
  );
};
