import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Lock,
  MailPlus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserMinus,
  UserX,
} from 'lucide-react';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Select } from '../ui/select';
import { useI18n } from '../../i18n/I18nContext';
import {
  ASSIGNABLE_DELEGATED_PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS,
  MODERATOR_ALLOWED_PERMISSIONS,
  sanitizePermissionsForRole,
} from '../../lib/admin-rbac';
import type {
  AdminInvitationRecord,
  AdminPermission,
  AdminRoleRecord,
  AuditLogRecord,
} from '../../types/database';

interface ManageAdministratorsPanelProps {
  token: string;
  onActionSuccess: (message: string) => void;
}

type PendingConfirmation =
  | {
      type: 'invite';
      email: string;
      fullName: string;
      assignedRole: 'admin' | 'moderator';
      permissions: AdminPermission[];
    }
  | {
      type: 'toggleActive';
      admin: AdminRoleRecord;
      nextActive: boolean;
    }
  | {
      type: 'removeAdmin';
      admin: AdminRoleRecord;
    }
  | {
      type: 'revokeInvite';
      invitation: AdminInvitationRecord;
    }
  | {
      type: 'savePermissions';
      admin: AdminRoleRecord;
      nextRole: 'admin' | 'moderator';
      nextPermissions: AdminPermission[];
    };

export function ManageAdministratorsPanel({
  token,
  onActionSuccess,
}: ManageAdministratorsPanelProps) {
  const { t } = useI18n();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [admins, setAdmins] = useState<AdminRoleRecord[]>([]);
  const [invitations, setInvitations] = useState<AdminInvitationRecord[]>([]);
  const [activityHistory, setActivityHistory] = useState<AuditLogRecord[]>([]);
  const [stats, setStats] = useState({
    totalAdmins: 0,
    activeAdmins: 0,
    pendingInvitations: 0,
  });

  // Invite form state
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteFullName, setInviteFullName] = useState('');
  const [inviteRole, setInviteRole] = useState<'admin' | 'moderator'>('admin');
  const [invitePermissions, setInvitePermissions] = useState<AdminPermission[]>([
    ...DEFAULT_ROLE_PERMISSIONS.admin,
  ]);
  const [latestAcceptUrl, setLatestAcceptUrl] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Edit Permissions modal state
  const [editingAdmin, setEditingAdmin] = useState<AdminRoleRecord | null>(null);
  const [editRole, setEditRole] = useState<'admin' | 'moderator'>('admin');
  const [editPermissions, setEditPermissions] = useState<AdminPermission[]>([]);

  // Confirmation dialog state (mandatory before every sensitive action)
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation | null>(null);
  const [submittingConfirm, setSubmittingConfirm] = useState(false);

  const loadOverview = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/manage/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || t('adminManage.loadError'));
        return;
      }
      setAdmins(data.admins || []);
      setInvitations(data.invitations || []);
      setActivityHistory(data.activityHistory || []);
      setStats(
        data.stats || {
          totalAdmins: 0,
          activeAdmins: 0,
          pendingInvitations: 0,
        }
      );
    } catch {
      setError(t('adminManage.loadError'));
    } finally {
      setLoading(false);
    }
  }, [token, t]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const availablePermissionsForRole = (role: 'admin' | 'moderator'): readonly AdminPermission[] =>
    role === 'moderator' ? MODERATOR_ALLOWED_PERMISSIONS : ASSIGNABLE_DELEGATED_PERMISSIONS;

  const handleInviteRoleChange = (nextRole: 'admin' | 'moderator') => {
    setInviteRole(nextRole);
    setInvitePermissions([...DEFAULT_ROLE_PERMISSIONS[nextRole]]);
  };

  const toggleInvitePermission = (perm: AdminPermission) => {
    setInvitePermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const handleInviteFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanedEmail = inviteEmail.trim().toLowerCase();
    if (!cleanedEmail || !cleanedEmail.includes('@')) {
      setError(t('validation.emailInvalid'));
      return;
    }
    const safePerms = sanitizePermissionsForRole(inviteRole, invitePermissions);
    setPendingConfirm({
      type: 'invite',
      email: cleanedEmail,
      fullName: inviteFullName.trim() || cleanedEmail.split('@')[0],
      assignedRole: inviteRole,
      permissions: safePerms,
    });
  };

  const openEditModal = (admin: AdminRoleRecord) => {
    if (admin.isPlatformOwner || admin.adminRole === 'super_admin') return;
    const role: 'admin' | 'moderator' = admin.adminRole === 'moderator' ? 'moderator' : 'admin';
    setEditingAdmin(admin);
    setEditRole(role);
    setEditPermissions(sanitizePermissionsForRole(role, admin.permissions));
  };

  const handleEditRoleChange = (nextRole: 'admin' | 'moderator') => {
    setEditRole(nextRole);
    setEditPermissions(sanitizePermissionsForRole(nextRole, editPermissions));
  };

  const toggleEditPermission = (perm: AdminPermission) => {
    setEditPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const handleCopyInviteLink = async () => {
    if (!latestAcceptUrl) return;
    try {
      await navigator.clipboard.writeText(latestAcceptUrl);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const executeConfirmedAction = async () => {
    if (!pendingConfirm || !token) return;
    setSubmittingConfirm(true);
    setError(null);

    try {
      if (pendingConfirm.type === 'invite') {
        const res = await fetch('/api/admin/manage/invitations', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            email: pendingConfirm.email,
            fullName: pendingConfirm.fullName,
            assignedRole: pendingConfirm.assignedRole,
            permissions: pendingConfirm.permissions,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || t('adminManage.actionFailed'));
        } else {
          const fullUrl =
            typeof window !== 'undefined' && data.acceptPath
              ? `${window.location.origin}${data.acceptPath}`
              : data.acceptPath;
          setLatestAcceptUrl(fullUrl || null);
          setInviteEmail('');
          setInviteFullName('');
          onActionSuccess(`${t('adminManage.inviteSentSuccess')} (${pendingConfirm.email})`);
          await loadOverview();
        }
      } else if (pendingConfirm.type === 'toggleActive') {
        const res = await fetch(`/api/admin/manage/admins/${pendingConfirm.admin.id}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ isActive: pendingConfirm.nextActive }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || t('adminManage.actionFailed'));
        } else {
          onActionSuccess(
            `${pendingConfirm.admin.email} → ${
              pendingConfirm.nextActive ? t('adminManage.statusActive') : t('adminManage.statusInactive')
            }`
          );
          await loadOverview();
        }
      } else if (pendingConfirm.type === 'savePermissions') {
        const res = await fetch(`/api/admin/manage/admins/${pendingConfirm.admin.id}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            adminRole: pendingConfirm.nextRole,
            permissions: pendingConfirm.nextPermissions,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || t('adminManage.actionFailed'));
        } else {
          setEditingAdmin(null);
          onActionSuccess(`${t('adminManage.permissionsUpdatedSuccess')} (${pendingConfirm.admin.email})`);
          await loadOverview();
        }
      } else if (pendingConfirm.type === 'removeAdmin') {
        const res = await fetch(`/api/admin/manage/admins/${pendingConfirm.admin.id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || t('adminManage.actionFailed'));
        } else {
          onActionSuccess(`${t('adminManage.adminRemovedSuccess')} (${pendingConfirm.admin.email})`);
          await loadOverview();
        }
      } else if (pendingConfirm.type === 'revokeInvite') {
        const res = await fetch(`/api/admin/manage/invitations/${pendingConfirm.invitation.id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || t('adminManage.actionFailed'));
        } else {
          onActionSuccess(`${t('adminManage.inviteRevokedSuccess')} (${pendingConfirm.invitation.email})`);
          await loadOverview();
        }
      }
    } catch {
      setError(t('adminManage.actionFailed'));
    } finally {
      setSubmittingConfirm(false);
      setPendingConfirm(null);
    }
  };

  const roleBadgeClass = (role: string) => {
    if (role === 'super_admin') {
      return 'bg-[#176B45] text-white dark:bg-[#228B5B]';
    }
    if (role === 'admin') {
      return 'bg-[#E8F5ED] text-[#176B45] border border-[#176B45]/25 dark:bg-[#176B45]/20 dark:text-[#48B884] dark:border-[#25382F]';
    }
    return 'bg-[#EFF4F1] text-[#202A25] border border-[#DCE5DF] dark:bg-[#1A2821] dark:text-[#F2F6F3] dark:border-[#25382F]';
  };

  return (
    <div className="space-y-6" data-testid="manage-administrators-panel">
      {/* Owner Sovereignty Banner */}
      <div className="flex items-start gap-3 rounded-xl border border-[#176B45]/30 bg-[#E8F5ED] p-4 text-xs text-[#176B45] dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-[#48B884]">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
        <div>
          <p className="font-semibold">{t('adminManage.ownerSovereigntyTitle')}</p>
          <p className="mt-0.5 leading-relaxed opacity-90">{t('adminManage.ownerSovereigntyDesc')}</p>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <p className="text-xs text-[#526058] dark:text-[#B4C4BA]">
              {t('adminManage.kpiTotalAdmins')}
            </p>
          </CardHeader>
          <CardContent>
            <p
              data-testid="kpi-total-admins"
              className="font-display text-2xl font-semibold text-[#202A25] dark:text-[#F2F6F3] tabular-nums"
            >
              {stats.totalAdmins}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <p className="text-xs text-[#526058] dark:text-[#B4C4BA]">
              {t('adminManage.kpiActiveAdmins')}
            </p>
          </CardHeader>
          <CardContent>
            <p
              data-testid="kpi-active-admins"
              className="font-display text-2xl font-semibold text-[#176B45] dark:text-[#48B884] tabular-nums"
            >
              {stats.activeAdmins}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <p className="text-xs text-[#526058] dark:text-[#B4C4BA]">
              {t('adminManage.kpiPendingInvites')}
            </p>
          </CardHeader>
          <CardContent>
            <p
              data-testid="kpi-pending-invites"
              className="font-display text-2xl font-semibold text-[#B45309] dark:text-amber-400 tabular-nums"
            >
              {stats.pendingInvitations}
            </p>
          </CardContent>
        </Card>
      </div>

      {error && (
        <div
          role="alert"
          dir="auto"
          className="rounded-xl border border-red-300 bg-red-50 p-3.5 text-xs font-medium text-[#991B1B] dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {/* Invite New Administrator Form */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <MailPlus className="h-5 w-5 text-[#176B45] dark:text-[#48B884]" />
            {t('adminManage.inviteFormTitle')}
          </CardTitle>
          <p className="text-xs text-[#526058] dark:text-[#B4C4BA]">
            {t('adminManage.inviteFormSubtitle')}
          </p>
        </CardHeader>
        <CardContent className="space-y-5">
          <form onSubmit={handleInviteFormSubmit} className="space-y-5">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="invite-admin-email">{t('auth.email')}</Label>
                <Input
                  id="invite-admin-email"
                  data-testid="invite-admin-email"
                  type="email"
                  required
                  placeholder="moderator@example.org"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="invite-admin-name">{t('auth.fullName')}</Label>
                <Input
                  id="invite-admin-name"
                  data-testid="invite-admin-name"
                  type="text"
                  placeholder={t('adminManage.fullNamePlaceholder')}
                  value={inviteFullName}
                  onChange={(e) => setInviteFullName(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="invite-admin-role">{t('adminManage.assignedRoleLabel')}</Label>
                <Select
                  id="invite-admin-role"
                  data-testid="invite-admin-role"
                  value={inviteRole}
                  onChange={(e) => handleInviteRoleChange(e.target.value as 'admin' | 'moderator')}
                >
                  <option value="admin">{t('staffRoles.admin')}</option>
                  <option value="moderator">{t('staffRoles.moderator')}</option>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label>{t('adminManage.permissionsLabel')}</Label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {availablePermissionsForRole(inviteRole).map((perm) => {
                  const checked = invitePermissions.includes(perm);
                  return (
                    <label
                      key={perm}
                      className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'border-[#176B45]/40 bg-[#E8F5ED] text-[#176B45] dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-[#48B884]'
                          : 'border-[#DCE5DF] bg-[#F8FAF9] text-[#526058] dark:border-[#25382F] dark:bg-[#131E19] dark:text-[#B4C4BA]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleInvitePermission(perm)}
                        className="h-3.5 w-3.5 rounded border-[#DCE5DF] text-[#176B45] focus:ring-[#176B45]"
                      />
                      <span className="font-medium">{t(`adminPermissions.${perm}`)}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="submit" data-testid="invite-admin-submit">
                <MailPlus className="h-4 w-4" />
                {t('adminManage.sendInviteBtn')}
              </Button>
            </div>
          </form>

          {latestAcceptUrl && (
            <div
              data-testid="invite-generated-link-box"
              className="rounded-xl border border-[#176B45]/30 bg-[#E8F5ED] p-4 dark:border-emerald-800 dark:bg-emerald-950/40"
            >
              <p className="text-xs font-semibold text-[#176B45] dark:text-[#48B884]">
                {t('adminManage.generatedInviteLinkTitle')}
              </p>
              <p className="mt-1 text-xs text-[#125637] dark:text-emerald-200/80">
                {t('adminManage.generatedInviteLinkHint')}
              </p>
              <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center">
                <code
                  data-testid="invite-generated-link"
                  dir="ltr"
                  className="flex-1 overflow-x-auto rounded-lg border border-[#176B45]/20 bg-white px-3 py-2 font-mono text-xs text-[#202A25] dark:border-stone-700 dark:bg-[#131E19] dark:text-[#F2F6F3]"
                >
                  {latestAcceptUrl}
                </code>
                <Button type="button" size="sm" variant="outline" onClick={handleCopyInviteLink}>
                  {copiedInvite ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedInvite ? t('campaignDetail.copied') : t('campaignDetail.copyLink')}
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Administrators Table */}
      <Card>
        <CardHeader>
          <CardTitle>{t('adminManage.adminsTableTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-[#526058]">Loading...</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-[#DCE5DF] text-xs uppercase text-[#526058] dark:border-[#25382F] dark:text-[#B4C4BA]">
                  <tr>
                    <th className="py-3 text-start">{t('adminManage.colNameEmail')}</th>
                    <th className="py-3 text-start">{t('adminManage.colRole')}</th>
                    <th className="py-3 text-start">{t('adminManage.colStatus')}</th>
                    <th className="py-3 text-start">{t('adminManage.colDateAdded')}</th>
                    <th className="py-3 text-start">{t('adminManage.colLastActivity')}</th>
                    <th className="py-3 text-end">{t('adminManage.colActions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE5DF] dark:divide-[#25382F]">
                  {admins.map((admin) => {
                    const isProtectedOwner =
                      admin.isPlatformOwner || admin.adminRole === 'super_admin';
                    return (
                      <tr key={admin.id} data-testid={`admin-row-${admin.email}`}>
                        <td className="py-3.5">
                          <div className="font-semibold text-[#202A25] dark:text-[#F2F6F3]">
                            {admin.fullName}
                          </div>
                          <div className="font-mono text-xs text-[#526058] dark:text-[#B4C4BA]">
                            {admin.email}
                          </div>
                        </td>
                        <td className="py-3.5">
                          <span
                            className={`inline-flex items-center rounded-md px-2.5 py-0.5 text-xs font-semibold ${roleBadgeClass(
                              admin.adminRole
                            )}`}
                          >
                            {t(`staffRoles.${admin.adminRole}`)}
                          </span>
                          <div className="mt-1 text-[11px] text-[#526058] dark:text-[#B4C4BA]">
                            {admin.permissions.length} {t('adminManage.permissionsCountSuffix')}
                          </div>
                        </td>
                        <td className="py-3.5 text-xs">
                          <span
                            className={`inline-flex rounded-md px-2 py-0.5 font-semibold ${
                              admin.isActive
                                ? 'bg-emerald-50 text-[#176B45] dark:bg-emerald-950/60 dark:text-[#48B884]'
                                : 'bg-red-50 text-[#991B1B] dark:bg-red-950/50 dark:text-red-300'
                            }`}
                          >
                            {admin.isActive
                              ? t('adminManage.statusActive')
                              : t('adminManage.statusInactive')}
                          </span>
                        </td>
                        <td className="py-3.5 font-mono text-xs text-[#526058] dark:text-[#B4C4BA] tabular-nums">
                          {admin.addedAt.slice(0, 10)}
                        </td>
                        <td className="py-3.5 font-mono text-xs text-[#526058] dark:text-[#B4C4BA] tabular-nums">
                          {admin.lastActivityAt ? admin.lastActivityAt.slice(0, 10) : '—'}
                        </td>
                        <td className="py-3.5 text-end">
                          {isProtectedOwner ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-[#176B45]/25 bg-[#E8F5ED] px-2.5 py-1 text-xs font-semibold text-[#176B45] dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-[#48B884]">
                              <Lock className="h-3 w-3" />
                              {t('adminManage.protectedOwnerBadge')}
                            </span>
                          ) : (
                            <div className="flex flex-wrap justify-end gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-8 text-xs"
                                data-testid={`edit-admin-${admin.email}`}
                                onClick={() => openEditModal(admin)}
                              >
                                <KeyRound className="h-3.5 w-3.5" />
                                {t('adminManage.editPermissionsBtn')}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant={admin.isActive ? 'secondary' : 'default'}
                                className="h-8 text-xs"
                                data-testid={`toggle-admin-${admin.email}`}
                                onClick={() =>
                                  setPendingConfirm({
                                    type: 'toggleActive',
                                    admin,
                                    nextActive: !admin.isActive,
                                  })
                                }
                              >
                                {admin.isActive ? (
                                  <>
                                    <UserX className="h-3.5 w-3.5" />
                                    {t('adminManage.deactivateBtn')}
                                  </>
                                ) : (
                                  <>
                                    <UserCheck className="h-3.5 w-3.5" />
                                    {t('adminManage.activateBtn')}
                                  </>
                                )}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="destructive"
                                className="h-8 text-xs"
                                data-testid={`remove-admin-${admin.email}`}
                                onClick={() =>
                                  setPendingConfirm({
                                    type: 'removeAdmin',
                                    admin,
                                  })
                                }
                              >
                                <UserMinus className="h-3.5 w-3.5" />
                                {t('adminManage.removeBtn')}
                              </Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Pending & Historical Invitations */}
      <Card>
        <CardHeader>
          <CardTitle>{t('adminManage.invitationsTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          {invitations.length === 0 ? (
            <p className="text-sm text-[#526058] dark:text-[#B4C4BA]">
              {t('adminManage.noInvitations')}
            </p>
          ) : (
            <ul className="divide-y divide-[#DCE5DF] dark:divide-[#25382F]">
              {invitations.map((inv) => (
                <li
                  key={inv.id}
                  className="flex flex-col justify-between gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-[#202A25] dark:text-[#F2F6F3]">
                        {inv.fullName}
                      </span>
                      <span className="font-mono text-[#526058] dark:text-[#B4C4BA]">
                        {inv.email}
                      </span>
                      <span className={`rounded-md px-2 py-0.5 font-semibold ${roleBadgeClass(inv.assignedRole)}`}>
                        {t(`staffRoles.${inv.assignedRole}`)}
                      </span>
                      <span className="rounded-md bg-[#EFF4F1] px-2 py-0.5 font-mono uppercase text-[#526058] dark:bg-stone-800 dark:text-stone-300">
                        {inv.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#526058] dark:text-[#B4C4BA]">
                      {inv.permissions.length} {t('adminManage.permissionsCountSuffix')} ·{' '}
                      {inv.createdAt.slice(0, 10)}
                    </p>
                  </div>

                  {inv.status === 'pending' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs text-[#991B1B] border-red-200 hover:bg-red-50 dark:border-red-900 dark:text-red-400"
                      onClick={() =>
                        setPendingConfirm({
                          type: 'revokeInvite',
                          invitation: inv,
                        })
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {t('adminManage.revokeInviteBtn')}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Administrator Activity History */}
      <Card>
        <CardHeader>
          <CardTitle>{t('adminManage.activityHistoryTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          {activityHistory.length === 0 ? (
            <p className="text-sm text-[#526058] dark:text-[#B4C4BA]">—</p>
          ) : (
            <ul className="divide-y divide-[#DCE5DF] dark:divide-[#25382F]">
              {activityHistory.slice(0, 20).map((entry) => (
                <li key={entry.id} className="py-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[#526058] dark:text-[#B4C4BA]">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-[#176B45] dark:text-[#48B884]">
                        {entry.action}
                      </span>
                      <span>·</span>
                      <span className="font-mono">{entry.actorEmail}</span>
                    </div>
                    <span className="font-mono tabular-nums">{entry.createdAt.slice(0, 10)}</span>
                  </div>
                  <p className="mt-1 text-sm text-[#202A25] dark:text-[#F2F6F3]">{entry.summary}</p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Edit Permissions Dialog */}
      <Dialog open={Boolean(editingAdmin)} onOpenChange={(o) => !o && setEditingAdmin(null)}>
        <DialogContent className="sm:max-w-xl">
          {editingAdmin && (
            <>
              <DialogHeader>
                <DialogTitle>{t('adminManage.editModalTitle')}</DialogTitle>
                <DialogDescription>
                  {editingAdmin.fullName} ({editingAdmin.email})
                </DialogDescription>
              </DialogHeader>

              <div className="mt-4 space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="edit-admin-role">{t('adminManage.assignedRoleLabel')}</Label>
                  <Select
                    id="edit-admin-role"
                    value={editRole}
                    onChange={(e) => handleEditRoleChange(e.target.value as 'admin' | 'moderator')}
                  >
                    <option value="admin">{t('staffRoles.admin')}</option>
                    <option value="moderator">{t('staffRoles.moderator')}</option>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>{t('adminManage.permissionsLabel')}</Label>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {availablePermissionsForRole(editRole).map((perm) => {
                      const checked = editPermissions.includes(perm);
                      return (
                        <label
                          key={perm}
                          className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs cursor-pointer ${
                            checked
                              ? 'border-[#176B45]/40 bg-[#E8F5ED] text-[#176B45] dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-[#48B884]'
                              : 'border-[#DCE5DF] bg-[#F8FAF9] text-[#526058] dark:border-[#25382F] dark:bg-[#131E19] dark:text-[#B4C4BA]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleEditPermission(perm)}
                            className="h-3.5 w-3.5 rounded border-[#DCE5DF] text-[#176B45] focus:ring-[#176B45]"
                          />
                          <span className="font-medium">{t(`adminPermissions.${perm}`)}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setEditingAdmin(null)}>
                    {t('adminManage.cancelBtn')}
                  </Button>
                  <Button
                    type="button"
                    data-testid="save-edit-permissions-btn"
                    onClick={() =>
                      setPendingConfirm({
                        type: 'savePermissions',
                        admin: editingAdmin,
                        nextRole: editRole,
                        nextPermissions: sanitizePermissionsForRole(editRole, editPermissions),
                      })
                    }
                  >
                    {t('adminManage.savePermissionsBtn')}
                  </Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Mandatory Confirmation Dialog Before Any Sensitive Admin Action */}
      <Dialog
        open={Boolean(pendingConfirm)}
        onOpenChange={(o) => !o && !submittingConfirm && setPendingConfirm(null)}
      >
        <DialogContent className="sm:max-w-md" data-testid="admin-action-confirm-dialog">
          {pendingConfirm && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <ShieldAlert className="h-5 w-5 text-[#B45309] dark:text-amber-400" />
                  {t('adminManage.confirmTitle')}
                </DialogTitle>
                <DialogDescription>
                  {pendingConfirm.type === 'invite' &&
                    `${t('adminManage.confirmInviteBody')} ${pendingConfirm.email} (${t(
                      `staffRoles.${pendingConfirm.assignedRole}`
                    )}).`}
                  {pendingConfirm.type === 'toggleActive' &&
                    `${
                      pendingConfirm.nextActive
                        ? t('adminManage.confirmActivateBody')
                        : t('adminManage.confirmDeactivateBody')
                    } ${pendingConfirm.admin.email}.`}
                  {pendingConfirm.type === 'savePermissions' &&
                    `${t('adminManage.confirmPermissionsBody')} ${pendingConfirm.admin.email} (${t(
                      `staffRoles.${pendingConfirm.nextRole}`
                    )}).`}
                  {pendingConfirm.type === 'removeAdmin' &&
                    `${t('adminManage.confirmRemoveBody')} ${pendingConfirm.admin.email}.`}
                  {pendingConfirm.type === 'revokeInvite' &&
                    `${t('adminManage.confirmRevokeInviteBody')} ${pendingConfirm.invitation.email}.`}
                </DialogDescription>
              </DialogHeader>

              <div className="mt-5 flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={submittingConfirm}
                  onClick={() => setPendingConfirm(null)}
                >
                  {t('adminManage.cancelBtn')}
                </Button>
                <Button
                  type="button"
                  data-testid="confirm-sensitive-admin-action"
                  variant={
                    pendingConfirm.type === 'removeAdmin' ||
                    pendingConfirm.type === 'revokeInvite' ||
                    (pendingConfirm.type === 'toggleActive' && !pendingConfirm.nextActive)
                      ? 'destructive'
                      : 'default'
                  }
                  disabled={submittingConfirm}
                  onClick={executeConfirmedAction}
                >
                  {t('adminManage.confirmProceedBtn')}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
