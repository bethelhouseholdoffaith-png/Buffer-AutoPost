import React from 'react';

interface LoadingSkeletonProps {
  className?: string;
}

export const LoadingSkeleton: React.FC<LoadingSkeletonProps> = ({ className = 'h-4 w-full' }) => (
  <div
    aria-hidden="true"
    className={`lg-skeleton rounded-[10px] ${className}`}
  />
);

export const IndeterminateProgressBar: React.FC<{
  label?: string;
  className?: string;
}> = ({ label, className = '' }) => (
  <div
    role="progressbar"
    aria-valuetext={label || 'In progress'}
    className={`relative h-1.5 w-full rounded-full overflow-hidden bg-[var(--control-bg-active)] ${className}`}
  >
    <div className="lg-indeterminate-bar absolute inset-y-0 left-0 w-2/5 rounded-full bg-[var(--accent)]" />
  </div>
);
