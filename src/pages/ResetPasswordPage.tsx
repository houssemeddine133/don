import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { useI18n } from '../i18n/I18nContext';
import { useAuth } from '../contexts/AuthContext';
import { useSupabase } from '../contexts/SupabaseContext';
import {
  extractRecoveryTokenParams,
  extractUrlAuthError,
  isRecoveryAccessToken,
} from '../lib/auth-client';
import {
  getPasswordStrength,
  validatePasswordResetForm,
  type ValidationErrors,
} from '../lib/validation';

export function ResetPasswordPage() {
  const { t } = useI18n();
  const { updatePasswordWithRecovery, isLoading } = useAuth();
  const {
    session: supabaseSession,
    isInitializing: isSupabaseInitializing,
    isPasswordRecovery,
    authUrlError,
    authUrlErrorPath,
    clearAuthUrlError,
    verifyRecoveryTokenHash,
  } = useSupabase();
  const location = useLocation();
  const navigate = useNavigate();

  const [isVerifyingToken, setIsVerifyingToken] = useState(false);
  const [tokenVerifyError, setTokenVerifyError] = useState<string | null>(null);
  const [verifiedTokenHash, setVerifiedTokenHash] = useState<string | null>(null);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [succeeded, setSucceeded] = useState(false);

  const urlAuthError = extractUrlAuthError(location.search, location.hash);
  const { tokenHash, type } = extractRecoveryTokenParams(location.search, location.hash);
  const scopedContextError = authUrlErrorPath === location.pathname ? authUrlError : null;

  useEffect(() => {
    if (
      isSupabaseInitializing ||
      isPasswordRecovery ||
      scopedContextError ||
      !tokenHash ||
      type !== 'recovery' ||
      verifiedTokenHash === tokenHash
    ) {
      return;
    }
    let active = true;
    setIsVerifyingToken(true);
    setTokenVerifyError(null);
    setVerifiedTokenHash(tokenHash);

    verifyRecoveryTokenHash(tokenHash)
      .then((res) => {
        if (active && !res.ok) {
          setTokenVerifyError(res.error || t('auth.invalidRecoveryLinkBody'));
        }
      })
      .finally(() => {
        if (active) {
          setIsVerifyingToken(false);
        }
      });

    return () => {
      active = false;
    };
  }, [
    isPasswordRecovery,
    isSupabaseInitializing,
    scopedContextError,
    t,
    tokenHash,
    type,
    verifiedTokenHash,
    verifyRecoveryTokenHash,
  ]);

  useEffect(() => {
    if (!succeeded) return;
    const timer = setTimeout(() => {
      navigate('/login?passwordReset=1', { replace: true });
    }, 1800);
    return () => clearTimeout(timer);
  }, [navigate, succeeded]);

  const effectiveUrlError = urlAuthError || tokenVerifyError || scopedContextError;
  const hasValidRecoverySession = Boolean(
    supabaseSession &&
      (isPasswordRecovery || isRecoveryAccessToken(supabaseSession.access_token))
  );
  const isCheckingSession = isSupabaseInitializing || isVerifyingToken;
  const busy = isLoading || submitting;
  const strength = getPasswordStrength(newPassword);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !hasValidRecoverySession) return;

    const validationErrors = validatePasswordResetForm(newPassword, confirmPassword);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setErrors({});
    setSubmitError(null);
    setSubmitting(true);

    try {
      const res = await updatePasswordWithRecovery(newPassword);
      if (!res.ok) {
        setSubmitError(res.error || 'Unable to update password.');
        return;
      }
      setSucceeded(true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg px-4 py-12 sm:px-6 lg:py-16">
      <Card>
        <CardHeader>
          <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-[#065F46] dark:text-emerald-400">
            <KeyRound className="h-4 w-4" />
            <span>صدقتي · Sadaqati</span>
          </div>
          <h1 className="font-display text-2xl font-semibold leading-snug tracking-tight text-[#1C1917] dark:text-stone-100">
            {t('auth.resetPasswordTitle')}
          </h1>
          <CardDescription>{t('auth.resetPasswordSubtitle')}</CardDescription>
        </CardHeader>

        <CardContent className="space-y-6">
          {succeeded ? (
            <div
              role="status"
              data-testid="reset-password-success"
              className="space-y-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-[#065F46] dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
            >
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                <p className="font-medium leading-relaxed">{t('auth.passwordUpdatedSuccess')}</p>
              </div>
              <Button asChild size="sm">
                <Link to="/login?passwordReset=1">{t('auth.signInBtn')}</Link>
              </Button>
            </div>
          ) : isCheckingSession ? (
            <p
              data-testid="reset-password-verifying"
              className="py-4 text-center text-sm text-[#57534E] dark:text-stone-400"
            >
              {t('auth.verifyingRecoverySession')}
            </p>
          ) : !hasValidRecoverySession || effectiveUrlError ? (
            <div
              role="alert"
              data-testid="reset-password-invalid"
              className="space-y-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-[#991B1B] dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                <div className="space-y-1">
                  <p className="font-semibold">{t('auth.invalidRecoveryLinkTitle')}</p>
                  <p className="text-xs leading-relaxed opacity-90" dir="auto">
                    {effectiveUrlError || t('auth.invalidRecoveryLinkBody')}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button asChild size="sm" onClick={clearAuthUrlError}>
                  <Link to="/forgot-password">{t('auth.requestNewResetLinkBtn')}</Link>
                </Button>
                <Button asChild variant="outline" size="sm" onClick={clearAuthUrlError}>
                  <Link to="/login">{t('auth.backToLogin')}</Link>
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              {supabaseSession?.user?.email && (
                <div
                  data-testid="reset-password-verified-email"
                  className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-[#065F46] dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300"
                >
                  <span className="font-medium">{t('auth.recoveringAccountFor')} </span>
                  <span className="font-semibold" dir="ltr">
                    {supabaseSession.user.email}
                  </span>
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="reset-new-password">{t('auth.newPassword')}</Label>
                <div className="relative">
                  <Input
                    id="reset-new-password"
                    type={showNewPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="pe-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    aria-label={
                      showNewPassword ? t('auth.hidePassword') : t('auth.showPassword')
                    }
                    className="absolute inset-y-0 end-0 flex items-center px-3 text-[#57534E] hover:text-[#1C1917] dark:text-stone-400 dark:hover:text-stone-100"
                  >
                    {showNewPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
                {errors.password && (
                  <p className="text-xs text-[#991B1B] dark:text-red-400">{t(errors.password)}</p>
                )}

                {strength.level !== 'empty' && (
                  <div className="space-y-1 pt-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#57534E] dark:text-stone-400">
                        {t('auth.passwordStrengthLabel')}
                      </span>
                      <span
                        className={
                          strength.level === 'strong'
                            ? 'font-semibold text-[#065F46] dark:text-emerald-400'
                            : strength.level === 'fair'
                              ? 'font-semibold text-amber-700 dark:text-amber-400'
                              : 'font-semibold text-[#991B1B] dark:text-red-400'
                        }
                      >
                        {strength.level === 'strong'
                          ? t('auth.strengthStrong')
                          : strength.level === 'fair'
                            ? t('auth.strengthFair')
                            : t('auth.strengthWeak')}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E2DDD3] dark:bg-stone-800">
                      <div
                        className={`h-full transition-all ${
                          strength.level === 'strong'
                            ? 'w-full bg-[#065F46]'
                            : strength.level === 'fair'
                              ? 'w-2/3 bg-amber-500'
                              : 'w-1/3 bg-[#991B1B]'
                        }`}
                      />
                    </div>
                  </div>
                )}

                <p className="text-xs text-[#57534E] dark:text-stone-400">
                  {t('auth.passwordHint')}
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="reset-confirm-password">{t('auth.confirmNewPassword')}</Label>
                <div className="relative">
                  <Input
                    id="reset-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="pe-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={
                      showConfirmPassword ? t('auth.hidePassword') : t('auth.showPassword')
                    }
                    className="absolute inset-y-0 end-0 flex items-center px-3 text-[#57534E] hover:text-[#1C1917] dark:text-stone-400 dark:hover:text-stone-100"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
                {errors.confirmPassword && (
                  <p className="text-xs text-[#991B1B] dark:text-red-400">
                    {t(errors.confirmPassword)}
                  </p>
                )}
              </div>

              {submitError && (
                <div
                  role="alert"
                  data-testid="reset-password-error"
                  className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-[#991B1B] dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span dir="auto">{submitError}</span>
                </div>
              )}

              <Button
                type="submit"
                size="lg"
                className="w-full"
                data-testid="reset-password-submit"
                disabled={busy}
              >
                {busy ? t('auth.savingNewPasswordBtn') : t('auth.saveNewPasswordBtn')}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
