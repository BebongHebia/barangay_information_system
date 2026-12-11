import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { db, nowUtcDatetime, type QueryExecutor } from './db.ts';

export type UserRole =
  | 'Admin'
  | 'Clerk'
  | 'Survey Personnel'
  | 'Treasurer'
  | 'Barangay Responder'
  | 'Barangay Health Worker';

export type AllowedTargetSystem =
  | 'admin'
  | 'documents'
  | 'residents'
  | 'blotter'
  | 'businesses'
  | 'gis'
  | 'identification'
  | 'health';

export const ALLOWED_TARGET_SYSTEMS: readonly AllowedTargetSystem[] = [
  'admin',
  'documents',
  'residents',
  'blotter',
  'businesses',
  'gis',
  'identification',
  'health',
] as const;

export function normalizeTargetSystem(raw: unknown): AllowedTargetSystem {
  if (typeof raw === 'string' && (ALLOWED_TARGET_SYSTEMS as readonly string[]).includes(raw)) {
    return raw as AllowedTargetSystem;
  }
  return 'admin';
}

export interface AuthenticatedUser {
  id: number;
  complete_name: string;
  contact: string;
  role: UserRole;
  status: string;
  username: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      sessionTokenHash?: string;
      sessionTargetSystem?: AllowedTargetSystem;
    }
  }
}

export const SESSION_COOKIE_NAME = 'bmis_session';
// Per-process secret fallback if SESSION_SECRET is unset (used to HMAC session tokens)
const SESSION_PEPPER = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_HOURS = 12;
const SESSION_TTL_SECONDS = SESSION_TTL_HOURS * 3600;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexKey] = parts;
  if (!salt || !hexKey) return false;
  const keyBuf = Buffer.from(hexKey, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function timingSafeStringMatch(input: string, secret: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(secret).digest();
  return crypto.timingSafeEqual(a, b);
}

export function getEnvAdminPasscode(): string {
  return (process.env.BMIS_ADMIN_PASSCODE || '').trim();
}

export async function hasClaimedAdmin(executor: QueryExecutor = db): Promise<boolean> {
  const row = await executor.get<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM users WHERE role = 'Admin' AND status = 'Active'`
  );
  return Number(row?.cnt || 0) > 0;
}

export function hashToken(token: string): string {
  return crypto.createHmac('sha256', SESSION_PEPPER).update(token).digest('hex');
}

function shouldUseCrossSiteCookie(req: Request): boolean {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (req.secure || forwardedProto === 'https') return true;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
  // Local loopback HTTP omits Secure; remote/iframe hosts enforce Secure; SameSite=None; Partitioned
  return !(host.startsWith('127.0.0.1') || host.startsWith('localhost'));
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (shouldUseCrossSiteCookie(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];
  if (shouldUseCrossSiteCookie(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function parseCookieToken(req: Request): string | null {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx === -1) continue;
    const name = pair.slice(0, eqIdx).trim();
    if (name === SESSION_COOKIE_NAME) {
      const rawVal = pair.slice(eqIdx + 1).trim();
      try {
        return decodeURIComponent(rawVal);
      } catch {
        return rawVal;
      }
    }
  }
  return null;
}

function verifySameOriginOrCustomHeader(req: Request): boolean {
  const xrw = String(req.headers['x-requested-with'] || '').trim();
  if (xrw === 'XMLHttpRequest') return true;

  const origin = String(req.headers.origin || '').trim();
  if (!origin) return false;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    return Boolean(expectedHost && originHost === expectedHost);
  } catch {
    return false;
  }
}

export async function createSession(
  userId: number,
  targetSystem: AllowedTargetSystem = 'admin'
): Promise<string> {
  const now = nowUtcDatetime();
  await db.run('DELETE FROM sessions WHERE expiresAt <= ?', now);
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000)
    .toISOString()
    .replace('T', ' ')
    .slice(0, 19);
  await db.run(
    'INSERT INTO sessions (tokenHash, userId, targetSystem, expiresAt, createdAt) VALUES (?, ?, ?, ?, ?)',
    tokenHash,
    userId,
    targetSystem,
    expiresAt,
    now
  );
  return token;
}

export async function revokeSession(tokenHash: string): Promise<void> {
  await db.run('DELETE FROM sessions WHERE tokenHash = ?', tokenHash);
}

export async function revokeAllUserSessions(userId: number): Promise<void> {
  await db.run('DELETE FROM sessions WHERE userId = ?', userId);
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization || '';
    let token = '';
    let usedCookie = false;

    if (authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else {
      const cookieTok = parseCookieToken(req);
      if (cookieTok) {
        token = cookieTok;
        usedCookie = true;
      }
    }

    if (!token || token.length < 20) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    // CSRF check for cookie-authenticated state-changing requests
    const method = req.method.toUpperCase();
    if (usedCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      if (!verifySameOriginOrCustomHeader(req)) {
        res.status(403).json({ error: 'Cross-site request blocked. Missing valid Origin header.' });
        return;
      }
    }

    const tokenHash = hashToken(token);
    const now = nowUtcDatetime();
    const row = await db.get<AuthenticatedUser & { targetSystem?: string }>(
      `
        SELECT u.id, u.complete_name, u.contact, u.role, u.status, u.username, s.targetSystem
        FROM sessions s
        JOIN users u ON u.id = s.userId
        WHERE s.tokenHash = ? AND s.expiresAt > ? AND u.status = 'Active'
      `,
      tokenHash,
      now
    );

    if (!row) {
      if (usedCookie) clearSessionCookie(req, res);
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }

    const { targetSystem, ...userFields } = row;
    req.user = userFields;
    req.sessionTokenHash = tokenHash;
    req.sessionTargetSystem = normalizeTargetSystem(targetSystem);
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: `Access denied. This action requires one of the following roles: ${allowedRoles.join(', ')}.`,
      });
      return;
    }
    next();
  };
}
