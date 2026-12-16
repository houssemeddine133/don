import { useEffect, useState } from 'react';
import { FileText, ShieldCheck } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { TransparencyImpactSection } from '../components/home/TransparencyImpactSection';
import { useI18n } from '../i18n/I18nContext';
import { useSupabase } from '../contexts/SupabaseContext';
import { fetchTransparencySafe, type TransparencyPayload } from '../lib/campaign-client';
import { INITIAL_VERIFIED_CASES } from '../data/cases';
import { formatDzd } from '../lib/utils';

export function TransparencyPage() {
  const { t, locale } = useI18n();
  const { client: supabaseClient } = useSupabase();
  const [data, setData] = useState<TransparencyPayload | null>(null);

  useEffect(() => {
    let active = true;
    fetchTransparencySafe({ supabaseClient })
      .then((payload) => {
        if (active && payload) setData(payload);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [supabaseClient]);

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
      <div className="border-b border-[#DCE5DF] bg-[#EFF4F1] dark:border-[#25382F] dark:bg-[#0D1411]">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
          <p className="text-xs font-semibold tracking-wide text-[#8A5E0B] dark:text-[#D9A441]">
            {t('transparencyPage.eyebrow')}
          </p>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#176B45] dark:text-[#48B884] sm:text-4xl">
            {t('transparencyPage.title')}
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
            {t('transparencyPage.subtitle')}
          </p>

          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-2">
                <p className="text-xs font-medium text-[#526058] dark:text-[#B4C4BA]">
                  {t('transparencyPage.totalCollected')}
                </p>
              </CardHeader>
              <CardContent>
                <p className="font-display text-2xl font-semibold text-[#176B45] dark:text-[#48B884] tabular-nums">
                  {formatDzd(stats.totalCollectedDzd, locale)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <p className="text-xs font-medium text-[#526058] dark:text-[#B4C4BA]">
                  {t('transparencyPage.totalSpent')}
                </p>
              </CardHeader>
              <CardContent>
                <p className="font-display text-2xl font-semibold text-[#202A25] dark:text-[#F2F6F3] tabular-nums">
                  {formatDzd(stats.totalDistributedDzd, locale)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <p className="text-xs font-medium text-[#526058] dark:text-[#B4C4BA]">
                  {t('transparencyPage.activeCampaigns')}
                </p>
              </CardHeader>
              <CardContent>
                <p className="font-display text-2xl font-semibold text-[#202A25] dark:text-[#F2F6F3] tabular-nums">
                  {stats.verifiedCampaignsCount}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <p className="text-xs font-medium text-[#526058] dark:text-[#B4C4BA]">
                  {t('transparencyPage.completedCampaigns')}
                </p>
              </CardHeader>
              <CardContent>
                <p className="font-display text-2xl font-semibold text-[#202A25] dark:text-[#F2F6F3] tabular-nums">
                  {stats.completedCampaignsCount}
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      <TransparencyImpactSection cases={campaigns} showFullPageLink={false} />

      <div className="mx-auto max-w-6xl space-y-8 px-4 py-12 sm:px-6 lg:px-8">
        {/* Verification, Fund Custody & 4-Stage Case Lifecycle */}
        <Card>
          <CardHeader>
            <p className="text-xs font-semibold tracking-wide text-[#176B45] dark:text-[#48B884]">
              {t('lifecycle.eyebrow')}
            </p>
            <CardTitle className="text-xl text-[#202A25] dark:text-[#F2F6F3]">
              {t('lifecycle.title')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { num: '01', title: t('lifecycle.stage1Title'), body: t('lifecycle.stage1Body') },
                { num: '02', title: t('lifecycle.stage2Title'), body: t('lifecycle.stage2Body') },
                { num: '03', title: t('lifecycle.stage3Title'), body: t('lifecycle.stage3Body') },
                { num: '04', title: t('lifecycle.stage4Title'), body: t('lifecycle.stage4Body') },
              ].map((stage) => (
                <div
                  key={stage.num}
                  className="rounded-xl border border-[#DCE5DF] bg-[#F8FAF9] p-4 dark:border-[#25382F] dark:bg-[#0D1411]"
                >
                  <span className="font-mono text-xs font-bold text-[#176B45] dark:text-[#48B884]">
                    {stage.num}
                  </span>
                  <h3 className="mt-2 text-sm font-semibold text-[#202A25] dark:text-[#F2F6F3]">
                    {stage.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
                    {stage.body}
                  </p>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-[#DCE5DF] bg-[#E8F5ED]/60 p-4 text-xs leading-relaxed text-[#202A25] dark:border-[#25382F] dark:bg-[#176B45]/15 dark:text-[#E8F5ED]">
              {t('lifecycle.custodyNotice')}
            </div>
          </CardContent>
        </Card>

        {/* Expense Reports */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <FileText className="h-5 w-5 text-[#176B45] dark:text-[#48B884]" />
              {t('transparencyPage.expenseReportsTitle')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {!data?.updates?.length ? (
              <p className="text-sm text-[#526058] dark:text-[#B4C4BA]">
                {t('campaignDetail.noUpdates')}
              </p>
            ) : (
              <ul className="divide-y divide-[#DCE5DF] dark:divide-[#25382F]">
                {data.updates.map((u) => (
                  <li key={u.id} className="flex flex-col justify-between gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center">
                    <div>
                      <p className="text-sm font-semibold text-[#202A25] dark:text-[#F2F6F3]">
                        {u.title}
                      </p>
                      <p className="mt-1 text-xs text-[#526058] dark:text-[#B4C4BA]">{u.body}</p>
                      {u.documentName && (
                        <p className="mt-1 font-mono text-xs text-[#176B45] dark:text-[#48B884]">
                          {t('campaignDetail.documentAttached')}: {u.documentName}
                        </p>
                      )}
                    </div>
                    <div className="shrink-0 text-end">
                      <p className="font-semibold text-[#176B45] dark:text-[#48B884] tabular-nums">
                        {formatDzd(u.amountSpentDzd, locale)}
                      </p>
                      <p className="font-mono text-xs text-[#526058] dark:text-[#B4C4BA]">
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
                <p className="text-sm text-[#526058] dark:text-[#B4C4BA]">
                  {t('dashboards.noPledges')}
                </p>
              ) : (
                <ul className="divide-y divide-[#DCE5DF] dark:divide-[#25382F]">
                  {data.recentDonations.map((d) => (
                    <li key={d.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0 text-sm">
                      <div>
                        <p className="font-medium text-[#202A25] dark:text-[#F2F6F3]">
                          {d.donorDisplayName === 'Anonymous Donor'
                            ? t('campaignDetail.anonymousDonor')
                            : d.donorDisplayName}
                        </p>
                        <p className="font-mono text-xs text-[#526058] dark:text-[#B4C4BA]">
                          {d.receiptNumber} · {d.caseCode}
                        </p>
                      </div>
                      <span className="font-semibold text-[#176B45] dark:text-[#48B884] tabular-nums">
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
                <ShieldCheck className="h-5 w-5 text-[#176B45] dark:text-[#48B884]" />
                {t('transparencyPage.auditLogTitle')}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {!data?.auditTrail?.length ? (
                <p className="text-sm text-[#526058] dark:text-[#B4C4BA]">
                  {t('transparency.noData')}
                </p>
              ) : (
                <ul className="divide-y divide-[#DCE5DF] dark:divide-[#25382F]">
                  {data.auditTrail.map((log) => (
                    <li key={log.id} className="py-3 first:pt-0 last:pb-0 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-semibold text-[#176B45] dark:text-[#48B884]">
                          {log.action}
                        </span>
                        <span className="font-mono text-[#526058] dark:text-[#B4C4BA]">
                          {log.createdAt.slice(0, 10)}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-[#202A25] dark:text-[#F2F6F3]">{log.summary}</p>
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
