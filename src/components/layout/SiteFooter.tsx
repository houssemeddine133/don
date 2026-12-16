import { Link } from 'react-router-dom';
import { Globe, Mail, MapPin, Phone, Share2 } from 'lucide-react';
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
    <footer className="border-t border-[#DCE5DF] bg-[#EFF4F1] text-[#202A25] dark:border-[#25382F] dark:bg-[#0D1411] dark:text-[#F2F6F3]">
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-5">
          <div className="md:col-span-2 space-y-4">
            <Link
              to="/"
              aria-label={t('brand')}
              className="inline-flex items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176B45] dark:bg-[#F8FAF9] dark:px-2.5 dark:py-1"
            >
              <img
                src="/assets/aistudio/Logo_caritatif_islamique___________9072494c.png"
                alt={t('brand')}
                referrerPolicy="no-referrer"
                className="h-14 w-auto object-contain mix-blend-multiply brightness-105 contrast-105"
              />
            </Link>
            <p className="max-w-sm text-sm leading-relaxed text-[#4E5E56] dark:text-[#B0BEB7]">
              {t('footer.mission')}
            </p>

            <div className="space-y-1.5 text-xs text-[#4E5E56] dark:text-[#B0BEB7]">
              <p className="font-semibold text-[#202A25] dark:text-[#F2F6F3]">
                {t('footer.contactHeading')}
              </p>
              <p className="flex items-center gap-2">
                <Mail className="h-3.5 w-3.5 text-[#176B45] dark:text-[#7CD9AC] shrink-0" />
                <span dir="ltr">{t('footer.contactEmail')}</span>
              </p>
              <p className="flex items-center gap-2">
                <Phone className="h-3.5 w-3.5 text-[#176B45] dark:text-[#7CD9AC] shrink-0" />
                <span dir="ltr">{t('footer.contactPhone')}</span>
              </p>
              <p className="flex items-center gap-2">
                <MapPin className="h-3.5 w-3.5 text-[#176B45] dark:text-[#7CD9AC] shrink-0" />
                <span>{t('footer.contactAddress')}</span>
              </p>
            </div>
          </div>

          <div>
            <h4 className="text-xs font-semibold tracking-wide text-[#4E5E56] dark:text-[#B0BEB7]">
              {t('footer.platform')}
            </h4>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link to="/discover" className="hover:text-[#176B45] dark:hover:text-[#7CD9AC] hover:underline">
                  {t('nav.discover')}
                </Link>
              </li>
              <li>
                <Link to="/about" className="hover:text-[#176B45] dark:hover:text-[#7CD9AC] hover:underline">
                  {t('nav.about')}
                </Link>
              </li>
              <li>
                <Link to="/transparency" className="hover:text-[#176B45] dark:hover:text-[#7CD9AC] hover:underline">
                  {t('nav.transparency')}
                </Link>
              </li>
              <li>
                <Link to="/calculator" className="hover:text-[#176B45] dark:hover:text-[#7CD9AC] hover:underline">
                  {t('nav.calculator')}
                </Link>
              </li>
              <li>
                <Link to="/request-assistance" className="hover:text-[#176B45] dark:hover:text-[#7CD9AC] hover:underline">
                  {t('nav.requestAid')}
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-semibold tracking-wide text-[#4E5E56] dark:text-[#B0BEB7]">
              {t('footer.accounts')}
            </h4>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link to="/login" className="hover:text-[#176B45] dark:hover:text-[#7CD9AC] hover:underline">
                  {t('nav.signIn')}
                </Link>
              </li>
              <li>
                <Link to="/register" className="hover:text-[#176B45] dark:hover:text-[#7CD9AC] hover:underline">
                  {t('auth.registerLink')}
                </Link>
              </li>
              <li>
                <Link to="/dashboard/donor" className="hover:text-[#176B45] dark:hover:text-[#7CD9AC] hover:underline">
                  {t('footer.donorDashboard')}
                </Link>
              </li>
              <li>
                <Link to="/dashboard/organizer" className="hover:text-[#176B45] dark:hover:text-[#7CD9AC] hover:underline">
                  {t('footer.organizerDashboard')}
                </Link>
              </li>
              <li>
                <Link to="/dashboard/beneficiary" className="hover:text-[#176B45] dark:hover:text-[#7CD9AC] hover:underline">
                  {t('footer.beneficiaryDashboard')}
                </Link>
              </li>
              <li>
                <Link to="/dashboard/admin" className="hover:text-[#176B45] dark:hover:text-[#7CD9AC] hover:underline">
                  {t('footer.adminDashboard')}
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-semibold tracking-wide text-[#4E5E56] dark:text-[#B0BEB7]">
              {t('footer.legal')}
            </h4>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link to="/contact" className="hover:text-[#176B45] dark:hover:text-[#7CD9AC] hover:underline">
                  {t('nav.contactFaq')}
                </Link>
              </li>
              <li>
                <Link to="/feedback" className="hover:text-[#176B45] dark:hover:text-[#7CD9AC] hover:underline">
                  {t('nav.feedback')}
                </Link>
              </li>
              <li>
                <Link to="/privacy" className="hover:text-[#176B45] dark:hover:text-[#7CD9AC] hover:underline">
                  {t('footer.privacyPolicy')}
                </Link>
              </li>
              <li>
                <Link to="/terms" className="hover:text-[#176B45] dark:hover:text-[#7CD9AC] hover:underline">
                  {t('footer.terms')}
                </Link>
              </li>
              <li>
                <Link to="/guidelines" className="hover:text-[#176B45] dark:hover:text-[#7CD9AC] hover:underline">
                  {t('footer.guidelines')}
                </Link>
              </li>
            </ul>

            <h4 className="mt-6 text-xs font-semibold tracking-wide text-[#4E5E56] dark:text-[#B0BEB7]">
              {t('footer.languages')}
            </h4>
            <div className="mt-2 flex flex-wrap gap-3">
              {locales.map((loc) => (
                <button
                  key={loc.code}
                  type="button"
                  onClick={() => setLocale(loc.code)}
                  className={`text-sm cursor-pointer hover:text-[#176B45] dark:hover:text-[#7CD9AC] ${
                    locale === loc.code
                      ? 'font-semibold text-[#176B45] dark:text-[#7CD9AC] underline decoration-[#D9A441] underline-offset-4'
                      : 'text-[#4E5E56] dark:text-[#B0BEB7]'
                  }`}
                >
                  {loc.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col justify-between gap-4 border-t border-[#DCE5DF] pt-6 text-xs text-[#4E5E56] dark:border-[#25382F] dark:text-[#B0BEB7] sm:flex-row sm:items-center">
          <p>{t('footer.copyright')}</p>
          <div className="flex items-center gap-4">
            <a
              href="https://wa.me/?text=Sadaqati"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:text-[#176B45] dark:hover:text-[#7CD9AC]"
            >
              <Share2 className="h-3.5 w-3.5" />
              WhatsApp
            </a>
            <Link
              to="/transparency"
              className="inline-flex items-center gap-1 hover:text-[#176B45] dark:hover:text-[#7CD9AC]"
            >
              <Globe className="h-3.5 w-3.5" />
              {t('nav.transparency')}
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
