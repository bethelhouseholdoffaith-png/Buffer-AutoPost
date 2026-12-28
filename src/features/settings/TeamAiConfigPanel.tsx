import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Trash2 } from 'lucide-react';
import {
  fetchOrgAiConfig,
  removeOrgAiKey,
  saveOrgAiKey,
  updateOrgAiSettings,
} from '../../services/studioApi';
import { LiquidGlassButton } from '../../components/LiquidGlassButton';
import { LiquidGlassInput, LiquidGlassToggle } from '../../components/LiquidGlassPrimitives';

interface TeamAiConfigPanelProps {
  isLight: boolean;
  glassEnabled: boolean;
}

const TEAM_PROVIDERS: Array<{
  id: 'gemini' | 'openai' | 'deepseek';
  label: string;
  desc: string;
  placeholder: string;
}> = [
  {
    id: 'gemini',
    label: 'Team Google Gemini Key',
    desc: 'Shared key for video analysis & YouTube SEO titles when a member has no personal key.',
    placeholder: 'AIza…',
  },
  {
    id: 'openai',
    label: 'Team OpenAI Key',
    desc: 'Shared GPT-4o Mini key for title generation across the workspace.',
    placeholder: 'sk-…',
  },
  {
    id: 'deepseek',
    label: 'Team DeepSeek Key',
    desc: 'Shared DeepSeek Chat key for workspace SEO title drafting.',
    placeholder: 'sk-…',
  },
];

export const TeamAiConfigPanel: React.FC<TeamAiConfigPanelProps> = ({ isLight, glassEnabled }) => {
  const [canManage, setCanManage] = useState(false);
  const [defaultProvider, setDefaultProvider] = useState('auto');
  const [allowTeamKeys, setAllowTeamKeys] = useState(true);
  const [providers, setProviders] = useState<Record<string, { configured: boolean }>>({});
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetchOrgAiConfig();
    if (res.success) {
      setCanManage(Boolean(res.canManage));
      setDefaultProvider(res.defaultProvider || 'auto');
      setAllowTeamKeys(res.allowMemberUseTeamKeys !== false);
      setProviders(res.providers || {});
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSaveSettings = async (next: { defaultProvider?: string; allowMemberUseTeamKeys?: boolean }) => {
    setBusy('settings');
    setError(null);
    setNotice(null);
    const res = await updateOrgAiSettings(next);
    setBusy(null);
    if (!res.success) {
      setError(res.error || 'Could not update team AI defaults.');
      return;
    }
    setDefaultProvider(res.defaultProvider || defaultProvider);
    setAllowTeamKeys(res.allowMemberUseTeamKeys !== false);
    setNotice('Team AI settings saved.');
  };

  const handleSaveKey = async (provider: 'gemini' | 'openai' | 'deepseek') => {
    const val = (inputs[provider] || '').trim();
    if (!val) return;
    setBusy(provider);
    setError(null);
    setNotice(null);
    const res = await saveOrgAiKey(provider, val);
    setBusy(null);
    if (!res.success) {
      setError(res.error || `Could not verify ${provider} key.`);
      return;
    }
    setInputs((p) => ({ ...p, [provider]: '' }));
    setNotice(`Saved encrypted team ${provider} key.`);
    await load();
  };

  const handleRemoveKey = async (provider: 'gemini' | 'openai' | 'deepseek') => {
    setBusy(provider);
    setError(null);
    setNotice(null);
    const res = await removeOrgAiKey(provider);
    setBusy(null);
    if (!res.success) {
      setError(res.error || 'Could not remove team key.');
      return;
    }
    setConfirmRemove(null);
    setNotice(`Removed team ${provider} key.`);
    await load();
  };

  return (
    <div className="rounded-[16px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-[14px] font-semibold text-[var(--text-primary)]">
            Shared Team AI Configuration
          </h4>
          <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
            Cloudflare Workers AI handles default text generation server-side. Admins can optionally store encrypted shared keys for the team.
          </p>
        </div>
        {!canManage && (
          <span className="text-[11px] font-medium text-[var(--text-tertiary)]">
            Read-only (Admin/Owner required to edit)
          </span>
        )}
      </div>

      {error && (
        <div className="rounded-[10px] bg-[var(--semantic-red-soft)] px-3 py-2 text-[12px] text-[var(--semantic-red)] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="rounded-[10px] bg-[var(--semantic-green-soft)] px-3 py-2 text-[12px] text-[var(--semantic-green)] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        <div className="space-y-1">
          <label className="text-[12px] font-medium text-[var(--text-secondary)]">
            Team Default Title Provider
          </label>
          <select
            disabled={!canManage || busy === 'settings'}
            value={defaultProvider}
            onChange={(e) => handleSaveSettings({ defaultProvider: e.target.value })}
            className="w-full h-10 rounded-[10px] border border-[var(--divider-subtle)] bg-transparent px-3 text-[13px] text-[var(--text-primary)] disabled:opacity-60"
          >
            <option value="auto">Auto (Smart fallback)</option>
            <option value="cloudflare">Cloudflare Workers AI (Default)</option>
            <option value="gemini">Google Gemini</option>
            <option value="openai">OpenAI</option>
            <option value="deepseek">DeepSeek</option>
          </select>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-[10px] border border-[var(--divider-subtle)] px-3 py-2">
          <div className="min-w-0">
            <div className="text-[12.5px] font-medium text-[var(--text-primary)]">
              Allow shared key fallback
            </div>
            <div className="text-[11px] text-[var(--text-tertiary)]">
              Members without personal keys use team keys
            </div>
          </div>
          <LiquidGlassToggle
            checked={allowTeamKeys}
            disabled={!canManage || busy === 'settings'}
            onChange={(val) => handleSaveSettings({ allowMemberUseTeamKeys: val })}
            label="Allow shared key fallback"
          />
        </div>
      </div>

      <div className="space-y-2.5 pt-2 border-t border-[var(--divider-subtle)]">
        {TEAM_PROVIDERS.map((p) => {
          const isConfigured = Boolean(providers[p.id]?.configured);
          return (
            <div
              key={p.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[12px] border border-[var(--divider-subtle)] p-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-medium text-[var(--text-primary)]">
                    {p.label}
                  </span>
                  <span
                    className={`text-[11px] font-medium ${
                      isConfigured ? 'text-[var(--semantic-green)]' : 'text-[var(--text-tertiary)]'
                    }`}
                  >
                    {isConfigured ? 'Configured' : 'Not set'}
                  </span>
                </div>
                <p className="text-[11.5px] text-[var(--text-secondary)] mt-0.5">{p.desc}</p>
              </div>

              {canManage && (
                <div className="flex items-center gap-2 shrink-0">
                  <div className="w-40">
                    <LiquidGlassInput
                      type="password"
                      value={inputs[p.id] || ''}
                      onChange={(e) => setInputs((prev) => ({ ...prev, [p.id]: e.target.value }))}
                      placeholder={isConfigured ? 'Replace key…' : p.placeholder}
                      autoComplete="off"
                    />
                  </div>
                  <LiquidGlassButton
                    size="sm"
                    variant="secondary"
                    isLight={isLight}
                    liquidGlass={glassEnabled}
                    disabled={busy === p.id || !(inputs[p.id] || '').trim()}
                    onClick={() => handleSaveKey(p.id)}
                  >
                    {busy === p.id ? 'Saving…' : 'Save'}
                  </LiquidGlassButton>
                  {isConfigured && confirmRemove === p.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmRemove(null)}
                        className="px-2 py-1 rounded-[8px] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busy === p.id}
                        onClick={() => handleRemoveKey(p.id)}
                        className="px-2.5 py-1 rounded-[8px] text-[11px] font-semibold text-[var(--semantic-red)] bg-[var(--semantic-red-soft)] cursor-pointer"
                      >
                        Confirm
                      </button>
                    </div>
                  ) : isConfigured ? (
                    <button
                      type="button"
                      disabled={busy === p.id}
                      onClick={() => setConfirmRemove(p.id)}
                      aria-label={`Remove team ${p.id} key`}
                      className="w-8 h-8 rounded-[10px] flex items-center justify-center text-[var(--text-tertiary)] hover:text-[var(--semantic-red)] hover:bg-[var(--semantic-red-soft)] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  ) : null}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
