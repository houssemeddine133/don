import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ShieldCheck, Users } from 'lucide-react';
import { Button } from '../ui/button';
import { Card, CardContent, CardFooter, CardHeader } from '../ui/card';
import { ShareButtons } from './ShareButtons';
import { useI18n } from '../../i18n/I18nContext';
import { formatDzd } from '../../lib/utils';
import type { PublicBeneficiaryCase } from '../../types/database';

interface BeneficiaryCaseCardProps {
  item: PublicBeneficiaryCase;
  onSelectCase?: (item: PublicBeneficiaryCase) => void;
}

export function BeneficiaryCaseCard({ item }: BeneficiaryCaseCardProps) {
  const { locale, t } = useI18n();
  const [imgError, setImgError] = useState(false);

  const progress = Math.min(
    100,
    Math.round((item.pledgedAmountDzd / Math.max(1, item.targetAmountDzd)) * 100)
  );

  const isEmergency = item.urgency === 'emergency';
  const isUrgent = item.urgency === 'urgent';

  return (
    <Card
      className={`group flex flex-col overflow-hidden rounded-2xl border-[#E4E4E7] bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg dark:border-stone-800 dark:bg-stone-900 ${
        isEmergency ? 'border-[#991B1B]/45 dark:border-red-700/60' : ''
      }`}
    >
      {isEmergency && (
        <div className="flex items-center justify-between bg-[#991B1B] px-4 py-1.5 text-xs font-semibold text-white">
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5" />
            {t('featured.emergencyBadge')}
          </span>
          <span className="font-mono">{item.publicCode}</span>
        </div>
      )}

      <div className="p-3 pb-0">
        <Link
          to={`/campaigns/${item.id}`}
          className="relative block aspect-[4/3] w-full overflow-hidden rounded-xl bg-[#F4F4F5] dark:bg-stone-800"
        >
          {!imgError ? (
            <img
              src={item.imageUrl}
              alt={item.title[locale]}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center bg-[#ECFDF5] p-6 text-center dark:bg-stone-800">
              <ShieldCheck className="h-8 w-8 text-[#065F46] dark:text-emerald-400" />
              <span className="mt-2 font-mono text-xs text-[#52525B] dark:text-stone-400">
                {item.publicCode}
              </span>
            </div>
          )}
        </Link>
        <p className="mt-2 px-1 text-[11px] leading-snug text-[#52525B] dark:text-stone-400">
          {t('featured.illustrativeImageNote')}
        </p>
      </div>

      <CardHeader className="pb-3 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#52525B] dark:text-stone-400">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono font-semibold text-[#065F46] dark:text-emerald-400">
              {item.publicCode}
            </span>
            <span aria-hidden="true">·</span>
            <span>{item.wilaya}</span>
            <span aria-hidden="true">·</span>
            <span>{t(`categories.${item.category}`)}</span>
          </div>
          <span className="inline-flex items-center gap-1 font-medium text-[#065F46] dark:text-emerald-400">
            <ShieldCheck className="h-3.5 w-3.5" />
            {t('featured.verifiedBadge')}
          </span>
        </div>

        <h3 className="mt-1.5 text-lg font-semibold leading-snug text-[#18181B] dark:text-stone-100">
          <Link to={`/campaigns/${item.id}`} className="hover:text-[#065F46] dark:hover:text-emerald-400">
            {item.title[locale]}
          </Link>
        </h3>
      </CardHeader>

      <CardContent className="flex-1 space-y-4">
        <p className="line-clamp-3 text-sm leading-relaxed text-[#52525B] dark:text-stone-400">
          {item.summary[locale]}
        </p>

        <div className="flex flex-wrap items-center gap-2 text-xs text-[#52525B] dark:text-stone-400">
          <span>{t(`countries.${item.country}`) || item.country}</span>
          <span aria-hidden="true">·</span>
          <span>
            {item.donationType === 'both'
              ? t('discover.both')
              : t(`discover.${item.donationType}`)}
          </span>
          {isUrgent && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-[#B45309] dark:text-amber-400">
                {t('featured.urgentBadge')}
              </span>
            </>
          )}
        </div>

        <div className="space-y-2 pt-1">
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <span className="font-semibold text-[#065F46] dark:text-emerald-400 tabular-nums">
              {formatDzd(item.pledgedAmountDzd, locale)}
            </span>
            <span className="text-[#52525B] dark:text-stone-400 tabular-nums">
              {t('featured.pledgedOf')} {formatDzd(item.targetAmountDzd, locale)}
            </span>
          </div>

          <div
            role="progressbar"
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${item.publicCode} funding progress`}
            className="h-2 w-full overflow-hidden rounded-full bg-[#E4E4E7] dark:bg-stone-800"
          >
            <div
              className="h-full rounded-full bg-[#065F46] transition-transform duration-300 dark:bg-emerald-500"
              style={{ width: `${progress}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-xs text-[#52525B] dark:text-stone-400 tabular-nums">
            <span className="inline-flex items-center gap-1">
              <Users className="h-3.5 w-3.5 text-[#065F46] dark:text-emerald-400" />
              {item.donorsCount} {t('featured.donorsCount')}
            </span>
            <span>
              {item.beneficiariesHelped || item.householdDependents} {t('featured.beneficiaries')} ·{' '}
              <strong className="text-[#18181B] dark:text-stone-100">{progress}%</strong>
            </span>
          </div>
        </div>
      </CardContent>

      <CardFooter className="flex items-center gap-2 pt-2">
        <Button asChild className="flex-1 whitespace-nowrap">
          <Link to={`/donate/${item.id}`}>{t('featured.viewCase')}</Link>
        </Button>
        <Button asChild variant="outline" size="default" className="whitespace-nowrap px-3">
          <Link to={`/campaigns/${item.id}`}>{t('featured.viewDetails')}</Link>
        </Button>
        <ShareButtons campaignId={item.id} title={item.title[locale]} compact />
      </CardFooter>
    </Card>
  );
}
