import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchWithTimeout, parseJsonSafely } from './auth-client';
import {
  ACTIVE_CAMPAIGN_STATUSES,
  isCampaignPubliclyActive,
  isUuidString,
  mapSupabaseCaseRow,
  normalizeCampaignIdParam,
} from './campaigns';
import { mergeCampaignCollections } from './vercel-routing';
import { INITIAL_VERIFIED_CASES } from '../data/cases';
import type {
  CampaignUpdateRecord,
  PlatformImpactStats,
  PublicBeneficiaryCase,
  RecentApprovedRequestSummary,
} from '../types/database';

export interface PublicDonationEntry {
  id: string;
  receiptNumber: string;
  donorDisplayName: string;
  isAnonymous: boolean;
  amountDzd: number;
  pledgeKind: string;
  paymentMethod: string;
  status: string;
  message: string | null;
  createdAt: string;
}

export interface PublicCampaignsResponse {
  cases: PublicBeneficiaryCase[];
  stats: PlatformImpactStats | null;
  recentApprovedRequests: RecentApprovedRequestSummary[];
}

export interface TransparencyPayload {
  stats: PlatformImpactStats;
  campaigns: PublicBeneficiaryCase[];
  updates: CampaignUpdateRecord[];
  recentDonations: Array<{
    id: string;
    receiptNumber: string;
    donorDisplayName: string;
    caseCode: string;
    amountDzd: number;
    pledgeKind: string;
    paymentMethod: string;
    status: string;
    createdAt: string;
  }>;
  auditTrail: Array<{
    id: string;
    action: string;
    entityType: string;
    summary: string;
    createdAt: string;
  }>;
}

export function computeStatsFromCases(cases: readonly PublicBeneficiaryCase[]): PlatformImpactStats {
  return {
    totalCollectedDzd: cases.reduce((sum, c) => sum + c.pledgedAmountDzd, 0),
    totalDistributedDzd: 0,
    verifiedCampaignsCount: cases.length,
    completedCampaignsCount: cases.filter(
      (c) =>
        c.status === 'funded' || c.status === 'goal_reached' || c.status === 'transfer_completed'
    ).length,
    beneficiariesHelpedCount: cases.reduce(
      (sum, c) => sum + (c.beneficiariesHelped || c.householdDependents),
      0
    ),
    totalDonorsCount: cases.reduce((sum, c) => sum + (c.donorsCount || 0), 0),
  };
}

async function fetchSupabaseActiveCampaigns(
  supabaseClient: SupabaseClient | null | undefined
): Promise<PublicBeneficiaryCase[]> {
  if (!supabaseClient) return [];
  try {
    const { data, error } = await supabaseClient
      .from('beneficiary_cases')
      .select('*')
      .in('status', [...ACTIVE_CAMPAIGN_STATUSES])
      .order('created_at', { ascending: false });
    if (error || !Array.isArray(data)) return [];
    return data.map((row) => mapSupabaseCaseRow(row as Record<string, unknown>));
  } catch {
    return [];
  }
}

export async function fetchPublicCampaignsSafe(options: {
  supabaseClient?: SupabaseClient | null;
} = {}): Promise<PublicCampaignsResponse> {
  let apiCases: PublicBeneficiaryCase[] | null = null;
  let apiStats: PlatformImpactStats | null = null;
  let recentApprovedRequests: RecentApprovedRequestSummary[] = [];

  try {
    const res = await fetchWithTimeout('/api/cases', { method: 'GET' });
    const parsed = await parseJsonSafely<{
      cases?: PublicBeneficiaryCase[];
      stats?: PlatformImpactStats;
      recentApprovedRequests?: RecentApprovedRequestSummary[];
    }>(res);

    if (res.ok && Array.isArray(parsed.data?.cases)) {
      apiCases = parsed.data.cases;
      apiStats = parsed.data.stats || null;
      recentApprovedRequests = Array.isArray(parsed.data.recentApprovedRequests)
        ? parsed.data.recentApprovedRequests
        : [];
    }
  } catch {
    // Fall back to Supabase + baseline verified cases below
  }

  const supaCases =
    apiCases && apiCases.length > 0
      ? []
      : await fetchSupabaseActiveCampaigns(options.supabaseClient);

  const baseline = apiCases && apiCases.length > 0 ? apiCases : INITIAL_VERIFIED_CASES;
  const merged = supaCases.length > 0 ? mergeCampaignCollections(baseline, supaCases) : baseline;

  return {
    cases: merged,
    stats: apiStats || computeStatsFromCases(merged),
    recentApprovedRequests,
  };
}

export async function fetchTransparencySafe(options: {
  supabaseClient?: SupabaseClient | null;
} = {}): Promise<TransparencyPayload> {
  try {
    const res = await fetchWithTimeout('/api/transparency', { method: 'GET' });
    const parsed = await parseJsonSafely<TransparencyPayload>(res);
    if (res.ok && parsed.data && Array.isArray(parsed.data.campaigns)) {
      return parsed.data;
    }
  } catch {
    // Fall back to direct Supabase public read below
  }

  const supaCases = await fetchSupabaseActiveCampaigns(options.supabaseClient);
  const campaigns =
    supaCases.length > 0
      ? mergeCampaignCollections(INITIAL_VERIFIED_CASES, supaCases)
      : INITIAL_VERIFIED_CASES;

  let updates: CampaignUpdateRecord[] = [];
  if (options.supabaseClient) {
    try {
      const { data: updateRows } = await options.supabaseClient
        .from('campaign_updates')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(25);
      if (Array.isArray(updateRows)) {
        updates = updateRows.map((raw) => {
          const u = raw as Record<string, unknown>;
          return {
            id: String(u.id),
            campaignId: String(u.campaign_id || ''),
            title: String(u.title || ''),
            body: String(u.body || ''),
            amountSpentDzd: Number(u.amount_spent_dzd || 0),
            documentName: u.document_name ? String(u.document_name) : null,
            createdAt: String(u.created_at || new Date().toISOString()),
          };
        });
      }
    } catch {
      updates = [];
    }
  }

  return {
    stats: computeStatsFromCases(campaigns),
    campaigns,
    updates,
    recentDonations: [],
    auditTrail: [],
  };
}

export type CampaignFetchOutcome =
  | {
      kind: 'ok';
      campaign: PublicBeneficiaryCase;
      donations: PublicDonationEntry[];
      isInactiveForDonation: boolean;
    }
  | { kind: 'inactive'; status: string; message?: string }
  | { kind: 'not_found' }
  | { kind: 'error'; message: string };

async function lookupSupabaseCampaign(
  supabaseClient: SupabaseClient | null,
  cleanId: string
): Promise<{ campaign: PublicBeneficiaryCase } | null> {
  if (!supabaseClient) return null;

  try {
    let row: Record<string, unknown> | null = null;
    if (isUuidString(cleanId)) {
      const { data } = await supabaseClient
        .from('beneficiary_cases')
        .select('*')
        .eq('id', cleanId)
        .maybeSingle();
      row = (data as Record<string, unknown> | null) ?? null;
    }

    if (!row) {
      const { data } = await supabaseClient
        .from('beneficiary_cases')
        .select('*')
        .eq('public_code', cleanId)
        .maybeSingle();
      row = (data as Record<string, unknown> | null) ?? null;
    }

    if (!row && cleanId.toUpperCase() !== cleanId) {
      const { data } = await supabaseClient
        .from('beneficiary_cases')
        .select('*')
        .eq('public_code', cleanId.toUpperCase())
        .maybeSingle();
      row = (data as Record<string, unknown> | null) ?? null;
    }

    if (!row) return null;

    let updates: CampaignUpdateRecord[] | undefined;
    try {
      const { data: updateRows } = await supabaseClient
        .from('campaign_updates')
        .select('*')
        .eq('campaign_id', String(row.id))
        .order('created_at', { ascending: false });
      if (Array.isArray(updateRows)) {
        updates = updateRows.map((raw) => {
          const u = raw as Record<string, unknown>;
          return {
            id: String(u.id),
            campaignId: String(u.campaign_id || row!.id),
            title: String(u.title || ''),
            body: String(u.body || ''),
            amountSpentDzd: Number(u.amount_spent_dzd || 0),
            documentName: u.document_name ? String(u.document_name) : null,
            createdAt: String(u.created_at || new Date().toISOString()),
          };
        });
      }
    } catch {
      updates = undefined;
    }

    return { campaign: mapSupabaseCaseRow(row, updates) };
  } catch {
    return null;
  }
}

export async function fetchCampaignDetailSafe(
  rawId: string | undefined,
  options: {
    token?: string | null;
    supabaseClient?: SupabaseClient | null;
  } = {}
): Promise<CampaignFetchOutcome> {
  const cleanId = normalizeCampaignIdParam(rawId);
  if (!cleanId) {
    return { kind: 'not_found' };
  }

  const headers: Record<string, string> = {};
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  try {
    const res = await fetchWithTimeout(`/api/cases/${encodeURIComponent(cleanId)}`, {
      headers,
    });

    const parsed = await parseJsonSafely<{
      campaign?: PublicBeneficiaryCase;
      donations?: PublicDonationEntry[];
      isInactiveForDonation?: boolean;
      error?: string;
      code?: string;
      status?: string;
    }>(res);

    if (res.ok && parsed.data?.campaign) {
      const campaign = parsed.data.campaign;
      return {
        kind: 'ok',
        campaign,
        donations: parsed.data.donations || [],
        isInactiveForDonation:
          Boolean(parsed.data.isInactiveForDonation) || !isCampaignPubliclyActive(campaign.status),
      };
    }

    if (res.status === 403 && parsed.data?.code === 'CAMPAIGN_INACTIVE') {
      return {
        kind: 'inactive',
        status: String(parsed.data.status || 'pending_review'),
        message: parsed.data.error,
      };
    }

    if (res.status === 404 || res.status === 400) {
      const fallback = await lookupSupabaseCampaign(options.supabaseClient || null, cleanId);
      if (fallback) {
        if (!isCampaignPubliclyActive(fallback.campaign.status)) {
          return { kind: 'inactive', status: fallback.campaign.status };
        }
        return {
          kind: 'ok',
          campaign: fallback.campaign,
          donations: [],
          isInactiveForDonation: false,
        };
      }
      return { kind: 'not_found' };
    }

    const fallback = await lookupSupabaseCampaign(options.supabaseClient || null, cleanId);
    if (fallback) {
      if (!isCampaignPubliclyActive(fallback.campaign.status)) {
        return { kind: 'inactive', status: fallback.campaign.status };
      }
      return {
        kind: 'ok',
        campaign: fallback.campaign,
        donations: [],
        isInactiveForDonation: false,
      };
    }

    return {
      kind: 'error',
      message: parsed.data?.error || parsed.nonJsonError || 'Unable to load campaign details.',
    };
  } catch {
    const fallback = await lookupSupabaseCampaign(options.supabaseClient || null, cleanId);
    if (fallback) {
      if (!isCampaignPubliclyActive(fallback.campaign.status)) {
        return { kind: 'inactive', status: fallback.campaign.status };
      }
      return {
        kind: 'ok',
        campaign: fallback.campaign,
        donations: [],
        isInactiveForDonation: false,
      };
    }

    return {
      kind: 'error',
      message: 'Network error while loading campaign details. Please try again.',
    };
  }
}
