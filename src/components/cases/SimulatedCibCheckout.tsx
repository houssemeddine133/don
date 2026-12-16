import { AlertCircle, CreditCard, Lock, ShieldCheck } from 'lucide-react';
import {
  DEMO_PAYMENT_NOTICE,
  FICTIONAL_CIB_TEST_PROFILES,
  getFictionalCibProfile,
} from '../../lib/demo-cib';
import { formatDzd } from '../../lib/utils';
import { useI18n } from '../../i18n/I18nContext';

interface SimulatedCibCheckoutProps {
  amountDzd: number;
  caseCode: string;
  selectedProfileId: string;
  onSelectProfile: (profileId: string) => void;
}

export function SimulatedCibCheckout({
  amountDzd,
  caseCode,
  selectedProfileId,
  onSelectProfile,
}: SimulatedCibCheckoutProps) {
  const { t, locale } = useI18n();
  const activeProfile = getFictionalCibProfile(selectedProfileId);

  return (
    <div
      data-testid="simulated-cib-checkout"
      className="space-y-3.5 rounded-xl border border-[#176B45]/30 bg-[#F8FAF9] p-4 dark:border-[#25382F] dark:bg-[#131E19]"
    >
      {/* Mandatory Clear Demo Notice */}
      <div
        role="status"
        className="flex items-start gap-2.5 rounded-lg border border-amber-400/70 bg-amber-50 px-3 py-2.5 text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/50 dark:text-amber-100"
      >
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
        <div className="space-y-0.5">
          <p className="text-xs font-bold tracking-tight" dir="ltr">
            {DEMO_PAYMENT_NOTICE}
          </p>
          <p className="text-[11px] leading-relaxed opacity-90">
            {t('discover.demoCibSubtitle')}
          </p>
        </div>
      </div>

      {/* Header + Amount */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE5DF] pb-2.5 dark:border-[#25382F]">
        <div className="flex items-center gap-2">
          <CreditCard className="h-4 w-4 text-[#176B45] dark:text-[#48B884]" />
          <span className="text-xs font-semibold text-[#202A25] dark:text-[#F2F6F3]">
            {t('discover.demoCibTitle')}
          </span>
        </div>
        <span className="font-mono text-xs font-semibold text-[#176B45] dark:text-[#48B884] tabular-nums">
          {caseCode} · {formatDzd(Number.isFinite(amountDzd) ? amountDzd : 0, locale)}
        </span>
      </div>

      {/* Selectable Fictional Test Card Profiles (no real bank inputs) */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-medium text-[#526058] dark:text-[#B4C4BA]">
          {t('discover.demoSelectProfile')}
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {FICTIONAL_CIB_TEST_PROFILES.map((profile) => {
            const active = profile.id === activeProfile.id;
            return (
              <button
                key={profile.id}
                type="button"
                onClick={() => onSelectProfile(profile.id)}
                className={`rounded-lg border px-2.5 py-2 text-start text-[11px] transition-colors cursor-pointer ${
                  active
                    ? 'border-[#176B45] bg-[#176B45] text-white'
                    : 'border-[#DCE5DF] bg-white text-[#202A25] hover:bg-[#E8F5ED] dark:border-[#25382F] dark:bg-[#0D1411] dark:text-[#F2F6F3] dark:hover:bg-[#192821]'
                }`}
              >
                <div className="font-semibold">{profile.label}</div>
                <div className="mt-0.5 font-mono text-[10px] opacity-85" dir="ltr">
                  {profile.maskedCard}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Virtual CIB Fictional Test Card Display */}
      <div className="rounded-xl bg-gradient-to-br from-[#0F3F29] via-[#176B45] to-[#202A25] p-4 text-white shadow-sm">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold tracking-wide text-[#F4D078]">
            SATIM · CIB TEST SANDBOX
          </span>
          <span className="rounded border border-white/25 bg-white/10 px-2 py-0.5 font-mono text-[10px]">
            {t('discover.demoModeBadge')}
          </span>
        </div>

        <div className="mt-4 font-mono text-base font-semibold tracking-widest" dir="ltr">
          {activeProfile.maskedCard}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 text-[11px]">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[#E8F5ED]/80">
              {t('discover.demoCardHolder')}
            </div>
            <div className="mt-0.5 font-medium">{activeProfile.holderName}</div>
          </div>
          <div className="text-end">
            <div className="text-[10px] uppercase tracking-wider text-[#E8F5ED]/80">
              {t('discover.demoCardExpiry')}
            </div>
            <div className="mt-0.5 font-mono" dir="ltr">
              {activeProfile.expiryDisplay}
            </div>
          </div>
        </div>

        <div className="mt-2.5 flex items-center justify-between border-t border-white/15 pt-2 text-[10px] text-[#E8F5ED]/85">
          <span>{activeProfile.bankName}</span>
          <span className="inline-flex items-center gap-1">
            <Lock className="h-3 w-3" />
            Sandbox Auth
          </span>
        </div>
      </div>

      {/* Explicit Guarantee: Zero real card data requested or stored */}
      <div className="flex items-start gap-2 text-[11px] text-[#526058] dark:text-[#B4C4BA]">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#176B45] dark:text-[#48B884]" />
        <span>{t('discover.demoNoRealCardNotice')}</span>
      </div>
    </div>
  );
}
