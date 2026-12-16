import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, LockKeyhole, ShieldCheck } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { NotificationsPanel, ProfileEditorCard } from '../components/dashboard/AccountPanels';
import { useI18n } from '../i18n/I18nContext';
import { useAuth } from '../contexts/AuthContext';
import {
  getDashboardSummary,
  markNotificationAsRead,
} from '../services/assistanceService';
import { formatDzd } from '../lib/utils';
import type {
  AssistanceRequestRecord,
  BeneficiaryTransferRecord,
  CaseStatus,
  NotificationRecord,
} from '../types/database';

function getStageIndex(status: CaseStatus): number {
  switch (status) {
    case 'pending_review':
    case 'draft':
      return 0;
    case 'approved':
    case 'verified':
      return 1;
    case 'fundraising':
      return 2;
    case 'goal_reached':
    case 'funded':
      return 3;
    case 'transfer_completed':
    case 'closed':
      return 4;
    case 'rejected':
      return -1;
    default:
      return 0;
  }
}

export function BeneficiaryDashboardPage() {
  const { t, locale } = useI18n();
  const { user, token, logout, startPreviewSession, isSessionRestoring } = useAuth();
  const [requests, setRequests] = useState<AssistanceRequestRecord[]>([]);
  const [transfers, setTransfers] = useState<BeneficiaryTransferRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(false);

  // Load beneficiary assistance requests, payout transfers, and notifications
  useEffect(() => {
    if (!token || user?.role !== 'beneficiary') return;
    setLoading(true);
    getDashboardSummary<{
      role?: string;
      requests?: AssistanceRequestRecord[];
      transfers?: BeneficiaryTransferRecord[];
      notifications?: NotificationRecord[];
    }>(token)
      .then((data) => {
        if (data?.role === 'beneficiary') {
          setRequests(data.requests || []);
          setTransfers(data.transfers || []);
          setNotifications(data.notifications || []);
        }
      })
      .finally(() => setLoading(false));
  }, [token, user]);

  const handleMarkRead = async (id: string) => {
    if (!token) return;
    await markNotificationAsRead(id, token);
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  };

  const stageLabels = [
    t('requestAid.stageSubmitted'),
    t('requestAid.stageApproved'),
    t('requestAid.stageFundraising'),
    t('requestAid.stageGoalReached'),
    t('requestAid.stageTransferCompleted'),
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-[#DCE5DF] pb-6 dark:border-[#25382F] sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#176B45] dark:text-[#48B884]">
            {t('dashboards.beneficiaryTitle')}
          </h1>
          <p className="mt-1.5 text-sm text-[#526058] dark:text-[#B4C4BA]">
            {t('dashboards.beneficiarySubtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm">
            <Link to="/request-assistance">{t('nav.requestAid')}</Link>
          </Button>
          {user ? (
            <Button type="button" size="sm" variant="secondary" onClick={logout}>
              {t('auth.signOut')}
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => startPreviewSession('beneficiary')}
            >
              {t('auth.quickPreviewBeneficiary')}
            </Button>
          )}
        </div>
      </div>

      {!isSessionRestoring && !user && (
        <div className="mt-6 rounded-xl border border-[#DCE5DF] bg-[#EFF4F1] p-4 text-sm text-[#202A25] dark:border-[#25382F] dark:bg-[#131E19] dark:text-[#F2F6F3]">
          {t('dashboards.authRequired')}{' '}
          <Link to="/login" className="font-semibold text-[#176B45] underline dark:text-[#48B884]">
            {t('nav.signIn')}
          </Link>
        </div>
      )}

      {/* Assistance Requests with 6-stage lifecycle tracker */}
      <Card className="mt-8">
        <CardHeader>
          <CardTitle>{t('dashboards.myRequests')}</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-[#526058] dark:text-[#B4C4BA]">Loading...</p>
          ) : requests.length === 0 ? (
            <div className="space-y-4 py-6 text-center">
              <p className="text-sm text-[#526058] dark:text-[#B4C4BA]">
                {t('dashboards.noRequests')}
              </p>
              <Button asChild>
                <Link to="/request-assistance">{t('nav.requestAid')}</Link>
              </Button>
            </div>
          ) : (
            <ul className="divide-y divide-[#DCE5DF] dark:divide-[#25382F]">
              {requests.map((req) => {
                const stageIndex = getStageIndex(req.status);
                const isRejected = req.status === 'rejected';

                return (
                  <li key={req.id} className="space-y-4 py-5 first:pt-0 last:pb-0">
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#526058] dark:text-[#B4C4BA]">
                          <span className="font-mono font-semibold text-[#176B45] dark:text-[#48B884]">
                            {req.referenceTicket}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{req.wilaya}</span>
                          <span aria-hidden="true">·</span>
                          <span>{t(`categories.${req.category}`)}</span>
                        </div>
                        <p className="text-sm font-medium text-[#202A25] dark:text-[#F2F6F3]">
                          {req.situationSummary}
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-col items-start gap-1 text-sm tabular-nums sm:items-end">
                        <span className="font-semibold text-[#202A25] dark:text-[#F2F6F3]">
                          {formatDzd(req.requestedAmountDzd, locale)}
                        </span>
                        <span
                          className={`text-xs font-semibold ${
                            isRejected
                              ? 'text-[#991B1B] dark:text-red-400'
                              : 'text-[#176B45] dark:text-[#48B884]'
                          }`}
                        >
                          {t(`statuses.${req.status}`)}
                        </span>
                      </div>
                    </div>

                    {/* Lifecycle Stepper */}
                    {isRejected ? (
                      <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#991B1B] dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        <span>{t('requestAid.stageRejected')}</span>
                      </div>
                    ) : (
                      <div className="rounded-lg border border-[#DCE5DF] bg-[#F8FAF9] p-3.5 dark:border-[#25382F] dark:bg-[#131E19]">
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                          {stageLabels.map((label, idx) => {
                            const reached = idx <= stageIndex;
                            return (
                              <div key={label} className="space-y-1.5">
                                <div
                                  className={`h-1.5 w-full rounded-full ${
                                    reached
                                      ? 'bg-[#176B45] dark:bg-[#228B5B]'
                                      : 'bg-[#DCE5DF] dark:bg-[#25382F]'
                                  }`}
                                />
                                <p
                                  className={`flex items-center gap-1 text-[11px] leading-tight ${
                                    reached
                                      ? 'font-semibold text-[#176B45] dark:text-[#48B884]'
                                      : 'text-[#526058] dark:text-[#B4C4BA]'
                                  }`}
                                >
                                  {reached && <CheckCircle2 className="h-3 w-3 shrink-0" />}
                                  <span>{label}</span>
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Masked Payout Account & Linked Public Campaign */}
                    <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#526058] dark:text-[#B4C4BA]">
                      {req.maskedPayoutAccount ? (
                        <span className="inline-flex items-center gap-1.5 font-mono" dir="ltr">
                          <LockKeyhole className="h-3.5 w-3.5 text-[#176B45] dark:text-[#48B884]" />
                          <span>
                            {t('requestAid.maskedPayout')}: {(req.payoutMethod || 'ccp').toUpperCase()}{' '}
                            {req.maskedPayoutAccount}
                          </span>
                        </span>
                      ) : (
                        <span />
                      )}

                      {req.linkedCaseId && (
                        <Link
                          to={`/campaigns/${req.linkedCaseId}`}
                          className="inline-flex items-center gap-1 font-semibold text-[#176B45] hover:underline dark:text-[#48B884]"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          {t('requestAid.viewCampaignLink')}
                        </Link>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Direct Payout Transfers Received */}
      <Card className="mt-8">
        <CardHeader>
          <CardTitle>{t('requestAid.transfersReceivedTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="mb-4 flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
            <span dir="ltr">{t('dashboards.demoTransferNotice')}</span>
          </div>

          {transfers.length === 0 ? (
            <p className="py-4 text-sm text-[#526058] dark:text-[#B4C4BA]">
              {t('requestAid.noTransfersYet')}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-[#DCE5DF] text-xs uppercase text-[#526058] dark:border-[#25382F] dark:text-[#B4C4BA]">
                  <tr>
                    <th className="py-2.5 text-start">{t('requestAid.transferRef')}</th>
                    <th className="py-2.5 text-start">{t('requestAid.maskedPayout')}</th>
                    <th className="py-2.5 text-end">{t('discover.receiptAmount')}</th>
                    <th className="py-2.5 text-end">{t('requestAid.transferStatus')}</th>
                    <th className="py-2.5 text-end">{t('discover.receiptDate')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE5DF] dark:divide-[#25382F]">
                  {transfers.map((trf) => (
                    <tr key={trf.id}>
                      <td className="py-3 font-mono text-xs font-semibold text-[#176B45] dark:text-[#48B884]">
                        {trf.referenceCode}
                      </td>
                      <td className="py-3 font-mono text-xs" dir="ltr">
                        {trf.payoutMethod.toUpperCase()} · {trf.maskedDestination}
                      </td>
                      <td className="py-3 text-end font-semibold tabular-nums">
                        {formatDzd(trf.amountDzd, locale)}
                      </td>
                      <td className="py-3 text-end text-xs font-semibold text-[#176B45] dark:text-[#48B884]">
                        {t(`statuses.${trf.status}`)}
                      </td>
                      <td className="py-3 text-end font-mono text-xs text-[#526058] dark:text-[#B4C4BA]">
                        {trf.createdAt.slice(0, 10)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {user && (
        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <ProfileEditorCard />
          <NotificationsPanel notifications={notifications} onMarkRead={handleMarkRead} />
        </div>
      )}
    </div>
  );
}
