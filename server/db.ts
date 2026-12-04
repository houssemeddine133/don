import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { INITIAL_VERIFIED_CASES } from '../src/data/cases.ts';
import type {
  AccountStatus,
  AssistanceRequestRecord,
  AuditLogRecord,
  CampaignDocumentMeta,
  CampaignUpdateRecord,
  CampaignUrgency,
  CaseCategory,
  CaseStatus,
  DonationPledgeRecord,
  DonationTypeFilter,
  FraudReportRecord,
  Locale,
  NotificationRecord,
  PaymentMethod,
  PaymentMode,
  PlatformImpactStats,
  PledgeKind,
  PledgeStatus,
  PublicBeneficiaryCase,
  SupportMessageRecord,
  UserProfile,
  UserRole,
} from '../src/types/database.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'sadaqati.db');

export interface StoredUserRecord {
  profile: UserProfile;
  passwordHash: string;
}

export interface PrivateAssistanceRecord extends AssistanceRequestRecord {
  privateContactEmail: string;
  privateContactPhone: string;
}

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('donor', 'beneficiary', 'organizer', 'admin')),
      full_name TEXT NOT NULL,
      wilaya TEXT,
      country TEXT NOT NULL DEFAULT 'Algeria',
      phone TEXT,
      bio TEXT,
      preferred_locale TEXT NOT NULL DEFAULT 'ar' CHECK (preferred_locale IN ('en', 'fr', 'ar')),
      organizer_approved INTEGER NOT NULL DEFAULT 0,
      account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'pending_approval', 'suspended')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS campaigns (
      id TEXT PRIMARY KEY,
      public_code TEXT NOT NULL UNIQUE,
      organizer_id TEXT,
      organizer_name TEXT NOT NULL,
      category TEXT NOT NULL,
      country TEXT NOT NULL DEFAULT 'Algeria',
      wilaya TEXT NOT NULL,
      urgency TEXT NOT NULL DEFAULT 'normal',
      donation_type TEXT NOT NULL DEFAULT 'both',
      title_en TEXT NOT NULL,
      title_fr TEXT NOT NULL,
      title_ar TEXT NOT NULL,
      summary_en TEXT NOT NULL,
      summary_fr TEXT NOT NULL,
      summary_ar TEXT NOT NULL,
      target_amount_dzd INTEGER NOT NULL,
      pledged_amount_dzd INTEGER NOT NULL DEFAULT 0,
      household_dependents INTEGER NOT NULL DEFAULT 1,
      beneficiaries_helped INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'pending_review',
      is_featured INTEGER NOT NULL DEFAULT 0,
      auto_check_score INTEGER NOT NULL DEFAULT 80,
      verification_notes TEXT,
      image_url TEXT NOT NULL,
      verified_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS campaign_documents (
      id TEXT PRIMARY KEY,
      campaign_id TEXT NOT NULL,
      label TEXT NOT NULL,
      filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      uploaded_by TEXT,
      uploaded_at TEXT NOT NULL,
      FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS campaign_updates (
      id TEXT PRIMARY KEY,
      campaign_id TEXT NOT NULL,
      author_id TEXT,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      amount_spent_dzd INTEGER NOT NULL DEFAULT 0,
      document_name TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS donations (
      id TEXT PRIMARY KEY,
      receipt_number TEXT NOT NULL UNIQUE,
      donor_id TEXT NOT NULL,
      donor_display_name TEXT NOT NULL,
      is_anonymous INTEGER NOT NULL DEFAULT 0,
      case_id TEXT NOT NULL,
      case_code TEXT NOT NULL,
      amount_dzd INTEGER NOT NULL,
      pledge_kind TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      status TEXT NOT NULL,
      gateway_reference TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      payment_mode TEXT NOT NULL DEFAULT 'pledge',
      email_confirmation_sent INTEGER NOT NULL DEFAULT 1,
      message TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (case_id) REFERENCES campaigns(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS assistance_requests (
      id TEXT PRIMARY KEY,
      reference_ticket TEXT NOT NULL UNIQUE,
      beneficiary_user_id TEXT,
      category TEXT NOT NULL,
      wilaya TEXT NOT NULL,
      requested_amount_dzd INTEGER NOT NULL,
      household_size INTEGER NOT NULL,
      situation_summary TEXT NOT NULL,
      private_contact_email TEXT NOT NULL,
      private_contact_phone TEXT NOT NULL,
      document_filename TEXT,
      status TEXT NOT NULL DEFAULT 'pending_review',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS fraud_reports (
      id TEXT PRIMARY KEY,
      campaign_id TEXT NOT NULL,
      case_code TEXT NOT NULL,
      reporter_email TEXT NOT NULL,
      reason TEXT NOT NULL,
      details TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      created_at TEXT NOT NULL,
      FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'system',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS support_messages (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_email TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  // Safe additive column migration for pre-existing local SQLite files
  const donationCols = db.prepare('PRAGMA table_info(donations)').all() as Array<{ name: string }>;
  const colNames = new Set(donationCols.map((c) => c.name));
  if (!colNames.has('is_demo')) {
    db.exec('ALTER TABLE donations ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0;');
  }
  if (!colNames.has('payment_mode')) {
    db.exec("ALTER TABLE donations ADD COLUMN payment_mode TEXT NOT NULL DEFAULT 'pledge';");
  }

  seedInitialData(db);
  dbInstance = db;
  return db;
}

function seedInitialData(db: DatabaseSync): void {
  const existingCampaignCount = (
    db.prepare('SELECT COUNT(*) AS cnt FROM campaigns').get() as { cnt: number }
  ).cnt;

  if (existingCampaignCount === 0) {
    const insertCampaign = db.prepare(`
      INSERT INTO campaigns (
        id, public_code, organizer_id, organizer_name, category, country, wilaya,
        urgency, donation_type, title_en, title_fr, title_ar,
        summary_en, summary_fr, summary_ar, target_amount_dzd, pledged_amount_dzd,
        household_dependents, beneficiaries_helped, status, is_featured,
        auto_check_score, verification_notes, image_url, verified_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertDoc = db.prepare(`
      INSERT INTO campaign_documents (id, campaign_id, label, filename, mime_type, uploaded_by, uploaded_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    for (const item of INITIAL_VERIFIED_CASES) {
      insertCampaign.run(
        item.id,
        item.publicCode,
        item.organizerId,
        item.organizerName || 'Sadaqati Verification Committee',
        item.category,
        item.country,
        item.wilaya,
        item.urgency,
        item.donationType,
        item.title.en,
        item.title.fr,
        item.title.ar,
        item.summary.en,
        item.summary.fr,
        item.summary.ar,
        item.targetAmountDzd,
        item.pledgedAmountDzd,
        item.householdDependents,
        item.beneficiariesHelped,
        item.status,
        item.isFeatured ? 1 : 0,
        item.autoCheckScore,
        item.verificationNotes,
        item.imageUrl,
        item.verifiedAt,
        `${item.verifiedAt}T09:00:00.000Z`
      );

      for (let i = 1; i <= item.documentCount; i += 1) {
        insertDoc.run(
          `doc-${item.id}-${i}`,
          item.id,
          `Verification Attestation #${i}`,
          `${item.publicCode.toLowerCase()}-attestation-${i}.pdf`,
          'application/pdf',
          'governance@sadaqati.dz',
          `${item.verifiedAt}T09:05:00.000Z`
        );
      }
    }

    const insertUpdate = db.prepare(`
      INSERT INTO campaign_updates (id, campaign_id, author_id, title, body, amount_spent_dzd, document_name, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertUpdate.run(
      'upd-001',
      'case-alg-med-001',
      null,
      'Cycle 1 Dialysis Supplies Disbursed',
      'Disbursed first batch of renal filters and prescribed hospital medication via Algiers regional clinic.',
      120000,
      'algiers-clinic-invoice-01.pdf',
      '2026-11-18T11:30:00.000Z'
    );
    insertUpdate.run(
      'upd-002',
      'case-alg-emg-006',
      null,
      'Emergency Heating Kits Delivered in Blida',
      'Distributed 12 thermal blankets and safe electric heating units to affected households.',
      195000,
      'blida-relief-dispatch-02.pdf',
      '2026-11-25T15:45:00.000Z'
    );
    insertUpdate.run(
      'upd-003',
      'case-alg-msq-007',
      null,
      'Solar Lighting & Water Filtration Installed',
      'Completed installation of rooftop solar panels and 3-stage drinking water filter at the mosque school.',
      210000,
      'ghardaia-waqf-receipt-03.pdf',
      '2026-11-21T16:00:00.000Z'
    );
  }

  const existingReqCount = (
    db.prepare('SELECT COUNT(*) AS cnt FROM assistance_requests').get() as { cnt: number }
  ).cnt;
  if (existingReqCount === 0) {
    db.prepare(`
      INSERT INTO assistance_requests (
        id, reference_ticket, beneficiary_user_id, category, wilaya,
        requested_amount_dzd, household_size, situation_summary,
        private_contact_email, private_contact_phone, document_filename, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'req-seed-101',
      'REQ-2026-101',
      null,
      'medical',
      'Blida',
      195000,
      4,
      'Pediatric respiratory equipment and outpatient medication support requested for winter season.',
      'intake-protected@example.org',
      '+213550000101',
      null,
      'pending_review',
      '2026-11-24T10:30:00.000Z'
    );
  }

  const existingAuditCount = (
    db.prepare('SELECT COUNT(*) AS cnt FROM audit_logs').get() as { cnt: number }
  ).cnt;
  if (existingAuditCount === 0) {
    const insertAudit = db.prepare(`
      INSERT INTO audit_logs (id, actor_email, action, entity_type, summary, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    insertAudit.run(
      'audit-001',
      'governance@sadaqati.dz',
      'CASE_VERIFIED',
      'beneficiary_case',
      'Published anonymized case ALG-MED-001 (Algiers) after independent document review.',
      '2026-11-12T09:15:00.000Z'
    );
    insertAudit.run(
      'audit-002',
      'governance@sadaqati.dz',
      'CASE_VERIFIED',
      'beneficiary_case',
      'Published emergency case ALG-EMG-006 (Blida) after municipal field verification.',
      '2026-11-24T14:20:00.000Z'
    );
  }
}

function mapUserRow(row: Record<string, unknown>): UserProfile {
  return {
    id: String(row.id),
    email: String(row.email),
    role: row.role as UserRole,
    fullName: String(row.full_name),
    wilaya: row.wilaya ? String(row.wilaya) : null,
    country: String(row.country || 'Algeria'),
    phone: row.phone ? String(row.phone) : null,
    bio: row.bio ? String(row.bio) : null,
    preferredLocale: (row.preferred_locale as Locale) || 'ar',
    organizerApproved: Boolean(row.organizer_approved),
    accountStatus: (row.account_status as AccountStatus) || 'active',
    createdAt: String(row.created_at),
  };
}

function mapCampaignRow(
  db: DatabaseSync,
  row: Record<string, unknown>,
  includeUpdates = false
): PublicBeneficiaryCase {
  const id = String(row.id);
  const docCountRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM campaign_documents WHERE campaign_id = ?')
    .get(id) as { cnt: number };

  const updates = includeUpdates ? listCampaignUpdates(id) : undefined;

  return {
    id,
    publicCode: String(row.public_code),
    organizerId: row.organizer_id ? String(row.organizer_id) : null,
    organizerName: String(row.organizer_name),
    category: row.category as CaseCategory,
    country: String(row.country || 'Algeria'),
    wilaya: String(row.wilaya),
    urgency: (row.urgency as CampaignUrgency) || 'normal',
    donationType: (row.donation_type as DonationTypeFilter) || 'both',
    title: {
      en: String(row.title_en),
      fr: String(row.title_fr),
      ar: String(row.title_ar),
    },
    summary: {
      en: String(row.summary_en),
      fr: String(row.summary_fr),
      ar: String(row.summary_ar),
    },
    targetAmountDzd: Number(row.target_amount_dzd),
    pledgedAmountDzd: Number(row.pledged_amount_dzd),
    householdDependents: Number(row.household_dependents),
    beneficiariesHelped: Number(row.beneficiaries_helped),
    status: row.status as CaseStatus,
    isFeatured: Boolean(row.is_featured),
    autoCheckScore: Number(row.auto_check_score),
    verificationNotes: row.verification_notes ? String(row.verification_notes) : null,
    documentCount: docCountRow.cnt,
    imageUrl: String(row.image_url),
    verifiedAt: String(row.verified_at),
    createdAt: String(row.created_at),
    updates,
  };
}

function mapDonationRow(row: Record<string, unknown>): DonationPledgeRecord {
  return {
    id: String(row.id),
    receiptNumber: String(row.receipt_number),
    donorId: String(row.donor_id),
    donorDisplayName: Boolean(row.is_anonymous) ? 'Anonymous Donor' : String(row.donor_display_name),
    isAnonymous: Boolean(row.is_anonymous),
    caseId: String(row.case_id),
    caseCode: String(row.case_code),
    amountDzd: Number(row.amount_dzd),
    pledgeKind: row.pledge_kind as PledgeKind,
    paymentMethod: row.payment_method as PaymentMethod,
    status: row.status as PledgeStatus,
    gatewayReference: row.gateway_reference ? String(row.gateway_reference) : null,
    isDemo: Boolean(row.is_demo),
    paymentMode: (row.payment_mode as PaymentMode) || 'pledge',
    emailConfirmationSent: Boolean(row.email_confirmation_sent),
    message: row.message ? String(row.message) : null,
    createdAt: String(row.created_at),
  };
}

export function findUserByEmail(email: string): StoredUserRecord | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM users WHERE email = ?')
    .get(email.trim().toLowerCase()) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    profile: mapUserRow(row),
    passwordHash: String(row.password_hash),
  };
}

export function findUserById(userId: string): UserProfile | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as
    | Record<string, unknown>
    | undefined;
  return row ? mapUserRow(row) : null;
}

export function createUser(input: {
  id: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  fullName: string;
  wilaya: string | null;
  country: string;
  preferredLocale: Locale;
}): UserProfile {
  const db = getDb();
  const createdAt = new Date().toISOString();
  const organizerApproved = input.role === 'organizer' ? 0 : 1;
  const accountStatus: AccountStatus =
    input.role === 'organizer' ? 'pending_approval' : 'active';

  db.prepare(`
    INSERT INTO users (
      id, email, password_hash, role, full_name, wilaya, country,
      preferred_locale, organizer_approved, account_status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    input.id,
    input.email.trim().toLowerCase(),
    input.passwordHash,
    input.role,
    input.fullName.trim(),
    input.wilaya,
    input.country || 'Algeria',
    input.preferredLocale,
    organizerApproved,
    accountStatus,
    createdAt
  );

  return findUserById(input.id)!;
}

export function updateUserProfile(
  userId: string,
  updates: {
    fullName: string;
    wilaya: string | null;
    country: string;
    phone: string | null;
    bio: string | null;
    preferredLocale: Locale;
  }
): UserProfile | null {
  const db = getDb();
  db.prepare(`
    UPDATE users
    SET full_name = ?, wilaya = ?, country = ?, phone = ?, bio = ?, preferred_locale = ?
    WHERE id = ?
  `).run(
    updates.fullName.trim(),
    updates.wilaya,
    updates.country,
    updates.phone,
    updates.bio,
    updates.preferredLocale,
    userId
  );
  return findUserById(userId);
}

export function listAllUsers(): UserProfile[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM users ORDER BY created_at DESC').all() as Array<
    Record<string, unknown>
  >;
  return rows.map(mapUserRow);
}

export function adminUpdateUser(
  userId: string,
  patch: { organizerApproved?: boolean; accountStatus?: AccountStatus }
): UserProfile | null {
  const db = getDb();
  const current = findUserById(userId);
  if (!current) return null;
  const nextApproved =
    patch.organizerApproved !== undefined ? (patch.organizerApproved ? 1 : 0) : current.organizerApproved ? 1 : 0;
  const nextStatus = patch.accountStatus ?? current.accountStatus;

  db.prepare('UPDATE users SET organizer_approved = ?, account_status = ? WHERE id = ?').run(
    nextApproved,
    nextStatus,
    userId
  );
  return findUserById(userId);
}

export function listPublicCampaigns(): PublicBeneficiaryCase[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT * FROM campaigns
       WHERE status IN ('verified', 'funded')
       ORDER BY CASE urgency WHEN 'emergency' THEN 0 WHEN 'urgent' THEN 1 ELSE 2 END, is_featured DESC, created_at DESC`
    )
    .all() as Array<Record<string, unknown>>;
  return rows.map((r) => mapCampaignRow(db, r, false));
}

export function listAllCampaigns(): PublicBeneficiaryCase[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM campaigns ORDER BY created_at DESC')
    .all() as Array<Record<string, unknown>>;
  return rows.map((r) => mapCampaignRow(db, r, false));
}

export function listOrganizerCampaigns(organizerId: string): PublicBeneficiaryCase[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM campaigns WHERE organizer_id = ? ORDER BY created_at DESC')
    .all(organizerId) as Array<Record<string, unknown>>;
  return rows.map((r) => mapCampaignRow(db, r, true));
}

export function getCampaignById(idOrCode: string): PublicBeneficiaryCase | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM campaigns WHERE id = ? OR public_code = ?')
    .get(idOrCode, idOrCode) as Record<string, unknown> | undefined;
  return row ? mapCampaignRow(db, row, true) : null;
}

export function getNextCampaignSequence(): number {
  const db = getDb();
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM campaigns').get() as { cnt: number };
  return row.cnt + 1;
}

export function createCampaign(input: {
  id: string;
  publicCode: string;
  organizerId: string;
  organizerName: string;
  category: CaseCategory;
  country: string;
  wilaya: string;
  urgency: CampaignUrgency;
  donationType: DonationTypeFilter;
  titleEn: string;
  titleFr: string;
  titleAr: string;
  summaryEn: string;
  summaryFr: string;
  summaryAr: string;
  targetAmountDzd: number;
  beneficiariesHelped: number;
  autoCheckScore: number;
  imageUrl: string;
  documentFilename?: string | null;
  documentLabel?: string | null;
}): PublicBeneficiaryCase {
  const db = getDb();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO campaigns (
      id, public_code, organizer_id, organizer_name, category, country, wilaya,
      urgency, donation_type, title_en, title_fr, title_ar,
      summary_en, summary_fr, summary_ar, target_amount_dzd, pledged_amount_dzd,
      household_dependents, beneficiaries_helped, status, is_featured,
      auto_check_score, verification_notes, image_url, verified_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'pending_review', 0, ?, NULL, ?, ?, ?)
  `).run(
    input.id,
    input.publicCode,
    input.organizerId,
    input.organizerName,
    input.category,
    input.country,
    input.wilaya,
    input.urgency,
    input.donationType,
    input.titleEn,
    input.titleFr,
    input.titleAr,
    input.summaryEn,
    input.summaryFr,
    input.summaryAr,
    Math.round(input.targetAmountDzd),
    Math.max(1, input.beneficiariesHelped),
    Math.max(1, input.beneficiariesHelped),
    input.autoCheckScore,
    input.imageUrl,
    now.slice(0, 10),
    now
  );

  if (input.documentFilename) {
    db.prepare(`
      INSERT INTO campaign_documents (id, campaign_id, label, filename, mime_type, uploaded_by, uploaded_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      input.id,
      input.documentLabel || 'Organizer Verification Document',
      input.documentFilename,
      input.documentFilename.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg',
      input.organizerId,
      now
    );
  }

  return getCampaignById(input.id)!;
}

export function updateCampaignStatus(
  campaignId: string,
  status: CaseStatus,
  verificationNotes: string | null
): PublicBeneficiaryCase | null {
  const db = getDb();
  const verifiedAt = new Date().toISOString().slice(0, 10);
  db.prepare(
    'UPDATE campaigns SET status = ?, verification_notes = ?, verified_at = ? WHERE id = ?'
  ).run(status, verificationNotes, verifiedAt, campaignId);
  return getCampaignById(campaignId);
}

export function deleteRejectedCampaign(campaignId: string): boolean {
  const db = getDb();
  const row = db
    .prepare('SELECT id, status, pledged_amount_dzd FROM campaigns WHERE id = ?')
    .get(campaignId) as { id: string; status: string; pledged_amount_dzd: number } | undefined;
  if (!row || Number(row.pledged_amount_dzd) > 0) return false;
  const donationCount = (
    db.prepare('SELECT COUNT(*) AS cnt FROM donations WHERE case_id = ?').get(campaignId) as {
      cnt: number;
    }
  ).cnt;
  if (donationCount > 0) return false;

  db.prepare('DELETE FROM fraud_reports WHERE campaign_id = ?').run(campaignId);
  db.prepare('DELETE FROM campaign_updates WHERE campaign_id = ?').run(campaignId);
  db.prepare('DELETE FROM campaign_documents WHERE campaign_id = ?').run(campaignId);
  db.prepare('DELETE FROM campaigns WHERE id = ?').run(campaignId);
  return true;
}

export function listCampaignDocuments(campaignId: string): CampaignDocumentMeta[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT id, label, filename, mime_type, uploaded_at FROM campaign_documents WHERE campaign_id = ? ORDER BY uploaded_at DESC')
    .all(campaignId) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    label: String(r.label),
    filename: String(r.filename),
    mimeType: String(r.mime_type),
    uploadedAt: String(r.uploaded_at),
  }));
}

export function listCampaignUpdates(campaignId?: string): CampaignUpdateRecord[] {
  const db = getDb();
  const rows = campaignId
    ? (db
        .prepare('SELECT * FROM campaign_updates WHERE campaign_id = ? ORDER BY created_at DESC')
        .all(campaignId) as Array<Record<string, unknown>>)
    : (db
        .prepare('SELECT * FROM campaign_updates ORDER BY created_at DESC LIMIT 30')
        .all() as Array<Record<string, unknown>>);

  return rows.map((r) => ({
    id: String(r.id),
    campaignId: String(r.campaign_id),
    title: String(r.title),
    body: String(r.body),
    amountSpentDzd: Number(r.amount_spent_dzd),
    documentName: r.document_name ? String(r.document_name) : null,
    createdAt: String(r.created_at),
  }));
}

export function createCampaignUpdate(input: {
  campaignId: string;
  authorId: string;
  title: string;
  body: string;
  amountSpentDzd: number;
  documentName: string | null;
}): CampaignUpdateRecord {
  const db = getDb();
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  db.prepare(`
    INSERT INTO campaign_updates (id, campaign_id, author_id, title, body, amount_spent_dzd, document_name, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    input.campaignId,
    input.authorId,
    input.title.trim(),
    input.body.trim(),
    Math.max(0, Math.round(input.amountSpentDzd)),
    input.documentName,
    createdAt
  );

  return {
    id,
    campaignId: input.campaignId,
    title: input.title.trim(),
    body: input.body.trim(),
    amountSpentDzd: Math.max(0, Math.round(input.amountSpentDzd)),
    documentName: input.documentName,
    createdAt,
  };
}

export function createDonation(input: {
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
  message: string | null;
}): { donation: DonationPledgeRecord; updatedCase: PublicBeneficiaryCase } {
  const db = getDb();
  const createdAt = new Date().toISOString();

  db.prepare(`
    INSERT INTO donations (
      id, receipt_number, donor_id, donor_display_name, is_anonymous,
      case_id, case_code, amount_dzd, pledge_kind, payment_method,
      status, gateway_reference, is_demo, payment_mode, email_confirmation_sent, message, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `).run(
    input.id,
    input.receiptNumber,
    input.donorId,
    input.donorDisplayName,
    input.isAnonymous ? 1 : 0,
    input.caseId,
    input.caseCode,
    Math.round(input.amountDzd),
    input.pledgeKind,
    input.paymentMethod,
    input.status,
    input.gatewayReference,
    input.isDemo ? 1 : 0,
    input.paymentMode || 'pledge',
    input.message,
    createdAt
  );

  // Only increment collected/pledged totals for active ledger pledges or settled payments;
  // for pending_gateway (unconfigured card gateways), keep pledged amount truthful or record pledge_intent.
  if (input.status === 'recorded' || input.status === 'verified_settlement') {
    db.prepare(
      'UPDATE campaigns SET pledged_amount_dzd = pledged_amount_dzd + ? WHERE id = ?'
    ).run(Math.round(input.amountDzd), input.caseId);

    const updated = getCampaignById(input.caseId)!;
    if (updated.pledgedAmountDzd >= updated.targetAmountDzd && updated.status === 'verified') {
      db.prepare('UPDATE campaigns SET status = ? WHERE id = ?').run('funded', input.caseId);
    }
  }

  const donationRow = db
    .prepare('SELECT * FROM donations WHERE id = ?')
    .get(input.id) as Record<string, unknown>;

  return {
    donation: mapDonationRow(donationRow),
    updatedCase: getCampaignById(input.caseId)!,
  };
}

export function listDonationsByDonor(donorId: string): DonationPledgeRecord[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM donations WHERE donor_id = ? ORDER BY created_at DESC')
    .all(donorId) as Array<Record<string, unknown>>;
  return rows.map(mapDonationRow);
}

export function listPublicDonationsForCampaign(campaignId: string): DonationPledgeRecord[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM donations WHERE case_id = ? ORDER BY created_at DESC LIMIT 20')
    .all(campaignId) as Array<Record<string, unknown>>;
  return rows.map(mapDonationRow);
}

export function listAllDonations(): DonationPledgeRecord[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM donations ORDER BY created_at DESC LIMIT 100')
    .all() as Array<Record<string, unknown>>;
  return rows.map(mapDonationRow);
}

export function createAssistanceRequestRecord(input: {
  id: string;
  referenceTicket: string;
  beneficiaryUserId: string | null;
  category: CaseCategory;
  wilaya: string;
  requestedAmountDzd: number;
  householdSize: number;
  situationSummary: string;
  privateContactEmail: string;
  privateContactPhone: string;
  documentFilename: string | null;
}): AssistanceRequestRecord {
  const db = getDb();
  const createdAt = new Date().toISOString();
  db.prepare(`
    INSERT INTO assistance_requests (
      id, reference_ticket, beneficiary_user_id, category, wilaya,
      requested_amount_dzd, household_size, situation_summary,
      private_contact_email, private_contact_phone, document_filename, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_review', ?)
  `).run(
    input.id,
    input.referenceTicket,
    input.beneficiaryUserId,
    input.category,
    input.wilaya,
    Math.round(input.requestedAmountDzd),
    input.householdSize,
    input.situationSummary.trim(),
    input.privateContactEmail.trim(),
    input.privateContactPhone.trim(),
    input.documentFilename,
    createdAt
  );

  return {
    id: input.id,
    referenceTicket: input.referenceTicket,
    beneficiaryUserId: input.beneficiaryUserId,
    category: input.category,
    wilaya: input.wilaya,
    requestedAmountDzd: Math.round(input.requestedAmountDzd),
    householdSize: input.householdSize,
    situationSummary: input.situationSummary.trim(),
    documentFilename: input.documentFilename,
    status: 'pending_review',
    createdAt,
  };
}

export function listAssistanceRequestsByUser(userId: string): AssistanceRequestRecord[] {
  const db = getDb();
  const rows =
    userId === 'preview-beneficiary-001'
      ? (db
          .prepare('SELECT * FROM assistance_requests ORDER BY created_at DESC')
          .all() as Array<Record<string, unknown>>)
      : (db
          .prepare('SELECT * FROM assistance_requests WHERE beneficiary_user_id = ? ORDER BY created_at DESC')
          .all(userId) as Array<Record<string, unknown>>);

  return rows.map((r) => ({
    id: String(r.id),
    referenceTicket: String(r.reference_ticket),
    beneficiaryUserId: r.beneficiary_user_id ? String(r.beneficiary_user_id) : null,
    category: r.category as CaseCategory,
    wilaya: String(r.wilaya),
    requestedAmountDzd: Number(r.requested_amount_dzd),
    householdSize: Number(r.household_size),
    situationSummary: String(r.situation_summary),
    documentFilename: r.document_filename ? String(r.document_filename) : null,
    status: r.status as CaseStatus,
    createdAt: String(r.created_at),
  }));
}

export function listAssistanceRequestsForAdmin(): AssistanceRequestRecord[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM assistance_requests ORDER BY created_at DESC')
    .all() as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    referenceTicket: String(r.reference_ticket),
    beneficiaryUserId: r.beneficiary_user_id ? String(r.beneficiary_user_id) : null,
    category: r.category as CaseCategory,
    wilaya: String(r.wilaya),
    requestedAmountDzd: Number(r.requested_amount_dzd),
    householdSize: Number(r.household_size),
    situationSummary: String(r.situation_summary),
    documentFilename: r.document_filename ? String(r.document_filename) : null,
    status: r.status as CaseStatus,
    createdAt: String(r.created_at),
  }));
}

export function getAssistanceRequestCount(): number {
  const db = getDb();
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM assistance_requests').get() as { cnt: number };
  return row.cnt;
}

export function verifyAssistanceRequestAndPublish(
  reqId: string,
  newPublicCode: string
): { verifiedCase: PublicBeneficiaryCase; request: AssistanceRequestRecord } | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM assistance_requests WHERE id = ?').get(reqId) as
    | Record<string, unknown>
    | undefined;
  if (!row) return null;

  db.prepare('UPDATE assistance_requests SET status = ? WHERE id = ?').run('verified', reqId);
  const now = new Date().toISOString();
  const category = row.category as CaseCategory;
  const wilaya = String(row.wilaya);
  const caseId = `case-${newPublicCode.toLowerCase()}`;

  db.prepare(`
    INSERT INTO campaigns (
      id, public_code, organizer_id, organizer_name, category, country, wilaya,
      urgency, donation_type, title_en, title_fr, title_ar,
      summary_en, summary_fr, summary_ar, target_amount_dzd, pledged_amount_dzd,
      household_dependents, beneficiaries_helped, status, is_featured,
      auto_check_score, verification_notes, image_url, verified_at, created_at
    ) VALUES (?, ?, NULL, ?, ?, 'Algeria', ?, 'urgent', 'zakat', ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'verified', 0, 90, ?, ?, ?, ?)
  `).run(
    caseId,
    newPublicCode,
    `Sadaqati Verification Desk · ${wilaya}`,
    category,
    wilaya,
    `Verified ${category.replace('_', ' ')} Support (${wilaya})`,
    `Soutien vérifié — ${category.replace('_', ' ')} (${wilaya})`,
    `دعم موثق — ${wilaya}`,
    String(row.situation_summary),
    String(row.situation_summary),
    String(row.situation_summary),
    Number(row.requested_amount_dzd),
    Number(row.household_size),
    Number(row.household_size),
    'Verified from confidential intake after regional document audit.',
    '/src/assets/images/case_medical_clinic_1795735337831.jpg',
    now.slice(0, 10),
    now
  );

  return {
    verifiedCase: getCampaignById(caseId)!,
    request: {
      id: String(row.id),
      referenceTicket: String(row.reference_ticket),
      beneficiaryUserId: row.beneficiary_user_id ? String(row.beneficiary_user_id) : null,
      category,
      wilaya,
      requestedAmountDzd: Number(row.requested_amount_dzd),
      householdSize: Number(row.household_size),
      situationSummary: String(row.situation_summary),
      documentFilename: row.document_filename ? String(row.document_filename) : null,
      status: 'verified',
      createdAt: String(row.created_at),
    },
  };
}

export function rejectAssistanceRequest(requestId: string): AssistanceRequestRecord | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM assistance_requests WHERE id = ?').get(requestId) as
    | Record<string, unknown>
    | undefined;
  if (!row) return null;

  db.prepare(`UPDATE assistance_requests SET status = 'rejected' WHERE id = ?`).run(requestId);

  return {
    id: String(row.id),
    referenceTicket: String(row.reference_ticket),
    beneficiaryUserId: row.beneficiary_user_id ? String(row.beneficiary_user_id) : null,
    category: row.category as CaseCategory,
    wilaya: String(row.wilaya),
    requestedAmountDzd: Number(row.requested_amount_dzd),
    householdSize: Number(row.household_size),
    situationSummary: String(row.situation_summary),
    documentFilename: row.document_filename ? String(row.document_filename) : null,
    status: 'rejected',
    createdAt: String(row.created_at),
  };
}

export function createFraudReport(input: {
  campaignId: string;
  caseCode: string;
  reporterEmail: string;
  reason: string;
  details: string;
}): FraudReportRecord {
  const db = getDb();
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  db.prepare(`
    INSERT INTO fraud_reports (id, campaign_id, case_code, reporter_email, reason, details, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'open', ?)
  `).run(
    id,
    input.campaignId,
    input.caseCode,
    input.reporterEmail.trim(),
    input.reason.trim(),
    input.details.trim(),
    createdAt
  );
  return {
    id,
    campaignId: input.campaignId,
    caseCode: input.caseCode,
    reporterEmail: input.reporterEmail.trim(),
    reason: input.reason.trim(),
    details: input.details.trim(),
    status: 'open',
    createdAt,
  };
}

export function listFraudReports(): FraudReportRecord[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM fraud_reports ORDER BY created_at DESC')
    .all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    campaignId: String(r.campaign_id),
    caseCode: String(r.case_code),
    reporterEmail: String(r.reporter_email),
    reason: String(r.reason),
    details: String(r.details),
    status: r.status as FraudReportRecord['status'],
    createdAt: String(r.created_at),
  }));
}

export function updateFraudReportStatus(
  id: string,
  status: FraudReportRecord['status']
): void {
  const db = getDb();
  db.prepare('UPDATE fraud_reports SET status = ? WHERE id = ?').run(status, id);
}

export function addNotification(input: {
  userId: string;
  title: string;
  body: string;
  kind: NotificationRecord['kind'];
}): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO notifications (id, user_id, title, body, kind, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, 0, ?)
  `).run(crypto.randomUUID(), input.userId, input.title, input.body, input.kind, new Date().toISOString());
}

export function listNotificationsForUser(userId: string): NotificationRecord[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 20')
    .all(userId) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    title: String(r.title),
    body: String(r.body),
    kind: r.kind as NotificationRecord['kind'],
    isRead: Boolean(r.is_read),
    createdAt: String(r.created_at),
  }));
}

export function markNotificationRead(id: string, userId: string): void {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(id, userId);
}

export function createSupportMessage(input: {
  name: string;
  email: string;
  subject: string;
  message: string;
}): SupportMessageRecord {
  const db = getDb();
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  db.prepare(`
    INSERT INTO support_messages (id, name, email, subject, message, status, created_at)
    VALUES (?, ?, ?, ?, ?, 'open', ?)
  `).run(id, input.name.trim(), input.email.trim(), input.subject.trim(), input.message.trim(), createdAt);

  return {
    id,
    name: input.name.trim(),
    email: input.email.trim(),
    subject: input.subject.trim(),
    message: input.message.trim(),
    status: 'open',
    createdAt,
  };
}

export function addAuditLog(input: {
  actorEmail: string;
  action: string;
  entityType: string;
  summary: string;
}): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO audit_logs (id, actor_email, action, entity_type, summary, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    crypto.randomUUID(),
    input.actorEmail,
    input.action,
    input.entityType,
    input.summary,
    new Date().toISOString()
  );
}

export function listAuditLogs(limit = 30): AuditLogRecord[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?')
    .all(limit) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    actorEmail: String(r.actor_email),
    action: String(r.action),
    entityType: String(r.entity_type),
    summary: String(r.summary),
    createdAt: String(r.created_at),
  }));
}

export function getPlatformImpactStats(): PlatformImpactStats {
  const db = getDb();
  const agg = db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN status IN ('verified', 'funded', 'closed') THEN pledged_amount_dzd ELSE 0 END), 0) AS total_collected,
        COALESCE(SUM(CASE WHEN status IN ('verified', 'funded', 'closed') THEN 1 ELSE 0 END), 0) AS verified_count,
        COALESCE(SUM(CASE WHEN status = 'funded' OR status = 'closed' THEN 1 ELSE 0 END), 0) AS completed_count,
        COALESCE(SUM(CASE WHEN status IN ('verified', 'funded', 'closed') THEN beneficiaries_helped ELSE 0 END), 0) AS beneficiaries_helped
      FROM campaigns
    `)
    .get() as Record<string, number>;

  const spentRow = db
    .prepare('SELECT COALESCE(SUM(amount_spent_dzd), 0) AS total_spent FROM campaign_updates')
    .get() as { total_spent: number };

  const usersRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM users')
    .get() as { cnt: number };

  return {
    totalCollectedDzd: Number(agg.total_collected || 0),
    totalDistributedDzd: Number(spentRow.total_spent || 0),
    verifiedCampaignsCount: Number(agg.verified_count || 0),
    completedCampaignsCount: Number(agg.completed_count || 0),
    beneficiariesHelpedCount: Number(agg.beneficiaries_helped || 0),
    totalDonorsCount: Number(usersRow.cnt || 0),
  };
}
