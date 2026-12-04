import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'node:path';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import {
  addAuditLog,
  addNotification,
  adminUpdateUser,
  createAssistanceRequestRecord,
  createCampaign,
  createCampaignUpdate,
  createDonation,
  createFraudReport,
  createSupportMessage,
  createUser,
  deleteRejectedCampaign,
  findUserByEmail,
  findUserById,
  getAssistanceRequestCount,
  getCampaignById,
  getDb,
  getNextCampaignSequence,
  getPlatformImpactStats,
  listAllCampaigns,
  listAllDonations,
  listAllUsers,
  listAssistanceRequestsByUser,
  listAssistanceRequestsForAdmin,
  listAuditLogs,
  listCampaignDocuments,
  listCampaignUpdates,
  listDonationsByDonor,
  listFraudReports,
  listNotificationsForUser,
  listOrganizerCampaigns,
  listPublicCampaigns,
  listPublicDonationsForCampaign,
  markNotificationRead,
  rejectAssistanceRequest,
  updateCampaignStatus,
  updateFraudReportStatus,
  updateUserProfile,
  verifyAssistanceRequestAndPublish,
} from './server/db.ts';
import { getPaymentGatewayStatuses, prepareDonationPayment } from './server/payments.ts';
import {
  createServerSupabaseAdmin,
  createServerSupabaseAnon,
  isServerSupabaseConfigured,
} from './src/lib/supabase/server.ts';
import {
  ALLOWED_PAYMENT_METHODS,
  generateAnonymizedCaseCode,
  isValidEmail,
  runPreliminaryCampaignChecks,
  validateAssistanceRequest,
  validateCampaignInput,
  validateLoginForm,
  validateRegistrationForm,
} from './src/lib/validation.ts';
import type {
  AccountStatus,
  CampaignUrgency,
  CaseCategory,
  CaseStatus,
  DonationPledgeRecord,
  DonationTypeFilter,
  Locale,
  PaymentMethod,
  PaymentMode,
  PledgeKind,
  PledgeStatus,
  UserProfile,
  UserRole,
} from './src/types/database.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const TOKEN_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const PUBLIC_UPLOADS_DIR = path.resolve(__dirname, 'data', 'uploads', 'public');
const PRIVATE_UPLOADS_DIR = path.resolve(__dirname, 'data', 'uploads', 'private');
fs.mkdirSync(PUBLIC_UPLOADS_DIR, { recursive: true });
fs.mkdirSync(PRIVATE_UPLOADS_DIR, { recursive: true });

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

interface SessionPayload {
  userId: string;
  email: string;
  role: UserRole;
  fullName: string;
  wilaya: string | null;
  country: string;
  preferredLocale: Locale;
  organizerApproved: boolean;
  exp: number;
}

function signSessionToken(profile: UserProfile): string {
  const payload: SessionPayload = {
    userId: profile.id,
    email: profile.email,
    role: profile.role,
    fullName: profile.fullName,
    wilaya: profile.wilaya,
    country: profile.country,
    preferredLocale: profile.preferredLocale,
    organizerApproved: profile.organizerApproved,
    exp: Date.now() + 1000 * 60 * 60 * 12,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', TOKEN_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

interface AuthenticatedRequest extends Request {
  sessionUser?: SessionPayload;
}

async function resolveSession(req: Request): Promise<SessionPayload | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;

  const localSession = verifySessionToken(token);
  if (localSession) {
    // Hydrate latest profile state from SQLite if user exists in DB
    const dbUser = findUserById(localSession.userId);
    if (dbUser) {
      if (dbUser.accountStatus === 'suspended') return null;
      return {
        ...localSession,
        role: dbUser.role,
        fullName: dbUser.fullName,
        wilaya: dbUser.wilaya,
        country: dbUser.country,
        preferredLocale: dbUser.preferredLocale,
        organizerApproved: dbUser.organizerApproved,
      };
    }
    return localSession;
  }

  const supabaseAdmin = createServerSupabaseAdmin();
  if (supabaseAdmin) {
    const { data, error } = await supabaseAdmin.auth.getUser(token);
    if (!error && data.user) {
      const { data: profileRow } = await supabaseAdmin
        .from('profiles')
        .select('role, full_name, wilaya, country, preferred_locale, organizer_approved')
        .eq('id', data.user.id)
        .single();

      return {
        userId: data.user.id,
        email: data.user.email || '',
        role: (profileRow?.role as UserRole) || 'donor',
        fullName: profileRow?.full_name || data.user.email || 'Member',
        wilaya: profileRow?.wilaya || null,
        country: profileRow?.country || 'Algeria',
        preferredLocale: (profileRow?.preferred_locale as Locale) || 'ar',
        organizerApproved: Boolean(profileRow?.organizer_approved),
        exp: Date.now() + 1000 * 60 * 60,
      };
    }
  }

  return null;
}

function requireAuth(allowedRoles?: UserRole[]) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const session = await resolveSession(req);
    if (!session) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (allowedRoles && !allowedRoles.includes(session.role)) {
      res.status(403).json({ error: 'Insufficient role permissions' });
      return;
    }
    req.sessionUser = session;
    next();
  };
}

function validateUploadMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 4) return false;
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (mimeType === 'image/webp') {
    return buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  if (mimeType === 'application/pdf') {
    return buffer.subarray(0, 4).toString('ascii') === '%PDF';
  }
  return false;
}

async function bootstrapServer() {
  // Initialize SQLite persistent store & seed data
  getDb();

  const app = express();
  app.use(express.json({ limit: '3mb' }));

  // 1. Health & gateway readiness (never exposes secret keys)
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      dbEngine: 'sqlite',
      supabaseConfigured: isServerSupabaseConfigured(),
      paymentGateways: getPaymentGatewayStatuses(),
    });
  });

  app.get('/api/payment-gateways', (_req, res) => {
    res.json({ gateways: getPaymentGatewayStatuses() });
  });

  // 2. Public verified & funded campaigns + live platform totals
  app.get('/api/cases', (_req, res) => {
    res.json({
      cases: listPublicCampaigns(),
      stats: getPlatformImpactStats(),
      updates: listCampaignUpdates(),
    });
  });

  // 2b. Single campaign detail (with updates, public donor list honoring anonymity, and document count)
  app.get('/api/cases/:id', async (req, res) => {
    const campaign = getCampaignById(req.params.id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }

    const session = await resolveSession(req);
    const isAdminOrOwner =
      session && (session.role === 'admin' || session.userId === campaign.organizerId);

    if (
      campaign.status !== 'verified' &&
      campaign.status !== 'funded' &&
      !isAdminOrOwner
    ) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }

    const donations = listPublicDonationsForCampaign(campaign.id).map((d) => ({
      id: d.id,
      receiptNumber: d.receiptNumber,
      donorDisplayName: d.isAnonymous ? 'Anonymous Donor' : d.donorDisplayName,
      isAnonymous: d.isAnonymous,
      amountDzd: d.amountDzd,
      pledgeKind: d.pledgeKind,
      paymentMethod: d.paymentMethod,
      status: d.status,
      message: d.message,
      createdAt: d.createdAt,
    }));

    const documents = isAdminOrOwner ? listCampaignDocuments(campaign.id) : [];

    res.json({
      campaign,
      donations,
      documents,
    });
  });

  // 2c. Dedicated Transparency & Accountability endpoint
  app.get('/api/transparency', (_req, res) => {
    const campaigns = listPublicCampaigns();
    const updates = listCampaignUpdates();
    const stats = getPlatformImpactStats();
    const recentDonations = listAllDonations()
      .slice(0, 15)
      .map((d) => ({
        id: d.id,
        receiptNumber: d.receiptNumber,
        donorDisplayName: d.isAnonymous ? 'Anonymous Donor' : d.donorDisplayName,
        caseCode: d.caseCode,
        amountDzd: d.amountDzd,
        pledgeKind: d.pledgeKind,
        paymentMethod: d.paymentMethod,
        status: d.status,
        createdAt: d.createdAt,
      }));
    const auditTrail = listAuditLogs(20).map((log) => ({
      id: log.id,
      action: log.action,
      entityType: log.entityType,
      summary: log.summary,
      createdAt: log.createdAt,
    }));

    res.json({
      stats,
      campaigns,
      updates,
      recentDonations,
      auditTrail,
    });
  });

  // 3. Secure File Upload (images -> public/images, verification docs -> private/)
  app.post('/api/uploads', async (req, res) => {
    const scope = req.body?.scope === 'public_image' ? 'public_image' : 'private_doc';
    const session = await resolveSession(req);
    if (scope === 'public_image' && !session) {
      res.status(401).json({ error: 'Authentication required to upload campaign images.' });
      return;
    }

    const mimeType = String(req.body?.mimeType || '');
    const base64Data = String(req.body?.base64Data || '');
    const allowedMimes =
      scope === 'public_image'
        ? ['image/jpeg', 'image/png', 'image/webp']
        : ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

    if (!allowedMimes.includes(mimeType)) {
      res.status(400).json({ error: 'Unsupported file format.' });
      return;
    }

    const cleanedBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const buffer = Buffer.from(cleanedBase64, 'base64');
    if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
      res.status(400).json({ error: 'File must be between 1 byte and 2 MB.' });
      return;
    }

    if (!validateUploadMagicBytes(buffer, mimeType)) {
      res.status(400).json({ error: 'File signature does not match declared file type.' });
      return;
    }

    const extMap: Record<string, string> = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'application/pdf': '.pdf',
    };
    const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${extMap[mimeType]}`;
    const targetDir = scope === 'public_image' ? PUBLIC_UPLOADS_DIR : PRIVATE_UPLOADS_DIR;
    const resolved = path.resolve(targetDir, filename);
    if (!resolved.startsWith(targetDir + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path.' });
      return;
    }

    fs.writeFileSync(resolved, buffer);
    res.status(201).json({
      filename,
      url:
        scope === 'public_image'
          ? `/api/uploads/public/${filename}`
          : `/api/uploads/private/${filename}`,
      mimeType,
    });
  });

  app.get('/api/uploads/public/:filename', (req, res) => {
    const filename = req.params.filename;
    if (!/^[a-zA-Z0-9._-]+$/.test(filename)) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }
    const resolved = path.resolve(PUBLIC_UPLOADS_DIR, filename);
    if (!resolved.startsWith(PUBLIC_UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(resolved);
  });

  app.get('/api/uploads/private/:filename', requireAuth(['admin', 'organizer']), (req, res) => {
    const filename = req.params.filename;
    if (!/^[a-zA-Z0-9._-]+$/.test(filename)) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }
    const resolved = path.resolve(PRIVATE_UPLOADS_DIR, filename);
    if (!resolved.startsWith(PRIVATE_UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(resolved);
  });

  // 4. Confidential assistance request submission
  app.post('/api/assistance-requests', async (req: AuthenticatedRequest, res) => {
    const session = await resolveSession(req);
    const body = req.body || {};
    const payload = {
      category: body.category,
      wilaya: String(body.wilaya || ''),
      requestedAmountDzd: Number(body.requestedAmountDzd),
      householdSize: Number(body.householdSize),
      situationSummary: String(body.situationSummary || ''),
      privateContactEmail: String(body.privateContactEmail || ''),
      privateContactPhone: String(body.privateContactPhone || ''),
      documentFilename: body.documentFilename ? String(body.documentFilename) : null,
    };

    const errors = validateAssistanceRequest(payload);
    if (Object.keys(errors).length > 0) {
      res.status(400).json({ error: 'Validation failed', errors });
      return;
    }

    const ticket = `REQ-2026-${String(getAssistanceRequestCount() + 101).padStart(3, '0')}`;
    const recordId = crypto.randomUUID();

    const supabaseAdmin = createServerSupabaseAdmin();
    if (supabaseAdmin) {
      const { error } = await supabaseAdmin.from('assistance_requests').insert({
        id: recordId,
        beneficiary_user_id: session?.userId || null,
        reference_ticket: ticket,
        category: payload.category,
        wilaya: payload.wilaya,
        requested_amount_dzd: payload.requestedAmountDzd,
        household_size: payload.householdSize,
        situation_summary: payload.situationSummary.trim(),
        private_contact_email: payload.privateContactEmail.trim(),
        private_contact_phone: payload.privateContactPhone.trim(),
        status: 'pending_review',
      });
      if (error) {
        res.status(500).json({ error: 'Unable to store assistance request securely.' });
        return;
      }
    }

    const created = createAssistanceRequestRecord({
      id: recordId,
      referenceTicket: ticket,
      beneficiaryUserId: session?.userId || null,
      category: payload.category,
      wilaya: payload.wilaya,
      requestedAmountDzd: payload.requestedAmountDzd,
      householdSize: payload.householdSize,
      situationSummary: payload.situationSummary,
      privateContactEmail: payload.privateContactEmail,
      privateContactPhone: payload.privateContactPhone,
      documentFilename: payload.documentFilename,
    });

    if (session?.userId) {
      addNotification({
        userId: session.userId,
        title: `Request ${ticket} Received`,
        body: `Your confidential assistance request for ${payload.wilaya} has been queued for verification.`,
        kind: 'verification',
      });
    }

    addAuditLog({
      actorEmail: session?.email || 'confidential-intake',
      action: 'ASSISTANCE_REQUEST_SUBMITTED',
      entityType: 'assistance_request',
      summary: `Confidential assistance request ${ticket} queued from ${payload.wilaya}.`,
    });

    res.status(201).json({
      referenceTicket: created.referenceTicket,
      status: created.status,
      createdAt: created.createdAt,
    });
  });

  // 5. Registration (allows donor, beneficiary, or organizer; strictly blocks admin self-signup)
  app.post('/api/auth/register', async (req, res) => {
    const body = req.body || {};
    const requestedRole = body.role;
    const safeRole: UserRole =
      requestedRole === 'beneficiary' || requestedRole === 'organizer' || requestedRole === 'donor'
        ? requestedRole
        : 'admin';

    const input = {
      fullName: String(body.fullName || '').trim(),
      email: String(body.email || '').trim().toLowerCase(),
      password: String(body.password || ''),
      role: safeRole,
      wilaya: String(body.wilaya || ''),
      country: String(body.country || 'Algeria'),
      preferredLocale: (['en', 'fr', 'ar'].includes(body.preferredLocale)
        ? body.preferredLocale
        : 'ar') as Locale,
      acceptedPrivacy: Boolean(body.acceptedPrivacy),
    };

    const errors = validateRegistrationForm(input);
    if (Object.keys(errors).length > 0) {
      res.status(400).json({ error: 'Validation failed', errors });
      return;
    }

    const supabaseAdmin = createServerSupabaseAdmin();
    const supabaseAnon = createServerSupabaseAnon();
    if (supabaseAdmin && supabaseAnon) {
      const { data, error } = await supabaseAdmin.auth.admin.createUser({
        email: input.email,
        password: input.password,
        email_confirm: true,
        user_metadata: { full_name: input.fullName },
      });
      if (error || !data.user) {
        res.status(400).json({ error: error?.message || 'Registration failed' });
        return;
      }

      await supabaseAdmin.from('profiles').upsert({
        id: data.user.id,
        role: input.role,
        full_name: input.fullName,
        wilaya: input.wilaya,
        country: input.country,
        preferred_locale: input.preferredLocale,
      });

      const { data: signInData } = await supabaseAnon.auth.signInWithPassword({
        email: input.email,
        password: input.password,
      });

      const profile: UserProfile = {
        id: data.user.id,
        email: input.email,
        role: input.role,
        fullName: input.fullName,
        wilaya: input.wilaya,
        country: input.country,
        preferredLocale: input.preferredLocale,
        organizerApproved: input.role !== 'organizer',
        accountStatus: input.role === 'organizer' ? 'pending_approval' : 'active',
        createdAt: new Date().toISOString(),
      };

      res.status(201).json({
        token: signInData.session?.access_token || signSessionToken(profile),
        user: profile,
      });
      return;
    }

    if (findUserByEmail(input.email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const profile = createUser({
      id: crypto.randomUUID(),
      email: input.email,
      passwordHash: hashPassword(input.password),
      role: input.role,
      fullName: input.fullName,
      wilaya: input.wilaya,
      country: input.country,
      preferredLocale: input.preferredLocale,
    });

    addNotification({
      userId: profile.id,
      title: 'Welcome to Sadaqati · صدقتي',
      body:
        profile.role === 'organizer'
          ? 'Your organizer account is registered and awaiting administrator verification approval.'
          : 'Your account is active and protected with confidential stewardship.',
      kind: 'system',
    });

    addAuditLog({
      actorEmail: profile.email,
      action: 'USER_REGISTERED',
      entityType: 'user',
      summary: `Registered ${profile.role} account from ${profile.wilaya || profile.country}.`,
    });

    res.status(201).json({
      token: signSessionToken(profile),
      user: profile,
    });
  });

  // 6. Login
  app.post('/api/auth/login', async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    const errors = validateLoginForm(email, password);
    if (Object.keys(errors).length > 0) {
      res.status(400).json({ error: 'Validation failed', errors });
      return;
    }

    const supabaseAnon = createServerSupabaseAnon();
    const supabaseAdmin = createServerSupabaseAdmin();
    if (supabaseAnon && supabaseAdmin) {
      const { data, error } = await supabaseAnon.auth.signInWithPassword({ email, password });
      if (error || !data.user || !data.session) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const { data: profileRow } = await supabaseAdmin
        .from('profiles')
        .select('role, full_name, wilaya, country, preferred_locale, organizer_approved, account_status, created_at')
        .eq('id', data.user.id)
        .single();

      const profile: UserProfile = {
        id: data.user.id,
        email,
        role: (profileRow?.role as UserRole) || 'donor',
        fullName: profileRow?.full_name || email,
        wilaya: profileRow?.wilaya || null,
        country: profileRow?.country || 'Algeria',
        preferredLocale: (profileRow?.preferred_locale as Locale) || 'ar',
        organizerApproved: Boolean(profileRow?.organizer_approved),
        accountStatus: (profileRow?.account_status as AccountStatus) || 'active',
        createdAt: profileRow?.created_at || new Date().toISOString(),
      };

      res.json({ token: data.session.access_token, user: profile });
      return;
    }

    const stored = findUserByEmail(email);
    if (!stored || !verifyPassword(password, stored.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (stored.profile.accountStatus === 'suspended') {
      res.status(403).json({ error: 'This account has been suspended by an administrator.' });
      return;
    }

    res.json({
      token: signSessionToken(stored.profile),
      user: stored.profile,
    });
  });

  // 7. Preview Session Switcher (strictly disabled when Supabase production mode is active)
  app.post('/api/auth/preview-session', (req, res) => {
    if (isServerSupabaseConfigured()) {
      res.status(403).json({ error: 'Preview sessions are disabled in production Supabase mode.' });
      return;
    }

    const roleInput = req.body?.role;
    const role: UserRole =
      roleInput === 'admin' ||
      roleInput === 'beneficiary' ||
      roleInput === 'organizer' ||
      roleInput === 'donor'
        ? roleInput
        : 'donor';

    const names: Record<UserRole, string> = {
      donor: 'Karim Mansouri (Donor Preview)',
      beneficiary: 'Household Representative (Beneficiary Preview)',
      organizer: 'Association Al-Amal (Verified Organizer Preview)',
      admin: 'Regional Governance Reviewer (Admin Preview)',
    };

    const previewId = `preview-${role}-001`;
    const previewEmail = `${role}-preview@sadaqati.dz`;
    let profile = findUserById(previewId);

    if (!profile) {
      // Persist preview user row cleanly in SQLite so profile updates/notifications/campaigns FK work
      profile = createUser({
        id: previewId,
        email: previewEmail,
        passwordHash: hashPassword(crypto.randomBytes(16).toString('hex')),
        role,
        fullName: names[role],
        wilaya: 'Algiers',
        country: 'Algeria',
        preferredLocale: 'ar',
      });
      if (role === 'organizer') {
        profile = adminUpdateUser(previewId, { organizerApproved: true, accountStatus: 'active' })!;
      }
    }

    res.json({
      token: signSessionToken(profile),
      user: profile,
    });
  });

  // 8. Current session check & profile update
  app.get('/api/auth/session', async (req, res) => {
    const session = await resolveSession(req);
    if (!session) {
      res.status(401).json({ user: null });
      return;
    }
    const dbUser = findUserById(session.userId);
    res.json({
      user: dbUser || {
        id: session.userId,
        email: session.email,
        role: session.role,
        fullName: session.fullName,
        wilaya: session.wilaya,
        country: session.country,
        preferredLocale: session.preferredLocale,
        organizerApproved: session.organizerApproved,
        accountStatus: 'active',
        createdAt: new Date().toISOString(),
      },
    });
  });

  app.patch('/api/profile', requireAuth(), (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const fullName = String(req.body?.fullName || '').trim();
    const wilaya = req.body?.wilaya ? String(req.body.wilaya).trim() : null;
    const country = String(req.body?.country || 'Algeria').trim();
    const phone = req.body?.phone ? String(req.body.phone).trim() : null;
    const bio = req.body?.bio ? String(req.body.bio).trim() : null;
    const preferredLocale = (['en', 'fr', 'ar'].includes(req.body?.preferredLocale)
      ? req.body.preferredLocale
      : user.preferredLocale) as Locale;

    if (fullName.length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }

    const updated = updateUserProfile(user.userId, {
      fullName,
      wilaya,
      country,
      phone,
      bio,
      preferredLocale,
    });

    if (!updated) {
      res.status(404).json({ error: 'User profile not found.' });
      return;
    }

    res.json({ user: updated });
  });

  // 9. Donations & Algeria Payment Architecture (Supports Demo Payment Mode + Supabase Persistence)
  app.post(
    '/api/pledges',
    requireAuth(['donor', 'organizer', 'admin']),
    async (req: AuthenticatedRequest, res) => {
      const user = req.sessionUser!;
      const body = (req.body || {}) as Record<string, unknown>;

      // Security requirement: never request, accept, or store real bank card details
      const forbiddenCardKeys = [
        'cardNumber',
        'card_number',
        'pan',
        'cvv',
        'cvc',
        'pin',
        'expiry',
        'cardExpiry',
        'card_expiry',
      ];
      const hasSensitiveCardInput = forbiddenCardKeys.some(
        (key) => body[key] !== undefined && String(body[key]).trim() !== ''
      );
      if (hasSensitiveCardInput) {
        res.status(400).json({
          error: 'Real bank card details are never requested or stored on this platform.',
        });
        return;
      }

      const caseId = String(body.caseId || '');
      const amountDzd = Number(body.amountDzd);
      const pledgeKind = body.pledgeKind === 'sadaqah' ? 'sadaqah' : 'zakat';
      const isAnonymous = Boolean(body.isAnonymous);
      const paymentMethodInput = String(body.paymentMethod || 'cib') as PaymentMethod;
      const paymentMethod: PaymentMethod = ALLOWED_PAYMENT_METHODS.includes(paymentMethodInput)
        ? paymentMethodInput
        : 'pledge_intent';
      const demoProfileId = body.demoProfileId ? String(body.demoProfileId).trim() : undefined;
      const message = body.message ? String(body.message).trim().slice(0, 280) : null;

      const targetCase = getCampaignById(caseId);
      if (!targetCase || (targetCase.status !== 'verified' && targetCase.status !== 'funded')) {
        res.status(404).json({ error: 'Verified beneficiary campaign not found.' });
        return;
      }
      if (!Number.isFinite(amountDzd) || amountDzd < 500 || amountDzd > 10000000) {
        res.status(400).json({ error: 'Donation amount must be between 500 and 10,000,000 DZD.' });
        return;
      }

      const paymentIntent = prepareDonationPayment(
        paymentMethod,
        amountDzd,
        targetCase.publicCode,
        demoProfileId
      );
      const donationUuid = crypto.randomUUID();
      const receiptNumber = `RCPT-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      let savedToSupabase = false;
      const supabaseAdmin = createServerSupabaseAdmin();
      if (supabaseAdmin) {
        try {
          // Ensure matching beneficiary case exists in Supabase (keyed by public_code)
          let { data: supaCase } = await supabaseAdmin
            .from('beneficiary_cases')
            .select('id, pledged_amount_dzd, target_amount_dzd, status')
            .eq('public_code', targetCase.publicCode)
            .maybeSingle();

          if (!supaCase) {
            const { data: insertedCase } = await supabaseAdmin
              .from('beneficiary_cases')
              .upsert(
                {
                  public_code: targetCase.publicCode,
                  category: targetCase.category,
                  country: targetCase.country || 'Algeria',
                  wilaya: targetCase.wilaya,
                  urgency: targetCase.urgency,
                  donation_type: targetCase.donationType,
                  title_en: targetCase.title.en,
                  title_fr: targetCase.title.fr,
                  title_ar: targetCase.title.ar,
                  summary_en: targetCase.summary.en,
                  summary_fr: targetCase.summary.fr,
                  summary_ar: targetCase.summary.ar,
                  target_amount_dzd: targetCase.targetAmountDzd,
                  pledged_amount_dzd: targetCase.pledgedAmountDzd,
                  household_dependents: Math.max(1, targetCase.householdDependents),
                  beneficiaries_helped: Math.max(1, targetCase.beneficiariesHelped),
                  status: targetCase.status,
                  is_featured: targetCase.isFeatured,
                },
                { onConflict: 'public_code' }
              )
              .select('id, pledged_amount_dzd, target_amount_dzd, status')
              .single();
            supaCase = insertedCase;
          }

          if (supaCase?.id) {
            const isUuidDonor =
              /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
                user.userId
              );
            if (isUuidDonor) {
              const { error: pledgeError } = await supabaseAdmin.from('donation_pledges').insert({
                id: donationUuid,
                donor_id: user.userId,
                case_id: supaCase.id,
                case_code: targetCase.publicCode,
                amount_dzd: Math.round(amountDzd),
                pledge_kind: pledgeKind,
                status:
                  paymentIntent.paymentStatus === 'pending_gateway'
                    ? 'recorded'
                    : paymentIntent.paymentStatus,
                receipt_number: receiptNumber,
                is_anonymous: isAnonymous,
                donor_display_name: isAnonymous ? 'Anonymous Donor' : user.fullName,
                payment_method: paymentMethod,
                payment_status: paymentIntent.isDemo
                  ? 'demo_simulated'
                  : paymentIntent.paymentStatus,
                gateway_reference: paymentIntent.gatewayReference,
                is_demo: paymentIntent.isDemo,
                payment_mode: paymentIntent.paymentMode,
                demo_test_profile: paymentIntent.fictionalCardSummary?.id || null,
                message,
              });

              if (!pledgeError) {
                savedToSupabase = true;
                if (
                  paymentIntent.paymentStatus === 'recorded' ||
                  paymentIntent.paymentStatus === 'verified_settlement'
                ) {
                  const nextTotal =
                    Number(supaCase.pledged_amount_dzd || 0) + Math.round(amountDzd);
                  const nextStatus =
                    nextTotal >= Number(supaCase.target_amount_dzd || 0) &&
                    supaCase.status === 'verified'
                      ? 'funded'
                      : supaCase.status;
                  await supabaseAdmin
                    .from('beneficiary_cases')
                    .update({ pledged_amount_dzd: nextTotal, status: nextStatus })
                    .eq('id', supaCase.id);
                }
              }
            }
          }
        } catch (err) {
          console.error('Supabase donation persistence fallback to local ledger:', err);
        }
      }

      const { donation, updatedCase } = createDonation({
        id: donationUuid,
        receiptNumber,
        donorId: user.userId,
        donorDisplayName: user.fullName,
        isAnonymous,
        caseId: targetCase.id,
        caseCode: targetCase.publicCode,
        amountDzd,
        pledgeKind,
        paymentMethod,
        status: paymentIntent.paymentStatus,
        gatewayReference: paymentIntent.gatewayReference,
        isDemo: paymentIntent.isDemo,
        paymentMode: paymentIntent.paymentMode,
        message,
      });

      addNotification({
        userId: user.userId,
        title: `Receipt ${receiptNumber}`,
        body: paymentIntent.providerMessage,
        kind: 'donation',
      });

      if (targetCase.organizerId) {
        addNotification({
          userId: targetCase.organizerId,
          title: `New Contribution to ${targetCase.publicCode}`,
          body: `${isAnonymous ? 'Anonymous Donor' : user.fullName} initiated ${Math.round(amountDzd)} DZD (${paymentMethod}${paymentIntent.isDemo ? ' - Demo' : ''}).`,
          kind: 'donation',
        });
      }

      addAuditLog({
        actorEmail: user.email,
        action: paymentIntent.isDemo
          ? 'DEMO_PAYMENT_RECORDED'
          : paymentIntent.paymentStatus === 'recorded'
            ? 'PLEDGE_RECORDED'
            : 'PAYMENT_INTENT_CREATED',
        entityType: 'donation',
        summary: `${receiptNumber}: ${Math.round(amountDzd)} DZD (${pledgeKind}, ${paymentMethod}, mode=${paymentIntent.paymentMode}) for ${targetCase.publicCode}.`,
      });

      res.status(201).json({
        pledge: donation,
        updatedCase,
        paymentIntent,
        savedToSupabase,
      });
    }
  );

  // 10. Fraud / Suspicious Activity Reporting
  app.post('/api/reports', async (req, res) => {
    const session = await resolveSession(req);
    const campaignId = String(req.body?.campaignId || '');
    const reason = String(req.body?.reason || '').trim();
    const details = String(req.body?.details || '').trim();
    const reporterEmail = session?.email || String(req.body?.reporterEmail || '').trim();

    const campaign = getCampaignById(campaignId);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    if (!reason || details.length < 10) {
      res.status(400).json({ error: 'Provide a reason and at least 10 characters of details.' });
      return;
    }
    if (!isValidEmail(reporterEmail)) {
      res.status(400).json({ error: 'Provide a valid contact email for follow-up.' });
      return;
    }

    const report = createFraudReport({
      campaignId: campaign.id,
      caseCode: campaign.publicCode,
      reporterEmail,
      reason,
      details,
    });

    addAuditLog({
      actorEmail: reporterEmail,
      action: 'FRAUD_REPORT_SUBMITTED',
      entityType: 'fraud_report',
      summary: `Report filed on ${campaign.publicCode}: ${reason}.`,
    });

    res.status(201).json({ report });
  });

  // 11. Contact & Support
  app.post('/api/support', (req, res) => {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim();
    const subject = String(req.body?.subject || '').trim();
    const message = String(req.body?.message || '').trim();

    if (name.length < 2 || !isValidEmail(email) || subject.length < 3 || message.length < 10) {
      res.status(400).json({ error: 'Please complete all support fields with valid details.' });
      return;
    }

    const ticket = createSupportMessage({ name, email, subject, message });
    res.status(201).json({ ticket });
  });

  // 12. Notifications
  app.get('/api/notifications', requireAuth(), (req: AuthenticatedRequest, res) => {
    res.json({ notifications: listNotificationsForUser(req.sessionUser!.userId) });
  });

  app.post('/api/notifications/:id/read', requireAuth(), (req: AuthenticatedRequest, res) => {
    markNotificationRead(req.params.id, req.sessionUser!.userId);
    res.json({ ok: true });
  });

  // 13. Campaign Creator (Organizer) Routes
  app.post('/api/organizer/campaigns', requireAuth(['organizer', 'admin']), (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    if (user.role === 'organizer' && !user.organizerApproved) {
      res.status(403).json({
        error: 'Your organizer account is pending administrator approval before launching campaigns.',
      });
      return;
    }

    const body = req.body || {};
    const title = String(body.title || '').trim();
    const summary = String(body.summary || '').trim();
    const category = body.category as CaseCategory;
    const country = String(body.country || 'Algeria').trim();
    const wilaya = String(body.wilaya || user.wilaya || 'Algiers').trim();
    const urgency = (body.urgency || 'normal') as CampaignUrgency;
    const donationType = (body.donationType || 'both') as DonationTypeFilter;
    const targetAmountDzd = Number(body.targetAmountDzd);
    const beneficiariesHelped = Number(body.beneficiariesHelped || 1);
    const imageUrl =
      body.imageUrl && String(body.imageUrl).startsWith('/api/uploads/public/')
        ? String(body.imageUrl)
        : '/src/assets/images/hero_algeria_solidarity_1795735338721.jpg';
    const documentFilename = body.documentFilename ? String(body.documentFilename) : null;

    const errors = validateCampaignInput({
      title,
      summary,
      category,
      country,
      wilaya,
      urgency,
      donationType,
      targetAmountDzd,
      beneficiariesHelped,
    });
    if (Object.keys(errors).length > 0) {
      res.status(400).json({ error: 'Validation failed', errors });
      return;
    }

    const preliminary = runPreliminaryCampaignChecks({
      title,
      summary,
      targetAmountDzd,
      documentCount: documentFilename ? 1 : 0,
      organizerApproved: user.organizerApproved || user.role === 'admin',
    });

    const publicCode = generateAnonymizedCaseCode(category, getNextCampaignSequence());
    const campaign = createCampaign({
      id: `case-${publicCode.toLowerCase()}-${crypto.randomBytes(2).toString('hex')}`,
      publicCode,
      organizerId: user.userId,
      organizerName: user.fullName,
      category,
      country,
      wilaya,
      urgency,
      donationType,
      titleEn: String(body.titleEn || title),
      titleFr: String(body.titleFr || title),
      titleAr: String(body.titleAr || title),
      summaryEn: String(body.summaryEn || summary),
      summaryFr: String(body.summaryFr || summary),
      summaryAr: String(body.summaryAr || summary),
      targetAmountDzd,
      beneficiariesHelped,
      autoCheckScore: preliminary.score,
      imageUrl,
      documentFilename,
      documentLabel: String(body.documentLabel || 'Organizer Supporting Document'),
    });

    addNotification({
      userId: user.userId,
      title: `Campaign ${publicCode} Submitted`,
      body: `Preliminary trust score: ${preliminary.score}/100. Queued for manual administrator verification.`,
      kind: 'verification',
    });

    addAuditLog({
      actorEmail: user.email,
      action: 'CAMPAIGN_SUBMITTED',
      entityType: 'campaign',
      summary: `Submitted campaign ${publicCode} (${category}, ${wilaya}) with auto-score ${preliminary.score}/100.`,
    });

    res.status(201).json({ campaign, preliminary });
  });

  app.post('/api/organizer/campaigns/:id/updates', requireAuth(['organizer', 'admin']), (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const campaign = getCampaignById(req.params.id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    if (user.role !== 'admin' && campaign.organizerId !== user.userId) {
      res.status(403).json({ error: 'You may only post updates to your own campaigns.' });
      return;
    }

    const title = String(req.body?.title || '').trim();
    const bodyText = String(req.body?.body || '').trim();
    const amountSpentDzd = Number(req.body?.amountSpentDzd || 0);
    const documentName = req.body?.documentName ? String(req.body.documentName) : null;

    if (title.length < 4 || bodyText.length < 10) {
      res.status(400).json({ error: 'Provide an update title and description (10+ characters).' });
      return;
    }

    const update = createCampaignUpdate({
      campaignId: campaign.id,
      authorId: user.userId,
      title,
      body: bodyText,
      amountSpentDzd: Number.isFinite(amountSpentDzd) ? amountSpentDzd : 0,
      documentName,
    });

    addAuditLog({
      actorEmail: user.email,
      action: 'CAMPAIGN_EXPENSE_REPORTED',
      entityType: 'campaign_update',
      summary: `Posted progress/expense report on ${campaign.publicCode}: ${title}.`,
    });

    res.status(201).json({ update });
  });

  // 14. Role-Scoped Dashboard Summary
  app.get('/api/dashboard/summary', requireAuth(), async (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const notifications = listNotificationsForUser(user.userId);

    if (user.role === 'donor') {
      let pledges = listDonationsByDonor(user.userId);

      const supabaseAdmin = createServerSupabaseAdmin();
      if (supabaseAdmin) {
        const { data: supaPledges } = await supabaseAdmin
          .from('donation_pledges')
          .select('*')
          .eq('donor_id', user.userId)
          .order('created_at', { ascending: false });

        if (supaPledges && supaPledges.length > 0) {
          const mappedSupa: DonationPledgeRecord[] = supaPledges.map((row: Record<string, unknown>) => {
            const matchedCampaign = row.case_code
              ? getCampaignById(String(row.case_code))
              : null;
            return {
              id: String(row.id),
              receiptNumber: String(row.receipt_number || row.id),
              donorId: String(row.donor_id),
              donorDisplayName: Boolean(row.is_anonymous)
                ? 'Anonymous Donor'
                : String(row.donor_display_name || user.fullName),
              isAnonymous: Boolean(row.is_anonymous),
              caseId: matchedCampaign?.id || String(row.case_code || row.case_id),
              caseCode: String(row.case_code || 'CASE'),
              amountDzd: Number(row.amount_dzd || 0),
              pledgeKind: (row.pledge_kind as PledgeKind) || 'zakat',
              paymentMethod: (row.payment_method as PaymentMethod) || 'pledge_intent',
              status: (row.status as PledgeStatus) || 'recorded',
              gatewayReference: row.gateway_reference ? String(row.gateway_reference) : null,
              isDemo: Boolean(row.is_demo),
              paymentMode: (row.payment_mode as PaymentMode) || 'pledge',
              emailConfirmationSent: true,
              message: row.message ? String(row.message) : null,
              createdAt: String(row.created_at),
            };
          });

          const seenReceipts = new Set(mappedSupa.map((p) => p.receiptNumber));
          pledges = [...mappedSupa, ...pledges.filter((p) => !seenReceipts.has(p.receiptNumber))];
        }
      }

      res.json({
        role: 'donor',
        pledges,
        totalPledgedDzd: pledges.reduce((sum, p) => sum + p.amountDzd, 0),
        notifications,
      });
      return;
    }

    if (user.role === 'beneficiary') {
      const requests = listAssistanceRequestsByUser(user.userId);
      res.json({
        role: 'beneficiary',
        requests,
        notifications,
      });
      return;
    }

    if (user.role === 'organizer') {
      const campaigns = listOrganizerCampaigns(user.userId);
      const campaignIds = new Set(campaigns.map((c) => c.id));
      const contributions = listAllDonations().filter((d) => campaignIds.has(d.caseId));
      res.json({
        role: 'organizer',
        organizerApproved: user.organizerApproved,
        campaigns,
        contributions,
        notifications,
      });
      return;
    }

    // Admin role
    const allCampaigns = listAllCampaigns();
    const campaignsWithDocs = allCampaigns.map((c) => ({
      ...c,
      documents: listCampaignDocuments(c.id),
    }));

    res.json({
      role: 'admin',
      stats: getPlatformImpactStats(),
      reviewQueue: listAssistanceRequestsForAdmin(),
      campaigns: campaignsWithDocs,
      users: listAllUsers(),
      fraudReports: listFraudReports(),
      donations: listAllDonations(),
      auditLogs: listAuditLogs(40),
      notifications,
      verifiedCaseCount: allCampaigns.filter((c) => c.status === 'verified' || c.status === 'funded').length,
    });
  });

  // 15. Admin Verification & Management Routes
  app.post('/api/admin/requests/:id/verify', requireAuth(['admin']), (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const reqId = req.params.id;
    const allRequests = listAssistanceRequestsForAdmin();
    const item = allRequests.find((r) => r.id === reqId);
    if (!item) {
      res.status(404).json({ error: 'Assistance request not found.' });
      return;
    }
    if (item.status === 'verified') {
      res.status(409).json({ error: 'Request is already verified.' });
      return;
    }

    const newCode = generateAnonymizedCaseCode(item.category, getNextCampaignSequence());
    const result = verifyAssistanceRequestAndPublish(reqId, newCode);
    if (!result) {
      res.status(404).json({ error: 'Assistance request not found.' });
      return;
    }

    if (item.beneficiaryUserId) {
      addNotification({
        userId: item.beneficiaryUserId,
        title: `Request ${item.referenceTicket} Verified`,
        body: `Your file has been verified and published anonymously under code ${newCode}.`,
        kind: 'verification',
      });
    }

    addAuditLog({
      actorEmail: user.email,
      action: 'REQUEST_VERIFIED_AND_ANONYMIZED',
      entityType: 'beneficiary_case',
      summary: `Verified ${item.referenceTicket} and published anonymized code ${newCode} (${item.wilaya}).`,
    });

    res.json({ verifiedCase: result.verifiedCase, requestStatus: 'verified' });
  });

  app.post('/api/admin/requests/:id/reject', requireAuth(['admin']), (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const rejected = rejectAssistanceRequest(req.params.id);
    if (!rejected) {
      res.status(404).json({ error: 'Assistance request not found.' });
      return;
    }
    if (rejected.beneficiaryUserId) {
      addNotification({
        userId: rejected.beneficiaryUserId,
        title: `Request ${rejected.referenceTicket} Rejected`,
        body: 'Your assistance request was not approved after verification review.',
        kind: 'verification',
      });
    }
    addAuditLog({
      actorEmail: user.email,
      action: 'REQUEST_REJECTED',
      entityType: 'assistance_request',
      summary: `Rejected assistance request ${rejected.referenceTicket} (${rejected.wilaya}).`,
    });
    res.json({ requestStatus: 'rejected', request: rejected });
  });

  app.post('/api/admin/campaigns/:id/decision', requireAuth(['admin']), (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const campaign = getCampaignById(req.params.id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }

    const decision = String(req.body?.decision || '');
    const notes = req.body?.notes ? String(req.body.notes).trim() : null;
    const statusMap: Record<string, CaseStatus> = {
      verify: 'verified',
      reject: 'rejected',
      close: 'closed',
    };
    const nextStatus = statusMap[decision];
    if (!nextStatus) {
      res.status(400).json({ error: 'Invalid campaign decision.' });
      return;
    }

    const updated = updateCampaignStatus(campaign.id, nextStatus, notes || campaign.verificationNotes);
    if (campaign.organizerId) {
      addNotification({
        userId: campaign.organizerId,
        title: `Campaign ${campaign.publicCode}: ${nextStatus}`,
        body: notes || `Administrator updated your campaign status to ${nextStatus}.`,
        kind: 'verification',
      });
    }

    addAuditLog({
      actorEmail: user.email,
      action: `CAMPAIGN_${nextStatus.toUpperCase()}`,
      entityType: 'campaign',
      summary: `Updated ${campaign.publicCode} status to ${nextStatus}.${notes ? ` Note: ${notes}` : ''}`,
    });

    res.json({ campaign: updated });
  });

  app.delete('/api/admin/campaigns/:id', requireAuth(['admin']), (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const campaign = getCampaignById(req.params.id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    if (campaign.status !== 'rejected' && campaign.status !== 'closed') {
      res.status(400).json({ error: 'Only rejected or closed campaigns can be deleted.' });
      return;
    }
    const deleted = deleteRejectedCampaign(campaign.id);
    if (!deleted) {
      res.status(409).json({
        error: 'Campaigns with recorded donations cannot be deleted for audit integrity.',
      });
      return;
    }
    addAuditLog({
      actorEmail: user.email,
      action: 'CAMPAIGN_DELETED',
      entityType: 'campaign',
      summary: `Removed ${campaign.publicCode} permanently after rejection.`,
    });
    res.json({ ok: true, id: campaign.id });
  });

  app.patch('/api/admin/users/:id', requireAuth(['admin']), (req: AuthenticatedRequest, res) => {
    const adminUser = req.sessionUser!;
    const targetId = req.params.id;
    const organizerApproved =
      req.body?.organizerApproved !== undefined ? Boolean(req.body.organizerApproved) : undefined;
    const accountStatus = req.body?.accountStatus as AccountStatus | undefined;

    const updated = adminUpdateUser(targetId, { organizerApproved, accountStatus });
    if (!updated) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    addNotification({
      userId: updated.id,
      title: 'Account Verification Status Updated',
      body: `Organizer approved: ${updated.organizerApproved ? 'Yes' : 'No'} · Status: ${updated.accountStatus}.`,
      kind: 'system',
    });

    addAuditLog({
      actorEmail: adminUser.email,
      action: 'USER_STATUS_UPDATED',
      entityType: 'user',
      summary: `Updated ${updated.email} (organizerApproved=${updated.organizerApproved}, status=${updated.accountStatus}).`,
    });

    res.json({ user: updated });
  });

  app.patch('/api/admin/reports/:id', requireAuth(['admin']), (req: AuthenticatedRequest, res) => {
    const adminUser = req.sessionUser!;
    const nextStatus = String(req.body?.status || '') as 'open' | 'investigating' | 'resolved' | 'dismissed';
    if (!['open', 'investigating', 'resolved', 'dismissed'].includes(nextStatus)) {
      res.status(400).json({ error: 'Invalid report status.' });
      return;
    }
    updateFraudReportStatus(req.params.id, nextStatus);
    addAuditLog({
      actorEmail: adminUser.email,
      action: 'FRAUD_REPORT_UPDATED',
      entityType: 'fraud_report',
      summary: `Marked report ${req.params.id.slice(0, 8)} as ${nextStatus}.`,
    });
    res.json({ ok: true });
  });

  // Mount Vite dev middleware or production static assets
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(__dirname, 'dist'));
  if (isProd) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sadaqati server running on http://0.0.0.0:${PORT}`);
  });
}

bootstrapServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
