import React, { useEffect, useState } from 'react';
import { CheckCircle2, Send } from 'lucide-react';
import type { SuggestionCategory } from '../../types/platform';
import { submitSuggestionForm } from '../../services/studioApi';
import { WebsiteLayout } from './WebsiteLayout';
import { navigateToPath, toAppHref } from '../../utils/router';

interface SuggestionsPageProps {
  isAuthenticated: boolean;
  userDisplayName?: string;
  userEmail?: string;
  onNavigate?: (path: string) => void;
}

export const SuggestionsPage: React.FC<SuggestionsPageProps> = ({
  isAuthenticated,
  userDisplayName,
  userEmail,
  onNavigate,
}) => {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<SuggestionCategory>('feature');
  const [description, setDescription] = useState('');
  const [supportingInfo, setSupportingInfo] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const go = (path: string) => {
    if (onNavigate) onNavigate(path);
    else navigateToPath(path);
  };

  useEffect(() => {
    document.title = 'Suggestions — BufferPlus';
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) {
      metaDesc.setAttribute(
        'content',
        'Share feature requests, Buffer integration ideas, and workflow suggestions directly with BufferPlus.'
      );
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await submitSuggestionForm({
        title,
        category,
        description,
        supportingInfo,
        website: honeypot,
      });
      if (res.success) {
        const refText = res.id ? ` Saved under reference ${res.id.slice(0, 8)}.` : '';
        setFeedback({
          kind: 'ok',
          text: `${res.message || 'Thank you—your suggestion was received.'}${refText}`,
        });
        setTitle('');
        setDescription('');
        setSupportingInfo('');
      } else {
        setFeedback({
          kind: 'err',
          text: res.error || 'Could not submit your suggestion. Please check the fields and retry.',
        });
      }
    } catch {
      setFeedback({
        kind: 'err',
        text: 'Unable to reach the server right now. Please try again shortly.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <WebsiteLayout
      activePath="/suggestions"
      isAuthenticated={isAuthenticated}
      userDisplayName={userDisplayName}
      onNavigate={go}
    >
      <div className="max-w-4xl mx-auto space-y-8">
        <section className="frosted-glass rounded-[28px] border border-white/[0.12] p-6 sm:p-10 space-y-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/50">
            Product Feedback
          </p>
          <h1 className="text-3xl sm:text-4xl font-semibold text-white tracking-tight">
            Suggest a feature or improvement.
          </h1>
          <p className="text-sm sm:text-base text-white/70 leading-relaxed max-w-2xl">
            Every submission is validated on the server and saved directly to the BufferPlus suggestions intake table—never synthetic vote counts or placeholder threads.
          </p>
        </section>

        <form
          onSubmit={handleSubmit}
          className="frosted-glass rounded-3xl border border-white/[0.14] p-6 sm:p-9 space-y-5"
        >
          {/* Honeypot */}
          <div className="hidden" aria-hidden="true">
            <label>
              Website
              <input
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
              />
            </label>
          </div>

          {isAuthenticated && userEmail && (
            <p className="text-xs text-white/60">
              Submitting as signed-in account <span className="text-white font-medium">{userEmail}</span>.
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="sm:col-span-2 space-y-1.5 block">
              <span className="text-xs font-medium text-white/75">Suggestion Title</span>
              <input
                type="text"
                required
                minLength={4}
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Concise summary of the feature or workflow improvement"
                className="w-full rounded-xl bg-black/30 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder-white/35 focus:outline-none focus:border-white/50 transition-colors"
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-white/75">Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as SuggestionCategory)}
                className="w-full rounded-xl bg-black/40 border border-white/15 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-white/50 transition-colors"
              >
                <option value="feature">Core Feature</option>
                <option value="integration">Buffer / Social Integration</option>
                <option value="ai">AI & Video Analysis</option>
                <option value="mobile">Mobile & Android</option>
                <option value="ui">Design & Navigation</option>
                <option value="other">Other</option>
              </select>
            </label>
          </div>

          <label className="space-y-1.5 block">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-white/75">Description</span>
              <span className="text-white/45 font-mono tabular-nums">{description.length}/3000</span>
            </div>
            <textarea
              required
              rows={5}
              minLength={15}
              maxLength={3000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Explain the problem you are solving and how this improvement would help your workflow..."
              className="w-full rounded-xl bg-black/30 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder-white/35 focus:outline-none focus:border-white/50 transition-colors resize-y"
            />
          </label>

          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-white/75">
              Optional supporting details or workflow examples
            </span>
            <textarea
              rows={3}
              maxLength={1500}
              value={supportingInfo}
              onChange={(e) => setSupportingInfo(e.target.value)}
              placeholder="Optional links, target platforms, or edge cases..."
              className="w-full rounded-xl bg-black/30 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder-white/35 focus:outline-none focus:border-white/50 transition-colors resize-y"
            />
          </label>

          {feedback && (
            <div
              role="status"
              className={`rounded-xl px-4 py-3 text-sm flex items-center gap-2.5 border ${
                feedback.kind === 'ok'
                  ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
                  : 'bg-rose-500/15 border-rose-400/30 text-rose-200'
              }`}
            >
              {feedback.kind === 'ok' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
              <span>{feedback.text}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 rounded-2xl px-6 py-3 text-sm font-semibold bg-white text-[#0C0D10] hover:bg-white/90 active:scale-[0.98] transition-all disabled:opacity-60 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>{submitting ? 'Submitting...' : 'Submit Suggestion'}</span>
            </button>

            <a
              href={toAppHref('/roadmap')}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-medium text-white/65 hover:text-white cursor-pointer"
            >
              View current roadmap →
            </a>
          </div>
        </form>
      </div>
    </WebsiteLayout>
  );
};
