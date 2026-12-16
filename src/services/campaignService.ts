import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchWithTimeout, parseJsonSafely } from '../lib/auth-client';
import {
  computeStatsFromCases,
  fetchCampaignDetailSafe,
  fetchPublicCampaignsSafe,
  fetchTransparencySafe,
  type CampaignFetchOutcome,
  type PublicCampaignsResponse,
  type TransparencyPayload,
} from '../lib/campaign-client';
import type {
  DonationPledgeRecord,
  PaymentGatewayStatus,
  PaymentMethod,
  PledgeKind,
  PublicBeneficiaryCase,
} from '../types/database';

export { computeStatsFromCases };
export type { CampaignFetchOutcome, PublicCampaignsResponse, TransparencyPayload };

export interface CreatePledgeInput {
  caseId: string;
  amountDzd: number;
  pledgeKind: PledgeKind;
  paymentMethod: PaymentMethod;
  demoProfileId?: string;
  isAnonymous: boolean;
  message: string | null;
}

export interface CreatePledgeResult {
  ok: boolean;
  pledge?: DonationPledgeRecord;
  updatedCase?: PublicBeneficiaryCase;
  providerMessage?: string | null;
  demoNotice?: string | null;
  error?: string;
}

// Get all active verified humanitarian donation cases and platform totals.
// Tries the Express API first, then falls back to public Supabase reads if needed.
export async function getDonationCases(
  supabaseClient?: SupabaseClient | null
): Promise<PublicCampaignsResponse> {
  return fetchPublicCampaignsSafe({ supabaseClient });
}

// Get complete details and recent donations for a single campaign page.
export async function getCampaignDetails(
  campaignId: string | undefined,
  options: {
    token?: string | null;
    supabaseClient?: SupabaseClient | null;
  } = {}
): Promise<CampaignFetchOutcome> {
  return fetchCampaignDetailSafe(campaignId, options);
}

// Get public transparency statistics, expense updates, recent pledges, and audit log entries.
export async function getTransparencyLedger(
  supabaseClient?: SupabaseClient | null
): Promise<TransparencyPayload> {
  return fetchTransparencySafe({ supabaseClient });
}

// Fetch which payment methods (CIB, Edahabia, BaridiMob, Pledge Intent) are enabled or in demo mode.
export async function getPaymentGateways(): Promise<PaymentGatewayStatus[]> {
  try {
    const res = await fetch('/api/payment-gateways', { credentials: 'include' });
    if (!res.ok) return [];
    const data = (await res.json()) as { gateways?: PaymentGatewayStatus[] };
    return Array.isArray(data?.gateways) ? data.gateways : [];
  } catch {
    return [];
  }
}

// Determine whether the selected payment method runs in demo mode or needs merchant credentials.
export function getGatewayPaymentFlags(
  gateways: readonly PaymentGatewayStatus[],
  paymentMethod: PaymentMethod
): {
  selectedGateway: PaymentGatewayStatus | undefined;
  isDemoGateway: boolean;
  requiresMerchantConfig: boolean;
} {
  const selectedGateway = gateways.find((g) => g.method === paymentMethod);
  const isDemoGateway =
    selectedGateway?.mode === 'demo_mode' ||
    (!selectedGateway && paymentMethod === 'cib');
  const requiresMerchantConfig =
    paymentMethod !== 'pledge_intent' && selectedGateway?.mode === 'configuration_required';

  return { selectedGateway, isDemoGateway, requiresMerchantConfig };
}

// Save a new donation pledge and return the generated receipt + updated campaign total.
export async function createDonationPledge(
  input: CreatePledgeInput,
  token: string | null
): Promise<CreatePledgeResult> {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetchWithTimeout('/api/pledges', {
      method: 'POST',
      headers,
      body: JSON.stringify(input),
    });

    const parsed = await parseJsonSafely<{
      pledge?: DonationPledgeRecord;
      updatedCase?: PublicBeneficiaryCase;
      paymentIntent?: { providerMessage?: string; demoNotice?: string };
      error?: string;
    }>(res);

    const data = parsed.data;
    if (!res.ok || !data?.pledge) {
      return {
        ok: false,
        error: data?.error || parsed.nonJsonError || 'Unable to record contribution.',
      };
    }

    return {
      ok: true,
      pledge: data.pledge,
      updatedCase: data.updatedCase,
      providerMessage: data.paymentIntent?.providerMessage || null,
      demoNotice: data.paymentIntent?.demoNotice || null,
    };
  } catch {
    return {
      ok: false,
      error: 'Network error while recording donation.',
    };
  }
}

// Submit a suspicious activity report for a campaign so administrators can investigate.
export async function submitCampaignReport(
  payload: {
    campaignId: string;
    reason: string;
    details: string;
    reporterEmail: string;
  },
  token: string | null
): Promise<{ ok: boolean; error?: string }> {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetchWithTimeout('/api/reports', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const parsed = await parseJsonSafely<{ error?: string }>(res);
    if (!res.ok) {
      return {
        ok: false,
        error: parsed.data?.error || parsed.nonJsonError || 'Unable to submit report.',
      };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error submitting report.' };
  }
}
