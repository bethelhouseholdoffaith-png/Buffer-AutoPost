import React from 'react';
import { ArrowLeft, Home, BookOpen } from 'lucide-react';
import { BufferPlusLogo } from '../../components/BufferPlusLogo';
import { navigateToPath } from '../../utils/router';

interface NotFoundPageProps {
  path: string;
  isAuthenticated: boolean;
}

export const NotFoundPage: React.FC<NotFoundPageProps> = ({ path, isAuthenticated }) => {
  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center px-6 py-16 text-white bg-[#0A0B0E]">
      <div className="max-w-md w-full text-center space-y-6">
        <button
          type="button"
          onClick={() => navigateToPath('/')}
          className="inline-flex items-center gap-2.5 mx-auto cursor-pointer group"
          aria-label="BufferPlus home"
        >
          <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center transition-transform group-hover:scale-[1.03]">
            <BufferPlusLogo size={24} />
          </div>
          <span className="text-[16px] font-semibold tracking-[-0.02em] group-hover:opacity-90">
            BufferPlus
          </span>
        </button>

        <div className="space-y-2">
          <div className="text-[56px] font-semibold tracking-[-0.04em] leading-none tabular-nums text-white/90">
            404
          </div>
          <h1 className="text-[20px] font-semibold tracking-[-0.02em]">
            Page not found
          </h1>
          <p className="text-[13.5px] text-white/60 leading-relaxed">
            The route <span className="font-mono text-white/80 break-all">{path}</span> does not exist or may have moved.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => navigateToPath(isAuthenticated ? '/dashboard' : '/')}
            className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-[13.5px] font-semibold bg-white text-[#0A0B0E] hover:bg-white/90 transition-colors cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>{isAuthenticated ? 'Open Dashboard' : 'Go Home'}</span>
          </button>
          <button
            type="button"
            onClick={() => navigateToPath('/docs')}
            className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-[13.5px] font-medium border border-white/15 text-white/85 hover:bg-white/10 transition-colors cursor-pointer"
          >
            <BookOpen className="w-4 h-4" />
            <span>Documentation</span>
          </button>
          <button
            type="button"
            onClick={() => window.history.back()}
            className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-[13.5px] font-medium text-white/65 hover:text-white transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
        </div>
      </div>
    </div>
  );
};
