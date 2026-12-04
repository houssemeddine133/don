import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext';
import type { Locale } from '../../types/database';

export function SiteFooter() {
  const { t, locale, setLocale } = useI18n();

  const locales: { code: Locale; label: string }[] = [
    { code: 'ar', label: 'العربية' },
    { code: 'fr', label: 'Français' },
    { code: 'en', label: 'English' },
  ];

  return (
    <footer className="border-t border-[#E2DDD3] bg-[#EDE8DF]/70 text-[#1C1917] dark:border-stone-800 dark:bg-stone-950 dark:text-stone-200">
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-5">
          <div className="md:col-span-2">
            <Link
              to="/"
              aria-label={t('brand')}
              className="inline-flex items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#065F46] dark:bg-[#F7F4EE] dark:px-2.5 dark:py-1"
            >
              <img
                src="/assets/aistudio/Logo_caritatif_islamique___________9072494c.png"
                alt={t('brand')}
                referrerPolicy="no-referrer"
                className="h-14 w-auto object-contain mix-blend-multiply brightness-105 contrast-105"
              />
            </Link>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-[#57534E] dark:text-stone-400">
              {t('footer.mission')}
            </p>
          </div>

          <div>
            <h4 className="text-xs font-semibold tracking-wide text-[#57534E] dark:text-stone-400">
              {t('footer.platform')}
            </h4>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link to="/discover" className="hover:text-[#065F46] dark:hover:text-emerald-400 hover:underline">
                  {t('nav.discover')}
                </Link>
              </li>
              <li>
                <Link to="/transparency" className="hover:text-[#065F46] dark:hover:text-emerald-400 hover:underline">
                  {t('nav.transparency')}
                </Link>
              </li>
              <li>
                <Link to="/calculator" className="hover:text-[#065F46] dark:hover:text-emerald-400 hover:underline">
                  {t('nav.calculator')}
                </Link>
              </li>
              <li>
                <Link to="/request-assistance" className="hover:text-[#065F46] dark:hover:text-emerald-400 hover:underline">
                  {t('nav.requestAid')}
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-semibold tracking-wide text-[#57534E] dark:text-stone-400">
              {t('footer.accounts')}
            </h4>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link to="/login" className="hover:text-[#065F46] dark:hover:text-emerald-400 hover:underline">
                  {t('nav.signIn')}
                </Link>
              </li>
              <li>
                <Link to="/register" className="hover:text-[#065F46] dark:hover:text-emerald-400 hover:underline">
                  {t('auth.registerLink')}
                </Link>
              </li>
              <li>
                <Link to="/dashboard/donor" className="hover:text-[#065F46] dark:hover:text-emerald-400 hover:underline">
                  {t('footer.donorDashboard')}
                </Link>
              </li>
              <li>
                <Link to="/dashboard/organizer" className="hover:text-[#065F46] dark:hover:text-emerald-400 hover:underline">
                  {t('footer.organizerDashboard')}
                </Link>
              </li>
              <li>
                <Link to="/dashboard/beneficiary" className="hover:text-[#065F46] dark:hover:text-emerald-400 hover:underline">
                  {t('footer.beneficiaryDashboard')}
                </Link>
              </li>
              <li>
                <Link to="/dashboard/admin" className="hover:text-[#065F46] dark:hover:text-emerald-400 hover:underline">
                  {t('footer.adminDashboard')}
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-semibold tracking-wide text-[#57534E] dark:text-stone-400">
              {t('footer.legal')}
            </h4>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link to="/contact" className="hover:text-[#065F46] dark:hover:text-emerald-400 hover:underline">
                  {t('nav.contactFaq')}
                </Link>
              </li>
              <li>
                <Link to="/privacy" className="hover:text-[#065F46] dark:hover:text-emerald-400 hover:underline">
                  {t('footer.privacyPolicy')}
                </Link>
              </li>
              <li>
                <Link to="/terms" className="hover:text-[#065F46] dark:hover:text-emerald-400 hover:underline">
                  {t('footer.terms')}
                </Link>
              </li>
              <li>
                <Link to="/guidelines" className="hover:text-[#065F46] dark:hover:text-emerald-400 hover:underline">
                  {t('footer.guidelines')}
                </Link>
              </li>
            </ul>

            <h4 className="mt-6 text-xs font-semibold tracking-wide text-[#57534E] dark:text-stone-400">
              {t('footer.languages')}
            </h4>
            <div className="mt-2 flex flex-wrap gap-3">
              {locales.map((loc) => (
                <button
                  key={loc.code}
                  type="button"
                  onClick={() => setLocale(loc.code)}
                  className={`text-sm cursor-pointer hover:text-[#065F46] dark:hover:text-emerald-400 ${
                    locale === loc.code
                      ? 'font-semibold text-[#065F46] dark:text-emerald-400 underline underline-offset-4'
                      : 'text-[#57534E] dark:text-stone-400'
                  }`}
                >
                  {loc.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-12 border-t border-[#D6CFC3] pt-6 text-xs text-[#57534E] dark:border-stone-800 dark:text-stone-400">
          <p>{t('footer.copyright')}</p>
        </div>
      </div>
    </footer>
  );
}
