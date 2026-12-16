export type Locale = 'en' | 'fr' | 'ar';

export type AdminStaffRole = 'super_admin' | 'admin' | 'moderator';

export type UserRole = 'donor' | 'beneficiary' | 'organizer' | 'moderator' | 'admin' | 'super_admin';

export type AdminPermission =
  | 'manage_admins'
  | 'manage_platform_settings'
  | 'review_requests'
  | 'approve_reject_requests'
  | 'verify_documents'
  | 'manage_campaigns'
  | 'manage_beneficiaries'
  | 'manage_donations_transactions'
  | 'manage_users'
  | 'report_suspicious_activity'
  | 'manage_feedback'
  | 'view_statistics';

export type AccountStatus = 'active' | 'pending_approval' | 'suspended';

export type CaseCategory =
  | 'medical'
  | 'orphan_care'
  | 'poor_families'
  | 'food_relief'
  | 'education'
  | 'housing'
  | 'emergency'
  | 'mosque_community'
  | 'general_sadaqah';

export type CaseStatus =
  | 'draft'
  | 'pending_review'
  | 'approved'
  | 'verified'
  | 'fundraising'
  | 'goal_reached'
  | 'funded'
  | 'transfer_completed'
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

export type PayoutMethod = 'ccp' | 'bank_rib';

export type TransferStatus = 'pending' | 'processing' | 'completed' | 'failed';

export interface UserProfile {
  id: string;
  email: string;
  role: UserRole;
  adminPermissions?: AdminPermission[];
  isPlatformOwner?: boolean;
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

export interface AdminRoleRecord {
  id: string;
  userId: string | null;
  email: string;
  fullName: string;
  adminRole: AdminStaffRole;
  permissions: AdminPermission[];
  isActive: boolean;
  isPlatformOwner: boolean;
  invitedBy: string | null;
  addedAt: string;
  lastActivityAt: string | null;
}

export type AdminInvitationStatus = 'pending' | 'accepted' | 'revoked' | 'expired';

export interface AdminInvitationRecord {
  id: string;
  email: string;
  fullName: string;
  assignedRole: 'admin' | 'moderator';
  permissions: AdminPermission[];
  status: AdminInvitationStatus;
  invitedByEmail: string;
  expiresAt: string;
  acceptedAt: string | null;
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
  donorsCount: number;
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
  applicantFullName?: string;
  category: CaseCategory;
  country?: string;
  wilaya: string;
  city?: string;
  requestedAmountDzd: number;
  householdSize: number;
  situationSummary: string;
  privateContactEmail: string;
  privateContactPhone: string;
  payoutMethod?: PayoutMethod;
  payoutAccountHolder?: string;
  payoutAccountNumber?: string;
  payoutBankName?: string | null;
  documentFilename?: string | null;
}

export interface AssistanceRequestRecord {
  id: string;
  referenceTicket: string;
  beneficiaryUserId: string | null;
  applicantFullName?: string | null;
  category: CaseCategory;
  wilaya: string;
  requestedAmountDzd: number;
  householdSize: number;
  situationSummary: string;
  payoutMethod?: PayoutMethod | null;
  maskedPayoutAccount?: string | null;
  payoutBankName?: string | null;
  documentFilename?: string | null;
  linkedCaseId?: string | null;
  linkedCaseCode?: string | null;
  status: CaseStatus;
  createdAt: string;
}

export interface RecentApprovedRequestSummary {
  id: string;
  referenceTicket: string;
  category: CaseCategory;
  wilaya: string;
  requestedAmountDzd: number;
  status: CaseStatus;
  createdAt: string;
}

export interface BeneficiaryTransferRecord {
  id: string;
  referenceCode: string;
  requestId: string | null;
  campaignId: string | null;
  campaignCode: string | null;
  beneficiaryUserId: string | null;
  beneficiaryDisplayLabel: string;
  payoutMethod: PayoutMethod;
  maskedDestination: string;
  amountDzd: number;
  status: TransferStatus;
  isDemo: boolean;
  providerName: string;
  receiptReference: string;
  adminNotes: string | null;
  createdAt: string;
  completedAt: string | null;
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
  pendingRequestsCount?: number;
  approvedRequestsCount?: number;
  completedTransfersCount?: number;
}

export interface PaymentGatewayStatus {
  method: PaymentMethod;
  configured: boolean;
  providerName: string;
  mode: 'demo_mode' | 'live_ready' | 'configuration_required' | 'ledger_pledge';
  demoNotice?: string;
}

export type FeedbackCategory = 'suggestion' | 'technical_issue' | 'design' | 'ux';

export type FeedbackStatus = 'pending' | 'reviewed';

export interface FeedbackInput {
  name?: string | null;
  rating: number;
  category: FeedbackCategory;
  message: string;
}

export interface FeedbackRecord {
  id: string;
  name: string | null;
  rating: number;
  category: FeedbackCategory;
  message: string;
  createdAt: string;
  status: FeedbackStatus;
}
