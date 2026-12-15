import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, LockKeyhole, ShieldCheck } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { useI18n } from '../i18n/I18nContext';

export function AboutPage() {
  const { t } = useI18n();
  const [imgError, setImgError] = useState(false);

  return (
    <div className="bg-[#FAFAF9] dark:bg-stone-950">
      <section className="border-b border-[#E4E4E7] bg-white dark:border-stone-800 dark:bg-stone-900/40">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <p className="text-xs font-semibold tracking-wide text-[#047857] dark:text-emerald-400">
                {t('aboutPage.eyebrow')}
              </p>
              <h1 className="mt-3 font-display text-3xl font-semibold tracking-tight text-[#065F46] dark:text-emerald-400 sm:text-4xl">
                {t('aboutPage.title')}
              </h1>
              <p className="mt-4 text-base leading-relaxed text-[#52525B] dark:text-stone-300 sm:text-lg">
                {t('aboutPage.subtitle')}
              </p>

              <div className="mt-6 rounded-xl border border-[#D1FAE5] bg-[#ECFDF5] p-6 dark:border-emerald-900 dark:bg-emerald-950/30">
                <h2 className="text-base font-semibold text-[#065F46] dark:text-emerald-300">
                  {t('aboutPage.missionTitle')}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#18181B] dark:text-stone-200">
                  {t('aboutPage.missionBody')}
                </p>
              </div>

              <div className="mt-8 flex flex-wrap gap-3">
                <Button asChild size="lg">
                  <Link to="/discover">
                    {t('aboutPage.ctaDonate')}
                    <ArrowRight className="h-4 w-4 rtl:rotate-180" />
                  </Link>
                </Button>
                <Button asChild variant="secondary" size="lg">
                  <Link to="/request-assistance">{t('aboutPage.ctaRequest')}</Link>
                </Button>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="overflow-hidden rounded-xl border border-[#E4E4E7] bg-[#F4F4F5] shadow-sm dark:border-stone-800 dark:bg-stone-900">
                {!imgError ? (
                  <img
                    src="/src/assets/images/sadaqati_hero_solidarity_1797358990844.jpg"
                    alt={t('hero.imageAlt')}
                    referrerPolicy="no-referrer"
                    onError={() => setImgError(true)}
                    className="aspect-[16/10] w-full object-cover"
                  />
                ) : (
                  <div className="flex aspect-[16/10] w-full items-center justify-center bg-[#ECFDF5] p-6 dark:bg-stone-800">
                    <ShieldCheck className="h-10 w-10 text-[#065F46] dark:text-emerald-400" />
                  </div>
                )}
                <p className="border-t border-[#E4E4E7] bg-[#FAFAF9] px-4 py-2 text-[11px] leading-snug text-[#52525B] dark:border-stone-800 dark:bg-stone-900/70 dark:text-stone-400">
                  {t('featured.illustrativeImageNote')}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <Card>
            <CardContent className="pt-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#ECFDF5] text-[#065F46] dark:bg-emerald-950/50 dark:text-emerald-400">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-[#18181B] dark:text-stone-100">
                {t('aboutPage.pillar1Title')}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#52525B] dark:text-stone-400">
                {t('aboutPage.pillar1Body')}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#ECFDF5] text-[#065F46] dark:bg-emerald-950/50 dark:text-emerald-400">
                <LockKeyhole className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-[#18181B] dark:text-stone-100">
                {t('aboutPage.pillar2Title')}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#52525B] dark:text-stone-400">
                {t('aboutPage.pillar2Body')}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#ECFDF5] text-[#065F46] dark:bg-emerald-950/50 dark:text-emerald-400">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-[#18181B] dark:text-stone-100">
                {t('aboutPage.pillar3Title')}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#52525B] dark:text-stone-400">
                {t('aboutPage.pillar3Body')}
              </p>
            </CardContent>
          </Card>
        </div>
      </section>
    </div>
  );
}
