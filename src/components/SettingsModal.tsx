import React, { useState, useEffect } from 'react';
import {
  X,
  Check,
  Upload,
  Palette,
  Sliders,
  KeyRound,
  ShieldCheck,
  Trash2,
  User,
  Lock,
  MonitorSmartphone,
  LogOut,
  RefreshCw,
  Image as ImageIcon,
  RotateCcw,
  ArrowLeft,
  Sparkles,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import {
  AiTitleProviderId,
  AppearanceSettings,
  AuthUser,
  BufferChannel,
  BufferRateLimitInfo,
  ConcreteAiTitleProvider,
  KeyStatus,
  PublicAiStatus,
  SessionInfo,
  TypographyScale,
  WallpaperFit,
} from '../types';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { LiquidGlassButton } from './LiquidGlassButton';
import {
  LiquidGlassInput,
  LiquidGlassSegmentedControl,
  LiquidGlassSlider,
  LiquidGlassToggle,
} from './LiquidGlassPrimitives';
import { PlatformIcon } from './PlatformIcon';
import { BufferPlusLogo } from './BufferPlusLogo';
import { useAppearance } from '../context/AppearanceContext';
import { navigateToPath, toAppHref } from '../utils/router';
import { TeamConnectionsPanel } from '../features/settings/TeamConnectionsPanel';
import { TeamAiConfigPanel } from '../features/settings/TeamAiConfigPanel';
import { NotificationsPanel, UsagePanel } from '../features/settings/UsageAndNotificationsPanels';
import { AppAboutSection } from '../features/settings/AppAboutSection';
import {
  APPEARANCE_PRESETS,
  BUILTIN_WALLPAPERS,
  DEFAULT_APPEARANCE_SETTINGS,
  applyAppearancePreset,
  getBuiltinWallpaperPath,
  getContrastRatio,
  normalizePresetId,
  pickReadableForeground,
  toStudioTheme,
} from '../styles/appearanceTheme';
import {
  changeAccountPassword,
  connectDeepseekKey,
  connectGeminiKey,
  connectOpenaiKey,
  fetchAiStatus,
  getRuntimeInfo,
  listActiveSessions,
  removeSavedChannel,
  revokeActiveSession,
  saveAiProviderPreference,
  testAiProviderApi,
  updateAccountProfile,
} from '../services/studioApi';

export interface AppSettings {
  appName: string;
  appSubtitle: string;
  avatarUrl: string;
  theme: 'black' | 'charcoal' | 'light';
  liquidGlass: boolean;
}

export type SettingsModalSection =
  | 'themes'
  | 'ai-providers'
  | 'integrations'
  | 'usage'
  | 'notifications'
  | 'account'
  | 'studio'
  | 'about';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialSection?: SettingsModalSection;
  currentUser: AuthUser;
  onUserUpdated: (user: AuthUser) => void;
  onLogout: () => Promise<void>;
  settings: AppSettings;
  onSaveSettings: (settings: AppSettings) => void;
  keyStatus: KeyStatus;
  onKeyStatusUpdated?: (next: KeyStatus) => void;
  channels: BufferChannel[];
  onChannelsUpdated: (channels: BufferChannel[]) => void;
  rateLimit?: BufferRateLimitInfo;
  onOpenKeyOnboarding: () => void;
  onClearIntegrationKey: (target: 'buffer' | 'gemini' | 'openai' | 'deepseek') => Promise<void>;
  onRuntimeChanged?: () => void;
}

const ACCENT_SWATCHES = [
  '#E5E7EB',
  '#FFFFFF',
  '#18181B',
  '#52525B',
  '#0A84FF',
  '#10B981',
];

const PROVIDER_CARDS: Array<{
  id: ConcreteAiTitleProvider;
  label: string;
  badge: string;
  description: string;
  defaultModel: string;
  placeholder: string;
}> = [
  {
    id: 'cloudflare',
    label: 'Cloudflare Workers AI',
    badge: 'Server Default',
    description: 'Included server-side Llama text engine for SEO titles and caption rewrites.',
    defaultModel: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    placeholder: '',
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    badge: 'Video + SEO',
    description: 'Used for uploaded video frame inspection and YouTube SEO title synthesis.',
    defaultModel: 'gemini-2.5-flash',
    placeholder: 'AIza…',
  },
  {
    id: 'openai',
    label: 'OpenAI (ChatGPT)',
    badge: 'BYOK',
    description: 'Uses GPT-4o Mini with your encrypted OpenAI API key for title generation.',
    defaultModel: 'gpt-4o-mini',
    placeholder: 'sk-…',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    badge: 'BYOK',
    description: 'Uses DeepSeek Chat with your encrypted API key for title generation.',
    defaultModel: 'deepseek-chat',
    placeholder: 'sk-…',
  },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  initialSection,
  currentUser,
  onUserUpdated,
  onLogout,
  settings,
  onSaveSettings,
  keyStatus,
  onKeyStatusUpdated,
  channels,
  onChannelsUpdated,
  rateLimit = {},
  onOpenKeyOnboarding,
  onClearIntegrationKey,
  onRuntimeChanged,
}) => {
  const {
    savedAppearance,
    setPreviewAppearance,
    commitAppearance,
    uploadWallpaperFile,
    removeCustomWallpaper,
    isWallpaperSyncing,
  } = useAppearance();

  const [activeTab, setActiveTab] = useState<SettingsModalSection>(initialSection || 'themes');
  const [themeSubpage, setThemeSubpage] = useState<'overview' | 'custom'>('overview');

  // Studio Profile
  const [appName, setAppName] = useState('BufferPlus');
  const [appSubtitle, setAppSubtitle] = useState('Giving Buffer the tools it needs');
  const [avatarUrl, setAvatarUrl] = useState('');

  // Live Appearance Studio Draft
  const [draftAppearance, setDraftAppearance] = useState<AppearanceSettings>(savedAppearance);
  const [savingAppearance, setSavingAppearance] = useState(false);
  const [uploadingWallpaper, setUploadingWallpaper] = useState(false);
  const [wallpaperNotice, setWallpaperNotice] = useState<string | null>(null);
  const [wallpaperError, setWallpaperError] = useState<string | null>(null);

  // Account profile
  const [displayName, setDisplayName] = useState(currentUser.displayName);
  const [email, setEmail] = useState(currentUser.email);
  const [emailConfirmPassword, setEmailConfirmPassword] = useState('');
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  // Password change
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordMsg, setPasswordMsg] = useState<string | null>(null);
  const [passwordErr, setPasswordErr] = useState<string | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);

  // Sessions
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);

  // Integrations
  const [clearingTarget, setClearingTarget] = useState<
    'buffer' | 'gemini' | 'openai' | 'deepseek' | null
  >(null);
  const [removingChannelId, setRemovingChannelId] = useState<string | null>(null);

  // Multi-provider AI state
  const [aiStatus, setAiStatus] = useState<Partial<PublicAiStatus> | null>(null);
  const [preferredProvider, setPreferredProvider] = useState<AiTitleProviderId>('auto');
  const [savingPreference, setSavingPreference] = useState(false);
  const [providerInputs, setProviderInputs] = useState<Record<'gemini' | 'openai' | 'deepseek', string>>({
    gemini: '',
    openai: '',
    deepseek: '',
  });
  const [editingProviderKey, setEditingProviderKey] = useState<'gemini' | 'openai' | 'deepseek' | null>(null);
  const [confirmRemoveTarget, setConfirmRemoveTarget] = useState<
    'buffer' | 'gemini' | 'openai' | 'deepseek' | null
  >(null);
  const [providerBusy, setProviderBusy] = useState<ConcreteAiTitleProvider | null>(null);
  const [providerFeedback, setProviderFeedback] = useState<
    Partial<Record<ConcreteAiTitleProvider, { ok: boolean; message: string }>>
  >({});

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialSection || 'themes');
      setThemeSubpage('overview');

      setAppName('BufferPlus');
      setAppSubtitle('Giving Buffer the tools it needs');
      setAvatarUrl('');
      setDraftAppearance({
        ...savedAppearance,
        preset: normalizePresetId(savedAppearance.preset),
      });
      setWallpaperNotice(null);
      setWallpaperError(null);

      setDisplayName(currentUser.displayName);
      setEmail(currentUser.email);
      setEmailConfirmPassword('');
      setProfileMsg(null);
      setProfileErr(null);

      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPasswordMsg(null);
      setPasswordErr(null);

      setEditingProviderKey(null);
      setConfirmRemoveTarget(null);
      setProviderInputs({ gemini: '', openai: '', deepseek: '' });
      setProviderFeedback({});

      setLoadingSessions(true);
      listActiveSessions()
        .then((res) => {
          if (res.success) setSessions(res.sessions);
        })
        .finally(() => setLoadingSessions(false));

      fetchAiStatus().then((res) => {
        if (res.success) {
          setAiStatus(res);
          setPreferredProvider(res.userPreferredTitleProvider || 'auto');
        }
      });
    } else {
      setPreviewAppearance(null);
    }
  }, [isOpen, initialSection, settings, currentUser, savedAppearance, setPreviewAppearance]);

  useEffect(() => {
    if (isOpen) {
      setPreviewAppearance(draftAppearance);
    }
  }, [isOpen, draftAppearance, setPreviewAppearance]);

  if (!isOpen) return null;

  const isLight = draftAppearance.appearanceMode === 'light';
  const glassEnabled = draftAppearance.enableLiquidGlass;
  const emailChanged = email.trim().toLowerCase() !== currentUser.email.toLowerCase();
  const normalizedPreset = normalizePresetId(draftAppearance.preset);

  const surfaceRefColor =
    draftAppearance.customSurfaceColor ||
    (draftAppearance.appearanceMode === 'light'
      ? '#FFFFFF'
      : draftAppearance.appearanceMode === 'black'
      ? '#0D0E11'
      : '#16181D');
  const accentColor = draftAppearance.accentColor || (isLight ? '#18181B' : '#E5E7EB');
  const accentContrast = getContrastRatio(accentColor, surfaceRefColor);
  const contrastReadable = accentContrast >= 4.5;

  const updateGlassSlider = (
    key: 'glassIntensity' | 'blur' | 'transparency' | 'borderIntensity' | 'cornerRoundness' | 'animationIntensity' | 'shadowIntensity',
    val: number
  ) => {
    setDraftAppearance((prev) => ({
      ...prev,
      preset: 'custom',
      [key]: val,
    }));
  };

  const updateWallpaperProp = <K extends keyof AppearanceSettings['wallpaper']>(
    key: K,
    val: AppearanceSettings['wallpaper'][K]
  ) => {
    setDraftAppearance((prev) => ({
      ...prev,
      wallpaper: {
        ...prev.wallpaper,
        [key]: val,
      },
    }));
  };

  const handleCloseDiscardPreview = () => {
    setPreviewAppearance(null);
    onClose();
  };

  const handleSaveAppearance = async () => {
    setSavingAppearance(true);
    try {
      await commitAppearance(draftAppearance);
      onSaveSettings({
        appName: 'BufferPlus',
        appSubtitle: 'Giving Buffer the tools it needs',
        avatarUrl: '',
        theme: toStudioTheme(draftAppearance.appearanceMode),
        liquidGlass: draftAppearance.enableLiquidGlass,
      });
      onClose();
    } finally {
      setSavingAppearance(false);
    }
  };

  const handleCustomWallpaperSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setWallpaperError(null);
    setWallpaperNotice('Resizing and saving wallpaper to your cloud studio…');
    setUploadingWallpaper(true);
    const res = await uploadWallpaperFile(file);
    setUploadingWallpaper(false);
    if (!res.success || !res.appearance) {
      setWallpaperNotice(null);
      setWallpaperError(res.error || 'Could not upload wallpaper.');
      return;
    }
    setDraftAppearance((prev) => ({
      ...prev,
      wallpaper: res.appearance!.wallpaper,
    }));
    setWallpaperNotice('Custom wallpaper saved to Turso and cached locally.');
  };

  const handleRestoreBuiltinWallpaper = async () => {
    setWallpaperError(null);
    setUploadingWallpaper(true);
    const res = await removeCustomWallpaper();
    setUploadingWallpaper(false);
    if (!res.success) {
      setWallpaperError(res.error || 'Could not remove custom wallpaper.');
      return;
    }
    setDraftAppearance((prev) => ({
      ...prev,
      wallpaper: {
        ...prev.wallpaper,
        sourceType: 'builtin',
        customVersion: null,
        customMimeType: null,
        customSizeBytes: null,
      },
    }));
    setWallpaperNotice('Restored built-in wallpaper.');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      const reader = new FileReader();
      reader.onloadend = () => {
        setAvatarUrl(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSaveStudio = () => {
    onSaveSettings({
      appName: 'BufferPlus',
      appSubtitle: 'Giving Buffer the tools it needs',
      avatarUrl: '',
      theme: toStudioTheme(draftAppearance.appearanceMode),
      liquidGlass: draftAppearance.enableLiquidGlass,
    });
    onClose();
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    setProfileErr(null);
    setSavingProfile(true);
    const res = await updateAccountProfile({
      displayName: displayName.trim(),
      email: email.trim(),
      currentPassword: emailChanged ? emailConfirmPassword : undefined,
    });
    setSavingProfile(false);
    if (!res.success || !res.user) {
      setProfileErr(res.error || 'Could not update profile.');
      return;
    }
    setEmailConfirmPassword('');
    setProfileMsg('Account profile saved to cloud.');
    onUserUpdated(res.user);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMsg(null);
    setPasswordErr(null);
    if (newPassword !== confirmNewPassword) {
      setPasswordErr('New passwords do not match.');
      return;
    }
    setSavingPassword(true);
    const res = await changeAccountPassword(currentPassword, newPassword);
    setSavingPassword(false);
    if (!res.success) {
      setPasswordErr(res.error || 'Could not update password.');
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    setPasswordMsg('Password updated. Other device sessions have been signed out.');
    const sessRes = await listActiveSessions();
    if (sessRes.success) setSessions(sessRes.sessions);
  };

  const handleRevokeSession = async (session: SessionInfo) => {
    const res = await revokeActiveSession(session.id);
    if (res.success) {
      if (session.isCurrent) {
        handleCloseDiscardPreview();
        await onLogout();
      } else {
        setSessions((prev) => prev.filter((s) => s.id !== session.id));
      }
    }
  };

  const handleClear = async (target: 'buffer' | 'gemini' | 'openai' | 'deepseek') => {
    setClearingTarget(target);
    await onClearIntegrationKey(target);
    setClearingTarget(null);
    setConfirmRemoveTarget(null);
    if (target !== 'buffer') {
      setProviderFeedback((prev) => ({
        ...prev,
        [target]: { ok: true, message: 'API key removed from encrypted vault.' },
      }));
    }
  };

  const handleRemoveChannel = async (channelId: string) => {
    setRemovingChannelId(channelId);
    const res = await removeSavedChannel(channelId);
    setRemovingChannelId(null);
    if (res.success && res.channels) {
      onChannelsUpdated(res.channels);
    }
  };

  const handlePreferenceChange = async (nextPref: AiTitleProviderId) => {
    setPreferredProvider(nextPref);
    setSavingPreference(true);
    await saveAiProviderPreference(nextPref);
    setSavingPreference(false);
  };

  const handleConnectTitleProvider = async (provider: 'gemini' | 'openai' | 'deepseek') => {
    const rawKey = providerInputs[provider].trim();
    if (!rawKey) {
      setProviderFeedback((prev) => ({
        ...prev,
        [provider]: { ok: false, message: 'Enter an API key first.' },
      }));
      return;
    }

    setProviderBusy(provider);
    setProviderFeedback((prev) => ({ ...prev, [provider]: undefined }));

    const res =
      provider === 'gemini'
        ? await connectGeminiKey(rawKey)
        : provider === 'openai'
        ? await connectOpenaiKey(rawKey)
        : await connectDeepseekKey(rawKey);

    setProviderBusy(null);

    if (!res.success) {
      setProviderFeedback((prev) => ({
        ...prev,
        [provider]: { ok: false, message: res.error || 'Could not validate API key.' },
      }));
      return;
    }

    const updatedStatus: KeyStatus = {
      ...keyStatus,
      hasGeminiKey: provider === 'gemini' ? true : keyStatus.hasGeminiKey,
      hasOpenaiKey: provider === 'openai' ? true : keyStatus.hasOpenaiKey,
      hasDeepseekKey: provider === 'deepseek' ? true : keyStatus.hasDeepseekKey,
      geminiKeyMask: provider === 'gemini' ? (res.maskedKey ?? keyStatus.geminiKeyMask) : keyStatus.geminiKeyMask,
      openaiKeyMask: provider === 'openai' ? (res.maskedKey ?? keyStatus.openaiKeyMask) : keyStatus.openaiKeyMask,
      deepseekKeyMask: provider === 'deepseek' ? (res.maskedKey ?? keyStatus.deepseekKeyMask) : keyStatus.deepseekKeyMask,
    };
    onKeyStatusUpdated?.(updatedStatus);
    setProviderInputs((prev) => ({ ...prev, [provider]: '' }));
    setEditingProviderKey(null);
    setConfirmRemoveTarget(null);
    setProviderFeedback((prev) => ({
      ...prev,
      [provider]: {
        ok: true,
        message: `Verified and encrypted (${res.model || 'active'}).`,
      },
    }));
  };

  const handleTestProvider = async (provider: ConcreteAiTitleProvider) => {
    setProviderBusy(provider);
    const pendingKey =
      provider !== 'cloudflare' && editingProviderKey === provider
        ? providerInputs[provider].trim()
        : undefined;
    const res = await testAiProviderApi({
      provider,
      apiKey: pendingKey || undefined,
    });
    setProviderBusy(null);

    if (res.success) {
      setProviderFeedback((prev) => ({
        ...prev,
        [provider]: {
          ok: true,
          message: `Connected (${res.model || 'verified'}${res.latencyMs ? `, ${res.latencyMs} ms` : ''}).`,
        },
      }));
    } else {
      setProviderFeedback((prev) => ({
        ...prev,
        [provider]: {
          ok: false,
          message: res.error || 'Connection test failed.',
        },
      }));
    }
  };

  const isProviderConnected = (id: ConcreteAiTitleProvider): boolean => {
    if (id === 'cloudflare') return Boolean(aiStatus?.titleProviders?.cloudflare?.available ?? true);
    if (id === 'gemini') return Boolean(keyStatus.hasGeminiKey);
    if (id === 'openai') return Boolean(keyStatus.hasOpenaiKey);
    return Boolean(keyStatus.hasDeepseekKey);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Workspace Settings"
      className="fixed inset-0 z-50 overflow-y-auto bg-black/55 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 select-none"
    >
      <div className="w-full max-w-2xl">
        <LiquidGlassSurface
          material="frosted"
          enabled={glassEnabled}
          isLight={isLight}
          elevated
          className="overflow-hidden"
        >
          {/* Header */}
          <div className="px-6 py-4 border-b border-[var(--divider-subtle)] flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Sliders className="w-4 h-4 text-[var(--text-secondary)]" strokeWidth={1.8} />
              <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                Settings
              </h2>
            </div>
            <button
              type="button"
              onClick={handleCloseDiscardPreview}
              aria-label="Close settings"
              className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--control-bg-hover)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Section Tabs */}
          <div className="px-6 py-2.5 border-b border-[var(--divider-subtle)] overflow-x-auto no-scrollbar">
            <LiquidGlassSegmentedControl<SettingsModalSection>
              value={activeTab}
              onChange={(tab) => {
                setActiveTab(tab);
                if (tab !== 'themes') setThemeSubpage('overview');
              }}
              isLight={isLight}
              liquidGlass={glassEnabled}
              options={[
                { id: 'account', label: 'Account' },
                { id: 'integrations', label: 'API Connections' },
                { id: 'ai-providers', label: 'AI Providers' },
                { id: 'usage', label: 'Usage' },
                { id: 'themes', label: 'Appearance' },
                { id: 'notifications', label: 'Notifications' },
                { id: 'studio', label: 'Studio' },
                { id: 'about', label: 'About' },
              ]}
            />
          </div>

          {/* Body */}
          <div className="p-6 space-y-6 max-h-[68vh] overflow-y-auto">
            {/* TAB 1: THEMES & CUSTOM SUBPAGE */}
            {activeTab === 'themes' && themeSubpage === 'overview' && (
              <div className="space-y-6">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--text-primary)]">
                    <Palette className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                    <span>Studio Theme</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <LiquidGlassButton
                      variant="ghost"
                      size="sm"
                      isLight={isLight}
                      liquidGlass={glassEnabled}
                      icon={<RotateCcw className="w-3.5 h-3.5" />}
                      onClick={() => setDraftAppearance(DEFAULT_APPEARANCE_SETTINGS)}
                    >
                      Reset to Frosted
                    </LiquidGlassButton>
                    <LiquidGlassButton
                      variant="secondary"
                      size="sm"
                      isLight={isLight}
                      liquidGlass={glassEnabled}
                      onClick={() => {
                        setDraftAppearance((prev) => ({ ...prev, preset: 'custom' }));
                        setThemeSubpage('custom');
                      }}
                    >
                      Customize
                    </LiquidGlassButton>
                  </div>
                </div>

                {/* 4 Clean Theme Cards: Frosted, Monochrome, Midnight, Custom */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {APPEARANCE_PRESETS.map((preset) => {
                    const active = normalizedPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          setDraftAppearance((prev) => applyAppearancePreset(prev, preset.id))
                        }
                        className={`p-4 rounded-[14px] border text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                            : 'border-[var(--divider-subtle)] bg-[var(--control-bg)] hover:bg-[var(--control-bg-hover)] text-[var(--text-primary)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13.5px] font-semibold">{preset.label}</span>
                          {active && <Check className="w-3.5 h-3.5 text-[var(--text-primary)] shrink-0" />}
                        </div>
                        <p className="text-[11.5px] text-[var(--text-secondary)] mt-1 leading-snug">
                          {preset.description}
                        </p>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => {
                      setDraftAppearance((prev) => ({ ...prev, preset: 'custom' }));
                      setThemeSubpage('custom');
                    }}
                    className={`p-4 rounded-[14px] border text-left transition-colors cursor-pointer ${
                      normalizedPreset === 'custom'
                        ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                        : 'border-[var(--divider-subtle)] bg-[var(--control-bg)] hover:bg-[var(--control-bg-hover)] text-[var(--text-primary)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13.5px] font-semibold">Custom</span>
                      {normalizedPreset === 'custom' ? (
                        <Check className="w-3.5 h-3.5 text-[var(--text-primary)] shrink-0" />
                      ) : (
                        <Sliders className="w-3.5 h-3.5 text-[var(--text-tertiary)] shrink-0" />
                      )}
                    </div>
                    <p className="text-[11.5px] text-[var(--text-secondary)] mt-1 leading-snug">
                      Fine-tune polarity, custom background and accent colors, typography scale, glass blur, and wallpaper.
                    </p>
                  </button>
                </div>

                {/* Live Surface Preview */}
                <div className="grid grid-cols-2 gap-3">
                  <LiquidGlassSurface
                    material="frosted"
                    enabled={glassEnabled}
                    isLight={isLight}
                    className="p-3.5"
                    style={{ borderRadius: '14px' }}
                  >
                    <p className="text-[12px] font-medium text-[var(--text-primary)]">Frosted Panel</p>
                    <p className="text-[11px] text-[var(--text-tertiary)] mt-0.5">
                      Navigation & dialogs
                    </p>
                  </LiquidGlassSurface>
                  <LiquidGlassSurface
                    material="solid"
                    enabled={glassEnabled}
                    isLight={isLight}
                    className="p-3.5"
                    style={{ borderRadius: '14px' }}
                  >
                    <p className="text-[12px] font-medium text-[var(--text-primary)]">Solid Card</p>
                    <p className="text-[11px] text-[var(--text-tertiary)] mt-0.5">
                      Tables & primary workspace
                    </p>
                  </LiquidGlassSurface>
                </div>

                {/* Quick Wallpaper Gallery */}
                <div className="space-y-2.5 pt-2 border-t border-[var(--divider-subtle)]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[var(--text-primary)]">
                      <ImageIcon className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                      <span>Background Wallpaper</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftAppearance((prev) => ({ ...prev, preset: 'custom' }));
                        setThemeSubpage('custom');
                      }}
                      className="text-[11.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      Upload & Framing →
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {BUILTIN_WALLPAPERS.map((wp) => {
                      const active =
                        draftAppearance.wallpaper.sourceType === 'builtin' &&
                        draftAppearance.wallpaper.builtinId === wp.id;
                      return (
                        <button
                          key={wp.id}
                          type="button"
                          onClick={() =>
                            setDraftAppearance((prev) => ({
                              ...prev,
                              wallpaper: {
                                ...prev.wallpaper,
                                sourceType: 'builtin',
                                builtinId: wp.id,
                              },
                            }))
                          }
                          className={`relative rounded-[12px] overflow-hidden border aspect-[16/10] cursor-pointer transition ${
                            active
                              ? 'ring-2 ring-[var(--accent)] border-transparent'
                              : 'border-[var(--divider-subtle)] opacity-85 hover:opacity-100'
                          }`}
                        >
                          <img
                            src={getBuiltinWallpaperPath(wp.id)}
                            alt={wp.label}
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent flex items-end p-2">
                            <span className="text-[10px] font-semibold text-white truncate">
                              {wp.label}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* CUSTOM THEME SUBPAGE */}
            {activeTab === 'themes' && themeSubpage === 'custom' && (
              <div className="space-y-6">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setThemeSubpage('overview')}
                    className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to Themes</span>
                  </button>

                  <LiquidGlassButton
                    variant="ghost"
                    size="sm"
                    isLight={isLight}
                    liquidGlass={glassEnabled}
                    icon={<RotateCcw className="w-3.5 h-3.5" />}
                    onClick={() => setDraftAppearance(DEFAULT_APPEARANCE_SETTINGS)}
                  >
                    Reset to Defaults
                  </LiquidGlassButton>
                </div>

                {/* Live Mini Preview */}
                <div className="grid grid-cols-2 gap-3">
                  <LiquidGlassSurface
                    material="frosted"
                    enabled={glassEnabled}
                    isLight={isLight}
                    className="p-3.5 flex items-center justify-between gap-2"
                    style={{ borderRadius: `${draftAppearance.cornerRoundness}px` }}
                  >
                    <div>
                      <p className="text-[12px] font-semibold text-[var(--text-primary)]">Frosted Preview</p>
                      <p className="text-[11px] text-[var(--text-tertiary)]">
                        {draftAppearance.blur}px blur
                      </p>
                    </div>
                    <span
                      className="px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0"
                      style={{
                        backgroundColor: accentColor,
                        color: pickReadableForeground(accentColor),
                      }}
                    >
                      Accent
                    </span>
                  </LiquidGlassSurface>

                  <LiquidGlassSurface
                    material="solid"
                    enabled={glassEnabled}
                    isLight={isLight}
                    className="p-3.5"
                    style={{ borderRadius: `${draftAppearance.cornerRoundness}px` }}
                  >
                    <p className="text-[12px] font-semibold text-[var(--text-primary)]">Contrast Check</p>
                    <p
                      className={`text-[11px] mt-0.5 tabular-nums ${
                        contrastReadable ? 'text-[var(--semantic-green)]' : 'text-[var(--semantic-amber)]'
                      }`}
                    >
                      {accentContrast.toFixed(1)}:1 ratio{' '}
                      {contrastReadable ? '(WCAG AA pass)' : '(auto-adjusted on dark surfaces)'}
                    </p>
                  </LiquidGlassSurface>
                </div>

                {/* Polarity & Typography Scale */}
                <div className="space-y-3 pt-3 border-t border-[var(--divider-subtle)]">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                      Color Polarity
                    </span>
                    <LiquidGlassSegmentedControl<'dark' | 'black' | 'light'>
                      value={draftAppearance.appearanceMode}
                      onChange={(mode) =>
                        setDraftAppearance((prev) => ({
                          ...prev,
                          preset: 'custom',
                          appearanceMode: mode,
                        }))
                      }
                      isLight={isLight}
                      liquidGlass={glassEnabled}
                      options={[
                        { id: 'dark', label: 'Dark' },
                        { id: 'black', label: 'Black' },
                        { id: 'light', label: 'Light' },
                      ]}
                    />
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                      Typography Scale
                    </span>
                    <LiquidGlassSegmentedControl<TypographyScale>
                      value={draftAppearance.typographyScale || 'default'}
                      onChange={(scale) =>
                        setDraftAppearance((prev) => ({
                          ...prev,
                          preset: 'custom',
                          typographyScale: scale,
                        }))
                      }
                      isLight={isLight}
                      liquidGlass={glassEnabled}
                      options={[
                        { id: 'compact', label: 'Compact' },
                        { id: 'default', label: 'Default' },
                        { id: 'comfortable', label: 'Comfortable' },
                      ]}
                    />
                  </div>
                </div>

                {/* Custom Accent & Surfaces */}
                <div className="space-y-3 pt-3 border-t border-[var(--divider-subtle)]">
                  <span className="text-[12.5px] font-semibold text-[var(--text-primary)] block">
                    Accent & Surface Palette
                  </span>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-[10px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] text-[11.5px] cursor-pointer">
                      <input
                        type="color"
                        value={accentColor}
                        onChange={(e) =>
                          setDraftAppearance((prev) => ({
                            ...prev,
                            preset: 'custom',
                            accentColor: e.target.value,
                          }))
                        }
                        className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer"
                      />
                      <span className="font-mono text-[11px] uppercase">{accentColor}</span>
                    </label>

                    {ACCENT_SWATCHES.map((swatch) => (
                      <button
                        key={swatch}
                        type="button"
                        aria-label={`Use accent ${swatch}`}
                        onClick={() =>
                          setDraftAppearance((prev) => ({
                            ...prev,
                            preset: 'custom',
                            accentColor: swatch,
                          }))
                        }
                        className={`w-7 h-7 rounded-full border transition cursor-pointer ${
                          accentColor.toLowerCase() === swatch.toLowerCase()
                            ? 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-black/20 border-transparent'
                            : 'border-[var(--divider-subtle)]'
                        }`}
                        style={{ backgroundColor: swatch }}
                      />
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                    {[
                      { key: 'customBgColor' as const, label: 'Background', fallback: '#0D0E11' },
                      { key: 'customSurfaceColor' as const, label: 'Surface', fallback: '#16181D' },
                      { key: 'customBorderColor' as const, label: 'Border', fallback: '#2A2D35' },
                    ].map((item) => {
                      const val = draftAppearance[item.key] || item.fallback;
                      return (
                        <label
                          key={item.key}
                          className="p-2.5 rounded-[12px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div>
                            <span className="text-[11px] text-[var(--text-tertiary)] block">
                              {item.label}
                            </span>
                            <span className="text-[11.5px] font-mono text-[var(--text-primary)] uppercase">
                              {val}
                            </span>
                          </div>
                          <input
                            type="color"
                            value={val}
                            onChange={(e) =>
                              setDraftAppearance((prev) => ({
                                ...prev,
                                preset: 'custom',
                                [item.key]: e.target.value,
                              }))
                            }
                            className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer"
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Translucent Surface & Motion Toggles */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[var(--divider-subtle)]">
                  <div className="p-3.5 rounded-[14px] border border-[var(--divider-subtle)] bg-[var(--control-bg)]">
                    <LiquidGlassToggle
                      label="Frosted Surfaces"
                      description="Subtle backdrop blur on floating bars & dialogs"
                      checked={draftAppearance.enableLiquidGlass}
                      isLight={isLight}
                      onChange={(checked) =>
                        setDraftAppearance((prev) => ({
                          ...prev,
                          preset: 'custom',
                          enableLiquidGlass: checked,
                        }))
                      }
                    />
                  </div>
                  <div className="p-3.5 rounded-[14px] border border-[var(--divider-subtle)] bg-[var(--control-bg)]">
                    <LiquidGlassToggle
                      label="Reduce Motion"
                      description="Minimize transitions for maximum speed"
                      checked={draftAppearance.reduceMotion}
                      isLight={isLight}
                      onChange={(checked) =>
                        setDraftAppearance((prev) => ({
                          ...prev,
                          reduceMotion: checked,
                        }))
                      }
                    />
                  </div>
                </div>

                {/* Sliders */}
                <div className="space-y-3 pt-3 border-t border-[var(--divider-subtle)]">
                  <span className="text-[12.5px] font-semibold text-[var(--text-primary)] block">
                    Surface Optics & Geometry
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <LiquidGlassSlider
                      label="Blur Radius"
                      value={draftAppearance.blur}
                      min={0}
                      max={24}
                      unit="px"
                      isLight={isLight}
                      onChange={(v) => updateGlassSlider('blur', v)}
                    />
                    <LiquidGlassSlider
                      label="Transparency"
                      value={draftAppearance.transparency}
                      min={0}
                      max={85}
                      isLight={isLight}
                      onChange={(v) => updateGlassSlider('transparency', v)}
                    />
                    <LiquidGlassSlider
                      label="Border Opacity"
                      value={draftAppearance.borderIntensity}
                      min={0}
                      max={100}
                      isLight={isLight}
                      onChange={(v) => updateGlassSlider('borderIntensity', v)}
                    />
                    <LiquidGlassSlider
                      label="Corner Roundness"
                      value={draftAppearance.cornerRoundness}
                      min={8}
                      max={24}
                      unit="px"
                      isLight={isLight}
                      onChange={(v) => updateGlassSlider('cornerRoundness', v)}
                    />
                    <LiquidGlassSlider
                      label="Shadow Depth"
                      value={draftAppearance.shadowIntensity ?? 32}
                      min={0}
                      max={100}
                      isLight={isLight}
                      onChange={(v) => updateGlassSlider('shadowIntensity', v)}
                    />
                    <LiquidGlassSlider
                      label="Animation Intensity"
                      value={draftAppearance.animationIntensity}
                      min={0}
                      max={100}
                      isLight={isLight}
                      onChange={(v) => updateGlassSlider('animationIntensity', v)}
                    />
                  </div>
                </div>

                {/* Saved Custom Looks */}
                <div className="space-y-2 pt-3 border-t border-[var(--divider-subtle)]">
                  <span className="text-[12px] font-semibold text-[var(--text-secondary)] block">
                    Saved Custom Themes
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {(draftAppearance.savedPresets || []).map((sp) => (
                      <div
                        key={sp.id}
                        className="inline-flex items-center gap-1 rounded-[10px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] px-2.5 py-1 text-[11.5px]"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setDraftAppearance((prev) => ({
                              ...prev,
                              ...(sp.settings as Partial<AppearanceSettings>),
                              preset: 'custom',
                              savedPresets: prev.savedPresets,
                              wallpaper: prev.wallpaper,
                            }))
                          }
                          className="font-medium text-[var(--text-primary)] hover:opacity-80 cursor-pointer"
                        >
                          {sp.name}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftAppearance((prev) => ({
                              ...prev,
                              savedPresets: (prev.savedPresets || []).filter((x) => x.id !== sp.id),
                            }))
                          }
                          aria-label={`Delete preset ${sp.name}`}
                          className="text-[var(--text-tertiary)] hover:text-[var(--semantic-red)] cursor-pointer pl-1"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        const existing = draftAppearance.savedPresets || [];
                        if (existing.length >= 8) return;
                        const label = `Custom ${existing.length + 1}`;
                        const { savedPresets: _sp, wallpaper: _wp, ...snapshot } = draftAppearance;
                        setDraftAppearance((prev) => ({
                          ...prev,
                          savedPresets: [
                            ...existing,
                            {
                              id: `preset-${Date.now().toString(36)}`,
                              name: label,
                              createdAt: Date.now(),
                              settings: snapshot as unknown as Record<string, unknown>,
                            },
                          ],
                        }));
                      }}
                      className="rounded-[10px] border border-dashed border-[var(--divider-subtle)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--control-bg)] cursor-pointer"
                    >
                      + Save Custom Look
                    </button>
                  </div>
                </div>

                {/* Wallpaper Studio (Turso BLOB + IndexedDB Offline Cache) */}
                <div className="space-y-4 pt-3 border-t border-[var(--divider-subtle)]">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[var(--text-primary)]">
                      <ImageIcon className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                      <span>Wallpaper Studio</span>
                      {isWallpaperSyncing && (
                        <RefreshCw className="w-3 h-3 animate-spin opacity-70" />
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-[12px] font-medium border border-[var(--control-border)] bg-[var(--control-bg)] hover:bg-[var(--control-bg-hover)] cursor-pointer transition">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploadingWallpaper ? 'Uploading…' : 'Upload Custom'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          disabled={uploadingWallpaper}
                          className="hidden"
                          onChange={handleCustomWallpaperSelect}
                        />
                      </label>

                      {draftAppearance.wallpaper.sourceType === 'custom' && (
                        <LiquidGlassButton
                          size="sm"
                          variant="danger"
                          isLight={isLight}
                          liquidGlass={glassEnabled}
                          disabled={uploadingWallpaper}
                          onClick={handleRestoreBuiltinWallpaper}
                        >
                          Remove Custom
                        </LiquidGlassButton>
                      )}
                    </div>
                  </div>

                  <p className="text-[11px] text-[var(--text-tertiary)]">
                    PNG, JPEG, or WebP up to 1 MB / 1920px, synced to your Turso account and cached in IndexedDB for offline access.
                  </p>

                  {wallpaperNotice && (
                    <div className="text-[12px] px-3 py-2 rounded-[10px] bg-[var(--semantic-green-soft)] text-[var(--semantic-green)]">
                      {wallpaperNotice}
                    </div>
                  )}
                  {wallpaperError && (
                    <div className="text-[12px] px-3 py-2 rounded-[10px] bg-[var(--semantic-red-soft)] text-[var(--semantic-red)]">
                      {wallpaperError}
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {BUILTIN_WALLPAPERS.map((wp) => {
                      const active =
                        draftAppearance.wallpaper.sourceType === 'builtin' &&
                        draftAppearance.wallpaper.builtinId === wp.id;
                      return (
                        <button
                          key={wp.id}
                          type="button"
                          onClick={() =>
                            setDraftAppearance((prev) => ({
                              ...prev,
                              wallpaper: {
                                ...prev.wallpaper,
                                sourceType: 'builtin',
                                builtinId: wp.id,
                              },
                            }))
                          }
                          className={`relative rounded-[12px] overflow-hidden border aspect-[16/10] cursor-pointer transition ${
                            active
                              ? 'ring-2 ring-[var(--accent)] border-transparent'
                              : 'border-[var(--divider-subtle)] opacity-85 hover:opacity-100'
                          }`}
                        >
                          <img
                            src={getBuiltinWallpaperPath(wp.id)}
                            alt={wp.label}
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent flex items-end p-2">
                            <span className="text-[10px] font-semibold text-white truncate">
                              {wp.label}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-3 pt-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11.5px] font-medium text-[var(--text-secondary)]">
                        Wallpaper Fit
                      </span>
                      <LiquidGlassSegmentedControl<WallpaperFit>
                        value={draftAppearance.wallpaper.fit}
                        onChange={(fit) => updateWallpaperProp('fit', fit)}
                        isLight={isLight}
                        liquidGlass={glassEnabled}
                        options={[
                          { id: 'cover', label: 'Cover' },
                          { id: 'contain', label: 'Contain' },
                          { id: 'fill', label: 'Fill' },
                        ]}
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <LiquidGlassSlider
                        label="Position X"
                        value={draftAppearance.wallpaper.positionX}
                        min={0}
                        max={100}
                        isLight={isLight}
                        onChange={(v) => updateWallpaperProp('positionX', v)}
                      />
                      <LiquidGlassSlider
                        label="Position Y"
                        value={draftAppearance.wallpaper.positionY}
                        min={0}
                        max={100}
                        isLight={isLight}
                        onChange={(v) => updateWallpaperProp('positionY', v)}
                      />
                      <LiquidGlassSlider
                        label="Zoom Scale"
                        value={draftAppearance.wallpaper.scale}
                        min={100}
                        max={160}
                        isLight={isLight}
                        onChange={(v) => updateWallpaperProp('scale', v)}
                      />
                      <LiquidGlassSlider
                        label="Brightness"
                        value={draftAppearance.wallpaper.brightness}
                        min={40}
                        max={130}
                        isLight={isLight}
                        onChange={(v) => updateWallpaperProp('brightness', v)}
                      />
                      <LiquidGlassSlider
                        label="Dimming Scrim"
                        value={draftAppearance.wallpaper.overlayDarkness}
                        min={10}
                        max={85}
                        unit="%"
                        isLight={isLight}
                        onChange={(v) => updateWallpaperProp('overlayDarkness', v)}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: AI PROVIDERS */}
            {activeTab === 'ai-providers' && (
              <div className="space-y-5">
                <TeamAiConfigPanel isLight={isLight} glassEnabled={glassEnabled} />
                <div className="p-4 rounded-[14px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[var(--text-primary)]" />
                      <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                        Preferred Default Title Studio AI
                      </span>
                    </div>
                    {savingPreference && (
                      <span className="text-[11px] text-[var(--text-tertiary)]">Saving…</span>
                    )}
                  </div>
                  <p className="text-[11.5px] text-[var(--text-secondary)]">
                    Choose the default provider pre-selected when opening AI Title Studio. You can always pick another engine per video.
                  </p>
                  <div className="overflow-x-auto no-scrollbar pt-1">
                    <LiquidGlassSegmentedControl<AiTitleProviderId>
                      value={preferredProvider}
                      onChange={handlePreferenceChange}
                      isLight={isLight}
                      liquidGlass={glassEnabled}
                      options={[
                        { id: 'auto', label: 'Auto' },
                        { id: 'cloudflare', label: 'Cloudflare' },
                        { id: 'gemini', label: 'Gemini' },
                        { id: 'openai', label: 'ChatGPT' },
                        { id: 'deepseek', label: 'DeepSeek' },
                      ]}
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  {PROVIDER_CARDS.map((card) => {
                    const connected = isProviderConnected(card.id);
                    const feedback = providerFeedback[card.id];
                    const busy = providerBusy === card.id;
                    const isEditingKey = card.id !== 'cloudflare' && editingProviderKey === card.id;
                    const maskedPreview =
                      card.id === 'gemini'
                        ? keyStatus.geminiKeyMask
                        : card.id === 'openai'
                        ? keyStatus.openaiKeyMask
                        : card.id === 'deepseek'
                        ? keyStatus.deepseekKeyMask
                        : null;
                    const confirmingRemoval =
                      card.id !== 'cloudflare' && confirmRemoveTarget === card.id;
                    const modelLabel =
                      aiStatus?.titleProviders?.[card.id]?.model || card.defaultModel;

                    return (
                      <div
                        key={card.id}
                        className="p-4 rounded-[14px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] space-y-3"
                      >
                        <div className="flex items-start justify-between gap-3 flex-wrap">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              {card.id === 'gemini' && (
                                <Sparkles className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                              )}
                              <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                                {card.label}
                              </span>
                              <span className="text-[11px] font-medium text-[var(--text-tertiary)]">
                                {card.badge}
                              </span>
                              <span
                                className={`text-[11px] font-medium ${
                                  connected
                                    ? 'text-[var(--semantic-green)]'
                                    : 'text-[var(--text-tertiary)]'
                                }`}
                              >
                                {connected ? '· Connected' : '· Not Connected'}
                              </span>
                            </div>
                            <p className="text-[11.5px] text-[var(--text-secondary)] mt-0.5">
                              {card.description}
                            </p>
                            <div className="flex flex-wrap items-center gap-3 mt-1">
                              <p className="text-[11px] font-mono text-[var(--text-tertiary)]">
                                Model: {modelLabel}
                              </p>
                              {connected && maskedPreview && (
                                <p className="text-[11px] font-mono text-[var(--text-secondary)]">
                                  Saved key: {maskedPreview}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <LiquidGlassButton
                              size="sm"
                              variant="secondary"
                              isLight={isLight}
                              liquidGlass={glassEnabled}
                              disabled={busy}
                              onClick={() => handleTestProvider(card.id)}
                            >
                              {busy ? 'Testing…' : 'Test Connection'}
                            </LiquidGlassButton>

                            {card.id !== 'cloudflare' && (
                              <>
                                <LiquidGlassButton
                                  size="sm"
                                  variant="primary"
                                  isLight={isLight}
                                  liquidGlass={glassEnabled}
                                  onClick={() => {
                                    setConfirmRemoveTarget(null);
                                    setEditingProviderKey((prev) =>
                                      prev === card.id ? null : (card.id as 'gemini' | 'openai' | 'deepseek')
                                    );
                                  }}
                                >
                                  {connected ? 'Update Key' : 'Connect'}
                                </LiquidGlassButton>
                                {connected && (
                                  <LiquidGlassButton
                                    size="sm"
                                    variant="danger"
                                    isLight={isLight}
                                    liquidGlass={glassEnabled}
                                    disabled={clearingTarget === card.id}
                                    onClick={() =>
                                      setConfirmRemoveTarget((prev) =>
                                        prev === card.id ? null : (card.id as 'gemini' | 'openai' | 'deepseek')
                                      )
                                    }
                                    title={`Remove ${card.label} key`}
                                    aria-label={`Remove ${card.label} key`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </LiquidGlassButton>
                                )}
                              </>
                            )}
                          </div>
                        </div>

                        {confirmingRemoval && (
                          <div className="pt-2.5 border-t border-[var(--divider-subtle)] flex flex-wrap items-center justify-between gap-2 text-[12px]">
                            <span className="text-[var(--text-secondary)]">
                              Remove your encrypted {card.label} API key from this account?
                            </span>
                            <div className="flex items-center gap-2">
                              <LiquidGlassButton
                                size="sm"
                                variant="ghost"
                                isLight={isLight}
                                liquidGlass={glassEnabled}
                                onClick={() => setConfirmRemoveTarget(null)}
                              >
                                Cancel
                              </LiquidGlassButton>
                              <LiquidGlassButton
                                size="sm"
                                variant="danger"
                                isLight={isLight}
                                liquidGlass={glassEnabled}
                                disabled={clearingTarget === card.id}
                                onClick={() =>
                                  handleClear(card.id as 'gemini' | 'openai' | 'deepseek')
                                }
                              >
                                {clearingTarget === card.id ? 'Removing…' : 'Confirm Remove'}
                              </LiquidGlassButton>
                            </div>
                          </div>
                        )}

                        {isEditingKey && card.id !== 'cloudflare' && (
                          <div className="pt-2 border-t border-[var(--divider-subtle)] flex items-center gap-2">
                            <LiquidGlassInput
                              type="password"
                              autoComplete="off"
                              value={providerInputs[card.id]}
                              onChange={(e) =>
                                setProviderInputs((prev) => ({
                                  ...prev,
                                  [card.id]: e.target.value,
                                }))
                              }
                              placeholder={`Paste ${card.label} API key (${card.placeholder})`}
                              isLight={isLight}
                              liquidGlass={glassEnabled}
                              containerClassName="flex-1"
                            />
                            <LiquidGlassButton
                              size="sm"
                              variant="accent"
                              isLight={isLight}
                              liquidGlass={glassEnabled}
                              disabled={busy}
                              onClick={() =>
                                handleConnectTitleProvider(
                                  card.id as 'gemini' | 'openai' | 'deepseek'
                                )
                              }
                            >
                              {busy ? 'Saving…' : connected ? 'Update Key' : 'Save Key'}
                            </LiquidGlassButton>
                          </div>
                        )}

                        {feedback && (
                          <div
                            className={`text-[11.5px] px-3 py-2 rounded-[10px] flex items-center gap-1.5 ${
                              feedback.ok
                                ? 'bg-[var(--semantic-green-soft)] text-[var(--semantic-green)]'
                                : 'bg-[var(--semantic-red-soft)] text-[var(--semantic-red)]'
                            }`}
                          >
                            {feedback.ok ? (
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>{feedback.message}</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === 'usage' && (
              <UsagePanel isLight={isLight} glassEnabled={glassEnabled} />
            )}

            {activeTab === 'notifications' && (
              <NotificationsPanel />
            )}

            {/* TAB 3: INTEGRATIONS */}
            {activeTab === 'integrations' && (
              <div className="space-y-6">
                <TeamConnectionsPanel
                  isLight={isLight}
                  glassEnabled={glassEnabled}
                  onConnectionsChanged={onRuntimeChanged}
                />
                <div className="border-t border-[var(--divider-subtle)] pt-4 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[var(--text-primary)]">
                    <KeyRound className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                    <span>Encrypted Credentials Vault</span>
                  </div>
                  <span className="text-[11px] text-[var(--text-tertiary)] flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" />
                    AES-256-GCM on backend
                  </span>
                </div>

                {/* Buffer Key */}
                <div className="p-3.5 rounded-[14px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                        Buffer API ·{' '}
                        <span
                          className={
                            keyStatus.hasBufferKey
                              ? 'text-[var(--semantic-green)]'
                              : 'text-[var(--text-tertiary)]'
                          }
                        >
                          {keyStatus.hasBufferKey ? 'Connected' : 'Not connected'}
                        </span>
                        {keyStatus.bufferKeyMask && (
                          <span className="ml-2 font-mono text-[11px] font-normal text-[var(--text-tertiary)]">
                            ({keyStatus.bufferKeyMask})
                          </span>
                        )}
                      </p>
                      {typeof rateLimit.remaining15m === 'number' && (
                        <p className="text-[11px] text-[var(--text-tertiary)] tabular-nums mt-0.5">
                          Live window remaining: {rateLimit.remaining15m}
                          {rateLimit.limit15m ? ` / ${rateLimit.limit15m}` : ''}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <LiquidGlassButton
                        size="sm"
                        variant="secondary"
                        isLight={isLight}
                        liquidGlass={glassEnabled}
                        onClick={() => {
                          handleCloseDiscardPreview();
                          onOpenKeyOnboarding();
                        }}
                      >
                        {keyStatus.hasBufferKey ? 'Update' : 'Connect'}
                      </LiquidGlassButton>
                      {keyStatus.hasBufferKey && (
                        <LiquidGlassButton
                          size="sm"
                          variant="danger"
                          isLight={isLight}
                          liquidGlass={glassEnabled}
                          disabled={clearingTarget === 'buffer'}
                          onClick={() =>
                            setConfirmRemoveTarget((prev) => (prev === 'buffer' ? null : 'buffer'))
                          }
                          title="Disconnect Buffer key"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </LiquidGlassButton>
                      )}
                    </div>
                  </div>
                  {confirmRemoveTarget === 'buffer' && (
                    <div className="pt-2 border-t border-[var(--divider-subtle)] flex items-center justify-between gap-2 text-[11.5px]">
                      <span className="text-[var(--text-secondary)]">
                        Remove your saved Buffer API key?
                      </span>
                      <div className="flex items-center gap-2">
                        <LiquidGlassButton
                          size="sm"
                          variant="ghost"
                          isLight={isLight}
                          liquidGlass={glassEnabled}
                          onClick={() => setConfirmRemoveTarget(null)}
                        >
                          Cancel
                        </LiquidGlassButton>
                        <LiquidGlassButton
                          size="sm"
                          variant="danger"
                          isLight={isLight}
                          liquidGlass={glassEnabled}
                          disabled={clearingTarget === 'buffer'}
                          onClick={() => handleClear('buffer')}
                        >
                          {clearingTarget === 'buffer' ? 'Removing…' : 'Confirm Remove'}
                        </LiquidGlassButton>
                      </div>
                    </div>
                  )}
                </div>

                {/* Google Gemini Reference Row (managed in Settings → AI Providers) */}
                <div className="p-3.5 rounded-[14px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                      Google Gemini ·{' '}
                      <span
                        className={
                          keyStatus.hasGeminiKey
                            ? 'text-[var(--semantic-green)]'
                            : 'text-[var(--text-tertiary)]'
                        }
                      >
                        {keyStatus.hasGeminiKey ? 'Connected' : 'Optional'}
                      </span>
                      {keyStatus.geminiKeyMask && (
                        <span className="ml-2 font-mono text-[11px] font-normal text-[var(--text-tertiary)]">
                          ({keyStatus.geminiKeyMask})
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                      Configured in Settings → AI Providers → Google Gemini for uploaded video analysis.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <LiquidGlassButton
                      size="sm"
                      variant="secondary"
                      isLight={isLight}
                      liquidGlass={glassEnabled}
                      onClick={() => setActiveTab('ai-providers')}
                    >
                      Open AI Providers
                    </LiquidGlassButton>
                  </div>
                </div>

                {/* Connected Channels List */}
                <div className="space-y-2 pt-2">
                  <p className="text-[12px] font-semibold text-[var(--text-secondary)]">
                    Saved Channels ({channels.length})
                  </p>
                  {channels.length === 0 ? (
                    <p className="text-[12px] text-[var(--text-tertiary)]">
                      No channels synced yet. Connect Buffer above to sync your channels.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {channels.map((ch) => (
                        <div
                          key={ch.id}
                          className="px-3 py-2 rounded-[12px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <PlatformIcon service={ch.service} size={16} />
                            <div className="min-w-0">
                              <p className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">
                                {ch.name}
                              </p>
                              <p className="text-[10.5px] text-[var(--text-tertiary)] truncate">
                                {ch.handle || ch.service}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={removingChannelId === ch.id}
                            onClick={() => handleRemoveChannel(ch.id)}
                            className="p-1.5 rounded-[8px] text-[var(--semantic-red)] hover:bg-[var(--semantic-red-soft)] cursor-pointer shrink-0"
                            title="Remove channel from studio"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Read-only Server Connection Status (configured at deployment level) */}
                <div className="p-3.5 rounded-[14px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                      Server Connection
                    </p>
                    <p className="text-[11px] text-[var(--text-tertiary)] mt-0.5">
                      Managed automatically for this deployment.
                    </p>
                  </div>
                  <span
                    className={`text-[11.5px] font-medium shrink-0 ${
                      getRuntimeInfo().status === 'connected'
                        ? 'text-[var(--semantic-green)]'
                        : 'text-[var(--semantic-amber)]'
                    }`}
                  >
                    {getRuntimeInfo().status === 'connected'
                      ? 'Connected'
                      : getRuntimeInfo().status === 'misconfigured'
                      ? 'Configuration Required'
                      : 'Unavailable'}
                  </span>
                </div>
                </div>
              </div>
            )}

            {/* TAB 4: ACCOUNT */}
            {activeTab === 'account' && (
              <>
                <form onSubmit={handleSaveProfile} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[var(--text-primary)]">
                      <User className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                      <span>Profile & Email</span>
                    </div>
                    <span className="text-[11px] text-[var(--text-tertiary)]">
                      {currentUser.role === 'admin' ? 'Administrator' : 'Member Account'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                        Display Name
                      </label>
                      <LiquidGlassInput
                        type="text"
                        required
                        minLength={2}
                        isLight={isLight}
                        liquidGlass={glassEnabled}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                        Email Address
                      </label>
                      <LiquidGlassInput
                        type="email"
                        required
                        isLight={isLight}
                        liquidGlass={glassEnabled}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                      />
                    </div>
                  </div>

                  {emailChanged && (
                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                        Current Password (required to update email)
                      </label>
                      <LiquidGlassInput
                        type="password"
                        required
                        isLight={isLight}
                        liquidGlass={glassEnabled}
                        value={emailConfirmPassword}
                        onChange={(e) => setEmailConfirmPassword(e.target.value)}
                        placeholder="Enter current password"
                      />
                    </div>
                  )}

                  {profileErr && <p className="text-xs text-[var(--semantic-red)]">{profileErr}</p>}
                  {profileMsg && <p className="text-xs text-[var(--semantic-green)]">{profileMsg}</p>}

                  <div className="flex justify-end">
                    <LiquidGlassButton
                      type="submit"
                      size="sm"
                      variant="primary"
                      isLight={isLight}
                      liquidGlass={glassEnabled}
                      disabled={savingProfile}
                    >
                      {savingProfile ? 'Saving…' : 'Save Profile'}
                    </LiquidGlassButton>
                  </div>
                </form>

                {/* Password Change */}
                <form
                  onSubmit={handleChangePassword}
                  className="space-y-3 pt-4 border-t border-[var(--divider-subtle)]"
                >
                  <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[var(--text-primary)]">
                    <Lock className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                    <span>Change Password</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <LiquidGlassInput
                      type="password"
                      required
                      isLight={isLight}
                      liquidGlass={glassEnabled}
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Current password"
                    />
                    <LiquidGlassInput
                      type="password"
                      required
                      minLength={8}
                      isLight={isLight}
                      liquidGlass={glassEnabled}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="New (min 8 chars)"
                    />
                    <LiquidGlassInput
                      type="password"
                      required
                      minLength={8}
                      isLight={isLight}
                      liquidGlass={glassEnabled}
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Confirm new"
                    />
                  </div>

                  {passwordErr && <p className="text-xs text-[var(--semantic-red)]">{passwordErr}</p>}
                  {passwordMsg && <p className="text-xs text-[var(--semantic-green)]">{passwordMsg}</p>}

                  <div className="flex justify-end">
                    <LiquidGlassButton
                      type="submit"
                      size="sm"
                      variant="secondary"
                      isLight={isLight}
                      liquidGlass={glassEnabled}
                      disabled={savingPassword}
                    >
                      {savingPassword ? 'Updating…' : 'Update Password'}
                    </LiquidGlassButton>
                  </div>
                </form>

                {/* Active Sessions */}
                <div className="space-y-3 pt-4 border-t border-[var(--divider-subtle)]">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[var(--text-primary)]">
                      <MonitorSmartphone className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                      <span>Active Sessions ({sessions.length})</span>
                    </div>
                    {loadingSessions && <RefreshCw className="w-3.5 h-3.5 animate-spin opacity-60" />}
                  </div>

                  <div className="space-y-2">
                    {sessions.map((s) => (
                      <div
                        key={s.id}
                        className="px-3.5 py-2.5 rounded-[12px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-[var(--text-primary)] truncate">
                            {s.isCurrent ? 'This Browser Session' : 'Signed-In Device'}
                          </p>
                          <p className="text-[11px] text-[var(--text-tertiary)] truncate tabular-nums">
                            {s.ipAddress} · Last active{' '}
                            {new Date(s.lastActiveAt).toLocaleDateString()}
                          </p>
                        </div>
                        <LiquidGlassButton
                          size="sm"
                          variant="danger"
                          isLight={isLight}
                          liquidGlass={glassEnabled}
                          onClick={() => handleRevokeSession(s)}
                        >
                          {s.isCurrent ? 'Sign Out' : 'Revoke'}
                        </LiquidGlassButton>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {/* TAB 5: STUDIO (Locked Platform Branding) */}
            {activeTab === 'studio' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                    Platform Identity
                  </h3>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-tertiary)]">
                    <Lock className="w-3 h-3" />
                    Managed by BufferPlus
                  </span>
                </div>

                <div className="rounded-[14px] border border-[var(--divider-subtle)] bg-[var(--control-bg)] p-4 flex items-center gap-4">
                  <div className="w-12 h-12 rounded-[14px] bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center shrink-0">
                    <BufferPlusLogo size={26} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[14.5px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                      BufferPlus
                    </p>
                    <p className="text-[12px] text-[var(--text-secondary)]">
                      Giving Buffer the tools it needs
                    </p>
                  </div>
                </div>

                <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed">
                  The official BufferPlus name and layered logo automatically adapt to your chosen dashboard theme. Personal accounts cannot replace shared platform branding; only authorized platform administrators manage official brand assets.
                </p>

                <p className="text-[12px] text-[var(--text-tertiary)] leading-relaxed">
                  You can still personalize your workspace theme, light/dark mode, glass intensity, and wallpaper anytime under <strong className="text-[var(--text-secondary)] font-medium">Appearance</strong>.
                </p>
              </div>
            )}

            {/* TAB 6: ABOUT & APP UPDATES */}
            {activeTab === 'about' && (
              <AppAboutSection isLight={isLight} glassEnabled={glassEnabled} />
            )}
          </div>

          {/* Footer */}
          <div className="px-6 py-4 border-t border-[var(--divider-subtle)] flex items-center justify-between gap-3">
            <LiquidGlassButton
              variant="danger"
              size="sm"
              isLight={isLight}
              liquidGlass={glassEnabled}
              icon={<LogOut className="w-3.5 h-3.5" />}
              onClick={async () => {
                handleCloseDiscardPreview();
                await onLogout();
              }}
            >
              Log Out
            </LiquidGlassButton>

            <div className="flex items-center gap-3 flex-wrap">
              <div className="hidden sm:flex items-center gap-3 text-[11.5px] text-[var(--text-tertiary)] mr-1">
                <a
                  href={toAppHref('/privacy')}
                  onClick={(e) => {
                    e.preventDefault();
                    handleCloseDiscardPreview();
                    navigateToPath('/privacy');
                  }}
                  className="hover:underline hover:text-[var(--text-primary)]"
                >
                  Privacy
                </a>
                <a
                  href={toAppHref('/terms')}
                  onClick={(e) => {
                    e.preventDefault();
                    handleCloseDiscardPreview();
                    navigateToPath('/terms');
                  }}
                  className="hover:underline hover:text-[var(--text-primary)]"
                >
                  Terms
                </a>
              </div>
              <LiquidGlassButton
                variant="ghost"
                size="sm"
                isLight={isLight}
                liquidGlass={glassEnabled}
                onClick={handleCloseDiscardPreview}
              >
                Close
              </LiquidGlassButton>

              {activeTab === 'themes' && (
                <LiquidGlassButton
                  variant="accent"
                  size="md"
                  isLight={isLight}
                  liquidGlass={glassEnabled}
                  disabled={savingAppearance}
                  onClick={handleSaveAppearance}
                >
                  {savingAppearance ? 'Saving…' : 'Save Theme'}
                </LiquidGlassButton>
              )}

              {activeTab === 'studio' && (
                <LiquidGlassButton
                  variant="accent"
                  size="md"
                  isLight={isLight}
                  liquidGlass={glassEnabled}
                  onClick={handleSaveStudio}
                >
                  Save Studio Settings
                </LiquidGlassButton>
              )}
            </div>
          </div>
        </LiquidGlassSurface>
      </div>
    </div>
  );
};
