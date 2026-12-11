import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mergeCampaignCollections,
  normalizeVercelApiRequestUrl,
} from './vercel-routing.ts';
import type { PublicBeneficiaryCase } from '../types/database.ts';

function makeCase(overrides: Partial<PublicBeneficiaryCase> = {}): PublicBeneficiaryCase {
  return {
    id: overrides.id ?? 'case-alg-med-001',
    publicCode: overrides.publicCode ?? 'ALG-MED-001',
    organizerId: null,
    category: 'medical',
    country: 'Algeria',
    wilaya: 'Algiers',
    urgency: 'urgent',
    donationType: 'both',
    title: {
      en: 'Test Campaign',
      fr: 'Campagne Test',
      ar: 'حملة تجريبية',
    },
    summary: {
      en: 'Summary',
      fr: 'Résumé',
      ar: 'ملخص',
    },
    targetAmountDzd: 100000,
    pledgedAmountDzd: 25000,
    donorsCount: 5,
    householdDependents: 4,
    beneficiariesHelped: 4,
    status: 'verified',
    isFeatured: true,
    autoCheckScore: 95,
    verificationNotes: null,
    documentCount: 1,
    imageUrl: '/src/assets/images/hero_algeria_solidarity_1795735338721.jpg',
    verifiedAt: '2026-01-10',
    ...overrides,
  };
}

test('normalizeVercelApiRequestUrl restores rewritten __vercel_path and query params', () => {
  assert.equal(
    normalizeVercelApiRequestUrl('/api/index?__vercel_path=cases/ALG-MED-001&include=updates'),
    '/api/cases/ALG-MED-001?include=updates'
  );
  assert.equal(
    normalizeVercelApiRequestUrl('/api/index?__vercel_path=/health'),
    '/api/health'
  );
  assert.equal(normalizeVercelApiRequestUrl('/api/index'), '/api');
  assert.equal(
    normalizeVercelApiRequestUrl('/api/auth/admin-invite/validate?token=abc123'),
    '/api/auth/admin-invite/validate?token=abc123'
  );
});

test('mergeCampaignCollections merges Supabase totals and new campaigns over stale local seeds', () => {
  const localSeed = makeCase({
    id: 'case-alg-med-001',
    publicCode: 'ALG-MED-001',
    pledgedAmountDzd: 25000,
    donorsCount: 5,
    status: 'verified',
  });
  const localOnly = makeCase({
    id: 'case-alg-edu-002',
    publicCode: 'ALG-EDU-002',
  });
  const supabaseUpdated = makeCase({
    id: '550e8400-e29b-41d4-a716-446655440000',
    publicCode: 'ALG-MED-001',
    pledgedAmountDzd: 105000,
    donorsCount: 18,
    status: 'funded',
  });
  const supabaseNew = makeCase({
    id: '660e8400-e29b-41d4-a716-446655440001',
    publicCode: 'ALG-EMG-099',
  });

  const merged = mergeCampaignCollections(
    [localSeed, localOnly],
    [supabaseUpdated, supabaseNew]
  );

  assert.equal(merged.length, 3);
  const med = merged.find((c) => c.publicCode === 'ALG-MED-001');
  assert.ok(med);
  assert.equal(med.pledgedAmountDzd, 105000);
  assert.equal(med.donorsCount, 18);
  assert.equal(med.status, 'funded');
  assert.ok(merged.some((c) => c.publicCode === 'ALG-EMG-099'));
  assert.ok(merged.some((c) => c.publicCode === 'ALG-EDU-002'));
});
