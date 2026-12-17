import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAssistanceSupabasePayloads,
  classifySupabaseAssistanceError,
  generateUniqueAssistanceTicket,
  resolveValidSupabaseUserUuid,
} from './assistance.ts';

test('generateUniqueAssistanceTicket generates distinct formatted tickets', () => {
  const fixedDate = new Date('2026-12-17T00:00:00.000Z');
  const first = generateUniqueAssistanceTicket(fixedDate);
  const second = generateUniqueAssistanceTicket(fixedDate);

  assert.match(first, /^REQ-2026-[0-9A-F]{6}$/);
  assert.match(second, /^REQ-2026-[0-9A-F]{6}$/);
  assert.notEqual(first, second);
});

test('resolveValidSupabaseUserUuid rejects preview and non-UUID user IDs', () => {
  assert.equal(resolveValidSupabaseUserUuid('preview-beneficiary-001'), null);
  assert.equal(resolveValidSupabaseUserUuid('local-user-123'), null);
  assert.equal(resolveValidSupabaseUserUuid(null), null);
  assert.equal(
    resolveValidSupabaseUserUuid('550e8400-e29b-41d4-a716-446655440000'),
    '550e8400-e29b-41d4-a716-446655440000'
  );
});

test('buildAssistanceSupabasePayloads strips non-UUID user IDs and separates core vs extended columns', () => {
  const { coreRow, fullRow } = buildAssistanceSupabasePayloads({
    id: '550e8400-e29b-41d4-a716-446655440000',
    referenceTicket: 'REQ-2026-ABC123',
    beneficiaryUserId: 'preview-beneficiary-001',
    applicantFullName: 'Karim Benali',
    category: 'medical',
    wilaya: 'Algiers — Bab El Oued',
    requestedAmountDzd: 45000,
    householdSize: 4,
    situationSummary: 'Urgent medication support needed for chronic care.',
    privateContactEmail: 'karim@example.org',
    privateContactPhone: '+213550112233',
    payoutMethod: 'ccp',
    payoutAccountHolder: 'Karim Benali',
    payoutAccountNumber: '00799999-001234567890',
    payoutBankName: 'Algérie Poste',
    documentFilename: '1700000000-doc.pdf',
  });

  assert.equal(coreRow.beneficiary_user_id, null);
  assert.equal(fullRow.beneficiary_user_id, null);
  assert.equal('applicant_full_name' in coreRow, false);
  assert.equal('payout_account_number' in coreRow, false);
  assert.equal(fullRow.applicant_full_name, 'Karim Benali');
  assert.equal(fullRow.payout_account_number, '00799999001234567890');
});

test('classifySupabaseAssistanceError detects duplicate tickets, missing columns, FK, and enum errors', () => {
  assert.equal(
    classifySupabaseAssistanceError({ code: '23505', message: 'duplicate key value' }),
    'duplicate_ticket'
  );
  assert.equal(
    classifySupabaseAssistanceError({
      code: 'PGRST204',
      message: "Could not find the 'applicant_full_name' column of 'assistance_requests' in the schema cache",
    }),
    'missing_column'
  );
  assert.equal(
    classifySupabaseAssistanceError({
      code: '23503',
      message: 'insert or update on table "assistance_requests" violates foreign key constraint',
    }),
    'fk_beneficiary'
  );
  assert.equal(
    classifySupabaseAssistanceError({
      code: '22P02',
      message: 'invalid input value for enum case_category: "poor_families"',
    }),
    'invalid_category_enum'
  );
  assert.equal(
    classifySupabaseAssistanceError({
      code: '22P02',
      message: 'invalid input syntax for type uuid: "preview-beneficiary-001"',
    }),
    'fk_beneficiary'
  );
  assert.equal(
    classifySupabaseAssistanceError({
      code: '42501',
      message: 'new row violates row-level security policy for table "assistance_requests"',
    }),
    'rls_denied'
  );
  assert.equal(
    classifySupabaseAssistanceError({
      code: '23514',
      message: 'new row for relation "assistance_requests" violates check constraint',
    }),
    'check_violation'
  );
  assert.equal(
    classifySupabaseAssistanceError({
      code: 'PGRST205',
      message: "Could not find the table 'public.assistance_requests' in the schema cache",
    }),
    'missing_table'
  );
});
