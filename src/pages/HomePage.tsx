import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CheckCircle2,
  HandHeart,
  Quote,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { BeneficiaryCaseCard } from '../components/cases/BeneficiaryCaseCard';
import { PledgeDialog } from '../components/cases/PledgeDialog';
import { TransparencyImpactSection } from '../components/home/TransparencyImpactSection';
import { useI18n } from '../i18n/I18nContext';
import { useSupabase } from '../contexts/SupabaseContext';
import { fetchPublicCampaignsSafe } from '../lib/campaign-client';
import { INITIAL_VERIFIED_CASES } from '../data/cases';
import { formatDzd } from '../lib/utils';
import type {
  PlatformImpactStats,
  PublicBeneficiaryCase,
  RecentApprovedRequestSummary,
} from '../types/database';

export function HomePage() {
  const { t, locale } = useI18n();
  const { client: supabaseClient } = useSupabase();
  const [cases, setCases] = useState<PublicBeneficiaryCase[]>(INITIAL_VERIFIED_CASES);
  const [stats, setStats] = useState<PlatformImpactStats | null>(null);
  const [recentRequests, setRecentRequests] = useState<RecentApprovedRequestSummary[]>([]);
  const [selectedCase, setSelectedCase] = useState<PublicBeneficiaryCase | null>(null);
  const [heroImgError, setHeroImgError] = useState(false);

  useEffect(() => {
    let active = true;
    fetchPublicCampaignsSafe({ supabaseClient })
      .then((data) => {
        if (!active) return;
        setCases(data.cases);
        if (data.stats) setStats(data.stats);
        setRecentRequests(data.recentApprovedRequests);
      })
      .catch(() => {
        // Keep baseline verified cases when offline
      });
    return () => {
      active = false;
    };
  }, [supabaseClient]);

  const liveStats = useMemo<PlatformImpactStats>(() => {
    if (stats) return stats;
    return {
      totalCollectedDzd: cases.reduce((sum, c) => sum + c.pledgedAmountDzd, 0),
      totalDistributedDzd: 0,
      verifiedCampaignsCount: cases.length,
      completedCampaignsCount: cases.filter(
        (c) => c.status === 'funded' || c.status === 'goal_reached' || c.status === 'transfer_completed'
      ).length,
      beneficiariesHelpedCount: cases.reduce(
        (sum, c) => sum + (c.beneficiariesHelped || c.householdDependents),
        0
      ),
      totalDonorsCount: cases.reduce((sum, c) => sum + (c.donorsCount || 0), 0),
    };
  }, [stats, cases]);

  const featuredCases = useMemo(() => {
    const pillarOrder = ['case-alg-eld-010', 'case-alg-fod-003', 'case-alg-edu-002', 'case-alg-fam-004'];
    const featured = cases.filter((c) => c.isFeatured);
    const pool = featured.length >= 4 ? featured : cases;
    const sorted = [...pool].sort((a, b) => {
      const idxA = pillarOrder.indexOf(a.id);
      const idxB = pillarOrder.indexOf(b.id);
      const rankA = idxA === -1 ? 99 : idxA;
      const rankB = idxB === -1 ? 99 : idxB;
      return rankA - rankB;
    });
    return sorted.slice(0, 4);
  }, [cases]);

  const urgentCases = useMemo(() => {
    return cases
      .filter((c) => c.urgency === 'emergency' || c.urgency === 'urgent')
      .slice(0, 3);
  }, [cases]);

  const handlePledgeSuccess = (updatedCase: PublicBeneficiaryCase) => {
    setCases((prev) => prev.map((c) => (c.id === updatedCase.id ? updatedCase : c)));
    fetchPublicCampaignsSafe({ supabaseClient })
      .then((data) => {
        if (data.stats) setStats(data.stats);
        if (Array.isArray(data.recentApprovedRequests)) {
          setRecentRequests(data.recentApprovedRequests);
        }
      })
      .catch(() => {});
  };

  return (
    <div className="bg-[#FAFAF9] dark:bg-stone-950">
      {/* 1. Humanitarian Hero Section with Photo Backdrop & High-Contrast Scrim */}
      <section className="relative overflow-hidden border-b border-[#E4E4E7] bg-[#043927] text-white dark:border-stone-800">
        {!heroImgError && (
          <img
            src="/src/assets/images/sadaqati_hero_solidarity_1797358990844.jpg"
            alt={t('hero.imageAlt')}
            referrerPolicy="no-referrer"
            onError={() => setHeroImgError(true)}
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#022C22]/92 via-[#064E3B]/84 to-[#065F46]/68"
        />

        <div className="relative mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8 lg:py-22">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-[#A7F3D0]">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>{t('hero.eyebrow')}</span>
            </p>

            <h1
              className="mt-4 font-display font-semibold tracking-tight text-white text-balance"
              style={{ fontSize: 'clamp(2.25rem, 4.4vw, 3.5rem)', lineHeight: 1.08 }}
            >
              {t('hero.headline')}
            </h1>

            <p className="mt-5 max-w-2xl text-base leading-relaxed text-[#ECFDF5]/95 sm:text-lg">
              {t('hero.subheadline')}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button
                asChild
                size="lg"
                className="bg-white text-[#065F46] hover:bg-[#ECFDF5] shadow-md"
              >
                <Link to="/discover">
                  {t('hero.donateNow')}
                  <ArrowRight className="h-4 w-4 rtl:rotate-180" />
                </Link>
              </Button>

              <Button
                asChild
                size="lg"
                variant="outline"
                className="border-white/70 bg-[#065F46]/60 text-white hover:bg-[#047857] hover:text-white"
              >
                <Link to="/request-assistance">
                  <HandHeart className="h-4 w-4" />
                  {t('hero.requestHelp')}
                </Link>
              </Button>

              <Link
                to="/calculator"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-[#D1FAE5] underline-offset-4 hover:text-white hover:underline"
              >
                <Calculator className="h-4 w-4" />
                {t('hero.calculateZakat')}
              </Link>
            </div>
          </div>

          {/* Live Platform Impact Strip */}
          <div className="mt-12 grid grid-cols-2 divide-y divide-[#E4E4E7] overflow-hidden rounded-xl border border-[#E4E4E7] bg-white text-[#18181B] shadow-md dark:divide-stone-800 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-100 sm:grid-cols-4 sm:divide-x sm:divide-y-0 rtl:sm:divide-x-reverse">
            <div className="p-5">
              <p className="text-xs font-medium text-[#52525B] dark:text-stone-400">
                {t('hero.statsTotalCollected')}
              </p>
              <p
                data-testid="hero-total-collected"
                className="mt-1 whitespace-nowrap font-display text-lg font-semibold text-[#065F46] dark:text-emerald-400 tabular-nums sm:text-xl"
              >
                {formatDzd(liveStats.totalCollectedDzd, locale)}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-[#52525B] dark:text-stone-400">
                {t('hero.statsBeneficiariesHelped')}
              </p>
              <p
                data-testid="hero-beneficiaries-helped"
                className="mt-1 font-display text-xl font-semibold text-[#18181B] dark:text-stone-100 tabular-nums"
              >
                {liveStats.beneficiariesHelpedCount}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-[#52525B] dark:text-stone-400">
                {t('hero.statsVerifiedCampaigns')}
              </p>
              <p
                data-testid="hero-verified-campaigns"
                className="mt-1 font-display text-xl font-semibold text-[#18181B] dark:text-stone-100 tabular-nums"
              >
                {liveStats.verifiedCampaignsCount}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-[#52525B] dark:text-stone-400">
                {t('home.completedTransfersLabel')}
              </p>
              <p className="mt-1 font-display text-xl font-semibold text-[#065F46] dark:text-emerald-400 tabular-nums">
                {liveStats.completedTransfersCount ?? 1}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Urgent Humanitarian Cases Highlight */}
      {urgentCases.length > 0 && (
        <section className="border-b border-[#E4E4E7] bg-[#ECFDF5]/55 dark:border-stone-800 dark:bg-emerald-950/15">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-semibold tracking-wide text-[#991B1B] dark:text-red-400">
                  {t('home.urgentEyebrow')}
                </p>
                <h2 className="mt-1.5 font-display text-2xl font-semibold tracking-tight text-[#065F46] dark:text-emerald-400 sm:text-3xl">
                  {t('home.urgentTitle')}
                </h2>
                <p className="mt-1.5 text-sm text-[#52525B] dark:text-stone-400">
                  {t('home.urgentSubtitle')}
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

            <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-3">
              {urgentCases.map((item) => {
                const progress = Math.min(
                  100,
                  Math.round((item.pledgedAmountDzd / Math.max(1, item.targetAmountDzd)) * 100)
                );
                return (
                  <Card key={item.id} className="flex flex-col justify-between">
                    <CardContent className="space-y-3 pt-6">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-1 font-semibold text-[#991B1B] dark:text-red-400">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          {t(`urgencies.${item.urgency}`)}
                        </span>
                        <span className="font-mono text-[#52525B] dark:text-stone-400">
                          {item.wilaya}
                        </span>
                      </div>

                      <h3 className="text-base font-semibold leading-snug text-[#18181B] dark:text-stone-100">
                        <Link
                          to={`/campaigns/${item.id}`}
                          className="hover:text-[#065F46] dark:hover:text-emerald-400"
                        >
                          {item.title[locale]}
                        </Link>
                      </h3>

                      <div className="space-y-1.5 pt-1">
                        <div className="flex justify-between text-xs tabular-nums">
                          <span className="font-semibold text-[#065F46] dark:text-emerald-400">
                            {formatDzd(item.pledgedAmountDzd, locale)}
                          </span>
                          <span className="text-[#52525B] dark:text-stone-400">{progress}%</span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-[#E4E4E7] dark:bg-stone-800">
                          <div
                            className="h-full rounded-full bg-[#065F46] dark:bg-emerald-500"
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                        <p className="flex items-center gap-1.5 text-xs text-[#52525B] dark:text-stone-400 tabular-nums">
                          <Users className="h-3.5 w-3.5 text-[#065F46] dark:text-emerald-400" />
                          {item.donorsCount} {t('featured.donorsCount')}
                        </p>
                      </div>

                      <div className="pt-2">
                        <Button asChild size="sm" className="w-full">
                          <Link to={`/donate/${item.id}`}>{t('featured.viewCase')}</Link>
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* 3. Active Donation Campaigns */}
      <section className="border-b border-[#E4E4E7] bg-white dark:border-stone-800 dark:bg-stone-900/40">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold tracking-wide text-[#047857] dark:text-emerald-400">
                {t('featured.eyebrow')}
              </p>
              <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#065F46] dark:text-emerald-400">
                {t('featured.title')}
              </h2>
              <p className="mt-2 text-base leading-relaxed text-[#52525B] dark:text-stone-400">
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

          <p className="mt-4 rounded-xl border border-[#E4E4E7] bg-[#FAFAF9] px-4 py-2.5 text-xs leading-relaxed text-[#52525B] dark:border-stone-800 dark:bg-stone-900 dark:text-stone-400">
            {t('featured.illustrativeSectionNote')}
          </p>

          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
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

      {/* 4. Recently Approved Requests (Anonymized, Zero PII) */}
      {recentRequests.length > 0 && (
        <section className="border-b border-[#E4E4E7] bg-[#FAFAF9] dark:border-stone-800 dark:bg-stone-950">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8 lg:py-16">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold tracking-wide text-[#047857] dark:text-emerald-400">
                {t('home.recentApprovedEyebrow')}
              </p>
              <h2 className="mt-1.5 font-display text-2xl font-semibold tracking-tight text-[#065F46] dark:text-emerald-400 sm:text-3xl">
                {t('home.recentApprovedTitle')}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#52525B] dark:text-stone-400">
                {t('home.recentApprovedSubtitle')}
              </p>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {recentRequests.map((req) => (
                <Card key={req.id}>
                  <CardContent className="space-y-3 pt-6">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-[#065F46] dark:text-emerald-400">
                        {req.referenceTicket}
                      </span>
                      <span className="inline-flex items-center gap-1 font-medium text-[#047857] dark:text-emerald-300">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {t(`statuses.${req.status}`)}
                      </span>
                    </div>

                    <div className="text-sm font-semibold text-[#18181B] dark:text-stone-100">
                      {t(`categories.${req.category}`)} · {req.wilaya}
                    </div>

                    <div className="flex items-center justify-between border-t border-[#E4E4E7] pt-3 text-xs dark:border-stone-800">
                      <span className="font-semibold text-[#065F46] dark:text-emerald-400 tabular-nums">
                        {formatDzd(req.requestedAmountDzd, locale)}
                      </span>
                      <span className="font-mono text-[#52525B] dark:text-stone-400 tabular-nums">
                        {req.createdAt.slice(0, 10)}
                      </span>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 5. How It Works */}
      <section className="border-b border-[#E4E4E7] bg-white dark:border-stone-800 dark:bg-stone-900/30">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wide text-[#047857] dark:text-emerald-400">
              {t('howItWorks.eyebrow')}
            </p>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#065F46] dark:text-emerald-400">
              {t('howItWorks.title')}
            </h2>
            <p className="mt-2 text-base leading-relaxed text-[#52525B] dark:text-stone-400">
              {t('howItWorks.subtitle')}
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-8 border-t border-[#E4E4E7] pt-10 dark:border-stone-800 md:grid-cols-3">
            <div className="space-y-3 rounded-xl border border-[#E4E4E7] bg-[#FAFAF9] p-6 dark:border-stone-800 dark:bg-stone-900">
              <h3 className="text-lg font-semibold text-[#065F46] dark:text-emerald-400">
                {t('howItWorks.step1Title')}
              </h3>
              <p className="text-sm leading-relaxed text-[#52525B] dark:text-stone-400">
                {t('howItWorks.step1Body')}
              </p>
            </div>
            <div className="space-y-3 rounded-xl border border-[#E4E4E7] bg-[#FAFAF9] p-6 dark:border-stone-800 dark:bg-stone-900">
              <h3 className="text-lg font-semibold text-[#065F46] dark:text-emerald-400">
                {t('howItWorks.step2Title')}
              </h3>
              <p className="text-sm leading-relaxed text-[#52525B] dark:text-stone-400">
                {t('howItWorks.step2Body')}
              </p>
            </div>
            <div className="space-y-3 rounded-xl border border-[#E4E4E7] bg-[#FAFAF9] p-6 dark:border-stone-800 dark:bg-stone-900">
              <h3 className="text-lg font-semibold text-[#065F46] dark:text-emerald-400">
                {t('howItWorks.step3Title')}
              </h3>
              <p className="text-sm leading-relaxed text-[#52525B] dark:text-stone-400">
                {t('howItWorks.step3Body')}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 6. Transparency & Impact Section (Recharts) */}
      <TransparencyImpactSection cases={cases} />

      {/* 7. Testimonials */}
      <section className="border-b border-[#E4E4E7] bg-[#FAFAF9] dark:border-stone-800 dark:bg-stone-950">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wide text-[#047857] dark:text-emerald-400">
              {t('home.testimonialsEyebrow')}
            </p>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#065F46] dark:text-emerald-400">
              {t('home.testimonialsTitle')}
            </h2>
            <p className="mt-2 text-base leading-relaxed text-[#52525B] dark:text-stone-400">
              {t('home.testimonialsSubtitle')}
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
            {[1, 2, 3].map((idx) => (
              <Card key={idx}>
                <CardContent className="flex h-full flex-col justify-between space-y-5 pt-6">
                  <div>
                    <Quote className="h-5 w-5 text-[#065F46]/60 dark:text-emerald-400/70" />
                    <p className="mt-3 text-sm leading-relaxed text-[#18181B] dark:text-stone-200">
                      “{t(`home.testimonial${idx}Quote`)}”
                    </p>
                  </div>
                  <div className="border-t border-[#E4E4E7] pt-4 dark:border-stone-800">
                    <p className="text-sm font-semibold text-[#065F46] dark:text-emerald-400">
                      {t(`home.testimonial${idx}Author`)}
                    </p>
                    <p className="text-xs text-[#52525B] dark:text-stone-400">
                      {t(`home.testimonial${idx}Role`)}
                    </p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* 8. Verified Operational Baseline Statistics */}
      <section className="bg-[#064E3B] text-white dark:bg-stone-900">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8 lg:py-16">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wide text-[#A7F3D0]">
              {t('impact.eyebrow')}
            </p>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-white">
              {t('impact.title')}
            </h2>
            <p className="mt-2 text-base leading-relaxed text-[#D1FAE5]">
              {t('impact.subtitle')}
            </p>
          </div>

          <div className="mt-10 grid grid-cols-2 gap-8 border-t border-white/15 pt-10 lg:grid-cols-4">
            <div>
              <p className="font-display text-4xl font-semibold text-white tabular-nums">
                {t('impact.stat1Value')}
              </p>
              <p className="mt-2 text-sm text-[#D1FAE5]">{t('impact.stat1Label')}</p>
            </div>
            <div>
              <p className="font-display text-4xl font-semibold text-white tabular-nums">
                {t('impact.stat2Value')}
              </p>
              <p className="mt-2 text-sm text-[#D1FAE5]">{t('impact.stat2Label')}</p>
            </div>
            <div>
              <p className="font-display text-4xl font-semibold text-white tabular-nums">
                {liveStats.totalDonorsCount}
              </p>
              <p className="mt-2 text-sm text-[#D1FAE5]">{t('home.totalDonorsLabel')}</p>
            </div>
            <div>
              <p className="font-display text-4xl font-semibold text-white tabular-nums">
                {liveStats.verifiedCampaignsCount}
              </p>
              <p className="mt-2 text-sm text-[#D1FAE5]">{t('impact.stat4Label')}</p>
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
