import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Printer, Receipt } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { NotificationsPanel, ProfileEditorCard } from '../components/dashboard/AccountPanels';
import { useI18n } from '../i18n/I18nContext';
import { useAuth } from '../contexts/AuthContext';
import {
  getDashboardSummary,
  markNotificationAsRead,
} from '../services/assistanceService';
import { DEMO_PAYMENT_NOTICE } from '../lib/demo-cib';
import { formatDzd } from '../lib/utils';
import type { DonationPledgeRecord, NotificationRecord } from '../types/database';

export function DonorDashboardPage() {
  const { t, locale } = useI18n();
  const { user, token, logout, startPreviewSession, isSessionRestoring } = useAuth();
  const [pledges, setPledges] = useState<DonationPledgeRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [totalPledgedDzd, setTotalPledgedDzd] = useState(0);
  const [loading, setLoading] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<DonationPledgeRecord | null>(null);

  // Load donor pledges, totals, and notifications
  useEffect(() => {
    if (!token || user?.role !== 'donor') return;
    setLoading(true);
    getDashboardSummary<{
      role?: string;
      pledges?: DonationPledgeRecord[];
      totalPledgedDzd?: number;
      notifications?: NotificationRecord[];
    }>(token)
      .then((data) => {
        if (data?.role === 'donor') {
          setPledges(data.pledges || []);
          setTotalPledgedDzd(data.totalPledgedDzd || 0);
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

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-[#DCE5DF] pb-6 dark:border-[#25382F] sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#176B45] dark:text-[#48B884]">
            {t('dashboards.donorTitle')}
          </h1>
          <p className="mt-1.5 text-sm text-[#526058] dark:text-[#B4C4BA]">
            {t('dashboards.donorSubtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm" variant="outline">
            <Link to="/discover">{t('nav.discover')}</Link>
          </Button>
          {user ? (
            <Button type="button" size="sm" variant="secondary" onClick={logout}>
              {t('auth.signOut')}
            </Button>
          ) : (
            <Button type="button" size="sm" onClick={() => startPreviewSession('donor')}>
              {t('auth.quickPreviewDonor')}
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

      <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <p className="text-xs font-medium uppercase tracking-wider text-[#526058] dark:text-[#B4C4BA]">
              {t('dashboards.totalPledged')}
            </p>
          </CardHeader>
          <CardContent>
            <p className="font-display text-3xl font-semibold text-[#176B45] dark:text-[#48B884] tabular-nums">
              {formatDzd(totalPledgedDzd, locale)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <p className="text-xs font-medium uppercase tracking-wider text-[#526058] dark:text-[#B4C4BA]">
              {t('dashboards.pledgeCount')}
            </p>
          </CardHeader>
          <CardContent>
            <p className="font-display text-3xl font-semibold text-[#202A25] dark:text-[#F2F6F3] tabular-nums">
              {pledges.length}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <p className="text-xs font-medium uppercase tracking-wider text-[#526058] dark:text-[#B4C4BA]">
              {t('dashboards.accountRole')}
            </p>
          </CardHeader>
          <CardContent>
            <p className="text-lg font-semibold text-[#176B45] dark:text-[#48B884]">
              {user ? `${user.role.toUpperCase()} · ${user.fullName}` : 'Donor Workspace'}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-8">
        <CardHeader>
          <CardTitle>{t('dashboards.recentPledges')}</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-[#526058] dark:text-[#B4C4BA]">Loading...</p>
          ) : pledges.length === 0 ? (
            <div className="space-y-4 py-6 text-center">
              <p className="text-sm text-[#526058] dark:text-[#B4C4BA]">
                {t('dashboards.noPledges')}
              </p>
              <Button asChild>
                <Link to="/discover">{t('nav.discover')}</Link>
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-[#DCE5DF] text-xs uppercase text-[#526058] dark:border-[#25382F] dark:text-[#B4C4BA]">
                  <tr>
                    <th className="py-3 text-start font-semibold">{t('discover.receiptNumber')}</th>
                    <th className="py-3 text-start font-semibold">{t('discover.receiptCase')}</th>
                    <th className="py-3 text-start font-semibold">{t('discover.receiptMethod')}</th>
                    <th className="py-3 text-end font-semibold">{t('discover.receiptAmount')}</th>
                    <th className="py-3 text-end font-semibold">{t('discover.receiptStatus')}</th>
                    <th className="py-3 text-end font-semibold" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE5DF] dark:divide-[#25382F]">
                  {pledges.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 font-mono text-xs text-[#202A25] dark:text-[#F2F6F3]">
                        <div>{p.receiptNumber}</div>
                        {(p.isDemo || p.paymentMode === 'demo') && (
                          <span className="mt-0.5 inline-block rounded border border-amber-400/70 bg-amber-50 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-amber-900 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200">
                            {t('discover.demoModeBadge')}
                          </span>
                        )}
                      </td>
                      <td className="py-3 font-mono text-xs text-[#176B45] dark:text-[#48B884]">
                        <Link to={`/campaigns/${p.caseId}`} className="hover:underline">
                          {p.caseCode}
                        </Link>
                      </td>
                      <td className="py-3 text-xs">
                        {t(`discover.paymentMethods.${p.paymentMethod}`)}
                      </td>
                      <td className="py-3 text-end font-medium tabular-nums">
                        {formatDzd(p.amountDzd, locale)}
                      </td>
                      <td
                        className={`py-3 text-end text-xs font-medium ${
                          p.status === 'pending_gateway'
                            ? 'text-[#8A5E0B] dark:text-[#D9A441]'
                            : 'text-[#176B45] dark:text-[#48B884]'
                        }`}
                      >
                        {t(`statuses.${p.status}`)}
                      </td>
                      <td className="py-3 text-end">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-8 px-2.5 text-xs"
                          onClick={() => setSelectedReceipt(p)}
                        >
                          <Receipt className="h-3.5 w-3.5" />
                          {t('dashboards.viewReceipt')}
                        </Button>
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

      {/* Printable Receipt Modal */}
      <Dialog open={Boolean(selectedReceipt)} onOpenChange={(o) => !o && setSelectedReceipt(null)}>
        <DialogContent>
          {selectedReceipt && (
            <>
              <DialogHeader>
                <DialogTitle>{t('discover.receiptTitle')}</DialogTitle>
              </DialogHeader>
              {selectedReceipt.status === 'pending_gateway' && (
                <div
                  role="status"
                  className="mt-3 flex items-start gap-2 rounded-lg border border-amber-400/70 bg-amber-50 px-3 py-2.5 text-xs text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/50 dark:text-amber-100"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                  <span>{t('discover.pledgePendingGatewayBody')}</span>
                </div>
              )}
              {(selectedReceipt.isDemo || selectedReceipt.paymentMode === 'demo') && (
                <div
                  role="status"
                  className="mt-3 flex items-center gap-2 rounded-lg border border-amber-400/70 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/50 dark:text-amber-100"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                  <span dir="ltr">{DEMO_PAYMENT_NOTICE}</span>
                </div>
              )}
              <div className="mt-4 space-y-3 rounded-xl border border-[#DCE5DF] bg-[#F8FAF9] p-5 text-sm dark:border-[#25382F] dark:bg-[#0D1411]">
                <div className="flex justify-between">
                  <span className="text-[#526058] dark:text-[#B4C4BA]">
                    {t('discover.receiptNumber')}
                  </span>
                  <span className="font-mono font-semibold text-[#176B45] dark:text-[#48B884]">
                    {selectedReceipt.receiptNumber}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#526058] dark:text-[#B4C4BA]">
                    {t('discover.receiptCase')}
                  </span>
                  <span className="font-mono">{selectedReceipt.caseCode}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#526058] dark:text-[#B4C4BA]">
                    {t('discover.receiptAmount')}
                  </span>
                  <span className="font-semibold text-[#176B45] dark:text-[#48B884] tabular-nums">
                    {formatDzd(selectedReceipt.amountDzd, locale)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#526058] dark:text-[#B4C4BA]">
                    {t('discover.receiptMethod')}
                  </span>
                  <span>{t(`discover.paymentMethods.${selectedReceipt.paymentMethod}`)}</span>
                </div>
                {selectedReceipt.gatewayReference && (
                  <div className="flex justify-between">
                    <span className="text-[#526058] dark:text-[#B4C4BA]">
                      {t('discover.receiptGatewayRef')}
                    </span>
                    <span className="font-mono text-xs" dir="ltr">
                      {selectedReceipt.gatewayReference}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-[#526058] dark:text-[#B4C4BA]">
                    {t('discover.receiptStatus')}
                  </span>
                  <span>{t(`statuses.${selectedReceipt.status}`)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#526058] dark:text-[#B4C4BA]">
                    {t('discover.receiptDate')}
                  </span>
                  <span className="font-mono">{selectedReceipt.createdAt.slice(0, 10)}</span>
                </div>
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => window.print()}>
                  <Printer className="h-4 w-4" />
                  {t('discover.printReceipt')}
                </Button>
                <Button type="button" onClick={() => setSelectedReceipt(null)}>
                  {t('nav.closeMenu')}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
