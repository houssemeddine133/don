import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { useI18n } from '../i18n/I18nContext';
import { useAuth } from '../contexts/AuthContext';
import { validateLoginForm, type ValidationErrors } from '../lib/validation';
import type { UserRole } from '../types/database';

function roleDashboardPath(role: UserRole): string {
  if (role === 'admin') return '/dashboard/admin';
  if (role === 'organizer') return '/dashboard/organizer';
  if (role === 'beneficiary') return '/dashboard/beneficiary';
  return '/dashboard/donor';
}

export function LoginPage() {
  const { t } = useI18n();
  const { login, startPreviewSession, isLoading } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [authError, setAuthError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const validationErrors = validateLoginForm(email, password);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }
    setErrors({});
    setAuthError(null);

    const res = await login(email, password);
    if (!res.ok || !res.user) {
      setAuthError(res.error || 'Authentication failed.');
      return;
    }
    navigate(roleDashboardPath(res.user.role));
  };

  const handlePreview = async (role: UserRole) => {
    setAuthError(null);
    const res = await startPreviewSession(role);
    if (!res.ok || !res.user) {
      setAuthError(res.error || 'Preview unavailable.');
      return;
    }
    navigate(roleDashboardPath(res.user.role));
  };

  return (
    <div className="mx-auto max-w-lg px-4 py-12 sm:px-6 lg:py-16">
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
            </div>

            {authError && (
              <p className="text-sm font-medium text-[#991B1B] dark:text-red-400">{authError}</p>
            )}

            <Button type="submit" size="lg" className="w-full" disabled={isLoading}>
              {t('auth.signInBtn')}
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
                disabled={isLoading}
                onClick={() => handlePreview('donor')}
              >
                {t('auth.quickPreviewDonor')}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isLoading}
                onClick={() => handlePreview('beneficiary')}
              >
                {t('auth.quickPreviewBeneficiary')}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isLoading}
                onClick={() => handlePreview('organizer')}
              >
                {t('auth.quickPreviewOrganizer')}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isLoading}
                onClick={() => handlePreview('admin')}
              >
                {t('auth.quickPreviewAdmin')}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
