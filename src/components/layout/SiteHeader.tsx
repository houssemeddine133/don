import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, Moon, Sun, X } from 'lucide-react';
import { Button } from '../ui/button';
import { useI18n } from '../../i18n/I18nContext';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import type { Locale } from '../../types/database';
import { isStaffRole } from '../../lib/admin-rbac';
import { cn } from '../../lib/utils';

const LOCALES: { code: Locale; label: string; aria: string }[] = [
  { code: 'ar', label: 'AR', aria: 'العربية' },
  { code: 'fr', label: 'FR', aria: 'Français' },
  { code: 'en', label: 'EN', aria: 'English' },
];

export function SiteHeader() {
  const { t, locale, setLocale } = useI18n();
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const dashboardHref = isStaffRole(user?.role)
    ? '/dashboard/admin'
    : user?.role === 'organizer'
      ? '/dashboard/organizer'
      : user?.role === 'beneficiary'
        ? '/dashboard/beneficiary'
        : '/dashboard/donor';

  const primaryNavItems = [
    { to: '/', label: t('nav.home') },
    { to: '/discover', label: t('nav.discover') },
    { to: '/request-assistance', label: t('nav.requestAid') },
    { to: '/about', label: t('nav.about') },
    { to: '/contact', label: t('nav.contactFaq') },
  ];

  const mobileNavItems = [
    ...primaryNavItems,
    { to: '/transparency', label: t('nav.transparency') },
    { to: '/calculator', label: t('nav.calculator') },
    { to: '/feedback', label: t('nav.feedback') },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-[#E4E4E7] bg-white/95 backdrop-blur-sm dark:border-stone-800 dark:bg-stone-950/95">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Brand Icon */}
        <Link
          to="/"
          aria-label={t('brand')}
          className="flex shrink-0 items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#065F46] dark:bg-[#FAFAF9] dark:px-2 dark:py-0.5"
        >
          <img
            src="/assets/aistudio/Logo_caritatif_islamique___________9072494c.png"
            alt={t('brand')}
            referrerPolicy="no-referrer"
            className="h-11 w-auto object-contain mix-blend-multiply brightness-105 contrast-105"
          />
        </Link>

        {/* Zone 2: Primary Navigation Links (Single Row) */}
        <nav
          aria-label="Main navigation"
          className="hidden lg:flex items-center gap-5 xl:gap-6 text-sm font-medium text-[#52525B] dark:text-stone-300"
        >
          {primaryNavItems.map((item) => {
            const active =
              item.to === '/'
                ? location.pathname === '/'
                : location.pathname.startsWith(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  'whitespace-nowrap shrink-0 py-1 transition-colors hover:text-[#065F46] dark:hover:text-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#065F46] rounded-sm',
                  active &&
                    'font-semibold text-[#065F46] dark:text-emerald-400 underline decoration-[#065F46] dark:decoration-emerald-400 decoration-2 underline-offset-4'
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Zone 3: Language Switcher + Theme + Auth Buttons */}
        <div className="hidden lg:flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? t('nav.toggleLight') : t('nav.toggleDark')}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E4E4E7] bg-[#F4F4F5] text-[#18181B] transition-colors hover:bg-[#E4E4E7] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer shrink-0"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <div
            role="group"
            aria-label="Language selection"
            className="inline-flex items-center rounded-lg border border-[#E4E4E7] bg-[#F4F4F5] p-0.5 dark:border-stone-700 dark:bg-stone-900"
          >
            {LOCALES.map((loc) => (
              <button
                key={loc.code}
                type="button"
                onClick={() => setLocale(loc.code)}
                aria-label={`Switch language to ${loc.aria}`}
                aria-pressed={locale === loc.code}
                className={cn(
                  'px-2 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#065F46]',
                  locale === loc.code
                    ? 'bg-white text-[#065F46] shadow-xs dark:bg-stone-700 dark:text-white'
                    : 'text-[#52525B] hover:text-[#18181B] dark:text-stone-400 dark:hover:text-white'
                )}
              >
                {loc.label}
              </button>
            ))}
          </div>

          {user ? (
            <Button asChild size="sm" className="h-9 px-4">
              <Link to={dashboardHref}>{t('nav.dashboard')}</Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="outline" size="sm" className="h-9 px-3.5">
                <Link to="/login">{t('nav.signIn')}</Link>
              </Button>
              <Button asChild size="sm" className="h-9 px-3.5">
                <Link to="/register">{t('nav.register')}</Link>
              </Button>
            </>
          )}
        </div>

        {/* Mobile Menu Trigger */}
        <div className="flex items-center gap-2 lg:hidden">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? t('nav.toggleLight') : t('nav.toggleDark')}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E4E4E7] bg-[#F4F4F5] text-[#18181B] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? t('nav.closeMenu') : t('nav.menu')}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E4E4E7] bg-white text-[#18181B] hover:bg-[#F4F4F5] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:hover:bg-stone-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#065F46]"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="border-t border-[#E4E4E7] bg-white px-4 py-4 dark:border-stone-800 dark:bg-stone-950 lg:hidden">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1.5">
            {mobileNavItems.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className="flex min-h-[44px] items-center rounded-lg px-3 text-base font-medium text-[#18181B] hover:bg-[#ECFDF5] hover:text-[#065F46] dark:text-stone-100 dark:hover:bg-stone-900"
              >
                {item.label}
              </Link>
            ))}

            <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-[#E4E4E7] pt-3 dark:border-stone-800">
              {user ? (
                <Button asChild size="sm" className="w-full" onClick={() => setMobileOpen(false)}>
                  <Link to={dashboardHref}>{t('nav.dashboard')}</Link>
                </Button>
              ) : (
                <>
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="flex-1"
                    onClick={() => setMobileOpen(false)}
                  >
                    <Link to="/login">{t('nav.signIn')}</Link>
                  </Button>
                  <Button
                    asChild
                    size="sm"
                    className="flex-1"
                    onClick={() => setMobileOpen(false)}
                  >
                    <Link to="/register">{t('nav.register')}</Link>
                  </Button>
                </>
              )}
            </div>

            <div className="flex items-center justify-between pt-2">
              <div
                role="group"
                aria-label="Mobile language selection"
                className="inline-flex gap-1 rounded-lg bg-[#F4F4F5] p-1 dark:bg-stone-900"
              >
                {LOCALES.map((loc) => (
                  <button
                    key={loc.code}
                    type="button"
                    onClick={() => setLocale(loc.code)}
                    aria-label={`Switch language to ${loc.aria}`}
                    className={cn(
                      'min-h-[36px] px-3 text-xs font-semibold rounded-md',
                      locale === loc.code
                        ? 'bg-white text-[#065F46] shadow-xs dark:bg-stone-700 dark:text-white'
                        : 'text-[#52525B] dark:text-stone-400'
                    )}
                  >
                    {loc.label}
                  </button>
                ))}
              </div>
              <Button asChild variant="secondary" size="sm" onClick={() => setMobileOpen(false)}>
                <Link to="/discover">{t('nav.donateNow')}</Link>
              </Button>
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
