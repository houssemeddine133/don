import { ALLOWED_CATEGORIES } from './validation';
import type { CaseCategory, PublicBeneficiaryCase } from '../types/database';

export interface CauseAllocationRow {
  category: CaseCategory;
  pledgedAmountDzd: number;
  targetAmountDzd: number;
  caseCount: number;
  shareOfPledgedPct: number;
  fundingRatioPct: number;
}

export interface ImpactSummary {
  totalPledgedDzd: number;
  totalTargetDzd: number;
  totalCases: number;
  overallCoveragePct: number;
}

function sanitizeAmount(value: number): number {
  return Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
}

export function aggregateCauseDistribution(
  cases: readonly PublicBeneficiaryCase[]
): CauseAllocationRow[] {
  const buckets = new Map<
    CaseCategory,
    { pledgedAmountDzd: number; targetAmountDzd: number; caseCount: number }
  >();

  for (const category of ALLOWED_CATEGORIES) {
    buckets.set(category, {
      pledgedAmountDzd: 0,
      targetAmountDzd: 0,
      caseCount: 0,
    });
  }

  for (const item of cases) {
    const existing = buckets.get(item.category);
    if (!existing) continue;
    existing.pledgedAmountDzd += sanitizeAmount(item.pledgedAmountDzd);
    existing.targetAmountDzd += sanitizeAmount(item.targetAmountDzd);
    existing.caseCount += 1;
  }

  let totalPledged = 0;
  for (const bucket of buckets.values()) {
    totalPledged += bucket.pledgedAmountDzd;
  }

  const rows: CauseAllocationRow[] = ALLOWED_CATEGORIES.map((category) => {
    const bucket = buckets.get(category)!;
    const shareOfPledgedPct =
      totalPledged > 0
        ? Math.round((bucket.pledgedAmountDzd / totalPledged) * 1000) / 10
        : 0;
    const fundingRatioPct =
      bucket.targetAmountDzd > 0
        ? Math.min(100, Math.round((bucket.pledgedAmountDzd / bucket.targetAmountDzd) * 100))
        : 0;

    return {
      category,
      pledgedAmountDzd: bucket.pledgedAmountDzd,
      targetAmountDzd: bucket.targetAmountDzd,
      caseCount: bucket.caseCount,
      shareOfPledgedPct,
      fundingRatioPct,
    };
  });

  return rows.sort((a, b) => {
    if (b.pledgedAmountDzd !== a.pledgedAmountDzd) {
      return b.pledgedAmountDzd - a.pledgedAmountDzd;
    }
    return ALLOWED_CATEGORIES.indexOf(a.category) - ALLOWED_CATEGORIES.indexOf(b.category);
  });
}

export function summarizeImpactTotals(
  cases: readonly PublicBeneficiaryCase[]
): ImpactSummary {
  let totalPledgedDzd = 0;
  let totalTargetDzd = 0;

  for (const item of cases) {
    totalPledgedDzd += sanitizeAmount(item.pledgedAmountDzd);
    totalTargetDzd += sanitizeAmount(item.targetAmountDzd);
  }

  const overallCoveragePct =
    totalTargetDzd > 0
      ? Math.min(100, Math.round((totalPledgedDzd / totalTargetDzd) * 100))
      : 0;

  return {
    totalPledgedDzd,
    totalTargetDzd,
    totalCases: cases.length,
    overallCoveragePct,
  };
}
