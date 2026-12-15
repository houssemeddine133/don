import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, ShieldCheck } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { useI18n } from '../i18n/I18nContext';
import { useAuth } from '../contexts/AuthContext';
import { useSupabase } from '../contexts/SupabaseContext';
import { isStaffRole } from '../lib/admin-rbac';
import { extractUrlAuthError, hasAuthCallbackParams, parseJsonSafely } from '../lib/auth-client';
import { validateLoginForm, type ValidationErrors } from '../lib/validation';
import type { UserRole } from '../types/database';

function roleDashboardPath(role: UserRole): string {
  if (isStaffRole(role)) return '/dashboard/admin';
  if (role === 'organizer') return '/dashboard/organizer';
  if (role === 'beneficiary') return '/dashboard/beneficiary';
  return '/dashboard/donor';
}

interface OwnerSetupStatus {
  supabaseConfigured: boolean;
  ownerClaimed: boolean;
  requiresSetupPasscode: boolean;
  ownerEmailHint?: string;
}

export function LoginPage() {
  const { t } = useI18n();
  const { user, login, startPreviewSession, setSessionDirect, isLoading, isSessionRestoring } =
    useAuth();
  const {
    isConfigured: isSupabaseBrowserConfigured,
    isPasswordRecovery,
    authUrlError,
    authUrlErrorPath,
  } = useSupabase();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [authError, setAuthError] = useState<string | null>(null);
  const [callbackNotice, setCallbackNotice] = useState<string | null>(null);

  const [ownerStatus, setOwnerStatus] = useState<OwnerSetupStatus | null>(null);
  const [showOwnerSetup, setShowOwnerSetup] = useState(false);
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerFullName, setOwnerFullName] = useState('Platform Owner (Super Admin)');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [ownerPasscode, setOwnerPasscode] = useState('');
  const [ownerError, setOwnerError] = useState<string | null>(null);
  const [claimingOwner, setClaimingOwner] = useState(false);

  useEffect(() => {
    const urlError =
      extractUrlAuthError(location.search, location.hash) ||
      (authUrlErrorPath === location.pathname ? authUrlError : null);
    if (urlError) {
      setAuthError(urlError);
      setCallbackNotice(null);
      return;
    }
    const query = new URLSearchParams(location.search);
    if (query.get('passwordReset') === '1') {
      setCallbackNotice(t('auth.passwordUpdatedSuccess'));
      return;
    }
    if (!isSessionRestoring && !user && hasAuthCallbackParams(location.search, location.hash)) {
      setCallbackNotice(
        'Your email confirmation was received. If you were not signed in automatically, please sign in below with your email and password.'
      );
    }
  }, [authUrlError, authUrlErrorPath, isSessionRestoring, location.hash, location.pathname, location.search, t, user]);

  useEffect(() => {
    fetch('/api/auth/owner-setup-status')
      .then((res) => (res.ok ? parseJsonSafely<OwnerSetupStatus>(res) : null))
      .then((parsed) => {
        const data = parsed?.data;
        if (data && typeof data.supabaseConfigured === 'boolean') {
          setOwnerStatus(data);
          if (data.ownerEmailHint) {
            setOwnerEmail(data.ownerEmailHint);
          }
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (isPasswordRecovery) {
      navigate('/reset-password', { replace: true });
      return;
    }
    if (!isSessionRestoring && user) {
      navigate(roleDashboardPath(user.role), { replace: true });
    }
  }, [isPasswordRecovery, isSessionRestoring, user, navigate]);

  const busy = isLoading || submitting;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;

    const validationErrors = validateLoginForm(email, password);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }
    setErrors({});
    setAuthError(null);
    setSubmitting(true);

    try {
      const res = await login(email, password);
      if (!res.ok || !res.user) {
        setAuthError(res.error || 'Authentication failed.');
        return;
      }
      navigate(roleDashboardPath(res.user.role));
    } finally {
      setSubmitting(false);
    }
  };

  const handlePreview = async (role: UserRole) => {
    if (busy) return;
    setAuthError(null);
    setSubmitting(true);
    try {
      const res = await startPreviewSession(role);
      if (!res.ok || !res.user) {
        setAuthError(res.error || 'Preview unavailable.');
        return;
      }
      navigate(roleDashboardPath(res.user.role));
    } finally {
      setSubmitting(false);
    }
  };

  const handleOwnerClaim = async (e: FormEvent) => {
    e.preventDefault();
    setOwnerError(null);
    setClaimingOwner(true);
    try {
      const res = await fetch('/api/auth/owner-setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: ownerEmail.trim(),
          fullName: ownerFullName.trim(),
          password: ownerPassword,
          setupPasscode: ownerPasscode || undefined,
        }),
      });
      const parsed = await parseJsonSafely<{
        token?: string;
        user?: NonNullable<typeof user>;
        error?: string;
      }>(res);
      const data = parsed.data;
      if (!res.ok || parsed.nonJsonError) {
        setOwnerError(data?.error || parsed.nonJsonError || t('ownerSetup.claimFailed'));
        return;
      }
      if (data?.token && data?.user) {
        setSessionDirect(data.token, data.user);
        navigate('/dashboard/admin');
      }
    } catch {
      setOwnerError(t('ownerSetup.claimFailed'));
    } finally {
      setClaimingOwner(false);
    }
  };

  const supabaseActive = Boolean(isSupabaseBrowserConfigured || ownerStatus?.supabaseConfigured);
  const showPreviewAccounts = Boolean(ownerStatus && !supabaseActive);
  const showFirstRunOwnerCard = Boolean(
    ownerStatus && !supabaseActive && !ownerStatus.ownerClaimed
  );

  return (
    <div className="mx-auto max-w-lg px-4 py-12 sm:px-6 lg:py-16 space-y-6">
      <Card>
        <CardHeader>
          <h1 className="font-display text-2xl font-semibold leading-snug tracking-tight text-[#1C1917] dark:text-stone-100">
            {t('auth.loginTitle')}
          </h1>
          <CardDescription>{t('auth.loginSubtitle')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="login-email">{t('auth.email')}</Label>
              <Input
                id="login-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              {errors.email && (
                <p className="text-xs text-[#991B1B] dark:text-red-400">{t(errors.email)}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="login-password">{t('auth.password')}</Label>
              <Input
                id="login-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              {errors.password && (
                <p className="text-xs text-[#991B1B] dark:text-red-400">{t(errors.password)}</p>
              )}
              <div className="flex justify-end pt-0.5">
                <Link
                  to="/forgot-password"
                  data-testid="forgot-password-link"
                  className="text-xs font-medium text-[#065F46] hover:underline dark:text-emerald-400"
                >
                  {t('auth.forgotPasswordLink')}
                </Link>
              </div>
            </div>

            {callbackNotice && !authError && (
              <div
                role="status"
                data-testid="login-callback-notice"
                className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-[#065F46] dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span dir="auto">{callbackNotice}</span>
              </div>
            )}

            {authError && (
              <div
                role="alert"
                data-testid="login-error-alert"
                className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-[#991B1B] dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span dir="auto">{authError}</span>
              </div>
            )}

            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              {busy ? t('auth.signingInBtn') : t('auth.signInBtn')}
            </Button>
          </form>

          <p className="text-center text-sm text-[#57534E] dark:text-stone-400">
            {t('auth.noAccount')}{' '}
            <Link
              to="/register"
              className="font-semibold text-[#065F46] hover:underline dark:text-emerald-400"
            >
              {t('auth.registerLink')}
            </Link>
          </p>

          {showPreviewAccounts && (
            <div className="border-t border-[#E2DDD3] pt-5 dark:border-stone-800">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#57534E] dark:text-stone-400">
                {t('auth.previewAccountsTitle')}
              </h4>
              <p className="mt-1.5 text-xs leading-relaxed text-[#57534E] dark:text-stone-400">
                {t('auth.previewAccountsBody')}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => handlePreview('donor')}
                >
                  {t('auth.quickPreviewDonor')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => handlePreview('beneficiary')}
                >
                  {t('auth.quickPreviewBeneficiary')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => handlePreview('organizer')}
                >
                  {t('auth.quickPreviewOrganizer')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => handlePreview('super_admin')}
                >
                  {t('auth.quickPreviewSuperAdmin')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => handlePreview('admin')}
                >
                  {t('auth.quickPreviewAdmin')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => handlePreview('moderator')}
                >
                  {t('auth.quickPreviewModerator')}
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {showFirstRunOwnerCard && (
        <Card className="border-[#065F46]/30">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#065F46] dark:text-emerald-400">
                <ShieldCheck className="h-4 w-4" />
                <span>{t('ownerSetup.title')}</span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setShowOwnerSetup((prev) => !prev)}
              >
                {showOwnerSetup ? t('nav.closeMenu') : t('ownerSetup.openBtn')}
              </Button>
            </div>
            <CardDescription>{t('ownerSetup.subtitle')}</CardDescription>
          </CardHeader>
          {showOwnerSetup && (
            <CardContent>
              <form onSubmit={handleOwnerClaim} className="space-y-3.5">
                <div className="space-y-1.5">
                  <Label htmlFor="owner-email">{t('auth.email')}</Label>
                  <Input
                    id="owner-email"
                    type="email"
                    required
                    value={ownerEmail}
                    onChange={(e) => setOwnerEmail(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="owner-name">{t('auth.fullName')}</Label>
                  <Input
                    id="owner-name"
                    type="text"
                    value={ownerFullName}
                    onChange={(e) => setOwnerFullName(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="owner-password">{t('auth.password')}</Label>
                  <Input
                    id="owner-password"
                    type="password"
                    minLength={8}
                    required
                    value={ownerPassword}
                    onChange={(e) => setOwnerPassword(e.target.value)}
                  />
                </div>
                {ownerStatus?.requiresSetupPasscode && (
                  <div className="space-y-1.5">
                    <Label htmlFor="owner-passcode">{t('ownerSetup.passcodeLabel')}</Label>
                    <Input
                      id="owner-passcode"
                      type="password"
                      required
                      value={ownerPasscode}
                      onChange={(e) => setOwnerPasscode(e.target.value)}
                    />
                  </div>
                )}
                {ownerError && (
                  <p className="text-xs font-medium text-[#991B1B] dark:text-red-400">
                    {ownerError}
                  </p>
                )}
                <Button type="submit" className="w-full" disabled={claimingOwner}>
                  {t('ownerSetup.submitBtn')}
                </Button>
              </form>
            </CardContent>
          )}
        </Card>
      )}
    </div>
  );
}
