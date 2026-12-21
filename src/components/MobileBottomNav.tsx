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
import { LiquidGlassNavbar } from './LiquidGlassChrome';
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
    { id: 'home', label: 'Home', icon: <Home className="w-[18px] h-[18px]" strokeWidth={1.8} /> },
    { id: 'library', label: 'Library', icon: <FolderOpen className="w-[18px] h-[18px]" strokeWidth={1.8} /> },
    { id: 'create-post', label: 'Create', icon: <PlusCircle className="w-[18px] h-[18px]" strokeWidth={1.8} /> },
    { id: 'calendar', label: 'Calendar', icon: <Calendar className="w-[18px] h-[18px]" strokeWidth={1.8} /> },
  ];

  const secondaryTabs: { id: StudioTab; label: string; icon: React.ReactNode }[] = [
    { id: 'ai-studio', label: 'AI Studio', icon: <Sparkles className="w-[17px] h-[17px]" strokeWidth={1.8} /> },
    { id: 'analytics', label: 'Analytics', icon: <BarChart3 className="w-[17px] h-[17px]" strokeWidth={1.8} /> },
    { id: 'social', label: 'Social Accounts', icon: <Share2 className="w-[17px] h-[17px]" strokeWidth={1.8} /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-[17px] h-[17px]" strokeWidth={1.8} /> },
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
            transition={{ duration: prefersReducedMotion ? 0.1 : 0.36, ease: [0.22, 1, 0.36, 1] }}
            onClick={() => setMoreOpen(false)}
            className="fixed inset-0 z-40 md:hidden bg-black/45 backdrop-blur-sm flex items-end justify-center p-4 pb-24"
          >
            <motion.div
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.98 }}
              transition={{ duration: prefersReducedMotion ? 0.1 : 0.46, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm"
            >
              <LiquidGlassSurface
                material="liquid"
                enabled={glassEnabled}
                isLight={isLight}
                elevated
                className="p-2.5 space-y-1"
              >
                <div className="flex items-center justify-between px-3 py-1.5">
                  <span className="text-[12px] font-medium text-[var(--text-secondary)]">
                    More Tools
                  </span>
                  <button
                    type="button"
                    onClick={() => setMoreOpen(false)}
                    aria-label="Close drawer"
                    className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--control-bg-hover)] cursor-pointer"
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
                      className={`w-full min-h-[44px] px-3 py-2 rounded-[12px] flex items-center gap-3 text-[14px] transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--nav-active-bg)] text-[var(--text-primary)] font-medium'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--control-bg)] hover:text-[var(--text-primary)] font-normal'
                      }`}
                    >
                      <span className={active ? 'text-[var(--accent)]' : 'opacity-80'}>
                        {item.icon}
                      </span>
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
                    className="w-full min-h-[44px] px-3 py-2 rounded-[12px] flex items-center gap-3 text-[14px] font-normal text-[var(--text-secondary)] hover:bg-[var(--control-bg)] hover:text-[var(--text-primary)] transition-colors cursor-pointer border-t border-[var(--divider-subtle)] mt-1 pt-2.5"
                  >
                    <Download className="w-[17px] h-[17px] opacity-80" strokeWidth={1.8} />
                    <span>Install App</span>
                  </button>
                )}
              </LiquidGlassSurface>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Apple Liquid Glass Bottom Dock */}
      <div className="fixed bottom-0 left-0 right-0 z-40 md:hidden px-3 pt-1 pb-safe pointer-events-none">
        <div className="pointer-events-auto max-w-[390px] mx-auto">
          <LiquidGlassNavbar
            as="nav"
            aria-label="Primary Mobile Navigation"
            enabled={glassEnabled}
            elevated
            className="px-1.5 py-1.5 rounded-[22px]"
            style={{ borderRadius: '22px' }}
          >
            <div className="grid grid-cols-5 gap-0.5">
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
                    className={`min-h-[48px] flex flex-col items-center justify-center rounded-[16px] transition-colors duration-150 cursor-pointer ${
                      isActive
                        ? 'bg-[var(--nav-active-bg)] text-[var(--accent)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {item.icon}
                    <span
                      className={`text-[10px] mt-0.5 tracking-[-0.01em] truncate ${
                        isActive ? 'font-semibold' : 'font-medium'
                      }`}
                    >
                      {item.label}
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setMoreOpen((v) => !v)}
                aria-expanded={moreOpen}
                className={`min-h-[48px] flex flex-col items-center justify-center rounded-[16px] transition-colors duration-150 cursor-pointer ${
                  moreOpen || isSecondaryActive
                    ? 'bg-[var(--nav-active-bg)] text-[var(--accent)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <MoreHorizontal className="w-[18px] h-[18px]" strokeWidth={1.8} />
                <span
                  className={`text-[10px] mt-0.5 tracking-[-0.01em] ${
                    moreOpen || isSecondaryActive ? 'font-semibold' : 'font-medium'
                  }`}
                >
                  More
                </span>
              </button>
            </div>
          </LiquidGlassNavbar>
        </div>
      </div>
    </>
  );
};
