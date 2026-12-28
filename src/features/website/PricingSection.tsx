import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, Check, Info } from 'lucide-react';
import {
  BILLING_PLANS,
  PLAN_COMPARISON_ROWS,
  PRICING_ORDER_NOTICE,
} from '../../../server/billingConfig';
import type { BillingComparisonRow, BillingInterval, BillingPlanConfig } from '../../types/platform';
import { fetchBillingPlans, startBillingCheckout } from '../../services/studioApi';
import { navigateToPath } from '../../utils/router';

interface PricingSectionProps {
  isAuthenticated: boolean;
  onNavigate?: (path: string) => void;
}

export const PricingSection: React.FC<PricingSectionProps> = ({ isAuthenticated, onNavigate }) => {
  const [interval, setInterval] = useState<BillingInterval>('monthly');
  const [plans, setPlans] = useState<BillingPlanConfig[]>(BILLING_PLANS);
  const [comparison, setComparison] = useState<BillingComparisonRow[]>(PLAN_COMPARISON_ROWS);
  const [pricingOrderNotice, setPricingOrderNotice] = useState<string>(PRICING_ORDER_NOTICE);
  const [providerConfigured, setProviderConfigured] = useState<boolean>(false);
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [checkoutNotice, setCheckoutNotice] = useState<string | null>(null);

  const go = (path: string) => {
    if (onNavigate) onNavigate(path);
    else navigateToPath(path);
  };

  useEffect(() => {
    let active = true;
    fetchBillingPlans()
      .then((res) => {
        if (!active || !res.success) return;
        if (Array.isArray(res.plans) && res.plans.length > 0) setPlans(res.plans);
        if (Array.isArray(res.comparison) && res.comparison.length > 0) setComparison(res.comparison);
        if (res.pricingOrderNotice) setPricingOrderNotice(res.pricingOrderNotice);
        setProviderConfigured(Boolean(res.providerConfigured));
      })
      .catch(() => {
        // Keep bundled fallback billing configuration offline
      });
    return () => {
      active = false;
    };
  }, []);

  const handlePlanAction = async (plan: BillingPlanConfig) => {
    setCheckoutNotice(null);

    if (plan.billingType === 'free') {
      go(isAuthenticated ? '/dashboard' : '/register');
      return;
    }

    if (plan.billingType === 'custom') {
      go('/contact?category=billing');
      return;
    }

    if (!isAuthenticated) {
      go(plan.ctaHref);
      return;
    }

    setLoadingPlan(plan.id);
    try {
      const res = await startBillingCheckout({
        planId: plan.id as 'creator' | 'pro',
        interval,
      });
      if (res.success && res.checkoutUrl) {
        window.location.href = res.checkoutUrl;
        return;
      }
      setCheckoutNotice(
        res.error ||
          'Paid checkout requires Stripe price configuration on the server. Free workspace features remain available.'
      );
    } catch {
      setCheckoutNotice('Could not reach billing service right now. Please try again later.');
    } finally {
      setLoadingPlan(null);
    }
  };

  return (
    <div className="space-y-12">
      {/* Billing Toggle & Clarification */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/50">
            Plans & Billing Cadence
          </p>
          <p className="text-sm text-white/75">
            Paid Creator and Pro plans include a <span className="text-white font-semibold tabular-nums">7-day</span> free trial.
          </p>
        </div>

        {/* Segmented Billing Period Switch */}
        <div
          className="inline-flex items-center p-1 rounded-full bg-white/[0.06] border border-white/[0.14] self-start sm:self-auto"
          role="group"
          aria-label="Billing interval"
        >
          <button
            type="button"
            onClick={() => setInterval('monthly')}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              interval === 'monthly' ? 'bg-white text-[#0C0D10]' : 'text-white/70 hover:text-white'
            }`}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setInterval('yearly')}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              interval === 'yearly' ? 'bg-white text-[#0C0D10]' : 'text-white/70 hover:text-white'
            }`}
          >
            Yearly
          </button>
        </div>
      </div>

      {checkoutNotice && (
        <div
          role="status"
          className="frosted-glass rounded-2xl border border-amber-400/30 bg-amber-500/10 px-5 py-4 flex items-start gap-3 text-sm text-amber-100"
        >
          <AlertCircle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-medium">{checkoutNotice}</p>
            <p className="text-xs text-amber-200/75">
              BufferPlus never fakes active paid subscriptions when live Stripe keys are unconfigured.
            </p>
          </div>
        </div>
      )}

      {/* 4 Pricing Tier Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
        {plans.map((plan) => {
          const priceDisplay =
            interval === 'yearly' ? plan.priceLabelYearly : plan.priceLabelMonthly;
          const periodSuffix =
            plan.billingType === 'custom'
              ? 'pricing'
              : interval === 'yearly'
              ? '/ year'
              : '/ month';

          return (
            <div
              key={plan.id}
              className={`rounded-3xl p-6 flex flex-col gap-6 border transition-colors ${
                plan.highlighted
                  ? 'frosted-glass border-white/30 shadow-[0_24px_60px_rgba(0,0,0,0.42)]'
                  : 'frosted-glass border-white/[0.12]'
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-lg font-semibold text-white">{plan.name}</h3>
                  {plan.trialDays && (
                    <span className="text-[11px] font-medium text-white/70 tabular-nums">
                      {plan.trialDays}-day trial
                    </span>
                  )}
                </div>

                <div className="flex items-baseline gap-1.5 pt-1">
                  <span className="text-3xl font-semibold text-white tabular-nums tracking-tight">
                    {priceDisplay}
                  </span>
                  <span className="text-xs text-white/55">{periodSuffix}</span>
                </div>

                <p className="text-xs sm:text-sm text-white/68 leading-relaxed">{plan.summary}</p>
              </div>

              <ul className="space-y-2.5 flex-1">
                {plan.features.map((feat, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-xs sm:text-sm text-white/80">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>

              <button
                type="button"
                disabled={loadingPlan === plan.id}
                onClick={() => handlePlanAction(plan)}
                className={`w-full inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold transition-all cursor-pointer disabled:opacity-60 ${
                  plan.highlighted
                    ? 'bg-white text-[#0C0D10] hover:bg-white/90'
                    : 'bg-white/[0.09] border border-white/[0.16] text-white hover:bg-white/[0.15]'
                }`}
              >
                <span>
                  {loadingPlan === plan.id
                    ? 'Preparing checkout...'
                    : isAuthenticated && plan.billingType === 'free'
                    ? 'Open Dashboard'
                    : plan.ctaLabel}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Transparent Billing & Order Clarification Box */}
      <div className="solid-surface rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 border border-white/[0.1]">
        <div className="flex items-start gap-3">
          <Info className="w-4 h-4 text-white/60 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs text-white/70 leading-relaxed">
            <p className="font-medium text-white/90">
              Pricing schedule note: {pricingOrderNotice}
            </p>
            <p>
              Billing status:{' '}
              {providerConfigured
                ? 'Stripe Checkout configured for 7-day trial subscriptions.'
                : 'Self-serve Free tier is live now; Stripe merchant checkout keys are awaiting live activation.'}{' '}
              Channel limits from Buffer itself also depend on your connected Buffer plan, and optional BYOK Gemini/OpenAI/DeepSeek usage follows your own API key quota.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => go('/contact?category=billing')}
          className="text-xs font-semibold text-white hover:underline shrink-0 self-start md:self-center cursor-pointer whitespace-nowrap"
        >
          Ask a billing question →
        </button>
      </div>

      {/* Full Feature Comparison Matrix */}
      <div className="frosted-glass rounded-3xl border border-white/[0.12] overflow-hidden">
        <div className="px-6 py-5 border-b border-white/[0.09]">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/50">
            Comparison
          </p>
          <h3 className="text-xl font-semibold text-white mt-1">
            Plan capability breakdown
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-white/[0.09] text-white/60">
                <th className="py-3.5 px-6 font-medium">Capability</th>
                <th className="py-3.5 px-4 font-semibold text-white">Free</th>
                <th className="py-3.5 px-4 font-semibold text-white">Creator</th>
                <th className="py-3.5 px-4 font-semibold text-white">Pro</th>
                <th className="py-3.5 px-6 font-semibold text-white">Business</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {comparison.map((row) => (
                <tr key={row.feature} className="hover:bg-white/[0.03] transition-colors">
                  <td className="py-3.5 px-6">
                    <p className="font-medium text-white">{row.feature}</p>
                    <p className="text-[11px] text-white/45">{row.category}</p>
                  </td>
                  <td className="py-3.5 px-4 text-white/75">{row.free}</td>
                  <td className="py-3.5 px-4 text-white/85">{row.creator}</td>
                  <td className="py-3.5 px-4 text-white/80">{row.pro}</td>
                  <td className="py-3.5 px-6 text-white/75">{row.business}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
