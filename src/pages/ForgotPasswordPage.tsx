import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, Mail } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { useI18n } from '../i18n/I18nContext';
import { useAuth } from '../contexts/AuthContext';
import { validateForgotPasswordForm, type ValidationErrors } from '../lib/validation';

export function ForgotPasswordPage() {
  const { t } = useI18n();
  const { requestPasswordReset, isLoading } = useAuth();

  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sentMessage, setSentMessage] = useState<string | null>(null);

  const busy = isLoading || submitting;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;

    const validationErrors = validateForgotPasswordForm(email);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setErrors({});
    setErrorMessage(null);
    setSentMessage(null);
    setSubmitting(true);

    try {
      const res = await requestPasswordReset(email);
      if (!res.ok) {
        setErrorMessage(res.error || 'Unable to send password recovery email.');
        return;
      }
      setSentMessage(res.message || t('auth.resetEmailSentBody'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg px-4 py-12 sm:px-6 lg:py-16">
      <Card>
        <CardHeader>
          <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-[#065F46] dark:text-emerald-400">
            <Mail className="h-4 w-4" />
            <span>صدقتي · Sadaqati</span>
          </div>
          <h1 className="font-display text-2xl font-semibold leading-snug tracking-tight text-[#1C1917] dark:text-stone-100">
            {t('auth.forgotPasswordTitle')}
          </h1>
          <CardDescription>{t('auth.forgotPasswordSubtitle')}</CardDescription>
        </CardHeader>

        <CardContent className="space-y-6">
          {sentMessage ? (
            <div
              role="status"
              data-testid="forgot-password-success"
              className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-[#065F46] dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
            >
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                <div className="space-y-1">
                  <p className="font-semibold">{t('auth.resetEmailSentTitle')}</p>
                  <p className="text-xs leading-relaxed opacity-90" dir="auto">
                    {t('auth.resetEmailSentBody')}
                  </p>
                </div>
              </div>
              <div className="pt-1">
                <Button asChild variant="outline" size="sm">
                  <Link to="/login">
                    <ArrowLeft className="h-4 w-4" />
                    {t('auth.backToLogin')}
                  </Link>
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="forgot-email">{t('auth.email')}</Label>
                <Input
                  id="forgot-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                {errors.email && (
                  <p className="text-xs text-[#991B1B] dark:text-red-400">{t(errors.email)}</p>
                )}
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  data-testid="forgot-password-error"
                  className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-[#991B1B] dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span dir="auto">{errorMessage}</span>
                </div>
              )}

              <Button
                type="submit"
                size="lg"
                className="w-full"
                data-testid="forgot-password-submit"
                disabled={busy}
              >
                {busy ? t('auth.sendingResetLinkBtn') : t('auth.sendResetLinkBtn')}
              </Button>
            </form>
          )}

          <p className="text-center text-sm text-[#57534E] dark:text-stone-400">
            <Link
              to="/login"
              className="font-semibold text-[#065F46] hover:underline dark:text-emerald-400"
            >
              {t('auth.backToLogin')}
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
