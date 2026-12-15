import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSimulatedAttestation,
  extractAttestationNumber,
  isSimulatedAttestationDocument,
} from './attestation';

test('isSimulatedAttestationDocument identifies seeded attestation files and labels', () => {
  assert.equal(isSimulatedAttestationDocument('alg-eld-010-attestation-1.pdf', 'Verification Attestation #1'), true);
  assert.equal(isSimulatedAttestationDocument('alg-eld-010-attestation-2.pdf'), true);
  assert.equal(isSimulatedAttestationDocument('custom-upload.pdf', 'Identity Proof'), false);
});

test('extractAttestationNumber parses sequence numbers cleanly', () => {
  assert.equal(extractAttestationNumber('alg-eld-010-attestation-2.pdf', 'Verification Attestation #2'), 2);
  assert.equal(extractAttestationNumber('alg-eld-010-attestation-3.pdf'), 3);
  assert.equal(extractAttestationNumber('custom.pdf', 'Attestation #4'), 4);
  assert.equal(extractAttestationNumber('unnumbered.pdf'), 1);
});

test('buildSimulatedAttestation builds distinct formal Attestation de Vérification records', () => {
  const campaign = {
    publicCode: 'ALG-ELD-010',
    title: {
      en: 'Elderly Home Medication Support',
      fr: 'Soutien médical à domicile pour aînés',
      ar: 'دعم الأدوية والرعاية المنزلية لكبار السن',
    },
    category: 'medical' as const,
    wilaya: 'Tizi Ouzou',
    country: 'Algeria',
    organizerName: 'Sadaqati Verification Committee',
    targetAmountDzd: 420000,
    beneficiariesHelped: 18,
    householdDependents: 18,
    autoCheckScore: 94,
    status: 'verified' as const,
    verificationNotes: 'Municipal social attestation verified.',
    verifiedAt: '2026-11-28',
  };

  const att1 = buildSimulatedAttestation(
    {
      filename: 'alg-eld-010-attestation-1.pdf',
      label: 'Verification Attestation #1',
      uploadedAt: '2026-11-28T09:05:00.000Z',
      campaign,
    },
    'fr'
  );
  const att2 = buildSimulatedAttestation(
    {
      filename: 'alg-eld-010-attestation-2.pdf',
      label: 'Verification Attestation #2',
      uploadedAt: '2026-11-28T09:05:00.000Z',
      campaign,
    },
    'fr'
  );

  assert.equal(att1.certificateTitle, 'ATTESTATION DE VÉRIFICATION');
  assert.equal(att1.attestationNumber, 1);
  assert.equal(att1.referenceCode, 'SIM-ATT-ALG-ELD-010-01');
  assert.equal(att1.formalRef, 'VER/ALG-ELD-010/2026-01');
  assert.equal(att2.attestationNumber, 2);
  assert.equal(att2.referenceCode, 'SIM-ATT-ALG-ELD-010-02');
  assert.equal(att2.formalRef, 'VER/ALG-ELD-010/2026-02');
  assert.notEqual(att1.verificationFingerprint, att2.verificationFingerprint);
  assert.notEqual(att1.documentKindTitle, att2.documentKindTitle);
  assert.notEqual(att1.statement, att2.statement);
  assert.equal(att1.integrityScore, 94);
  assert.equal(att1.checklist.length, 3);
});
