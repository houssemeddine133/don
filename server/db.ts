import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { INITIAL_VERIFIED_CASES } from '../src/data/cases.ts';
import { maskAccountNumber } from '../src/lib/validation.ts';
import {
  ALL_ADMIN_PERMISSIONS,
  INITIAL_SUPER_ADMIN_EMAIL,
  isStaffRole,
  normalizeEmail,
  resolveEffectivePermissions,
  sanitizePermissionsForRole,
} from '../src/lib/admin-rbac.ts';
import type {
  AccountStatus,
  AdminInvitationRecord,
  AdminInvitationStatus,
  AdminPermission,
  AdminRoleRecord,
  AdminStaffRole,
  AssistanceRequestRecord,
  AuditLogRecord,
  BeneficiaryTransferRecord,
  CampaignDocumentMeta,
  CampaignUpdateRecord,
  CampaignUrgency,
  CaseCategory,
  CaseStatus,
  DonationPledgeRecord,
  DonationTypeFilter,
  FeedbackCategory,
  FeedbackRecord,
  FeedbackStatus,
  FraudReportRecord,
  Locale,
  NotificationRecord,
  PaymentMethod,
  PaymentMode,
  PayoutMethod,
  PlatformImpactStats,
  PledgeKind,
  PledgeStatus,
  PublicBeneficiaryCase,
  RecentApprovedRequestSummary,
  SupportMessageRecord,
  TransferStatus,
  UserProfile,
  UserRole,
} from '../src/types/database.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const IS_VERCEL = Boolean(process.env.VERCEL || process.env.VERCEL_ENV || process.env.NOW_REGION);
const DATA_DIR = IS_VERCEL
  ? path.join(os.tmpdir(), 'sadaqati-data')
  : path.resolve(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'sadaqati.db');

export interface StoredUserRecord {
  profile: UserProfile;
  passwordHash: string;
}

export interface PrivateAssistanceRecord extends AssistanceRequestRecord {
  privateContactEmail: string;
  privateContactPhone: string;
  rawPayoutAccountNumber: string | null;
}

export const PUBLIC_CAMPAIGN_STATUSES: readonly CaseStatus[] = [
  'verified',
  'approved',
  'fundraising',
  'goal_reached',
  'funded',
  'transfer_completed',
];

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
      role TEXT NOT NULL CHECK (role IN ('donor', 'beneficiary', 'organizer', 'moderator', 'admin', 'super_admin')),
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

    CREATE TABLE IF NOT EXISTS admin_roles (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE,
      email TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      admin_role TEXT NOT NULL CHECK (admin_role IN ('super_admin', 'admin', 'moderator')),
      permissions_json TEXT NOT NULL DEFAULT '[]',
      is_active INTEGER NOT NULL DEFAULT 1,
      is_platform_owner INTEGER NOT NULL DEFAULT 0,
      invited_by TEXT,
      added_at TEXT NOT NULL,
      last_activity_at TEXT
    );

    CREATE TABLE IF NOT EXISTS admin_invitations (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      full_name TEXT NOT NULL,
      assigned_role TEXT NOT NULL CHECK (assigned_role IN ('admin', 'moderator')),
      permissions_json TEXT NOT NULL DEFAULT '[]',
      token_hash TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked', 'expired')),
      invited_by_user_id TEXT,
      invited_by_email TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      accepted_at TEXT,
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
      base_donors_count INTEGER NOT NULL DEFAULT 0,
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
      applicant_full_name TEXT,
      category TEXT NOT NULL,
      wilaya TEXT NOT NULL,
      requested_amount_dzd INTEGER NOT NULL,
      household_size INTEGER NOT NULL,
      situation_summary TEXT NOT NULL,
      private_contact_email TEXT NOT NULL,
      private_contact_phone TEXT NOT NULL,
      payout_method TEXT,
      payout_account_holder TEXT,
      payout_account_number TEXT,
      payout_bank_name TEXT,
      document_filename TEXT,
      linked_case_id TEXT,
      status TEXT NOT NULL DEFAULT 'pending_review',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS beneficiary_transfers (
      id TEXT PRIMARY KEY,
      reference_code TEXT NOT NULL UNIQUE,
      request_id TEXT,
      campaign_id TEXT,
      campaign_code TEXT,
      beneficiary_user_id TEXT,
      beneficiary_display_label TEXT NOT NULL,
      payout_method TEXT NOT NULL CHECK (payout_method IN ('ccp', 'bank_rib')),
      masked_destination TEXT NOT NULL,
      amount_dzd INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
      is_demo INTEGER NOT NULL DEFAULT 1,
      provider_name TEXT NOT NULL,
      receipt_reference TEXT NOT NULL UNIQUE,
      admin_notes TEXT,
      initiated_by TEXT,
      created_at TEXT NOT NULL,
      completed_at TEXT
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

    CREATE TABLE IF NOT EXISTS feedback (
      id TEXT PRIMARY KEY,
      name TEXT,
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      category TEXT NOT NULL CHECK (category IN ('suggestion', 'technical_issue', 'design', 'ux')),
      message TEXT NOT NULL,
      created_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed'))
    );
  `);

  // Safe additive column migrations for existing local SQLite files
  const ensureColumn = (table: string, colName: string, alterSql: string) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === colName)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${alterSql};`);
    }
  };

  // Upgrade existing SQLite users table CHECK constraint if super_admin/moderator are missing
  const usersSqlRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'")
    .get() as { sql?: string } | undefined;
  if (usersSqlRow?.sql && !usersSqlRow.sql.includes("'super_admin'")) {
    db.exec(`
      PRAGMA foreign_keys = OFF;
      BEGIN TRANSACTION;
      CREATE TABLE users_migrated (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('donor', 'beneficiary', 'organizer', 'moderator', 'admin', 'super_admin')),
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
      INSERT INTO users_migrated (
        id, email, password_hash, role, full_name, wilaya, country, phone, bio,
        preferred_locale, organizer_approved, account_status, created_at
      )
      SELECT
        id, email, password_hash, role, full_name, wilaya, country, phone, bio,
        preferred_locale, organizer_approved, account_status, created_at
      FROM users;
      DROP TABLE users;
      ALTER TABLE users_migrated RENAME TO users;
      COMMIT;
      PRAGMA foreign_keys = ON;
    `);
  }

  ensureColumn('donations', 'is_demo', 'is_demo INTEGER NOT NULL DEFAULT 0');
  ensureColumn('donations', 'payment_mode', "payment_mode TEXT NOT NULL DEFAULT 'pledge'");
  ensureColumn('campaigns', 'base_donors_count', 'base_donors_count INTEGER NOT NULL DEFAULT 0');
  ensureColumn('assistance_requests', 'applicant_full_name', 'applicant_full_name TEXT');
  ensureColumn('assistance_requests', 'payout_method', 'payout_method TEXT');
  ensureColumn('assistance_requests', 'payout_account_holder', 'payout_account_holder TEXT');
  ensureColumn('assistance_requests', 'payout_account_number', 'payout_account_number TEXT');
  ensureColumn('assistance_requests', 'payout_bank_name', 'payout_bank_name TEXT');
  ensureColumn('assistance_requests', 'linked_case_id', 'linked_case_id TEXT');

  seedInitialData(db);
  ensurePlatformOwnerBootstrap(db);
  dbInstance = db;
  return db;
}

export function getPlatformOwnerEmail(): string {
  return normalizeEmail(process.env.PLATFORM_OWNER_EMAIL || INITIAL_SUPER_ADMIN_EMAIL);
}

function ensurePlatformOwnerBootstrap(db: DatabaseSync): void {
  const ownerEmail = getPlatformOwnerEmail();
  const now = new Date().toISOString();
  const allPermsJson = JSON.stringify(ALL_ADMIN_PERMISSIONS);

  // Enforce strict rule: NO other account may retain super_admin or platform_owner status
  db.prepare(
    "DELETE FROM admin_roles WHERE lower(email) <> ? AND invited_by = 'system_bootstrap'"
  ).run(ownerEmail);
  db.prepare(
    "UPDATE admin_roles SET admin_role = 'admin', is_platform_owner = 0 WHERE lower(email) <> ? AND (admin_role = 'super_admin' OR is_platform_owner = 1)"
  ).run(ownerEmail);
  db.prepare("UPDATE users SET role = 'donor' WHERE lower(email) <> ? AND role = 'super_admin'").run(
    ownerEmail
  );

  let ownerUser = db
    .prepare('SELECT * FROM users WHERE lower(email) = ?')
    .get(ownerEmail) as Record<string, unknown> | undefined;

  if (!ownerUser) {
    const reservedUser = db
      .prepare("SELECT id, email, password_hash FROM users WHERE id = 'platform-owner-super-admin'")
      .get() as { id: string; email: string; password_hash: string } | undefined;

    if (reservedUser && !reservedUser.password_hash) {
      db.prepare(
        "UPDATE users SET email = ?, role = 'super_admin', organizer_approved = 1, account_status = 'active' WHERE id = ?"
      ).run(ownerEmail, reservedUser.id);
      ownerUser = db
        .prepare('SELECT * FROM users WHERE id = ?')
        .get(reservedUser.id) as Record<string, unknown>;
    } else {
      const ownerId = reservedUser
        ? `platform-owner-${crypto.createHash('sha256').update(ownerEmail).digest('hex').slice(0, 12)}`
        : 'platform-owner-super-admin';
      db.prepare(`
        INSERT INTO users (
          id, email, password_hash, role, full_name, wilaya, country,
          preferred_locale, organizer_approved, account_status, created_at
        ) VALUES (?, ?, '', 'super_admin', 'Platform Owner (Super Admin)', 'Algiers', 'Algeria', 'ar', 1, 'active', ?)
      `).run(ownerId, ownerEmail, now);
      ownerUser = db
        .prepare('SELECT * FROM users WHERE id = ?')
        .get(ownerId) as Record<string, unknown>;
    }
  } else if (ownerUser.role !== 'super_admin') {
    db.prepare(
      "UPDATE users SET role = 'super_admin', organizer_approved = 1, account_status = 'active' WHERE id = ?"
    ).run(String(ownerUser.id));
  }

  const ownerRoleRow = db
    .prepare('SELECT * FROM admin_roles WHERE lower(email) = ? OR user_id = ?')
    .get(ownerEmail, String(ownerUser.id)) as Record<string, unknown> | undefined;

  if (!ownerRoleRow) {
    const reservedRole = db
      .prepare("SELECT id FROM admin_roles WHERE id = 'admin-role-platform-owner'")
      .get() as { id: string } | undefined;
    const roleId = reservedRole
      ? `admin-role-owner-${crypto.createHash('sha256').update(ownerEmail).digest('hex').slice(0, 12)}`
      : 'admin-role-platform-owner';

    db.prepare(`
      INSERT INTO admin_roles (
        id, user_id, email, full_name, admin_role, permissions_json,
        is_active, is_platform_owner, invited_by, added_at, last_activity_at
      ) VALUES (?, ?, ?, ?, 'super_admin', ?, 1, 1, 'system_bootstrap', ?, NULL)
    `).run(
      roleId,
      String(ownerUser.id),
      ownerEmail,
      String(ownerUser.full_name || 'Platform Owner (Super Admin)'),
      allPermsJson,
      now
    );
  } else {
    db.prepare(`
      UPDATE admin_roles
      SET user_id = ?, email = ?, admin_role = 'super_admin', permissions_json = ?, is_active = 1, is_platform_owner = 1
      WHERE id = ?
    `).run(String(ownerUser.id), ownerEmail, allPermsJson, String(ownerRoleRow.id));
  }
}

function seedInitialData(db: DatabaseSync): void {
  const existingCampaignCount = (
    db.prepare('SELECT COUNT(*) AS cnt FROM campaigns').get() as { cnt: number }
  ).cnt;

  const insertCampaign = db.prepare(`
    INSERT INTO campaigns (
      id, public_code, organizer_id, organizer_name, category, country, wilaya,
      urgency, donation_type, title_en, title_fr, title_ar,
      summary_en, summary_fr, summary_ar, target_amount_dzd, pledged_amount_dzd,
      base_donors_count, household_dependents, beneficiaries_helped, status, is_featured,
      auto_check_score, verification_notes, image_url, verified_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertDoc = db.prepare(`
    INSERT INTO campaign_documents (id, campaign_id, label, filename, mime_type, uploaded_by, uploaded_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  if (existingCampaignCount === 0) {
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
        item.donorsCount,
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
  } else {
    // Ensure new housing seed case exists & base_donors_count is backfilled if 0 on seed records
    for (const item of INITIAL_VERIFIED_CASES) {
      const existing = db
        .prepare('SELECT id, base_donors_count, image_url, is_featured FROM campaigns WHERE id = ?')
        .get(item.id) as
        | { id: string; base_donors_count: number; image_url: string; is_featured: number }
        | undefined;
      if (!existing) {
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
          item.donorsCount,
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
      } else {
        if (Number(existing.base_donors_count) === 0 && item.donorsCount > 0) {
          db.prepare('UPDATE campaigns SET base_donors_count = ? WHERE id = ?').run(
            item.donorsCount,
            item.id
          );
        }
        const usesBuiltInAsset =
          !existing.image_url || existing.image_url.startsWith('/src/assets/images/');
        if (
          (usesBuiltInAsset && existing.image_url !== item.imageUrl) ||
          Boolean(existing.is_featured) !== Boolean(item.isFeatured)
        ) {
          db.prepare('UPDATE campaigns SET image_url = ?, is_featured = ? WHERE id = ?').run(
            usesBuiltInAsset ? item.imageUrl : existing.image_url,
            item.isFeatured ? 1 : 0,
            item.id
          );
        }
      }

      const existingDocsCount = (
        db
          .prepare('SELECT COUNT(*) AS cnt FROM campaign_documents WHERE campaign_id = ?')
          .get(item.id) as { cnt: number }
      ).cnt;
      if (existingDocsCount === 0 && item.documentCount > 0) {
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
    }
  }

  const existingReqCount = (
    db.prepare('SELECT COUNT(*) AS cnt FROM assistance_requests').get() as { cnt: number }
  ).cnt;
  if (existingReqCount === 0) {
    const insertReq = db.prepare(`
      INSERT INTO assistance_requests (
        id, reference_ticket, beneficiary_user_id, applicant_full_name, category, wilaya,
        requested_amount_dzd, household_size, situation_summary,
        private_contact_email, private_contact_phone, payout_method,
        payout_account_holder, payout_account_number, payout_bank_name,
        document_filename, linked_case_id, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertReq.run(
      'req-seed-101',
      'REQ-2026-101',
      null,
      'Nadia K. (Confidential)',
      'medical',
      'Blida',
      195000,
      4,
      'Pediatric respiratory equipment and outpatient medication support requested for winter season.',
      'intake-protected@example.org',
      '+213550000101',
      'ccp',
      'Nadia Khelifi',
      '00799999001845217790',
      'Algérie Poste CCP',
      null,
      null,
      'pending_review',
      '2026-11-24T10:30:00.000Z'
    );

    insertReq.run(
      'req-seed-102',
      'REQ-2026-102',
      'preview-beneficiary-001',
      'Youssef B. (Confidential)',
      'housing',
      'Tipaza',
      240000,
      6,
      'Essential wall waterproofing, safe wood shutters, and clean winter heating installation for a six-person rural household.',
      'beneficiary-tipaza@example.org',
      '+213550000102',
      'ccp',
      'Youssef Benali',
      '00799999004411223344',
      'Algérie Poste CCP',
      null,
      'case-alg-hsg-009',
      'fundraising',
      '2026-11-26T09:15:00.000Z'
    );
  }

  const existingTransfersCount = (
    db.prepare('SELECT COUNT(*) AS cnt FROM beneficiary_transfers').get() as { cnt: number }
  ).cnt;
  if (existingTransfersCount === 0) {
    db.prepare(`
      INSERT INTO beneficiary_transfers (
        id, reference_code, request_id, campaign_id, campaign_code,
        beneficiary_user_id, beneficiary_display_label, payout_method, masked_destination,
        amount_dzd, status, is_demo, provider_name, receipt_reference, admin_notes,
        initiated_by, created_at, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'trf-seed-001',
      'TRF-2026-1001',
      null,
      'case-alg-msq-007',
      'ALG-MSQ-007',
      null,
      'Ghardaia Community Waqf Committee',
      'bank_rib',
      '•••• 8842',
      210000,
      'completed',
      1,
      'Bank RIB Transfer (DEMO MODE)',
      'RCPT-TRF-2026-1001',
      'Simulated demonstration payout confirming mosque solar filtration disbursement.',
      'governance@sadaqati.dz',
      '2026-11-21T16:15:00.000Z',
      '2026-11-21T16:20:00.000Z'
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

function parsePermissionsJson(raw: unknown, role: AdminStaffRole): AdminPermission[] {
  if (role === 'super_admin') return [...ALL_ADMIN_PERMISSIONS];
  try {
    const parsed = JSON.parse(String(raw || '[]'));
    if (Array.isArray(parsed)) {
      return sanitizePermissionsForRole(role, parsed);
    }
  } catch {
    // ignore malformed json
  }
  return resolveEffectivePermissions(role);
}

function mapAdminRoleRow(row: Record<string, unknown>): AdminRoleRecord {
  const adminRole = (row.admin_role as AdminStaffRole) || 'moderator';
  return {
    id: String(row.id),
    userId: row.user_id ? String(row.user_id) : null,
    email: String(row.email),
    fullName: String(row.full_name),
    adminRole,
    permissions: parsePermissionsJson(row.permissions_json, adminRole),
    isActive: Boolean(row.is_active),
    isPlatformOwner: Boolean(row.is_platform_owner),
    invitedBy: row.invited_by ? String(row.invited_by) : null,
    addedAt: String(row.added_at),
    lastActivityAt: row.last_activity_at ? String(row.last_activity_at) : null,
  };
}

function mapAdminInvitationRow(row: Record<string, unknown>): AdminInvitationRecord {
  const assignedRole = row.assigned_role === 'moderator' ? 'moderator' : 'admin';
  const rawStatus = (row.status as AdminInvitationStatus) || 'pending';
  const isExpired =
    rawStatus === 'pending' && new Date(String(row.expires_at)).getTime() < Date.now();
  return {
    id: String(row.id),
    email: String(row.email),
    fullName: String(row.full_name),
    assignedRole,
    permissions: parsePermissionsJson(row.permissions_json, assignedRole),
    status: isExpired ? 'expired' : rawStatus,
    invitedByEmail: String(row.invited_by_email),
    expiresAt: String(row.expires_at),
    acceptedAt: row.accepted_at ? String(row.accepted_at) : null,
    createdAt: String(row.created_at),
  };
}

function mapUserRow(row: Record<string, unknown>, db?: DatabaseSync): UserProfile {
  const role = row.role as UserRole;
  const email = String(row.email).toLowerCase();
  let adminPermissions: AdminPermission[] | undefined;
  let isPlatformOwner = false;

  if (isStaffRole(role) && db) {
    const adminRow = db
      .prepare('SELECT * FROM admin_roles WHERE user_id = ? OR lower(email) = ?')
      .get(String(row.id), email) as Record<string, unknown> | undefined;
    if (adminRow) {
      adminPermissions = parsePermissionsJson(
        adminRow.permissions_json,
        (adminRow.admin_role as AdminStaffRole) || role
      );
      isPlatformOwner = Boolean(adminRow.is_platform_owner);
    } else {
      adminPermissions = resolveEffectivePermissions(role);
    }
  } else if (isStaffRole(role)) {
    adminPermissions = resolveEffectivePermissions(role);
  }

  return {
    id: String(row.id),
    email: String(row.email),
    role,
    adminPermissions,
    isPlatformOwner,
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

  const liveDonorRow = db
    .prepare(
      "SELECT COUNT(*) AS cnt FROM donations WHERE case_id = ? AND status IN ('recorded', 'verified_settlement')"
    )
    .get(id) as { cnt: number };

  const baseDonors = Number(row.base_donors_count || 0);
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
    donorsCount: baseDonors + Number(liveDonorRow.cnt || 0),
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

function mapAssistanceRequestRow(
  db: DatabaseSync,
  row: Record<string, unknown>,
  includePrivateApplicant: boolean
): AssistanceRequestRecord {
  const linkedCaseId = row.linked_case_id ? String(row.linked_case_id) : null;
  let linkedCaseCode: string | null = null;
  if (linkedCaseId) {
    const c = db
      .prepare('SELECT public_code FROM campaigns WHERE id = ?')
      .get(linkedCaseId) as { public_code: string } | undefined;
    linkedCaseCode = c?.public_code || null;
  }

  return {
    id: String(row.id),
    referenceTicket: String(row.reference_ticket),
    beneficiaryUserId: row.beneficiary_user_id ? String(row.beneficiary_user_id) : null,
    applicantFullName:
      includePrivateApplicant && row.applicant_full_name ? String(row.applicant_full_name) : null,
    category: row.category as CaseCategory,
    wilaya: String(row.wilaya),
    requestedAmountDzd: Number(row.requested_amount_dzd),
    householdSize: Number(row.household_size),
    situationSummary: String(row.situation_summary),
    payoutMethod: row.payout_method ? (String(row.payout_method) as PayoutMethod) : null,
    maskedPayoutAccount: row.payout_account_number
      ? maskAccountNumber(String(row.payout_account_number))
      : null,
    payoutBankName: row.payout_bank_name ? String(row.payout_bank_name) : null,
    documentFilename: row.document_filename ? String(row.document_filename) : null,
    linkedCaseId,
    linkedCaseCode,
    status: row.status as CaseStatus,
    createdAt: String(row.created_at),
  };
}

function mapTransferRow(row: Record<string, unknown>): BeneficiaryTransferRecord {
  return {
    id: String(row.id),
    referenceCode: String(row.reference_code),
    requestId: row.request_id ? String(row.request_id) : null,
    campaignId: row.campaign_id ? String(row.campaign_id) : null,
    campaignCode: row.campaign_code ? String(row.campaign_code) : null,
    beneficiaryUserId: row.beneficiary_user_id ? String(row.beneficiary_user_id) : null,
    beneficiaryDisplayLabel: String(row.beneficiary_display_label),
    payoutMethod: row.payout_method as PayoutMethod,
    maskedDestination: String(row.masked_destination),
    amountDzd: Number(row.amount_dzd),
    status: row.status as TransferStatus,
    isDemo: Boolean(row.is_demo),
    providerName: String(row.provider_name),
    receiptReference: String(row.receipt_reference),
    adminNotes: row.admin_notes ? String(row.admin_notes) : null,
    createdAt: String(row.created_at),
    completedAt: row.completed_at ? String(row.completed_at) : null,
  };
}

export function findUserByEmail(email: string): StoredUserRecord | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM users WHERE lower(email) = ?')
    .get(normalizeEmail(email)) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    profile: mapUserRow(row, db),
    passwordHash: String(row.password_hash),
  };
}

export function findUserById(userId: string): UserProfile | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as
    | Record<string, unknown>
    | undefined;
  return row ? mapUserRow(row, db) : null;
}

export function findStoredUserById(userId: string): StoredUserRecord | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as
    | Record<string, unknown>
    | undefined;
  if (!row) return null;
  return {
    profile: mapUserRow(row, db),
    passwordHash: String(row.password_hash),
  };
}

export function updateUserPasswordHash(userId: string, passwordHash: string): boolean {
  const db = getDb();
  const result = db
    .prepare('UPDATE users SET password_hash = ? WHERE id = ?')
    .run(passwordHash, userId);
  return Number(result.changes) > 0;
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

export function upsertMirroredUser(input: {
  id: string;
  email: string;
  role: UserRole;
  fullName: string;
  wilaya?: string | null;
  country?: string;
  preferredLocale?: Locale;
  organizerApproved?: boolean;
  accountStatus?: AccountStatus;
}): UserProfile {
  const db = getDb();
  const cleanEmail = normalizeEmail(input.email);
  const existingById = db.prepare('SELECT id FROM users WHERE id = ?').get(input.id) as
    | { id: string }
    | undefined;
  const existingByEmail = db
    .prepare('SELECT id FROM users WHERE lower(email) = ?')
    .get(cleanEmail) as { id: string } | undefined;

  const organizerApproved = (input.organizerApproved ?? input.role !== 'organizer') ? 1 : 0;
  const accountStatus: AccountStatus = input.accountStatus || 'active';

  if (existingById) {
    db.prepare(`
      UPDATE users
      SET role = ?, full_name = COALESCE(NULLIF(?, ''), full_name),
          organizer_approved = ?, account_status = ?
      WHERE id = ?
    `).run(input.role, input.fullName.trim(), organizerApproved, accountStatus, existingById.id);
    return findUserById(existingById.id)!;
  }

  if (existingByEmail) {
    db.prepare(`
      UPDATE users
      SET role = ?, full_name = COALESCE(NULLIF(?, ''), full_name),
          organizer_approved = ?, account_status = ?
      WHERE id = ?
    `).run(input.role, input.fullName.trim(), organizerApproved, accountStatus, existingByEmail.id);
    return findUserById(existingByEmail.id)!;
  }

  db.prepare(`
    INSERT INTO users (
      id, email, password_hash, role, full_name, wilaya, country,
      preferred_locale, organizer_approved, account_status, created_at
    ) VALUES (?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    input.id,
    cleanEmail,
    input.role,
    input.fullName.trim() || cleanEmail.split('@')[0] || 'Member',
    input.wilaya ?? null,
    input.country || 'Algeria',
    input.preferredLocale || 'ar',
    organizerApproved,
    accountStatus,
    new Date().toISOString()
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
  return rows.map((r) => mapUserRow(r, db));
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
       WHERE status IN ('verified', 'approved', 'fundraising', 'goal_reached', 'funded', 'transfer_completed')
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
  const clean = idOrCode.trim();
  if (!clean) return null;
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM campaigns WHERE LOWER(id) = LOWER(?) OR LOWER(public_code) = LOWER(?) LIMIT 1')
    .get(clean, clean) as Record<string, unknown> | undefined;
  return row ? mapCampaignRow(db, row, true) : null;
}

export function upsertMirroredCampaign(campaign: PublicBeneficiaryCase): PublicBeneficiaryCase {
  const db = getDb();
  const existing = getCampaignById(campaign.id) || getCampaignById(campaign.publicCode);
  if (existing) {
    const nextPledged = Math.max(existing.pledgedAmountDzd, Math.round(campaign.pledgedAmountDzd));
    const nextDonors = Math.max(existing.donorsCount, Math.round(campaign.donorsCount));
    db.prepare(`
      UPDATE campaigns
      SET pledged_amount_dzd = ?,
          base_donors_count = MAX(base_donors_count, ?),
          status = ?,
          is_featured = ?,
          verification_notes = COALESCE(?, verification_notes),
          image_url = COALESCE(?, image_url)
      WHERE id = ?
    `).run(
      nextPledged,
      nextDonors,
      campaign.status,
      campaign.isFeatured ? 1 : 0,
      campaign.verificationNotes || null,
      campaign.imageUrl || null,
      existing.id
    );
    return getCampaignById(existing.id) || { ...existing, ...campaign, pledgedAmountDzd: nextPledged, donorsCount: nextDonors };
  }

  const now = new Date().toISOString();
  db.prepare(`
    INSERT OR IGNORE INTO campaigns (
      id, public_code, organizer_id, organizer_name, category, country, wilaya,
      urgency, donation_type, title_en, title_fr, title_ar,
      summary_en, summary_fr, summary_ar, target_amount_dzd, pledged_amount_dzd,
      base_donors_count, household_dependents, beneficiaries_helped, status, is_featured,
      auto_check_score, verification_notes, image_url, verified_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    campaign.id,
    campaign.publicCode,
    campaign.organizerId || null,
    campaign.organizerName || 'Sadaqati Verified Desk',
    campaign.category,
    campaign.country || 'Algeria',
    campaign.wilaya || 'Algiers',
    campaign.urgency || 'normal',
    campaign.donationType || 'both',
    campaign.title.en,
    campaign.title.fr,
    campaign.title.ar,
    campaign.summary.en,
    campaign.summary.fr,
    campaign.summary.ar,
    Math.max(1, Math.round(campaign.targetAmountDzd)),
    Math.max(0, Math.round(campaign.pledgedAmountDzd)),
    Math.max(0, Math.round(campaign.donorsCount)),
    Math.max(1, Math.round(campaign.householdDependents)),
    Math.max(1, Math.round(campaign.beneficiariesHelped || campaign.householdDependents)),
    campaign.status,
    campaign.isFeatured ? 1 : 0,
    campaign.autoCheckScore ?? 95,
    campaign.verificationNotes || null,
    campaign.imageUrl || '/src/assets/images/hero_algeria_solidarity_1795735338721.jpg',
    campaign.verifiedAt || now.slice(0, 10),
    campaign.createdAt || now
  );

  return getCampaignById(campaign.id) || campaign;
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
      base_donors_count, household_dependents, beneficiaries_helped, status, is_featured,
      auto_check_score, verification_notes, image_url, verified_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, 'pending_review', 0, ?, NULL, ?, ?, ?)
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

  if (input.status === 'recorded' || input.status === 'verified_settlement') {
    db.prepare(
      'UPDATE campaigns SET pledged_amount_dzd = pledged_amount_dzd + ? WHERE id = ?'
    ).run(Math.round(input.amountDzd), input.caseId);

    const updated = getCampaignById(input.caseId)!;
    if (
      updated.pledgedAmountDzd >= updated.targetAmountDzd &&
      (updated.status === 'verified' || updated.status === 'approved' || updated.status === 'fundraising')
    ) {
      const nextStatus = updated.status === 'fundraising' ? 'goal_reached' : 'funded';
      db.prepare('UPDATE campaigns SET status = ? WHERE id = ?').run(nextStatus, input.caseId);
      db.prepare('UPDATE assistance_requests SET status = ? WHERE linked_case_id = ? AND status IN (?, ?)').run(
        'goal_reached',
        input.caseId,
        'fundraising',
        'verified'
      );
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
    .prepare('SELECT * FROM donations ORDER BY created_at DESC LIMIT 200')
    .all() as Array<Record<string, unknown>>;
  return rows.map(mapDonationRow);
}

export function createAssistanceRequestRecord(input: {
  id: string;
  referenceTicket: string;
  beneficiaryUserId: string | null;
  applicantFullName?: string | null;
  category: CaseCategory;
  wilaya: string;
  requestedAmountDzd: number;
  householdSize: number;
  situationSummary: string;
  privateContactEmail: string;
  privateContactPhone: string;
  payoutMethod?: PayoutMethod | null;
  payoutAccountHolder?: string | null;
  payoutAccountNumber?: string | null;
  payoutBankName?: string | null;
  documentFilename: string | null;
}): AssistanceRequestRecord {
  const db = getDb();
  const createdAt = new Date().toISOString();
  db.prepare(`
    INSERT INTO assistance_requests (
      id, reference_ticket, beneficiary_user_id, applicant_full_name, category, wilaya,
      requested_amount_dzd, household_size, situation_summary,
      private_contact_email, private_contact_phone, payout_method,
      payout_account_holder, payout_account_number, payout_bank_name,
      document_filename, linked_case_id, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'pending_review', ?)
  `).run(
    input.id,
    input.referenceTicket,
    input.beneficiaryUserId,
    input.applicantFullName ? input.applicantFullName.trim() : null,
    input.category,
    input.wilaya,
    Math.round(input.requestedAmountDzd),
    input.householdSize,
    input.situationSummary.trim(),
    input.privateContactEmail.trim(),
    input.privateContactPhone.trim(),
    input.payoutMethod || null,
    input.payoutAccountHolder ? input.payoutAccountHolder.trim() : null,
    input.payoutAccountNumber ? input.payoutAccountNumber.replace(/[\s-]/g, '').trim() : null,
    input.payoutBankName ? input.payoutBankName.trim() : null,
    input.documentFilename,
    createdAt
  );

  return {
    id: input.id,
    referenceTicket: input.referenceTicket,
    beneficiaryUserId: input.beneficiaryUserId,
    applicantFullName: input.applicantFullName ? input.applicantFullName.trim() : null,
    category: input.category,
    wilaya: input.wilaya,
    requestedAmountDzd: Math.round(input.requestedAmountDzd),
    householdSize: input.householdSize,
    situationSummary: input.situationSummary.trim(),
    payoutMethod: input.payoutMethod || null,
    maskedPayoutAccount: input.payoutAccountNumber
      ? maskAccountNumber(input.payoutAccountNumber)
      : null,
    payoutBankName: input.payoutBankName ? input.payoutBankName.trim() : null,
    documentFilename: input.documentFilename,
    linkedCaseId: null,
    linkedCaseCode: null,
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

  return rows.map((r) => mapAssistanceRequestRow(db, r, true));
}

export function listAssistanceRequestsForAdmin(): AssistanceRequestRecord[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM assistance_requests ORDER BY created_at DESC')
    .all() as Array<Record<string, unknown>>;

  return rows.map((r) => mapAssistanceRequestRow(db, r, true));
}

export function upsertMirroredAssistanceRequest(
  row: Record<string, unknown>
): AssistanceRequestRecord | null {
  const db = getDb();
  const id = row.id ? String(row.id) : '';
  const ticket = row.reference_ticket ? String(row.reference_ticket) : '';
  if (!id || !ticket) return null;

  const existing = db
    .prepare('SELECT id, status, linked_case_id FROM assistance_requests WHERE id = ? OR reference_ticket = ?')
    .get(id, ticket) as { id: string; status: string; linked_case_id: string | null } | undefined;

  if (existing) {
    const nextStatus = row.status ? String(row.status) : existing.status;
    const nextLinkedCaseId = row.linked_case_id ? String(row.linked_case_id) : existing.linked_case_id;
    db.prepare('UPDATE assistance_requests SET status = ?, linked_case_id = ? WHERE id = ?').run(
      nextStatus,
      nextLinkedCaseId,
      existing.id
    );
    const updated = db
      .prepare('SELECT * FROM assistance_requests WHERE id = ?')
      .get(existing.id) as Record<string, unknown>;
    return mapAssistanceRequestRow(db, updated, true);
  }

  db.prepare(`
    INSERT OR IGNORE INTO assistance_requests (
      id, reference_ticket, beneficiary_user_id, applicant_full_name, category, wilaya,
      requested_amount_dzd, household_size, situation_summary,
      private_contact_email, private_contact_phone, payout_method,
      payout_account_holder, payout_account_number, payout_bank_name,
      document_filename, linked_case_id, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    ticket,
    row.beneficiary_user_id ? String(row.beneficiary_user_id) : null,
    row.applicant_full_name ? String(row.applicant_full_name) : null,
    String(row.category || 'general_sadaqah'),
    String(row.wilaya || 'Algiers'),
    Math.max(1, Math.round(Number(row.requested_amount_dzd || 0))),
    Math.max(1, Math.round(Number(row.household_size || 1))),
    String(row.situation_summary || ''),
    String(row.private_contact_email || 'confidential@example.org'),
    String(row.private_contact_phone || '+213000000000'),
    row.payout_method ? String(row.payout_method) : null,
    row.payout_account_holder ? String(row.payout_account_holder) : null,
    row.payout_account_number ? String(row.payout_account_number) : null,
    row.payout_bank_name ? String(row.payout_bank_name) : null,
    row.document_filename ? String(row.document_filename) : null,
    row.linked_case_id ? String(row.linked_case_id) : null,
    String(row.status || 'pending_review'),
    String(row.created_at || new Date().toISOString())
  );

  const inserted = db
    .prepare('SELECT * FROM assistance_requests WHERE id = ?')
    .get(id) as Record<string, unknown> | undefined;
  return inserted ? mapAssistanceRequestRow(db, inserted, true) : null;
}

export function listRecentApprovedRequestsPublic(limit = 6): RecentApprovedRequestSummary[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, reference_ticket, category, wilaya, requested_amount_dzd, status, created_at
       FROM assistance_requests
       WHERE status IN ('approved', 'verified', 'fundraising', 'goal_reached', 'funded', 'transfer_completed')
       ORDER BY created_at DESC
       LIMIT ?`
    )
    .all(limit) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    referenceTicket: String(r.reference_ticket),
    category: r.category as CaseCategory,
    wilaya: String(r.wilaya),
    requestedAmountDzd: Number(r.requested_amount_dzd),
    status: r.status as CaseStatus,
    createdAt: String(r.created_at),
  }));
}

export function getPrivateRequestById(requestId: string): PrivateAssistanceRecord | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM assistance_requests WHERE id = ?')
    .get(requestId) as Record<string, unknown> | undefined;
  if (!row) return null;
  const base = mapAssistanceRequestRow(db, row, true);
  return {
    ...base,
    privateContactEmail: String(row.private_contact_email),
    privateContactPhone: String(row.private_contact_phone),
    rawPayoutAccountNumber: row.payout_account_number ? String(row.payout_account_number) : null,
  };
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

  const now = new Date().toISOString();
  const category = row.category as CaseCategory;
  const wilaya = String(row.wilaya);
  const caseId = `case-${newPublicCode.toLowerCase()}`;
  const coverImage =
    category === 'housing'
      ? '/src/assets/images/housing_family_aid_1796414274492.jpg'
      : category === 'education'
        ? '/src/assets/images/case_education_study_1795735338261.jpg'
        : category === 'food_relief'
          ? '/src/assets/images/case_food_cooperative_1795735339000.jpg'
          : '/src/assets/images/case_medical_clinic_1795735337831.jpg';

  db.prepare(`
    INSERT INTO campaigns (
      id, public_code, organizer_id, organizer_name, category, country, wilaya,
      urgency, donation_type, title_en, title_fr, title_ar,
      summary_en, summary_fr, summary_ar, target_amount_dzd, pledged_amount_dzd,
      base_donors_count, household_dependents, beneficiaries_helped, status, is_featured,
      auto_check_score, verification_notes, image_url, verified_at, created_at
    ) VALUES (?, ?, NULL, ?, ?, 'Algeria', ?, 'urgent', 'zakat', ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, 'fundraising', 0, 92, ?, ?, ?, ?)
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
    'Verified from confidential intake after identity, document, and payout account review.',
    coverImage,
    now.slice(0, 10),
    now
  );

  db.prepare('UPDATE assistance_requests SET status = ?, linked_case_id = ? WHERE id = ?').run(
    'fundraising',
    caseId,
    reqId
  );

  const updatedRow = db.prepare('SELECT * FROM assistance_requests WHERE id = ?').get(reqId) as Record<
    string,
    unknown
  >;

  return {
    verifiedCase: getCampaignById(caseId)!,
    request: mapAssistanceRequestRow(db, updatedRow, true),
  };
}

export function rejectAssistanceRequest(requestId: string): AssistanceRequestRecord | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM assistance_requests WHERE id = ?').get(requestId) as
    | Record<string, unknown>
    | undefined;
  if (!row) return null;

  db.prepare(`UPDATE assistance_requests SET status = 'rejected' WHERE id = ?`).run(requestId);
  const updatedRow = db.prepare('SELECT * FROM assistance_requests WHERE id = ?').get(requestId) as Record<
    string,
    unknown
  >;
  return mapAssistanceRequestRow(db, updatedRow, true);
}

export function createBeneficiaryTransfer(input: {
  id: string;
  referenceCode: string;
  receiptReference: string;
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
  adminNotes: string | null;
  initiatedBy: string;
}): BeneficiaryTransferRecord {
  const db = getDb();
  const createdAt = new Date().toISOString();
  const completedAt = input.status === 'completed' ? createdAt : null;

  db.prepare(`
    INSERT INTO beneficiary_transfers (
      id, reference_code, request_id, campaign_id, campaign_code,
      beneficiary_user_id, beneficiary_display_label, payout_method,
      masked_destination, amount_dzd, status, is_demo, provider_name,
      receipt_reference, admin_notes, initiated_by, created_at, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    input.id,
    input.referenceCode,
    input.requestId,
    input.campaignId,
    input.campaignCode,
    input.beneficiaryUserId,
    input.beneficiaryDisplayLabel.trim(),
    input.payoutMethod,
    input.maskedDestination,
    Math.round(input.amountDzd),
    input.status,
    input.isDemo ? 1 : 0,
    input.providerName,
    input.receiptReference,
    input.adminNotes,
    input.initiatedBy,
    createdAt,
    completedAt
  );

  if (input.status === 'completed') {
    if (input.requestId) {
      db.prepare("UPDATE assistance_requests SET status = 'transfer_completed' WHERE id = ?").run(
        input.requestId
      );
    }
    if (input.campaignId) {
      db.prepare("UPDATE campaigns SET status = 'transfer_completed' WHERE id = ?").run(
        input.campaignId
      );
    }
  }

  const row = db
    .prepare('SELECT * FROM beneficiary_transfers WHERE id = ?')
    .get(input.id) as Record<string, unknown>;
  return mapTransferRow(row);
}

export function listBeneficiaryTransfers(): BeneficiaryTransferRecord[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM beneficiary_transfers ORDER BY created_at DESC LIMIT 200')
    .all() as Array<Record<string, unknown>>;
  return rows.map(mapTransferRow);
}

export function listTransfersForBeneficiary(userId: string): BeneficiaryTransferRecord[] {
  const db = getDb();
  const rows =
    userId === 'preview-beneficiary-001'
      ? (db
          .prepare('SELECT * FROM beneficiary_transfers ORDER BY created_at DESC LIMIT 50')
          .all() as Array<Record<string, unknown>>)
      : (db
          .prepare('SELECT * FROM beneficiary_transfers WHERE beneficiary_user_id = ? ORDER BY created_at DESC')
          .all(userId) as Array<Record<string, unknown>>);
  return rows.map(mapTransferRow);
}

export function updateBeneficiaryTransferStatus(
  transferId: string,
  status: TransferStatus,
  adminNotes?: string | null
): BeneficiaryTransferRecord | null {
  const db = getDb();
  const existing = db
    .prepare('SELECT * FROM beneficiary_transfers WHERE id = ?')
    .get(transferId) as Record<string, unknown> | undefined;
  if (!existing) return null;

  const completedAt = status === 'completed' ? new Date().toISOString() : null;
  const nextNotes = adminNotes !== undefined ? adminNotes : existing.admin_notes;

  db.prepare(
    'UPDATE beneficiary_transfers SET status = ?, admin_notes = ?, completed_at = COALESCE(?, completed_at) WHERE id = ?'
  ).run(status, nextNotes ? String(nextNotes) : null, completedAt, transferId);

  if (status === 'completed') {
    if (existing.request_id) {
      db.prepare("UPDATE assistance_requests SET status = 'transfer_completed' WHERE id = ?").run(
        String(existing.request_id)
      );
    }
    if (existing.campaign_id) {
      db.prepare("UPDATE campaigns SET status = 'transfer_completed' WHERE id = ?").run(
        String(existing.campaign_id)
      );
    }
  }

  const updated = db
    .prepare('SELECT * FROM beneficiary_transfers WHERE id = ?')
    .get(transferId) as Record<string, unknown>;
  return mapTransferRow(updated);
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
        COALESCE(SUM(CASE WHEN status IN ('verified', 'approved', 'fundraising', 'goal_reached', 'funded', 'transfer_completed', 'closed') THEN pledged_amount_dzd ELSE 0 END), 0) AS total_collected,
        COALESCE(SUM(CASE WHEN status IN ('verified', 'approved', 'fundraising', 'goal_reached', 'funded', 'transfer_completed', 'closed') THEN 1 ELSE 0 END), 0) AS verified_count,
        COALESCE(SUM(CASE WHEN status IN ('goal_reached', 'funded', 'transfer_completed', 'closed') THEN 1 ELSE 0 END), 0) AS completed_count,
        COALESCE(SUM(CASE WHEN status IN ('verified', 'approved', 'fundraising', 'goal_reached', 'funded', 'transfer_completed', 'closed') THEN beneficiaries_helped ELSE 0 END), 0) AS beneficiaries_helped,
        COALESCE(SUM(CASE WHEN status IN ('verified', 'approved', 'fundraising', 'goal_reached', 'funded', 'transfer_completed', 'closed') THEN base_donors_count ELSE 0 END), 0) AS base_donors
      FROM campaigns
    `)
    .get() as Record<string, number>;

  const spentRow = db
    .prepare('SELECT COALESCE(SUM(amount_spent_dzd), 0) AS total_spent FROM campaign_updates')
    .get() as { total_spent: number };

  const transferAgg = db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN status = 'completed' THEN amount_dzd ELSE 0 END), 0) AS completed_amount,
        COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0) AS completed_transfers
      FROM beneficiary_transfers
    `)
    .get() as { completed_amount: number; completed_transfers: number };

  const reqAgg = db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN status = 'pending_review' THEN 1 ELSE 0 END), 0) AS pending_req,
        COALESCE(SUM(CASE WHEN status IN ('approved', 'verified', 'fundraising', 'goal_reached', 'funded', 'transfer_completed') THEN 1 ELSE 0 END), 0) AS approved_req
      FROM assistance_requests
    `)
    .get() as { pending_req: number; approved_req: number };

  const donationCountRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM donations')
    .get() as { cnt: number };

  return {
    totalCollectedDzd: Number(agg.total_collected || 0),
    totalDistributedDzd: Number(spentRow.total_spent || 0) + Number(transferAgg.completed_amount || 0),
    verifiedCampaignsCount: Number(agg.verified_count || 0),
    completedCampaignsCount: Number(agg.completed_count || 0),
    beneficiariesHelpedCount: Number(agg.beneficiaries_helped || 0),
    totalDonorsCount: Number(agg.base_donors || 0) + Number(donationCountRow.cnt || 0),
    pendingRequestsCount: Number(reqAgg.pending_req || 0),
    approvedRequestsCount: Number(reqAgg.approved_req || 0),
    completedTransfersCount: Number(transferAgg.completed_transfers || 0),
  };
}

function mapFeedbackRow(row: Record<string, unknown>): FeedbackRecord {
  return {
    id: String(row.id),
    name: row.name ? String(row.name) : null,
    rating: Number(row.rating),
    category: row.category as FeedbackCategory,
    message: String(row.message),
    createdAt: String(row.created_at),
    status: (row.status as FeedbackStatus) || 'pending',
  };
}

export function createFeedback(input: {
  id?: string;
  name: string | null;
  rating: number;
  category: FeedbackCategory;
  message: string;
}): FeedbackRecord {
  const db = getDb();
  const id = input.id || crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const cleanName = input.name && input.name.trim().length > 0 ? input.name.trim() : null;
  const cleanMessage = input.message.trim();

  db.prepare(`
    INSERT INTO feedback (id, name, rating, category, message, created_at, status)
    VALUES (?, ?, ?, ?, ?, ?, 'pending')
  `).run(id, cleanName, input.rating, input.category, cleanMessage, createdAt);

  return {
    id,
    name: cleanName,
    rating: input.rating,
    category: input.category,
    message: cleanMessage,
    createdAt,
    status: 'pending',
  };
}

export function listAllFeedback(): FeedbackRecord[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM feedback ORDER BY created_at DESC LIMIT 500')
    .all() as Array<Record<string, unknown>>;
  return rows.map(mapFeedbackRow);
}

export function updateFeedbackStatus(
  id: string,
  status: FeedbackStatus
): FeedbackRecord | null {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM feedback WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) return null;

  db.prepare('UPDATE feedback SET status = ? WHERE id = ?').run(status, id);
  const updated = db.prepare('SELECT * FROM feedback WHERE id = ?').get(id) as Record<
    string,
    unknown
  >;
  return mapFeedbackRow(updated);
}

export function deleteFeedback(id: string): boolean {
  const db = getDb();
  const result = db.prepare('DELETE FROM feedback WHERE id = ?').run(id);
  return Number(result.changes) > 0;
}

// --- Super Administrator & RBAC Management Functions ---

export function isOwnerPasswordClaimed(): boolean {
  const db = getDb();
  const ownerEmail = getPlatformOwnerEmail();
  const row = db
    .prepare('SELECT password_hash FROM users WHERE lower(email) = ?')
    .get(ownerEmail) as { password_hash?: string } | undefined;
  return Boolean(row?.password_hash && row.password_hash.includes(':'));
}

export function claimPlatformOwnerPassword(
  passwordHash: string,
  fullName?: string
): UserProfile {
  const db = getDb();
  const ownerEmail = getPlatformOwnerEmail();
  const existing = db
    .prepare('SELECT * FROM users WHERE lower(email) = ?')
    .get(ownerEmail) as Record<string, unknown> | undefined;
  const cleanName = fullName && fullName.trim().length >= 2 ? fullName.trim() : null;

  if (existing) {
    db.prepare(
      "UPDATE users SET password_hash = ?, full_name = COALESCE(?, full_name), role = 'super_admin', organizer_approved = 1, account_status = 'active' WHERE id = ?"
    ).run(passwordHash, cleanName, String(existing.id));
    if (cleanName) {
      db.prepare('UPDATE admin_roles SET full_name = ? WHERE lower(email) = ?').run(
        cleanName,
        ownerEmail
      );
    }
    return findUserById(String(existing.id))!;
  }

  ensurePlatformOwnerBootstrap(db);
  return claimPlatformOwnerPassword(passwordHash, fullName);
}

export function listAdminRoles(): AdminRoleRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      'SELECT * FROM admin_roles ORDER BY is_platform_owner DESC, added_at DESC'
    )
    .all() as Array<Record<string, unknown>>;
  return rows.map(mapAdminRoleRow);
}

export function findAdminRoleById(id: string): AdminRoleRecord | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM admin_roles WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  return row ? mapAdminRoleRow(row) : null;
}

export function findAdminRoleByEmailOrUserId(
  email: string,
  userId?: string | null
): AdminRoleRecord | null {
  const db = getDb();
  const row = userId
    ? (db
        .prepare('SELECT * FROM admin_roles WHERE user_id = ? OR lower(email) = ?')
        .get(userId, normalizeEmail(email)) as Record<string, unknown> | undefined)
    : (db
        .prepare('SELECT * FROM admin_roles WHERE lower(email) = ?')
        .get(normalizeEmail(email)) as Record<string, unknown> | undefined);
  return row ? mapAdminRoleRow(row) : null;
}

export function ensurePreviewAdminRole(profile: UserProfile): AdminRoleRecord | null {
  if (!isStaffRole(profile.role)) return null;
  const db = getDb();
  const email = normalizeEmail(profile.email);
  const existing = findAdminRoleByEmailOrUserId(email, profile.id);
  if (existing) return existing;

  const perms = resolveEffectivePermissions(profile.role);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO admin_roles (
      id, user_id, email, full_name, admin_role, permissions_json,
      is_active, is_platform_owner, invited_by, added_at, last_activity_at
    ) VALUES (?, ?, ?, ?, ?, ?, 1, 0, 'preview_session', ?, ?)
  `).run(
    id,
    profile.id,
    email,
    profile.fullName,
    profile.role === 'super_admin' ? 'admin' : profile.role,
    JSON.stringify(perms),
    now,
    now
  );
  return findAdminRoleById(id);
}

export function touchAdminActivity(email: string): void {
  const db = getDb();
  db.prepare('UPDATE admin_roles SET last_activity_at = ? WHERE lower(email) = ?').run(
    new Date().toISOString(),
    normalizeEmail(email)
  );
}

export function listAdminInvitations(): AdminInvitationRecord[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM admin_invitations ORDER BY created_at DESC LIMIT 100')
    .all() as Array<Record<string, unknown>>;
  return rows.map(mapAdminInvitationRow);
}

export function createAdminInvitation(input: {
  id?: string;
  email: string;
  fullName: string;
  assignedRole: 'admin' | 'moderator';
  permissions: AdminPermission[];
  tokenHash: string;
  invitedByUserId: string;
  invitedByEmail: string;
  expiresAt: string;
  createdAt?: string;
}): AdminInvitationRecord {
  const db = getDb();
  const id = input.id || crypto.randomUUID();
  const now = input.createdAt || new Date().toISOString();
  const email = normalizeEmail(input.email);
  const sanitized = sanitizePermissionsForRole(input.assignedRole, input.permissions);

  // Revoke any older pending invitations for the same email so only the newest invite token is active
  db.prepare(
    "UPDATE admin_invitations SET status = 'revoked' WHERE lower(email) = ? AND status = 'pending'"
  ).run(email);

  db.prepare(`
    INSERT INTO admin_invitations (
      id, email, full_name, assigned_role, permissions_json, token_hash,
      status, invited_by_user_id, invited_by_email, expires_at, accepted_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, NULL, ?)
  `).run(
    id,
    email,
    input.fullName.trim(),
    input.assignedRole,
    JSON.stringify(sanitized),
    input.tokenHash,
    input.invitedByUserId,
    normalizeEmail(input.invitedByEmail),
    input.expiresAt,
    now
  );

  const row = db
    .prepare('SELECT * FROM admin_invitations WHERE id = ?')
    .get(id) as Record<string, unknown>;
  return mapAdminInvitationRow(row);
}

export function findAdminInvitationByTokenHash(tokenHash: string): AdminInvitationRecord | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM admin_invitations WHERE token_hash = ?')
    .get(tokenHash) as Record<string, unknown> | undefined;
  return row ? mapAdminInvitationRow(row) : null;
}

export function upsertMirroredAdminInvitation(
  row: Record<string, unknown>,
  tokenHashOverride?: string
): AdminInvitationRecord | null {
  const id = String(row.id || '').trim();
  const tokenHash = String(tokenHashOverride || row.token_hash || '').trim();
  if (!id || !tokenHash) return null;

  const db = getDb();
  const assignedRole = row.assigned_role === 'moderator' ? 'moderator' : 'admin';
  const rawPerms = row.permissions ?? row.permissions_json;
  const parsedPerms = Array.isArray(rawPerms)
    ? sanitizePermissionsForRole(assignedRole, rawPerms)
    : parsePermissionsJson(rawPerms, assignedRole);
  const permsJson = JSON.stringify(parsedPerms);
  const email = normalizeEmail(String(row.email || ''));
  const fullName = String(row.full_name || 'Invited Administrator').trim();
  const status = String(row.status || 'pending');
  const invitedByUserId = row.invited_by_user_id ? String(row.invited_by_user_id) : null;
  const invitedByEmail = normalizeEmail(String(row.invited_by_email || ''));
  const expiresAt = String(row.expires_at || new Date().toISOString());
  const acceptedAt = row.accepted_at ? String(row.accepted_at) : null;
  const createdAt = String(row.created_at || new Date().toISOString());

  const existing = db
    .prepare('SELECT id FROM admin_invitations WHERE id = ? OR token_hash = ? LIMIT 1')
    .get(id, tokenHash) as { id: string } | undefined;

  if (existing) {
    db.prepare(`
      UPDATE admin_invitations
      SET email = ?, full_name = ?, assigned_role = ?, permissions_json = ?,
          status = ?, expires_at = ?, accepted_at = COALESCE(?, accepted_at)
      WHERE id = ?
    `).run(email, fullName, assignedRole, permsJson, status, expiresAt, acceptedAt, existing.id);
    const updated = db
      .prepare('SELECT * FROM admin_invitations WHERE id = ?')
      .get(existing.id) as Record<string, unknown>;
    return mapAdminInvitationRow(updated);
  }

  db.prepare(`
    INSERT INTO admin_invitations (
      id, email, full_name, assigned_role, permissions_json, token_hash,
      status, invited_by_user_id, invited_by_email, expires_at, accepted_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    email,
    fullName,
    assignedRole,
    permsJson,
    tokenHash,
    status,
    invitedByUserId,
    invitedByEmail,
    expiresAt,
    acceptedAt,
    createdAt
  );

  const inserted = db
    .prepare('SELECT * FROM admin_invitations WHERE id = ?')
    .get(id) as Record<string, unknown> | undefined;
  return inserted ? mapAdminInvitationRow(inserted) : null;
}

export function upsertMirroredAdminRole(row: Record<string, unknown>): AdminRoleRecord | null {
  const email = normalizeEmail(String(row.email || ''));
  if (!email) return null;

  const db = getDb();
  const id = String(row.id || crypto.randomUUID());
  const userId = row.user_id ? String(row.user_id) : null;
  const ownerEmail = getPlatformOwnerEmail();
  const isOwner = email === ownerEmail && Boolean(row.is_platform_owner);
  const adminRole: AdminStaffRole = isOwner
    ? 'super_admin'
    : row.admin_role === 'moderator'
      ? 'moderator'
      : 'admin';
  const rawPerms = row.permissions ?? row.permissions_json;
  const parsedPerms =
    adminRole === 'super_admin'
      ? [...ALL_ADMIN_PERMISSIONS]
      : Array.isArray(rawPerms)
        ? sanitizePermissionsForRole(adminRole, rawPerms)
        : parsePermissionsJson(rawPerms, adminRole);
  const permsJson = JSON.stringify(parsedPerms);
  const fullName = String(row.full_name || 'Administrator').trim();
  const isActive = row.is_active !== undefined ? (row.is_active ? 1 : 0) : 1;
  const invitedBy = row.invited_by ? String(row.invited_by) : null;
  const addedAt = String(row.added_at || new Date().toISOString());
  const lastActivityAt = row.last_activity_at ? String(row.last_activity_at) : null;

  const existing = userId
    ? (db
        .prepare('SELECT id FROM admin_roles WHERE lower(email) = ? OR user_id = ? OR id = ? LIMIT 1')
        .get(email, userId, id) as { id: string } | undefined)
    : (db
        .prepare('SELECT id FROM admin_roles WHERE lower(email) = ? OR id = ? LIMIT 1')
        .get(email, id) as { id: string } | undefined);

  if (existing) {
    db.prepare(`
      UPDATE admin_roles
      SET user_id = COALESCE(?, user_id),
          full_name = ?,
          admin_role = ?,
          permissions_json = ?,
          is_active = ?,
          is_platform_owner = ?,
          invited_by = COALESCE(?, invited_by),
          last_activity_at = COALESCE(?, last_activity_at)
      WHERE id = ?
    `).run(
      userId,
      fullName,
      adminRole,
      permsJson,
      isActive,
      isOwner ? 1 : 0,
      invitedBy,
      lastActivityAt,
      existing.id
    );
    return findAdminRoleById(existing.id);
  }

  db.prepare(`
    INSERT INTO admin_roles (
      id, user_id, email, full_name, admin_role, permissions_json,
      is_active, is_platform_owner, invited_by, added_at, last_activity_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    userId,
    email,
    fullName,
    adminRole,
    permsJson,
    isActive,
    isOwner ? 1 : 0,
    invitedBy,
    addedAt,
    lastActivityAt
  );

  return findAdminRoleById(id);
}

export function acceptAdminInvitationForUser(input: {
  invitationId: string;
  userId: string;
  email: string;
  fullName: string;
}): AdminRoleRecord | null {
  const db = getDb();
  const invRow = db
    .prepare('SELECT * FROM admin_invitations WHERE id = ?')
    .get(input.invitationId) as Record<string, unknown> | undefined;
  if (!invRow || invRow.status !== 'pending') return null;

  const expiresMs = new Date(String(invRow.expires_at)).getTime();
  if (Number.isFinite(expiresMs) && expiresMs < Date.now()) {
    db.prepare("UPDATE admin_invitations SET status = 'expired' WHERE id = ?").run(
      input.invitationId
    );
    return null;
  }

  const assignedRole = invRow.assigned_role === 'moderator' ? 'moderator' : 'admin';
  const permissions = parsePermissionsJson(invRow.permissions_json, assignedRole);
  const now = new Date().toISOString();
  const email = normalizeEmail(input.email);

  db.prepare("UPDATE admin_invitations SET status = 'accepted', accepted_at = ? WHERE id = ?").run(
    now,
    input.invitationId
  );

  db.prepare(
    "UPDATE users SET role = ?, full_name = COALESCE(NULLIF(?, ''), full_name), organizer_approved = 1, account_status = 'active' WHERE id = ?"
  ).run(assignedRole, input.fullName.trim(), input.userId);

  const existingRole = db
    .prepare('SELECT id FROM admin_roles WHERE lower(email) = ? OR user_id = ?')
    .get(email, input.userId) as { id: string } | undefined;

  if (existingRole) {
    db.prepare(`
      UPDATE admin_roles
      SET user_id = ?, full_name = ?, admin_role = ?, permissions_json = ?, is_active = 1, invited_by = ?, last_activity_at = ?
      WHERE id = ?
    `).run(
      input.userId,
      input.fullName.trim(),
      assignedRole,
      JSON.stringify(permissions),
      String(invRow.invited_by_email),
      now,
      existingRole.id
    );
    return findAdminRoleById(existingRole.id);
  }

  const roleId = crypto.randomUUID();
  db.prepare(`
    INSERT INTO admin_roles (
      id, user_id, email, full_name, admin_role, permissions_json,
      is_active, is_platform_owner, invited_by, added_at, last_activity_at
    ) VALUES (?, ?, ?, ?, ?, ?, 1, 0, ?, ?, ?)
  `).run(
    roleId,
    input.userId,
    email,
    input.fullName.trim(),
    assignedRole,
    JSON.stringify(permissions),
    String(invRow.invited_by_email),
    now,
    now
  );
  return findAdminRoleById(roleId);
}

export function revokeAdminInvitation(id: string): boolean {
  const db = getDb();
  const res = db
    .prepare("UPDATE admin_invitations SET status = 'revoked' WHERE id = ? AND status = 'pending'")
    .run(id);
  return Number(res.changes) > 0;
}

export function updateAdminRoleRecord(
  id: string,
  patch: {
    adminRole?: 'admin' | 'moderator';
    permissions?: AdminPermission[];
    isActive?: boolean;
  }
): AdminRoleRecord | null {
  const db = getDb();
  const existing = findAdminRoleById(id);
  if (!existing || existing.isPlatformOwner || existing.adminRole === 'super_admin') {
    return null;
  }

  const nextRole: 'admin' | 'moderator' =
    patch.adminRole === 'moderator'
      ? 'moderator'
      : patch.adminRole === 'admin'
        ? 'admin'
        : existing.adminRole === 'moderator'
          ? 'moderator'
          : 'admin';
  const nextPermissions = patch.permissions
    ? sanitizePermissionsForRole(nextRole, patch.permissions)
    : sanitizePermissionsForRole(nextRole, existing.permissions);
  const nextActive = patch.isActive !== undefined ? patch.isActive : existing.isActive;

  db.prepare(
    'UPDATE admin_roles SET admin_role = ?, permissions_json = ?, is_active = ? WHERE id = ?'
  ).run(nextRole, JSON.stringify(nextPermissions), nextActive ? 1 : 0, id);

  if (existing.userId) {
    db.prepare('UPDATE users SET role = ?, account_status = ? WHERE id = ?').run(
      nextActive ? nextRole : 'donor',
      nextActive ? 'active' : 'suspended',
      existing.userId
    );
  }

  return findAdminRoleById(id);
}

export function removeAdminRoleRecord(id: string): AdminRoleRecord | null {
  const db = getDb();
  const existing = findAdminRoleById(id);
  if (!existing || existing.isPlatformOwner || existing.adminRole === 'super_admin') {
    return null;
  }

  db.prepare('DELETE FROM admin_roles WHERE id = ?').run(id);
  if (existing.userId) {
    db.prepare("UPDATE users SET role = 'donor', account_status = 'active' WHERE id = ?").run(
      existing.userId
    );
  }
  return existing;
}
