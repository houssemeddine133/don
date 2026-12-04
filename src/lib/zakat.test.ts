import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateZakat, DEFAULT_NISAB_THRESHOLD_DZD } from './zakat';

test('returns zero zakat when net assets are below nisab', () => {
  const result = calculateZakat({
    cashAndBankDzd: 500000,
    goldSilverValueDzd: 100000,
    investmentsDzd: 0,
    businessInventoryDzd: 0,
    shortTermDebtsDzd: 50000,
    nisabThresholdDzd: DEFAULT_NISAB_THRESHOLD_DZD,
  });

  assert.equal(result.grossZakatableAssetsDzd, 600000);
  assert.equal(result.netZakatableAssetsDzd, 550000);
  assert.equal(result.isAboveNisab, false);
  assert.equal(result.zakatDueDzd, 0);
});

test('computes 2.5% zakat when net assets meet or exceed nisab', () => {
  const result = calculateZakat({
    cashAndBankDzd: 1000000,
    goldSilverValueDzd: 200000,
    investmentsDzd: 300000,
    businessInventoryDzd: 0,
    shortTermDebtsDzd: 100000,
    nisabThresholdDzd: 935000,
  });

  assert.equal(result.grossZakatableAssetsDzd, 1500000);
  assert.equal(result.netZakatableAssetsDzd, 1400000);
  assert.equal(result.isAboveNisab, true);
  assert.equal(result.zakatDueDzd, 35000);
});

test('clamps negative inputs safely to zero', () => {
  const result = calculateZakat({
    cashAndBankDzd: -5000,
    goldSilverValueDzd: 0,
    investmentsDzd: 0,
    businessInventoryDzd: 0,
    shortTermDebtsDzd: 20000,
    nisabThresholdDzd: 935000,
  });

  assert.equal(result.netZakatableAssetsDzd, 0);
  assert.equal(result.zakatDueDzd, 0);
});
