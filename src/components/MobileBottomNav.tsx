import React, { useState } from 'react';
import {
  Home,
  Calendar,
  BarChart3,
  FolderOpen,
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
    { id: 'calendar', label: 'Calendar', icon: <Calendar className="w-[18px] h-[18px]" strokeWidth={1.8} /> },
    { id: 'analytics', label: 'Analytics', icon: <BarChart3 className="w-[18px] h-[18px]" strokeWidth={1.8} /> },
    { id: 'library', label: 'Library', icon: <FolderOpen className="w-[18px] h-[18px]" strokeWidth={1.8} /> },
  ];

  const secondaryTabs: { id: StudioTab; label: string; icon: React.ReactNode }[] = [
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
            transition={{ duration: prefersReducedMotion ? 0.08 : 0.18, ease: 'easeOut' }}
            onClick={() => setMoreOpen(false)}
            className="fixed inset-0 z-40 md:hidden bg-black/50 flex items-end justify-center p-4 pb-24"
          >
            <motion.div
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
              transition={{ duration: prefersReducedMotion ? 0.08 : 0.2, ease: [0.22, 1, 0.36, 1] }}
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
                    Navigation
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
                      className={`w-full min-h-[44px] px-3 py-2 rounded-[10px] flex items-center gap-3 text-[14px] transition-colors cursor-pointer ${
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
                    className="w-full min-h-[44px] px-3 py-2 rounded-[10px] flex items-center gap-3 text-[14px] font-normal text-[var(--text-secondary)] hover:bg-[var(--control-bg)] hover:text-[var(--text-primary)] transition-colors cursor-pointer border-t border-[var(--divider-subtle)] mt-1 pt-2.5"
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

      {/* Bottom Dock */}
      <div className="fixed bottom-0 left-0 right-0 z-40 md:hidden px-3 pt-1 pb-safe pointer-events-none">
        <div className="pointer-events-auto max-w-[400px] mx-auto">
          <LiquidGlassNavbar
            as="nav"
            aria-label="Primary Mobile Navigation"
            enabled={glassEnabled}
            elevated
            className="px-1.5 py-1.5 rounded-[18px]"
            style={{ borderRadius: '18px' }}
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
                    className={`min-h-[48px] flex flex-col items-center justify-center rounded-[12px] transition-colors duration-150 cursor-pointer ${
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
                className={`min-h-[48px] flex flex-col items-center justify-center rounded-[12px] transition-colors duration-150 cursor-pointer ${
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
