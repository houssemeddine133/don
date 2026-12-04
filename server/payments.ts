import crypto from 'node:crypto';
import {
  DEMO_PAYMENT_NOTICE,
  getFictionalCibProfile,
  type FictionalCibTestProfile,
} from '../src/lib/demo-cib.ts';
import type {
  PaymentGatewayStatus,
  PaymentMethod,
  PaymentMode,
  PledgeStatus,
} from '../src/types/database.ts';

export interface PaymentIntentRequest {
  method: PaymentMethod;
  amountDzd: number;
  caseCode: string;
  demoProfileId?: string;
}

export interface PaymentIntentResult {
  paymentStatus: PledgeStatus;
  paymentMode: PaymentMode;
  isDemo: boolean;
  gatewayReference: string | null;
  gatewayConfigured: boolean;
  providerMessage: string;
  demoNotice?: string;
  fictionalCardSummary?: FictionalCibTestProfile;
}

export interface PaymentGatewayAdapter {
  readonly method: PaymentMethod;
  getStatus(): PaymentGatewayStatus;
  createPaymentIntent(input: PaymentIntentRequest): PaymentIntentResult;
}

/**
 * Resolves whether SATIM/CIB uses Demo Payment Mode or Official Live SATIM Mode.
 * - Defaults to Demo Mode when SATIM merchant credentials are absent or PAYMENT_MODE=demo.
 * - Switches cleanly to Official SATIM Mode when PAYMENT_MODE=live and credentials are set.
 */
export function isSatimLiveEnabled(): boolean {
  const explicitMode = process.env.PAYMENT_MODE?.trim().toLowerCase();
  const hasSatimCredentials = Boolean(
    process.env.SATIM_CIB_MERCHANT_ID?.trim() && process.env.SATIM_CIB_SECRET?.trim()
  );
  if (explicitMode === 'demo') return false;
  return explicitMode === 'live' && hasSatimCredentials;
}

class SolidarityLedgerAdapter implements PaymentGatewayAdapter {
  readonly method: PaymentMethod = 'pledge_intent';

  getStatus(): PaymentGatewayStatus {
    return {
      method: this.method,
      configured: true,
      providerName: 'Sadaqati Solidarity Ledger',
      mode: 'ledger_pledge',
    };
  }

  createPaymentIntent(input: PaymentIntentRequest): PaymentIntentResult {
    const safeAmount = Math.round(input.amountDzd);
    const ref = `LEDGER-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    return {
      paymentStatus: 'recorded',
      paymentMode: 'pledge',
      isDemo: false,
      gatewayReference: ref,
      gatewayConfigured: true,
      providerMessage: `Direct solidarity pledge recorded for ${input.caseCode} (${safeAmount} DZD).`,
    };
  }
}

/**
 * Simulated SATIM CIB Adapter for university demonstrations (no merchant ID or secret keys required).
 */
class DemoSatimCibAdapter implements PaymentGatewayAdapter {
  readonly method: PaymentMethod = 'cib';

  getStatus(): PaymentGatewayStatus {
    return {
      method: this.method,
      configured: true,
      providerName: 'SATIM CIB (Mode Démo Universitaire)',
      mode: 'demo_mode',
      demoNotice: DEMO_PAYMENT_NOTICE,
    };
  }

  createPaymentIntent(input: PaymentIntentRequest): PaymentIntentResult {
    const safeAmount = Math.round(input.amountDzd);
    const profile = getFictionalCibProfile(input.demoProfileId);
    const ref = `CIB-DEMO-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    return {
      paymentStatus: 'recorded',
      paymentMode: 'demo',
      isDemo: true,
      gatewayReference: ref,
      gatewayConfigured: true,
      demoNotice: DEMO_PAYMENT_NOTICE,
      fictionalCardSummary: profile,
      providerMessage: `${DEMO_PAYMENT_NOTICE} — Don simulé CIB (${safeAmount} DZD) enregistré pour ${input.caseCode} (${ref} · ${profile.maskedCard}).`,
    };
  }
}

/**
 * Modular Official SATIM CIB Adapter slot.
 * Ready to integrate with SATIM register.do / confirmOrder.do once merchant keys are configured.
 */
class OfficialSatimCibAdapter implements PaymentGatewayAdapter {
  readonly method: PaymentMethod = 'cib';

  getStatus(): PaymentGatewayStatus {
    return {
      method: this.method,
      configured: true,
      providerName: 'SATIM CIB (Official Gateway)',
      mode: 'live_ready',
    };
  }

  createPaymentIntent(input: PaymentIntentRequest): PaymentIntentResult {
    const safeAmount = Math.round(input.amountDzd);
    const ref = `CIB-SATIM-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    return {
      paymentStatus: 'pending_gateway',
      paymentMode: 'live',
      isDemo: false,
      gatewayReference: ref,
      gatewayConfigured: true,
      providerMessage: `Official SATIM CIB session ${ref} initialized for ${safeAmount} DZD; awaiting SATIM gateway callback.`,
    };
  }
}

class ConfiguredOrDemoExternalAdapter implements PaymentGatewayAdapter {
  readonly method: PaymentMethod;
  private readonly providerName: string;
  private readonly refPrefix: string;
  private readonly envKeyNames: string[];

  constructor(options: {
    method: PaymentMethod;
    providerName: string;
    refPrefix: string;
    envKeyNames: string[];
  }) {
    this.method = options.method;
    this.providerName = options.providerName;
    this.refPrefix = options.refPrefix;
    this.envKeyNames = options.envKeyNames;
  }

  private hasCredentials(): boolean {
    return this.envKeyNames.every((k) => Boolean(process.env[k]?.trim()));
  }

  getStatus(): PaymentGatewayStatus {
    const explicitDemo = process.env.PAYMENT_MODE?.trim().toLowerCase() === 'demo';
    const liveReady = !explicitDemo && this.hasCredentials();
    if (liveReady) {
      return {
        method: this.method,
        configured: true,
        providerName: this.providerName,
        mode: 'live_ready',
      };
    }

    return {
      method: this.method,
      configured: true,
      providerName: `${this.providerName} (Mode Démo)`,
      mode: 'demo_mode',
      demoNotice: DEMO_PAYMENT_NOTICE,
    };
  }

  createPaymentIntent(input: PaymentIntentRequest): PaymentIntentResult {
    const status = this.getStatus();
    const safeAmount = Math.round(input.amountDzd);
    const ref = `${this.refPrefix}-${status.mode === 'demo_mode' ? 'DEMO-' : ''}${crypto
      .randomBytes(4)
      .toString('hex')
      .toUpperCase()}`;

    if (status.mode === 'demo_mode') {
      return {
        paymentStatus: 'recorded',
        paymentMode: 'demo',
        isDemo: true,
        gatewayReference: ref,
        gatewayConfigured: true,
        demoNotice: DEMO_PAYMENT_NOTICE,
        providerMessage: `${DEMO_PAYMENT_NOTICE} — Don simulé ${this.providerName} (${safeAmount} DZD) enregistré pour ${input.caseCode} (${ref}).`,
      };
    }

    return {
      paymentStatus: 'pending_gateway',
      paymentMode: 'live',
      isDemo: false,
      gatewayReference: ref,
      gatewayConfigured: true,
      providerMessage: `${this.providerName} session ${ref} initialized for ${safeAmount} DZD; awaiting gateway callback.`,
    };
  }
}

export function getPaymentGatewayAdapter(method: PaymentMethod): PaymentGatewayAdapter {
  if (method === 'pledge_intent') {
    return new SolidarityLedgerAdapter();
  }
  if (method === 'cib') {
    return isSatimLiveEnabled() ? new OfficialSatimCibAdapter() : new DemoSatimCibAdapter();
  }
  if (method === 'edahabia') {
    return new ConfiguredOrDemoExternalAdapter({
      method: 'edahabia',
      providerName: 'Algérie Poste BaridiMob / Edahabia',
      refPrefix: 'EDH-POSTE',
      envKeyNames: ['EDAHABIA_API_KEY'],
    });
  }
  return new ConfiguredOrDemoExternalAdapter({
    method: 'international_card',
    providerName: 'International Visa / Mastercard',
    refPrefix: 'INTL-CARD',
    envKeyNames: ['STRIPE_SECRET_KEY'],
  });
}

export function getPaymentGatewayStatuses(): PaymentGatewayStatus[] {
  const methods: PaymentMethod[] = ['cib', 'pledge_intent', 'edahabia', 'international_card'];
  return methods.map((m) => getPaymentGatewayAdapter(m).getStatus());
}

/**
 * Prepares a donation payment via the active modular gateway adapter.
 * In Demo Payment Mode (default without SATIM merchant credentials), simulates the
 * transaction cleanly with fictional data and never requests or stores real card details.
 */
export function prepareDonationPayment(
  method: PaymentMethod,
  amountDzd: number,
  caseCode: string,
  demoProfileId?: string
): PaymentIntentResult {
  const adapter = getPaymentGatewayAdapter(method);
  return adapter.createPaymentIntent({
    method,
    amountDzd,
    caseCode,
    demoProfileId,
  });
}
