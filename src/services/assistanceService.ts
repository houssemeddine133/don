import type { SupabaseClient } from '@supabase/supabase-js';
import {
  fetchWithTimeout,
  parseJsonSafely,
  shouldFallbackToDirectSupabase,
} from '../lib/auth-client';
import type { ValidationErrors } from '../lib/validation';
import type {
  CampaignUrgency,
  CaseCategory,
  DonationTypeFilter,
  FeedbackCategory,
  PayoutMethod,
  PublicBeneficiaryCase,
} from '../types/database';

// Convert a user-selected file (image or PDF) into a Base64 string so it can be sent as JSON.
export function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

// Upload either a private beneficiary supporting document or a public campaign photo.
export async function uploadSupportingDocument(
  file: File,
  scope: 'public_image' | 'private_doc',
  token: string | null
): Promise<{ ok: boolean; url?: string; filename?: string; error?: string }> {
  try {
    const base64Data = await readFileAsBase64(file);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch('/api/uploads', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        scope,
        mimeType: file.type,
        base64Data,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      url?: string;
      filename?: string;
      error?: string;
    };

    if (!res.ok) {
      return { ok: false, error: data.error || 'File upload failed.' };
    }

    return {
      ok: true,
      url: data.url,
      filename: data.filename,
    };
  } catch {
    return { ok: false, error: 'Network error uploading file.' };
  }
}

export interface AssistanceRequestPayload {
  applicantFullName: string;
  category: CaseCategory;
  country: string;
  wilaya: string;
  city: string;
  requestedAmountDzd: number;
  householdSize: number;
  situationSummary: string;
  privateContactEmail: string;
  privateContactPhone: string;
  documentFilename: string | null;
  payoutMethod: PayoutMethod;
  payoutAccountHolder: string;
  payoutBankName: string | null;
  payoutAccountNumber: string;
}

// Save a new beneficiary assistance request on the backend and return its reference ticket number.
export async function submitAssistanceRequest(
  payload: AssistanceRequestPayload,
  token: string | null
): Promise<{
  ok: boolean;
  referenceTicket?: string;
  errors?: ValidationErrors;
  error?: string;
}> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch('/api/assistance-requests', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      referenceTicket?: string;
      errors?: ValidationErrors;
      error?: string;
    };

    if (!res.ok) {
      return {
        ok: false,
        errors: data.errors,
        error: data.error || 'Unable to submit request.',
      };
    }

    return {
      ok: true,
      referenceTicket: data.referenceTicket,
    };
  } catch {
    return {
      ok: false,
      error: 'Network error while submitting request.',
    };
  }
}

// Load the role-specific dashboard summary (Donor, Beneficiary, Organizer, or Admin).
export async function getDashboardSummary<T = Record<string, unknown>>(
  token: string
): Promise<T | null> {
  try {
    const res = await fetch('/api/dashboard/summary', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

// Mark one user notification as read in the backend database.
export async function markNotificationAsRead(
  notificationId: string,
  token: string
): Promise<boolean> {
  try {
    const res = await fetch(`/api/notifications/${notificationId}/read`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.ok;
  } catch {
    return false;
  }
}

// Submit a new organizer campaign for admin review.
export async function createOrganizerCampaign(
  payload: {
    title: string;
    summary: string;
    category: CaseCategory;
    country: string;
    wilaya: string;
    urgency: CampaignUrgency;
    donationType: DonationTypeFilter;
    targetAmountDzd: number;
    beneficiariesHelped: number;
    imageUrl?: string;
    documentFilename: string | null;
  },
  token: string
): Promise<{
  ok: boolean;
  campaign?: PublicBeneficiaryCase;
  preliminaryScore?: number;
  errors?: ValidationErrors;
  error?: string;
}> {
  try {
    const res = await fetch('/api/organizer/campaigns', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      campaign?: PublicBeneficiaryCase;
      preliminary?: { score?: number };
      errors?: ValidationErrors;
      error?: string;
    };

    if (!res.ok || !data.campaign) {
      return {
        ok: false,
        errors: data.errors,
        error: data.error || 'Unable to submit campaign.',
      };
    }

    return {
      ok: true,
      campaign: data.campaign,
      preliminaryScore: data.preliminary?.score,
    };
  } catch {
    return { ok: false, error: 'Network error submitting campaign.' };
  }
}

// Publish a progress or expense update for an existing organizer campaign.
export async function postCampaignProgressUpdate(
  campaignId: string,
  payload: {
    title: string;
    body: string;
    amountSpentDzd: number;
    documentName: string | null;
  },
  token: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/organizer/campaigns/${campaignId}/updates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      return { ok: false, error: data.error || 'Unable to post update.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error posting update.' };
  }
}

// Save public visitor feedback via the backend API (with direct Supabase insert fallback).
export async function submitUserFeedback(
  payload: {
    name: string | null;
    rating: number;
    category: FeedbackCategory;
    message: string;
  },
  supabaseClient: SupabaseClient | null
): Promise<{
  ok: boolean;
  summary?: {
    id: string;
    rating: number;
    category: FeedbackCategory;
    createdAt: string;
  };
  errors?: ValidationErrors;
  error?: string;
}> {
  async function insertDirectInSupabase() {
    if (!supabaseClient) return null;
    const recordId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const createdAt = new Date().toISOString();
    const { error } = await supabaseClient.from('feedback').insert({
      id: recordId,
      name: payload.name,
      rating: payload.rating,
      category: payload.category,
      message: payload.message,
      status: 'pending',
      created_at: createdAt,
    });
    if (error) return null;
    return {
      id: recordId,
      rating: payload.rating,
      category: payload.category,
      createdAt,
    };
  }

  try {
    const res = await fetchWithTimeout('/api/feedback', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify(payload),
    });
    const parsed = await parseJsonSafely<{
      feedback?: { id?: string; rating?: number; category?: FeedbackCategory; createdAt?: string };
      errors?: ValidationErrors;
      error?: string;
    }>(res);
    const data = parsed.data;

    if (shouldFallbackToDirectSupabase(res, parsed)) {
      const fallbackSummary = await insertDirectInSupabase();
      if (fallbackSummary) {
        return { ok: true, summary: fallbackSummary };
      }
    }

    if (!res.ok || parsed.nonJsonError || !data?.feedback) {
      return {
        ok: false,
        errors: data?.errors,
        error: data?.error || parsed.nonJsonError,
      };
    }

    return {
      ok: true,
      summary: {
        id: String(data.feedback.id || ''),
        rating: Number(data.feedback.rating || payload.rating),
        category: data.feedback.category || payload.category,
        createdAt: String(data.feedback.createdAt || new Date().toISOString()),
      },
    };
  } catch {
    const fallbackSummary = await insertDirectInSupabase();
    if (fallbackSummary) {
      return { ok: true, summary: fallbackSummary };
    }
    return { ok: false };
  }
}
