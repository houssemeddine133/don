import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getPaymentGatewayAdapter,
  getPaymentGatewayStatuses,
  isSatimLiveEnabled,
  prepareDonationPayment,
} from './payments.ts';
import { DEMO_PAYMENT_NOTICE } from '../src/lib/demo-cib.ts';

describe('Modular Demo Payment & SATIM Architecture', () => {
  it('activates Demo Payment Mode by default without requiring SATIM merchant credentials', () => {
    delete process.env.PAYMENT_MODE;
    delete process.env.SATIM_CIB_MERCHANT_ID;
    delete process.env.SATIM_CIB_SECRET;
    delete process.env.EDAHABIA_API_KEY;
    delete process.env.STRIPE_SECRET_KEY;

    assert.equal(isSatimLiveEnabled(), false);

    const statuses = getPaymentGatewayStatuses();
    const cib = statuses.find((s) => s.method === 'cib');
    const ledger = statuses.find((s) => s.method === 'pledge_intent');

    assert.equal(cib?.configured, true);
    assert.equal(cib?.mode, 'demo_mode');
    assert.equal(cib?.demoNotice, DEMO_PAYMENT_NOTICE);
    assert.equal(ledger?.configured, true);
    assert.equal(ledger?.mode, 'ledger_pledge');

    const cibIntent = prepareDonationPayment('cib', 10000, 'ALG-MED-001', 'cpa-demo');
    assert.equal(cibIntent.paymentStatus, 'recorded');
    assert.equal(cibIntent.paymentMode, 'demo');
    assert.equal(cibIntent.isDemo, true);
    assert.equal(cibIntent.gatewayConfigured, true);
    assert.equal(cibIntent.demoNotice, DEMO_PAYMENT_NOTICE);
    assert.ok(cibIntent.gatewayReference?.startsWith('CIB-DEMO-'));
    assert.equal(cibIntent.fictionalCardSummary?.id, 'cpa-demo');
    assert.ok(cibIntent.fictionalCardSummary?.maskedCard.includes('••••'));
  });

  it('keeps official SATIM integration modular when PAYMENT_MODE=live and merchant credentials exist', () => {
    process.env.PAYMENT_MODE = 'live';
    process.env.SATIM_CIB_MERCHANT_ID = 'MERCHANT-TEST-001';
    process.env.SATIM_CIB_SECRET = 'SECRET-TEST-KEY';

    try {
      assert.equal(isSatimLiveEnabled(), true);
      const cibAdapter = getPaymentGatewayAdapter('cib');
      assert.equal(cibAdapter.getStatus().mode, 'live_ready');

      const liveIntent = prepareDonationPayment('cib', 15000, 'ALG-MED-001');
      assert.equal(liveIntent.paymentStatus, 'pending_gateway');
      assert.equal(liveIntent.paymentMode, 'live');
      assert.equal(liveIntent.isDemo, false);
      assert.ok(liveIntent.gatewayReference?.startsWith('CIB-SATIM-'));
    } finally {
      delete process.env.PAYMENT_MODE;
      delete process.env.SATIM_CIB_MERCHANT_ID;
      delete process.env.SATIM_CIB_SECRET;
    }
  });
});
