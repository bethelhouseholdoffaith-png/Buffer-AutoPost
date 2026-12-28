import React, { useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Film,
  Home,
  LayoutGrid,
  Sparkles,
  TrendingUp,
  Upload,
} from 'lucide-react';
import { PlatformIcon } from '../../components/PlatformIcon';

type PreviewTabId = 'overview' | 'calendar' | 'video' | 'titles';

const PREVIEW_TABS: Array<{ id: PreviewTabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Workspace', icon: Home },
  { id: 'calendar', label: 'Calendar', icon: Calendar },
  { id: 'video', label: 'Video Analysis', icon: Film },
  { id: 'titles', label: 'AI Title Studio', icon: Sparkles },
];

export const DashboardProductPreview: React.FC = () => {
  const [activeTab, setActiveTab] = useState<PreviewTabId>('overview');

  return (
    <div className="frosted-glass rounded-[28px] border border-white/[0.15] shadow-[0_30px_80px_rgba(0,0,0,0.48)] overflow-hidden">
      {/* Window Chrome Header */}
      <div className="px-4 sm:px-6 py-3.5 border-b border-white/[0.09] bg-black/30 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-6 h-6 rounded-md bg-white text-[#0C0D10] flex items-center justify-center text-[10px] font-bold">
            B+
          </div>
          <span className="text-xs font-medium text-white/85">BufferPlus Workspace Preview</span>
          <span className="text-[11px] text-white/45 hidden sm:inline">· Product interface tour</span>
        </div>

        {/* Interactive Tab Switcher */}
        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Workspace preview views">
          {PREVIEW_TABS.map((tab) => {
            const IconComp = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  selected
                    ? 'bg-white text-[#0C0D10]'
                    : 'text-white/65 hover:text-white hover:bg-white/[0.08]'
                }`}
              >
                <IconComp className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Preview Body */}
      <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[340px]">
        {/* Left Compact Sidebar Replica */}
        <div className="hidden lg:flex lg:col-span-3 flex-col justify-between p-4 border-r border-white/[0.08] bg-black/20">
          <div className="space-y-1">
            {[
              { label: 'Home Overview', active: activeTab === 'overview', tab: 'overview' as const, icon: Home },
              { label: 'Content Library', active: false, tab: 'overview' as const, icon: LayoutGrid },
              { label: 'Calendar Grid', active: activeTab === 'calendar', tab: 'calendar' as const, icon: Calendar },
              { label: 'Analytics Viewer', active: false, tab: 'overview' as const, icon: TrendingUp },
              { label: 'Video & Gemini AI', active: activeTab === 'video', tab: 'video' as const, icon: Film },
              { label: 'Title Studio', active: activeTab === 'titles', tab: 'titles' as const, icon: Sparkles },
            ].map((item, i) => {
              const IconComp = item.icon;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => setActiveTab(item.tab)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-left transition-colors cursor-pointer ${
                    item.active ? 'bg-white/[0.12] text-white' : 'text-white/60 hover:text-white/90 hover:bg-white/[0.05]'
                  }`}
                >
                  <IconComp className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="rounded-xl border border-white/[0.1] bg-white/[0.04] p-3 space-y-1.5">
            <p className="text-[11px] font-medium text-white/80">Encrypted Key Vault</p>
            <p className="text-[11px] text-white/50 leading-relaxed">
              Buffer GraphQL & AI keys are stored encrypted per user on the backend.
            </p>
          </div>
        </div>

        {/* Right Interactive Canvas */}
        <div className="lg:col-span-9 p-5 sm:p-7 flex flex-col justify-between gap-6">
          {activeTab === 'overview' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/45">
                    Publishing Command Center
                  </p>
                  <h3 className="text-lg font-semibold text-white mt-0.5">
                    Next open Buffer queue slot ready
                  </h3>
                </div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-[#0C0D10] text-xs font-semibold">
                  <Upload className="w-3.5 h-3.5" />
                  Create Post
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="solid-surface rounded-2xl p-4 space-y-1.5">
                  <p className="text-[11px] text-white/50">Channel Sync</p>
                  <p className="text-sm font-semibold text-white">Buffer GraphQL API</p>
                  <div className="flex items-center gap-1.5 pt-1">
                    {['youtube', 'instagram', 'tiktok', 'linkedin'].map((svc) => (
                      <PlatformIcon key={svc} service={svc} size={18} />
                    ))}
                  </div>
                </div>

                <div className="solid-surface rounded-2xl p-4 space-y-1.5">
                  <p className="text-[11px] text-white/50">History Import</p>
                  <p className="text-sm font-semibold text-white">Verified sentAt Dates</p>
                  <p className="text-[11px] text-white/55">
                    Imports current-month published posts without fabricated dates.
                  </p>
                </div>

                <div className="solid-surface rounded-2xl p-4 space-y-1.5">
                  <p className="text-[11px] text-white/50">AI Assistance</p>
                  <p className="text-sm font-semibold text-white">Cloudflare + Gemini</p>
                  <p className="text-[11px] text-white/55">
                    Text drafting ready by default; BYOK Gemini inspects video files.
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'calendar' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/45">
                    Visual Calendar & Queue Slots
                  </p>
                  <h3 className="text-lg font-semibold text-white mt-0.5">
                    Inspect scheduled posts alongside published sentAt history
                  </h3>
                </div>
                <span className="text-xs font-mono text-white/60">Auto slot detection</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  { day: 'Mon', label: 'Published · YouTube', status: 'Sent via sentAt', active: false },
                  { day: 'Tue', label: 'Scheduled · Instagram', status: '14:00 Queue Slot', active: true },
                  { day: 'Wed', label: 'Next Open Slot', status: 'Available in Buffer', active: false },
                  { day: 'Thu', label: 'Scheduled · TikTok', status: '17:30 Custom Time', active: true },
                ].map((slot) => (
                  <div
                    key={slot.day}
                    className={`rounded-xl p-3.5 border space-y-2 ${
                      slot.active
                        ? 'bg-white/[0.08] border-white/25'
                        : 'bg-white/[0.03] border-white/[0.09]'
                    }`}
                  >
                    <p className="text-[11px] font-mono text-white/50">{slot.day}</p>
                    <p className="text-xs font-semibold text-white">{slot.label}</p>
                    <p className="text-[11px] text-white/55 flex items-center gap-1">
                      <Clock className="w-3 h-3 shrink-0" />
                      <span>{slot.status}</span>
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'video' && (
            <div className="space-y-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/45">
                  Upload Wizard & Video Analysis
                </p>
                <h3 className="text-lg font-semibold text-white mt-0.5">
                  Inspect real video dialogue and visuals via Gemini Files API
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="solid-surface rounded-2xl p-4 space-y-2">
                  <p className="text-xs font-semibold text-white">Supported Upload Pipeline</p>
                  <p className="text-xs text-white/65 leading-relaxed">
                    Upload MP4, MOV, or WebM clips up to 200 MB. Temporary media routes serve verified URLs only for Buffer ingestion.
                  </p>
                </div>
                <div className="solid-surface rounded-2xl p-4 space-y-2">
                  <p className="text-xs font-semibold text-white">Gemini Understanding</p>
                  <p className="text-xs text-white/65 leading-relaxed">
                    With your personal Gemini key, BufferPlus summarizes spoken dialogue and visual scenes into editable titles and captions.
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'titles' && (
            <div className="space-y-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/45">
                  YouTube SEO Title Studio
                </p>
                <h3 className="text-lg font-semibold text-white mt-0.5">
                  Generate and compare title variations across four AI providers
                </h3>
              </div>

              <div className="space-y-2.5">
                {[
                  {
                    provider: 'Cloudflare Workers AI',
                    mode: 'Included server-side',
                    detail: 'Instant title drafting, rewrites, captions, and variations without extra keys.',
                  },
                  {
                    provider: 'Google Gemini · OpenAI · DeepSeek',
                    mode: 'Bring Your Own Key (BYOK)',
                    detail: 'Encrypted server-side per user account; select your preferred generator in Title Studio.',
                  },
                ].map((item) => (
                  <div
                    key={item.provider}
                    className="solid-surface rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-white">{item.provider}</p>
                      <p className="text-xs text-white/60">{item.detail}</p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-300 shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {item.mode}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Honest Preview Disclaimer Footer */}
          <div className="pt-3 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/45">
            <span>Illustrative workspace walkthrough reflecting actual BufferPlus views.</span>
            <span>No synthetic metrics shown.</span>
          </div>
        </div>
      </div>
    </div>
  );
};
