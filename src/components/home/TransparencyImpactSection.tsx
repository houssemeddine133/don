import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, EyeOff, FileCheck2, Scale } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { aggregateCauseDistribution, summarizeImpactTotals } from '../../lib/impact';
import { formatDzd } from '../../lib/utils';
import type { CaseCategory, PublicBeneficiaryCase } from '../../types/database';

interface TransparencyImpactSectionProps {
  cases: readonly PublicBeneficiaryCase[];
  showFullPageLink?: boolean;
}

type ChartViewMode = 'pledged' | 'comparison';

const EMERALD_PALETTE: Record<CaseCategory, string> = {
  medical: '#176B45',
  orphan_care: '#1D7D52',
  poor_families: '#249160',
  food_relief: '#34A874',
  education: '#54BE8E',
  housing: '#135738',
  emergency: '#B91C1C',
  mosque_community: '#D9A441',
  general_sadaqah: '#76CFA5',
};

interface ChartDatum {
  category: CaseCategory;
  label: string;
  pledgedAmountDzd: number;
  targetAmountDzd: number;
  caseCount: number;
  shareOfPledgedPct: number;
  fundingRatioPct: number;
  fill: string;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: ChartDatum }>;
  locale: string;
  dir: 'ltr' | 'rtl';
  pledgedLabel: string;
  targetLabel: string;
  shareLabel: string;
  caseLabel: string;
  casesLabel: string;
  viewMode: ChartViewMode;
}

function CauseTooltip({
  active,
  payload,
  locale,
  dir,
  pledgedLabel,
  targetLabel,
  shareLabel,
  caseLabel,
  casesLabel,
  viewMode,
}: CustomTooltipProps) {
  if (!active || !payload?.length) return null;
  const item = payload[0].payload;

  return (
    <div
      dir={dir}
      className="min-w-[210px] rounded-xl border border-[#DCE5DF] bg-white p-3.5 shadow-md dark:border-[#25382F] dark:bg-[#131E19]"
    >
      <div className="flex items-center gap-2 border-b border-[#DCE5DF] pb-2 dark:border-[#25382F]">
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: item.fill }}
          aria-hidden="true"
        />
        <p className="text-sm font-semibold text-[#202A25] dark:text-[#F2F6F3]">{item.label}</p>
      </div>
      <div className="mt-2.5 space-y-1.5 text-xs">
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#526058] dark:text-[#B4C4BA]">{pledgedLabel}</span>
          <span className="font-semibold text-[#176B45] dark:text-[#48B884] tabular-nums">
            {formatDzd(item.pledgedAmountDzd, locale)}
          </span>
        </div>
        {viewMode === 'comparison' && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#526058] dark:text-[#B4C4BA]">{targetLabel}</span>
            <span className="font-medium text-[#202A25] dark:text-[#F2F6F3] tabular-nums">
              {formatDzd(item.targetAmountDzd, locale)}
            </span>
          </div>
        )}
        <div className="flex items-center justify-between gap-4 pt-1 text-[#526058] dark:text-[#B4C4BA]">
          <span>
            {shareLabel}:{' '}
            <strong className="text-[#202A25] dark:text-[#F2F6F3] tabular-nums">
              {item.shareOfPledgedPct}%
            </strong>
          </span>
          <span className="tabular-nums">
            {item.caseCount} {item.caseCount === 1 ? caseLabel : casesLabel}
          </span>
        </div>
      </div>
    </div>
  );
}

export function TransparencyImpactSection({
  cases,
  showFullPageLink = true,
}: TransparencyImpactSectionProps) {
  const { t, locale, dir } = useI18n();
  const [viewMode, setViewMode] = useState<ChartViewMode>('pledged');

  const summary = useMemo(() => summarizeImpactTotals(cases), [cases]);
  const rows = useMemo(() => aggregateCauseDistribution(cases), [cases]);

  const chartData: ChartDatum[] = useMemo(
    () =>
      rows
        .filter((row) => row.caseCount > 0 || row.pledgedAmountDzd > 0)
        .map((row) => ({
          ...row,
          label: t(`categories.${row.category}`),
          fill: EMERALD_PALETTE[row.category],
        })),
    [rows, t]
  );

  const formatCompactAxis = (value: number): string => {
    if (value === 0) return '0';
    if (value >= 1000) {
      return `${Math.round(value / 1000)}k`;
    }
    return String(value);
  };

  return (
    <section
      id="transparency-impact"
      data-testid="transparency-impact-section"
      className="scroll-mt-20 border-b border-[#DCE5DF] bg-white dark:border-[#25382F] dark:bg-[#0D1411]"
    >
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wide text-[#176B45] dark:text-[#48B884]">
              {t('transparency.eyebrow')}
            </p>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#176B45] dark:text-[#48B884]">
              {t('transparency.title')}
            </h2>
            <p className="mt-2 text-base leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
              {t('transparency.subtitle')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div
              className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-[#DCE5DF] bg-[#EFF4F1] p-1 dark:border-[#25382F] dark:bg-[#131E19]"
              role="group"
              aria-label={t('transparency.chartTitle')}
            >
              <button
                type="button"
                aria-pressed={viewMode === 'pledged'}
                onClick={() => setViewMode('pledged')}
                className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === 'pledged'
                    ? 'bg-[#176B45] text-white shadow-xs'
                    : 'text-[#526058] hover:text-[#202A25] dark:text-[#B4C4BA] dark:hover:text-white'
                }`}
              >
                {t('transparency.viewPledgedOnly')}
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'comparison'}
                onClick={() => setViewMode('comparison')}
                className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === 'comparison'
                    ? 'bg-[#176B45] text-white shadow-xs'
                    : 'text-[#526058] hover:text-[#202A25] dark:text-[#B4C4BA] dark:hover:text-white'
                }`}
              >
                {t('transparency.viewComparison')}
              </button>
            </div>
          </div>
        </div>

        {/* Dynamic Recharts Distribution & Cause Ledger */}
        <div className="mt-10 overflow-hidden rounded-2xl border border-[#DCE5DF] bg-[#F8FAF9] shadow-xs dark:border-[#25382F] dark:bg-[#131E19]/70">
          {/* Live Summary Strip */}
          <div className="grid grid-cols-1 divide-y divide-[#DCE5DF] border-b border-[#DCE5DF] bg-white dark:divide-[#25382F] dark:border-[#25382F] dark:bg-[#131E19] sm:grid-cols-3 sm:divide-x sm:divide-y-0 rtl:sm:divide-x-reverse">
            <div className="px-6 py-5">
              <p className="text-xs font-medium text-[#526058] dark:text-[#B4C4BA]">
                {t('transparency.totalPledged')}
              </p>
              <p
                data-testid="impact-total-pledged"
                className="mt-1 font-display text-2xl font-semibold text-[#176B45] dark:text-[#48B884] tabular-nums"
              >
                {formatDzd(summary.totalPledgedDzd, locale)}
              </p>
            </div>
            <div className="px-6 py-5">
              <p className="text-xs font-medium text-[#526058] dark:text-[#B4C4BA]">
                {t('transparency.totalTarget')}
              </p>
              <p className="mt-1 font-display text-2xl font-semibold text-[#202A25] dark:text-[#F2F6F3] tabular-nums">
                {formatDzd(summary.totalTargetDzd, locale)}
              </p>
            </div>
            <div className="px-6 py-5">
              <p className="text-xs font-medium text-[#526058] dark:text-[#B4C4BA]">
                {t('transparency.coverageRate')}
              </p>
              <div className="mt-1 flex items-baseline gap-3">
                <p className="font-display text-2xl font-semibold text-[#202A25] dark:text-[#F2F6F3] tabular-nums">
                  {summary.overallCoveragePct}%
                </p>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#DCE5DF] dark:bg-[#25382F]">
                  <div
                    className="h-full rounded-full bg-[#176B45] transition-all duration-300 dark:bg-[#228B5B]"
                    style={{ width: `${summary.overallCoveragePct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-0 lg:grid-cols-12">
            {/* Recharts BarChart */}
            <div className="border-b border-[#DCE5DF] bg-white p-6 dark:border-[#25382F] dark:bg-[#131E19] lg:col-span-7 lg:border-b-0 lg:border-e">
              <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                <div>
                  <h3 className="text-base font-semibold text-[#202A25] dark:text-[#F2F6F3]">
                    {t('transparency.chartTitle')}
                  </h3>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
                    {t('transparency.chartSubtitle')}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs text-[#526058] dark:text-[#B4C4BA]">
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span className="h-2.5 w-2.5 rounded-sm bg-[#176B45]" aria-hidden="true" />
                    {t('transparency.pledgedFunds')}
                  </span>
                  {viewMode === 'comparison' && (
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <span
                        className="h-2.5 w-2.5 rounded-sm border border-[#176B45]/40 bg-[#C7E5D3]"
                        aria-hidden="true"
                      />
                      {t('transparency.targetNeed')}
                    </span>
                  )}
                </div>
              </div>

              {chartData.length === 0 ? (
                <div className="flex h-[320px] items-center justify-center text-sm text-[#526058] dark:text-[#B4C4BA]">
                  {t('transparency.noData')}
                </div>
              ) : (
                <div dir="ltr" className="mt-6 h-[320px] min-h-[320px] w-full">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <BarChart
                      data={chartData}
                      margin={{ top: 12, right: 12, left: 4, bottom: 24 }}
                      barGap={6}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#DCE5DF" />
                      <XAxis
                        dataKey="label"
                        tick={{ fill: '#526058', fontSize: 11 }}
                        tickLine={false}
                        axisLine={{ stroke: '#DCE5DF' }}
                        interval={0}
                        height={50}
                      />
                      <YAxis
                        tickFormatter={formatCompactAxis}
                        tick={{ fill: '#526058', fontSize: 12 }}
                        tickLine={false}
                        axisLine={false}
                        width={46}
                      />
                      <Tooltip
                        cursor={{ fill: '#E8F5ED', opacity: 0.45 }}
                        content={
                          <CauseTooltip
                            locale={locale}
                            dir={dir}
                            pledgedLabel={t('transparency.pledgedFunds')}
                            targetLabel={t('transparency.targetNeed')}
                            shareLabel={t('transparency.shareLabel')}
                            caseLabel={t('transparency.caseLabel')}
                            casesLabel={t('transparency.casesLabel')}
                            viewMode={viewMode}
                          />
                        }
                      />
                      <Bar
                        dataKey="pledgedAmountDzd"
                        name={t('transparency.pledgedFunds')}
                        radius={[6, 6, 0, 0]}
                        maxBarSize={viewMode === 'comparison' ? 24 : 38}
                      >
                        {chartData.map((entry) => (
                          <Cell
                            key={entry.category}
                            fill={viewMode === 'comparison' ? '#176B45' : entry.fill}
                          />
                        ))}
                      </Bar>
                      {viewMode === 'comparison' && (
                        <Bar
                          dataKey="targetAmountDzd"
                          name={t('transparency.targetNeed')}
                          fill="#C7E5D3"
                          stroke="#176B45"
                          strokeOpacity={0.35}
                          radius={[6, 6, 0, 0]}
                          maxBarSize={24}
                        />
                      )}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}

              <p className="mt-2 text-xs text-[#526058] dark:text-[#B4C4BA]">
                {t('transparency.chartNote')}
              </p>
            </div>

            {/* Category Breakdown Ledger */}
            <div className="flex flex-col justify-between p-6 lg:col-span-5">
              <div className="divide-y divide-[#DCE5DF] dark:divide-[#25382F]">
                {chartData.map((row) => (
                  <div key={row.category} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: row.fill }}
                          aria-hidden="true"
                        />
                        <span className="truncate text-sm font-semibold text-[#202A25] dark:text-[#F2F6F3]">
                          {row.label}
                        </span>
                      </div>
                      <span className="shrink-0 text-sm font-semibold text-[#176B45] dark:text-[#48B884] tabular-nums">
                        {formatDzd(row.pledgedAmountDzd, locale)}
                      </span>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between gap-3 text-xs text-[#526058] dark:text-[#B4C4BA]">
                      <span className="tabular-nums">
                        {row.caseCount}{' '}
                        {row.caseCount === 1
                          ? t('transparency.caseLabel')
                          : t('transparency.casesLabel')}{' '}
                        · {row.fundingRatioPct}%
                      </span>
                      <span className="tabular-nums">
                        {t('transparency.shareLabel')}: {row.shareOfPledgedPct}%
                      </span>
                    </div>

                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#DCE5DF] dark:bg-[#25382F]">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${row.shareOfPledgedPct}%`,
                          backgroundColor: row.fill,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Governance & Dignity Pillars */}
        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
          <div className="rounded-2xl border border-[#DCE5DF] bg-[#E8F5ED]/55 p-6 dark:border-[#25382F] dark:bg-[#131E19]">
            <EyeOff className="h-5 w-5 text-[#176B45] dark:text-[#48B884]" />
            <h3 className="mt-4 text-base font-semibold text-[#202A25] dark:text-[#F2F6F3]">
              {t('transparency.pillar1Title')}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
              {t('transparency.pillar1Body')}
            </p>
          </div>

          <div className="rounded-2xl border border-[#DCE5DF] bg-[#E8F5ED]/55 p-6 dark:border-[#25382F] dark:bg-[#131E19]">
            <Scale className="h-5 w-5 text-[#176B45] dark:text-[#48B884]" />
            <h3 className="mt-4 text-base font-semibold text-[#202A25] dark:text-[#F2F6F3]">
              {t('transparency.pillar2Title')}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
              {t('transparency.pillar2Body')}
            </p>
          </div>

          <div className="rounded-2xl border border-[#DCE5DF] bg-[#E8F5ED]/55 p-6 dark:border-[#25382F] dark:bg-[#131E19]">
            <FileCheck2 className="h-5 w-5 text-[#176B45] dark:text-[#48B884]" />
            <h3 className="mt-4 text-base font-semibold text-[#202A25] dark:text-[#F2F6F3]">
              {t('transparency.pillar3Title')}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
              {t('transparency.pillar3Body')}
            </p>
          </div>
        </div>

        {showFullPageLink && (
          <div className="mt-8 flex justify-end">
            <Link
              to="/transparency"
              className="inline-flex items-center gap-2 text-sm font-semibold text-[#176B45] hover:underline dark:text-[#48B884]"
            >
              {t('transparency.viewFullLedger')}
              <ArrowRight className="h-4 w-4 rtl:rotate-180" />
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}
