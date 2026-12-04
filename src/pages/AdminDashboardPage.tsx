import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, Trash2 } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { TransparencyImpactSection } from '../components/home/TransparencyImpactSection';
import { useI18n } from '../i18n/I18nContext';
import { useAuth } from '../contexts/AuthContext';
import { formatDzd } from '../lib/utils';
import type {
  AssistanceRequestRecord,
  AuditLogRecord,
  CampaignDocumentMeta,
  CaseStatus,
  FraudReportRecord,
  PlatformImpactStats,
  PublicBeneficiaryCase,
  UserProfile,
} from '../types/database';

type AdminTab = 'analytics' | 'campaigns' | 'requests' | 'users' | 'reports' | 'audit';
type CampaignStatusFilter = 'all' | 'pending_review' | 'verified' | 'rejected' | 'closed';

interface AdminCampaignRow extends PublicBeneficiaryCase {
  documents?: CampaignDocumentMeta[];
}

function getStatusBadgeClass(status: CaseStatus): string {
  switch (status) {
    case 'verified':
    case 'funded':
      return 'bg-emerald-50 text-[#065F46] dark:bg-emerald-950/60 dark:text-emerald-300';
    case 'pending_review':
      return 'bg-amber-50 text-[#A16207] dark:bg-amber-950/50 dark:text-amber-300';
    case 'rejected':
      return 'bg-red-50 text-[#991B1B] dark:bg-red-950/50 dark:text-red-300';
    default:
      return 'bg-stone-100 text-[#57534E] dark:bg-stone-800 dark:text-stone-300';
  }
}

export function AdminDashboardPage() {
  const { t, locale } = useI18n();
  const { user, token, logout, startPreviewSession } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTab>('campaigns');
  const [campaignFilter, setCampaignFilter] = useState<CampaignStatusFilter>('all');

  const [stats, setStats] = useState<PlatformImpactStats | null>(null);
  const [campaigns, setCampaigns] = useState<AdminCampaignRow[]>([]);
  const [reviewQueue, setReviewQueue] = useState<AssistanceRequestRecord[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [fraudReports, setFraudReports] = useState<FraudReportRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [notesByCampaign, setNotesByCampaign] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const loadAdminSummary = useCallback(() => {
    if (!token || user?.role !== 'admin') return;
    setLoading(true);
    fetch('/api/dashboard/summary', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.role === 'admin') {
          setStats(data.stats || null);
          setCampaigns(data.campaigns || []);
          setReviewQueue(data.reviewQueue || []);
          setUsers(data.users || []);
          setFraudReports(data.fraudReports || []);
          setAuditLogs(data.auditLogs || []);
        }
      })
      .finally(() => setLoading(false));
  }, [token, user]);

  useEffect(() => {
    loadAdminSummary();
  }, [loadAdminSummary]);

  const handleVerifyRequest = async (id: string) => {
    if (!token) return;
    setActionMessage(null);
    const res = await fetch(`/api/admin/requests/${id}/verify`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (res.ok) {
      setActionMessage(`${t('statuses.verified')} · ${data.verifiedCase.publicCode}`);
      loadAdminSummary();
    } else {
      setActionMessage(data.error || 'Action failed.');
    }
  };

  const handleRejectRequest = async (id: string) => {
    if (!token) return;
    setActionMessage(null);
    const res = await fetch(`/api/admin/requests/${id}/reject`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (res.ok) {
      setActionMessage(`${t('dashboards.requestRejectedMsg')} (${data.request?.referenceTicket || ''})`);
      loadAdminSummary();
    } else {
      setActionMessage(data.error || 'Action failed.');
    }
  };

  const handleCampaignDecision = async (id: string, decision: 'verify' | 'reject' | 'close') => {
    if (!token) return;
    setActionMessage(null);
    const res = await fetch(`/api/admin/campaigns/${id}/decision`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ decision, notes: notesByCampaign[id] || '' }),
    });
    const data = await res.json();
    if (res.ok) {
      setActionMessage(
        `${t('dashboards.campaignStatusUpdated')} (${data.campaign.publicCode}: ${t(`statuses.${data.campaign.status}`)})`
      );
      loadAdminSummary();
    } else {
      setActionMessage(data.error || 'Unable to update campaign.');
    }
  };

  const handleDeleteCampaign = async (id: string) => {
    if (!token) return;
    setActionMessage(null);
    const res = await fetch(`/api/admin/campaigns/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (res.ok) {
      setActionMessage(t('dashboards.campaignDeletedMsg'));
      loadAdminSummary();
    } else {
      setActionMessage(data.error || 'Unable to delete campaign.');
    }
  };

  const handleUpdateUser = async (
    targetId: string,
    patch: { organizerApproved?: boolean; accountStatus?: 'active' | 'suspended' }
  ) => {
    if (!token) return;
    setActionMessage(null);
    const res = await fetch(`/api/admin/users/${targetId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (res.ok) {
      setActionMessage(`Updated account ${data.user.email}.`);
      loadAdminSummary();
    } else {
      setActionMessage(data.error || 'Unable to update user.');
    }
  };

  const handleUpdateReport = async (
    reportId: string,
    status: 'investigating' | 'resolved' | 'dismissed'
  ) => {
    if (!token) return;
    setActionMessage(null);
    const res = await fetch(`/api/admin/reports/${reportId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setActionMessage(`Updated suspicious report to ${status}.`);
      loadAdminSummary();
    }
  };

  const handleViewPrivateDoc = async (filename: string) => {
    if (!token) return;
    const res = await fetch(`/api/uploads/private/${encodeURIComponent(filename)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      setActionMessage('Unable to fetch private document.');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const pendingVerifications =
    campaigns.filter((c) => c.status === 'pending_review').length +
    reviewQueue.filter((r) => r.status === 'pending_review').length;

  const campaignFilterCounts: Record<CampaignStatusFilter, number> = {
    all: campaigns.length,
    pending_review: campaigns.filter((c) => c.status === 'pending_review').length,
    verified: campaigns.filter((c) => c.status === 'verified' || c.status === 'funded').length,
    rejected: campaigns.filter((c) => c.status === 'rejected').length,
    closed: campaigns.filter((c) => c.status === 'closed').length,
  };

  const filteredCampaigns = campaigns.filter((c) => {
    if (campaignFilter === 'all') return true;
    if (campaignFilter === 'verified') return c.status === 'verified' || c.status === 'funded';
    return c.status === campaignFilter;
  });

  const campaignFilters: { id: CampaignStatusFilter; label: string }[] = [
    { id: 'all', label: t('dashboards.filterAll') },
    { id: 'pending_review', label: t('statuses.pending_review') },
    { id: 'verified', label: t('statuses.verified') },
    { id: 'rejected', label: t('statuses.rejected') },
    { id: 'closed', label: t('statuses.closed') },
  ];

  const tabs: { id: AdminTab; label: string }[] = [
    { id: 'campaigns', label: t('dashboards.tabCampaigns') },
    { id: 'requests', label: t('dashboards.tabRequests') },
    { id: 'users', label: t('dashboards.tabUsers') },
    { id: 'reports', label: t('dashboards.tabReports') },
    { id: 'analytics', label: t('dashboards.tabAnalytics') },
    { id: 'audit', label: t('dashboards.tabAudit') },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E2DDD3] pb-6 dark:border-stone-800 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#065F46] dark:text-emerald-400">
            {t('dashboards.adminTitle')}
          </h1>
          <p className="mt-1.5 text-sm text-[#57534E] dark:text-stone-400">
            {t('dashboards.adminSubtitle')}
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
            <Button type="button" size="sm" onClick={() => startPreviewSession('admin')}>
              {t('auth.quickPreviewAdmin')}
            </Button>
          )}
        </div>
      </div>

      {(!user || user.role !== 'admin') && (
        <div className="mt-6 rounded-xl border border-[#E2DDD3] bg-[#EDE8DF]/70 p-4 text-sm text-[#1C1917] dark:border-stone-800 dark:bg-stone-900 dark:text-stone-200">
          {t('dashboards.authRequired')}{' '}
          <Link to="/login" className="font-semibold text-[#065F46] underline dark:text-emerald-400">
            {t('nav.signIn')}
          </Link>
        </div>
      )}

      {actionMessage && (
        <div className="mt-6 rounded-xl border border-[#065F46]/30 bg-[#ECFDF5] p-4 text-sm font-medium text-[#065F46] dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
          {actionMessage}
        </div>
      )}

      {user?.role === 'admin' && (
        <>
          {/* Live KPI Cards */}
          <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-2">
                <p className="text-xs text-[#57534E] dark:text-stone-400">
                  {t('hero.statsTotalCollected')}
                </p>
              </CardHeader>
              <CardContent>
                <p className="font-display text-2xl font-semibold text-[#065F46] dark:text-emerald-400 tabular-nums">
                  {formatDzd(stats?.totalCollectedDzd || 0, locale)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <p className="text-xs text-[#57534E] dark:text-stone-400">
                  {t('hero.statsVerifiedCampaigns')}
                </p>
              </CardHeader>
              <CardContent>
                <p className="font-display text-2xl font-semibold text-[#1C1917] dark:text-stone-100 tabular-nums">
                  {stats?.verifiedCampaignsCount || 0}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <p className="text-xs text-[#57534E] dark:text-stone-400">
                  {t('dashboards.tabUsers')}
                </p>
              </CardHeader>
              <CardContent>
                <p className="font-display text-2xl font-semibold text-[#1C1917] dark:text-stone-100 tabular-nums">
                  {users.length}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <p className="text-xs text-[#57534E] dark:text-stone-400">
                  {t('statuses.pending_review')}
                </p>
              </CardHeader>
              <CardContent>
                <p className="font-display text-2xl font-semibold text-[#A16207] dark:text-amber-400 tabular-nums">
                  {pendingVerifications}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Admin Navigation Tabs */}
          <div className="mt-8 flex flex-wrap gap-2 border-b border-[#E2DDD3] pb-3 dark:border-stone-800">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-[#065F46] text-white'
                    : 'bg-[#EDE8DF] text-[#1C1917] hover:bg-[#E2DDD3] dark:bg-stone-800 dark:text-stone-200 dark:hover:bg-stone-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Tab Panels */}
          <div className="mt-6">
            {activeTab === 'campaigns' && (
              <Card>
                <CardHeader className="space-y-4">
                  <CardTitle>{t('dashboards.tabCampaigns')}</CardTitle>
                  <div className="flex flex-wrap gap-2">
                    {campaignFilters.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        data-testid={`campaign-filter-${f.id}`}
                        onClick={() => setCampaignFilter(f.id)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          campaignFilter === f.id
                            ? 'bg-[#065F46] text-white'
                            : 'bg-[#EDE8DF] text-[#1C1917] hover:bg-[#E2DDD3] dark:bg-stone-800 dark:text-stone-200 dark:hover:bg-stone-700'
                        }`}
                      >
                        {f.label} ({campaignFilterCounts[f.id]})
                      </button>
                    ))}
                  </div>
                </CardHeader>
                <CardContent>
                  {loading ? (
                    <p className="text-sm text-[#57534E]">Loading...</p>
                  ) : filteredCampaigns.length === 0 ? (
                    <p className="py-4 text-sm text-[#57534E] dark:text-stone-400">
                      {t('dashboards.noFilteredCampaigns')}
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#E2DDD3] dark:divide-stone-800">
                      {filteredCampaigns.map((c) => (
                        <li
                          key={c.id}
                          data-testid={`admin-campaign-${c.publicCode}`}
                          className="space-y-3 py-4 first:pt-0 last:pb-0"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-semibold text-[#065F46] dark:text-emerald-400">
                                {c.publicCode}
                              </span>
                              <span>·</span>
                              <span>{c.wilaya}</span>
                              <span>·</span>
                              <span>{t(`categories.${c.category}`)}</span>
                              <span>·</span>
                              <span
                                data-testid={`admin-campaign-status-${c.publicCode}`}
                                className={`rounded-md px-2 py-0.5 font-semibold ${getStatusBadgeClass(c.status)}`}
                              >
                                {t(`statuses.${c.status}`)}
                              </span>
                            </div>
                            <span className="font-mono text-[#57534E] dark:text-stone-400">
                              Auto-Check: {c.autoCheckScore}/100
                            </span>
                          </div>

                          <p className="text-sm font-semibold text-[#1C1917] dark:text-stone-100">
                            {c.title[locale]}
                          </p>
                          <p className="text-xs text-[#57534E] dark:text-stone-400">
                            {c.summary[locale]}
                          </p>

                          {c.documents && c.documents.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                              {c.documents.map((doc) => (
                                <Button
                                  key={doc.id}
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs"
                                  onClick={() => handleViewPrivateDoc(doc.filename)}
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  {doc.label}: {doc.filename}
                                </Button>
                              ))}
                            </div>
                          )}

                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                            <Input
                              className="h-9 text-xs"
                              placeholder={t('dashboards.reviewNotesPlaceholder')}
                              value={notesByCampaign[c.id] ?? c.verificationNotes ?? ''}
                              onChange={(e) =>
                                setNotesByCampaign((prev) => ({ ...prev, [c.id]: e.target.value }))
                              }
                            />
                            <div className="flex flex-wrap gap-2 shrink-0">
                              <Button
                                type="button"
                                size="sm"
                                className="h-9"
                                disabled={c.status === 'verified' || c.status === 'funded'}
                                onClick={() => handleCampaignDecision(c.id, 'verify')}
                              >
                                {t('dashboards.approveVerify')}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="destructive"
                                className="h-9"
                                disabled={c.status === 'rejected'}
                                onClick={() => handleCampaignDecision(c.id, 'reject')}
                              >
                                {t('dashboards.rejectCampaign')}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-9"
                                disabled={c.status === 'closed'}
                                onClick={() => handleCampaignDecision(c.id, 'close')}
                              >
                                {t('dashboards.closeCampaign')}
                              </Button>
                              {c.status === 'rejected' && c.pledgedAmountDzd === 0 && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-9 border-red-300 text-[#991B1B] hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/40"
                                  onClick={() => handleDeleteCampaign(c.id)}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  {t('dashboards.deleteCampaign')}
                                </Button>
                              )}
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            )}

            {activeTab === 'requests' && (
              <Card>
                <CardHeader>
                  <CardTitle>{t('dashboards.pendingQueue')}</CardTitle>
                </CardHeader>
                <CardContent>
                  {reviewQueue.length === 0 ? (
                    <p className="py-4 text-sm text-[#57534E] dark:text-stone-400">
                      No assistance requests in queue.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#E2DDD3] dark:divide-stone-800">
                      {reviewQueue.map((req) => (
                        <li
                          key={req.id}
                          className="flex flex-col justify-between gap-4 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-[#57534E] dark:text-stone-400">
                              <span className="font-mono font-semibold text-[#1C1917] dark:text-stone-100">
                                {req.referenceTicket}
                              </span>
                              <span>·</span>
                              <span>{req.wilaya}</span>
                              <span>·</span>
                              <span>{t(`categories.${req.category}`)}</span>
                              <span>·</span>
                              <span className="font-semibold tabular-nums">
                                {formatDzd(req.requestedAmountDzd, locale)}
                              </span>
                            </div>
                            <p className="text-sm text-[#1C1917] dark:text-stone-200">
                              {req.situationSummary}
                            </p>
                            {req.documentFilename && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-xs text-[#065F46] dark:text-emerald-400"
                                onClick={() => handleViewPrivateDoc(req.documentFilename!)}
                              >
                                <Eye className="h-3.5 w-3.5" />
                                {req.documentFilename}
                              </Button>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {req.status === 'verified' ? (
                              <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-[#065F46] dark:bg-emerald-950/60 dark:text-emerald-300">
                                {t('statuses.verified')}
                              </span>
                            ) : req.status === 'rejected' ? (
                              <span className="rounded-md bg-red-50 px-2.5 py-1 text-xs font-semibold text-[#991B1B] dark:bg-red-950/50 dark:text-red-300">
                                {t('statuses.rejected')}
                              </span>
                            ) : (
                              <>
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() => handleVerifyRequest(req.id)}
                                >
                                  {t('dashboards.approveAnonymize')}
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="destructive"
                                  onClick={() => handleRejectRequest(req.id)}
                                >
                                  {t('dashboards.rejectRequest')}
                                </Button>
                              </>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            )}

            {activeTab === 'users' && (
              <Card>
                <CardHeader>
                  <CardTitle>{t('dashboards.tabUsers')}</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-sm">
                      <thead className="border-b border-[#E2DDD3] text-xs uppercase text-[#57534E] dark:border-stone-800 dark:text-stone-400">
                        <tr>
                          <th className="py-3 text-start">{t('auth.fullName')}</th>
                          <th className="py-3 text-start">{t('auth.email')}</th>
                          <th className="py-3 text-start">{t('auth.role')}</th>
                          <th className="py-3 text-start">{t('discover.receiptStatus')}</th>
                          <th className="py-3 text-end" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2DDD3] dark:divide-stone-800">
                        {users.map((u) => (
                          <tr key={u.id}>
                            <td className="py-3 font-medium">{u.fullName}</td>
                            <td className="py-3 font-mono text-xs">{u.email}</td>
                            <td className="py-3 capitalize">{u.role}</td>
                            <td className="py-3 text-xs">{u.accountStatus}</td>
                            <td className="py-3 text-end">
                              <div className="flex justify-end gap-2">
                                {u.role === 'organizer' && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant={u.organizerApproved ? 'outline' : 'default'}
                                    className="h-8 text-xs"
                                    onClick={() =>
                                      handleUpdateUser(u.id, {
                                        organizerApproved: !u.organizerApproved,
                                        accountStatus: 'active',
                                      })
                                    }
                                  >
                                    {u.organizerApproved
                                      ? t('dashboards.revokeOrganizer')
                                      : t('dashboards.approveOrganizer')}
                                  </Button>
                                )}
                                {u.role !== 'admin' && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant={u.accountStatus === 'suspended' ? 'outline' : 'destructive'}
                                    className="h-8 text-xs"
                                    onClick={() =>
                                      handleUpdateUser(u.id, {
                                        accountStatus:
                                          u.accountStatus === 'suspended' ? 'active' : 'suspended',
                                      })
                                    }
                                  >
                                    {u.accountStatus === 'suspended'
                                      ? t('dashboards.activateUser')
                                      : t('dashboards.suspendUser')}
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            )}

            {activeTab === 'reports' && (
              <Card>
                <CardHeader>
                  <CardTitle>{t('dashboards.tabReports')}</CardTitle>
                </CardHeader>
                <CardContent>
                  {fraudReports.length === 0 ? (
                    <p className="text-sm text-[#57534E] dark:text-stone-400">
                      No suspicious activity reports filed.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#E2DDD3] dark:divide-stone-800">
                      {fraudReports.map((rep) => (
                        <li key={rep.id} className="space-y-2 py-4 first:pt-0 last:pb-0">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-mono font-semibold text-[#991B1B] dark:text-red-400">
                              {rep.caseCode} · {rep.reason}
                            </span>
                            <span className="font-mono uppercase">{rep.status}</span>
                          </div>
                          <p className="text-sm text-[#1C1917] dark:text-stone-200">
                            {rep.details}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 text-xs"
                              onClick={() => handleUpdateReport(rep.id, 'investigating')}
                            >
                              Investigate
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              className="h-8 text-xs"
                              onClick={() => handleUpdateReport(rep.id, 'resolved')}
                            >
                              Resolve
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              className="h-8 text-xs"
                              onClick={() => handleUpdateReport(rep.id, 'dismissed')}
                            >
                              Dismiss
                            </Button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            )}

            {activeTab === 'analytics' && (
              <TransparencyImpactSection cases={campaigns} showFullPageLink={false} />
            )}

            {activeTab === 'audit' && (
              <Card>
                <CardHeader>
                  <CardTitle>{t('dashboards.auditTrail')}</CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="divide-y divide-[#E2DDD3] dark:divide-stone-800">
                    {auditLogs.map((log) => (
                      <li key={log.id} className="py-3 text-xs">
                        <div className="flex items-center justify-between text-[#57534E] dark:text-stone-400">
                          <span className="font-mono font-semibold text-[#065F46] dark:text-emerald-400">
                            {log.action}
                          </span>
                          <span className="tabular-nums">{log.createdAt.slice(0, 10)}</span>
                        </div>
                        <p className="mt-1 text-sm text-[#1C1917] dark:text-stone-200">
                          {log.summary}
                        </p>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            )}
          </div>
        </>
      )}
    </div>
  );
}
