export type Locale = 'en' | 'fr' | 'ar';

export type UserRole = 'donor' | 'beneficiary' | 'organizer' | 'admin';

export type AccountStatus = 'active' | 'pending_approval' | 'suspended';

export type CaseCategory =
  | 'medical'
  | 'orphan_care'
  | 'poor_families'
  | 'food_relief'
  | 'education'
  | 'emergency'
  | 'mosque_community'
  | 'general_sadaqah';

export type CaseStatus =
  | 'draft'
  | 'pending_review'
  | 'verified'
  | 'funded'
  | 'closed'
  | 'rejected';

export type CampaignUrgency = 'normal' | 'urgent' | 'emergency';

export type DonationTypeFilter = 'zakat' | 'sadaqah' | 'both';

export type PledgeKind = 'zakat' | 'sadaqah';

export type PaymentMethod = 'cib' | 'edahabia' | 'international_card' | 'pledge_intent';

export type PledgeStatus =
  | 'recorded'
  | 'pending_gateway'
  | 'verified_settlement'
  | 'cancelled';

export interface UserProfile {
  id: string;
  email: string;
  role: UserRole;
  fullName: string;
  wilaya: string | null;
  country: string;
  phone?: string | null;
  bio?: string | null;
  preferredLocale: Locale;
  organizerApproved: boolean;
  accountStatus: AccountStatus;
  createdAt: string;
}

export interface CampaignDocumentMeta {
  id: string;
  label: string;
  filename: string;
  mimeType: string;
  uploadedAt: string;
}

export interface CampaignUpdateRecord {
  id: string;
  campaignId: string;
  title: string;
  body: string;
  amountSpentDzd: number;
  documentName: string | null;
  createdAt: string;
}

export interface PublicBeneficiaryCase {
  id: string;
  publicCode: string;
  organizerId: string | null;
  organizerName?: string;
  category: CaseCategory;
  country: string;
  wilaya: string;
  urgency: CampaignUrgency;
  donationType: DonationTypeFilter;
  title: Record<Locale, string>;
  summary: Record<Locale, string>;
  targetAmountDzd: number;
  pledgedAmountDzd: number;
  householdDependents: number;
  beneficiariesHelped: number;
  status: CaseStatus;
  isFeatured: boolean;
  autoCheckScore: number;
  verificationNotes: string | null;
  documentCount: number;
  imageUrl: string;
  verifiedAt: string;
  createdAt?: string;
  updates?: CampaignUpdateRecord[];
}

export interface AssistanceRequestInput {
  category: CaseCategory;
  wilaya: string;
  requestedAmountDzd: number;
  householdSize: number;
  situationSummary: string;
  privateContactEmail: string;
  privateContactPhone: string;
  documentFilename?: string | null;
}

export interface AssistanceRequestRecord {
  id: string;
  referenceTicket: string;
  beneficiaryUserId: string | null;
  category: CaseCategory;
  wilaya: string;
  requestedAmountDzd: number;
  householdSize: number;
  situationSummary: string;
  documentFilename?: string | null;
  status: CaseStatus;
  createdAt: string;
}

export type PaymentMode = 'demo' | 'live' | 'pledge';

export interface DonationPledgeRecord {
  id: string;
  receiptNumber: string;
  donorId: string;
  donorDisplayName: string;
  isAnonymous: boolean;
  caseId: string;
  caseCode: string;
  amountDzd: number;
  pledgeKind: PledgeKind;
  paymentMethod: PaymentMethod;
  status: PledgeStatus;
  gatewayReference: string | null;
  isDemo?: boolean;
  paymentMode?: PaymentMode;
  emailConfirmationSent: boolean;
  message: string | null;
  createdAt: string;
}

export interface FraudReportRecord {
  id: string;
  campaignId: string;
  caseCode: string;
  reporterEmail: string;
  reason: string;
  details: string;
  status: 'open' | 'investigating' | 'resolved' | 'dismissed';
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  title: string;
  body: string;
  kind: 'donation' | 'verification' | 'alert' | 'system';
  isRead: boolean;
  createdAt: string;
}

export interface SupportMessageRecord {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: 'open' | 'replied';
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorEmail: string;
  action: string;
  entityType: string;
  summary: string;
  createdAt: string;
}

export interface PlatformImpactStats {
  totalCollectedDzd: number;
  totalDistributedDzd: number;
  verifiedCampaignsCount: number;
  completedCampaignsCount: number;
  beneficiariesHelpedCount: number;
  totalDonorsCount: number;
}

export interface PaymentGatewayStatus {
  method: PaymentMethod;
  configured: boolean;
  providerName: string;
  mode: 'demo_mode' | 'live_ready' | 'configuration_required' | 'ledger_pledge';
  demoNotice?: string;
}
