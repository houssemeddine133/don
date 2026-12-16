import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileCheck2,
  HandHeart,
  LockKeyhole,
  Scale,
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
    <div className="bg-[#F8FAF9] dark:bg-[#0D1411]">
      {/* 1. Humanitarian Hero Section with Photo Backdrop & High-Contrast Scrim */}
      <section className="relative overflow-hidden border-b border-[#DCE5DF] bg-[#124D33] text-white dark:border-[#25382F]">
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
          className="absolute inset-0 bg-gradient-to-r rtl:bg-gradient-to-l from-[#0C3522]/94 via-[#124D33]/86 to-[#176B45]/72"
        />

        <div className="relative mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8 lg:py-22">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-[#F4D078]">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>{t('hero.eyebrow')}</span>
            </p>

            <h1
              className="mt-4 font-display font-semibold tracking-tight text-white text-balance"
              style={{ fontSize: 'clamp(2.25rem, 4.4vw, 3.5rem)', lineHeight: 1.08 }}
            >
              {t('hero.headline')}
            </h1>

            <p className="mt-5 max-w-2xl text-base leading-relaxed text-[#E8F5ED] sm:text-lg">
              {t('hero.subheadline')}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button
                asChild
                size="lg"
                className="bg-[#D9A441] text-[#202A25] hover:bg-[#C69334] shadow-md font-semibold"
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
                className="border-white/75 bg-[#124D33]/65 text-white hover:bg-[#176B45] hover:text-white"
              >
                <Link to="/request-assistance">
                  <HandHeart className="h-4 w-4" />
                  {t('hero.requestHelp')}
                </Link>
              </Button>

              <Link
                to="/calculator"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-[#E8F5ED] underline-offset-4 hover:text-white hover:underline"
              >
                <Calculator className="h-4 w-4" />
                {t('hero.calculateZakat')}
              </Link>
            </div>
          </div>

          {/* Live Platform Impact Strip */}
          <div className="mt-12 grid grid-cols-2 divide-y divide-[#DCE5DF] overflow-hidden rounded-2xl border border-[#DCE5DF] bg-white text-[#202A25] shadow-md dark:divide-[#25382F] dark:border-[#25382F] dark:bg-[#131E19] dark:text-[#F2F6F3] sm:grid-cols-4 sm:divide-x sm:divide-y-0 rtl:sm:divide-x-reverse">
            <div className="p-5">
              <p className="text-xs font-medium text-[#526058] dark:text-[#B4C4BA]">
                {t('hero.statsTotalCollected')}
              </p>
              <p
                data-testid="hero-total-collected"
                className="mt-1 whitespace-nowrap font-display text-lg font-semibold text-[#176B45] dark:text-[#48B884] tabular-nums sm:text-xl"
              >
                {formatDzd(liveStats.totalCollectedDzd, locale)}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-[#526058] dark:text-[#B4C4BA]">
                {t('hero.statsBeneficiariesHelped')}
              </p>
              <p
                data-testid="hero-beneficiaries-helped"
                className="mt-1 font-display text-xl font-semibold text-[#202A25] dark:text-[#F2F6F3] tabular-nums"
              >
                {liveStats.beneficiariesHelpedCount}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-[#526058] dark:text-[#B4C4BA]">
                {t('hero.statsVerifiedCampaigns')}
              </p>
              <p
                data-testid="hero-verified-campaigns"
                className="mt-1 font-display text-xl font-semibold text-[#202A25] dark:text-[#F2F6F3] tabular-nums"
              >
                {liveStats.verifiedCampaignsCount}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-[#526058] dark:text-[#B4C4BA]">
                {t('home.completedTransfersLabel')}
              </p>
              <p className="mt-1 font-display text-xl font-semibold text-[#176B45] dark:text-[#48B884] tabular-nums">
                {liveStats.completedTransfersCount ?? liveStats.completedCampaignsCount}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Urgent Humanitarian Cases Highlight */}
      {urgentCases.length > 0 && (
        <section className="border-b border-[#DCE5DF] bg-[#E8F5ED]/60 dark:border-[#25382F] dark:bg-[#131E19]/60">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-semibold tracking-wide text-[#991B1B] dark:text-red-400">
                  {t('home.urgentEyebrow')}
                </p>
                <h2 className="mt-1.5 font-display text-2xl font-semibold tracking-tight text-[#176B45] dark:text-[#48B884] sm:text-3xl">
                  {t('home.urgentTitle')}
                </h2>
                <p className="mt-1.5 text-sm text-[#526058] dark:text-[#B4C4BA]">
                  {t('home.urgentSubtitle')}
                </p>
              </div>
              <Link
                to="/discover"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#176B45] hover:underline dark:text-[#48B884] whitespace-nowrap shrink-0"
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
                        <span className="font-mono text-[#526058] dark:text-[#B4C4BA]">
                          {item.wilaya}
                        </span>
                      </div>

                      <h3 className="text-base font-semibold leading-snug text-[#202A25] dark:text-[#F2F6F3]">
                        <Link
                          to={`/campaigns/${item.id}`}
                          className="hover:text-[#176B45] dark:hover:text-[#48B884]"
                        >
                          {item.title[locale]}
                        </Link>
                      </h3>

                      <div className="space-y-1.5 pt-1">
                        <div className="flex justify-between text-xs tabular-nums">
                          <span className="font-semibold text-[#176B45] dark:text-[#48B884]">
                            {formatDzd(item.pledgedAmountDzd, locale)}
                          </span>
                          <span className="text-[#526058] dark:text-[#B4C4BA]">{progress}%</span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-[#DCE5DF] dark:bg-[#25382F]">
                          <div
                            className="h-full rounded-full bg-[#176B45] dark:bg-[#228B5B]"
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                        <p className="flex items-center gap-1.5 text-xs text-[#526058] dark:text-[#B4C4BA] tabular-nums">
                          <Users className="h-3.5 w-3.5 text-[#176B45] dark:text-[#48B884]" />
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
      <section className="border-b border-[#DCE5DF] bg-white dark:border-[#25382F] dark:bg-[#0D1411]">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold tracking-wide text-[#176B45] dark:text-[#48B884]">
                {t('featured.eyebrow')}
              </p>
              <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#176B45] dark:text-[#48B884]">
                {t('featured.title')}
              </h2>
              <p className="mt-2 text-base leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
                {t('featured.subtitle')}
              </p>
            </div>
            <Link
              to="/discover"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#176B45] hover:underline dark:text-[#48B884] whitespace-nowrap shrink-0"
            >
              {t('featured.viewAll')}
              <ArrowRight className="h-4 w-4 rtl:rotate-180" />
            </Link>
          </div>

          <p className="mt-4 rounded-xl border border-[#DCE5DF] bg-[#F8FAF9] px-4 py-2.5 text-xs leading-relaxed text-[#526058] dark:border-[#25382F] dark:bg-[#131E19] dark:text-[#B4C4BA]">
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
        <section className="border-b border-[#DCE5DF] bg-[#F8FAF9] dark:border-[#25382F] dark:bg-[#0D1411]">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8 lg:py-16">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold tracking-wide text-[#176B45] dark:text-[#48B884]">
                {t('home.recentApprovedEyebrow')}
              </p>
              <h2 className="mt-1.5 font-display text-2xl font-semibold tracking-tight text-[#176B45] dark:text-[#48B884] sm:text-3xl">
                {t('home.recentApprovedTitle')}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
                {t('home.recentApprovedSubtitle')}
              </p>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {recentRequests.map((req) => (
                <Card key={req.id}>
                  <CardContent className="space-y-3 pt-6">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-[#176B45] dark:text-[#48B884]">
                        {req.referenceTicket}
                      </span>
                      <span className="inline-flex items-center gap-1 font-medium text-[#176B45] dark:text-[#48B884]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {t(`statuses.${req.status}`)}
                      </span>
                    </div>

                    <div className="text-sm font-semibold text-[#202A25] dark:text-[#F2F6F3]">
                      {t(`categories.${req.category}`)} · {req.wilaya}
                    </div>

                    <div className="flex items-center justify-between border-t border-[#DCE5DF] pt-3 text-xs dark:border-[#25382F]">
                      <span className="font-semibold text-[#176B45] dark:text-[#48B884] tabular-nums">
                        {formatDzd(req.requestedAmountDzd, locale)}
                      </span>
                      <span className="font-mono text-[#526058] dark:text-[#B4C4BA] tabular-nums">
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
      <section className="border-b border-[#DCE5DF] bg-white dark:border-[#25382F] dark:bg-[#0D1411]">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wide text-[#176B45] dark:text-[#48B884]">
              {t('howItWorks.eyebrow')}
            </p>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#176B45] dark:text-[#48B884]">
              {t('howItWorks.title')}
            </h2>
            <p className="mt-2 text-base leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
              {t('howItWorks.subtitle')}
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 border-t border-[#DCE5DF] pt-10 dark:border-[#25382F] md:grid-cols-3">
            {[
              { step: '01', title: t('howItWorks.step1Title'), body: t('howItWorks.step1Body') },
              { step: '02', title: t('howItWorks.step2Title'), body: t('howItWorks.step2Body') },
              { step: '03', title: t('howItWorks.step3Title'), body: t('howItWorks.step3Body') },
            ].map((item) => (
              <div
                key={item.step}
                className="space-y-3 rounded-2xl border border-[#DCE5DF] bg-[#F8FAF9] p-6 transition-shadow hover:shadow-sm dark:border-[#25382F] dark:bg-[#131E19]"
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#E8F5ED] font-mono text-xs font-bold text-[#176B45] dark:bg-[#176B45]/25 dark:text-[#48B884]">
                  {item.step}
                </span>
                <h3 className="text-lg font-semibold text-[#176B45] dark:text-[#48B884]">
                  {item.title}
                </h3>
                <p className="text-sm leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. Transparency & Impact Section (Recharts) */}
      <TransparencyImpactSection cases={cases} />

      {/* 7. Why Choose صدقتي & Verification / Fund Lifecycle */}
      <section className="border-b border-[#DCE5DF] bg-[#F8FAF9] dark:border-[#25382F] dark:bg-[#0D1411]">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wide text-[#8A5E0B] dark:text-[#D9A441]">
              {t('home.whyChooseEyebrow')}
            </p>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#176B45] dark:text-[#48B884]">
              {t('home.whyChooseTitle')}
            </h2>
            <p className="mt-2 text-base leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
              {t('home.whyChooseSubtitle')}
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardContent className="space-y-3 pt-6">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E8F5ED] text-[#176B45] dark:bg-[#176B45]/25 dark:text-[#48B884]">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <h3 className="text-base font-semibold text-[#202A25] dark:text-[#F2F6F3]">
                  {t('home.why1Title')}
                </h3>
                <p className="text-sm leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
                  {t('home.why1Body')}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="space-y-3 pt-6">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E8F5ED] text-[#176B45] dark:bg-[#176B45]/25 dark:text-[#48B884]">
                  <LockKeyhole className="h-5 w-5" />
                </div>
                <h3 className="text-base font-semibold text-[#202A25] dark:text-[#F2F6F3]">
                  {t('home.why2Title')}
                </h3>
                <p className="text-sm leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
                  {t('home.why2Body')}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="space-y-3 pt-6">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#D9A441]/20 text-[#8A5E0B] dark:bg-[#D9A441]/20 dark:text-[#F4D078]">
                  <Scale className="h-5 w-5" />
                </div>
                <h3 className="text-base font-semibold text-[#202A25] dark:text-[#F2F6F3]">
                  {t('home.why3Title')}
                </h3>
                <p className="text-sm leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
                  {t('home.why3Body')}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="space-y-3 pt-6">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E8F5ED] text-[#176B45] dark:bg-[#176B45]/25 dark:text-[#48B884]">
                  <FileCheck2 className="h-5 w-5" />
                </div>
                <h3 className="text-base font-semibold text-[#202A25] dark:text-[#F2F6F3]">
                  {t('home.why4Title')}
                </h3>
                <p className="text-sm leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
                  {t('home.why4Body')}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Honest 4-Stage Verification & Fund Custody Lifecycle */}
          <div className="mt-12 rounded-2xl border border-[#DCE5DF] bg-white p-6 shadow-xs dark:border-[#25382F] dark:bg-[#131E19] sm:p-8">
            <div className="flex flex-col justify-between gap-4 border-b border-[#DCE5DF] pb-5 dark:border-[#25382F] sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-semibold tracking-wide text-[#176B45] dark:text-[#48B884]">
                  {t('lifecycle.eyebrow')}
                </p>
                <h3 className="mt-1 font-display text-2xl font-semibold text-[#202A25] dark:text-[#F2F6F3]">
                  {t('lifecycle.title')}
                </h3>
              </div>
              <Link
                to="/transparency"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#176B45] hover:underline dark:text-[#48B884] whitespace-nowrap shrink-0"
              >
                {t('transparency.viewFullLedger')}
                <ArrowRight className="h-4 w-4 rtl:rotate-180" />
              </Link>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-[#DCE5DF] bg-[#F8FAF9] p-4 dark:border-[#25382F] dark:bg-[#0D1411]">
                <div className="flex items-center justify-between">
                  <Clock className="h-4 w-4 text-[#8A5E0B] dark:text-[#D9A441]" />
                  <span className="font-mono text-xs font-semibold text-[#526058] dark:text-[#B4C4BA]">
                    01
                  </span>
                </div>
                <h4 className="mt-3 text-sm font-semibold text-[#202A25] dark:text-[#F2F6F3]">
                  {t('lifecycle.stage1Title')}
                </h4>
                <p className="mt-1.5 text-xs leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
                  {t('lifecycle.stage1Body')}
                </p>
              </div>

              <div className="rounded-xl border border-[#DCE5DF] bg-[#F8FAF9] p-4 dark:border-[#25382F] dark:bg-[#0D1411]">
                <div className="flex items-center justify-between">
                  <ShieldCheck className="h-4 w-4 text-[#176B45] dark:text-[#48B884]" />
                  <span className="font-mono text-xs font-semibold text-[#526058] dark:text-[#B4C4BA]">
                    02
                  </span>
                </div>
                <h4 className="mt-3 text-sm font-semibold text-[#202A25] dark:text-[#F2F6F3]">
                  {t('lifecycle.stage2Title')}
                </h4>
                <p className="mt-1.5 text-xs leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
                  {t('lifecycle.stage2Body')}
                </p>
              </div>

              <div className="rounded-xl border border-[#DCE5DF] bg-[#F8FAF9] p-4 dark:border-[#25382F] dark:bg-[#0D1411]">
                <div className="flex items-center justify-between">
                  <CheckCircle2 className="h-4 w-4 text-[#176B45] dark:text-[#48B884]" />
                  <span className="font-mono text-xs font-semibold text-[#526058] dark:text-[#B4C4BA]">
                    03
                  </span>
                </div>
                <h4 className="mt-3 text-sm font-semibold text-[#202A25] dark:text-[#F2F6F3]">
                  {t('lifecycle.stage3Title')}
                </h4>
                <p className="mt-1.5 text-xs leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
                  {t('lifecycle.stage3Body')}
                </p>
              </div>

              <div className="rounded-xl border border-[#DCE5DF] bg-[#F8FAF9] p-4 dark:border-[#25382F] dark:bg-[#0D1411]">
                <div className="flex items-center justify-between">
                  <ClipboardCheck className="h-4 w-4 text-[#176B45] dark:text-[#48B884]" />
                  <span className="font-mono text-xs font-semibold text-[#526058] dark:text-[#B4C4BA]">
                    04
                  </span>
                </div>
                <h4 className="mt-3 text-sm font-semibold text-[#202A25] dark:text-[#F2F6F3]">
                  {t('lifecycle.stage4Title')}
                </h4>
                <p className="mt-1.5 text-xs leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
                  {t('lifecycle.stage4Body')}
                </p>
              </div>
            </div>

            <p className="mt-5 rounded-xl border border-[#DCE5DF] bg-[#E8F5ED]/60 px-4 py-3 text-xs leading-relaxed text-[#202A25] dark:border-[#25382F] dark:bg-[#176B45]/15 dark:text-[#E8F5ED]">
              {t('lifecycle.custodyNotice')}
            </p>
          </div>
        </div>
      </section>

      {/* 8. Verified Operational Baseline Statistics */}
      <section className="bg-[#124D33] text-white dark:bg-[#0B1912]">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8 lg:py-16">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wide text-[#F4D078]">
              {t('impact.eyebrow')}
            </p>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-white">
              {t('impact.title')}
            </h2>
            <p className="mt-2 text-base leading-relaxed text-[#E8F5ED]">
              {t('impact.subtitle')}
            </p>
          </div>

          <div className="mt-10 grid grid-cols-2 gap-8 border-t border-white/15 pt-10 lg:grid-cols-4">
            <div>
              <p className="font-display text-4xl font-semibold text-white tabular-nums">
                {t('impact.stat1Value')}
              </p>
              <p className="mt-2 text-sm text-[#E8F5ED]">{t('impact.stat1Label')}</p>
            </div>
            <div>
              <p className="font-display text-4xl font-semibold text-white tabular-nums">
                {t('impact.stat2Value')}
              </p>
              <p className="mt-2 text-sm text-[#E8F5ED]">{t('impact.stat2Label')}</p>
            </div>
            <div>
              <p className="font-display text-4xl font-semibold text-white tabular-nums">
                {liveStats.totalDonorsCount}
              </p>
              <p className="mt-2 text-sm text-[#E8F5ED]">{t('home.totalDonorsLabel')}</p>
            </div>
            <div>
              <p className="font-display text-4xl font-semibold text-white tabular-nums">
                {liveStats.verifiedCampaignsCount}
              </p>
              <p className="mt-2 text-sm text-[#E8F5ED]">{t('impact.stat4Label')}</p>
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
