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
    <div className="bg-[#F8FAF9] dark:bg-[#0D1411]">
      <section className="border-b border-[#DCE5DF] bg-white dark:border-[#25382F] dark:bg-[#131E19]/40">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <p className="text-xs font-semibold tracking-wide text-[#176B45] dark:text-[#48B884]">
                {t('aboutPage.eyebrow')}
              </p>
              <h1 className="mt-3 font-display text-3xl font-semibold tracking-tight text-[#176B45] dark:text-[#48B884] sm:text-4xl">
                {t('aboutPage.title')}
              </h1>
              <p className="mt-4 text-base leading-relaxed text-[#526058] dark:text-[#B4C4BA] sm:text-lg">
                {t('aboutPage.subtitle')}
              </p>

              <div className="mt-6 rounded-2xl border border-[#C7E5D3] bg-[#E8F5ED] p-6 dark:border-[#25382F] dark:bg-[#176B45]/20">
                <h2 className="text-base font-semibold text-[#176B45] dark:text-[#48B884]">
                  {t('aboutPage.missionTitle')}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#202A25] dark:text-[#F2F6F3]">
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
              <div className="overflow-hidden rounded-2xl border border-[#DCE5DF] bg-[#EFF4F1] shadow-sm dark:border-[#25382F] dark:bg-[#131E19]">
                {!imgError ? (
                  <img
                    src="/src/assets/images/sadaqati_hero_solidarity_1797358990844.jpg"
                    alt={t('hero.imageAlt')}
                    referrerPolicy="no-referrer"
                    onError={() => setImgError(true)}
                    className="aspect-[16/10] w-full object-cover"
                  />
                ) : (
                  <div className="flex aspect-[16/10] w-full items-center justify-center bg-[#E8F5ED] p-6 dark:bg-[#192821]">
                    <ShieldCheck className="h-10 w-10 text-[#176B45] dark:text-[#48B884]" />
                  </div>
                )}
                <p className="border-t border-[#DCE5DF] bg-[#F8FAF9] px-4 py-2 text-[11px] leading-snug text-[#526058] dark:border-[#25382F] dark:bg-[#131E19] dark:text-[#B4C4BA]">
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
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E8F5ED] text-[#176B45] dark:bg-[#176B45]/25 dark:text-[#48B884]">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-[#202A25] dark:text-[#F2F6F3]">
                {t('aboutPage.pillar1Title')}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
                {t('aboutPage.pillar1Body')}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E8F5ED] text-[#176B45] dark:bg-[#176B45]/25 dark:text-[#48B884]">
                <LockKeyhole className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-[#202A25] dark:text-[#F2F6F3]">
                {t('aboutPage.pillar2Title')}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
                {t('aboutPage.pillar2Body')}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E8F5ED] text-[#176B45] dark:bg-[#176B45]/25 dark:text-[#48B884]">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-[#202A25] dark:text-[#F2F6F3]">
                {t('aboutPage.pillar3Title')}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
                {t('aboutPage.pillar3Body')}
              </p>
            </CardContent>
          </Card>
        </div>
      </section>
    </div>
  );
}
