import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { NotificationsPanel, ProfileEditorCard } from '../components/dashboard/AccountPanels';
import { useI18n } from '../i18n/I18nContext';
import { useAuth } from '../contexts/AuthContext';
import { formatDzd } from '../lib/utils';
import type { AssistanceRequestRecord, NotificationRecord } from '../types/database';

export function BeneficiaryDashboardPage() {
  const { t, locale } = useI18n();
  const { user, token, logout, startPreviewSession } = useAuth();
  const [requests, setRequests] = useState<AssistanceRequestRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!token || user?.role !== 'beneficiary') return;
    setLoading(true);
    fetch('/api/dashboard/summary', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.role === 'beneficiary') {
          setRequests(data.requests || []);
          setNotifications(data.notifications || []);
        }
      })
      .finally(() => setLoading(false));
  }, [token, user]);

  const handleMarkRead = async (id: string) => {
    if (!token) return;
    await fetch(`/api/notifications/${id}/read`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E2DDD3] pb-6 dark:border-stone-800 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#065F46] dark:text-emerald-400">
            {t('dashboards.beneficiaryTitle')}
          </h1>
          <p className="mt-1.5 text-sm text-[#57534E] dark:text-stone-400">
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

      {!user && (
        <div className="mt-6 rounded-xl border border-[#E2DDD3] bg-[#EDE8DF]/70 p-4 text-sm text-[#1C1917] dark:border-stone-800 dark:bg-stone-900 dark:text-stone-200">
          {t('dashboards.authRequired')}{' '}
          <Link to="/login" className="font-semibold text-[#065F46] underline dark:text-emerald-400">
            {t('nav.signIn')}
          </Link>
        </div>
      )}

      <Card className="mt-8">
        <CardHeader>
          <CardTitle>{t('dashboards.myRequests')}</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-[#57534E] dark:text-stone-400">Loading...</p>
          ) : requests.length === 0 ? (
            <div className="space-y-4 py-6 text-center">
              <p className="text-sm text-[#57534E] dark:text-stone-400">
                {t('dashboards.noRequests')}
              </p>
              <Button asChild>
                <Link to="/request-assistance">{t('nav.requestAid')}</Link>
              </Button>
            </div>
          ) : (
            <ul className="divide-y divide-[#E2DDD3] dark:divide-stone-800">
              {requests.map((req) => (
                <li
                  key={req.id}
                  className="flex flex-col justify-between gap-4 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs text-[#57534E] dark:text-stone-400">
                      <span className="font-mono font-semibold text-[#065F46] dark:text-emerald-400">
                        {req.referenceTicket}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{req.wilaya}</span>
                      <span aria-hidden="true">·</span>
                      <span>{t(`categories.${req.category}`)}</span>
                    </div>
                    <p className="text-sm font-medium text-[#1C1917] dark:text-stone-100">
                      {req.situationSummary}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-6 text-sm tabular-nums">
                    <span className="font-semibold text-[#1C1917] dark:text-stone-100">
                      {formatDzd(req.requestedAmountDzd, locale)}
                    </span>
                    <span className="font-semibold text-[#065F46] dark:text-emerald-400">
                      {t(`statuses.${req.status}`)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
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
