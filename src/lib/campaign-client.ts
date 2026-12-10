import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchWithTimeout, parseJsonSafely } from './auth-client';
import {
  isCampaignPubliclyActive,
  isUuidString,
  mapSupabaseCaseRow,
  normalizeCampaignIdParam,
} from './campaigns';
import type { CampaignUpdateRecord, PublicBeneficiaryCase } from '../types/database';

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
