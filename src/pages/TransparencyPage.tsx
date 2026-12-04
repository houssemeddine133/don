import { useEffect, useState } from 'react';
import { FileText, ShieldCheck } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { TransparencyImpactSection } from '../components/home/TransparencyImpactSection';
import { useI18n } from '../i18n/I18nContext';
import { INITIAL_VERIFIED_CASES } from '../data/cases';
import { formatDzd } from '../lib/utils';
import type {
  CampaignUpdateRecord,
  PlatformImpactStats,
  PublicBeneficiaryCase,
} from '../types/database';

interface TransparencyPayload {
  stats: PlatformImpactStats;
  campaigns: PublicBeneficiaryCase[];
  updates: CampaignUpdateRecord[];
  recentDonations: Array<{
    id: string;
    receiptNumber: string;
    donorDisplayName: string;
    caseCode: string;
    amountDzd: number;
    pledgeKind: string;
    paymentMethod: string;
    status: string;
    createdAt: string;
  }>;
  auditTrail: Array<{
    id: string;
    action: string;
    entityType: string;
    summary: string;
    createdAt: string;
  }>;
}

export function TransparencyPage() {
  const { t, locale } = useI18n();
  const [data, setData] = useState<TransparencyPayload | null>(null);

  useEffect(() => {
    fetch('/api/transparency')
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (payload) setData(payload);
      })
      .catch(() => {});
  }, []);

  const campaigns = data?.campaigns || INITIAL_VERIFIED_CASES;
  const stats = data?.stats || {
    totalCollectedDzd: campaigns.reduce((s, c) => s + c.pledgedAmountDzd, 0),
    totalDistributedDzd: 0,
    verifiedCampaignsCount: campaigns.filter((c) => c.status === 'verified' || c.status === 'funded').length,
    completedCampaignsCount: campaigns.filter((c) => c.status === 'funded').length,
    beneficiariesHelpedCount: campaigns.reduce((s, c) => s + c.beneficiariesHelped, 0),
    totalDonorsCount: 0,
  };

  return (
    <div>
      <div className="border-b border-[#E2DDD3] bg-[#F7F4EE] dark:border-stone-800 dark:bg-stone-950">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
          <p className="text-xs font-semibold tracking-wide text-[#A16207] dark:text-amber-400">
            {t('transparencyPage.eyebrow')}
          </p>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#065F46] dark:text-emerald-400 sm:text-4xl">
            {t('transparencyPage.title')}
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-[#57534E] dark:text-stone-400">
            {t('transparencyPage.subtitle')}
          </p>

          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-2">
                <p className="text-xs font-medium text-[#57534E] dark:text-stone-400">
                  {t('transparencyPage.totalCollected')}
                </p>
              </CardHeader>
              <CardContent>
                <p className="font-display text-2xl font-semibold text-[#065F46] dark:text-emerald-400 tabular-nums">
                  {formatDzd(stats.totalCollectedDzd, locale)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <p className="text-xs font-medium text-[#57534E] dark:text-stone-400">
                  {t('transparencyPage.totalSpent')}
                </p>
              </CardHeader>
              <CardContent>
                <p className="font-display text-2xl font-semibold text-[#1C1917] dark:text-stone-100 tabular-nums">
                  {formatDzd(stats.totalDistributedDzd, locale)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <p className="text-xs font-medium text-[#57534E] dark:text-stone-400">
                  {t('transparencyPage.activeCampaigns')}
                </p>
              </CardHeader>
              <CardContent>
                <p className="font-display text-2xl font-semibold text-[#1C1917] dark:text-stone-100 tabular-nums">
                  {stats.verifiedCampaignsCount}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <p className="text-xs font-medium text-[#57534E] dark:text-stone-400">
                  {t('transparencyPage.completedCampaigns')}
                </p>
              </CardHeader>
              <CardContent>
                <p className="font-display text-2xl font-semibold text-[#1C1917] dark:text-stone-100 tabular-nums">
                  {stats.completedCampaignsCount}
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      <TransparencyImpactSection cases={campaigns} showFullPageLink={false} />

      <div className="mx-auto max-w-6xl space-y-8 px-4 py-12 sm:px-6 lg:px-8">
        {/* Expense Reports */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <FileText className="h-5 w-5 text-[#065F46] dark:text-emerald-400" />
              {t('transparencyPage.expenseReportsTitle')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {!data?.updates?.length ? (
              <p className="text-sm text-[#57534E] dark:text-stone-400">
                {t('campaignDetail.noUpdates')}
              </p>
            ) : (
              <ul className="divide-y divide-[#E2DDD3] dark:divide-stone-800">
                {data.updates.map((u) => (
                  <li key={u.id} className="flex flex-col justify-between gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center">
                    <div>
                      <p className="text-sm font-semibold text-[#1C1917] dark:text-stone-100">
                        {u.title}
                      </p>
                      <p className="mt-1 text-xs text-[#57534E] dark:text-stone-400">{u.body}</p>
                      {u.documentName && (
                        <p className="mt-1 font-mono text-xs text-[#065F46] dark:text-emerald-400">
                          {t('campaignDetail.documentAttached')}: {u.documentName}
                        </p>
                      )}
                    </div>
                    <div className="shrink-0 text-end">
                      <p className="font-semibold text-[#065F46] dark:text-emerald-400 tabular-nums">
                        {formatDzd(u.amountSpentDzd, locale)}
                      </p>
                      <p className="font-mono text-xs text-[#57534E] dark:text-stone-400">
                        {u.createdAt.slice(0, 10)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
          {/* Recent Contributions */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">{t('transparencyPage.recentLedgerTitle')}</CardTitle>
            </CardHeader>
            <CardContent>
              {!data?.recentDonations?.length ? (
                <p className="text-sm text-[#57534E] dark:text-stone-400">
                  {t('dashboards.noPledges')}
                </p>
              ) : (
                <ul className="divide-y divide-[#E2DDD3] dark:divide-stone-800">
                  {data.recentDonations.map((d) => (
                    <li key={d.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0 text-sm">
                      <div>
                        <p className="font-medium text-[#1C1917] dark:text-stone-100">
                          {d.donorDisplayName === 'Anonymous Donor'
                            ? t('campaignDetail.anonymousDonor')
                            : d.donorDisplayName}
                        </p>
                        <p className="font-mono text-xs text-[#57534E] dark:text-stone-400">
                          {d.receiptNumber} · {d.caseCode}
                        </p>
                      </div>
                      <span className="font-semibold text-[#065F46] dark:text-emerald-400 tabular-nums">
                        {formatDzd(d.amountDzd, locale)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Public Audit Trail */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <ShieldCheck className="h-5 w-5 text-[#065F46] dark:text-emerald-400" />
                {t('transparencyPage.auditLogTitle')}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {!data?.auditTrail?.length ? (
                <p className="text-sm text-[#57534E] dark:text-stone-400">
                  {t('transparency.noData')}
                </p>
              ) : (
                <ul className="divide-y divide-[#E2DDD3] dark:divide-stone-800">
                  {data.auditTrail.map((log) => (
                    <li key={log.id} className="py-3 first:pt-0 last:pb-0 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-semibold text-[#065F46] dark:text-emerald-400">
                          {log.action}
                        </span>
                        <span className="font-mono text-[#57534E] dark:text-stone-400">
                          {log.createdAt.slice(0, 10)}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-[#1C1917] dark:text-stone-200">{log.summary}</p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
