import test from 'node:test';
import assert from 'node:assert/strict';
import { computeStatsFromCases, getGatewayPaymentFlags } from './campaignService';
import type { PaymentGatewayStatus, PublicBeneficiaryCase } from '../types/database';

const SAMPLE_CASES: PublicBeneficiaryCase[] = [
  {
    id: 'case-1',
    publicCode: 'SDQ-2026-001',
    organizerId: null,
    category: 'poor_families',
    country: 'Algeria',
    wilaya: 'Algiers',
    urgency: 'urgent',
    donationType: 'zakat',
    status: 'verified',
    targetAmountDzd: 100000,
    pledgedAmountDzd: 40000,
    donorsCount: 5,
    householdDependents: 2,
    beneficiariesHelped: 2,
    isFeatured: false,
    autoCheckScore: 85,
    verificationNotes: null,
    documentCount: 1,
    imageUrl: '/assets/aistudio/case_family.png',
    verifiedAt: '2026-03-01T00:00:00Z',
    title: { en: 'Case 1', fr: 'Cas 1', ar: 'حالة 1' },
    summary: { en: 'Summary 1', fr: 'Résumé 1', ar: 'ملخص 1' },
  },
  {
    id: 'case-2',
    publicCode: 'SDQ-2026-002',
    organizerId: null,
    category: 'education',
    country: 'Algeria',
    wilaya: 'Oran',
    urgency: 'normal',
    donationType: 'sadaqah',
    status: 'funded',
    targetAmountDzd: 50000,
    pledgedAmountDzd: 50000,
    donorsCount: 8,
    householdDependents: 4,
    beneficiariesHelped: 6,
    isFeatured: false,
    autoCheckScore: 90,
    verificationNotes: null,
    documentCount: 1,
    imageUrl: '/assets/aistudio/case_education_support.png',
    verifiedAt: '2026-03-05T00:00:00Z',
    title: { en: 'Case 2', fr: 'Cas 2', ar: 'حالة 2' },
    summary: { en: 'Summary 2', fr: 'Résumé 2', ar: 'ملخص 2' },
  },
];

test('computeStatsFromCases sums collected amounts, beneficiaries, donors, and completed campaigns', () => {
  const stats = computeStatsFromCases(SAMPLE_CASES);
  assert.equal(stats.totalCollectedDzd, 90000);
  assert.equal(stats.verifiedCampaignsCount, 2);
  assert.equal(stats.completedCampaignsCount, 1);
  assert.equal(stats.beneficiariesHelpedCount, 8);
  assert.equal(stats.totalDonorsCount, 13);
});

test('getGatewayPaymentFlags detects demo mode and merchant configuration requirements', () => {
  const gateways: PaymentGatewayStatus[] = [
    {
      method: 'cib',
      configured: true,
      providerName: 'SATIM / CIB Demo',
      mode: 'demo_mode',
      demoNotice: 'Demo simulation',
    },
    {
      method: 'edahabia',
      configured: false,
      providerName: 'Algérie Poste Edahabia',
      mode: 'configuration_required',
    },
  ];

  const cibFlags = getGatewayPaymentFlags(gateways, 'cib');
  assert.equal(cibFlags.isDemoGateway, true);
  assert.equal(cibFlags.requiresMerchantConfig, false);

  const edahabiaFlags = getGatewayPaymentFlags(gateways, 'edahabia');
  assert.equal(edahabiaFlags.isDemoGateway, false);
  assert.equal(edahabiaFlags.requiresMerchantConfig, true);

  const intentFlags = getGatewayPaymentFlags(gateways, 'pledge_intent');
  assert.equal(intentFlags.isDemoGateway, false);
  assert.equal(intentFlags.requiresMerchantConfig, false);
});
