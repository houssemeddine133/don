import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  generateAnonymizedCaseCode,
  runPreliminaryCampaignChecks,
  validateAssistanceRequest,
  validateCampaignInput,
  validateLoginForm,
  validateRegistrationForm,
} from './validation';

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

  it('validateAssistanceRequest rejects missing summary and invalid amount', () => {
    const errors = validateAssistanceRequest({
      category: 'medical',
      wilaya: 'Oran',
      requestedAmountDzd: 100,
      householdSize: 3,
      situationSummary: 'Too short',
      privateContactEmail: 'user@example.org',
      privateContactPhone: '+213550123456',
    });
    assert.equal(errors.requestedAmountDzd, 'validation.amountRange');
    assert.equal(errors.situationSummary, 'validation.summaryMin');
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

  it('generateAnonymizedCaseCode formats padded anonymized code across new categories', () => {
    assert.equal(generateAnonymizedCaseCode('medical', 1), 'ALG-MED-001');
    assert.equal(generateAnonymizedCaseCode('emergency', 6), 'ALG-EMG-006');
    assert.equal(generateAnonymizedCaseCode('mosque_community', 12), 'ALG-MSQ-012');
  });
});
