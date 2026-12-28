import React from 'react';
import { ArrowRight, Calendar, Layers, Sparkles } from 'lucide-react';
import { BufferPlusLogo } from '../../components/BufferPlusLogo';
import { useAppearance } from '../../context/AppearanceContext';

interface MobileWelcomeScreenProps {
  onSignIn: () => void;
  onCreateAccount: () => void;
  onExploreWebsite?: () => void;
}

export const MobileWelcomeScreen: React.FC<MobileWelcomeScreenProps> = ({
  onSignIn,
  onCreateAccount,
  onExploreWebsite,
}) => {
  const { isLight } = useAppearance();

  return (
    <div
      className={`min-h-screen w-full flex flex-col justify-between px-6 py-10 pt-safe pb-safe ${
        isLight ? 'bg-[#F5F5F7] text-[#111216]' : 'bg-[#0A0B0E] text-[#F5F6F8]'
      }`}
    >
      {/* Top Brand */}
      <div className="flex items-center gap-3">
        <div
          className={`w-10 h-10 rounded-[13px] flex items-center justify-center ${
            isLight ? 'bg-[#111216] text-white' : 'bg-white text-[#0A0B0E]'
          }`}
        >
          <BufferPlusLogo
            size={24}
            markColor={isLight ? '#FFFFFF' : '#0A0B0E'}
            sparkleColor={isLight ? '#FFFFFF' : '#0A0B0E'}
          />
        </div>
        <div>
          <div className="text-[16px] font-semibold tracking-[-0.02em] leading-tight">
            BufferPlus
          </div>
          <div className="text-[11.5px] opacity-60 leading-tight mt-0.5">
            Giving Buffer the tools it needs
          </div>
        </div>
      </div>

      {/* Middle Compact Value */}
      <div className="my-auto py-10 space-y-6">
        <div className="space-y-2.5">
          <h1 className="text-[30px] font-semibold tracking-[-0.03em] leading-[1.1]">
            Schedule across teams, from anywhere.
          </h1>
          <p className="text-[14.5px] leading-relaxed opacity-70 max-w-sm">
            Connect multiple Buffer accounts, review your publishing calendar, and generate AI-assisted titles and captions on mobile.
          </p>
        </div>

        <div className="space-y-3 pt-2">
          {[
            { icon: <Layers className="w-4 h-4" />, text: 'Shared team workspaces & multi-Buffer queues' },
            { icon: <Calendar className="w-4 h-4" />, text: 'Fast mobile calendar, library & post editor' },
            { icon: <Sparkles className="w-4 h-4" />, text: 'AI captions & SEO titles built right in' },
          ].map((item) => (
            <div key={item.text} className="flex items-center gap-3 text-[13.5px] opacity-85">
              <span
                className={`w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0 ${
                  isLight ? 'bg-black/[0.06]' : 'bg-white/[0.08]'
                }`}
              >
                {item.icon}
              </span>
              <span>{item.text}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom Thumb-Zone Actions */}
      <div className="space-y-3">
        <button
          type="button"
          onClick={onSignIn}
          className={`w-full min-h-[50px] rounded-[14px] font-semibold text-[15px] flex items-center justify-center gap-2 transition-opacity active:opacity-85 cursor-pointer ${
            isLight ? 'bg-[#111216] text-white' : 'bg-white text-[#0A0B0E]'
          }`}
        >
          <span>Sign In</span>
          <ArrowRight className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onCreateAccount}
          className={`w-full min-h-[50px] rounded-[14px] font-medium text-[15px] border transition-colors cursor-pointer ${
            isLight
              ? 'border-black/[0.14] text-[#111216] hover:bg-black/[0.04]'
              : 'border-white/[0.16] text-white hover:bg-white/[0.08]'
          }`}
        >
          Create Account
        </button>

        {onExploreWebsite && (
          <button
            type="button"
            onClick={onExploreWebsite}
            className="w-full py-2 text-[12.5px] opacity-55 hover:opacity-85 transition-opacity cursor-pointer"
          >
            View website & documentation
          </button>
        )}
      </div>
    </div>
  );
};
