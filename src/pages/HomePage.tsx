import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Calculator, HandHeart } from 'lucide-react';
import { Button } from '../components/ui/button';
import { BeneficiaryCaseCard } from '../components/cases/BeneficiaryCaseCard';
import { PledgeDialog } from '../components/cases/PledgeDialog';
import { TransparencyImpactSection } from '../components/home/TransparencyImpactSection';
import { useI18n } from '../i18n/I18nContext';
import { INITIAL_VERIFIED_CASES } from '../data/cases';
import { formatDzd } from '../lib/utils';
import type { PlatformImpactStats, PublicBeneficiaryCase } from '../types/database';

export function HomePage() {
  const { t, locale } = useI18n();
  const [cases, setCases] = useState<PublicBeneficiaryCase[]>(INITIAL_VERIFIED_CASES);
  const [stats, setStats] = useState<PlatformImpactStats | null>(null);
  const [selectedCase, setSelectedCase] = useState<PublicBeneficiaryCase | null>(null);
  const [heroImgError, setHeroImgError] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/cases')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && Array.isArray(data?.cases)) {
          setCases(data.cases);
        }
        if (active && data?.stats) {
          setStats(data.stats);
        }
      })
      .catch(() => {
        // Keep baseline verified cases when offline
      });
    return () => {
      active = false;
    };
  }, []);

  const liveStats = useMemo<PlatformImpactStats>(() => {
    if (stats) return stats;
    return {
      totalCollectedDzd: cases.reduce((sum, c) => sum + c.pledgedAmountDzd, 0),
      totalDistributedDzd: 0,
      verifiedCampaignsCount: cases.filter((c) => c.status === 'verified' || c.status === 'funded').length,
      completedCampaignsCount: cases.filter((c) => c.status === 'funded').length,
      beneficiariesHelpedCount: cases.reduce(
        (sum, c) => sum + (c.beneficiariesHelped || c.householdDependents),
        0
      ),
      totalDonorsCount: 0,
    };
  }, [stats, cases]);

  const featuredCases = useMemo(() => {
    const featured = cases.filter((c) => c.isFeatured);
    return (featured.length >= 3 ? featured : cases).slice(0, 3);
  }, [cases]);

  const handlePledgeSuccess = (updatedCase: PublicBeneficiaryCase) => {
    setCases((prev) => prev.map((c) => (c.id === updatedCase.id ? updatedCase : c)));
    fetch('/api/cases')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.stats) setStats(data.stats);
      })
      .catch(() => {});
  };

  return (
    <div>
      {/* Hero Section */}
      <section className="border-b border-[#E2DDD3] bg-[#F7F4EE] dark:border-stone-800 dark:bg-stone-950">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8 lg:py-20">
          <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="flex flex-col justify-center lg:col-span-6">
              <p className="text-xs font-semibold tracking-wide text-[#A16207] dark:text-amber-400">
                {t('hero.eyebrow')}
              </p>

              <h1
                className="mt-4 font-display font-semibold tracking-tight text-[#065F46] dark:text-emerald-400 text-balance"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', lineHeight: 1.08 }}
              >
                {t('hero.headline')}
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-[#57534E] dark:text-stone-300 sm:text-lg">
                {t('hero.subheadline')}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Button asChild size="lg">
                  <Link to="/discover">
                    {t('hero.donateNow')}
                    <ArrowRight className="h-4 w-4 rtl:rotate-180" />
                  </Link>
                </Button>

                <Button asChild variant="secondary" size="lg">
                  <Link to="/request-assistance">
                    <HandHeart className="h-4 w-4" />
                    {t('hero.requestHelp')}
                  </Link>
                </Button>

                <Button asChild variant="outline" size="lg">
                  <Link to="/calculator">
                    <Calculator className="h-4 w-4" />
                    {t('hero.calculateZakat')}
                  </Link>
                </Button>
              </div>

              {/* Live Database Impact Strip */}
              <div className="mt-10 grid grid-cols-1 divide-y divide-[#D6CFC3] rounded-xl border border-[#E2DDD3] bg-white dark:divide-stone-800 dark:border-stone-800 dark:bg-stone-900 sm:grid-cols-3 sm:divide-x sm:divide-y-0 rtl:sm:divide-x-reverse">
                <div className="p-4">
                  <p className="text-xs font-medium text-[#57534E] dark:text-stone-400">
                    {t('hero.statsTotalCollected')}
                  </p>
                  <p
                    data-testid="hero-total-collected"
                    className="mt-1 whitespace-nowrap font-display text-lg font-semibold text-[#065F46] dark:text-emerald-400 tabular-nums sm:text-xl"
                  >
                    {formatDzd(liveStats.totalCollectedDzd, locale)}
                  </p>
                </div>
                <div className="p-4">
                  <p className="text-xs font-medium text-[#57534E] dark:text-stone-400">
                    {t('hero.statsVerifiedCampaigns')}
                  </p>
                  <p
                    data-testid="hero-verified-campaigns"
                    className="mt-1 font-display text-xl font-semibold text-[#1C1917] dark:text-stone-100 tabular-nums"
                  >
                    {liveStats.verifiedCampaignsCount}
                  </p>
                </div>
                <div className="p-4">
                  <p className="text-xs font-medium text-[#57534E] dark:text-stone-400">
                    {t('hero.statsBeneficiariesHelped')}
                  </p>
                  <p
                    data-testid="hero-beneficiaries-helped"
                    className="mt-1 font-display text-xl font-semibold text-[#1C1917] dark:text-stone-100 tabular-nums"
                  >
                    {liveStats.beneficiariesHelpedCount}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col lg:col-span-6">
              <div className="relative flex-1 overflow-hidden rounded-xl border border-[#E2DDD3] bg-[#EDE8DF] aspect-[16/10] dark:border-stone-800 dark:bg-stone-900 lg:aspect-auto lg:min-h-[420px]">
                {!heroImgError ? (
                  <img
                    src="/src/assets/images/hero_algeria_solidarity_1795735338721.jpg"
                    alt={t('hero.imageAlt')}
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgError(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#EDE8DF] to-[#D6CFC3] p-8 text-center">
                    <span className="font-display text-xl text-[#1C1917]">{t('brand')}</span>
                  </div>
                )}
              </div>
              <p className="mt-2.5 text-xs italic text-[#57534E] dark:text-stone-400">
                {t('hero.imageCaption')}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Campaigns */}
      <section className="border-b border-[#E2DDD3] bg-white dark:border-stone-800 dark:bg-stone-900/40">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold tracking-wide text-[#A16207] dark:text-amber-400">
                {t('featured.eyebrow')}
              </p>
              <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#065F46] dark:text-emerald-400">
                {t('featured.title')}
              </h2>
              <p className="mt-2 text-base leading-relaxed text-[#57534E] dark:text-stone-400">
                {t('featured.subtitle')}
              </p>
            </div>
            <Link
              to="/discover"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#065F46] hover:underline dark:text-emerald-400 whitespace-nowrap shrink-0"
            >
              {t('featured.viewAll')}
              <ArrowRight className="h-4 w-4 rtl:rotate-180" />
            </Link>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
            {featuredCases.map((item) => (
              <BeneficiaryCaseCard
                key={item.id}
                item={item}
                onSelectCase={(c) => setSelectedCase(c)}
              />
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="border-b border-[#E2DDD3] bg-[#F7F4EE] dark:border-stone-800 dark:bg-stone-950">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wide text-[#A16207] dark:text-amber-400">
              {t('howItWorks.eyebrow')}
            </p>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#065F46] dark:text-emerald-400">
              {t('howItWorks.title')}
            </h2>
            <p className="mt-2 text-base leading-relaxed text-[#57534E] dark:text-stone-400">
              {t('howItWorks.subtitle')}
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-8 border-t border-[#D6CFC3] pt-10 dark:border-stone-800 md:grid-cols-3">
            <div className="space-y-3">
              <h3 className="text-lg font-semibold text-[#1C1917] dark:text-stone-100">
                {t('howItWorks.step1Title')}
              </h3>
              <p className="text-sm leading-relaxed text-[#57534E] dark:text-stone-400">
                {t('howItWorks.step1Body')}
              </p>
            </div>
            <div className="space-y-3">
              <h3 className="text-lg font-semibold text-[#1C1917] dark:text-stone-100">
                {t('howItWorks.step2Title')}
              </h3>
              <p className="text-sm leading-relaxed text-[#57534E] dark:text-stone-400">
                {t('howItWorks.step2Body')}
              </p>
            </div>
            <div className="space-y-3">
              <h3 className="text-lg font-semibold text-[#1C1917] dark:text-stone-100">
                {t('howItWorks.step3Title')}
              </h3>
              <p className="text-sm leading-relaxed text-[#57534E] dark:text-stone-400">
                {t('howItWorks.step3Body')}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Transparency & Impact Section */}
      <TransparencyImpactSection cases={cases} />

      {/* Impact & Operational Baseline Statistics (zero fabricated metrics) */}
      <section className="bg-[#1C1917] text-white dark:bg-stone-900">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wide text-[#FCD34D]">
              {t('impact.eyebrow')}
            </p>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#6EE7B7]">
              {t('impact.title')}
            </h2>
            <p className="mt-2 text-base leading-relaxed text-[#D6CFC3]">
              {t('impact.subtitle')}
            </p>
          </div>

          <div className="mt-10 grid grid-cols-2 gap-8 border-t border-white/15 pt-10 lg:grid-cols-4">
            <div>
              <p className="font-display text-4xl font-semibold text-white tabular-nums">
                {t('impact.stat1Value')}
              </p>
              <p className="mt-2 text-sm text-[#D6CFC3]">{t('impact.stat1Label')}</p>
            </div>
            <div>
              <p className="font-display text-4xl font-semibold text-white tabular-nums">
                {t('impact.stat2Value')}
              </p>
              <p className="mt-2 text-sm text-[#D6CFC3]">{t('impact.stat2Label')}</p>
            </div>
            <div>
              <p className="font-display text-4xl font-semibold text-white tabular-nums">
                {t('impact.stat3Value')}
              </p>
              <p className="mt-2 text-sm text-[#D6CFC3]">{t('impact.stat3Label')}</p>
            </div>
            <div>
              <p className="font-display text-4xl font-semibold text-white tabular-nums">
                {liveStats.verifiedCampaignsCount}
              </p>
              <p className="mt-2 text-sm text-[#D6CFC3]">{t('impact.stat4Label')}</p>
            </div>
          </div>
        </div>
      </section>

      <PledgeDialog
        selectedCase={selectedCase}
        onClose={() => setSelectedCase(null)}
        onPledgeSuccess={handlePledgeSuccess}
      />
    </div>
  );
}
