import type {
  AssistanceRequestInput,
  CampaignUrgency,
  CaseCategory,
  DonationTypeFilter,
  FeedbackCategory,
  FeedbackInput,
  FeedbackRecord,
  FeedbackStatus,
  Locale,
  PaymentMethod,
  PayoutMethod,
  TransferStatus,
  UserRole,
} from '../types/database';

export const SUPPORTED_COUNTRIES: readonly string[] = [
  'Algeria',
  'Palestine',
  'International',
];

export const ALGERIA_WILAYAS: readonly string[] = [
  'Algiers',
  'Oran',
  'Constantine',
  'Annaba',
  'Blida',
  'Batna',
  'Setif',
  'Tizi Ouzou',
  'Bejaia',
  'Tlemcen',
  'Biskra',
  'Ghardaia',
  'Ouargla',
  'Tamanrasset',
  'Tipaza',
  'Boumerdes',
  'Skikda',
  'Mostaganem',
];

export const ALLOWED_CATEGORIES: readonly CaseCategory[] = [
  'medical',
  'orphan_care',
  'poor_families',
  'food_relief',
  'education',
  'housing',
  'emergency',
  'mosque_community',
  'general_sadaqah',
];

export const ALLOWED_URGENCIES: readonly CampaignUrgency[] = [
  'normal',
  'urgent',
  'emergency',
];

export const ALLOWED_DONATION_TYPES: readonly DonationTypeFilter[] = [
  'zakat',
  'sadaqah',
  'both',
];

export const ALLOWED_PAYMENT_METHODS: readonly PaymentMethod[] = [
  'pledge_intent',
  'cib',
  'edahabia',
  'international_card',
];

export const ALLOWED_PAYOUT_METHODS: readonly PayoutMethod[] = [
  'ccp',
  'bank_rib',
];

export const ALLOWED_TRANSFER_STATUSES: readonly TransferStatus[] = [
  'pending',
  'processing',
  'completed',
  'failed',
];

export const ALLOWED_FEEDBACK_CATEGORIES: readonly FeedbackCategory[] = [
  'suggestion',
  'technical_issue',
  'design',
  'ux',
];

export const ALLOWED_FEEDBACK_STATUSES: readonly FeedbackStatus[] = [
  'pending',
  'reviewed',
];

export const FEEDBACK_NAME_MAX_LENGTH = 80;
export const FEEDBACK_MESSAGE_MIN_LENGTH = 5;
export const FEEDBACK_MESSAGE_MAX_LENGTH = 1000;

export const MAX_UPLOAD_SIZE_BYTES = 2 * 1024 * 1024;
export const ALLOWED_IMAGE_UPLOAD_MIME_TYPES: readonly string[] = [
  'image/jpeg',
  'image/png',
  'image/webp',
];
export const ALLOWED_DOC_UPLOAD_MIME_TYPES: readonly string[] = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
];

export const DEMO_TRANSFER_NOTICE =
  'DEMO MODE — Simulated Transfer (No real bank/CCP disbursement executed)';

export function validateUploadFileMeta(input: {
  mimeType: string;
  sizeBytes: number;
  scope?: 'public_image' | 'private_doc';
}): string | null {
  const allowed =
    input.scope === 'public_image'
      ? ALLOWED_IMAGE_UPLOAD_MIME_TYPES
      : ALLOWED_DOC_UPLOAD_MIME_TYPES;
  if (!allowed.includes(input.mimeType)) {
    return 'validation.fileInvalidType';
  }
  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0 || input.sizeBytes > MAX_UPLOAD_SIZE_BYTES) {
    return 'validation.fileTooLarge';
  }
  return null;
}

export function formatAssistanceLocation(input: {
  country?: string;
  wilaya?: string;
  city?: string;
}): string {
  const country = (input.country || 'Algeria').trim();
  const wilaya = (input.wilaya || '').trim();
  const city = (input.city || '').trim();
  if (country && country !== 'Algeria') {
    if (city) return `${country} — ${city}`.slice(0, 120);
    return (wilaya || country).slice(0, 120);
  }
  if (city) {
    return `${wilaya || 'Algeria'} — ${city}`.slice(0, 120);
  }
  return (wilaya || 'Algiers').slice(0, 120);
}

export interface ValidationErrors {
  [field: string]: string;
}

export function isValidEmail(email: string): boolean {
  const trimmed = email.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export function isValidPhone(phone: string): boolean {
  const digits = phone.replace(/[\s\-().+]/g, '');
  return digits.length >= 9 && digits.length <= 15 && /^\d+$/.test(digits);
}

export function isValidCcpOrRib(method: PayoutMethod, rawAccountNumber: string): boolean {
  const compact = rawAccountNumber.replace(/[\s-]/g, '').trim();
  if (method === 'ccp') {
    // Supports standard 10-12 digit CCP/clé or 20-digit Algérie Poste RIP (00799999...)
    return /^\d{10,20}$/.test(compact);
  }
  if (method === 'bank_rib') {
    // Supports Algerian 20-digit RIB or international IBAN up to 28 alphanumeric chars
    return /^[A-Za-z0-9]{16,28}$/.test(compact);
  }
  return false;
}

export function maskAccountNumber(rawAccountNumber?: string | null): string {
  if (!rawAccountNumber) return '';
  const compact = rawAccountNumber.replace(/[\s-]/g, '').trim();
  if (compact.length <= 4) return '••••';
  return `•••• ${compact.slice(-4)}`;
}

export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${formulaSafe.replace(/"/g, '""')}"`;
}

export function validateLoginForm(email: string, password: string): ValidationErrors {
  const errors: ValidationErrors = {};
  if (!isValidEmail(email)) {
    errors.email = 'validation.emailInvalid';
  }
  if (!password || password.length < 8) {
    errors.password = 'validation.passwordMin';
  }
  return errors;
}

export interface PasswordStrengthResult {
  level: 'empty' | 'weak' | 'fair' | 'strong';
  hasMinLength: boolean;
  hasLetter: boolean;
  hasNumber: boolean;
  hasMixedOrSymbol: boolean;
}

export function getPasswordStrength(password: string): PasswordStrengthResult {
  if (!password) {
    return {
      level: 'empty',
      hasMinLength: false,
      hasLetter: false,
      hasNumber: false,
      hasMixedOrSymbol: false,
    };
  }
  const hasMinLength = password.length >= 8;
  const hasLetter = /[A-Za-z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasMixedOrSymbol =
    (/[a-z]/.test(password) && /[A-Z]/.test(password)) || /[^A-Za-z0-9]/.test(password);

  if (hasMinLength && hasLetter && hasNumber && hasMixedOrSymbol && password.length >= 10) {
    return { level: 'strong', hasMinLength, hasLetter, hasNumber, hasMixedOrSymbol };
  }
  if (hasMinLength && hasLetter && hasNumber) {
    return { level: 'fair', hasMinLength, hasLetter, hasNumber, hasMixedOrSymbol };
  }
  return { level: 'weak', hasMinLength, hasLetter, hasNumber, hasMixedOrSymbol };
}

export function validateForgotPasswordForm(email: string): ValidationErrors {
  const errors: ValidationErrors = {};
  if (!isValidEmail(email)) {
    errors.email = 'validation.emailInvalid';
  }
  return errors;
}

export function validatePasswordResetForm(
  password: string,
  confirmPassword: string
): ValidationErrors {
  const errors: ValidationErrors = {};
  const strength = getPasswordStrength(password);

  if (!strength.hasMinLength) {
    errors.password = 'validation.passwordMin';
  } else if (!strength.hasLetter || !strength.hasNumber) {
    errors.password = 'validation.passwordStrength';
  }

  if (!confirmPassword || password !== confirmPassword) {
    errors.confirmPassword = 'validation.passwordMismatch';
  }

  return errors;
}

export function validateRegistrationForm(input: {
  fullName: string;
  email: string;
  password: string;
  role: UserRole;
  wilaya: string;
  country?: string;
  preferredLocale: Locale;
  acceptedPrivacy: boolean;
}): ValidationErrors {
  const errors: ValidationErrors = {};

  if (!input.fullName || input.fullName.trim().length < 2) {
    errors.fullName = 'validation.fullNameRequired';
  }
  if (!isValidEmail(input.email)) {
    errors.email = 'validation.emailInvalid';
  }
  if (!input.password || input.password.length < 8) {
    errors.password = 'validation.passwordMin';
  }
  if (input.role !== 'donor' && input.role !== 'beneficiary' && input.role !== 'organizer') {
    errors.role = 'validation.roleInvalid';
  }
  if (!input.wilaya || (input.country === 'Algeria' && !ALGERIA_WILAYAS.includes(input.wilaya))) {
    errors.wilaya = 'validation.wilayaRequired';
  }
  if (!input.acceptedPrivacy) {
    errors.acceptedPrivacy = 'validation.privacyRequired';
  }

  return errors;
}

export function validateAssistanceRequest(input: AssistanceRequestInput): ValidationErrors {
  const errors: ValidationErrors = {};

  if (input.applicantFullName !== undefined && input.applicantFullName.trim().length < 2) {
    errors.applicantFullName = 'validation.fullNameRequired';
  }
  if (!ALLOWED_CATEGORIES.includes(input.category)) {
    errors.category = 'validation.categoryRequired';
  }
  const country = (input.country || 'Algeria').trim();
  if (input.country !== undefined && !SUPPORTED_COUNTRIES.includes(country)) {
    errors.country = 'validation.countryRequired';
  }
  if (country === 'Algeria') {
    if (!input.wilaya || !ALGERIA_WILAYAS.includes(input.wilaya)) {
      errors.wilaya = 'validation.wilayaRequired';
    }
  } else if (!input.wilaya || input.wilaya.trim().length < 2) {
    if (!input.city || input.city.trim().length < 2) {
      errors.wilaya = 'validation.wilayaRequired';
    }
  }
  if (input.city !== undefined && input.city.trim().length < 2) {
    errors.city = 'validation.cityRequired';
  }
  if (
    !Number.isFinite(input.requestedAmountDzd) ||
    input.requestedAmountDzd < 5000 ||
    input.requestedAmountDzd > 10000000
  ) {
    errors.requestedAmountDzd = 'validation.amountRange';
  }
  if (!Number.isInteger(input.householdSize) || input.householdSize < 1 || input.householdSize > 50) {
    errors.householdSize = 'validation.householdSize';
  }
  if (!input.situationSummary || input.situationSummary.trim().length < 20) {
    errors.situationSummary = 'validation.summaryMin';
  }
  if (!isValidEmail(input.privateContactEmail)) {
    errors.privateContactEmail = 'validation.emailInvalid';
  }
  if (!isValidPhone(input.privateContactPhone)) {
    errors.privateContactPhone = 'validation.phoneInvalid';
  }

  const hasPayoutFields =
    input.payoutMethod !== undefined ||
    (input.payoutAccountNumber !== undefined && input.payoutAccountNumber.trim().length > 0);
  if (hasPayoutFields) {
    const method = input.payoutMethod || 'ccp';
    if (!ALLOWED_PAYOUT_METHODS.includes(method)) {
      errors.payoutMethod = 'validation.payoutMethodInvalid';
    }
    if (!input.payoutAccountHolder || input.payoutAccountHolder.trim().length < 2) {
      errors.payoutAccountHolder = 'validation.payoutHolderRequired';
    }
    if (!isValidCcpOrRib(method, input.payoutAccountNumber || '')) {
      errors.payoutAccountNumber = 'validation.payoutAccountInvalid';
    }
  }

  return errors;
}

export function validateBeneficiaryTransferInput(input: {
  amountDzd: number;
  payoutMethod: PayoutMethod;
  destinationAccountNumber?: string | null;
  beneficiaryDisplayLabel: string;
}): ValidationErrors {
  const errors: ValidationErrors = {};
  if (!Number.isFinite(input.amountDzd) || input.amountDzd < 500 || input.amountDzd > 50000000) {
    errors.amountDzd = 'validation.transferAmountRange';
  }
  if (!ALLOWED_PAYOUT_METHODS.includes(input.payoutMethod)) {
    errors.payoutMethod = 'validation.payoutMethodInvalid';
  }
  if (!input.beneficiaryDisplayLabel || input.beneficiaryDisplayLabel.trim().length < 2) {
    errors.beneficiaryDisplayLabel = 'validation.fullNameRequired';
  }
  if (
    input.destinationAccountNumber &&
    !isValidCcpOrRib(input.payoutMethod, input.destinationAccountNumber)
  ) {
    errors.destinationAccountNumber = 'validation.payoutAccountInvalid';
  }
  return errors;
}

export function validateCampaignInput(input: {
  title: string;
  summary: string;
  category: CaseCategory;
  country: string;
  wilaya: string;
  urgency: CampaignUrgency;
  donationType: DonationTypeFilter;
  targetAmountDzd: number;
  beneficiariesHelped: number;
}): ValidationErrors {
  const errors: ValidationErrors = {};

  if (!input.title || input.title.trim().length < 5) {
    errors.title = 'validation.campaignTitleRequired';
  }
  if (!input.summary || input.summary.trim().length < 20) {
    errors.summary = 'validation.summaryMin';
  }
  if (!ALLOWED_CATEGORIES.includes(input.category)) {
    errors.category = 'validation.categoryRequired';
  }
  if (!input.country || !SUPPORTED_COUNTRIES.includes(input.country)) {
    errors.country = 'validation.countryRequired';
  }
  if (!input.wilaya || input.wilaya.trim().length < 2) {
    errors.wilaya = 'validation.wilayaRequired';
  }
  if (!ALLOWED_URGENCIES.includes(input.urgency)) {
    errors.urgency = 'validation.urgencyRequired';
  }
  if (!ALLOWED_DONATION_TYPES.includes(input.donationType)) {
    errors.donationType = 'validation.donationTypeRequired';
  }
  if (
    !Number.isFinite(input.targetAmountDzd) ||
    input.targetAmountDzd < 10000 ||
    input.targetAmountDzd > 50000000
  ) {
    errors.targetAmountDzd = 'validation.campaignTargetRange';
  }
  if (!Number.isInteger(input.beneficiariesHelped) || input.beneficiariesHelped < 1 || input.beneficiariesHelped > 10000) {
    errors.beneficiariesHelped = 'validation.beneficiariesCount';
  }

  return errors;
}

export function runPreliminaryCampaignChecks(input: {
  title: string;
  summary: string;
  targetAmountDzd: number;
  documentCount: number;
  organizerApproved: boolean;
}): { score: number; passed: boolean; flags: string[] } {
  let score = 0;
  const flags: string[] = [];

  if (input.title.trim().length >= 8) score += 20;
  else flags.push('Title too brief for verification clarity');

  if (input.summary.trim().length >= 40) score += 25;
  else flags.push('Detailed humanitarian summary recommended');

  if (input.targetAmountDzd >= 10000 && input.targetAmountDzd <= 15000000) score += 20;
  else flags.push('High target requires senior financial review');

  if (input.documentCount >= 1) score += 20;
  else flags.push('Supporting documentation pending upload');

  if (input.organizerApproved) score += 15;
  else flags.push('Organizer identity awaiting admin approval');

  return {
    score,
    passed: score >= 60,
    flags,
  };
}

export function generateAnonymizedCaseCode(category: CaseCategory, sequenceNumber: number): string {
  const prefixMap: Record<CaseCategory, string> = {
    medical: 'MED',
    orphan_care: 'ORP',
    poor_families: 'FAM',
    food_relief: 'FOD',
    education: 'EDU',
    housing: 'HSG',
    emergency: 'EMG',
    mosque_community: 'MSQ',
    general_sadaqah: 'SDQ',
  };
  const padded = String(Math.max(1, sequenceNumber)).padStart(3, '0');
  return `ALG-${prefixMap[category]}-${padded}`;
}

export function sanitizeFeedbackText(raw: string, maxLength: number): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

export function validateFeedbackInput(input: FeedbackInput): ValidationErrors {
  const errors: ValidationErrors = {};

  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) {
    errors.rating = 'validation.feedbackRatingRange';
  }

  if (!ALLOWED_FEEDBACK_CATEGORIES.includes(input.category)) {
    errors.category = 'validation.feedbackCategoryInvalid';
  }

  const trimmedName = (input.name ?? '').trim();
  if (trimmedName.length > FEEDBACK_NAME_MAX_LENGTH) {
    errors.name = 'validation.feedbackNameMax';
  }

  const trimmedMessage = (input.message ?? '').trim();
  if (trimmedMessage.length < FEEDBACK_MESSAGE_MIN_LENGTH) {
    errors.message = 'validation.feedbackMessageMin';
  } else if (trimmedMessage.length > FEEDBACK_MESSAGE_MAX_LENGTH) {
    errors.message = 'validation.feedbackMessageMax';
  }

  return errors;
}

export function filterFeedbackItems(
  items: FeedbackRecord[],
  filters: {
    status?: 'all' | FeedbackStatus;
    category?: 'all' | FeedbackCategory;
    rating?: 'all' | number;
  }
): FeedbackRecord[] {
  return items.filter((item) => {
    if (filters.status && filters.status !== 'all' && item.status !== filters.status) {
      return false;
    }
    if (filters.category && filters.category !== 'all' && item.category !== filters.category) {
      return false;
    }
    if (
      filters.rating !== undefined &&
      filters.rating !== 'all' &&
      item.rating !== filters.rating
    ) {
      return false;
    }
    return true;
  });
}
