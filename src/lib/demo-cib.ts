export const DEMO_PAYMENT_NOTICE = 'Simulation de paiement – Aucun prélèvement réel';

export interface FictionalCibTestProfile {
  id: string;
  label: string;
  bankName: string;
  maskedCard: string;
  holderName: string;
  expiryDisplay: string;
}

/**
 * Strictly fictional test presets for the university demonstration CIB simulator.
 * Never represents, requests, or stores real bank card numbers, CVV, or PINs.
 */
export const FICTIONAL_CIB_TEST_PROFILES: readonly FictionalCibTestProfile[] = [
  {
    id: 'bna-demo',
    label: 'BNA · Carte Test #01',
    bankName: "Banque Nationale d'Algérie (Sandbox)",
    maskedCard: '6280 •••• •••• 0004',
    holderName: 'ETUDIANT DEMO (TEST)',
    expiryDisplay: '12/29 (FICTIF)',
  },
  {
    id: 'cpa-demo',
    label: 'CPA · Carte Test #02',
    bankName: "Crédit Populaire d'Algérie (Sandbox)",
    maskedCard: '6280 •••• •••• 0008',
    holderName: 'DONATEUR SOLIDAIRE (TEST)',
    expiryDisplay: '08/30 (FICTIF)',
  },
  {
    id: 'badr-demo',
    label: 'BADR · Carte Test #03',
    bankName: 'BADR Banque (Sandbox)',
    maskedCard: '6280 •••• •••• 0012',
    holderName: 'TEST UNIVERSITAIRE SADAQATI',
    expiryDisplay: '04/31 (FICTIF)',
  },
];

export function getFictionalCibProfile(profileId?: string): FictionalCibTestProfile {
  return (
    FICTIONAL_CIB_TEST_PROFILES.find((p) => p.id === profileId) || FICTIONAL_CIB_TEST_PROFILES[0]
  );
}
