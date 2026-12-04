export interface ZakatInput {
  cashAndBankDzd: number;
  goldSilverValueDzd: number;
  investmentsDzd: number;
  businessInventoryDzd: number;
  shortTermDebtsDzd: number;
  nisabThresholdDzd: number;
}

export interface ZakatResult {
  grossZakatableAssetsDzd: number;
  netZakatableAssetsDzd: number;
  nisabThresholdDzd: number;
  isAboveNisab: boolean;
  zakatDueDzd: number;
}

// Reference Nisab baseline in DZD (equivalent to 85g gold / silver benchmark placeholder adjustable by user)
export const DEFAULT_NISAB_THRESHOLD_DZD = 935000;

export function sanitizePositiveAmount(value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.round(value * 100) / 100;
}

export function calculateZakat(input: ZakatInput): ZakatResult {
  const cash = sanitizePositiveAmount(input.cashAndBankDzd);
  const metals = sanitizePositiveAmount(input.goldSilverValueDzd);
  const investments = sanitizePositiveAmount(input.investmentsDzd);
  const inventory = sanitizePositiveAmount(input.businessInventoryDzd);
  const debts = sanitizePositiveAmount(input.shortTermDebtsDzd);
  const nisab = Math.max(1, sanitizePositiveAmount(input.nisabThresholdDzd));

  const grossZakatableAssetsDzd = Math.round((cash + metals + investments + inventory) * 100) / 100;
  const netZakatableAssetsDzd = Math.max(0, Math.round((grossZakatableAssetsDzd - debts) * 100) / 100);
  const isAboveNisab = netZakatableAssetsDzd >= nisab;
  const zakatDueDzd = isAboveNisab ? Math.round(netZakatableAssetsDzd * 0.025 * 100) / 100 : 0;

  return {
    grossZakatableAssetsDzd,
    netZakatableAssetsDzd,
    nisabThresholdDzd: nisab,
    isAboveNisab,
    zakatDueDzd,
  };
}
