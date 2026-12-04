import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { aggregateCauseDistribution, summarizeImpactTotals } from './impact';
import { INITIAL_VERIFIED_CASES } from '../data/cases';
import type { PublicBeneficiaryCase } from '../types/database';

describe('aggregateCauseDistribution', () => {
  it('returns zeroed rows across all 8 categories without NaN when cases array is empty', () => {
    const rows = aggregateCauseDistribution([]);
    assert.equal(rows.length, 8);
    for (const row of rows) {
      assert.equal(row.pledgedAmountDzd, 0);
      assert.equal(row.targetAmountDzd, 0);
      assert.equal(row.caseCount, 0);
      assert.equal(row.shareOfPledgedPct, 0);
      assert.equal(row.fundingRatioPct, 0);
    }

    const summary = summarizeImpactTotals([]);
    assert.deepEqual(summary, {
      totalPledgedDzd: 0,
      totalTargetDzd: 0,
      totalCases: 0,
      overallCoveragePct: 0,
    });
  });

  it('aggregates all 8 seed categories dynamically and sorts highest pledged causes first', () => {
    const rows = aggregateCauseDistribution(INITIAL_VERIFIED_CASES);
    assert.equal(rows.length, 8);
    assert.equal(rows[0].category, 'general_sadaqah');
    assert.equal(rows[0].pledgedAmountDzd, 315000);

    const summary = summarizeImpactTotals(INITIAL_VERIFIED_CASES);
    assert.equal(summary.totalCases, INITIAL_VERIFIED_CASES.length);
    assert.ok(summary.totalPledgedDzd > 0);
    assert.ok(summary.overallCoveragePct > 0 && summary.overallCoveragePct <= 100);
  });

  it('recalculates category totals and shares when a new pledge or case is added', () => {
    const updatedCases: PublicBeneficiaryCase[] = [
      ...INITIAL_VERIFIED_CASES,
      {
        ...INITIAL_VERIFIED_CASES[2],
        id: 'case-alg-edu-999',
        publicCode: 'ALG-EDU-999',
        pledgedAmountDzd: 350000,
        targetAmountDzd: 400000,
      },
    ];

    const rows = aggregateCauseDistribution(updatedCases);
    const eduRow = rows.find((r) => r.category === 'education');
    assert.ok(eduRow);
    assert.equal(eduRow.caseCount, 2);
    assert.equal(eduRow.pledgedAmountDzd, 92000 + 350000);
    assert.equal(rows[0].category, 'education');

    const totalShare = rows.reduce((sum, r) => sum + r.shareOfPledgedPct, 0);
    assert.ok(Math.abs(totalShare - 100) < 0.6);
  });
});
