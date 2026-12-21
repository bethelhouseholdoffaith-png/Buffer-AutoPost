import React, { useState } from 'react';
import {
  Home,
  FolderOpen,
  Sparkles,
  PlusCircle,
  Calendar,
  BarChart3,
  Share2,
  Settings,
  MoreHorizontal,
  Download,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { useAppearance } from '../context/AppearanceContext';

export type StudioTab =
  | 'home'
  | 'library'
  | 'ai-studio'
  | 'create-post'
  | 'calendar'
  | 'analytics'
  | 'social'
  | 'settings';

interface MobileBottomNavProps {
  activeTab: StudioTab;
  onSelectTab: (tab: StudioTab) => void;
  onOpenInstall?: () => void;
  theme?: 'black' | 'charcoal' | 'light';
  liquidGlass?: boolean;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectTab,
  onOpenInstall,
  theme = 'black',
  liquidGlass = true,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const { appearance, isLight: appearanceIsLight } = useAppearance();
  const isLight = appearanceIsLight || theme === 'light';
  const glassEnabled = appearance.enableLiquidGlass ?? liquidGlass;

  const [moreOpen, setMoreOpen] = useState(false);

  const primaryTabs: { id: StudioTab; label: string; icon: React.ReactNode }[] = [
    { id: 'home', label: 'Home', icon: <Home className="w-4 h-4" /> },
    { id: 'library', label: 'Library', icon: <FolderOpen className="w-4 h-4" /> },
    { id: 'create-post', label: 'Create', icon: <PlusCircle className="w-4 h-4" /> },
    { id: 'calendar', label: 'Calendar', icon: <Calendar className="w-4 h-4" /> },
  ];

  const secondaryTabs: { id: StudioTab; label: string; icon: React.ReactNode }[] = [
    { id: 'ai-studio', label: 'AI Studio', icon: <Sparkles className="w-4 h-4 text-amber-400" /> },
    { id: 'analytics', label: 'Analytics Hub', icon: <BarChart3 className="w-4 h-4 text-emerald-400" /> },
    { id: 'social', label: 'Social Accounts', icon: <Share2 className="w-4 h-4 text-sky-400" /> },
    { id: 'settings', label: 'Studio Settings', icon: <Settings className="w-4 h-4" /> },
  ];

  const isSecondaryActive = secondaryTabs.some((t) => t.id === activeTab);

  return (
    <>
      <AnimatePresence>
        {moreOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setMoreOpen(false)}
            className="fixed inset-0 z-40 md:hidden bg-black/50 backdrop-blur-sm flex items-end justify-center p-4 pb-24"
          >
            <motion.div
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm"
            >
              <LiquidGlassSurface enabled={glassEnabled} isLight={isLight} elevated className="p-3 space-y-1.5">
                <div className="flex items-center justify-between px-2 py-1">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider opacity-65">
                    More Workspace Tools
                  </span>
                  <button
                    type="button"
                    onClick={() => setMoreOpen(false)}
                    aria-label="Close drawer"
                    className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {secondaryTabs.map((item) => {
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectTab(item.id);
                        setMoreOpen(false);
                      }}
                      className={`w-full min-h-[44px] px-3 py-2 rounded-2xl flex items-center gap-3 text-xs font-bold transition cursor-pointer ${
                        active
                          ? isLight
                            ? 'bg-slate-900 text-white'
                            : 'bg-white text-slate-950'
                          : isLight
                          ? 'hover:bg-slate-900/5 text-slate-800'
                          : 'hover:bg-white/10 text-slate-100'
                      }`}
                    >
                      {item.icon}
                      <span>{item.label}</span>
                    </button>
                  );
                })}

                {onOpenInstall && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      onOpenInstall();
                    }}
                    className={`w-full min-h-[44px] px-3 py-2 rounded-2xl flex items-center gap-3 text-xs font-bold transition cursor-pointer ${
                      isLight ? 'hover:bg-slate-900/5 text-slate-800' : 'hover:bg-white/10 text-slate-100'
                    }`}
                  >
                    <Download className="w-4 h-4 text-emerald-400" />
                    <span>Install Mobile App</span>
                  </button>
                )}
              </LiquidGlassSurface>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Compact 5-button Floating Glass Bottom Dock (44px+ touch targets, <= 12% viewport height) */}
      <div className="fixed bottom-0 left-0 right-0 z-40 md:hidden px-3 pt-1 pb-safe pointer-events-none">
        <div className="pointer-events-auto max-w-md mx-auto">
          <LiquidGlassSurface
            enabled={glassEnabled}
            isLight={isLight}
            elevated
            className="px-2 py-1.5"
          >
            <div className="grid grid-cols-5 gap-1">
              {primaryTabs.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      onSelectTab(item.id);
                    }}
                    className={`min-h-[44px] flex flex-col items-center justify-center rounded-2xl transition cursor-pointer ${
                      isActive
                        ? isLight
                          ? 'bg-slate-900 text-white shadow'
                          : 'bg-white text-slate-950 shadow'
                        : isLight
                        ? 'text-slate-700 hover:bg-slate-900/5'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {item.icon}
                    <span className="text-[10px] font-bold mt-0.5 tracking-tight truncate">
                      {item.label}
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setMoreOpen((v) => !v)}
                aria-expanded={moreOpen}
                className={`min-h-[44px] flex flex-col items-center justify-center rounded-2xl transition cursor-pointer ${
                  moreOpen || isSecondaryActive
                    ? isLight
                      ? 'bg-slate-900 text-white shadow'
                      : 'bg-white text-slate-950 shadow'
                    : isLight
                    ? 'text-slate-700 hover:bg-slate-900/5'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <MoreHorizontal className="w-4 h-4" />
                <span className="text-[10px] font-bold mt-0.5 tracking-tight">More</span>
              </button>
            </div>
          </LiquidGlassSurface>
        </div>
      </div>
    </>
  );
};
