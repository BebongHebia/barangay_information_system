import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import {
  clearSessionCookie,
  createSession,
  getEnvAdminPasscode,
  hasClaimedAdmin,
  hashPassword,
  normalizeTargetSystem,
  requireAuth,
  requireRoles,
  revokeAllUserSessions,
  revokeSession,
  setSessionCookie,
  timingSafeStringMatch,
  verifyPassword,
  type UserRole,
} from './server/auth.ts';
import {
  db,
  ensureSystemSettingsRow,
  exportJsonDatabaseSnapshot,
  generateCode,
  getDatabaseDiagnostics,
  initDatabase,
  initializeMysqlAndOptionallyActivate,
  nowUtcDatetime,
  syncDualDatabases,
  testMysqlConnection,
  todayUtcDate,
  updateDatabaseConfiguration,
  wipeDatabaseData,
} from './server/db.ts';
import {
  deleteBrandingLogoFile,
  deletePhotoFile,
  deleteTemplateFile,
  generateFilledPdfCertificate,
  getBrandingLogoPath,
  getPhotoPath,
  getTemplatePath,
  saveBarangayLogoFromBase64,
  savePdfTemplateFromBase64,
  saveResidentPhotoFromBase64,
} from './server/files.ts';

const app = express();
app.set('trust proxy', 1);
const PORT = 3000;

app.use(express.json({ limit: '8mb' }));

// Security headers (no X-Frame-Options because preview runs inside an iframe)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const asyncHandler =
  (fn: express.RequestHandler): express.RequestHandler =>
  (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

const ROLES_ALL_RESIDENTS: UserRole[] = [
  'Admin',
  'Clerk',
  'Survey Personnel',
  'Treasurer',
  'Barangay Health Worker',
];
const ROLES_DOCUMENTS: UserRole[] = ['Admin', 'Clerk', 'Treasurer'];
const ROLES_TREASURER: UserRole[] = ['Admin', 'Treasurer'];
const ROLES_BLOTTER: UserRole[] = ['Admin', 'Clerk'];
const ROLES_BUSINESS: UserRole[] = ['Admin', 'Clerk'];
const ROLES_GIS: UserRole[] = ['Admin', 'Clerk', 'Barangay Responder'];
const ROLES_IDS: UserRole[] = ['Admin', 'Clerk'];
const ROLES_HEALTH: UserRole[] = ['Admin', 'Barangay Health Worker'];

function formatShortName(first?: string | null, last?: string | null): string {
  return [first, last].filter(Boolean).join(' ').trim();
}

function formatInitialName(first?: string | null, middle?: string | null, last?: string | null): string {
  const m = middle && middle.trim() ? `${middle.trim().charAt(0)}.` : '';
  return [first, m, last].filter(Boolean).join(' ').trim();
}

function formatFullMiddleName(first?: string | null, middle?: string | null, last?: string | null): string {
  const m = middle && middle.trim() ? middle.trim() : '';
  return [first, m, last].filter(Boolean).join(' ').trim();
}

function parseValidationError(err: unknown): string {
  if (err instanceof z.ZodError) {
    return err.issues.map((i) => `${i.path.join('.') || 'field'}: ${i.message}`).join('; ');
  }
  if (err instanceof Error) return err.message;
  return 'Invalid request payload.';
}

function diffDaysFromToday(isoDate: string): number {
  const target = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`).getTime();
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((target - today) / (1000 * 60 * 60 * 24));
}

function safeJsonArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

async function enrichBusiness(row: Record<string, any>) {
  const requiredList = await db.all(
    'SELECT id, categoryCode, requirements FROM businessRequirements WHERE categoryCode = ? ORDER BY id ASC',
    row.category
  );
  let expiryState: 'Active' | 'Expiring Soon' | 'Expired' | 'Unissued' | 'Closed' = 'Unissued';
  let daysRemaining: number | null = null;
  if (row.status === 'Closed' || row.closureIssuedAt) {
    expiryState = 'Closed';
    if (row.validity) daysRemaining = diffDaysFromToday(row.validity);
  } else if (row.validity) {
    daysRemaining = diffDaysFromToday(row.validity);
    if (daysRemaining < 0) expiryState = 'Expired';
    else if (daysRemaining <= 30) expiryState = 'Expiring Soon';
    else expiryState = 'Active';
  }
  return {
    ...row,
    checkedRequirements: safeJsonArray(row.checkedRequirements),
    requiredList,
    expiryState,
    daysRemaining,
  };
}

async function getSystemSettingsRow() {
  let row = await db.get<Record<string, any>>('SELECT * FROM systemSettings WHERE id = 1');
  if (!row) {
    await ensureSystemSettingsRow(db);
    row = (await db.get<Record<string, any>>('SELECT * FROM systemSettings WHERE id = 1')) || {};
  }
  const hasLogo = Boolean(
    row.logoFile && getBrandingLogoPath(row.logoFile) && fs.existsSync(getBrandingLogoPath(row.logoFile)!)
  );
  return {
    barangayName: String(row.barangayName || 'Barangay San Isidro'),
    systemTitle: String(row.systemTitle || 'Barangay Management Information System'),
    municipality: String(row.municipality || 'Calauan'),
    province: String(row.province || 'Laguna'),
    region: String(row.region || 'Region IV-A (CALABARZON)'),
    address: String(row.address || 'Purok 1, National Highway, Barangay San Isidro, Calauan, Laguna'),
    zipCode: String(row.zipCode || '4012'),
    contactNo: String(row.contactNo || '(049) 568-0142'),
    email: String(row.email || 'brgy.sanisidro.calauan@gov.ph'),
    officeHours: String(row.officeHours || 'Monday - Friday, 8:00 AM - 5:00 PM'),
    punongBarangay: String(row.punongBarangay || 'Hon. Roberto M. Dela Cruz'),
    tagline: String(
      row.tagline ||
        'Dedicated to unity, transparent local governance, and responsive public service for every household.'
    ),
    logoFile: hasLogo ? String(row.logoFile) : null,
    logoUrl: hasLogo ? `/api/public/logo?v=${encodeURIComponent(String(row.logoFile))}` : null,
    updatedAt: String(row.updatedAt || ''),
  };
}

function toPublicSettings(row: Awaited<ReturnType<typeof getSystemSettingsRow>>) {
  const { logoFile: _hidden, ...pub } = row;
  return pub;
}

async function getResidentAddressText(resCode: string): Promise<string> {
  const addr = await db.get<Record<string, string>>(
    `SELECT bldg_no, street_purok, barangay, cityMunicipal, Province
     FROM addresses WHERE residentCode = ?
     ORDER BY CASE WHEN status = 'Current' THEN 0 ELSE 1 END, id DESC LIMIT 1`,
    resCode
  );
  if (addr) {
    return [addr.bldg_no, addr.street_purok, addr.barangay, addr.cityMunicipal, addr.Province]
      .filter(Boolean)
      .join(', ');
  }
  const hh = await db.get<{ address: string }>(
    `SELECT h.address FROM residents r JOIN household h ON h.code = r.houseHoldCode WHERE r.code = ?`,
    resCode
  );
  const s = await getSystemSettingsRow();
  return hh?.address || `${s.barangayName}, ${s.municipality}, ${s.province}`;
}

// ========================= PUBLIC ROUTES =========================

app.get(
  '/api/public/settings',
  asyncHandler(async (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.json(toPublicSettings(await getSystemSettingsRow()));
  })
);

app.get(
  '/api/public/logo',
  asyncHandler(async (_req, res) => {
    const row = await db.get<{ logoFile: string | null }>('SELECT logoFile FROM systemSettings WHERE id = 1');
    if (!row?.logoFile) {
      res.status(404).json({ error: 'No custom logo configured.' });
      return;
    }
    const filePath = getBrandingLogoPath(row.logoFile);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Logo file not found.' });
      return;
    }
    const ext = path.extname(row.logoFile).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    res.setHeader('Content-Type', mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(filePath);
  })
);

// ========================= SYSTEM SETTINGS (ADMIN ONLY) =========================

const systemSettingsSchema = z.object({
  barangayName: z.string().trim().min(2).max(120),
  systemTitle: z.string().trim().min(2).max(160),
  municipality: z.string().trim().min(2).max(100),
  province: z.string().trim().min(2).max(100),
  region: z.string().trim().max(120).optional().default(''),
  address: z.string().trim().min(4).max(260),
  zipCode: z.string().trim().max(20).optional().default(''),
  contactNo: z.string().trim().max(80).optional().default(''),
  email: z.string().trim().max(140).optional().default(''),
  officeHours: z.string().trim().max(140).optional().default(''),
  punongBarangay: z.string().trim().min(2).max(140),
  tagline: z.string().trim().max(320).optional().default(''),
});

app.patch(
  '/api/settings',
  requireAuth,
  requireRoles('Admin'),
  asyncHandler(async (req, res) => {
    try {
      const d = systemSettingsSchema.parse(req.body);
      await ensureSystemSettingsRow(db);
      await db.run(
        `
        UPDATE systemSettings
        SET barangayName = ?,
            systemTitle = ?,
            municipality = ?,
            province = ?,
            region = ?,
            address = ?,
            zipCode = ?,
            contactNo = ?,
            email = ?,
            officeHours = ?,
            punongBarangay = ?,
            tagline = ?,
            updatedAt = ?
        WHERE id = 1
      `,
        d.barangayName,
        d.systemTitle,
        d.municipality,
        d.province,
        d.region,
        d.address,
        d.zipCode,
        d.contactNo,
        d.email,
        d.officeHours,
        d.punongBarangay,
        d.tagline,
        nowUtcDatetime()
      );
      res.json(toPublicSettings(await getSystemSettingsRow()));
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.post(
  '/api/settings/logo',
  requireAuth,
  requireRoles('Admin'),
  asyncHandler(async (req, res) => {
    const schema = z.object({ dataUrl: z.string().min(20).max(4_000_000) });
    try {
      const { dataUrl } = schema.parse(req.body);
      const prev = await db.get<{ logoFile: string | null }>('SELECT logoFile FROM systemSettings WHERE id = 1');
      const storedName = saveBarangayLogoFromBase64(dataUrl);
      await ensureSystemSettingsRow(db);
      await db.run(
        `UPDATE systemSettings SET logoFile = ?, updatedAt = ? WHERE id = 1`,
        storedName,
        nowUtcDatetime()
      );
      if (prev?.logoFile && prev.logoFile !== storedName) {
        deleteBrandingLogoFile(prev.logoFile);
      }
      res.json(toPublicSettings(await getSystemSettingsRow()));
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.delete(
  '/api/settings/logo',
  requireAuth,
  requireRoles('Admin'),
  asyncHandler(async (_req, res) => {
    const prev = await db.get<{ logoFile: string | null }>('SELECT logoFile FROM systemSettings WHERE id = 1');
    if (prev?.logoFile) {
      deleteBrandingLogoFile(prev.logoFile);
    }
    await db.run(`UPDATE systemSettings SET logoFile = NULL, updatedAt = ? WHERE id = 1`, nowUtcDatetime());
    res.json(toPublicSettings(await getSystemSettingsRow()));
  })
);

// ========================= ADMIN DUAL DATABASE CONFIGURATION =========================

const mysqlConnParamsSchema = z.object({
  mysqlHost: z.string().trim().min(1).max(160),
  mysqlPort: z.coerce.number().int().min(1).max(65535),
  mysqlUser: z.string().trim().min(1).max(100),
  mysqlDatabase: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z0-9_]+$/, 'Database name may only use letters, numbers, and underscores.'),
  mysqlPassword: z.string().max(256).optional(),
});

app.get(
  '/api/admin/database',
  requireAuth,
  requireRoles('Admin'),
  asyncHandler(async (_req, res) => {
    res.json(await getDatabaseDiagnostics());
  })
);

app.post(
  '/api/admin/database/test',
  requireAuth,
  requireRoles('Admin'),
  asyncHandler(async (req, res) => {
    try {
      const d = mysqlConnParamsSchema.parse(req.body);
      const result = await testMysqlConnection(d);
      res.json(result);
    } catch (err) {
      res.status(400).json({ ok: false, error: parseValidationError(err) });
    }
  })
);

app.post(
  '/api/admin/database/init-mysql',
  requireAuth,
  requireRoles('Admin'),
  asyncHandler(async (req, res) => {
    const schema = mysqlConnParamsSchema.extend({
      activateMode: z.enum(['dual', 'mysql', 'json']).optional(),
    });
    try {
      const d = schema.parse(req.body);
      const result = await initializeMysqlAndOptionallyActivate(d);
      res.json(result);
    } catch (err) {
      res.status(400).json({ ok: false, error: parseValidationError(err) });
    }
  })
);

app.post(
  '/api/admin/database/config',
  requireAuth,
  requireRoles('Admin'),
  asyncHandler(async (req, res) => {
    const schema = mysqlConnParamsSchema.extend({
      mode: z.enum(['dual', 'mysql', 'json']),
      autoSyncJson: z.boolean().default(true),
    });
    try {
      const d = schema.parse(req.body);
      const result = await updateDatabaseConfiguration(d);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.post(
  '/api/admin/database/sync',
  requireAuth,
  requireRoles('Admin'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      direction: z.enum(['mysql-to-json', 'json-to-mysql']),
    });
    try {
      const { direction } = schema.parse(req.body);
      const result = await syncDualDatabases(direction);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.get(
  '/api/admin/database/export-json',
  requireAuth,
  requireRoles('Admin'),
  asyncHandler(async (_req, res) => {
    const snapshot = await exportJsonDatabaseSnapshot();
    const fileDate = todayUtcDate();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="bis_db-backup-${fileDate}.json"`);
    res.send(JSON.stringify(snapshot, null, 2));
  })
);

app.post(
  '/api/admin/database/wipe',
  requireAuth,
  requireRoles('Admin'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      target: z.enum(['both', 'json', 'mysql']).default('both'),
      preserveAdminAccount: z.boolean().default(true),
      preserveSystemSettings: z.boolean().default(true),
      confirmPhrase: z.string().trim(),
      mysqlHost: z.string().trim().min(1).max(160).optional(),
      mysqlPort: z.coerce.number().int().min(1).max(65535).optional(),
      mysqlUser: z.string().trim().min(1).max(100).optional(),
      mysqlDatabase: z
        .string()
        .trim()
        .min(1)
        .max(64)
        .regex(/^[a-zA-Z0-9_]+$/, 'Database name may only use letters, numbers, and underscores.')
        .optional(),
      mysqlPassword: z.string().max(256).optional(),
    });
    try {
      const d = schema.parse(req.body);
      if (d.confirmPhrase !== 'WIPE ALL DATA') {
        res.status(400).json({ error: 'Confirmation phrase mismatch. Type "WIPE ALL DATA" exactly to proceed.' });
        return;
      }
      const result = await wipeDatabaseData({
        target: d.target,
        preserveAdminAccount: d.preserveAdminAccount,
        preserveSystemSettings: d.preserveSystemSettings,
        currentUserId: req.user?.id,
        currentSessionTokenHash: req.sessionTokenHash,
        mysqlHost: d.mysqlHost,
        mysqlPort: d.mysqlPort,
        mysqlUser: d.mysqlUser,
        mysqlDatabase: d.mysqlDatabase,
        mysqlPassword: d.mysqlPassword,
      });
      if (result.loggedOut) {
        clearSessionCookie(req, res);
      }
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.get(
  '/api/public/summary',
  asyncHandler(async (_req, res) => {
    const branding = await getSystemSettingsRow();
    const hh = await db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM household');
    const resCnt = await db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM residents WHERE resType = 'Resident' AND status = 'Active'`
    );
    const bizCnt = await db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM businesses WHERE status = 'Active'`
    );
    const documentTypes = await db.all('SELECT docCode, document, amount, description FROM documents ORDER BY docCode ASC');
    const officialRows = await db.all<Record<string, any>>(`
      SELECT r.firstName, r.lastName, o.position, o.committee
      FROM staffOfficial o
      JOIN residents r ON r.code = o.resCode
      WHERE o.status = 'Active'
      ORDER BY o.id ASC
    `);
    const officials = officialRows.map((o) => ({
      fullName: formatShortName(o.firstName, o.lastName),
      position: o.position,
      committee: o.committee,
    }));
    res.json({
      barangayName: branding.barangayName,
      municipality: branding.municipality,
      province: branding.province,
      totalHouseholds: Number(hh?.cnt || 0),
      totalResidents: Number(resCnt?.cnt || 0),
      activeBusinesses: Number(bizCnt?.cnt || 0),
      documentTypes,
      officials,
    });
  })
);

// Public QR Barangay ID verification (returns only non-sensitive validity details)
app.get(
  '/api/verify-id/:cardCode',
  asyncHandler(async (req, res) => {
    const cardCode = String(req.params.cardCode || '').trim().toUpperCase();
    if (!/^[A-Z0-9-]{4,32}$/.test(cardCode)) {
      res.status(400).json({ valid: false, error: 'Invalid ID card code format.' });
      return;
    }
    const row = await db.get<Record<string, any>>(
      `
      SELECT i.cardCode, i.issuedAt, i.expiryDate, i.status, i.renewalCount,
             r.firstName, r.middleName, r.lastName, r.resType
      FROM residentIds i
      JOIN residents r ON r.code = i.resCode
      WHERE UPPER(i.cardCode) = ?
    `,
      cardCode
    );

    if (!row) {
      res.status(404).json({ valid: false, error: 'Barangay ID card not found in official registry.' });
      return;
    }
    const daysLeft = diffDaysFromToday(row.expiryDate);
    const state = row.status === 'Revoked' ? 'Revoked' : daysLeft < 0 ? 'Expired' : daysLeft <= 30 ? 'Expiring Soon' : 'Active';
    res.json({
      valid: state === 'Active' || state === 'Expiring Soon',
      state,
      cardCode: row.cardCode,
      residentName: formatInitialName(row.firstName, row.middleName, row.lastName),
      resType: row.resType,
      issuedAt: row.issuedAt,
      expiryDate: row.expiryDate,
      renewalCount: row.renewalCount,
    });
  })
);

// ========================= AUTH ROUTES =========================

app.get(
  '/api/auth/bootstrap-status',
  asyncHandler(async (_req, res) => {
    const envConfigured = getEnvAdminPasscode().length > 0;
    const claimed = await hasClaimedAdmin();
    res.json({
      needsSetup: !envConfigured && !claimed,
      envPasscodeConfigured: envConfigured,
    });
  })
);

const bootstrapSchema = z.object({
  complete_name: z.string().trim().min(2).max(120),
  username: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9._-]+$/, 'Only letters, numbers, dots, underscores, and hyphens allowed'),
  contact: z.string().trim().max(40).optional().default(''),
  password: z.string().min(8).max(128),
});

app.post(
  '/api/auth/bootstrap',
  asyncHandler(async (req, res) => {
    if (getEnvAdminPasscode().length > 0 || (await hasClaimedAdmin())) {
      res.status(409).json({ error: 'Administrator account is already configured.' });
      return;
    }
    try {
      const data = bootstrapSchema.parse(req.body);
      const pwHash = hashPassword(data.password);
      const createdId = await db.transaction(async (tx) => {
        if (await hasClaimedAdmin(tx)) {
          throw new Error('ALREADY_CLAIMED');
        }
        const info = await tx.run(
          `INSERT INTO users (complete_name, contact, role, status, username, passwordHash, createdAt)
           VALUES (?, ?, 'Admin', 'Active', ?, ?, ?)`,
          data.complete_name,
          data.contact,
          data.username,
          pwHash,
          nowUtcDatetime()
        );
        return Number(info.lastInsertRowid);
      });

      const targetSystem = normalizeTargetSystem(req.body?.targetSystem);
      const token = await createSession(createdId, targetSystem);
      setSessionCookie(req, res, token);
      const user = await db.get(
        'SELECT id, complete_name, contact, role, status, username FROM users WHERE id = ?',
        createdId
      );
      res.status(201).json({ token, user, targetSystem });
    } catch (err) {
      if (err instanceof Error && err.message === 'ALREADY_CLAIMED') {
        res.status(409).json({ error: 'Administrator account is already configured.' });
        return;
      }
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

const loginSchema = z.object({
  username: z.string().trim().min(1).max(60),
  password: z.string().min(1).max(128),
  targetSystem: z.string().trim().max(32).optional(),
});

app.post(
  '/api/auth/login',
  asyncHandler(async (req, res) => {
    try {
      const { username, password, targetSystem: rawTarget } = loginSchema.parse(req.body);
      const targetSystem = normalizeTargetSystem(rawTarget);
      const envPasscode = getEnvAdminPasscode();

      if (envPasscode.length > 0 && username.toLowerCase() === 'admin') {
        if (!timingSafeStringMatch(password, envPasscode)) {
          res.status(401).json({ error: 'Invalid username or password.' });
          return;
        }
        let adminRow = await db.get<Record<string, any>>(
          `SELECT id, complete_name, contact, role, status, username FROM users WHERE LOWER(username) = 'admin'`
        );
        if (!adminRow) {
          const info = await db.run(
            `INSERT INTO users (complete_name, contact, role, status, username, passwordHash, createdAt)
             VALUES ('Barangay System Administrator', '', 'Admin', 'Active', 'admin', ?, ?)`,
            hashPassword(envPasscode),
            nowUtcDatetime()
          );
          adminRow = await db.get<Record<string, any>>(
            'SELECT id, complete_name, contact, role, status, username FROM users WHERE id = ?',
            Number(info.lastInsertRowid)
          );
        }
        if (!adminRow || adminRow.status !== 'Active') {
          res.status(403).json({ error: 'This account is inactive.' });
          return;
        }
        const token = await createSession(adminRow.id, targetSystem);
        setSessionCookie(req, res, token);
        res.json({ token, user: adminRow, targetSystem });
        return;
      }

      const row = await db.get<Record<string, any> & { passwordHash: string }>(
        'SELECT id, complete_name, contact, role, status, username, passwordHash FROM users WHERE LOWER(username) = LOWER(?)',
        username
      );

      if (!row || !verifyPassword(password, row.passwordHash)) {
        res.status(401).json({ error: 'Invalid username or password.' });
        return;
      }
      if (row.status !== 'Active') {
        res.status(403).json({ error: 'This staff account is deactivated. Contact the Barangay Admin.' });
        return;
      }

      const token = await createSession(row.id, targetSystem);
      setSessionCookie(req, res, token);
      const { passwordHash: _omitted, ...user } = row;
      res.json({ token, user, targetSystem });
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({
    user: req.user,
    targetSystem: req.sessionTargetSystem || 'admin',
  });
});

app.post(
  '/api/auth/logout',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (req.sessionTokenHash) await revokeSession(req.sessionTokenHash);
    clearSessionCookie(req, res);
    res.json({ ok: true });
  })
);

// ========================= DASHBOARD SUMMARY =========================

app.get(
  '/api/dashboard',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const resCount = await db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM residents WHERE resType = 'Resident' AND status = 'Active'`
    );
    const nonResCount = await db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM residents WHERE resType = 'Non-Resident' AND status = 'Active'`
    );
    const hhCount = await db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM household');
    const pwdCount = await db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM residents WHERE isPWD = 1');
    const ipCount = await db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM residents WHERE isIPMember = 1');

    const pendingReq = await db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM requests WHERE requestStatus = 'Pending Payment'`
    );
    const readyReq = await db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM requests WHERE requestStatus IN ('Paid', 'Bypassed (Free)', 'Free', 'Printed')`
    );
    const docRev = await db.get<{ total: number }>('SELECT COALESCE(SUM(amount), 0) AS total FROM payments');
    const cedRev = await db.get<{ total: number }>('SELECT COALESCE(SUM(amount), 0) AS total FROM cedulas');

    const activeComp = await db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM complaints WHERE status NOT IN ('Resolved', 'Dismissed')`
    );
    const resolvedComp = await db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM complaints WHERE status = 'Resolved'`
    );

    const bizRows = await db.all<Record<string, any>>(`
      SELECT b.*, r.firstName AS ownerFirstName, r.lastName AS ownerLastName, r.resType AS ownerResType,
             c.categoryName, ab.permitNo, ab.validity, ab.issuedAt, ab.closureIssuedAt, ab.closureReason
      FROM businesses b
      JOIN residents r ON r.code = b.resCode
      LEFT JOIN businessCategory c ON c.categoryCode = b.category
      LEFT JOIN activeBusiness ab ON ab.businessCode = b.businessCode
      ORDER BY ab.validity ASC
    `);
    const allBiz = await Promise.all(
      bizRows.map(({ ownerFirstName, ownerLastName, ...rest }) =>
        enrichBusiness({ ...rest, ownerName: formatShortName(ownerFirstName, ownerLastName) })
      )
    );

    const expiringBusinesses = allBiz.filter((b) => b.expiryState === 'Expiring Soon');
    const expiredBusinesses = allBiz.filter((b) => b.expiryState === 'Expired');
    const activeBusinesses = allBiz.filter((b) => b.expiryState === 'Active' || b.expiryState === 'Expiring Soon').length;

    const idRows = await db.all<Record<string, any>>(`
      SELECT i.*, r.firstName, r.lastName
      FROM residentIds i
      JOIN residents r ON r.code = i.resCode
      WHERE i.status = 'Active'
      ORDER BY i.expiryDate ASC
    `);

    const expiringIds = idRows
      .map(({ firstName, lastName, ...row }) => {
        const days = diffDaysFromToday(row.expiryDate);
        const computedState = days < 0 ? 'Expired' : days <= 30 ? 'Expiring Soon' : 'Active';
        return { ...row, residentName: formatShortName(firstName, lastName), computedState };
      })
      .filter((i) => i.computedState === 'Expiring Soon' || i.computedState === 'Expired');

    const reqRows = await db.all<Record<string, any>>(`
      SELECT req.*, d.document AS documentName, d.amount AS documentAmount,
             r.firstName, r.lastName
      FROM requests req
      JOIN documents d ON d.docCode = req.docCode
      JOIN residents r ON r.code = req.resCode
      ORDER BY req.id DESC LIMIT 6
    `);
    const recentRequests = reqRows.map(({ firstName, lastName, ...r }) => ({
      ...r,
      residentName: formatShortName(firstName, lastName),
    }));

    const compRows = await db.all<Record<string, any>>('SELECT * FROM complaints ORDER BY id DESC LIMIT 5');
    const recentComplaints = compRows.map((c) => ({
      ...c,
      daysElapsed: Math.max(0, -diffDaysFromToday(c.createdAt)),
    }));

    res.json({
      totalResidents: Number(resCount?.cnt || 0),
      totalNonResidents: Number(nonResCount?.cnt || 0),
      totalHouseholds: Number(hhCount?.cnt || 0),
      pwdCount: Number(pwdCount?.cnt || 0),
      ipCount: Number(ipCount?.cnt || 0),
      pendingRequests: Number(pendingReq?.cnt || 0),
      paidOrReadyRequests: Number(readyReq?.cnt || 0),
      documentRevenue: Number(docRev?.total || 0),
      cedulaRevenue: Number(cedRev?.total || 0),
      activeComplaints: Number(activeComp?.cnt || 0),
      resolvedComplaints: Number(resolvedComp?.cnt || 0),
      activeBusinesses,
      expiringBusinesses,
      expiredBusinesses,
      expiringIds,
      recentRequests,
      recentComplaints,
    });
  })
);

// ========================= 1. RESIDENT INFORMATION SYSTEM =========================

app.get(
  '/api/households',
  requireAuth,
  requireRoles(...ROLES_ALL_RESIDENTS, 'Barangay Responder'),
  asyncHandler(async (_req, res) => {
    const rows = await db.all(`
      SELECT h.*, (SELECT COUNT(*) FROM residents r WHERE r.houseHoldCode = h.code) AS memberCount
      FROM household h
      ORDER BY h.code ASC
    `);
    res.json(rows);
  })
);

const householdSchema = z.object({
  lastName: z.string().trim().min(1).max(80),
  address: z.string().trim().min(3).max(240),
  latt: z.coerce.number().min(-90).max(90),
  long: z.coerce.number().min(-180).max(180),
  status: z.enum(['Active', 'Relocated', 'Inactive']).optional().default('Active'),
});

app.post(
  '/api/households',
  requireAuth,
  requireRoles(...ROLES_ALL_RESIDENTS),
  asyncHandler(async (req, res) => {
    try {
      const data = householdSchema.parse(req.body);
      const code = await generateCode('HH', 'household', 'code');
      const info = await db.run(
        'INSERT INTO household (code, status, address, `long`, latt, lastName) VALUES (?, ?, ?, ?, ?, ?)',
        code,
        data.status,
        data.address,
        data.long,
        data.latt,
        data.lastName
      );
      const created = await db.get('SELECT * FROM household WHERE id = ?', Number(info.lastInsertRowid));
      res.status(201).json(created);
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.put(
  '/api/households/:code',
  requireAuth,
  requireRoles(...ROLES_ALL_RESIDENTS),
  asyncHandler(async (req, res) => {
    try {
      const data = householdSchema.parse(req.body);
      const info = await db.run(
        'UPDATE household SET lastName = ?, address = ?, latt = ?, `long` = ?, status = ? WHERE code = ?',
        data.lastName,
        data.address,
        data.latt,
        data.long,
        data.status,
        req.params.code
      );
      if (info.changes === 0) {
        res.status(404).json({ error: 'Household not found.' });
        return;
      }
      res.json(await db.get('SELECT * FROM household WHERE code = ?', req.params.code));
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.delete(
  '/api/households/:code',
  requireAuth,
  requireRoles('Admin', 'Clerk'),
  asyncHandler(async (req, res) => {
    const info = await db.run('DELETE FROM household WHERE code = ?', req.params.code);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Household not found.' });
      return;
    }
    res.json({ ok: true });
  })
);

app.get(
  '/api/residents',
  requireAuth,
  requireRoles(...ROLES_ALL_RESIDENTS, 'Barangay Responder'),
  asyncHandler(async (_req, res) => {
    const rows = await db.all<Record<string, any>>(`
      SELECT r.*, h.address AS householdAddress, h.latt AS householdLat, h.\`long\` AS householdLong
      FROM residents r
      LEFT JOIN household h ON h.code = r.houseHoldCode
      ORDER BY r.lastName ASC, r.firstName ASC
    `);

    res.json(
      rows.map(({ photoFile, ...rest }) => ({
        ...rest,
        photoUrl: photoFile ? `/api/residents/${encodeURIComponent(rest.code)}/photo` : null,
      }))
    );
  })
);

app.get(
  '/api/residents/:code',
  requireAuth,
  requireRoles(...ROLES_ALL_RESIDENTS, 'Barangay Responder'),
  asyncHandler(async (req, res) => {
    const row = await db.get<Record<string, any>>(
      `
      SELECT r.*, h.address AS householdAddress, h.latt AS householdLat, h.\`long\` AS householdLong
      FROM residents r
      LEFT JOIN household h ON h.code = r.houseHoldCode
      WHERE r.code = ?
    `,
      req.params.code
    );
    if (!row) {
      res.status(404).json({ error: 'Resident not found.' });
      return;
    }
    const addresses = await db.all(
      `SELECT * FROM addresses WHERE residentCode = ? ORDER BY CASE WHEN status = 'Current' THEN 0 ELSE 1 END, id DESC`,
      row.code
    );
    const jobs = await db.all(
      `SELECT * FROM jobs WHERE residentCode = ? ORDER BY CASE WHEN status = 'Current' THEN 0 ELSE 1 END, id DESC`,
      row.code
    );
    const education = await db.all(
      'SELECT * FROM educationHistory WHERE residentCode = ? ORDER BY yearGraduated DESC, id DESC',
      row.code
    );
    const { photoFile, ...rest } = row;
    res.json({
      resident: {
        ...rest,
        photoUrl: photoFile ? `/api/residents/${encodeURIComponent(row.code)}/photo` : null,
      },
      addresses,
      jobs,
      education,
    });
  })
);

app.get(
  '/api/residents/:code/photo',
  requireAuth,
  requireRoles(...ROLES_ALL_RESIDENTS),
  asyncHandler(async (req, res) => {
    const row = await db.get<{ photoFile: string | null }>('SELECT photoFile FROM residents WHERE code = ?', req.params.code);
    if (!row?.photoFile) {
      res.status(404).json({ error: 'Photo not found.' });
      return;
    }
    const filePath = getPhotoPath(row.photoFile);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Photo file missing.' });
      return;
    }
    res.sendFile(filePath);
  })
);

const residentSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  middleName: z.string().trim().max(80).optional().default(''),
  lastName: z.string().trim().min(1).max(80),
  sex: z.enum(['Male', 'Female']),
  bday: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  birthPlace: z.string().trim().max(120).optional().default(''),
  bloodType: z.string().trim().max(12).optional().default('Unknown'),
  civilStatus: z.string().trim().max(30).optional().default('Single'),
  citizenship: z.string().trim().max(50).optional().default('Filipino'),
  religion: z.string().trim().max(60).optional().default(''),
  height: z.string().trim().max(24).optional().default(''),
  weight: z.string().trim().max(24).optional().default(''),
  fatherName: z.string().trim().max(120).optional().default(''),
  motherMaidenName: z.string().trim().max(120).optional().default(''),
  educationalAttainment: z.string().trim().max(80).optional().default(''),
  houseHoldCode: z.string().trim().nullable().optional().default(null),
  status: z.enum(['Active', 'Moved Out', 'Deceased', 'Inactive']).optional().default('Active'),
  isPWD: z.boolean().or(z.number()).optional().default(false),
  isIPMember: z.boolean().or(z.number()).optional().default(false),
  resType: z.enum(['Resident', 'Non-Resident']).optional().default('Resident'),
  initialAddress: z
    .object({
      bldg_no: z.string().trim().max(40).optional().default(''),
      street_purok: z.string().trim().max(120).optional().default(''),
      barangay: z.string().trim().max(80).optional().default('Barangay San Isidro'),
      cityMunicipal: z.string().trim().max(80).optional().default('Calauan'),
      Province: z.string().trim().max(80).optional().default('Laguna'),
    })
    .optional(),
  initialJob: z
    .object({
      jobDescription: z.string().trim().max(120).optional().default(''),
      companyAgency: z.string().trim().max(120).optional().default(''),
    })
    .optional(),
});

app.post(
  '/api/residents',
  requireAuth,
  requireRoles(...ROLES_ALL_RESIDENTS),
  asyncHandler(async (req, res) => {
    try {
      const d = residentSchema.parse(req.body);
      const hhCode = d.houseHoldCode && d.houseHoldCode.length > 0 ? d.houseHoldCode : null;
      if (hhCode) {
        const hh = await db.get('SELECT code FROM household WHERE code = ?', hhCode);
        if (!hh) {
          res.status(400).json({ error: 'Selected household does not exist.' });
          return;
        }
      }
      const code = await generateCode('RES', 'residents', 'code');
      const today = todayUtcDate();
      await db.transaction(async (tx) => {
        await tx.run(
          `
          INSERT INTO residents (
            firstName, middleName, lastName, sex, bday, birthPlace, bloodType, civilStatus,
            citizenship, religion, height, weight, fatherName, motherMaidenName,
            educationalAttainment, code, houseHoldCode, status, isPWD, isIPMember, resType
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
          d.firstName,
          d.middleName,
          d.lastName,
          d.sex,
          d.bday,
          d.birthPlace,
          d.bloodType,
          d.civilStatus,
          d.citizenship,
          d.religion,
          d.height,
          d.weight,
          d.fatherName,
          d.motherMaidenName,
          d.educationalAttainment,
          code,
          hhCode,
          d.status,
          d.isPWD ? 1 : 0,
          d.isIPMember ? 1 : 0,
          d.resType
        );
        if (d.initialAddress && d.initialAddress.street_purok) {
          await tx.run(
            `INSERT INTO addresses (bldg_no, street_purok, barangay, cityMunicipal, Province, residentCode, status, recordedAt)
             VALUES (?, ?, ?, ?, ?, ?, 'Current', ?)`,
            d.initialAddress.bldg_no,
            d.initialAddress.street_purok,
            d.initialAddress.barangay || 'Barangay San Isidro',
            d.initialAddress.cityMunicipal || 'Calauan',
            d.initialAddress.Province || 'Laguna',
            code,
            today
          );
        }
        if (d.initialJob && d.initialJob.jobDescription) {
          await tx.run(
            `INSERT INTO jobs (jobDescription, residentCode, companyAgency, status, startedAt)
             VALUES (?, ?, ?, 'Current', ?)`,
            d.initialJob.jobDescription,
            code,
            d.initialJob.companyAgency,
            today
          );
        }
      });

      const created = await db.get<Record<string, any>>('SELECT * FROM residents WHERE code = ?', code);
      res.status(201).json({ ...created, photoUrl: null });
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.put(
  '/api/residents/:code',
  requireAuth,
  requireRoles(...ROLES_ALL_RESIDENTS),
  asyncHandler(async (req, res) => {
    try {
      const d = residentSchema.parse(req.body);
      const hhCode = d.houseHoldCode && d.houseHoldCode.length > 0 ? d.houseHoldCode : null;
      if (hhCode) {
        const hh = await db.get('SELECT code FROM household WHERE code = ?', hhCode);
        if (!hh) {
          res.status(400).json({ error: 'Selected household does not exist.' });
          return;
        }
      }
      const info = await db.run(
        `
        UPDATE residents SET
          firstName = ?, middleName = ?, lastName = ?, sex = ?, bday = ?, birthPlace = ?,
          bloodType = ?, civilStatus = ?, citizenship = ?, religion = ?, height = ?, weight = ?,
          fatherName = ?, motherMaidenName = ?, educationalAttainment = ?, houseHoldCode = ?,
          status = ?, isPWD = ?, isIPMember = ?, resType = ?
        WHERE code = ?
      `,
        d.firstName,
        d.middleName,
        d.lastName,
        d.sex,
        d.bday,
        d.birthPlace,
        d.bloodType,
        d.civilStatus,
        d.citizenship,
        d.religion,
        d.height,
        d.weight,
        d.fatherName,
        d.motherMaidenName,
        d.educationalAttainment,
        hhCode,
        d.status,
        d.isPWD ? 1 : 0,
        d.isIPMember ? 1 : 0,
        d.resType,
        req.params.code
      );
      if (info.changes === 0) {
        const exists = await db.get('SELECT code FROM residents WHERE code = ?', req.params.code);
        if (!exists) {
          res.status(404).json({ error: 'Resident not found.' });
          return;
        }
      }
      res.json(await db.get('SELECT * FROM residents WHERE code = ?', req.params.code));
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.patch(
  '/api/residents/:code/household',
  requireAuth,
  requireRoles(...ROLES_ALL_RESIDENTS),
  asyncHandler(async (req, res) => {
    const schema = z.object({ houseHoldCode: z.string().trim().nullable() });
    try {
      const { houseHoldCode } = schema.parse(req.body);
      const hhCode = houseHoldCode && houseHoldCode.length > 0 ? houseHoldCode : null;
      if (hhCode) {
        const hh = await db.get('SELECT code FROM household WHERE code = ?', hhCode);
        if (!hh) {
          res.status(400).json({ error: 'Household not found.' });
          return;
        }
      }
      const info = await db.run('UPDATE residents SET houseHoldCode = ? WHERE code = ?', hhCode, req.params.code);
      if (info.changes === 0) {
        const exists = await db.get('SELECT code FROM residents WHERE code = ?', req.params.code);
        if (!exists) {
          res.status(404).json({ error: 'Resident not found.' });
          return;
        }
      }
      res.json({ ok: true, houseHoldCode: hhCode });
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.post(
  '/api/residents/:code/photo',
  requireAuth,
  requireRoles('Admin', 'Clerk', 'Survey Personnel'),
  asyncHandler(async (req, res) => {
    const schema = z.object({ dataUrl: z.string().min(20) });
    try {
      const { dataUrl } = schema.parse(req.body);
      const existing = await db.get<{ photoFile: string | null }>(
        'SELECT photoFile FROM residents WHERE code = ?',
        req.params.code
      );
      if (!existing) {
        res.status(404).json({ error: 'Resident not found.' });
        return;
      }
      const storedName = saveResidentPhotoFromBase64(dataUrl);
      await db.run('UPDATE residents SET photoFile = ? WHERE code = ?', storedName, req.params.code);
      deletePhotoFile(existing.photoFile);
      res.json({ photoUrl: `/api/residents/${encodeURIComponent(req.params.code)}/photo?t=${Date.now()}` });
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.delete(
  '/api/residents/:code',
  requireAuth,
  requireRoles('Admin', 'Clerk'),
  asyncHandler(async (req, res) => {
    const existing = await db.get<{ photoFile: string | null }>(
      'SELECT photoFile FROM residents WHERE code = ?',
      req.params.code
    );
    if (!existing) {
      res.status(404).json({ error: 'Resident not found.' });
      return;
    }
    await db.run('DELETE FROM residents WHERE code = ?', req.params.code);
    deletePhotoFile(existing.photoFile);
    res.json({ ok: true });
  })
);

// Resident Address History
app.post(
  '/api/residents/:code/addresses',
  requireAuth,
  requireRoles(...ROLES_ALL_RESIDENTS),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      bldg_no: z.string().trim().max(40).optional().default(''),
      street_purok: z.string().trim().min(2).max(120),
      barangay: z.string().trim().min(2).max(80).optional().default('Barangay San Isidro'),
      cityMunicipal: z.string().trim().min(2).max(80).optional().default('Calauan'),
      Province: z.string().trim().min(2).max(80).optional().default('Laguna'),
      status: z.enum(['Current', 'Previous']).optional().default('Current'),
    });
    try {
      const d = schema.parse(req.body);
      const today = todayUtcDate();
      await db.transaction(async (tx) => {
        if (d.status === 'Current') {
          await tx.run(
            `UPDATE addresses SET status = 'Previous' WHERE residentCode = ? AND status = 'Current'`,
            req.params.code
          );
        }
        await tx.run(
          `INSERT INTO addresses (bldg_no, street_purok, barangay, cityMunicipal, Province, residentCode, status, recordedAt)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          d.bldg_no,
          d.street_purok,
          d.barangay,
          d.cityMunicipal,
          d.Province,
          req.params.code,
          d.status,
          today
        );
      });
      res.status(201).json(await db.all('SELECT * FROM addresses WHERE residentCode = ? ORDER BY id DESC', req.params.code));
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

// Resident Job History
app.post(
  '/api/residents/:code/jobs',
  requireAuth,
  requireRoles(...ROLES_ALL_RESIDENTS),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      jobDescription: z.string().trim().min(2).max(120),
      companyAgency: z.string().trim().max(120).optional().default(''),
      status: z.enum(['Current', 'Previous']).optional().default('Current'),
      startedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().default(todayUtcDate()),
    });
    try {
      const d = schema.parse(req.body);
      await db.run(
        'INSERT INTO jobs (jobDescription, residentCode, companyAgency, status, startedAt) VALUES (?, ?, ?, ?, ?)',
        d.jobDescription,
        req.params.code,
        d.companyAgency,
        d.status,
        d.startedAt
      );
      res.status(201).json(await db.all('SELECT * FROM jobs WHERE residentCode = ? ORDER BY id DESC', req.params.code));
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.patch(
  '/api/jobs/:id',
  requireAuth,
  requireRoles(...ROLES_ALL_RESIDENTS),
  asyncHandler(async (req, res) => {
    const schema = z.object({ status: z.enum(['Current', 'Previous']) });
    try {
      const { status } = schema.parse(req.body);
      const id = Number(req.params.id);
      const exists = await db.get('SELECT id FROM jobs WHERE id = ?', id);
      if (!exists) {
        res.status(404).json({ error: 'Job record not found.' });
        return;
      }
      await db.run('UPDATE jobs SET status = ? WHERE id = ?', status, id);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

// Resident Education History
app.post(
  '/api/residents/:code/education',
  requireAuth,
  requireRoles(...ROLES_ALL_RESIDENTS),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      level: z.string().trim().min(2).max(60),
      schoolName: z.string().trim().min(2).max(140),
      schoolAddress: z.string().trim().max(140).optional().default(''),
      yearGraduated: z.string().trim().max(12).optional().default(''),
    });
    try {
      const d = schema.parse(req.body);
      await db.run(
        'INSERT INTO educationHistory (level, schoolName, schoolAddress, yearGraduated, residentCode) VALUES (?, ?, ?, ?, ?)',
        d.level,
        d.schoolName,
        d.schoolAddress,
        d.yearGraduated,
        req.params.code
      );
      res
        .status(201)
        .json(await db.all('SELECT * FROM educationHistory WHERE residentCode = ? ORDER BY yearGraduated DESC', req.params.code));
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

// Barangay Staff Officials (Punong Barangay, Kagawad, SK Chairman, Secretary, Treasurer)
function formatOfficialRow(row: Record<string, any> | undefined) {
  if (!row) return row;
  const { photoFile, firstName, middleName, lastName, ...rest } = row;
  return {
    ...rest,
    fullName: formatInitialName(firstName, middleName, lastName),
    photoUrl: photoFile ? `/api/residents/${encodeURIComponent(rest.resCode)}/photo` : null,
  };
}

app.get(
  '/api/officials',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const rows = await db.all<Record<string, any>>(`
      SELECT
        o.*,
        r.firstName,
        r.middleName,
        r.lastName,
        r.photoFile,
        r.sex,
        r.civilStatus
      FROM staffOfficial o
      JOIN residents r ON r.code = o.resCode
      ORDER BY
        CASE o.position
          WHEN 'Punong Barangay' THEN 1
          WHEN 'Barangay Kagawad' THEN 2
          WHEN 'SK Chairman' THEN 3
          WHEN 'Barangay Secretary' THEN 4
          WHEN 'Barangay Treasurer' THEN 5
          ELSE 6
        END,
        o.id ASC
    `);
    res.json(rows.map(formatOfficialRow));
  })
);

app.post(
  '/api/officials',
  requireAuth,
  requireRoles('Admin'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      resCode: z.string().trim().min(1),
      position: z.string().trim().min(2).max(80),
      committee: z.string().trim().max(120).optional().default(''),
      status: z.enum(['Active', 'Inactive']).optional().default('Active'),
    });
    try {
      const d = schema.parse(req.body);
      const residentExists = await db.get('SELECT code FROM residents WHERE code = ?', d.resCode);
      if (!residentExists) {
        res.status(404).json({ error: 'Selected resident record not found.' });
        return;
      }
      const code = await generateCode('OFF', 'staffOfficial', 'code');
      await db.run(
        'INSERT INTO staffOfficial (resCode, position, committee, code, status) VALUES (?, ?, ?, ?, ?)',
        d.resCode,
        d.position,
        d.committee,
        code,
        d.status
      );
      const created = await db.get<Record<string, any>>(
        `
        SELECT
          o.*,
          r.firstName,
          r.middleName,
          r.lastName,
          r.photoFile,
          r.sex,
          r.civilStatus
        FROM staffOfficial o
        JOIN residents r ON r.code = o.resCode
        WHERE o.code = ?
      `,
        code
      );
      res.status(201).json(formatOfficialRow(created));
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.patch(
  '/api/officials/:code',
  requireAuth,
  requireRoles('Admin'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      resCode: z.string().trim().min(1).optional(),
      position: z.string().trim().min(2).max(80).optional(),
      committee: z.string().trim().max(120).optional(),
      status: z.enum(['Active', 'Inactive']).optional(),
    });
    try {
      const existing = await db.get<{ resCode: string; position: string; committee: string; status: string }>(
        'SELECT * FROM staffOfficial WHERE code = ?',
        req.params.code
      );
      if (!existing) {
        res.status(404).json({ error: 'Official not found.' });
        return;
      }
      const d = schema.parse(req.body);
      const nextResCode = d.resCode ?? existing.resCode;
      if (d.resCode) {
        const residentExists = await db.get('SELECT code FROM residents WHERE code = ?', nextResCode);
        if (!residentExists) {
          res.status(404).json({ error: 'Selected resident record not found.' });
          return;
        }
      }
      await db.run(
        'UPDATE staffOfficial SET resCode = ?, position = ?, committee = ?, status = ? WHERE code = ?',
        nextResCode,
        d.position ?? existing.position,
        d.committee ?? existing.committee,
        d.status ?? existing.status,
        req.params.code
      );
      const updated = await db.get<Record<string, any>>(
        `
        SELECT
          o.*,
          r.firstName,
          r.middleName,
          r.lastName,
          r.photoFile,
          r.sex,
          r.civilStatus
        FROM staffOfficial o
        JOIN residents r ON r.code = o.resCode
        WHERE o.code = ?
      `,
        req.params.code
      );
      res.json(formatOfficialRow(updated));
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.delete(
  '/api/officials/:code',
  requireAuth,
  requireRoles('Admin'),
  asyncHandler(async (req, res) => {
    const info = await db.run('DELETE FROM staffOfficial WHERE code = ?', req.params.code);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Official not found.' });
      return;
    }
    res.json({ ok: true });
  })
);

// ========================= 2. DOCUMENT MANAGEMENT & CEDULA SYSTEM =========================

app.get(
  '/api/documents',
  requireAuth,
  requireRoles(...ROLES_DOCUMENTS),
  asyncHandler(async (_req, res) => {
    res.json(await db.all('SELECT * FROM documents ORDER BY docCode ASC'));
  })
);

const documentSchema = z.object({
  document: z.string().trim().min(2).max(140),
  amount: z.coerce.number().min(0).max(100000),
  description: z.string().trim().max(400).optional().default(''),
});

app.post(
  '/api/documents',
  requireAuth,
  requireRoles('Admin', 'Clerk'),
  asyncHandler(async (req, res) => {
    try {
      const d = documentSchema.parse(req.body);
      const docCode = await generateCode('DOC', 'documents', 'docCode');
      await db.run(
        'INSERT INTO documents (docCode, document, amount, description) VALUES (?, ?, ?, ?)',
        docCode,
        d.document,
        d.amount,
        d.description
      );
      res.status(201).json(await db.get('SELECT * FROM documents WHERE docCode = ?', docCode));
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.put(
  '/api/documents/:docCode',
  requireAuth,
  requireRoles('Admin', 'Clerk'),
  asyncHandler(async (req, res) => {
    try {
      const d = documentSchema.parse(req.body);
      const existing = await db.get('SELECT docCode FROM documents WHERE docCode = ?', req.params.docCode);
      if (!existing) {
        res.status(404).json({ error: 'Document template not found.' });
        return;
      }
      await db.run(
        'UPDATE documents SET document = ?, amount = ?, description = ? WHERE docCode = ?',
        d.document,
        d.amount,
        d.description,
        req.params.docCode
      );
      res.json(await db.get('SELECT * FROM documents WHERE docCode = ?', req.params.docCode));
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.post(
  '/api/documents/:docCode/template',
  requireAuth,
  requireRoles('Admin', 'Clerk'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      fileName: z.string().trim().min(1).max(160),
      base64Data: z.string().min(20),
    });
    try {
      const { fileName, base64Data } = schema.parse(req.body);
      const existing = await db.get<{ templateFile: string | null }>(
        'SELECT templateFile FROM documents WHERE docCode = ?',
        req.params.docCode
      );
      if (!existing) {
        res.status(404).json({ error: 'Document type not found.' });
        return;
      }
      const { storedName, cleanOriginalName } = savePdfTemplateFromBase64(base64Data, fileName);
      await db.run(
        'UPDATE documents SET templateFile = ?, templateOriginalName = ? WHERE docCode = ?',
        storedName,
        cleanOriginalName,
        req.params.docCode
      );
      deleteTemplateFile(existing.templateFile);
      res.json(await db.get('SELECT * FROM documents WHERE docCode = ?', req.params.docCode));
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.get(
  '/api/documents/:docCode/template',
  requireAuth,
  requireRoles(...ROLES_DOCUMENTS),
  asyncHandler(async (req, res) => {
    const row = await db.get<{ templateFile: string | null; templateOriginalName: string | null }>(
      'SELECT templateFile, templateOriginalName FROM documents WHERE docCode = ?',
      req.params.docCode
    );
    if (!row?.templateFile) {
      res.status(404).json({ error: 'No PDF template uploaded for this document.' });
      return;
    }
    const tplPath = getTemplatePath(row.templateFile);
    if (!tplPath || !fs.existsSync(tplPath)) {
      res.status(404).json({ error: 'Template file not found.' });
      return;
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${row.templateOriginalName || 'template.pdf'}"`);
    res.sendFile(tplPath);
  })
);

app.delete(
  '/api/documents/:docCode',
  requireAuth,
  requireRoles('Admin'),
  asyncHandler(async (req, res) => {
    const inUse = await db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM requests WHERE docCode = ?', req.params.docCode);
    if (Number(inUse?.cnt || 0) > 0) {
      res.status(409).json({ error: 'Cannot delete document type with existing requests.' });
      return;
    }
    const existing = await db.get<{ templateFile: string | null }>(
      'SELECT templateFile FROM documents WHERE docCode = ?',
      req.params.docCode
    );
    if (!existing) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    await db.run('DELETE FROM documents WHERE docCode = ?', req.params.docCode);
    deleteTemplateFile(existing.templateFile);
    res.json({ ok: true });
  })
);

// Cedulas
app.get(
  '/api/cedulas',
  requireAuth,
  requireRoles(...ROLES_DOCUMENTS),
  asyncHandler(async (_req, res) => {
    const rows = await db.all<Record<string, any>>(`
      SELECT c.*, r.firstName, r.middleName, r.lastName, r.sex, r.bday, r.birthPlace,
             r.civilStatus, r.citizenship, r.height, r.weight
      FROM cedulas c
      JOIN residents r ON r.code = c.resCode
      ORDER BY c.dateAcquired DESC, c.id DESC
    `);
    const enriched = await Promise.all(
      rows.map(async ({ firstName, middleName, lastName, ...c }) => ({
        ...c,
        amount: Number(c.amount),
        residentName: formatShortName(firstName, lastName),
        residentFullName: formatFullMiddleName(firstName, middleName, lastName),
        residentAddress: await getResidentAddressText(c.resCode),
      }))
    );
    res.json(enriched);
  })
);

app.get(
  '/api/cedulas/check/:resCode',
  requireAuth,
  requireRoles(...ROLES_DOCUMENTS),
  asyncHandler(async (req, res) => {
    const today = todayUtcDate();
    const validCedula = await db.get(
      `SELECT * FROM cedulas WHERE resCode = ? AND validity >= ? ORDER BY validity DESC, id DESC LIMIT 1`,
      req.params.resCode,
      today
    );
    const latestAny = await db.get(
      `SELECT * FROM cedulas WHERE resCode = ? ORDER BY validity DESC, id DESC LIMIT 1`,
      req.params.resCode
    );
    res.json({
      hasValidCedula: Boolean(validCedula),
      validCedula: validCedula || null,
      latestCedula: latestAny || null,
    });
  })
);

app.post(
  '/api/cedulas',
  requireAuth,
  requireRoles(...ROLES_DOCUMENTS),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      cedNo: z.string().trim().min(3).max(40).optional(),
      resCode: z.string().trim().min(1),
      amount: z.coerce.number().min(1).max(50000),
      dateAcquired: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      validity: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    });
    try {
      const d = schema.parse(req.body);
      const yr = new Date().getUTCFullYear();
      const cedNo = d.cedNo && d.cedNo.length > 0 ? d.cedNo : await generateCode(`CTC-${yr}`, 'cedulas', 'cedNo');
      const info = await db.run(
        'INSERT INTO cedulas (cedNo, resCode, amount, validity, dateAcquired, issuedBy) VALUES (?, ?, ?, ?, ?, ?)',
        cedNo,
        d.resCode,
        d.amount,
        d.validity,
        d.dateAcquired,
        req.user!.complete_name
      );
      const created = await db.get<Record<string, any>>(
        `SELECT c.*, r.firstName, r.middleName, r.lastName, r.sex, r.bday, r.birthPlace,
                r.civilStatus, r.citizenship, r.height, r.weight
         FROM cedulas c
         JOIN residents r ON r.code = c.resCode
         WHERE c.id = ?`,
        Number(info.lastInsertRowid)
      );
      if (created) {
        const { firstName, middleName, lastName, ...rest } = created;
        res.status(201).json({
          ...rest,
          amount: Number(rest.amount),
          residentName: formatShortName(firstName, lastName),
          residentFullName: formatFullMiddleName(firstName, middleName, lastName),
          residentAddress: await getResidentAddressText(rest.resCode),
        });
      } else {
        res.status(201).json({ cedNo });
      }
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

// Document Requests + Strict Payment Gate + Kagawad Bypass
app.get(
  '/api/requests',
  requireAuth,
  requireRoles(...ROLES_DOCUMENTS),
  asyncHandler(async (_req, res) => {
    const rows = await db.all<Record<string, any>>(`
      SELECT req.*, d.document AS documentName, d.amount AS documentAmount,
             CASE WHEN d.templateFile IS NOT NULL THEN 1 ELSE 0 END AS hasTemplate,
             r.firstName AS resFirstName, r.middleName AS resMiddleName, r.lastName AS resLastName,
             r.resType,
             COALESCE(u.complete_name, req.attendingClerkLabel) AS attendingClerkName,
             offRes.firstName AS offFirstName, offRes.lastName AS offLastName,
             off.position AS officialPosition
      FROM requests req
      JOIN documents d ON d.docCode = req.docCode
      JOIN residents r ON r.code = req.resCode
      LEFT JOIN users u ON u.id = req.attendingClerk
      LEFT JOIN staffOfficial off ON off.code = req.onDutyOfficial
      LEFT JOIN residents offRes ON offRes.code = off.resCode
      ORDER BY req.id DESC
    `);

    const paymentsMap = new Map<string, any>();
    const allPayments = await db.all<Record<string, any>>('SELECT * FROM payments');
    for (const p of allPayments) paymentsMap.set(p.reqCode, p);

    const enriched = await Promise.all(
      rows.map(async ({ resFirstName, resMiddleName, resLastName, offFirstName, offLastName, ...r }) => ({
        ...r,
        residentName: formatFullMiddleName(resFirstName, resMiddleName, resLastName),
        officialName: offFirstName ? formatShortName(offFirstName, offLastName) : null,
        hasTemplate: Boolean(r.hasTemplate),
        residentAddress: await getResidentAddressText(r.resCode),
        payment: paymentsMap.get(r.reqCode) || null,
      }))
    );

    res.json(enriched);
  })
);

const requestCreateSchema = z.object({
  docCode: z.string().trim().min(1),
  resCode: z.string().trim().min(1),
  purposeType: z.string().trim().min(1).max(120),
  purpose: z.string().trim().min(2).max(240),
  isBypass: z.boolean().optional().default(false),
  bypassReason: z.string().trim().max(240).optional().default(''),
  onDutyOfficial: z.string().trim().nullable().optional().default(null),
  cedulaNo: z.string().trim().max(40).nullable().optional().default(null),
  cedulaBypassed: z.boolean().optional().default(false),
  validity: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

app.post(
  '/api/requests',
  requireAuth,
  requireRoles(...ROLES_DOCUMENTS),
  asyncHandler(async (req, res) => {
    try {
      const d = requestCreateSchema.parse(req.body);
      const doc = await db.get<{ docCode: string; amount: number }>(
        'SELECT * FROM documents WHERE docCode = ?',
        d.docCode
      );
      if (!doc) {
        res.status(404).json({ error: 'Selected document type not found.' });
        return;
      }
      const resident = await db.get('SELECT code FROM residents WHERE code = ?', d.resCode);
      if (!resident) {
        res.status(404).json({ error: 'Selected resident not found.' });
        return;
      }

      if (d.onDutyOfficial) {
        const off = await db.get(
          `SELECT code FROM staffOfficial WHERE code = ? AND status = 'Active'`,
          d.onDutyOfficial
        );
        if (!off) {
          res.status(400).json({ error: 'Selected on-duty Kagawad / Barangay Official is invalid or inactive.' });
          return;
        }
      } else if (d.isBypass && doc.amount > 0) {
        res.status(400).json({
          error: 'Payment bypass requires selecting an on-duty Kagawad / Barangay Official who authorized the fee waiver.',
        });
        return;
      }

      let resolvedCedula = d.cedulaNo && d.cedulaNo.length > 0 ? d.cedulaNo : null;
      if (!resolvedCedula && !d.cedulaBypassed) {
        const today = todayUtcDate();
        const activeCed = await db.get<{ cedNo: string }>(
          'SELECT cedNo FROM cedulas WHERE resCode = ? AND validity >= ? ORDER BY validity DESC LIMIT 1',
          d.resCode,
          today
        );
        if (activeCed) {
          resolvedCedula = activeCed.cedNo;
        } else {
          res.status(400).json({
            error: 'No valid Cedula found on file for this resident. Enter a Cedula No.# or check Bypass Cedula.',
          });
          return;
        }
      }

      let requestStatus = 'Pending Payment';
      if (doc.amount === 0) {
        requestStatus = 'Free';
      } else if (d.isBypass) {
        requestStatus = 'Bypassed (Free)';
      }

      const defaultValidity = new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10);
      const yr = new Date().getUTCFullYear();
      const reqCode = await generateCode(`REQ-${yr}`, 'requests', 'reqCode');
      const firstActiveOfficial = await db.get<{ code: string }>(
        `SELECT code FROM staffOfficial WHERE status = 'Active' ORDER BY id ASC LIMIT 1`
      );
      const signatory = d.onDutyOfficial || firstActiveOfficial?.code || null;

      await db.run(
        `
        INSERT INTO requests (
          docCode, resCode, purposeType, purpose, requestStatus, attendingClerk, attendingClerkLabel,
          isBypass, bypassReason, onDutyOfficial, cedulaNo, cedulaBypassed, status, reqCode, validity, createdAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?, ?)
      `,
        d.docCode,
        d.resCode,
        d.purposeType,
        d.purpose,
        requestStatus,
        req.user!.id,
        req.user!.complete_name,
        d.isBypass && doc.amount > 0 ? 1 : 0,
        d.bypassReason,
        signatory,
        resolvedCedula,
        d.cedulaBypassed ? 1 : 0,
        reqCode,
        d.validity || defaultValidity,
        nowUtcDatetime()
      );

      res.status(201).json({ reqCode, requestStatus });
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

// Treasurer / Admin records payment -> unlocks printing!
app.post(
  '/api/requests/:reqCode/pay',
  requireAuth,
  requireRoles(...ROLES_TREASURER),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      orNo: z.string().trim().min(2).max(40).optional(),
      cedNo: z.string().trim().max(40).optional().default(''),
      amount: z.coerce.number().min(0).max(100000),
    });
    try {
      const d = schema.parse(req.body);
      const requestRow = await db.get<Record<string, any>>(
        'SELECT * FROM requests WHERE reqCode = ?',
        req.params.reqCode
      );
      if (!requestRow) {
        res.status(404).json({ error: 'Document request not found.' });
        return;
      }
      if (requestRow.requestStatus !== 'Pending Payment') {
        res.status(409).json({ error: `Request is already marked as ${requestRow.requestStatus}.` });
        return;
      }
      const yr = new Date().getUTCFullYear();
      const orNo = d.orNo && d.orNo.length > 0 ? d.orNo : await generateCode(`OR-${yr}`, 'payments', 'orNo');
      const cedNo = d.cedNo || requestRow.cedulaNo || '';
      const paidAt = nowUtcDatetime();

      await db.transaction(async (tx) => {
        await tx.run(
          'INSERT INTO payments (reqCode, orNo, cedNo, amount, recieveBy, paidAt) VALUES (?, ?, ?, ?, ?, ?)',
          requestRow.reqCode,
          orNo,
          cedNo,
          d.amount,
          req.user!.complete_name,
          paidAt
        );
        await tx.run(
          `UPDATE requests SET requestStatus = 'Paid', cedulaNo = COALESCE(NULLIF(?, ''), cedulaNo) WHERE reqCode = ?`,
          cedNo,
          requestRow.reqCode
        );
      });

      res.json({ ok: true, orNo, requestStatus: 'Paid' });
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

// Approve Kagawad payment bypass on an existing unpaid request
app.post(
  '/api/requests/:reqCode/bypass',
  requireAuth,
  requireRoles(...ROLES_DOCUMENTS),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      onDutyOfficial: z.string().trim().min(1),
      bypassReason: z.string().trim().min(3).max(240),
    });
    try {
      const d = schema.parse(req.body);
      const off = await db.get(`SELECT code FROM staffOfficial WHERE code = ? AND status = 'Active'`, d.onDutyOfficial);
      if (!off) {
        res.status(400).json({ error: 'Attending official not found or inactive.' });
        return;
      }
      const reqRow = await db.get<{ requestStatus: string }>(
        'SELECT requestStatus FROM requests WHERE reqCode = ?',
        req.params.reqCode
      );
      if (!reqRow) {
        res.status(404).json({ error: 'Request not found.' });
        return;
      }
      if (reqRow.requestStatus !== 'Pending Payment') {
        res.status(409).json({ error: 'Only unpaid requests can be bypassed.' });
        return;
      }
      await db.run(
        `UPDATE requests SET isBypass = 1, bypassReason = ?, onDutyOfficial = ?, requestStatus = 'Bypassed (Free)' WHERE reqCode = ?`,
        d.bypassReason,
        d.onDutyOfficial,
        req.params.reqCode
      );
      res.json({ ok: true, requestStatus: 'Bypassed (Free)' });
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

// STRICT PRINTING GATE: blocks PDF download if request is NOT paid (and not Free / Bypassed)
app.get(
  '/api/requests/:reqCode/pdf',
  requireAuth,
  requireRoles(...ROLES_DOCUMENTS),
  asyncHandler(async (req, res) => {
    const row = await db.get<Record<string, any>>(
      `
      SELECT req.*, d.document AS documentName, d.amount AS documentAmount, d.templateFile,
             r.firstName AS resFirstName, r.middleName AS resMiddleName, r.lastName AS resLastName,
             r.resType,
             offRes.firstName AS offFirstName, offRes.lastName AS offLastName,
             off.position AS officialPosition,
             p.orNo AS paymentOrNo, p.amount AS paymentAmount
      FROM requests req
      JOIN documents d ON d.docCode = req.docCode
      JOIN residents r ON r.code = req.resCode
      LEFT JOIN staffOfficial off ON off.code = req.onDutyOfficial
      LEFT JOIN residents offRes ON offRes.code = off.resCode
      LEFT JOIN payments p ON p.reqCode = req.reqCode
      WHERE req.reqCode = ?
    `,
      req.params.reqCode
    );

    if (!row) {
      res.status(404).json({ error: 'Document request not found.' });
      return;
    }

    const allowedStatuses = ['Paid', 'Bypassed (Free)', 'Free', 'Printed'];
    if (!allowedStatuses.includes(row.requestStatus)) {
      res.status(402).json({
        error: 'Payment required. Unpaid documents cannot be printed until settled at the Treasurer or bypassed by an attending Kagawad.',
      });
      return;
    }

    const branding = await getSystemSettingsRow();
    const residentName = formatFullMiddleName(row.resFirstName, row.resMiddleName, row.resLastName);
    const officialName = row.offFirstName ? formatShortName(row.offFirstName, row.offLastName) : branding.punongBarangay;

    const pdfBytes = await generateFilledPdfCertificate({
      templateFile: row.templateFile,
      documentName: row.documentName,
      reqCode: row.reqCode,
      residentName,
      residentAddress: await getResidentAddressText(row.resCode),
      resType: row.resType,
      purpose: row.purpose,
      purposeType: row.purposeType,
      issuedDate: new Date().toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' }),
      validity: row.validity,
      orNo: row.paymentOrNo || '',
      cedulaNo: row.cedulaNo || '',
      amount: row.paymentAmount ?? row.documentAmount ?? 0,
      isBypass: Boolean(row.isBypass),
      officialName,
      officialPosition: row.officialPosition || 'Punong Barangay',
      branding: {
        barangayName: branding.barangayName,
        municipality: branding.municipality,
        province: branding.province,
        address: branding.address,
        logoFile: branding.logoFile,
      },
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${row.reqCode}.pdf"`);
    res.send(Buffer.from(pdfBytes));
  })
);

app.post(
  '/api/requests/:reqCode/mark-printed',
  requireAuth,
  requireRoles(...ROLES_DOCUMENTS),
  asyncHandler(async (req, res) => {
    const row = await db.get<{ requestStatus: string }>(
      'SELECT requestStatus FROM requests WHERE reqCode = ?',
      req.params.reqCode
    );
    if (!row) {
      res.status(404).json({ error: 'Request not found.' });
      return;
    }
    if (!['Paid', 'Bypassed (Free)', 'Free', 'Printed'].includes(row.requestStatus)) {
      res.status(402).json({ error: 'Document cannot be printed before payment or authorized Kagawad bypass.' });
      return;
    }
    await db.run(`UPDATE requests SET requestStatus = 'Printed' WHERE reqCode = ?`, req.params.reqCode);
    res.json({ ok: true, requestStatus: 'Printed' });
  })
);

app.delete(
  '/api/requests/:reqCode',
  requireAuth,
  requireRoles('Admin', 'Clerk'),
  asyncHandler(async (req, res) => {
    const info = await db.run('DELETE FROM requests WHERE reqCode = ?', req.params.reqCode);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Request not found.' });
      return;
    }
    res.json({ ok: true });
  })
);

app.get(
  '/api/payments',
  requireAuth,
  requireRoles(...ROLES_DOCUMENTS),
  asyncHandler(async (_req, res) => {
    const rows = await db.all<Record<string, any>>(`
      SELECT p.*, d.document AS documentName, r.firstName, r.lastName
      FROM payments p
      JOIN requests req ON req.reqCode = p.reqCode
      JOIN documents d ON d.docCode = req.docCode
      JOIN residents r ON r.code = req.resCode
      ORDER BY p.paidAt DESC, p.id DESC
    `);
    res.json(
      rows.map(({ firstName, lastName, ...p }) => ({
        ...p,
        residentName: formatShortName(firstName, lastName),
      }))
    );
  })
);

// ========================= 3. INCIDENT & BLOTTER SYSTEM =========================

app.get(
  '/api/complaints',
  requireAuth,
  requireRoles(...ROLES_BLOTTER),
  asyncHandler(async (_req, res) => {
    const rows = await db.all<Record<string, any>>('SELECT * FROM complaints ORDER BY id DESC');
    const enriched = await Promise.all(
      rows.map(async (c) => {
        const latest = await db.get<{ actions: string }>(
          'SELECT actions FROM complaintStatus WHERE compCode = ? ORDER BY id DESC LIMIT 1',
          c.compCode
        );
        return {
          ...c,
          daysElapsed: Math.max(0, -diffDaysFromToday(c.createdAt)),
          latestAction: latest?.actions || c.status,
        };
      })
    );
    res.json(enriched);
  })
);

app.get(
  '/api/complaints/:compCode/logs',
  requireAuth,
  requireRoles(...ROLES_BLOTTER),
  asyncHandler(async (req, res) => {
    const logs = await db.all('SELECT * FROM complaintStatus WHERE compCode = ? ORDER BY id ASC', req.params.compCode);
    res.json(logs);
  })
);

app.get(
  '/api/complaints/:compCode/summons',
  requireAuth,
  requireRoles(...ROLES_BLOTTER),
  asyncHandler(async (req, res) => {
    const summons = await db.all('SELECT * FROM complaintSummons WHERE compCode = ? ORDER BY id DESC', req.params.compCode);
    res.json(summons);
  })
);

app.post(
  '/api/complaints/:compCode/summons',
  requireAuth,
  requireRoles(...ROLES_BLOTTER),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      summonNo: z.string().trim().min(2).max(60).default('1st Summon'),
      hearingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Hearing date must be YYYY-MM-DD'),
      hearingTime: z.string().trim().min(3).max(30).default('09:00'),
      venue: z.string().trim().min(2).max(200),
      presidingOfficial: z.string().trim().max(140).optional().default(''),
      notes: z.string().trim().max(1000).optional().default(''),
      logAsStatus: z.boolean().optional().default(true),
    });
    try {
      const d = schema.parse(req.body);
      const complaint = await db.get<{ compCode: string; complainant: string; respondent: string; issue: string }>(
        'SELECT compCode, complainant, respondent, issue FROM complaints WHERE compCode = ?',
        req.params.compCode
      );
      if (!complaint) {
        res.status(404).json({ error: 'Complaint not found.' });
        return;
      }
      const branding = await getSystemSettingsRow();
      const yr = new Date().getUTCFullYear();
      const summonCode = await generateCode(`SUM-${yr}`, 'complaintSummons', 'summonCode');
      const official = d.presidingOfficial || branding.punongBarangay;
      const now = nowUtcDatetime();

      await db.transaction(async (tx) => {
        await tx.run(
          `
          INSERT INTO complaintSummons
            (summonCode, compCode, summonNo, hearingDate, hearingTime, venue, presidingOfficial, notes, issuedBy, issuedAt)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
          summonCode,
          complaint.compCode,
          d.summonNo,
          d.hearingDate,
          d.hearingTime,
          d.venue,
          official,
          d.notes,
          req.user!.complete_name,
          now
        );

        if (d.logAsStatus) {
          const desc = `${d.summonNo} (${summonCode}) issued for "${complaint.issue}" — scheduled on ${d.hearingDate} at ${d.hearingTime}, ${d.venue}.`;
          await tx.run(
            `
            INSERT INTO complaintStatus (compCode, actions, description, status, loggedBy, loggedAt)
            VALUES (?, ?, ?, 'Summon Served', ?, ?)
          `,
            complaint.compCode,
            `${d.summonNo} Issued`,
            desc,
            req.user!.complete_name,
            now
          );
          await tx.run(
            `UPDATE complaints SET status = 'Summon Served' WHERE compCode = ? AND status NOT IN ('Resolved', 'Dismissed')`,
            complaint.compCode
          );
        }
      });

      const created = await db.get('SELECT * FROM complaintSummons WHERE summonCode = ?', summonCode);
      res.status(201).json(created);
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

const complaintSchema = z.object({
  complainant: z.string().trim().min(2).max(140),
  respondent: z.string().trim().min(2).max(140),
  issue: z.string().trim().min(2).max(120),
  description: z.string().trim().min(5).max(1200),
  createdAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

app.post(
  '/api/complaints',
  requireAuth,
  requireRoles(...ROLES_BLOTTER),
  asyncHandler(async (req, res) => {
    try {
      const d = complaintSchema.parse(req.body);
      const yr = new Date().getUTCFullYear();
      const compCode = await generateCode(`BLT-${yr}`, 'complaints', 'compCode');
      const createdAt = d.createdAt || todayUtcDate();
      const loggedAt = nowUtcDatetime();
      await db.transaction(async (tx) => {
        await tx.run(
          `INSERT INTO complaints (compCode, complainant, respondent, description, issue, status, verdict, createdAt)
           VALUES (?, ?, ?, ?, ?, 'Filed', '', ?)`,
          compCode,
          d.complainant,
          d.respondent,
          d.description,
          d.issue,
          createdAt
        );
        await tx.run(
          `INSERT INTO complaintStatus (compCode, actions, description, status, loggedBy, loggedAt)
           VALUES (?, 'Complaint Filed', ?, 'Filed', ?, ?)`,
          compCode,
          'Initial blotter entry logged.',
          req.user!.complete_name,
          loggedAt
        );
      });
      res.status(201).json(await db.get('SELECT * FROM complaints WHERE compCode = ?', compCode));
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.put(
  '/api/complaints/:compCode',
  requireAuth,
  requireRoles(...ROLES_BLOTTER),
  asyncHandler(async (req, res) => {
    try {
      const d = complaintSchema.parse(req.body);
      const exists = await db.get('SELECT compCode FROM complaints WHERE compCode = ?', req.params.compCode);
      if (!exists) {
        res.status(404).json({ error: 'Complaint not found.' });
        return;
      }
      await db.run(
        'UPDATE complaints SET complainant = ?, respondent = ?, issue = ?, description = ? WHERE compCode = ?',
        d.complainant,
        d.respondent,
        d.issue,
        d.description,
        req.params.compCode
      );
      res.json(await db.get('SELECT * FROM complaints WHERE compCode = ?', req.params.compCode));
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.post(
  '/api/complaints/:compCode/status',
  requireAuth,
  requireRoles(...ROLES_BLOTTER),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      actions: z.string().trim().min(2).max(120),
      description: z.string().trim().max(800).optional().default(''),
      status: z.enum(['Filed', 'Action Taken', 'Summon Served', 'Discussed', 'Escalated', 'Resolved', 'Dismissed']),
    });
    try {
      const d = schema.parse(req.body);
      const exists = await db.get('SELECT compCode FROM complaints WHERE compCode = ?', req.params.compCode);
      if (!exists) {
        res.status(404).json({ error: 'Complaint not found.' });
        return;
      }
      const loggedAt = nowUtcDatetime();
      await db.transaction(async (tx) => {
        await tx.run(
          'INSERT INTO complaintStatus (compCode, actions, description, status, loggedBy, loggedAt) VALUES (?, ?, ?, ?, ?, ?)',
          req.params.compCode,
          d.actions,
          d.description,
          d.status,
          req.user!.complete_name,
          loggedAt
        );
        await tx.run('UPDATE complaints SET status = ? WHERE compCode = ?', d.status, req.params.compCode);
      });
      res.status(201).json({
        logs: await db.all('SELECT * FROM complaintStatus WHERE compCode = ? ORDER BY id ASC', req.params.compCode),
      });
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.post(
  '/api/complaints/:compCode/verdict',
  requireAuth,
  requireRoles(...ROLES_BLOTTER),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      verdict: z.string().trim().min(5).max(2000),
      status: z.enum(['Resolved', 'Escalated', 'Dismissed']).optional().default('Resolved'),
    });
    try {
      const d = schema.parse(req.body);
      const exists = await db.get('SELECT compCode FROM complaints WHERE compCode = ?', req.params.compCode);
      if (!exists) {
        res.status(404).json({ error: 'Complaint not found.' });
        return;
      }
      const today = todayUtcDate();
      const loggedAt = nowUtcDatetime();
      await db.transaction(async (tx) => {
        await tx.run(
          'UPDATE complaints SET verdict = ?, verdictDate = ?, status = ? WHERE compCode = ?',
          d.verdict,
          today,
          d.status,
          req.params.compCode
        );
        await tx.run(
          `INSERT INTO complaintStatus (compCode, actions, description, status, loggedBy, loggedAt)
           VALUES (?, 'Verdict Recorded', ?, ?, ?, ?)`,
          req.params.compCode,
          d.verdict.slice(0, 280),
          d.status,
          req.user!.complete_name,
          loggedAt
        );
      });
      res.json(await db.get('SELECT * FROM complaints WHERE compCode = ?', req.params.compCode));
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.delete(
  '/api/complaints/:compCode',
  requireAuth,
  requireRoles(...ROLES_BLOTTER),
  asyncHandler(async (req, res) => {
    const info = await db.run('DELETE FROM complaints WHERE compCode = ?', req.params.compCode);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }
    res.json({ ok: true });
  })
);

// ========================= 4. BUSINESS PERMIT & REGISTRATION SYSTEM =========================

app.get(
  '/api/business-categories',
  requireAuth,
  requireRoles(...ROLES_BUSINESS),
  asyncHandler(async (_req, res) => {
    const cats = await db.all<Record<string, any>>('SELECT * FROM businessCategory ORDER BY categoryName ASC');
    const enriched = await Promise.all(
      cats.map(async (c) => ({
        ...c,
        requirements: await db.all(
          'SELECT * FROM businessRequirements WHERE categoryCode = ? ORDER BY id ASC',
          c.categoryCode
        ),
      }))
    );
    res.json(enriched);
  })
);

app.post(
  '/api/business-categories',
  requireAuth,
  requireRoles(...ROLES_BUSINESS),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      categoryName: z.string().trim().min(2).max(100),
      requirements: z.array(z.string().trim().min(2).max(160)).optional().default([]),
    });
    try {
      const d = schema.parse(req.body);
      const categoryCode = await generateCode('CAT', 'businessCategory', 'categoryCode');
      await db.transaction(async (tx) => {
        await tx.run(
          'INSERT INTO businessCategory (categoryName, categoryCode) VALUES (?, ?)',
          d.categoryName,
          categoryCode
        );
        for (const rq of d.requirements) {
          await tx.run('INSERT INTO businessRequirements (categoryCode, requirements) VALUES (?, ?)', categoryCode, rq);
        }
      });
      res.status(201).json({ categoryCode });
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.post(
  '/api/business-categories/:categoryCode/requirements',
  requireAuth,
  requireRoles(...ROLES_BUSINESS),
  asyncHandler(async (req, res) => {
    const schema = z.object({ requirements: z.string().trim().min(2).max(160) });
    try {
      const d = schema.parse(req.body);
      await db.run(
        'INSERT INTO businessRequirements (categoryCode, requirements) VALUES (?, ?)',
        req.params.categoryCode,
        d.requirements
      );
      res.status(201).json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.delete(
  '/api/business-requirements/:id',
  requireAuth,
  requireRoles(...ROLES_BUSINESS),
  asyncHandler(async (req, res) => {
    await db.run('DELETE FROM businessRequirements WHERE id = ?', Number(req.params.id));
    res.json({ ok: true });
  })
);

app.get(
  '/api/businesses',
  requireAuth,
  requireRoles(...ROLES_BUSINESS, 'Barangay Responder'),
  asyncHandler(async (_req, res) => {
    const rows = await db.all<Record<string, any>>(`
      SELECT b.*, r.firstName AS ownerFirstName, r.lastName AS ownerLastName, r.resType AS ownerResType,
             c.categoryName, ab.permitNo, ab.validity, ab.issuedAt, ab.closureIssuedAt, ab.closureReason
      FROM businesses b
      JOIN residents r ON r.code = b.resCode
      LEFT JOIN businessCategory c ON c.categoryCode = b.category
      LEFT JOIN activeBusiness ab ON ab.businessCode = b.businessCode
      ORDER BY b.id DESC
    `);
    const enriched = await Promise.all(
      rows.map(({ ownerFirstName, ownerLastName, ...rest }) =>
        enrichBusiness({ ...rest, ownerName: formatShortName(ownerFirstName, ownerLastName) })
      )
    );
    res.json(enriched);
  })
);

const businessSchema = z.object({
  resCode: z.string().trim().min(1),
  businessName: z.string().trim().min(2).max(140),
  description: z.string().trim().max(400).optional().default(''),
  address: z.string().trim().min(3).max(200),
  category: z.string().trim().min(1),
  productService: z.string().trim().max(240).optional().default(''),
  latt: z.coerce.number().min(-90).max(90).nullable().optional().default(null),
  long: z.coerce.number().min(-180).max(180).nullable().optional().default(null),
  checkedRequirements: z.array(z.string()).optional().default([]),
  validity: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

app.post(
  '/api/businesses',
  requireAuth,
  requireRoles(...ROLES_BUSINESS),
  asyncHandler(async (req, res) => {
    try {
      const d = businessSchema.parse(req.body);
      const businessCode = await generateCode('BIZ', 'businesses', 'businessCode');
      const yr = new Date().getUTCFullYear();
      const permitNo = await generateCode(`BP-${yr}`, 'activeBusiness', 'permitNo');
      const today = todayUtcDate();
      const validity = d.validity || new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);

      await db.transaction(async (tx) => {
        await tx.run(
          `
          INSERT INTO businesses (resCode, businessName, description, address, category, productService, businessCode, status, \`long\`, latt, checkedRequirements)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?, ?)
        `,
          d.resCode,
          d.businessName,
          d.description,
          d.address,
          d.category,
          d.productService,
          businessCode,
          d.long,
          d.latt,
          JSON.stringify(d.checkedRequirements)
        );
        await tx.run(
          'INSERT INTO activeBusiness (businessCode, permitNo, issuedAt, validity) VALUES (?, ?, ?, ?)',
          businessCode,
          permitNo,
          today,
          validity
        );
      });
      res.status(201).json({ businessCode, permitNo });
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.put(
  '/api/businesses/:businessCode',
  requireAuth,
  requireRoles(...ROLES_BUSINESS),
  asyncHandler(async (req, res) => {
    try {
      const d = businessSchema.parse(req.body);
      const exists = await db.get('SELECT businessCode FROM businesses WHERE businessCode = ?', req.params.businessCode);
      if (!exists) {
        res.status(404).json({ error: 'Business not found.' });
        return;
      }
      await db.run(
        `
        UPDATE businesses SET resCode = ?, businessName = ?, description = ?, address = ?,
          category = ?, productService = ?, \`long\` = ?, latt = ?, checkedRequirements = ?
        WHERE businessCode = ?
      `,
        d.resCode,
        d.businessName,
        d.description,
        d.address,
        d.category,
        d.productService,
        d.long,
        d.latt,
        JSON.stringify(d.checkedRequirements),
        req.params.businessCode
      );
      if (d.validity) {
        await db.run('UPDATE activeBusiness SET validity = ? WHERE businessCode = ?', d.validity, req.params.businessCode);
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.post(
  '/api/businesses/:businessCode/renew',
  requireAuth,
  requireRoles(...ROLES_BUSINESS),
  asyncHandler(async (req, res) => {
    const schema = z.object({ validity: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });
    try {
      const { validity } = schema.parse(req.body);
      const today = todayUtcDate();
      const nextPermit = await generateCode(`BP-${new Date().getUTCFullYear()}`, 'activeBusiness', 'permitNo');
      await db.transaction(async (tx) => {
        await tx.run(`UPDATE businesses SET status = 'Active' WHERE businessCode = ?`, req.params.businessCode);
        const exists = await tx.get('SELECT id FROM activeBusiness WHERE businessCode = ?', req.params.businessCode);
        if (exists) {
          await tx.run(
            'UPDATE activeBusiness SET validity = ?, issuedAt = ?, closureIssuedAt = NULL, closureReason = NULL WHERE businessCode = ?',
            validity,
            today,
            req.params.businessCode
          );
        } else {
          await tx.run(
            'INSERT INTO activeBusiness (businessCode, permitNo, issuedAt, validity) VALUES (?, ?, ?, ?)',
            req.params.businessCode,
            nextPermit,
            today,
            validity
          );
        }
      });
      res.json({ ok: true, validity });
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.post(
  '/api/businesses/:businessCode/closure',
  requireAuth,
  requireRoles(...ROLES_BUSINESS),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      reason: z.string().trim().min(5).max(500),
    });
    try {
      const { reason } = schema.parse(req.body);
      const today = todayUtcDate();
      await db.transaction(async (tx) => {
        await tx.run(`UPDATE businesses SET status = 'Closed' WHERE businessCode = ?`, req.params.businessCode);
        await tx.run(
          'UPDATE activeBusiness SET closureIssuedAt = ?, closureReason = ? WHERE businessCode = ?',
          today,
          reason,
          req.params.businessCode
        );
      });
      res.json({ ok: true, closureIssuedAt: today });
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.delete(
  '/api/businesses/:businessCode',
  requireAuth,
  requireRoles(...ROLES_BUSINESS),
  asyncHandler(async (req, res) => {
    const info = await db.run('DELETE FROM businesses WHERE businessCode = ?', req.params.businessCode);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }
    res.json({ ok: true });
  })
);

// ========================= 5. GIS MODULE DATA =========================

app.get(
  '/api/gis/overview',
  requireAuth,
  requireRoles(...ROLES_GIS),
  asyncHandler(async (_req, res) => {
    const households = await db.all<Record<string, any>>('SELECT * FROM household ORDER BY code ASC');
    const residents = await db.all(`
      SELECT code, firstName, middleName, lastName, houseHoldCode, resType, sex, bday, isPWD, isIPMember, status
      FROM residents
      WHERE status = 'Active'
      ORDER BY lastName ASC, firstName ASC
    `);
    const bizRows = await db.all<Record<string, any>>(`
      SELECT b.businessCode, b.businessName, b.address, b.productService, b.latt, b.\`long\`, b.status,
             c.categoryName, ab.validity, r.firstName AS ownerFirstName, r.lastName AS ownerLastName
      FROM businesses b
      JOIN residents r ON r.code = b.resCode
      LEFT JOIN businessCategory c ON c.categoryCode = b.category
      LEFT JOIN activeBusiness ab ON ab.businessCode = b.businessCode
      WHERE b.latt IS NOT NULL AND b.\`long\` IS NOT NULL
    `);
    const businesses = bizRows.map(({ ownerFirstName, ownerLastName, ...b }) => ({
      ...b,
      ownerName: formatShortName(ownerFirstName, ownerLastName),
    }));

    const facilities = [
      { id: 'FAC-1', name: 'Barangay San Isidro Hall', type: 'Government Hall', address: 'Purok 1, National Hwy.', latt: 14.1494, long: 121.3145 },
      { id: 'FAC-2', name: 'Barangay Health Center & Birthing Unit', type: 'Health Facility', address: 'Purok 1, Mabini St.', latt: 14.1497, long: 121.3141 },
      { id: 'FAC-3', name: 'San Isidro Covered Court & Evacuation Center', type: 'Evacuation Center', address: 'Purok 2, Rizal Ave.', latt: 14.1505, long: 121.3152 },
    ];

    res.json({ households, residents, businesses, facilities });
  })
);

// ========================= 6. BARANGAY IDENTIFICATION SYSTEM =========================

app.get(
  '/api/ids',
  requireAuth,
  requireRoles(...ROLES_IDS),
  asyncHandler(async (_req, res) => {
    const rows = await db.all<Record<string, any>>(`
      SELECT i.*,
             r.firstName, r.middleName, r.lastName,
             r.bday, r.sex, r.bloodType, r.civilStatus, r.photoFile
      FROM residentIds i
      JOIN residents r ON r.code = i.resCode
      ORDER BY i.id DESC
    `);

    const formatted = await Promise.all(
      rows.map(async ({ photoFile, firstName, middleName, lastName, ...row }) => {
        const days = diffDaysFromToday(row.expiryDate);
        const computedState =
          row.status === 'Revoked' ? 'Revoked' : days < 0 ? 'Expired' : days <= 30 ? 'Expiring Soon' : 'Active';
        return {
          ...row,
          residentName: formatFullMiddleName(firstName, middleName, lastName),
          address: await getResidentAddressText(row.resCode),
          photoUrl: photoFile ? `/api/residents/${encodeURIComponent(row.resCode)}/photo` : null,
          computedState,
        };
      })
    );

    res.json(formatted);
  })
);

app.post(
  '/api/ids',
  requireAuth,
  requireRoles(...ROLES_IDS),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      resCode: z.string().trim().min(1),
      validityYears: z.coerce.number().int().min(1).max(5).optional().default(1),
      emergencyContact: z.string().trim().min(2).max(120),
      emergencyPhone: z.string().trim().min(5).max(40),
    });
    try {
      const d = schema.parse(req.body);
      const yr = new Date().getUTCFullYear();
      const cardCode = await generateCode(`BID-${yr}`, 'residentIds', 'cardCode');
      const issuedAt = todayUtcDate();
      const exp = new Date();
      exp.setUTCFullYear(exp.getUTCFullYear() + d.validityYears);
      const expiryDate = exp.toISOString().slice(0, 10);
      await db.run(
        `
        INSERT INTO residentIds (cardCode, resCode, issuedAt, expiryDate, status, emergencyContact, emergencyPhone, renewalCount, issuedBy)
        VALUES (?, ?, ?, ?, 'Active', ?, ?, 0, ?)
      `,
        cardCode,
        d.resCode,
        issuedAt,
        expiryDate,
        d.emergencyContact,
        d.emergencyPhone,
        req.user!.complete_name
      );
      res.status(201).json({ cardCode, issuedAt, expiryDate });
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.post(
  '/api/ids/:cardCode/renew',
  requireAuth,
  requireRoles(...ROLES_IDS),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      validityYears: z.coerce.number().int().min(1).max(5).optional().default(1),
    });
    try {
      const { validityYears } = schema.parse(req.body);
      const exp = new Date();
      exp.setUTCFullYear(exp.getUTCFullYear() + validityYears);
      const expiryDate = exp.toISOString().slice(0, 10);
      const issuedAt = todayUtcDate();
      const info = await db.run(
        `UPDATE residentIds SET issuedAt = ?, expiryDate = ?, status = 'Active', renewalCount = renewalCount + 1 WHERE cardCode = ?`,
        issuedAt,
        expiryDate,
        req.params.cardCode
      );
      if (info.changes === 0) {
        res.status(404).json({ error: 'ID card not found.' });
        return;
      }
      res.json({ ok: true, issuedAt, expiryDate });
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.patch(
  '/api/ids/:cardCode/status',
  requireAuth,
  requireRoles(...ROLES_IDS),
  asyncHandler(async (req, res) => {
    const schema = z.object({ status: z.enum(['Active', 'Revoked']) });
    try {
      const { status } = schema.parse(req.body);
      await db.run('UPDATE residentIds SET status = ? WHERE cardCode = ?', status, req.params.cardCode);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

// ========================= 7. BARANGAY HEALTH INFORMATION SYSTEM =========================

app.get(
  '/api/health',
  requireAuth,
  requireRoles(...ROLES_HEALTH),
  asyncHandler(async (_req, res) => {
    const rows = await db.all<Record<string, any>>(`
      SELECT
        r.code,
        r.firstName,
        r.middleName,
        r.lastName,
        r.sex,
        r.bday,
        r.bloodType,
        r.height,
        r.weight,
        r.isPWD,
        r.isIPMember,
        r.resType,
        r.photoFile,
        COALESCE(b.allergies, '') AS allergies,
        COALESCE(b.chronicCondition, '') AS chronicCondition,
        COALESCE(b.updatedAt, '') AS profileUpdatedAt,
        (SELECT COUNT(*) FROM maintenance m WHERE m.resCode = r.code) AS maintenanceCount,
        (SELECT COUNT(*) FROM vaccinationHistory v WHERE v.resCode = r.code) AS vaccinationCount,
        (SELECT COUNT(*) FROM hospitalizationHistory h WHERE h.resCode = r.code) AS hospitalizationCount
      FROM residents r
      LEFT JOIN basicMedRecs b ON b.resCode = r.code
      ORDER BY r.lastName ASC, r.firstName ASC
    `);

    res.json(
      rows.map(({ photoFile, ...rest }) => ({
        ...rest,
        maintenanceCount: Number(rest.maintenanceCount || 0),
        vaccinationCount: Number(rest.vaccinationCount || 0),
        hospitalizationCount: Number(rest.hospitalizationCount || 0),
        photoUrl: photoFile ? `/api/residents/${encodeURIComponent(rest.code)}/photo` : null,
      }))
    );
  })
);

app.get(
  '/api/health/:resCode',
  requireAuth,
  requireRoles(...ROLES_HEALTH),
  asyncHandler(async (req, res) => {
    const resCode = req.params.resCode;
    const residentRow = await db.get<Record<string, any>>(
      'SELECT code, firstName, middleName, lastName, sex, bday, bloodType, height, weight, isPWD, isIPMember, resType, civilStatus, photoFile FROM residents WHERE code = ?',
      resCode
    );
    if (!residentRow) {
      res.status(404).json({ error: 'Resident not found.' });
      return;
    }
    const { photoFile, ...resFields } = residentRow;
    const resident = {
      ...resFields,
      address: await getResidentAddressText(resCode),
      photoUrl: photoFile ? `/api/residents/${encodeURIComponent(resCode)}/photo` : null,
    };
    const basicMedRec = (await db.get('SELECT * FROM basicMedRecs WHERE resCode = ?', resCode)) || {
      resCode,
      allergies: '',
      chronicCondition: '',
      famMedHistory: '',
      currentMedication: '',
    };
    const maintenance = await db.all('SELECT * FROM maintenance WHERE resCode = ? ORDER BY id DESC', resCode);
    const vaccinationHistory = await db.all(
      'SELECT * FROM vaccinationHistory WHERE resCode = ? ORDER BY dateVaccinated DESC',
      resCode
    );
    const hospitalizationHistory = await db.all(
      'SELECT * FROM hospitalizationHistory WHERE resCode = ? ORDER BY dateAdmit DESC',
      resCode
    );
    res.json({ resident, basicMedRec, maintenance, vaccinationHistory, hospitalizationHistory });
  })
);

app.put(
  '/api/health/:resCode/basic',
  requireAuth,
  requireRoles(...ROLES_HEALTH),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      allergies: z.string().trim().max(400),
      chronicCondition: z.string().trim().max(400),
      famMedHistory: z.string().trim().max(500),
      currentMedication: z.string().trim().max(400),
    });
    try {
      const d = schema.parse(req.body);
      const updatedAt = nowUtcDatetime();
      await db.transaction(async (tx) => {
        const existing = await tx.get('SELECT id FROM basicMedRecs WHERE resCode = ?', req.params.resCode);
        if (existing) {
          await tx.run(
            `UPDATE basicMedRecs
             SET allergies = ?, chronicCondition = ?, famMedHistory = ?, currentMedication = ?, updatedAt = ?
             WHERE resCode = ?`,
            d.allergies,
            d.chronicCondition,
            d.famMedHistory,
            d.currentMedication,
            updatedAt,
            req.params.resCode
          );
        } else {
          await tx.run(
            `INSERT INTO basicMedRecs (resCode, allergies, chronicCondition, famMedHistory, currentMedication, updatedAt)
             VALUES (?, ?, ?, ?, ?, ?)`,
            req.params.resCode,
            d.allergies,
            d.chronicCondition,
            d.famMedHistory,
            d.currentMedication,
            updatedAt
          );
        }
      });
      res.json(await db.get('SELECT * FROM basicMedRecs WHERE resCode = ?', req.params.resCode));
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.post(
  '/api/health/:resCode/maintenance',
  requireAuth,
  requireRoles(...ROLES_HEALTH),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      medicine: z.string().trim().min(2).max(140),
      medicationFor: z.string().trim().min(2).max(140),
      dosage: z.string().trim().max(120).optional().default(''),
      status: z.enum(['Active', 'Discontinued']).optional().default('Active'),
    });
    try {
      const d = schema.parse(req.body);
      await db.run(
        'INSERT INTO maintenance (resCode, medicine, medicationFor, dosage, status) VALUES (?, ?, ?, ?, ?)',
        req.params.resCode,
        d.medicine,
        d.medicationFor,
        d.dosage,
        d.status
      );
      res.status(201).json(await db.all('SELECT * FROM maintenance WHERE resCode = ? ORDER BY id DESC', req.params.resCode));
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.delete(
  '/api/health/maintenance/:id',
  requireAuth,
  requireRoles(...ROLES_HEALTH),
  asyncHandler(async (req, res) => {
    await db.run('DELETE FROM maintenance WHERE id = ?', Number(req.params.id));
    res.json({ ok: true });
  })
);

app.post(
  '/api/health/:resCode/vaccinations',
  requireAuth,
  requireRoles(...ROLES_HEALTH),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      dateVaccinated: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      vaccine: z.string().trim().min(2).max(140),
      dose: z.string().trim().max(60).optional().default('1st Dose'),
      administeredBy: z.string().trim().max(140).optional().default('Brgy. San Isidro Health Center'),
    });
    try {
      const d = schema.parse(req.body);
      await db.run(
        'INSERT INTO vaccinationHistory (resCode, dateVaccinated, vaccine, dose, administeredBy) VALUES (?, ?, ?, ?, ?)',
        req.params.resCode,
        d.dateVaccinated,
        d.vaccine,
        d.dose,
        d.administeredBy
      );
      res
        .status(201)
        .json(await db.all('SELECT * FROM vaccinationHistory WHERE resCode = ? ORDER BY dateVaccinated DESC', req.params.resCode));
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.delete(
  '/api/health/vaccinations/:id',
  requireAuth,
  requireRoles(...ROLES_HEALTH),
  asyncHandler(async (req, res) => {
    await db.run('DELETE FROM vaccinationHistory WHERE id = ?', Number(req.params.id));
    res.json({ ok: true });
  })
);

app.post(
  '/api/health/:resCode/hospitalizations',
  requireAuth,
  requireRoles(...ROLES_HEALTH),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      dateAdmit: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      dateRelease: z.string().trim().max(10).optional().default(''),
      hospitalName: z.string().trim().min(2).max(160),
      diagnosis: z.string().trim().max(260).optional().default(''),
    });
    try {
      const d = schema.parse(req.body);
      await db.run(
        'INSERT INTO hospitalizationHistory (resCode, dateAdmit, dateRelease, hospitalName, diagnosis) VALUES (?, ?, ?, ?, ?)',
        req.params.resCode,
        d.dateAdmit,
        d.dateRelease,
        d.hospitalName,
        d.diagnosis
      );
      res
        .status(201)
        .json(await db.all('SELECT * FROM hospitalizationHistory WHERE resCode = ? ORDER BY dateAdmit DESC', req.params.resCode));
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.delete(
  '/api/health/hospitalizations/:id',
  requireAuth,
  requireRoles(...ROLES_HEALTH),
  asyncHandler(async (req, res) => {
    await db.run('DELETE FROM hospitalizationHistory WHERE id = ?', Number(req.params.id));
    res.json({ ok: true });
  })
);

// ========================= ADMIN USER MANAGEMENT =========================

app.get(
  '/api/users',
  requireAuth,
  requireRoles('Admin'),
  asyncHandler(async (_req, res) => {
    const rows = await db.all(
      'SELECT id, complete_name, contact, role, status, username, createdAt FROM users ORDER BY id ASC'
    );
    res.json(rows);
  })
);

const createUserSchema = z.object({
  complete_name: z.string().trim().min(2).max(120),
  contact: z.string().trim().max(40).optional().default(''),
  role: z.enum([
    'Admin',
    'Clerk',
    'Survey Personnel',
    'Treasurer',
    'Barangay Responder',
    'Barangay Health Worker',
  ]),
  username: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9._-]+$/),
  password: z.string().min(8).max(128),
});

app.post(
  '/api/users',
  requireAuth,
  requireRoles('Admin'),
  asyncHandler(async (req, res) => {
    try {
      const d = createUserSchema.parse(req.body);
      const pwHash = hashPassword(d.password);
      const info = await db.run(
        `INSERT INTO users (complete_name, contact, role, status, username, passwordHash, createdAt)
         VALUES (?, ?, ?, 'Active', ?, ?, ?)`,
        d.complete_name,
        d.contact,
        d.role,
        d.username,
        pwHash,
        nowUtcDatetime()
      );
      res.status(201).json(
        await db.get(
          'SELECT id, complete_name, contact, role, status, username, createdAt FROM users WHERE id = ?',
          Number(info.lastInsertRowid)
        )
      );
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

app.patch(
  '/api/users/:id',
  requireAuth,
  requireRoles('Admin'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      role: z
        .enum([
          'Admin',
          'Clerk',
          'Survey Personnel',
          'Treasurer',
          'Barangay Responder',
          'Barangay Health Worker',
        ])
        .optional(),
      status: z.enum(['Active', 'Inactive']).optional(),
      password: z.string().min(8).max(128).optional(),
      contact: z.string().trim().max(40).optional(),
    });
    try {
      const id = Number(req.params.id);
      const d = schema.parse(req.body);
      if (id === req.user!.id && d.status === 'Inactive') {
        res.status(400).json({ error: 'You cannot deactivate your own active administrator account.' });
        return;
      }
      if (d.role) await db.run('UPDATE users SET role = ? WHERE id = ?', d.role, id);
      if (d.status) {
        await db.run('UPDATE users SET status = ? WHERE id = ?', d.status, id);
        if (d.status === 'Inactive') await revokeAllUserSessions(id);
      }
      if (d.contact !== undefined) await db.run('UPDATE users SET contact = ? WHERE id = ?', d.contact, id);
      if (d.password) {
        await db.run('UPDATE users SET passwordHash = ? WHERE id = ?', hashPassword(d.password), id);
        await revokeAllUserSessions(id);
      }
      res.json(
        await db.get('SELECT id, complete_name, contact, role, status, username, createdAt FROM users WHERE id = ?', id)
      );
    } catch (err) {
      res.status(400).json({ error: parseValidationError(err) });
    }
  })
);

// Unknown /api routes return JSON 404
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Clean JSON error handler for /api routes
app.use('/api', (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[BMIS API Error]', err);
  if (res.headersSent) return;
  res.status(500).json({ error: 'An internal server error occurred. Please try again.' });
});

// ========================= VITE / STATIC SERVING =========================

async function startServer() {
  let dbInit: Awaited<ReturnType<typeof initDatabase>>;
  try {
    dbInit = await initDatabase();
  } catch (err) {
    console.error('[BMIS DB Startup Error]', err instanceof Error ? err.message : err);
    process.exit(1);
  }

  const distDir = path.resolve(process.cwd(), 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    const modeLabel =
      dbInit.activeMode === 'dual'
        ? 'MYSQL -> JSON (MySQL Primary, Live JSON Reflection)'
        : dbInit.activeMode === 'mysql'
          ? 'MYSQL ONLY'
          : 'JSON FALLBACK (data/bis_db.json)';

    console.log('');
    console.log('==============================================================');
    console.log('  BARANGAY MANAGEMENT INFORMATION SYSTEM (BMIS)');
    console.log(`  Server URL        : http://localhost:${PORT}`);
    console.log(`  Active DB Engine  : ${modeLabel}`);
    if (dbInit.mysqlConnected) {
      console.log(
        `  MySQL Initiation  : COMPLETED (${dbInit.mysqlVersion || 'MySQL'} - Ready)`
      );
    } else if (dbInit.requestedMode === 'mysql' || dbInit.requestedMode === 'dual') {
      console.log('  MySQL Initiation  : NOT CONNECTED (Fallback active: data/bis_db.json)');
      console.log('  Initiation Prompt : Run "npm run db:init" or configure MySQL in');
      console.log('                      Admin Console -> Database Configuration.');
    } else {
      console.log('  MySQL Initiation  : Standby (JSON-only mode selected)');
      console.log('  Initiation Prompt : Run "npm run db:init" to initialize bis_db in MySQL.');
    }
    console.log(`  JSON Data File    : data/bis_db.json`);
    console.log(`  Detail            : ${dbInit.initiationMessage}`);
    console.log('==============================================================');
    console.log('');
  });
}

startServer();
