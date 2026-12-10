import type {
  CampaignUpdateRecord,
  CampaignUrgency,
  CaseCategory,
  CaseStatus,
  DonationTypeFilter,
  PublicBeneficiaryCase,
} from '../types/database.ts';

export const ACTIVE_CAMPAIGN_STATUSES: readonly CaseStatus[] = [
  'verified',
  'approved',
  'fundraising',
  'goal_reached',
  'funded',
  'transfer_completed',
];

const DEFAULT_COVER_IMAGE = '/src/assets/images/hero_algeria_solidarity_1795735338721.jpg';

export function normalizeCampaignIdParam(rawId?: string | null): string {
  if (!rawId) return '';
  try {
    return decodeURIComponent(rawId).trim();
  } catch {
    return rawId.trim();
  }
}

export function isUuidString(value?: string | null): boolean {
  if (!value) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value.trim()
  );
}

export function isCampaignPubliclyActive(status?: string | null): boolean {
  if (!status) return false;
  return ACTIVE_CAMPAIGN_STATUSES.includes(status as CaseStatus);
}

export function mapSupabaseCaseRow(
  row: Record<string, unknown>,
  updates?: CampaignUpdateRecord[]
): PublicBeneficiaryCase {
  const titleEn = String(row.title_en || row.public_code || 'Humanitarian Campaign');
  const summaryEn = String(row.summary_en || '');
  const rawImage = row.image_url ? String(row.image_url).trim() : '';

  return {
    id: String(row.id),
    publicCode: String(row.public_code || row.id),
    organizerId: row.organizer_id ? String(row.organizer_id) : null,
    organizerName: row.organizer_name
      ? String(row.organizer_name)
      : 'Sadaqati Verified Humanitarian Desk',
    category: (row.category as CaseCategory) || 'general_sadaqah',
    country: String(row.country || 'Algeria'),
    wilaya: String(row.wilaya || 'Algiers'),
    urgency: (row.urgency as CampaignUrgency) || 'normal',
    donationType: (row.donation_type as DonationTypeFilter) || 'both',
    title: {
      en: titleEn,
      fr: String(row.title_fr || titleEn),
      ar: String(row.title_ar || titleEn),
    },
    summary: {
      en: summaryEn,
      fr: String(row.summary_fr || summaryEn),
      ar: String(row.summary_ar || summaryEn),
    },
    targetAmountDzd: Math.max(1, Number(row.target_amount_dzd || 0)),
    pledgedAmountDzd: Math.max(0, Number(row.pledged_amount_dzd || 0)),
    donorsCount: Math.max(0, Number(row.donors_count || 0)),
    householdDependents: Math.max(1, Number(row.household_dependents || 1)),
    beneficiariesHelped: Math.max(
      1,
      Number(row.beneficiaries_helped || row.household_dependents || 1)
    ),
    status: (row.status as CaseStatus) || 'verified',
    isFeatured: Boolean(row.is_featured),
    autoCheckScore: Number(row.auto_check_score ?? 100),
    verificationNotes: row.verification_notes ? String(row.verification_notes) : null,
    documentCount: Number(row.document_count ?? 0),
    imageUrl: rawImage || DEFAULT_COVER_IMAGE,
    verifiedAt: String(row.verified_at || row.created_at || new Date().toISOString()).slice(0, 10),
    createdAt: String(row.created_at || new Date().toISOString()),
    updates,
  };
}
