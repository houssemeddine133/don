import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isCampaignPubliclyActive,
  isUuidString,
  mapSupabaseCaseRow,
  normalizeCampaignIdParam,
} from './campaigns.ts';

describe('campaign helpers', () => {
  it('recognizes active public campaign statuses and flags inactive statuses', () => {
    for (const activeStatus of [
      'verified',
      'approved',
      'fundraising',
      'goal_reached',
      'funded',
      'transfer_completed',
    ]) {
      assert.equal(isCampaignPubliclyActive(activeStatus), true);
    }

    for (const inactiveStatus of ['draft', 'pending_review', 'rejected', 'closed', '']) {
      assert.equal(isCampaignPubliclyActive(inactiveStatus), false);
    }
  });

  it('normalizes URL-encoded campaign IDs and distinguishes UUIDs', () => {
    assert.equal(normalizeCampaignIdParam(' case-alg-med-001 '), 'case-alg-med-001');
    assert.equal(normalizeCampaignIdParam('ALG-MED-001%20'), 'ALG-MED-001');
    assert.equal(isUuidString('550e8400-e29b-41d4-a716-446655440000'), true);
    assert.equal(isUuidString('case-alg-med-001'), false);
  });

  it('maps Supabase beneficiary_cases rows accurately with safe defaults', () => {
    const mapped = mapSupabaseCaseRow({
      id: '550e8400-e29b-41d4-a716-446655440000',
      public_code: 'ALG-MED-042',
      category: 'medical',
      country: 'Algeria',
      wilaya: 'Oran',
      urgency: 'urgent',
      donation_type: 'zakat',
      title_en: 'Dialysis Support',
      title_fr: 'Soutien dialyse',
      title_ar: 'دعم غسيل الكلى',
      summary_en: 'Verified patient support.',
      summary_fr: 'Soutien patient vérifié.',
      summary_ar: 'دعم مريض موثق.',
      target_amount_dzd: 250000,
      pledged_amount_dzd: 50000,
      donors_count: 6,
      household_dependents: 4,
      beneficiaries_helped: 4,
      status: 'fundraising',
      is_featured: true,
      created_at: '2026-12-01T10:00:00.000Z',
    });

    assert.equal(mapped.id, '550e8400-e29b-41d4-a716-446655440000');
    assert.equal(mapped.publicCode, 'ALG-MED-042');
    assert.equal(mapped.title.ar, 'دعم غسيل الكلى');
    assert.equal(mapped.pledgedAmountDzd, 50000);
    assert.equal(mapped.targetAmountDzd, 250000);
    assert.equal(mapped.donorsCount, 6);
    assert.ok(mapped.imageUrl.startsWith('/'));
  });
});
