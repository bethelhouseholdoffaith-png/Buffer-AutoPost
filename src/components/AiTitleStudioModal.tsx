import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  KeyRound,
  RefreshCw,
  Sparkles,
  Tag,
} from 'lucide-react';
import {
  AiTitleProviderId,
  AiTitleStudioResponse,
  KeyStatus,
  PublicAiStatus,
} from '../types';
import { LiquidGlassButton } from './LiquidGlassButton';
import { LiquidGlassDialog, LiquidGlassInput } from './LiquidGlassPrimitives';
import { useAppearance } from '../context/AppearanceContext';
import { fetchAiStatus, generateSeoTitlesApi } from '../services/studioApi';

interface AiTitleStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectTitle: (title: string) => void;
  keyStatus: KeyStatus;
  defaultTopic?: string;
  defaultExistingTitle?: string;
  defaultChannelName?: string;
  defaultPlatform?: string;
  onOpenAiProviderSettings?: () => void;
}

const TONE_OPTIONS = [
  'Clear & Authoritative',
  'Practical / Tutorial',
  'High-Curiosity Editorial',
  'Concise & Direct',
  'Calm Documentary',
];

export const AiTitleStudioModal: React.FC<AiTitleStudioModalProps> = ({
  isOpen,
  onClose,
  onSelectTitle,
  keyStatus,
  defaultTopic = '',
  defaultExistingTitle = '',
  defaultChannelName = '',
  defaultPlatform = 'youtube',
  onOpenAiProviderSettings,
}) => {
  const { appearance, isLight } = useAppearance();
  const glassEnabled = appearance.enableLiquidGlass;

  const [aiStatus, setAiStatus] = useState<PublicAiStatus | null>(null);
  const [provider, setProvider] = useState<AiTitleProviderId>('auto');
  const [channelName, setChannelName] = useState(defaultChannelName);
  const [niche, setNiche] = useState('');
  const [targetAudience, setTargetAudience] = useState('');
  const [topic, setTopic] = useState(defaultTopic);
  const [videoDescription, setVideoDescription] = useState('');
  const [transcript, setTranscript] = useState('');
  const [keywords, setKeywords] = useState('');
  const [tone, setTone] = useState(TONE_OPTIONS[0]);
  const [existingTitle, setExistingTitle] = useState(defaultExistingTitle);

  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AiTitleStudioResponse | null>(null);
  const [selectedTitle, setSelectedTitle] = useState('');
  const [copiedTitle, setCopiedTitle] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setChannelName(defaultChannelName || '');
    setTopic(defaultTopic || defaultExistingTitle || '');
    setExistingTitle(defaultExistingTitle || '');
    setError(null);
    setResult(null);
    setSelectedTitle(defaultExistingTitle || '');

    fetchAiStatus()
      .then((res) => {
        if (res.success) {
          setAiStatus(res as PublicAiStatus);
          if (res.userPreferredTitleProvider) {
            setProvider(res.userPreferredTitleProvider);
          }
        }
      })
      .catch(() => {
        // non-blocking
      });
  }, [isOpen, defaultChannelName, defaultTopic, defaultExistingTitle]);

  const providerCards: Array<{
    id: AiTitleProviderId;
    label: string;
    subtitle: string;
    connected: boolean;
  }> = [
    {
      id: 'auto',
      label: 'Auto (Recommended)',
      subtitle:
        aiStatus?.defaultTitleProvider && aiStatus.defaultTitleProvider !== 'cloudflare'
          ? `Uses ${aiStatus.defaultTitleProvider}`
          : 'Cloudflare Workers AI',
      connected: aiStatus ? Boolean(aiStatus.textProvider?.available) : true,
    },
    {
      id: 'cloudflare',
      label: 'Cloudflare AI',
      subtitle: 'Server built-in',
      connected: aiStatus ? Boolean(aiStatus.titleProviders?.cloudflare.available) : true,
    },
    {
      id: 'gemini',
      label: 'Gemini',
      subtitle: keyStatus.hasGeminiKey ? 'Connected' : 'Add key in Settings',
      connected: Boolean(keyStatus.hasGeminiKey || aiStatus?.titleProviders?.gemini.available),
    },
    {
      id: 'openai',
      label: 'ChatGPT (OpenAI)',
      subtitle: keyStatus.hasOpenaiKey ? 'Connected' : 'Add key in Settings',
      connected: Boolean(keyStatus.hasOpenaiKey || aiStatus?.titleProviders?.openai.available),
    },
    {
      id: 'deepseek',
      label: 'DeepSeek',
      subtitle: keyStatus.hasDeepseekKey ? 'Connected' : 'Add key in Settings',
      connected: Boolean(keyStatus.hasDeepseekKey || aiStatus?.titleProviders?.deepseek.available),
    },
  ];

  const activeProviderCard = providerCards.find((p) => p.id === provider);
  const needsKeySetup =
    (provider === 'gemini' || provider === 'openai' || provider === 'deepseek') &&
    activeProviderCard &&
    !activeProviderCard.connected;

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim() || isGenerating) return;
    setIsGenerating(true);
    setError(null);

    try {
      const res = await generateSeoTitlesApi({
        provider,
        channelName: channelName.trim() || undefined,
        niche: niche.trim() || undefined,
        targetAudience: targetAudience.trim() || undefined,
        topic: topic.trim(),
        videoDescription: videoDescription.trim() || undefined,
        transcript: transcript.trim() || undefined,
        keywords: keywords.trim() || undefined,
        tone,
        existingTitle: existingTitle.trim() || undefined,
        platform: defaultPlatform,
      });

      if (!res.success || !res.recommendedTitle) {
        setError(res.error || 'Could not generate titles from the selected AI provider.');
        return;
      }

      const typed = res as AiTitleStudioResponse;
      setResult(typed);
      setSelectedTitle(typed.recommendedTitle);
    } catch {
      setError('Could not reach AI Title Studio backend.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTitle(text);
      window.setTimeout(() => setCopiedTitle(null), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <LiquidGlassDialog
      isOpen={isOpen}
      onClose={onClose}
      isLight={isLight}
      liquidGlass={glassEnabled}
      maxWidthClass="max-w-3xl"
      title="AI Title Studio"
      subtitle="Craft SEO-focused YouTube & video titles using your chosen AI provider."
    >
      <form onSubmit={handleGenerate} className="p-5 sm:p-6 space-y-5 max-h-[78vh] overflow-y-auto">
        {/* Provider Selector */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[12px] font-semibold text-[var(--text-primary)]">
              Which AI would you like to create your titles with?
            </span>
            {onOpenAiProviderSettings && (
              <button
                type="button"
                onClick={onOpenAiProviderSettings}
                className="text-[11.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer"
              >
                <KeyRound className="w-3 h-3" />
                <span>Manage AI Keys</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {providerCards.map((card) => {
              const active = provider === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => {
                    setProvider(card.id);
                    setError(null);
                  }}
                  className={`p-2.5 rounded-[12px] border text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
                      : 'border-[var(--divider-subtle)] bg-[var(--control-bg)] hover:bg-[var(--control-bg-hover)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[12px] font-semibold text-[var(--text-primary)] truncate">
                      {card.label}
                    </span>
                    {active && <Check className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />}
                  </div>
                  <p
                    className={`text-[10.5px] mt-0.5 truncate ${
                      card.connected ? 'text-[var(--semantic-green)]' : 'text-[var(--text-tertiary)]'
                    }`}
                  >
                    {card.subtitle}
                  </p>
                </button>
              );
            })}
          </div>

          {needsKeySetup && (
            <div className="p-3 rounded-[12px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] flex items-center justify-between gap-3 text-[12px]">
              <span className="text-[var(--text-secondary)]">
                {activeProviderCard?.label} is not connected yet. Connect your API key in Settings → AI Providers, or switch to Auto (Cloudflare).
              </span>
              {onOpenAiProviderSettings && (
                <LiquidGlassButton
                  size="sm"
                  variant="secondary"
                  isLight={isLight}
                  liquidGlass={glassEnabled}
                  onClick={onOpenAiProviderSettings}
                >
                  Connect Key
                </LiquidGlassButton>
              )}
            </div>
          )}
        </div>

        {/* Video Context Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1 sm:col-span-2">
            <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
              Video Topic / Summary *
            </label>
            <textarea
              required
              rows={2}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="What is the video about, and what key outcome does the viewer learn or experience?"
              className="w-full px-3.5 py-2.5 text-[13px] rounded-[12px] border border-[var(--control-border)] bg-[var(--control-bg)] text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:outline-none focus:border-[var(--accent-border)]"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
              Channel Name
            </label>
            <LiquidGlassInput
              type="text"
              value={channelName}
              onChange={(e) => setChannelName(e.target.value)}
              placeholder="e.g. Studio Craft"
              isLight={isLight}
              liquidGlass={glassEnabled}
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
              Channel Niche & Audience
            </label>
            <LiquidGlassInput
              type="text"
              value={niche}
              onChange={(e) => setNiche(e.target.value)}
              placeholder="e.g. Filmmaking, SaaS founders"
              isLight={isLight}
              liquidGlass={glassEnabled}
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
              Primary Keywords (comma separated)
            </label>
            <LiquidGlassInput
              type="text"
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              placeholder="e.g. youtube seo, video workflow"
              isLight={isLight}
              liquidGlass={glassEnabled}
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
              Title Tone
            </label>
            <select
              value={tone}
              onChange={(e) => setTone(e.target.value)}
              className="w-full px-3 py-2 text-[13px] rounded-[11px] border border-[var(--control-border)] bg-[var(--control-bg)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-border)]"
            >
              {TONE_OPTIONS.map((t) => (
                <option key={t} value={t} className="text-black">
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
              Target Audience (optional)
            </label>
            <LiquidGlassInput
              type="text"
              value={targetAudience}
              onChange={(e) => setTargetAudience(e.target.value)}
              placeholder="e.g. Intermediate video editors"
              isLight={isLight}
              liquidGlass={glassEnabled}
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
              Existing Draft Title (optional)
            </label>
            <LiquidGlassInput
              type="text"
              value={existingTitle}
              onChange={(e) => setExistingTitle(e.target.value)}
              placeholder="Current working title"
              isLight={isLight}
              liquidGlass={glassEnabled}
            />
          </div>

          <div className="space-y-1 sm:col-span-2">
            <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
              Video Description / Transcript Notes (optional)
            </label>
            <textarea
              rows={2}
              value={videoDescription || transcript}
              onChange={(e) => {
                setVideoDescription(e.target.value);
                setTranscript(e.target.value);
              }}
              placeholder="Paste any outline points, timestamps, or spoken key takeaways..."
              className="w-full px-3.5 py-2 text-[12.5px] rounded-[12px] border border-[var(--control-border)] bg-[var(--control-bg)] text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:outline-none focus:border-[var(--accent-border)]"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 flex-wrap">
          <p className="text-[11px] text-[var(--text-tertiary)]">
            Selected providers run directly without silent fallback so you always know which model authored the output.
          </p>
          <LiquidGlassButton
            type="submit"
            variant="accent"
            size="md"
            isLight={isLight}
            liquidGlass={glassEnabled}
            disabled={isGenerating || !topic.trim()}
            icon={
              isGenerating ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )
            }
          >
            {isGenerating ? 'Generating SEO Titles…' : 'Generate SEO Titles'}
          </LiquidGlassButton>
        </div>

        {error && (
          <div
            role="alert"
            className="p-3.5 rounded-[12px] border border-[var(--semantic-red)]/35 bg-[var(--semantic-red-soft)] flex items-start gap-2.5 text-[12.5px] text-[var(--semantic-red)]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Results */}
        {result && (
          <div className="space-y-4 pt-3 border-t border-[var(--divider-subtle)]">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-[12px] font-semibold text-[var(--text-primary)]">
                <span>Recommended Pick</span>
                <span className="text-[11px] font-mono text-[var(--text-tertiary)]">
                  · {result.provider} ({result.model})
                </span>
              </div>
              <span className="text-[11px] text-[var(--text-tertiary)] tabular-nums">
                {selectedTitle.length} chars selected
              </span>
            </div>

            {/* Recommended Hero Pick */}
            <div
              onClick={() => setSelectedTitle(result.recommendedTitle)}
              className={`p-3.5 rounded-[12px] border cursor-pointer transition-colors flex items-center justify-between gap-3 ${
                selectedTitle === result.recommendedTitle
                  ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
                  : 'border-[var(--divider-subtle)] bg-[var(--control-bg)]'
              }`}
            >
              <div className="min-w-0">
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                  Best Search + Click Balance
                </span>
                <p className="text-[14px] font-semibold text-[var(--text-primary)] mt-0.5">
                  {result.recommendedTitle}
                </p>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleCopy(result.recommendedTitle);
                }}
                aria-label="Copy recommended title"
                className="p-2 rounded-[9px] hover:bg-[var(--control-bg-hover)] text-[var(--text-secondary)] cursor-pointer shrink-0"
              >
                {copiedTitle === result.recommendedTitle ? (
                  <Check className="w-3.5 h-3.5 text-[var(--semantic-green)]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {/* All Title Options */}
            <div className="space-y-1.5">
              <p className="text-[11.5px] font-medium text-[var(--text-secondary)]">
                Title Variations ({result.titles.length}) — click to select or edit below
              </p>
              <div className="grid grid-cols-1 gap-1.5">
                {result.titles.map((t, i) => {
                  const isSel = selectedTitle === t;
                  return (
                    <div
                      key={`${i}-${t}`}
                      onClick={() => setSelectedTitle(t)}
                      className={`px-3 py-2 rounded-[10px] border flex items-center justify-between gap-2 text-[12.5px] cursor-pointer transition-colors ${
                        isSel
                          ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] font-semibold text-[var(--text-primary)]'
                          : 'border-[var(--divider-subtle)] bg-[var(--control-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span className="truncate">{t}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[10.5px] tabular-nums text-[var(--text-tertiary)]">
                          {t.length}c
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCopy(t);
                          }}
                          className="p-1 rounded hover:bg-[var(--control-bg-hover)] cursor-pointer"
                          aria-label="Copy title"
                        >
                          {copiedTitle === t ? (
                            <Check className="w-3 h-3 text-[var(--semantic-green)]" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* SEO Reasoning & Keywords */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-[12px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] space-y-1">
                <p className="text-[11px] font-semibold text-[var(--text-primary)]">SEO Reasoning</p>
                <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed">
                  {result.seoReasoning}
                </p>
              </div>

              <div className="p-3.5 rounded-[12px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] space-y-2">
                <p className="text-[11px] font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  <Tag className="w-3 h-3" />
                  <span>Target Keywords</span>
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {result.mainKeywords.map((kw, idx) => (
                    <span
                      key={idx}
                      className="text-[11px] px-2 py-0.5 rounded-md border border-[var(--divider-subtle)] bg-[var(--solid-bg)] text-[var(--text-secondary)]"
                    >
                      {kw}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Editable Final Pick */}
            <div className="space-y-1.5">
              <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
                Refine Selected Title
              </label>
              <LiquidGlassInput
                type="text"
                value={selectedTitle}
                onChange={(e) => setSelectedTitle(e.target.value)}
                isLight={isLight}
                liquidGlass={glassEnabled}
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--divider-subtle)]">
              <LiquidGlassButton
                variant="ghost"
                size="sm"
                isLight={isLight}
                liquidGlass={glassEnabled}
                onClick={onClose}
              >
                Cancel
              </LiquidGlassButton>
              <LiquidGlassButton
                variant="accent"
                size="md"
                isLight={isLight}
                liquidGlass={glassEnabled}
                disabled={!selectedTitle.trim()}
                onClick={() => {
                  onSelectTitle(selectedTitle.trim());
                  onClose();
                }}
              >
                Use Selected Title
              </LiquidGlassButton>
            </div>
          </div>
        )}
      </form>
    </LiquidGlassDialog>
  );
};
