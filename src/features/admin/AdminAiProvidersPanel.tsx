import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Video,
} from 'lucide-react';
import type { AdminAiProviderStatus, ConcreteAiTitleProvider } from '../../types';
import {
  fetchAdminAiStatus,
  testAdminCloudflareAi,
  updateAdminAiModel,
} from '../../services/studioApi';
import { LiquidGlassSurface } from '../../components/LiquidGlassSurface';
import { LiquidGlassButton } from '../../components/LiquidGlassButton';
import { LiquidGlassInput, LiquidGlassSegmentedControl } from '../../components/LiquidGlassPrimitives';

interface AdminAiProvidersPanelProps {
  isLight: boolean;
  glassEnabled: boolean;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
}

export const AdminAiProvidersPanel: React.FC<AdminAiProvidersPanelProps> = ({
  isLight,
  glassEnabled,
  onNotice,
  onError,
}) => {
  const [statusData, setStatusData] = useState<AdminAiProviderStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isTesting, setIsTesting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [selectedModel, setSelectedModel] = useState('');
  const [defaultTitleProvider, setDefaultTitleProvider] =
    useState<ConcreteAiTitleProvider>('cloudflare');

  const loadStatus = useCallback(async () => {
    setIsLoading(true);
    const res = await fetchAdminAiStatus();
    setIsLoading(false);
    if (!res.success || !res.textProvider || !res.videoProvider) {
      onError(res.error || 'Could not load AI provider status.');
      return;
    }
    setStatusData({
      textProvider: res.textProvider,
      videoProvider: res.videoProvider,
      defaultTitleProvider: res.defaultTitleProvider,
    });
    setSelectedModel(res.textProvider.cloudflare.activeModel);
    if (res.defaultTitleProvider) {
      setDefaultTitleProvider(res.defaultTitleProvider);
    }
  }, [onError]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleTestConnection = async () => {
    setIsTesting(true);
    const modelArg = selectedModel.trim() || undefined;
    const res = await testAdminCloudflareAi(modelArg);
    setIsTesting(false);

    if (!res.success || !res.testResult) {
      onError(res.error || 'Could not run Cloudflare Workers AI connection test.');
      return;
    }

    if (res.textProvider) {
      setStatusData((prev) =>
        prev ? { ...prev, textProvider: res.textProvider! } : prev
      );
    }

    if (res.testResult.success) {
      onNotice(
        `Cloudflare Workers AI connected (${res.testResult.model}, ${res.testResult.latencyMs} ms).`
      );
    } else {
      onError(
        res.testResult.error || 'Cloudflare Workers AI connection test failed.'
      );
    }
  };

  const handleSaveModel = async () => {
    const trimmed = selectedModel.trim();
    if (!trimmed) {
      onError('Enter a valid Cloudflare model ID or reset to environment default.');
      return;
    }
    setIsSaving(true);
    const res = await updateAdminAiModel({ textModel: trimmed });
    setIsSaving(false);
    if (!res.success || !res.textProvider || !res.videoProvider) {
      onError(res.error || 'Could not save Cloudflare text model.');
      return;
    }
    setStatusData({
      textProvider: res.textProvider,
      videoProvider: res.videoProvider,
    });
    setSelectedModel(res.textProvider.cloudflare.activeModel);
    onNotice(`Updated text generation model to ${res.textProvider.cloudflare.activeModel}.`);
  };

  const handleResetToEnv = async () => {
    setIsSaving(true);
    const res = await updateAdminAiModel({ resetToEnv: true });
    setIsSaving(false);
    if (!res.success || !res.textProvider || !res.videoProvider) {
      onError(res.error || 'Could not reset Cloudflare text model.');
      return;
    }
    setStatusData({
      textProvider: res.textProvider,
      videoProvider: res.videoProvider,
    });
    setSelectedModel(res.textProvider.cloudflare.activeModel);
    setNoticeTextModelHelper(res.textProvider.cloudflare.activeModel, res.textProvider.cloudflare.modelSource);
  };

  function setNoticeTextModelHelper(activeModel: string, modelSource: string) {
    onNotice(
      `Reset text model to ${modelSource === 'env' ? 'environment variable' : 'built-in default'} (${activeModel}).`
    );
  }

  const handleDefaultTitleProviderChange = async (provider: ConcreteAiTitleProvider) => {
    setDefaultTitleProvider(provider);
    setIsSaving(true);
    const res = await updateAdminAiModel({ defaultTitleProvider: provider });
    setIsSaving(false);
    if (!res.success) {
      onError(res.error || 'Could not update default AI Title Studio provider.');
      return;
    }
    onNotice(`Updated global default Title Studio AI provider to ${provider}.`);
  };

  if (isLoading && !statusData) {
    return (
      <LiquidGlassSurface
        material="solid"
        enabled={glassEnabled}
        isLight={isLight}
        className="p-8 text-center text-[13px] text-[var(--text-secondary)]"
      >
        Loading AI provider configuration…
      </LiquidGlassSurface>
    );
  }

  const cf = statusData?.textProvider.cloudflare;
  const lastTest = statusData?.textProvider.lastTest;
  const video = statusData?.videoProvider;
  const sourceLabel =
    cf?.modelSource === 'admin'
      ? 'Admin Override'
      : cf?.modelSource === 'env'
      ? 'CLOUDFLARE_TEXT_MODEL Env'
      : 'Built-in Default';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* Cloudflare Workers AI — Centralized Text Generation */}
      <LiquidGlassSurface
        material="solid"
        enabled={glassEnabled}
        isLight={isLight}
        className="p-6 space-y-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-[12px] bg-[var(--control-bg)] border border-[var(--divider-subtle)] flex items-center justify-center shrink-0">
              <Sparkles className="w-4.5 h-4.5 text-[var(--text-primary)]" />
            </div>
            <div>
              <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
                Cloudflare Workers AI
              </h2>
              <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5">
                Centralized server-side provider for text generation & caption rewrites.
              </p>
            </div>
          </div>

          <span
            className={`text-[11.5px] font-medium px-2.5 py-1 rounded-[8px] shrink-0 ${
              cf?.configured
                ? 'bg-[var(--semantic-green-soft)] text-[var(--semantic-green)]'
                : 'bg-[var(--semantic-amber-soft,rgba(245,158,11,0.14))] text-[var(--semantic-amber)]'
            }`}
          >
            {cf?.configured ? 'Configured' : 'Missing Credentials'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 text-[12.5px]">
          <div className="p-3 rounded-[12px] bg-[var(--control-bg)] border border-[var(--divider-subtle)]">
            <p className="text-[11px] text-[var(--text-tertiary)]">Environment Credentials</p>
            <p className="font-medium text-[var(--text-primary)] mt-1">
              Account ID: {cf?.hasAccountId ? 'Set' : 'Missing'}
            </p>
            <p className="font-medium text-[var(--text-primary)]">
              API Token: {cf?.hasApiToken ? 'Set' : 'Missing'}
            </p>
          </div>
          <div className="p-3 rounded-[12px] bg-[var(--control-bg)] border border-[var(--divider-subtle)]">
            <p className="text-[11px] text-[var(--text-tertiary)]">Active Model Source</p>
            <p className="font-medium text-[var(--text-primary)] mt-1">{sourceLabel}</p>
            <p className="text-[11px] text-[var(--text-tertiary)] truncate mt-0.5">
              Secrets are never exposed to clients
            </p>
          </div>
        </div>

        {cf && cf.missingEnvVars.length > 0 && (
          <div className="rounded-[12px] bg-[var(--semantic-red-soft)] px-3.5 py-2.5 text-[12px] text-[var(--semantic-red)] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Add <span className="font-mono">{cf.missingEnvVars.join(', ')}</span> to your backend environment (Render) to enable text generation.
            </span>
          </div>
        )}

        {/* Model selection */}
        <div className="space-y-2.5">
          <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
            Text Generation Model ID
          </label>
          <LiquidGlassInput
            type="text"
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
            placeholder="@cf/meta/llama-3.3-70b-instruct-fp8-fast"
            isLight={isLight}
            liquidGlass={false}
            leadingIcon={<Cpu className="w-3.5 h-3.5" />}
          />

          <div className="space-y-1.5">
            {(cf?.supportedModels || []).map((m) => {
              const isSelected = selectedModel.trim() === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedModel(m.id)}
                  className={`w-full text-left px-3 py-2 rounded-[10px] border transition cursor-pointer ${
                    isSelected
                      ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
                      : 'border-[var(--divider-subtle)] bg-[var(--control-bg)] hover:bg-[var(--control-bg-hover)]'
                  }`}
                >
                  <p className="text-[12px] font-medium text-[var(--text-primary)]">
                    {m.label}
                  </p>
                  <p className="text-[11px] font-mono text-[var(--text-tertiary)] truncate">
                    {m.id}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Last Connection Test */}
        {lastTest && (
          <div
            className={`rounded-[12px] px-3.5 py-2.5 text-[12px] flex items-start gap-2 ${
              lastTest.success
                ? 'bg-[var(--semantic-green-soft)] text-[var(--semantic-green)]'
                : 'bg-[var(--semantic-red-soft)] text-[var(--semantic-red)]'
            }`}
          >
            {lastTest.success ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <div className="min-w-0">
              <p className="font-medium">
                {lastTest.success
                  ? `Last test passed (${lastTest.latencyMs} ms)`
                  : `Last test failed${lastTest.errorCode ? ` (${lastTest.errorCode})` : ''}`}
              </p>
              <p className="opacity-85 break-words mt-0.5">
                {lastTest.success
                  ? `Model: ${lastTest.model}`
                  : lastTest.error || 'Connection could not be established.'}
              </p>
            </div>
          </div>
        )}

        <div className="pt-2 border-t border-[var(--divider-subtle)] flex flex-wrap items-center gap-2">
          <LiquidGlassButton
            variant="accent"
            size="sm"
            isLight={isLight}
            liquidGlass={glassEnabled}
            disabled={isTesting}
            onClick={handleTestConnection}
            icon={<RefreshCw className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin' : ''}`} />}
          >
            {isTesting ? 'Testing…' : 'Test Connection'}
          </LiquidGlassButton>

          <LiquidGlassButton
            variant="secondary"
            size="sm"
            isLight={isLight}
            liquidGlass={glassEnabled}
            disabled={isSaving || !selectedModel.trim()}
            onClick={handleSaveModel}
            icon={<Save className="w-3.5 h-3.5" />}
          >
            Save Model
          </LiquidGlassButton>

          {cf?.modelSource === 'admin' && (
            <LiquidGlassButton
              variant="ghost"
              size="sm"
              isLight={isLight}
              liquidGlass={glassEnabled}
              disabled={isSaving}
              onClick={handleResetToEnv}
              icon={<RotateCcw className="w-3.5 h-3.5" />}
            >
              Reset to Env
            </LiquidGlassButton>
          )}
        </div>
      </LiquidGlassSurface>

      {/* Google Gemini — Video Understanding */}
      <LiquidGlassSurface
        material="solid"
        enabled={glassEnabled}
        isLight={isLight}
        className="p-6 space-y-5 flex flex-col justify-between"
      >
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-[12px] bg-[var(--control-bg)] border border-[var(--divider-subtle)] flex items-center justify-center shrink-0">
                <Video className="w-4.5 h-4.5 text-[var(--text-primary)]" />
              </div>
              <div>
                <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
                  Google Gemini (Video Analysis)
                </h2>
                <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5">
                  Dedicated to uploaded video inspection, summaries, and grounded titles.
                </p>
              </div>
            </div>

            <span className="text-[11.5px] font-medium px-2.5 py-1 rounded-[8px] shrink-0 bg-[var(--control-bg)] text-[var(--text-secondary)] border border-[var(--divider-subtle)]">
              Active (Per-User)
            </span>
          </div>

          <div className="p-3.5 rounded-[12px] bg-[var(--control-bg)] border border-[var(--divider-subtle)] space-y-1.5 text-[12.5px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--text-tertiary)]">Preferred Video Model</span>
              <span className="font-mono text-[12px] text-[var(--text-primary)]">
                {video?.preferredModel || 'gemini-4-hydrogen'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--text-tertiary)]">Credential Storage</span>
              <span className="text-[var(--text-primary)] font-medium">
                Encrypted per-user
              </span>
            </div>
          </div>

          <p className="text-[12.5px] text-[var(--text-secondary)] leading-relaxed">
            {video?.note ||
              'Uploaded videos stay on the Gemini Files API workflow and are never routed to text-only Cloudflare models.'}
          </p>
        </div>

        <div className="space-y-2.5 pt-3 border-t border-[var(--divider-subtle)]">
          <p className="text-[12px] font-medium text-[var(--text-secondary)]">
            Global Default AI Title Studio Provider (Auto fallback when user has no preference)
          </p>
          <div className="overflow-x-auto no-scrollbar">
            <LiquidGlassSegmentedControl<ConcreteAiTitleProvider>
              value={defaultTitleProvider}
              onChange={handleDefaultTitleProviderChange}
              isLight={isLight}
              liquidGlass={glassEnabled}
              options={[
                { id: 'cloudflare', label: 'Cloudflare' },
                { id: 'gemini', label: 'Gemini' },
                { id: 'openai', label: 'ChatGPT' },
                { id: 'deepseek', label: 'DeepSeek' },
              ]}
            />
          </div>
        </div>

        <div className="pt-4 border-t border-[var(--divider-subtle)] text-[12px] text-[var(--text-tertiary)]">
          Capability routing is centralized on the backend: <span className="text-[var(--text-primary)] font-medium">Text → Cloudflare Workers AI</span> · <span className="text-[var(--text-primary)] font-medium">Video → Gemini Files API</span>.
        </div>
      </LiquidGlassSurface>
    </div>
  );
};
