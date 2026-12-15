import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { Button } from '../ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { useAuth } from '../../contexts/AuthContext';
import { useI18n } from '../../i18n/I18nContext';
import { getPasswordStrength, validatePasswordResetForm } from '../../lib/validation';

interface ChangePasswordCardProps {
  onSuccess?: (message: string) => void;
}

export function ChangePasswordCard({ onSuccess }: ChangePasswordCardProps) {
  const { t } = useI18n();
  const { user, changePassword, isLoading } = useAuth();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const isPreviewAccount = Boolean(user?.id?.startsWith('preview-'));
  const busy = isLoading || submitting;
  const strength = getPasswordStrength(newPassword);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || isPreviewAccount) return;

    const nextErrors: Record<string, string> = {};
    if (!currentPassword) {
      nextErrors.currentPassword = 'auth.currentPasswordRequired';
    }
    const resetErrors = validatePasswordResetForm(newPassword, confirmPassword);
    Object.assign(nextErrors, resetErrors);

    if (currentPassword && newPassword && currentPassword === newPassword) {
      nextErrors.password = 'auth.passwordMustDiffer';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setSubmitError(null);
      setSuccessMessage(null);
      return;
    }

    setErrors({});
    setSubmitError(null);
    setSuccessMessage(null);
    setSubmitting(true);

    try {
      const res = await changePassword(currentPassword, newPassword);
      if (!res.ok) {
        setSubmitError(res.error || t('auth.passwordChangeFailed'));
        return;
      }

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      const msg = t('auth.passwordChangeSuccess');
      setSuccessMessage(msg);
      onSuccess?.(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-[#065F46] dark:text-emerald-400">
          <KeyRound className="h-4 w-4" />
          <span>{t('auth.changePasswordEyebrow')}</span>
        </div>
        <CardTitle>{t('auth.changePasswordTitle')}</CardTitle>
        <CardDescription>{t('auth.changePasswordSubtitle')}</CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {user?.email && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-[#065F46] dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              {t('auth.recoveringAccountFor')}{' '}
              <strong dir="ltr" className="font-semibold">
                {user.email}
              </strong>
            </span>
            <Link
              to="/forgot-password"
              className="font-semibold underline underline-offset-4 hover:text-[#047857] dark:hover:text-emerald-200"
            >
              {t('auth.forgotPasswordLink')}
            </Link>
          </div>
        )}

        {isPreviewAccount && (
          <div
            role="status"
            data-testid="change-password-preview-notice"
            className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
            <p className="leading-relaxed">{t('auth.changePasswordPreviewNotice')}</p>
          </div>
        )}

        {successMessage && (
          <div
            role="status"
            data-testid="change-password-success"
            className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-medium text-[#065F46] dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="leading-relaxed">{successMessage}</p>
          </div>
        )}

        {submitError && (
          <div
            role="alert"
            data-testid="change-password-error"
            className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-[#991B1B] dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="leading-relaxed" dir="auto">
              {submitError}
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="admin-current-password">{t('auth.currentPassword')}</Label>
            <div className="relative">
              <Input
                id="admin-current-password"
                data-testid="current-password-input"
                type={showCurrent ? 'text' : 'password'}
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                disabled={isPreviewAccount}
                className="pe-10"
              />
              <button
                type="button"
                onClick={() => setShowCurrent((prev) => !prev)}
                aria-label={showCurrent ? t('auth.hidePassword') : t('auth.showPassword')}
                className="absolute inset-y-0 end-0 flex items-center px-3 text-[#52525B] hover:text-[#18181B] dark:text-stone-400 dark:hover:text-stone-100"
              >
                {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {errors.currentPassword && (
              <p className="text-xs text-[#991B1B] dark:text-red-400">{t(errors.currentPassword)}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="admin-new-password">{t('auth.newPassword')}</Label>
            <div className="relative">
              <Input
                id="admin-new-password"
                data-testid="new-password-input"
                type={showNew ? 'text' : 'password'}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                disabled={isPreviewAccount}
                className="pe-10"
              />
              <button
                type="button"
                onClick={() => setShowNew((prev) => !prev)}
                aria-label={showNew ? t('auth.hidePassword') : t('auth.showPassword')}
                className="absolute inset-y-0 end-0 flex items-center px-3 text-[#52525B] hover:text-[#18181B] dark:text-stone-400 dark:hover:text-stone-100"
              >
                {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {errors.password && (
              <p className="text-xs text-[#991B1B] dark:text-red-400">{t(errors.password)}</p>
            )}

            {newPassword.length > 0 && (
              <div className="space-y-1 pt-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#52525B] dark:text-stone-400">
                    {t('auth.passwordStrengthLabel')}
                  </span>
                  <span
                    className={`font-semibold ${
                      strength.level === 'strong'
                        ? 'text-[#065F46] dark:text-emerald-400'
                        : strength.level === 'fair'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-[#991B1B] dark:text-red-400'
                    }`}
                  >
                    {strength.level === 'strong'
                      ? t('auth.strengthStrong')
                      : strength.level === 'fair'
                        ? t('auth.strengthFair')
                        : t('auth.strengthWeak')}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <div
                    className={`h-1.5 rounded-full ${
                      strength.level === 'weak'
                        ? 'bg-[#991B1B]'
                        : strength.level === 'fair'
                          ? 'bg-amber-500'
                          : 'bg-[#065F46]'
                    }`}
                  />
                  <div
                    className={`h-1.5 rounded-full ${
                      strength.level === 'fair'
                        ? 'bg-amber-500'
                        : strength.level === 'strong'
                          ? 'bg-[#065F46]'
                          : 'bg-[#E4E4E7] dark:bg-stone-700'
                    }`}
                  />
                  <div
                    className={`h-1.5 rounded-full ${
                      strength.level === 'strong'
                        ? 'bg-[#065F46]'
                        : 'bg-[#E4E4E7] dark:bg-stone-700'
                    }`}
                  />
                </div>
              </div>
            )}
            <p className="text-xs text-[#52525B] dark:text-stone-400">{t('auth.passwordHint')}</p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="admin-confirm-password">{t('auth.confirmNewPassword')}</Label>
            <div className="relative">
              <Input
                id="admin-confirm-password"
                data-testid="confirm-new-password-input"
                type={showConfirm ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={isPreviewAccount}
                className="pe-10"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((prev) => !prev)}
                aria-label={showConfirm ? t('auth.hidePassword') : t('auth.showPassword')}
                className="absolute inset-y-0 end-0 flex items-center px-3 text-[#52525B] hover:text-[#18181B] dark:text-stone-400 dark:hover:text-stone-100"
              >
                {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {errors.confirmPassword && (
              <p className="text-xs text-[#991B1B] dark:text-red-400">
                {t(errors.confirmPassword)}
              </p>
            )}
          </div>

          <Button
            type="submit"
            disabled={busy || isPreviewAccount}
            data-testid="change-password-submit-btn"
            className="whitespace-nowrap"
          >
            {busy ? t('auth.savingNewPasswordBtn') : t('auth.changePasswordSubmitBtn')}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
