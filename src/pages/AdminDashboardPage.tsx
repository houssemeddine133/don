import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  LockKeyhole,
  Printer,
  Receipt,
  Send,
  ShieldCheck,
  Star,
  Trash2,
} from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Select } from '../components/ui/select';
import { TransparencyImpactSection } from '../components/home/TransparencyImpactSection';
import { ManageAdministratorsPanel } from '../components/admin/ManageAdministratorsPanel';
import {
  VerificationAttestationDialog,
  type AttestationPreviewTarget,
} from '../components/admin/VerificationAttestationDialog';
import { ChangePasswordCard } from '../components/auth/ChangePasswordCard';
import { useI18n } from '../i18n/I18nContext';
import { useAuth } from '../contexts/AuthContext';
import { hasAdminPermission, isStaffRole } from '../lib/admin-rbac';
import { isSimulatedAttestationDocument } from '../lib/attestation';
import { formatDzd } from '../lib/utils';
import {
  ALLOWED_FEEDBACK_CATEGORIES,
  DEMO_TRANSFER_NOTICE,
  filterFeedbackItems,
} from '../lib/validation';
import type {
  AssistanceRequestRecord,
  AuditLogRecord,
  BeneficiaryTransferRecord,
  CampaignDocumentMeta,
  CaseStatus,
  DonationPledgeRecord,
  FeedbackCategory,
  FeedbackRecord,
  FeedbackStatus,
  FraudReportRecord,
  PayoutMethod,
  PlatformImpactStats,
  PublicBeneficiaryCase,
  TransferStatus,
  UserProfile,
} from '../types/database';

type AdminTab =
  | 'manage_admins'
  | 'campaigns'
  | 'requests'
  | 'transfers'
  | 'transactions'
  | 'users'
  | 'reports'
  | 'feedback'
  | 'analytics'
  | 'audit'
  | 'security';

type CampaignStatusFilter = 'all' | 'pending_review' | 'verified' | 'rejected' | 'closed';

interface AdminCampaignRow extends PublicBeneficiaryCase {
  documents?: CampaignDocumentMeta[];
}

function getStatusBadgeClass(status: CaseStatus): string {
  switch (status) {
    case 'approved':
    case 'verified':
    case 'fundraising':
    case 'goal_reached':
    case 'funded':
    case 'transfer_completed':
      return 'bg-emerald-50 text-[#065F46] dark:bg-emerald-950/60 dark:text-emerald-300';
    case 'pending_review':
      return 'bg-amber-50 text-[#A16207] dark:bg-amber-950/50 dark:text-amber-300';
    case 'rejected':
      return 'bg-red-50 text-[#991B1B] dark:bg-red-950/50 dark:text-red-300';
    default:
      return 'bg-stone-100 text-[#52525B] dark:bg-stone-800 dark:text-stone-300';
  }
}

export function AdminDashboardPage() {
  const { t, locale } = useI18n();
  const { user, token, logout, startPreviewSession, isSessionRestoring } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTab>('campaigns');
  const [campaignFilter, setCampaignFilter] = useState<CampaignStatusFilter>('all');

  const [stats, setStats] = useState<PlatformImpactStats | null>(null);
  const [campaigns, setCampaigns] = useState<AdminCampaignRow[]>([]);
  const [reviewQueue, setReviewQueue] = useState<AssistanceRequestRecord[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [fraudReports, setFraudReports] = useState<FraudReportRecord[]>([]);
  const [donations, setDonations] = useState<DonationPledgeRecord[]>([]);
  const [transfers, setTransfers] = useState<BeneficiaryTransferRecord[]>([]);
  const [feedbackItems, setFeedbackItems] = useState<FeedbackRecord[]>([]);
  const [feedbackStatusFilter, setFeedbackStatusFilter] = useState<'all' | FeedbackStatus>('all');
  const [feedbackCategoryFilter, setFeedbackCategoryFilter] = useState<'all' | FeedbackCategory>('all');
  const [feedbackRatingFilter, setFeedbackRatingFilter] = useState<'all' | number>('all');
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [notesByCampaign, setNotesByCampaign] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  // Direct Transfer form state
  const [selectedRequestId, setSelectedRequestId] = useState<string>('');
  const [transferMethod, setTransferMethod] = useState<PayoutMethod>('ccp');
  const [transferAmountDzd, setTransferAmountDzd] = useState<string>('45000');
  const [transferInitialStatus, setTransferInitialStatus] = useState<TransferStatus>('completed');
  const [transferNotes, setTransferNotes] = useState<string>('');
  const [creatingTransfer, setCreatingTransfer] = useState(false);
  const [receiptTransfer, setReceiptTransfer] = useState<BeneficiaryTransferRecord | null>(null);
  const [attestationTarget, setAttestationTarget] = useState<AttestationPreviewTarget | null>(null);

  const loadAdminSummary = useCallback(() => {
    if (!token || !isStaffRole(user?.role)) return;
    setLoading(true);
    const canReadFeedback = hasAdminPermission(user, 'manage_feedback');
    Promise.all([
      fetch('/api/dashboard/summary', {
        headers: { Authorization: `Bearer ${token}` },
      }).then((res) => (res.ok ? res.json() : null)),
      canReadFeedback
        ? fetch('/api/admin/feedback', {
            headers: { Authorization: `Bearer ${token}` },
          }).then((res) => (res.ok ? res.json() : null))
        : Promise.resolve(null),
    ])
      .then(([summaryData, feedbackData]) => {
        if (isStaffRole(summaryData?.role)) {
          setStats(summaryData.stats || null);
          setCampaigns(summaryData.campaigns || []);
          const queue: AssistanceRequestRecord[] = summaryData.reviewQueue || [];
          setReviewQueue(queue);
          if (!selectedRequestId && queue.length > 0) {
            const firstEligible =
              queue.find((r) => r.status !== 'rejected' && r.status !== 'transfer_completed') || queue[0];
            setSelectedRequestId(firstEligible.id);
            setTransferMethod(firstEligible.payoutMethod || 'ccp');
            setTransferAmountDzd(String(firstEligible.requestedAmountDzd));
          }
          setUsers(summaryData.users || []);
          setFraudReports(summaryData.fraudReports || []);
          setDonations(summaryData.donations || []);
          setTransfers(summaryData.transfers || []);
          setAuditLogs(summaryData.auditLogs || []);
        }
        if (feedbackData?.feedback) {
          setFeedbackItems(feedbackData.feedback);
        }
      })
      .finally(() => setLoading(false));
  }, [token, user, selectedRequestId]);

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

  const handleCreateTransfer = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || !selectedRequestId) return;
    setActionMessage(null);
    setCreatingTransfer(true);
    try {
      const res = await fetch('/api/admin/transfers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          requestId: selectedRequestId,
          payoutMethod: transferMethod,
          amountDzd: Number(transferAmountDzd),
          status: transferInitialStatus,
          adminNotes: transferNotes.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionMessage(data.error || 'Unable to create simulated transfer.');
        return;
      }
      setActionMessage(`${DEMO_TRANSFER_NOTICE} · ${data.transfer.referenceCode}`);
      setTransferNotes('');
      setReceiptTransfer(data.transfer);
      loadAdminSummary();
    } catch {
      setActionMessage('Network error creating transfer.');
    } finally {
      setCreatingTransfer(false);
    }
  };

  const handleUpdateTransferStatus = async (transferId: string, nextStatus: TransferStatus) => {
    if (!token) return;
    setActionMessage(null);
    const res = await fetch(`/api/admin/transfers/${transferId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status: nextStatus }),
    });
    const data = await res.json();
    if (res.ok) {
      setActionMessage(`${data.transfer.referenceCode} → ${t(`statuses.${nextStatus}`)}`);
      loadAdminSummary();
    } else {
      setActionMessage(data.error || 'Unable to update transfer.');
    }
  };

  const handleDownloadCsv = async (type: 'all' | 'donations' | 'transfers') => {
    if (!token) return;
    const res = await fetch(`/api/admin/reports/export?type=${type}&format=csv`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      setActionMessage('Unable to export CSV report.');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sadaqati-${type}-report.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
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

  const handleUpdateFeedbackStatus = async (id: string, nextStatus: FeedbackStatus) => {
    if (!token) return;
    setActionMessage(null);
    const res = await fetch(`/api/admin/feedback/${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status: nextStatus }),
    });
    const data = await res.json();
    if (res.ok) {
      setActionMessage(
        nextStatus === 'reviewed'
          ? t('dashboards.feedbackMarkedReviewedMsg')
          : t('dashboards.feedbackMarkedPendingMsg')
      );
      loadAdminSummary();
    } else {
      setActionMessage(data?.error || 'Unable to update feedback.');
    }
  };

  const handleDeleteFeedback = async (id: string) => {
    if (!token) return;
    setActionMessage(null);
    const res = await fetch(`/api/admin/feedback/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (res.ok) {
      setActionMessage(t('dashboards.feedbackDeletedMsg'));
      loadAdminSummary();
    } else {
      setActionMessage(data?.error || 'Unable to delete feedback.');
    }
  };

  const handleViewPrivateDoc = async (
    filename: string,
    context?: {
      label?: string;
      uploadedAt?: string;
      campaign?: AdminCampaignRow;
      request?: AssistanceRequestRecord;
    }
  ) => {
    if (isSimulatedAttestationDocument(filename, context?.label)) {
      setAttestationTarget({
        filename,
        label: context?.label,
        uploadedAt: context?.uploadedAt,
        campaign: context?.campaign,
        request: context?.request,
      });
      return;
    }
    if (!token) return;
    const res = await fetch(`/api/uploads/private/${encodeURIComponent(filename)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      if (res.status === 404) {
        setAttestationTarget({
          filename,
          label: context?.label,
          uploadedAt: context?.uploadedAt,
          campaign: context?.campaign,
          request: context?.request,
          fallbackFromMissingFile: true,
        });
        return;
      }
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

  const pendingRequestsCount =
    stats?.pendingRequestsCount ?? reviewQueue.filter((r) => r.status === 'pending_review').length;
  const approvedRequestsCount =
    stats?.approvedRequestsCount ??
    reviewQueue.filter((r) =>
      ['approved', 'verified', 'fundraising', 'goal_reached', 'funded', 'transfer_completed'].includes(
        r.status
      )
    ).length;
  const completedTransfersCount =
    stats?.completedTransfersCount ?? transfers.filter((tr) => tr.status === 'completed').length;

  const isPublicActive = (status: CaseStatus) =>
    ['verified', 'approved', 'fundraising', 'goal_reached', 'funded', 'transfer_completed'].includes(
      status
    );

  const campaignFilterCounts: Record<CampaignStatusFilter, number> = {
    all: campaigns.length,
    pending_review: campaigns.filter((c) => c.status === 'pending_review').length,
    verified: campaigns.filter((c) => isPublicActive(c.status)).length,
    rejected: campaigns.filter((c) => c.status === 'rejected').length,
    closed: campaigns.filter((c) => c.status === 'closed').length,
  };

  const filteredCampaigns = campaigns.filter((c) => {
    if (campaignFilter === 'all') return true;
    if (campaignFilter === 'verified') return isPublicActive(c.status);
    return c.status === campaignFilter;
  });

  const campaignFilters: { id: CampaignStatusFilter; label: string }[] = [
    { id: 'all', label: t('dashboards.filterAll') },
    { id: 'pending_review', label: t('statuses.pending_review') },
    { id: 'verified', label: t('statuses.verified') },
    { id: 'rejected', label: t('statuses.rejected') },
    { id: 'closed', label: t('statuses.closed') },
  ];

  const pendingFeedbackCount = feedbackItems.filter((f) => f.status === 'pending').length;
  const averageFeedbackRating =
    feedbackItems.length > 0
      ? (feedbackItems.reduce((sum, f) => sum + f.rating, 0) / feedbackItems.length).toFixed(1)
      : '—';

  const filteredFeedback = filterFeedbackItems(feedbackItems, {
    status: feedbackStatusFilter,
    category: feedbackCategoryFilter,
    rating: feedbackRatingFilter,
  });

  const isOwnerSuperAdmin = user?.role === 'super_admin' && Boolean(user?.isPlatformOwner);
  const canCampaigns = hasAdminPermission(user, 'manage_campaigns');
  const canRequests = hasAdminPermission(user, 'review_requests');
  const canApproveRejectRequests = hasAdminPermission(user, 'approve_reject_requests');
  const canVerifyDocs = hasAdminPermission(user, 'verify_documents');
  const canTransfersAndFinance = hasAdminPermission(user, 'manage_donations_transactions');
  const canUsers = hasAdminPermission(user, 'manage_users');
  const canReports = hasAdminPermission(user, 'report_suspicious_activity');
  const canFeedback = hasAdminPermission(user, 'manage_feedback');
  const canStats = hasAdminPermission(user, 'view_statistics');
  const canAudit = isOwnerSuperAdmin || user?.role === 'admin';

  const tabs: { id: AdminTab; label: string }[] = [
    ...(isOwnerSuperAdmin ? [{ id: 'manage_admins' as const, label: t('dashboards.tabManageAdmins') }] : []),
    ...(canCampaigns ? [{ id: 'campaigns' as const, label: t('dashboards.tabCampaigns') }] : []),
    ...(canRequests ? [{ id: 'requests' as const, label: t('dashboards.tabRequests') }] : []),
    ...(canTransfersAndFinance ? [{ id: 'transfers' as const, label: t('dashboards.tabTransfers') }] : []),
    ...(canTransfersAndFinance ? [{ id: 'transactions' as const, label: t('dashboards.tabTransactions') }] : []),
    ...(canUsers ? [{ id: 'users' as const, label: t('dashboards.tabUsers') }] : []),
    ...(canReports ? [{ id: 'reports' as const, label: t('dashboards.tabReports') }] : []),
    ...(canFeedback
      ? [
          {
            id: 'feedback' as const,
            label:
              pendingFeedbackCount > 0
                ? `${t('dashboards.tabFeedback')} (${pendingFeedbackCount})`
                : t('dashboards.tabFeedback'),
          },
        ]
      : []),
    ...(canStats ? [{ id: 'analytics' as const, label: t('dashboards.tabAnalytics') }] : []),
    ...(canAudit ? [{ id: 'audit' as const, label: t('dashboards.tabAudit') }] : []),
    { id: 'security' as const, label: t('dashboards.tabSecurity') },
  ];

  const firstTabId = tabs[0]?.id;
  const hasActiveTab = tabs.some((tab) => tab.id === activeTab);
  useEffect(() => {
    if (firstTabId && !hasActiveTab) {
      setActiveTab(firstTabId);
    }
  }, [hasActiveTab, firstTabId]);

  const selectedRequestObj = reviewQueue.find((r) => r.id === selectedRequestId);

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E4E4E7] pb-6 dark:border-stone-800 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-3xl font-semibold tracking-tight text-[#065F46] dark:text-emerald-400">
              {t('dashboards.adminTitle')}
            </h1>
            {user && isStaffRole(user.role) && (
              <span
                data-testid="admin-current-role-badge"
                className="inline-flex items-center gap-1 rounded-md bg-[#ECFDF5] px-2.5 py-1 text-xs font-semibold text-[#065F46] dark:bg-emerald-950/60 dark:text-emerald-300"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {t(`staffRoles.${user.role}`)}
              </span>
            )}
          </div>
          <p className="mt-1.5 text-sm text-[#52525B] dark:text-stone-400">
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
            <>
              <Button type="button" size="sm" onClick={() => startPreviewSession('super_admin')}>
                {t('auth.quickPreviewSuperAdmin')}
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => startPreviewSession('admin')}>
                {t('auth.quickPreviewAdmin')}
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => startPreviewSession('moderator')}>
                {t('auth.quickPreviewModerator')}
              </Button>
            </>
          )}
        </div>
      </div>

      {!isSessionRestoring && (!user || !isStaffRole(user.role)) && (
        <div className="mt-6 rounded-xl border border-[#E4E4E7] bg-[#F4F4F5] p-4 text-sm text-[#18181B] dark:border-stone-800 dark:bg-stone-900 dark:text-stone-200">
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

      {user && isStaffRole(user.role) && (
        <>
          {/* Live KPI Cards: Total donations, Total beneficiaries, Pending requests, Approved requests, Completed transfers */}
          <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-5">
            <Card>
              <CardHeader className="pb-2">
                <p className="text-xs text-[#52525B] dark:text-stone-400">
                  {t('dashboards.kpiTotalDonations')}
                </p>
              </CardHeader>
              <CardContent>
                <p className="font-display text-xl font-semibold text-[#065F46] dark:text-emerald-400 tabular-nums">
                  {formatDzd(stats?.totalCollectedDzd || 0, locale)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <p className="text-xs text-[#52525B] dark:text-stone-400">
                  {t('dashboards.kpiTotalBeneficiaries')}
                </p>
              </CardHeader>
              <CardContent>
                <p className="font-display text-2xl font-semibold text-[#18181B] dark:text-stone-100 tabular-nums">
                  {stats?.beneficiariesHelpedCount || 0}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <p className="text-xs text-[#52525B] dark:text-stone-400">
                  {t('dashboards.kpiPendingRequests')}
                </p>
              </CardHeader>
              <CardContent>
                <p className="font-display text-2xl font-semibold text-[#B45309] dark:text-amber-400 tabular-nums">
                  {pendingRequestsCount}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <p className="text-xs text-[#52525B] dark:text-stone-400">
                  {t('dashboards.kpiApprovedRequests')}
                </p>
              </CardHeader>
              <CardContent>
                <p className="font-display text-2xl font-semibold text-[#065F46] dark:text-emerald-400 tabular-nums">
                  {approvedRequestsCount}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <p className="text-xs text-[#52525B] dark:text-stone-400">
                  {t('dashboards.kpiCompletedTransfers')}
                </p>
              </CardHeader>
              <CardContent>
                <p className="font-display text-2xl font-semibold text-[#065F46] dark:text-emerald-400 tabular-nums">
                  {completedTransfersCount}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Admin Navigation Tabs */}
          <div className="mt-8 flex flex-wrap gap-2 border-b border-[#E4E4E7] pb-3 dark:border-stone-800">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                data-testid={`admin-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-[#065F46] text-white'
                    : 'bg-[#F4F4F5] text-[#18181B] hover:bg-[#E4E4E7] dark:bg-stone-800 dark:text-stone-200 dark:hover:bg-stone-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Tab Panels */}
          <div className="mt-6">
            {activeTab === 'manage_admins' && isOwnerSuperAdmin && token && (
              <ManageAdministratorsPanel
                token={token}
                onActionSuccess={(msg) => setActionMessage(msg)}
              />
            )}

            {activeTab === 'campaigns' && canCampaigns && (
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
                            : 'bg-[#F4F4F5] text-[#18181B] hover:bg-[#E4E4E7] dark:bg-stone-800 dark:text-stone-200 dark:hover:bg-stone-700'
                        }`}
                      >
                        {f.label} ({campaignFilterCounts[f.id]})
                      </button>
                    ))}
                  </div>
                </CardHeader>
                <CardContent>
                  {loading ? (
                    <p className="text-sm text-[#52525B]">Loading...</p>
                  ) : filteredCampaigns.length === 0 ? (
                    <p className="py-4 text-sm text-[#52525B] dark:text-stone-400">
                      {t('dashboards.noFilteredCampaigns')}
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#E4E4E7] dark:divide-stone-800">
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
                            <span className="font-mono text-[#52525B] dark:text-stone-400">
                              Auto-Check: {c.autoCheckScore}/100
                            </span>
                          </div>

                          <p className="text-sm font-semibold text-[#18181B] dark:text-stone-100">
                            {c.title[locale]}
                          </p>
                          <p className="text-xs text-[#52525B] dark:text-stone-400">
                            {c.summary[locale]}
                          </p>

                          {canVerifyDocs && c.documents && c.documents.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                              {c.documents.map((doc) => (
                                <Button
                                  key={doc.id}
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs"
                                  data-testid={`view-doc-${doc.filename}`}
                                  onClick={() =>
                                    handleViewPrivateDoc(doc.filename, {
                                      label: doc.label,
                                      uploadedAt: doc.uploadedAt,
                                      campaign: c,
                                    })
                                  }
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
                                disabled={isPublicActive(c.status)}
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
                    <p className="py-4 text-sm text-[#52525B] dark:text-stone-400">
                      No assistance requests in queue.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#E4E4E7] dark:divide-stone-800">
                      {reviewQueue.map((req) => (
                        <li
                          key={req.id}
                          className="flex flex-col justify-between gap-4 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-start"
                        >
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-[#52525B] dark:text-stone-400">
                              <span className="font-mono font-semibold text-[#065F46] dark:text-emerald-400">
                                {req.referenceTicket}
                              </span>
                              <span>·</span>
                              <span>{req.wilaya}</span>
                              <span>·</span>
                              <span>{t(`categories.${req.category}`)}</span>
                              <span>·</span>
                              <span className="font-semibold tabular-nums text-[#18181B] dark:text-stone-100">
                                {formatDzd(req.requestedAmountDzd, locale)}
                              </span>
                            </div>

                            {req.applicantFullName && (
                              <p className="text-xs font-semibold text-[#18181B] dark:text-stone-200">
                                {t('dashboards.privateNameLabel')}: {req.applicantFullName} ·{' '}
                                {req.householdSize} {t('featured.dependents')}
                              </p>
                            )}

                            <p className="text-sm text-[#18181B] dark:text-stone-200">
                              {req.situationSummary}
                            </p>

                            <div className="flex flex-wrap items-center gap-3 text-xs">
                              {req.maskedPayoutAccount && (
                                <span
                                  className="inline-flex items-center gap-1 font-mono text-[#065F46] dark:text-emerald-400"
                                  dir="ltr"
                                >
                                  <LockKeyhole className="h-3.5 w-3.5" />
                                  {t('dashboards.maskedAccountLabel')}:{' '}
                                  {(req.payoutMethod || 'ccp').toUpperCase()} {req.maskedPayoutAccount}
                                </span>
                              )}

                              {canVerifyDocs && req.documentFilename && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-xs text-[#065F46] dark:text-emerald-400"
                                  onClick={() =>
                                    handleViewPrivateDoc(req.documentFilename!, {
                                      request: req,
                                      uploadedAt: req.createdAt,
                                    })
                                  }
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  {req.documentFilename}
                                </Button>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {req.status === 'pending_review' ? (
                              canApproveRejectRequests ? (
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
                              ) : (
                                <span
                                  className={`rounded-md px-2.5 py-1 text-xs font-semibold ${getStatusBadgeClass(req.status)}`}
                                >
                                  {t(`statuses.${req.status}`)}
                                </span>
                              )
                            ) : (
                              <>
                                <span
                                  className={`rounded-md px-2.5 py-1 text-xs font-semibold ${getStatusBadgeClass(req.status)}`}
                                >
                                  {t(`statuses.${req.status}`)}
                                </span>
                                {canTransfersAndFinance &&
                                  req.status !== 'rejected' &&
                                  req.status !== 'transfer_completed' && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="secondary"
                                      onClick={() => {
                                        setSelectedRequestId(req.id);
                                        setTransferMethod(req.payoutMethod || 'ccp');
                                        setTransferAmountDzd(String(req.requestedAmountDzd));
                                        setActiveTab('transfers');
                                      }}
                                    >
                                      <Send className="h-3.5 w-3.5" />
                                      {t('dashboards.createTransferShortcut')}
                                    </Button>
                                  )}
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

            {activeTab === 'transfers' && (
              <div className="space-y-6">
                <div
                  role="status"
                  className="flex items-center gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-bold text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                  <span dir="ltr">{t('dashboards.demoTransferNotice')}</span>
                </div>

                {/* Initiate Simulated Transfer Form */}
                <Card>
                  <CardHeader>
                    <CardTitle>{t('dashboards.createTransferTitle')}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <form onSubmit={handleCreateTransfer} className="grid grid-cols-1 gap-4 md:grid-cols-6">
                      <div className="space-y-1.5 md:col-span-3">
                        <Label htmlFor="trf-request">{t('dashboards.selectRequest')}</Label>
                        <Select
                          id="trf-request"
                          value={selectedRequestId}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            setSelectedRequestId(nextId);
                            const found = reviewQueue.find((r) => r.id === nextId);
                            if (found) {
                              setTransferMethod(found.payoutMethod || 'ccp');
                              setTransferAmountDzd(String(found.requestedAmountDzd));
                            }
                          }}
                        >
                          {reviewQueue
                            .filter((r) => r.status !== 'rejected')
                            .map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.referenceTicket} · {r.applicantFullName || r.wilaya} (
                                {r.maskedPayoutAccount || 'CCP'})
                              </option>
                            ))}
                        </Select>
                        {selectedRequestObj?.maskedPayoutAccount && (
                          <p className="text-[11px] font-mono text-[#065F46] dark:text-emerald-400" dir="ltr">
                            {t('dashboards.maskedAccountLabel')}: {selectedRequestObj.maskedPayoutAccount}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5 md:col-span-2">
                        <Label htmlFor="trf-method">{t('dashboards.payoutMethodLabel')}</Label>
                        <Select
                          id="trf-method"
                          value={transferMethod}
                          onChange={(e) => setTransferMethod(e.target.value as PayoutMethod)}
                        >
                          <option value="ccp">{t('requestAid.payoutCcp')}</option>
                          <option value="bank_rib">{t('requestAid.payoutRib')}</option>
                        </Select>
                      </div>

                      <div className="space-y-1.5 md:col-span-1">
                        <Label htmlFor="trf-amount">{t('dashboards.transferAmountLabel')}</Label>
                        <Input
                          id="trf-amount"
                          type="number"
                          min={500}
                          max={50000000}
                          value={transferAmountDzd}
                          onChange={(e) => setTransferAmountDzd(e.target.value)}
                          required
                        />
                      </div>

                      <div className="space-y-1.5 md:col-span-2">
                        <Label htmlFor="trf-status">{t('discover.receiptStatus')}</Label>
                        <Select
                          id="trf-status"
                          value={transferInitialStatus}
                          onChange={(e) => setTransferInitialStatus(e.target.value as TransferStatus)}
                        >
                          <option value="pending">{t('statuses.pending')}</option>
                          <option value="processing">{t('statuses.processing')}</option>
                          <option value="completed">{t('statuses.completed')}</option>
                        </Select>
                      </div>

                      <div className="space-y-1.5 md:col-span-2">
                        <Label htmlFor="trf-notes">{t('dashboards.reviewNotesPlaceholder')}</Label>
                        <Input
                          id="trf-notes"
                          value={transferNotes}
                          onChange={(e) => setTransferNotes(e.target.value)}
                          placeholder={t('dashboards.reviewNotesPlaceholder')}
                        />
                      </div>

                      <div className="flex items-end md:col-span-2">
                        <Button
                          type="submit"
                          className="w-full"
                          disabled={creatingTransfer || !selectedRequestId}
                        >
                          <Send className="h-4 w-4" />
                          {t('dashboards.initiateTransfer')}
                        </Button>
                      </div>
                    </form>
                  </CardContent>
                </Card>

                {/* Transfers History & Management Table */}
                <Card>
                  <CardHeader>
                    <CardTitle>{t('dashboards.transferTitle')}</CardTitle>
                    <p className="text-xs text-[#52525B] dark:text-stone-400">
                      {t('dashboards.transferSubtitle')}
                    </p>
                  </CardHeader>
                  <CardContent>
                    {transfers.length === 0 ? (
                      <p className="py-4 text-sm text-[#52525B] dark:text-stone-400">
                        {t('requestAid.noTransfersYet')}
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-start text-sm">
                          <thead className="border-b border-[#E4E4E7] text-xs uppercase text-[#52525B] dark:border-stone-800 dark:text-stone-400">
                            <tr>
                              <th className="py-3 text-start">{t('dashboards.transferReference')}</th>
                              <th className="py-3 text-start">{t('dashboards.maskedAccountLabel')}</th>
                              <th className="py-3 text-end">{t('discover.receiptAmount')}</th>
                              <th className="py-3 text-start">{t('discover.receiptStatus')}</th>
                              <th className="py-3 text-end" />
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E4E4E7] dark:divide-stone-800">
                            {transfers.map((tr) => (
                              <tr key={tr.id}>
                                <td className="py-3 text-xs">
                                  <div className="font-mono font-semibold text-[#065F46] dark:text-emerald-400">
                                    {tr.referenceCode}
                                  </div>
                                  <div className="text-[#52525B] dark:text-stone-400">
                                    {tr.beneficiaryDisplayLabel}
                                  </div>
                                </td>
                                <td className="py-3 font-mono text-xs" dir="ltr">
                                  {tr.payoutMethod.toUpperCase()} · {tr.maskedDestination}
                                </td>
                                <td className="py-3 text-end font-semibold tabular-nums">
                                  {formatDzd(tr.amountDzd, locale)}
                                </td>
                                <td className="py-3 text-xs">
                                  <span className="rounded-md bg-[#ECFDF5] px-2 py-0.5 font-semibold text-[#065F46] dark:bg-emerald-950/50 dark:text-emerald-300">
                                    {t(`statuses.${tr.status}`)}
                                  </span>
                                </td>
                                <td className="py-3 text-end">
                                  <div className="flex flex-wrap justify-end gap-1.5">
                                    {tr.status === 'pending' && (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        className="h-7 px-2 text-xs"
                                        onClick={() => handleUpdateTransferStatus(tr.id, 'processing')}
                                      >
                                        {t('dashboards.markProcessing')}
                                      </Button>
                                    )}
                                    {(tr.status === 'pending' || tr.status === 'processing') && (
                                      <>
                                        <Button
                                          type="button"
                                          size="sm"
                                          className="h-7 px-2 text-xs"
                                          onClick={() => handleUpdateTransferStatus(tr.id, 'completed')}
                                        >
                                          {t('dashboards.markCompleted')}
                                        </Button>
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="destructive"
                                          className="h-7 px-2 text-xs"
                                          onClick={() => handleUpdateTransferStatus(tr.id, 'failed')}
                                        >
                                          {t('dashboards.markFailed')}
                                        </Button>
                                      </>
                                    )}
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      className="h-7 px-2 text-xs"
                                      onClick={() => setReceiptTransfer(tr)}
                                    >
                                      <Receipt className="h-3.5 w-3.5" />
                                      {t('dashboards.viewTransferReceipt')}
                                    </Button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            )}

            {activeTab === 'transactions' && (
              <Card>
                <CardHeader className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div>
                    <CardTitle>{t('dashboards.transactionsTitle')}</CardTitle>
                    <p className="mt-1 text-xs text-[#52525B] dark:text-stone-400">
                      {t('dashboards.transactionsSubtitle')}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleDownloadCsv('all')}
                    >
                      <Download className="h-3.5 w-3.5" />
                      {t('dashboards.exportAllCsv')}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleDownloadCsv('donations')}
                    >
                      <Download className="h-3.5 w-3.5" />
                      {t('dashboards.exportDonationsCsv')}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleDownloadCsv('transfers')}
                    >
                      <Download className="h-3.5 w-3.5" />
                      {t('dashboards.exportTransfersCsv')}
                    </Button>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-sm">
                      <thead className="border-b border-[#E4E4E7] text-xs uppercase text-[#52525B] dark:border-stone-800 dark:text-stone-400">
                        <tr>
                          <th className="py-3 text-start">{t('discover.receiptNumber')}</th>
                          <th className="py-3 text-start">{t('discover.receiptCase')}</th>
                          <th className="py-3 text-start">{t('discover.receiptMethod')}</th>
                          <th className="py-3 text-end">{t('discover.receiptAmount')}</th>
                          <th className="py-3 text-end">{t('discover.receiptStatus')}</th>
                          <th className="py-3 text-end">{t('discover.receiptDate')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E4E4E7] dark:divide-stone-800">
                        {donations.slice(0, 30).map((d) => (
                          <tr key={d.id}>
                            <td className="py-3 font-mono text-xs text-[#065F46] dark:text-emerald-400">
                              {d.receiptNumber}
                            </td>
                            <td className="py-3 text-xs">
                              <span className="font-mono font-semibold">{d.caseCode}</span>
                              <span className="ms-2 text-[#52525B] dark:text-stone-400">
                                ({d.isAnonymous ? t('campaignDetail.anonymousDonor') : d.donorDisplayName})
                              </span>
                            </td>
                            <td className="py-3 text-xs">
                              {t(`discover.paymentMethods.${d.paymentMethod}`)}
                            </td>
                            <td className="py-3 text-end font-semibold tabular-nums">
                              {formatDzd(d.amountDzd, locale)}
                            </td>
                            <td className="py-3 text-end text-xs">
                              {t(`statuses.${d.status}`)}
                            </td>
                            <td className="py-3 text-end font-mono text-xs text-[#52525B] dark:text-stone-400">
                              {d.createdAt.slice(0, 10)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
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
                      <thead className="border-b border-[#E4E4E7] text-xs uppercase text-[#52525B] dark:border-stone-800 dark:text-stone-400">
                        <tr>
                          <th className="py-3 text-start">{t('auth.fullName')}</th>
                          <th className="py-3 text-start">{t('auth.email')}</th>
                          <th className="py-3 text-start">{t('auth.role')}</th>
                          <th className="py-3 text-start">{t('discover.receiptStatus')}</th>
                          <th className="py-3 text-end" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E4E4E7] dark:divide-stone-800">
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
                                {!isStaffRole(u.role) && !u.isPlatformOwner ? (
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
                                ) : (
                                  <span className="text-xs font-semibold text-[#065F46] dark:text-emerald-400">
                                    {t('adminManage.protectedOwnerBadge')}
                                  </span>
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
                    <p className="text-sm text-[#52525B] dark:text-stone-400">
                      No suspicious activity reports filed.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#E4E4E7] dark:divide-stone-800">
                      {fraudReports.map((rep) => (
                        <li key={rep.id} className="space-y-2 py-4 first:pt-0 last:pb-0">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-mono font-semibold text-[#991B1B] dark:text-red-400">
                              {rep.caseCode} · {rep.reason}
                            </span>
                            <span className="font-mono uppercase">{rep.status}</span>
                          </div>
                          <p className="text-sm text-[#18181B] dark:text-stone-200">{rep.details}</p>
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

            {activeTab === 'feedback' && (
              <Card>
                <CardHeader className="space-y-4">
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                    <div>
                      <CardTitle>{t('dashboards.feedbackTitle')}</CardTitle>
                      <p className="mt-1 text-xs text-[#52525B] dark:text-stone-400">
                        {t('dashboards.feedbackSubtitle')}
                      </p>
                    </div>
                    <div className="grid grid-cols-3 gap-3 text-center">
                      <div className="rounded-lg border border-[#E4E4E7] bg-[#FAFAF9] px-3 py-2 dark:border-stone-800 dark:bg-stone-900">
                        <p className="text-[11px] text-[#52525B] dark:text-stone-400">
                          {t('dashboards.feedbackTotalCount')}
                        </p>
                        <p className="font-display text-lg font-semibold text-[#18181B] dark:text-stone-100 tabular-nums">
                          {feedbackItems.length}
                        </p>
                      </div>
                      <div className="rounded-lg border border-[#E4E4E7] bg-[#FAFAF9] px-3 py-2 dark:border-stone-800 dark:bg-stone-900">
                        <p className="text-[11px] text-[#52525B] dark:text-stone-400">
                          {t('dashboards.feedbackPendingCount')}
                        </p>
                        <p className="font-display text-lg font-semibold text-[#B45309] dark:text-amber-400 tabular-nums">
                          {pendingFeedbackCount}
                        </p>
                      </div>
                      <div className="rounded-lg border border-[#E4E4E7] bg-[#FAFAF9] px-3 py-2 dark:border-stone-800 dark:bg-stone-900">
                        <p className="text-[11px] text-[#52525B] dark:text-stone-400">
                          {t('dashboards.feedbackAverageRating')}
                        </p>
                        <p className="font-display text-lg font-semibold text-[#065F46] dark:text-emerald-400 tabular-nums">
                          {averageFeedbackRating} ★
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Filters: Status, Category, Rating */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#52525B] dark:text-stone-400">
                        {t('dashboards.feedbackFilterStatus')}
                      </label>
                      <Select
                        data-testid="admin-feedback-filter-status"
                        value={feedbackStatusFilter}
                        onChange={(e) =>
                          setFeedbackStatusFilter(e.target.value as 'all' | FeedbackStatus)
                        }
                        className="h-9 text-xs"
                      >
                        <option value="all">{t('dashboards.feedbackAllStatuses')}</option>
                        <option value="pending">{t('dashboards.feedbackStatusPending')}</option>
                        <option value="reviewed">{t('dashboards.feedbackStatusReviewed')}</option>
                      </Select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#52525B] dark:text-stone-400">
                        {t('dashboards.feedbackFilterCategory')}
                      </label>
                      <Select
                        data-testid="admin-feedback-filter-category"
                        value={feedbackCategoryFilter}
                        onChange={(e) =>
                          setFeedbackCategoryFilter(e.target.value as 'all' | FeedbackCategory)
                        }
                        className="h-9 text-xs"
                      >
                        <option value="all">{t('dashboards.feedbackAllCategories')}</option>
                        {ALLOWED_FEEDBACK_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {t(`feedback.categories.${cat}`)}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#52525B] dark:text-stone-400">
                        {t('dashboards.feedbackFilterRating')}
                      </label>
                      <Select
                        data-testid="admin-feedback-filter-rating"
                        value={String(feedbackRatingFilter)}
                        onChange={(e) =>
                          setFeedbackRatingFilter(
                            e.target.value === 'all' ? 'all' : Number(e.target.value)
                          )
                        }
                        className="h-9 text-xs"
                      >
                        <option value="all">{t('dashboards.feedbackAllRatings')}</option>
                        {[5, 4, 3, 2, 1].map((stars) => (
                          <option key={stars} value={String(stars)}>
                            {stars} / 5 ★
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>
                </CardHeader>

                <CardContent>
                  {filteredFeedback.length === 0 ? (
                    <p
                      data-testid="admin-feedback-empty"
                      className="py-6 text-center text-sm text-[#52525B] dark:text-stone-400"
                    >
                      {t('dashboards.feedbackNoItems')}
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#E4E4E7] dark:divide-stone-800">
                      {filteredFeedback.map((item) => (
                        <li
                          key={item.id}
                          data-testid={`admin-feedback-item-${item.id}`}
                          className="space-y-3 py-4 first:pt-0 last:pb-0"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <div className="inline-flex items-center gap-0.5" aria-label={`${item.rating} / 5`}>
                                {[1, 2, 3, 4, 5].map((star) => (
                                  <Star
                                    key={star}
                                    className={`h-3.5 w-3.5 ${
                                      star <= item.rating
                                        ? 'fill-[#B45309] text-[#B45309] dark:fill-amber-400 dark:text-amber-400'
                                        : 'text-[#E4E4E7] dark:text-stone-700'
                                    }`}
                                  />
                                ))}
                              </div>
                              <span className="font-semibold text-[#18181B] dark:text-stone-100">
                                {item.name || t('dashboards.feedbackAnonymousVisitor')}
                              </span>
                              <span>·</span>
                              <span className="rounded-md bg-[#F4F4F5] px-2 py-0.5 font-medium text-[#18181B] dark:bg-stone-800 dark:text-stone-200">
                                {t(`feedback.categories.${item.category}`)}
                              </span>
                              <span
                                data-testid={`admin-feedback-status-${item.id}`}
                                className={`rounded-md px-2 py-0.5 font-semibold ${
                                  item.status === 'reviewed'
                                    ? 'bg-emerald-50 text-[#065F46] dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : 'bg-amber-50 text-[#A16207] dark:bg-amber-950/50 dark:text-amber-300'
                                }`}
                              >
                                {item.status === 'reviewed'
                                  ? t('dashboards.feedbackStatusReviewed')
                                  : t('dashboards.feedbackStatusPending')}
                              </span>
                            </div>
                            <span className="font-mono text-[#52525B] dark:text-stone-400 tabular-nums">
                              {item.createdAt.slice(0, 10)}
                            </span>
                          </div>

                          <p className="text-sm leading-relaxed text-[#18181B] dark:text-stone-200">
                            {item.message}
                          </p>

                          <div className="flex flex-wrap gap-2">
                            {item.status === 'pending' ? (
                              <Button
                                type="button"
                                size="sm"
                                className="h-8 text-xs"
                                data-testid={`admin-feedback-review-${item.id}`}
                                onClick={() => handleUpdateFeedbackStatus(item.id, 'reviewed')}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {t('dashboards.feedbackMarkReviewed')}
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-8 text-xs"
                                data-testid={`admin-feedback-reopen-${item.id}`}
                                onClick={() => handleUpdateFeedbackStatus(item.id, 'pending')}
                              >
                                {t('dashboards.feedbackMarkPending')}
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              variant="destructive"
                              className="h-8 text-xs"
                              data-testid={`admin-feedback-delete-${item.id}`}
                              onClick={() => handleDeleteFeedback(item.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              {t('dashboards.feedbackDelete')}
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
                  <ul className="divide-y divide-[#E4E4E7] dark:divide-stone-800">
                    {auditLogs.map((log) => (
                      <li key={log.id} className="py-3 text-xs">
                        <div className="flex items-center justify-between text-[#52525B] dark:text-stone-400">
                          <span className="font-mono font-semibold text-[#065F46] dark:text-emerald-400">
                            {log.action}
                          </span>
                          <span className="tabular-nums">{log.createdAt.slice(0, 10)}</span>
                        </div>
                        <p className="mt-1 text-sm text-[#18181B] dark:text-stone-200">{log.summary}</p>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            )}

            {activeTab === 'security' && (
              <ChangePasswordCard onSuccess={(msg) => setActionMessage(msg)} />
            )}
          </div>
        </>
      )}

      {/* Printable DEMO Transfer Receipt Modal */}
      <Dialog open={Boolean(receiptTransfer)} onOpenChange={(o) => !o && setReceiptTransfer(null)}>
        <DialogContent>
          {receiptTransfer && (
            <>
              <DialogHeader>
                <DialogTitle>{t('dashboards.transferReceiptTitle')}</DialogTitle>
              </DialogHeader>
              <div
                role="status"
                className="mt-3 flex items-center gap-2 rounded-lg border border-amber-400/70 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/50 dark:text-amber-100"
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                <span dir="ltr">{t('dashboards.demoTransferNotice')}</span>
              </div>

              <div className="mt-4 space-y-2.5 rounded-xl border border-[#E4E4E7] bg-[#FAFAF9] p-5 text-xs dark:border-stone-700 dark:bg-stone-800">
                <div className="flex justify-between">
                  <span className="text-[#52525B] dark:text-stone-400">
                    {t('dashboards.transferReceipt')}
                  </span>
                  <span className="font-mono font-semibold text-[#065F46] dark:text-emerald-400">
                    {receiptTransfer.receiptReference}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#52525B] dark:text-stone-400">
                    {t('dashboards.transferReference')}
                  </span>
                  <span className="font-mono">{receiptTransfer.referenceCode}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#52525B] dark:text-stone-400">
                    {t('dashboards.maskedAccountLabel')}
                  </span>
                  <span className="font-mono" dir="ltr">
                    {receiptTransfer.payoutMethod.toUpperCase()} · {receiptTransfer.maskedDestination}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#52525B] dark:text-stone-400">
                    {t('dashboards.transferAmountLabel')}
                  </span>
                  <span className="font-semibold text-[#065F46] dark:text-emerald-400 tabular-nums">
                    {formatDzd(receiptTransfer.amountDzd, locale)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#52525B] dark:text-stone-400">
                    {t('discover.receiptStatus')}
                  </span>
                  <span className="font-semibold">{t(`statuses.${receiptTransfer.status}`)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#52525B] dark:text-stone-400">
                    {t('discover.receiptDate')}
                  </span>
                  <span className="font-mono">{receiptTransfer.createdAt.slice(0, 10)}</span>
                </div>
              </div>

              <div className="mt-4 flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => window.print()}>
                  <Printer className="h-4 w-4" />
                  {t('discover.printReceipt')}
                </Button>
                <Button type="button" onClick={() => setReceiptTransfer(null)}>
                  {t('nav.closeMenu')}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <VerificationAttestationDialog
        target={attestationTarget}
        onClose={() => setAttestationTarget(null)}
      />
    </div>
  );
}
