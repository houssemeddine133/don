import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeCsvCell,
  filterFeedbackItems,
  formatAssistanceLocation,
  generateAnonymizedCaseCode,
  getPasswordStrength,
  isValidCcpOrRib,
  maskAccountNumber,
  MAX_UPLOAD_SIZE_BYTES,
  runPreliminaryCampaignChecks,
  validateAssistanceRequest,
  validateBeneficiaryTransferInput,
  validateCampaignInput,
  validateFeedbackInput,
  validateForgotPasswordForm,
  validateLoginForm,
  validatePasswordResetForm,
  validateRegistrationForm,
  validateUploadFileMeta,
} from './validation';
import type { FeedbackRecord } from '../types/database';

describe('validation helpers', () => {
  it('validateLoginForm catches invalid email and short password', () => {
    const errors = validateLoginForm('not-an-email', '123');
    assert.equal(errors.email, 'validation.emailInvalid');
    assert.equal(errors.password, 'validation.passwordMin');
  });

  it('validateRegistrationForm blocks admin self-registration and missing consent', () => {
    const errors = validateRegistrationForm({
      fullName: 'Test Member',
      email: 'member@example.org',
      password: 'Password123!',
      role: 'admin',
      wilaya: 'Algiers',
      country: 'Algeria',
      preferredLocale: 'ar',
      acceptedPrivacy: false,
    });
    assert.equal(errors.role, 'validation.roleInvalid');
    assert.equal(errors.acceptedPrivacy, 'validation.privacyRequired');
  });

  it('validateRegistrationForm allows organizer signup with consent', () => {
    const errors = validateRegistrationForm({
      fullName: 'Al-Amal Association',
      email: 'org@example.org',
      password: 'Password123!',
      role: 'organizer',
      wilaya: 'Oran',
      country: 'Algeria',
      preferredLocale: 'fr',
      acceptedPrivacy: true,
    });
    assert.equal(Object.keys(errors).length, 0);
  });

  it('validateAssistanceRequest rejects missing summary, invalid amount, and invalid CCP', () => {
    const errors = validateAssistanceRequest({
      applicantFullName: 'A',
      category: 'housing',
      wilaya: 'Oran',
      requestedAmountDzd: 100,
      householdSize: 3,
      situationSummary: 'Too short',
      privateContactEmail: 'user@example.org',
      privateContactPhone: '+213550123456',
      payoutMethod: 'ccp',
      payoutAccountHolder: '',
      payoutAccountNumber: '123',
    });
    assert.equal(errors.applicantFullName, 'validation.fullNameRequired');
    assert.equal(errors.requestedAmountDzd, 'validation.amountRange');
    assert.equal(errors.situationSummary, 'validation.summaryMin');
    assert.equal(errors.payoutAccountHolder, 'validation.payoutHolderRequired');
    assert.equal(errors.payoutAccountNumber, 'validation.payoutAccountInvalid');
  });

  it('validates Algerian CCP/RIB accounts and masks sensitive digits safely', () => {
    assert.equal(isValidCcpOrRib('ccp', '00799999 0012345678 90'), true);
    assert.equal(isValidCcpOrRib('ccp', '12345'), false);
    assert.equal(isValidCcpOrRib('bank_rib', '00100605030001234567'), true);
    assert.equal(maskAccountNumber('00799999001234567890'), '•••• 7890');
    assert.equal(maskAccountNumber('12'), '••••');
  });

  it('validateBeneficiaryTransferInput enforces amount bounds and account format', () => {
    const bad = validateBeneficiaryTransferInput({
      amountDzd: 200,
      payoutMethod: 'ccp',
      destinationAccountNumber: 'bad',
      beneficiaryDisplayLabel: 'Y',
    });
    assert.equal(bad.amountDzd, 'validation.transferAmountRange');
    assert.equal(bad.destinationAccountNumber, 'validation.payoutAccountInvalid');
    assert.equal(bad.beneficiaryDisplayLabel, 'validation.fullNameRequired');

    const ok = validateBeneficiaryTransferInput({
      amountDzd: 45000,
      payoutMethod: 'bank_rib',
      destinationAccountNumber: '00100605030001234567',
      beneficiaryDisplayLabel: 'Household Algiers REQ-101',
    });
    assert.equal(Object.keys(ok).length, 0);
  });

  it('escapeCsvCell neutralizes spreadsheet formula injection', () => {
    assert.equal(escapeCsvCell('=CMD()'), `"'=CMD()"`);
    assert.equal(escapeCsvCell('Normal "Note"'), `"Normal ""Note"""`);
  });

  it('validateCampaignInput and preliminary checks enforce campaign standards', () => {
    const bad = validateCampaignInput({
      title: 'Aid',
      summary: 'Short',
      category: 'emergency',
      country: 'Algeria',
      wilaya: 'Blida',
      urgency: 'emergency',
      donationType: 'both',
      targetAmountDzd: 1000,
      beneficiariesHelped: 0,
    });
    assert.ok(bad.title);
    assert.ok(bad.summary);
    assert.ok(bad.targetAmountDzd);
    assert.ok(bad.beneficiariesHelped);

    const check = runPreliminaryCampaignChecks({
      title: 'Emergency Winter Heating Support',
      summary: 'Providing thermal blankets and safe heaters to 12 flood-affected families in Blida.',
      targetAmountDzd: 250000,
      documentCount: 1,
      organizerApproved: true,
    });
    assert.equal(check.score, 100);
    assert.equal(check.passed, true);
    assert.equal(check.flags.length, 0);
  });

  it('generateAnonymizedCaseCode formats padded anonymized code across categories', () => {
    assert.equal(generateAnonymizedCaseCode('medical', 1), 'ALG-MED-001');
    assert.equal(generateAnonymizedCaseCode('housing', 4), 'ALG-HSG-004');
    assert.equal(generateAnonymizedCaseCode('emergency', 6), 'ALG-EMG-006');
    assert.equal(generateAnonymizedCaseCode('mosque_community', 12), 'ALG-MSQ-012');
  });

  it('validateFeedbackInput enforces 1-5 stars, category whitelist, optional name, and bounded message', () => {
    const invalid = validateFeedbackInput({
      name: 'A'.repeat(85),
      rating: 0,
      category: 'unknown' as never,
      message: 'Hi',
    });
    assert.equal(invalid.rating, 'validation.feedbackRatingRange');
    assert.equal(invalid.category, 'validation.feedbackCategoryInvalid');
    assert.equal(invalid.name, 'validation.feedbackNameMax');
    assert.equal(invalid.message, 'validation.feedbackMessageMin');

    const tooLong = validateFeedbackInput({
      name: '',
      rating: 5,
      category: 'ux',
      message: 'x'.repeat(1005),
    });
    assert.equal(tooLong.message, 'validation.feedbackMessageMax');
    assert.equal(tooLong.name, undefined);

    const valid = validateFeedbackInput({
      name: null,
      rating: 4,
      category: 'design',
      message: 'Très belle interface claire et apaisante.',
    });
    assert.equal(Object.keys(valid).length, 0);
  });

  it('filterFeedbackItems filters accurately by status, category, and rating', () => {
    const sample: FeedbackRecord[] = [
      {
        id: '1',
        name: 'Amina',
        rating: 5,
        category: 'ux',
        message: 'Navigation très fluide.',
        createdAt: '2026-12-01T10:00:00.000Z',
        status: 'pending',
      },
      {
        id: '2',
        name: null,
        rating: 2,
        category: 'technical_issue',
        message: 'Filtre lent sur mobile.',
        createdAt: '2026-12-02T10:00:00.000Z',
        status: 'reviewed',
      },
    ];

    assert.equal(filterFeedbackItems(sample, { status: 'pending' }).length, 1);
    assert.equal(filterFeedbackItems(sample, { category: 'technical_issue' }).length, 1);
    assert.equal(filterFeedbackItems(sample, { rating: 5, status: 'reviewed' }).length, 0);
    assert.equal(filterFeedbackItems(sample, { status: 'all', category: 'all', rating: 'all' }).length, 2);
  });

  it('validateForgotPasswordForm rejects invalid email and accepts valid email', () => {
    const bad = validateForgotPasswordForm('bad-email');
    assert.equal(bad.email, 'validation.emailInvalid');
    const ok = validateForgotPasswordForm('donor@sadaqati.dz');
    assert.equal(Object.keys(ok).length, 0);
  });

  it('validatePasswordResetForm and getPasswordStrength enforce strong matching passwords', () => {
    assert.equal(getPasswordStrength('').level, 'empty');
    assert.equal(getPasswordStrength('12345678').level, 'weak');
    assert.equal(getPasswordStrength('solidarity1').level, 'fair');
    assert.equal(getPasswordStrength('Sadaqati!2026').level, 'strong');

    const tooShort = validatePasswordResetForm('Ab1!', 'Ab1!');
    assert.equal(tooShort.password, 'validation.passwordMin');

    const weakOnlyDigits = validatePasswordResetForm('12345678', '12345678');
    assert.equal(weakOnlyDigits.password, 'validation.passwordStrength');

    const mismatch = validatePasswordResetForm('StrongPass1', 'StrongPass2');
    assert.equal(mismatch.confirmPassword, 'validation.passwordMismatch');

    const valid = validatePasswordResetForm('Sadaqati!2026', 'Sadaqati!2026');
    assert.equal(Object.keys(valid).length, 0);
  });

  it('validateAssistanceRequest enforces country and city when supplied while keeping backward compatibility', () => {
    const missingCity = validateAssistanceRequest({
      applicantFullName: 'Karim Mansouri',
      category: 'medical',
      country: 'Algeria',
      wilaya: 'Algiers',
      city: ' ',
      requestedAmountDzd: 50000,
      householdSize: 4,
      situationSummary: 'Urgent post-surgery medical follow-up expenses needed for family.',
      privateContactEmail: 'karim@example.org',
      privateContactPhone: '+213550123456',
      payoutMethod: 'ccp',
      payoutAccountHolder: 'Karim Mansouri',
      payoutAccountNumber: '00799999001234567890',
    });
    assert.equal(missingCity.city, 'validation.cityRequired');

    const internationalOk = validateAssistanceRequest({
      applicantFullName: 'Youssef Khalil',
      category: 'food_relief',
      country: 'Palestine',
      wilaya: 'Gaza',
      city: 'Khan Younis',
      requestedAmountDzd: 80000,
      householdSize: 5,
      situationSummary: 'Emergency household nutrition parcel support for five dependents.',
      privateContactEmail: 'youssef@example.org',
      privateContactPhone: '+213550987654',
      payoutMethod: 'bank_rib',
      payoutAccountHolder: 'Youssef Khalil',
      payoutAccountNumber: '00100605030001234567',
    });
    assert.equal(Object.keys(internationalOk).length, 0);

    const legacyOmittedCityOk = validateAssistanceRequest({
      applicantFullName: 'Amina Haddad',
      category: 'education',
      wilaya: 'Oran',
      requestedAmountDzd: 25000,
      householdSize: 2,
      situationSummary: 'School supplies and winter uniforms for two orphans in Oran.',
      privateContactEmail: 'amina@example.org',
      privateContactPhone: '+213661234567',
      payoutMethod: 'ccp',
      payoutAccountHolder: 'Amina Haddad',
      payoutAccountNumber: '00799999001234567890',
    });
    assert.equal(Object.keys(legacyOmittedCityOk).length, 0);
  });

  it('formatAssistanceLocation combines country, wilaya, and city cleanly', () => {
    assert.equal(
      formatAssistanceLocation({ country: 'Algeria', wilaya: 'Algiers', city: 'Bab El Oued' }),
      'Algiers — Bab El Oued'
    );
    assert.equal(
      formatAssistanceLocation({ country: 'Palestine', wilaya: 'Gaza', city: 'Rafah' }),
      'Palestine — Rafah'
    );
    assert.equal(formatAssistanceLocation({ country: 'Algeria', wilaya: 'Blida' }), 'Blida');
  });

  it('validateUploadFileMeta enforces MIME types and 2 MB size cap', () => {
    assert.equal(
      validateUploadFileMeta({ mimeType: 'image/png', sizeBytes: 1024, scope: 'public_image' }),
      null
    );
    assert.equal(
      validateUploadFileMeta({ mimeType: 'application/pdf', sizeBytes: 512_000, scope: 'private_doc' }),
      null
    );
    assert.equal(
      validateUploadFileMeta({ mimeType: 'application/pdf', sizeBytes: 512_000, scope: 'public_image' }),
      'validation.fileInvalidType'
    );
    assert.equal(
      validateUploadFileMeta({ mimeType: 'text/html', sizeBytes: 1024, scope: 'private_doc' }),
      'validation.fileInvalidType'
    );
    assert.equal(
      validateUploadFileMeta({ mimeType: 'image/jpeg', sizeBytes: 0, scope: 'private_doc' }),
      'validation.fileTooLarge'
    );
    assert.equal(
      validateUploadFileMeta({
        mimeType: 'application/pdf',
        sizeBytes: MAX_UPLOAD_SIZE_BYTES + 1,
        scope: 'private_doc',
      }),
      'validation.fileTooLarge'
    );
  });
});
