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
} from 'lucide-react';
import {
  AppearancePresetId,
  AppearanceSettings,
  AuthUser,
  BufferChannel,
  BufferRateLimitInfo,
  BuiltinWallpaperId,
  KeyStatus,
  SessionInfo,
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
import { useAppearance } from '../context/AppearanceContext';
import {
  APPEARANCE_PRESETS,
  BUILTIN_WALLPAPERS,
  DEFAULT_APPEARANCE_SETTINGS,
  applyAppearancePreset,
  toStudioTheme,
} from '../styles/appearanceTheme';
import {
  changeAccountPassword,
  getRuntimeInfo,
  listActiveSessions,
  removeSavedChannel,
  revokeActiveSession,
  testAndSaveBackendUrl,
  updateAccountProfile,
} from '../services/studioApi';

export interface AppSettings {
  appName: string;
  appSubtitle: string;
  avatarUrl: string;
  theme: 'black' | 'charcoal' | 'light';
  liquidGlass: boolean;
}

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: AuthUser;
  onUserUpdated: (user: AuthUser) => void;
  onLogout: () => Promise<void>;
  settings: AppSettings;
  onSaveSettings: (settings: AppSettings) => void;
  keyStatus: KeyStatus;
  channels: BufferChannel[];
  onChannelsUpdated: (channels: BufferChannel[]) => void;
  rateLimit?: BufferRateLimitInfo;
  onOpenKeyOnboarding: (step: 1 | 2) => void;
  onClearIntegrationKey: (target: 'buffer' | 'gemini') => Promise<void>;
  onRuntimeChanged?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onUserUpdated,
  onLogout,
  settings,
  onSaveSettings,
  keyStatus,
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

  const [activeTab, setActiveTab] = useState<'account' | 'integrations' | 'appearance' | 'studio'>(
    'appearance'
  );

  // Studio Profile
  const [appName, setAppName] = useState(settings.appName || 'AutoBuffer');
  const [appSubtitle, setAppSubtitle] = useState(
    settings.appSubtitle || 'Video Schedule Studio'
  );
  const [avatarUrl, setAvatarUrl] = useState(settings.avatarUrl || '');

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

  // Integrations & Backend URL
  const [clearingTarget, setClearingTarget] = useState<'buffer' | 'gemini' | null>(null);
  const [removingChannelId, setRemovingChannelId] = useState<string | null>(null);
  const [backendUrlInput, setBackendUrlInput] = useState('');
  const [backendStatusMsg, setBackendStatusMsg] = useState<string | null>(null);
  const [isTestingBackend, setIsTestingBackend] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setAppName(settings.appName || 'AutoBuffer');
      setAppSubtitle(settings.appSubtitle || 'Video Schedule Studio');
      setAvatarUrl(settings.avatarUrl || '');
      setDraftAppearance(savedAppearance);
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

      setBackendUrlInput(getRuntimeInfo().backendUrl);
      setBackendStatusMsg(null);

      setLoadingSessions(true);
      listActiveSessions()
        .then((res) => {
          if (res.success) setSessions(res.sessions);
        })
        .finally(() => setLoadingSessions(false));
    } else {
      setPreviewAppearance(null);
    }
  }, [isOpen, settings, currentUser, savedAppearance, setPreviewAppearance]);

  // Keep global CSS tokens synced live whenever user drags any slider or changes mode/wallpaper
  useEffect(() => {
    if (isOpen) {
      setPreviewAppearance(draftAppearance);
    }
  }, [isOpen, draftAppearance, setPreviewAppearance]);

  if (!isOpen) return null;

  const isLight = draftAppearance.appearanceMode === 'light';
  const glassEnabled = draftAppearance.enableLiquidGlass;
  const emailChanged = email.trim().toLowerCase() !== currentUser.email.toLowerCase();

  const updateGlassSlider = (
    key: keyof Omit<
      AppearanceSettings,
      'preset' | 'enableLiquidGlass' | 'appearanceMode' | 'reduceMotion' | 'wallpaper'
    >,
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
        appName: appName.trim() || 'AutoBuffer',
        appSubtitle: appSubtitle.trim() || 'Video Schedule Studio',
        avatarUrl,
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
    setWallpaperNotice('Resizing & encrypting wallpaper into your cloud studio...');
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
    setWallpaperNotice('Custom wallpaper saved to Turso & cached locally for offline use.');
  };

  const handleRestoreBuiltinWallpaper = async () => {
    setWallpaperError(null);
    setUploadingWallpaper(true);
    const res = await removeCustomWallpaper();
    setUploadingWallpaper(false);
    if (!res.success) {
      setWallpaperError(res.error || 'Could not delete custom wallpaper.');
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
    setWallpaperNotice('Restored built-in photographic wallpaper.');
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
      appName: appName.trim() || 'AutoBuffer',
      appSubtitle: appSubtitle.trim() || 'Video Schedule Studio',
      avatarUrl,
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

  const handleClear = async (target: 'buffer' | 'gemini') => {
    setClearingTarget(target);
    await onClearIntegrationKey(target);
    setClearingTarget(null);
  };

  const handleRemoveChannel = async (channelId: string) => {
    setRemovingChannelId(channelId);
    const res = await removeSavedChannel(channelId);
    setRemovingChannelId(null);
    if (res.success && res.channels) {
      onChannelsUpdated(res.channels);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Account & Appearance Settings"
      className="fixed inset-0 z-50 overflow-y-auto bg-black/55 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 select-none"
    >
      <div className="w-full max-w-2xl">
        <LiquidGlassSurface
          enabled={glassEnabled}
          isLight={isLight}
          elevated
          className="overflow-hidden"
        >
          {/* Header */}
          <div
            className={`px-6 py-4 border-b flex items-center justify-between gap-4 ${
              isLight ? 'border-slate-900/10' : 'border-white/10'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <Sliders className="w-4 h-4 text-sky-400" />
              <h2 className="text-sm font-extrabold tracking-tight">
                Studio Appearance & Account Settings
              </h2>
            </div>
            <button
              type="button"
              onClick={handleCloseDiscardPreview}
              aria-label="Close settings"
              className={`p-1.5 rounded-xl transition cursor-pointer ${
                isLight ? 'text-slate-600 hover:bg-slate-900/10' : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Section Tabs */}
          <div
            className={`px-6 py-2.5 border-b flex items-center gap-1.5 overflow-x-auto no-scrollbar ${
              isLight ? 'border-slate-900/10 bg-white/35' : 'border-white/10 bg-white/[0.03]'
            }`}
          >
            {(
              [
                ['appearance', 'Appearance & Wallpaper'],
                ['account', 'Account & Security'],
                ['integrations', 'API Keys & Channels'],
                ['studio', 'Studio Profile'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                  activeTab === id
                    ? isLight
                      ? 'bg-slate-900 text-white shadow'
                      : 'bg-white text-slate-950 shadow'
                    : isLight
                    ? 'text-slate-600 hover:text-slate-950 hover:bg-slate-900/5'
                    : 'text-slate-300 hover:text-white hover:bg-white/10'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Body */}
          <div className="p-6 space-y-6 max-h-[68vh] overflow-y-auto">
            {activeTab === 'appearance' && (
              <div className="space-y-6">
                {/* Theme Presets */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-extrabold">
                      <Palette className="w-3.5 h-3.5 text-sky-400" />
                      <span>Appearance Preset</span>
                    </div>
                    <LiquidGlassButton
                      variant="ghost"
                      size="sm"
                      isLight={isLight}
                      liquidGlass={glassEnabled}
                      icon={<RotateCcw className="w-3.5 h-3.5" />}
                      onClick={() => setDraftAppearance(DEFAULT_APPEARANCE_SETTINGS)}
                    >
                      Reset Defaults
                    </LiquidGlassButton>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {APPEARANCE_PRESETS.map((preset) => {
                      const active = draftAppearance.preset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() =>
                            setDraftAppearance((prev) => applyAppearancePreset(prev, preset.id))
                          }
                          className={`p-3.5 rounded-2xl border text-left transition cursor-pointer relative ${
                            active
                              ? isLight
                                ? 'border-slate-900 bg-slate-900 text-white shadow'
                                : 'border-white/70 bg-white/16 text-white shadow'
                              : isLight
                              ? 'border-white/75 bg-white/55 hover:bg-white/80 text-slate-900'
                              : 'border-white/15 bg-white/[0.05] hover:bg-white/[0.1] text-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold">{preset.label}</span>
                            {active && <Check className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
                          </div>
                          <p className="text-[11px] opacity-75 mt-1 leading-snug">
                            {preset.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  {draftAppearance.preset === 'custom' && (
                    <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-sky-400/20 text-sky-300 border border-sky-400/35">
                      Custom Tuning Active
                    </span>
                  )}
                </div>

                {/* Mode & Toggles */}
                <div className="space-y-3 pt-3 border-t border-white/10">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <span className="text-xs font-bold">Color Polarity</span>
                    <LiquidGlassSegmentedControl<'dark' | 'light' | 'black'>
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
                        { id: 'dark', label: 'Dark Glass' },
                        { id: 'black', label: 'Pure Black' },
                        { id: 'light', label: 'Light Glass' },
                      ]}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div
                      className={`p-3.5 rounded-2xl border ${
                        isLight ? 'bg-white/55 border-white/75' : 'bg-white/[0.05] border-white/12'
                      }`}
                    >
                      <LiquidGlassToggle
                        label="Liquid Glass Effects"
                        description="Optical backdrop blur & specular rims"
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
                    <div
                      className={`p-3.5 rounded-2xl border ${
                        isLight ? 'bg-white/55 border-white/75' : 'bg-white/[0.05] border-white/12'
                      }`}
                    >
                      <LiquidGlassToggle
                        label="Reduce Motion"
                        description="Minimize animations & particle motion"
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
                </div>

                {/* 8 Interactive Liquid Glass Sliders */}
                <div className="space-y-3 pt-3 border-t border-white/10">
                  <span className="text-xs font-extrabold block">
                    Glass Optics & Geometry (Live Preview)
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <LiquidGlassSlider
                      label="Glass Intensity"
                      value={draftAppearance.glassIntensity}
                      min={0}
                      max={100}
                      isLight={isLight}
                      onChange={(v) => updateGlassSlider('glassIntensity', v)}
                    />
                    <LiquidGlassSlider
                      label="Optical Blur"
                      value={draftAppearance.blur}
                      min={0}
                      max={50}
                      unit="px"
                      isLight={isLight}
                      onChange={(v) => updateGlassSlider('blur', v)}
                    />
                    <LiquidGlassSlider
                      label="Transparency"
                      value={draftAppearance.transparency}
                      min={0}
                      max={100}
                      isLight={isLight}
                      onChange={(v) => updateGlassSlider('transparency', v)}
                    />
                    <LiquidGlassSlider
                      label="Backdrop Saturation"
                      value={draftAppearance.saturation}
                      min={80}
                      max={240}
                      isLight={isLight}
                      onChange={(v) => updateGlassSlider('saturation', v)}
                    />
                    <LiquidGlassSlider
                      label="Refraction Intensity"
                      value={draftAppearance.refractionIntensity}
                      min={0}
                      max={100}
                      isLight={isLight}
                      onChange={(v) => updateGlassSlider('refractionIntensity', v)}
                    />
                    <LiquidGlassSlider
                      label="Specular Border Intensity"
                      value={draftAppearance.borderIntensity}
                      min={0}
                      max={100}
                      isLight={isLight}
                      onChange={(v) => updateGlassSlider('borderIntensity', v)}
                    />
                    <LiquidGlassSlider
                      label="Corner Roundness"
                      value={draftAppearance.cornerRoundness}
                      min={10}
                      max={32}
                      unit="px"
                      isLight={isLight}
                      onChange={(v) => updateGlassSlider('cornerRoundness', v)}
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

                {/* Wallpaper Studio (Turso BLOB + IndexedDB Offline Cache) */}
                <div className="space-y-4 pt-3 border-t border-white/10">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-extrabold">
                      <ImageIcon className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Wallpaper Studio</span>
                      {isWallpaperSyncing && (
                        <RefreshCw className="w-3 h-3 animate-spin opacity-70" />
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border border-white/25 bg-white/15 hover:bg-white/25 cursor-pointer transition">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploadingWallpaper ? 'Uploading...' : 'Upload Custom'}</span>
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

                  <p className="text-[11px] opacity-70">
                    Custom PNG, JPEG, or WebP wallpapers are compressed to ≤1 MB / 1920px, stored permanently in Turso under your account, and cached in IndexedDB for instant offline access.
                  </p>

                  {wallpaperNotice && (
                    <div className="text-xs px-3 py-2 rounded-xl border border-emerald-400/35 bg-emerald-500/15 text-emerald-300">
                      {wallpaperNotice}
                    </div>
                  )}
                  {wallpaperError && (
                    <div className="text-xs px-3 py-2 rounded-xl border border-rose-400/35 bg-rose-500/15 text-rose-200">
                      {wallpaperError}
                    </div>
                  )}

                  {/* Built-in Photographic Gallery */}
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
                          className={`relative rounded-2xl overflow-hidden border aspect-[16/10] cursor-pointer transition ${
                            active
                              ? 'ring-2 ring-sky-400 border-white'
                              : 'border-white/20 opacity-80 hover:opacity-100'
                          }`}
                        >
                          <img src={wp.path} alt={wp.label} className="w-full h-full object-cover" />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent flex items-end p-2">
                            <span className="text-[10px] font-bold text-white truncate">
                              {wp.label}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Framing & Scrim Controls */}
                  <div className="space-y-3 pt-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold">Wallpaper Fit</span>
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
                        label="Contrast Scrim Darkness"
                        value={draftAppearance.wallpaper.overlayDarkness}
                        min={10}
                        max={85}
                        isLight={isLight}
                        onChange={(v) => updateWallpaperProp('overlayDarkness', v)}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'account' && (
              <>
                <form onSubmit={handleSaveProfile} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-bold opacity-80">
                      <User className="w-3.5 h-3.5" />
                      <span>Profile & Email</span>
                    </div>
                    <span className="text-[11px] opacity-65">
                      {currentUser.role === 'admin' ? 'Administrator' : 'Member Account'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium opacity-75">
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
                      <label className="block text-[11px] font-medium opacity-75">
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
                      <label className="block text-[11px] font-medium opacity-75">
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

                  {profileErr && <p className="text-xs text-rose-400">{profileErr}</p>}
                  {profileMsg && <p className="text-xs text-emerald-400">{profileMsg}</p>}

                  <div className="flex justify-end">
                    <LiquidGlassButton
                      type="submit"
                      size="sm"
                      variant="primary"
                      isLight={isLight}
                      liquidGlass={glassEnabled}
                      disabled={savingProfile}
                    >
                      {savingProfile ? 'Saving...' : 'Save Profile'}
                    </LiquidGlassButton>
                  </div>
                </form>

                {/* Password Change */}
                <form
                  onSubmit={handleChangePassword}
                  className="space-y-3 pt-4 border-t border-white/10"
                >
                  <div className="flex items-center gap-2 text-xs font-bold opacity-80">
                    <Lock className="w-3.5 h-3.5" />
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

                  {passwordErr && <p className="text-xs text-rose-400">{passwordErr}</p>}
                  {passwordMsg && <p className="text-xs text-emerald-400">{passwordMsg}</p>}

                  <div className="flex justify-end">
                    <LiquidGlassButton
                      type="submit"
                      size="sm"
                      variant="secondary"
                      isLight={isLight}
                      liquidGlass={glassEnabled}
                      disabled={savingPassword}
                    >
                      {savingPassword ? 'Updating...' : 'Update Password'}
                    </LiquidGlassButton>
                  </div>
                </form>

                {/* Active Sessions */}
                <div className="space-y-3 pt-4 border-t border-white/10">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-bold opacity-80">
                      <MonitorSmartphone className="w-3.5 h-3.5" />
                      <span>Active Sessions ({sessions.length})</span>
                    </div>
                    {loadingSessions && <RefreshCw className="w-3.5 h-3.5 animate-spin opacity-60" />}
                  </div>

                  <div className="space-y-2">
                    {sessions.map((s) => (
                      <div
                        key={s.id}
                        className={`px-3.5 py-2.5 rounded-2xl border flex items-center justify-between gap-3 text-xs ${
                          isLight ? 'border-white/75 bg-white/55' : 'border-white/12 bg-white/[0.05]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="font-semibold truncate">
                            {s.isCurrent ? 'This Browser Session' : 'Signed-In Device'}
                          </p>
                          <p className="text-[11px] opacity-65 truncate tabular-nums">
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

            {activeTab === 'integrations' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold opacity-80">
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Encrypted Credentials Vault</span>
                  </div>
                  <span className="text-[11px] opacity-70 flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" />
                    AES-256-GCM on backend
                  </span>
                </div>

                {/* Buffer Key */}
                <div
                  className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${
                    isLight ? 'border-white/75 bg-white/55' : 'border-white/12 bg-white/[0.05]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold">
                      Buffer API ·{' '}
                      <span className={keyStatus.hasBufferKey ? 'text-emerald-400' : 'opacity-65'}>
                        {keyStatus.hasBufferKey ? 'Connected' : 'Not connected'}
                      </span>
                    </p>
                    {typeof rateLimit.remaining15m === 'number' && (
                      <p className="text-[11px] opacity-70 tabular-nums mt-0.5">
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
                        onOpenKeyOnboarding(1);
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
                        onClick={() => handleClear('buffer')}
                        title="Disconnect Buffer key"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </LiquidGlassButton>
                    )}
                  </div>
                </div>

                {/* Gemini Key */}
                <div
                  className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${
                    isLight ? 'border-white/75 bg-white/55' : 'border-white/12 bg-white/[0.05]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold">
                      Gemini API ·{' '}
                      <span className={keyStatus.hasGeminiKey ? 'text-emerald-400' : 'opacity-65'}>
                        {keyStatus.hasGeminiKey ? 'Connected' : 'Not connected'}
                      </span>
                    </p>
                    <p className="text-[11px] opacity-70 mt-0.5">
                      Encrypted per-user on backend for video inspection and title generation.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <LiquidGlassButton
                      size="sm"
                      variant="secondary"
                      isLight={isLight}
                      liquidGlass={glassEnabled}
                      onClick={() => {
                        handleCloseDiscardPreview();
                        onOpenKeyOnboarding(2);
                      }}
                    >
                      {keyStatus.hasGeminiKey ? 'Update' : 'Connect'}
                    </LiquidGlassButton>
                    {keyStatus.hasGeminiKey && (
                      <LiquidGlassButton
                        size="sm"
                        variant="danger"
                        isLight={isLight}
                        liquidGlass={glassEnabled}
                        disabled={clearingTarget === 'gemini'}
                        onClick={() => handleClear('gemini')}
                        title="Disconnect Gemini key"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </LiquidGlassButton>
                    )}
                  </div>
                </div>

                {/* Connected Channels List */}
                <div className="space-y-2 pt-2">
                  <p className="text-xs font-bold opacity-80">Saved Channels ({channels.length})</p>
                  {channels.length === 0 ? (
                    <p className="text-xs opacity-65">
                      No channels synced yet. Connect Buffer above to sync your channels.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {channels.map((ch) => (
                        <div
                          key={ch.id}
                          className={`px-3 py-2 rounded-2xl border flex items-center justify-between gap-3 ${
                            isLight ? 'border-white/75 bg-white/55' : 'border-white/12 bg-white/[0.05]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <PlatformIcon service={ch.service} size={16} />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate">{ch.name}</p>
                              <p className="text-[10px] opacity-65 truncate">
                                {ch.handle || ch.service}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={removingChannelId === ch.id}
                            onClick={() => handleRemoveChannel(ch.id)}
                            className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/15 cursor-pointer shrink-0"
                            title="Remove channel from studio"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Backend Server URL */}
                <div
                  className={`p-3.5 rounded-2xl border space-y-2 ${
                    isLight ? 'border-white/75 bg-white/55' : 'border-white/12 bg-white/[0.05]'
                  }`}
                >
                  <p className="text-xs font-semibold">Studio Backend Server URL</p>
                  <div className="flex gap-2">
                    <LiquidGlassInput
                      type="url"
                      isLight={isLight}
                      liquidGlass={glassEnabled}
                      value={backendUrlInput}
                      onChange={(e) => {
                        setBackendUrlInput(e.target.value);
                        setBackendStatusMsg(null);
                      }}
                      placeholder="https://your-autobuffer-api.onrender.com"
                      containerClassName="flex-1"
                    />
                    <LiquidGlassButton
                      size="sm"
                      variant="primary"
                      isLight={isLight}
                      liquidGlass={glassEnabled}
                      disabled={isTestingBackend}
                      onClick={async () => {
                        setIsTestingBackend(true);
                        const res = await testAndSaveBackendUrl(backendUrlInput);
                        setIsTestingBackend(false);
                        setBackendStatusMsg(
                          res.success
                            ? 'Backend URL verified and active.'
                            : res.error || 'Could not reach backend URL.'
                        );
                        if (res.success) onRuntimeChanged?.();
                      }}
                    >
                      {isTestingBackend ? 'Testing...' : 'Apply'}
                    </LiquidGlassButton>
                  </div>
                  {backendStatusMsg && <p className="text-[11px] opacity-75">{backendStatusMsg}</p>}
                </div>
              </div>
            )}

            {activeTab === 'studio' && (
              <div className="space-y-4">
                <h3 className="text-xs font-extrabold opacity-80">Studio Identity</h3>

                <div className="flex items-center gap-4">
                  <div
                    className={`w-12 h-12 rounded-2xl font-black flex items-center justify-center text-lg overflow-hidden shrink-0 border ${
                      isLight
                        ? 'bg-slate-900 text-white border-black/10'
                        : 'bg-white text-slate-950 border-white/20'
                    }`}
                  >
                    {avatarUrl ? (
                      <img src={avatarUrl} alt="Avatar" className="w-full h-full object-cover" />
                    ) : (
                      <span>{appName.charAt(0) || 'B'}</span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <label className="px-3 py-1.5 rounded-xl border border-white/25 bg-white/10 hover:bg-white/20 text-xs font-semibold transition cursor-pointer flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Avatar</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleFileUpload}
                      />
                    </label>

                    {avatarUrl && (
                      <button
                        type="button"
                        onClick={() => setAvatarUrl('')}
                        className="text-xs opacity-75 hover:underline px-2 py-1 cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium opacity-75">
                      Studio Name
                    </label>
                    <LiquidGlassInput
                      type="text"
                      isLight={isLight}
                      liquidGlass={glassEnabled}
                      value={appName}
                      onChange={(e) => setAppName(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium opacity-75">
                      Subtitle
                    </label>
                    <LiquidGlassInput
                      type="text"
                      isLight={isLight}
                      liquidGlass={glassEnabled}
                      value={appSubtitle}
                      onChange={(e) => setAppSubtitle(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div
            className={`px-6 py-4 border-t flex items-center justify-between gap-3 ${
              isLight ? 'border-slate-900/10' : 'border-white/10'
            }`}
          >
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

            <div className="flex items-center gap-2">
              <LiquidGlassButton
                variant="ghost"
                size="sm"
                isLight={isLight}
                liquidGlass={glassEnabled}
                onClick={handleCloseDiscardPreview}
              >
                Close
              </LiquidGlassButton>

              {activeTab === 'appearance' && (
                <LiquidGlassButton
                  variant="primary"
                  size="md"
                  isLight={isLight}
                  liquidGlass={glassEnabled}
                  disabled={savingAppearance}
                  onClick={handleSaveAppearance}
                >
                  {savingAppearance ? 'Saving...' : 'Save Appearance'}
                </LiquidGlassButton>
              )}

              {activeTab === 'studio' && (
                <LiquidGlassButton
                  variant="primary"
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
