import crypto from 'node:crypto';
import { isUuidString } from '../src/lib/campaigns.ts';
import type { CaseCategory, PayoutMethod } from '../src/types/database.ts';

export interface SupabaseErrorLike {
  code?: string | null;
  message?: string | null;
  details?: string | null;
}

export type AssistanceInsertErrorKind =
  | 'duplicate_ticket'
  | 'missing_column'
  | 'fk_beneficiary'
  | 'invalid_category_enum'
  | 'rls_denied'
  | 'check_violation'
  | 'missing_table'
  | 'other';

// Generate a collision-free reference ticket safe across stateless serverless restarts
export function generateUniqueAssistanceTicket(now: Date = new Date()): string {
  const year = now.getUTCFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `REQ-${year}-${suffix}`;
}

// Only valid UUID strings can be written to PostgreSQL uuid columns
export function resolveValidSupabaseUserUuid(userId?: string | null): string | null {
  if (!userId) return null;
  return isUuidString(userId) ? userId.trim() : null;
}

// Build both the full 005+ row and the base 001 core row for schema-drift resilience
export function buildAssistanceSupabasePayloads(input: {
  id: string;
  referenceTicket: string;
  beneficiaryUserId: string | null;
  applicantFullName: string | null;
  category: CaseCategory;
  wilaya: string;
  requestedAmountDzd: number;
  householdSize: number;
  situationSummary: string;
  privateContactEmail: string;
  privateContactPhone: string;
  payoutMethod: PayoutMethod | null;
  payoutAccountHolder: string | null;
  payoutAccountNumber: string | null;
  payoutBankName: string | null;
  documentFilename: string | null;
}): {
  coreRow: Record<string, unknown>;
  fullRow: Record<string, unknown>;
} {
  const coreRow: Record<string, unknown> = {
    id: input.id,
    beneficiary_user_id: resolveValidSupabaseUserUuid(input.beneficiaryUserId),
    reference_ticket: input.referenceTicket,
    category: input.category,
    wilaya: input.wilaya,
    requested_amount_dzd: Math.round(input.requestedAmountDzd),
    household_size: Math.max(1, Math.round(input.householdSize)),
    situation_summary: input.situationSummary.trim(),
    private_contact_email: input.privateContactEmail.trim(),
    private_contact_phone: input.privateContactPhone.trim(),
    status: 'pending_review',
  };

  const fullRow: Record<string, unknown> = {
    ...coreRow,
    applicant_full_name: input.applicantFullName ? input.applicantFullName.trim() : null,
    payout_method: input.payoutMethod || null,
    payout_account_holder: input.payoutAccountHolder ? input.payoutAccountHolder.trim() : null,
    payout_account_number: input.payoutAccountNumber
      ? input.payoutAccountNumber.replace(/[\s-]/g, '').trim()
      : null,
    payout_bank_name: input.payoutBankName ? input.payoutBankName.trim() : null,
    document_filename: input.documentFilename || null,
  };

  return { coreRow, fullRow };
}

export function classifySupabaseAssistanceError(
  error: SupabaseErrorLike | null | undefined
): AssistanceInsertErrorKind {
  if (!error) return 'other';
  const code = String(error.code || '').toUpperCase();
  const text = `${error.message || ''} ${error.details || ''}`.toLowerCase();

  if (code === '23505' || text.includes('duplicate key') || text.includes('reference_ticket')) {
    return 'duplicate_ticket';
  }
  if (
    code === '42P01' ||
    code === 'PGRST205' ||
    text.includes('could not find the table') ||
    (text.includes('relation') && text.includes('does not exist'))
  ) {
    return 'missing_table';
  }
  if (
    code === '42703' ||
    code === 'PGRST204' ||
    text.includes('schema cache') ||
    (text.includes('column') && text.includes('does not exist'))
  ) {
    return 'missing_column';
  }
  if (
    code === '42501' ||
    text.includes('row-level security') ||
    text.includes('permission denied')
  ) {
    return 'rls_denied';
  }
  if (
    code === '23503' ||
    text.includes('foreign key') ||
    text.includes('beneficiary_user_id') ||
    (code === '22P02' && text.includes('uuid'))
  ) {
    return 'fk_beneficiary';
  }
  if (
    code === '22P02' ||
    text.includes('invalid input value for enum')
  ) {
    return 'invalid_category_enum';
  }
  if (code === '23514' || text.includes('check constraint')) {
    return 'check_violation';
  }

  return 'other';
}
