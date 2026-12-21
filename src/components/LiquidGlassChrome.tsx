import React from 'react';

export interface LiquidGlassSidebarProps extends React.HTMLAttributes<HTMLElement> {
  enabled?: boolean;
  className?: string;
  children: React.ReactNode;
}

/**
 * Translucent macOS Tahoe / Sequoia style sidebar chrome.
 * Uses the `translucent` material tier for calm layering beside the workspace.
 */
export const LiquidGlassSidebar: React.FC<LiquidGlassSidebarProps> = ({
  enabled = true,
  className = '',
  style,
  children,
  ...rest
}) => {
  return (
    <aside
      className={`${
        enabled ? 'translucent-surface' : 'solid-surface'
      } text-[var(--text-primary)] ${className}`}
      style={{
        borderRadius: 'var(--glass-radius, 22px)',
        ...style,
      }}
      {...rest}
    >
      {children}
    </aside>
  );
};

export interface LiquidGlassNavbarProps extends React.HTMLAttributes<HTMLElement> {
  as?: 'header' | 'nav' | 'div';
  enabled?: boolean;
  elevated?: boolean;
  className?: string;
  children: React.ReactNode;
}

/**
 * Floating Liquid Glass navigation bar / mobile dock / toolbar surface.
 * Uses the `liquid` material tier reserved for primary navigation chrome.
 */
export const LiquidGlassNavbar: React.FC<LiquidGlassNavbarProps> = ({
  as = 'nav',
  enabled = true,
  elevated = false,
  className = '',
  children,
  ...rest
}) => {
  const Tag = as;
  const materialClass = enabled
    ? `liquid-glass ${elevated ? 'liquid-glass-elevated' : ''}`
    : 'solid-surface';

  return (
    <Tag
      className={`${materialClass} text-[var(--text-primary)] ${className}`}
      {...(rest as React.HTMLAttributes<HTMLElement>)}
    >
      {children}
    </Tag>
  );
};
