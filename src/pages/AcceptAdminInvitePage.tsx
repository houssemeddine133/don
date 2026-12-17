import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, KeyRound, ShieldCheck } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { useI18n } from '../i18n/I18nContext';
import { useAuth } from '../contexts/AuthContext';
import { useSupabase } from '../contexts/SupabaseContext';
import type { AdminPermission } from '../types/database';

interface ValidatedInvite {
  id: string;
  email: string;
  fullName: string;
  assignedRole: 'admin' | 'moderator';
  permissions: AdminPermission[];
  status: string;
  invitedByEmail: string;
  expiresAt: string;
}

export function AcceptAdminInvitePage() {
  const { t } = useI18n();
  const { user, token: authToken, setSessionDirect } = useAuth();
  const { client: supabaseClient } = useSupabase();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const inviteToken = (searchParams.get('token') || '').trim();
  const [loading, setLoading] = useState(true);
  const [invite, setInvite] = useState<ValidatedInvite | null>(null);
  const [hasExistingAccount, setHasExistingAccount] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    setValidationError(null);
    setInvite(null);
    if (!inviteToken) {
      setValidationError(t('acceptInvite.missingToken'));
      setLoading(false);
      return;
    }
    setLoading(true);
    fetch(`/api/auth/admin-invite/validate?token=${encodeURIComponent(inviteToken)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) {
          setValidationError(data.error || t('acceptInvite.invalidToken'));
          return;
        }
        setInvite(data.invitation);
        setHasExistingAccount(Boolean(data.hasExistingAccount));
        setFullName(data.invitation?.fullName || '');
      })
      .catch(() => setValidationError(t('acceptInvite.invalidToken')))
      .finally(() => setLoading(false));
  }, [inviteToken, t]);

  const isSignedInAsInvitedEmail =
    Boolean(user && invite) &&
    user!.email.trim().toLowerCase() === invite!.email.trim().toLowerCase();

  const handleAccept = async (e: FormEvent) => {
    e.preventDefault();
    if (!inviteToken) return;
    setSubmitError(null);
    setSubmitting(true);

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken && isSignedInAsInvitedEmail) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const res = await fetch('/api/auth/admin-invite/accept', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          token: inviteToken,
          password: isSignedInAsInvitedEmail ? undefined : password,
          fullName: fullName.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error || t('acceptInvite.acceptFailed'));
        return;
      }
      if (supabaseClient && data.token && data.refreshToken) {
        await supabaseClient.auth
          .setSession({
            access_token: data.token,
            refresh_token: data.refreshToken,
          })
          .catch(() => {});
      }
      if (data.token && data.user) {
        setSessionDirect(data.token, data.user);
      }
      navigate('/dashboard/admin');
    } catch {
      setSubmitError(t('acceptInvite.acceptFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl px-4 py-12 sm:px-6 lg:py-16">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#176B45] dark:text-[#48B884]">
            <ShieldCheck className="h-4 w-4" />
            <span>{t('acceptInvite.eyebrow')}</span>
          </div>
          <h1 className="font-display text-2xl font-semibold text-[#202A25] dark:text-stone-100">
            {t('acceptInvite.title')}
          </h1>
          <CardDescription>{t('acceptInvite.subtitle')}</CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          {loading ? (
            <p className="text-sm text-[#526058]">Loading...</p>
          ) : validationError || !invite ? (
            <div className="space-y-4">
              <p
                dir="auto"
                className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-[#991B1B] dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
              >
                {validationError || t('acceptInvite.invalidToken')}
              </p>
              <Button asChild variant="outline">
                <Link to="/login">{t('nav.signIn')}</Link>
              </Button>
            </div>
          ) : invite.status !== 'pending' ? (
            <div className="space-y-4">
              <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                {t('acceptInvite.alreadyUsed')} ({invite.status})
              </p>
              <Button asChild>
                <Link to="/login">{t('nav.signIn')}</Link>
              </Button>
            </div>
          ) : (
            <form onSubmit={handleAccept} className="space-y-5">
              <div className="space-y-2 rounded-xl border border-[#DCE5DF] bg-[#F8FAF9] p-4 text-xs dark:border-stone-800 dark:bg-stone-900">
                <div className="flex justify-between gap-2">
                  <span className="text-[#526058] dark:text-stone-400">{t('auth.email')}</span>
                  <span className="font-mono font-semibold text-[#202A25] dark:text-stone-100">
                    {invite.email}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#526058] dark:text-stone-400">
                    {t('adminManage.assignedRoleLabel')}
                  </span>
                  <span className="font-semibold text-[#176B45] dark:text-[#48B884]">
                    {t(`staffRoles.${invite.assignedRole}`)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#526058] dark:text-stone-400">
                    {t('acceptInvite.invitedBy')}
                  </span>
                  <span className="font-mono text-[#202A25] dark:text-stone-200">
                    {invite.invitedByEmail}
                  </span>
                </div>
                <div className="border-t border-[#DCE5DF] pt-2 dark:border-stone-800">
                  <p className="mb-1.5 font-semibold text-[#202A25] dark:text-stone-100">
                    {t('adminManage.permissionsLabel')}:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {invite.permissions.map((perm) => (
                      <span
                        key={perm}
                        className="inline-flex items-center gap-1 rounded-md bg-[#E8F5ED] px-2 py-0.5 text-[11px] font-medium text-[#176B45] dark:bg-emerald-950/60 dark:text-[#48B884]"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        {t(`adminPermissions.${perm}`)}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {!isSignedInAsInvitedEmail && (
                <>
                  {!hasExistingAccount && (
                    <div className="space-y-1.5">
                      <Label htmlFor="accept-fullname">{t('auth.fullName')}</Label>
                      <Input
                        id="accept-fullname"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        required
                      />
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label htmlFor="accept-password">
                      {hasExistingAccount
                        ? t('acceptInvite.existingPasswordLabel')
                        : t('acceptInvite.createPasswordLabel')}
                    </Label>
                    <Input
                      id="accept-password"
                      data-testid="accept-invite-password"
                      type="password"
                      minLength={8}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </div>
                </>
              )}

              {submitError && (
                <p dir="auto" className="text-xs font-medium text-[#991B1B] dark:text-red-400">
                  {submitError}
                </p>
              )}

              <Button
                type="submit"
                size="lg"
                className="w-full"
                data-testid="accept-invite-submit"
                disabled={submitting}
              >
                <KeyRound className="h-4 w-4" />
                {t('acceptInvite.confirmAcceptBtn')}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
