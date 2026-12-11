import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Select } from '../components/ui/select';
import { useI18n } from '../i18n/I18nContext';
import { useAuth } from '../contexts/AuthContext';
import { isStaffRole } from '../lib/admin-rbac';
import {
  ALGERIA_WILAYAS,
  SUPPORTED_COUNTRIES,
  validateRegistrationForm,
  type ValidationErrors,
} from '../lib/validation';
import type { Locale, UserRole } from '../types/database';

function roleDashboardPath(role: UserRole): string {
  if (isStaffRole(role)) return '/dashboard/admin';
  if (role === 'organizer') return '/dashboard/organizer';
  if (role === 'beneficiary') return '/dashboard/beneficiary';
  return '/dashboard/donor';
}

export function RegisterPage() {
  const { t, locale } = useI18n();
  const { user, register, isLoading, isSessionRestoring } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('donor');
  const [country, setCountry] = useState('Algeria');
  const [wilaya, setWilaya] = useState('Algiers');
  const [preferredLocale, setPreferredLocale] = useState<Locale>(locale);
  const [acceptedPrivacy, setAcceptedPrivacy] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [authError, setAuthError] = useState<string | null>(null);
  const [confirmationMessage, setConfirmationMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isSessionRestoring && user) {
      navigate(roleDashboardPath(user.role), { replace: true });
    }
  }, [isSessionRestoring, user, navigate]);

  const busy = isLoading || submitting;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;

    const input = {
      fullName,
      email,
      password,
      role,
      country,
      wilaya,
      preferredLocale,
      acceptedPrivacy,
    };

    const validationErrors = validateRegistrationForm(input);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setErrors({});
    setAuthError(null);
    setConfirmationMessage(null);
    setSubmitting(true);

    try {
      const res = await register(input);
      if (res.ok && res.requiresEmailConfirmation) {
        setConfirmationMessage(
          res.message ||
            'Account created. Please check your email inbox and click the confirmation link before signing in.'
        );
        return;
      }

      if (!res.ok || !res.user) {
        setAuthError(res.error || 'Registration failed.');
        return;
      }

      navigate(roleDashboardPath(res.user.role));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl px-4 py-12 sm:px-6 lg:py-16">
      <Card>
        <CardHeader>
          <h1 className="font-display text-2xl font-semibold leading-snug tracking-tight text-[#1C1917] dark:text-stone-100">
            {t('auth.registerTitle')}
          </h1>
          <CardDescription>{t('auth.registerSubtitle')}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="reg-fullname">{t('auth.fullName')}</Label>
              <Input
                id="reg-fullname"
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
              {errors.fullName && (
                <p className="text-xs text-[#991B1B] dark:text-red-400">{t(errors.fullName)}</p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="reg-email">{t('auth.email')}</Label>
                <Input
                  id="reg-email"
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
                <Label htmlFor="reg-password">{t('auth.password')}</Label>
                <Input
                  id="reg-password"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                {errors.password && (
                  <p className="text-xs text-[#991B1B] dark:text-red-400">{t(errors.password)}</p>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="reg-role">{t('auth.role')}</Label>
              <Select
                id="reg-role"
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
              >
                <option value="donor">{t('auth.roleDonor')}</option>
                <option value="beneficiary">{t('auth.roleBeneficiary')}</option>
                <option value="organizer">{t('auth.roleOrganizer')}</option>
              </Select>
              {errors.role && (
                <p className="text-xs text-[#991B1B] dark:text-red-400">{t(errors.role)}</p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="reg-country">{t('auth.country')}</Label>
                <Select
                  id="reg-country"
                  value={country}
                  onChange={(e) => {
                    const next = e.target.value;
                    setCountry(next);
                    setWilaya(next === 'Algeria' ? 'Algiers' : next);
                  }}
                >
                  {SUPPORTED_COUNTRIES.map((c) => (
                    <option key={c} value={c}>
                      {t(`countries.${c}`) || c}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="reg-wilaya">{t('auth.wilaya')}</Label>
                {country === 'Algeria' ? (
                  <Select
                    id="reg-wilaya"
                    value={wilaya}
                    onChange={(e) => setWilaya(e.target.value)}
                  >
                    {ALGERIA_WILAYAS.map((w) => (
                      <option key={w} value={w}>
                        {w}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <Input
                    id="reg-wilaya"
                    value={wilaya}
                    onChange={(e) => setWilaya(e.target.value)}
                  />
                )}
                {errors.wilaya && (
                  <p className="text-xs text-[#991B1B] dark:text-red-400">{t(errors.wilaya)}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="reg-locale">{t('auth.preferredLanguage')}</Label>
                <Select
                  id="reg-locale"
                  value={preferredLocale}
                  onChange={(e) => setPreferredLocale(e.target.value as Locale)}
                >
                  <option value="ar">العربية</option>
                  <option value="fr">Français</option>
                  <option value="en">English</option>
                </Select>
              </div>
            </div>

            <div className="flex items-start gap-2.5 pt-2">
              <input
                id="reg-privacy"
                type="checkbox"
                checked={acceptedPrivacy}
                onChange={(e) => setAcceptedPrivacy(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-[#D6CFC3] text-[#065F46] focus:ring-[#065F46]"
              />
              <Label
                htmlFor="reg-privacy"
                className="text-xs leading-relaxed text-[#57534E] dark:text-stone-400"
              >
                {t('auth.privacyConsent')}
              </Label>
            </div>
            {errors.acceptedPrivacy && (
              <p className="text-xs text-[#991B1B] dark:text-red-400">
                {t(errors.acceptedPrivacy)}
              </p>
            )}

            {confirmationMessage && (
              <div
                role="status"
                data-testid="register-confirmation-alert"
                className="flex flex-col gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm font-medium text-[#065F46] dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
              >
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span dir="auto">{confirmationMessage}</span>
                </div>
                <Link
                  to="/login"
                  className="self-start text-xs font-semibold underline hover:text-[#047857] dark:hover:text-emerald-200"
                >
                  {t('auth.loginLink')}
                </Link>
              </div>
            )}

            {authError && (
              <div
                role="alert"
                data-testid="register-error-alert"
                className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-[#991B1B] dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span dir="auto">{authError}</span>
              </div>
            )}

            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              {busy ? t('auth.registeringBtn') : t('auth.registerBtn')}
            </Button>

            <p className="pt-2 text-center text-sm text-[#57534E] dark:text-stone-400">
              {t('auth.haveAccount')}{' '}
              <Link
                to="/login"
                className="font-semibold text-[#065F46] hover:underline dark:text-emerald-400"
              >
                {t('auth.loginLink')}
              </Link>
            </p>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
