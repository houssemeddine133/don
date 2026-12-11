import { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, KeyRound } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader } from '../components/ui/card';
import { useI18n } from '../i18n/I18nContext';
import { useAuth } from '../contexts/AuthContext';
import { useSupabase } from '../contexts/SupabaseContext';
import { isStaffRole } from '../lib/admin-rbac';
import { extractUrlAuthError } from '../lib/auth-client';
import type { UserRole } from '../types/database';

function roleDashboardPath(role: UserRole): string {
  if (isStaffRole(role)) return '/dashboard/admin';
  if (role === 'organizer') return '/dashboard/organizer';
  if (role === 'beneficiary') return '/dashboard/beneficiary';
  return '/dashboard/donor';
}

export function AuthCallbackPage() {
  const { t } = useI18n();
  const { user, isSessionRestoring } = useAuth();
  const {
    isInitializing: isSupabaseInitializing,
    isPasswordRecovery,
    authUrlError,
    authUrlErrorPath,
    clearAuthUrlError,
  } = useSupabase();
  const location = useLocation();
  const navigate = useNavigate();

  const urlError = extractUrlAuthError(location.search, location.hash);
  const effectiveError = urlError || (authUrlErrorPath === location.pathname ? authUrlError : null);

  useEffect(() => {
    if (isSupabaseInitializing) return;

    if (isPasswordRecovery) {
      navigate('/reset-password', { replace: true });
      return;
    }

    if (effectiveError) {
      return;
    }

    if (!isSessionRestoring && user) {
      navigate(roleDashboardPath(user.role), { replace: true });
      return;
    }

    if (!isSessionRestoring && !user) {
      navigate('/login', { replace: true });
    }
  }, [
    effectiveError,
    isPasswordRecovery,
    isSessionRestoring,
    isSupabaseInitializing,
    navigate,
    user,
  ]);

  return (
    <div className="mx-auto max-w-lg px-4 py-12 sm:px-6 lg:py-16">
      <Card>
        <CardHeader>
          <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-[#065F46] dark:text-emerald-400">
            <KeyRound className="h-4 w-4" />
            <span>صدقتي · Sadaqati</span>
          </div>
          <h1 className="font-display text-2xl font-semibold leading-snug tracking-tight text-[#1C1917] dark:text-stone-100">
            {effectiveError ? t('auth.invalidRecoveryLinkTitle') : t('auth.verifyingRecoverySession')}
          </h1>
          {!effectiveError && <CardDescription>{t('auth.loginSubtitle')}</CardDescription>}
        </CardHeader>

        <CardContent className="space-y-4">
          {effectiveError ? (
            <div
              role="alert"
              data-testid="auth-callback-error"
              className="space-y-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-[#991B1B] dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                <p className="text-xs leading-relaxed" dir="auto">
                  {effectiveError}
                </p>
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
            <p className="py-4 text-center text-sm text-[#57534E] dark:text-stone-400">
              {t('auth.verifyingRecoverySession')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
