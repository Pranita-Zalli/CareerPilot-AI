import crypto from 'crypto';
import type { Request, Response, NextFunction, CookieOptions } from 'express';
import { db } from './db';
import { isRequestFromTrustedOrigin } from './middleware/security';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: number;
    name: string;
    email: string;
    created_at: string;
  };
  sessionTokenHash?: string;
}

export const SESSION_COOKIE_NAME = 'cp_session';
export const CSRF_COOKIE_NAME = 'cp_csrf';

const SESSION_DAYS = 14;
const SESSION_MAX_AGE_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;
const CSRF_SECRET = process.env.CSRF_SECRET || crypto.randomBytes(32).toString('hex');
const SAFE_HTTP_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const forwardedProto = req.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  return forwardedProto === 'https';
}

function isCrossSiteEmbedContext(req: Request): boolean {
  const fetchSite = req.get('sec-fetch-site')?.toLowerCase();
  const fetchDest = req.get('sec-fetch-dest')?.toLowerCase();
  return fetchSite === 'cross-site' || fetchDest === 'iframe';
}

function buildCookieOptions(req: Request, httpOnly: boolean, maxAgeMs?: number): CookieOptions {
  const isProd = process.env.NODE_ENV === 'production';
  const https = isHttpsRequest(req);
  const secure = isProd || https;
  const forcedSameSite = process.env.COOKIE_SAMESITE?.trim().toLowerCase();
  // Use SameSite=None + Partitioned when served over HTTPS in preview/embedded iframe contexts
  // (or explicitly requested via COOKIE_SAMESITE=none); use SameSite=Lax for first-party HTTPS
  // production and local HTTP development.
  const useCrossSiteCookie =
    secure &&
    (forcedSameSite === 'none' ||
      (!isProd && https) ||
      isCrossSiteEmbedContext(req));
  const sameSite: 'lax' | 'none' = useCrossSiteCookie ? 'none' : 'lax';

  const options: CookieOptions & { partitioned?: boolean } = {
    httpOnly,
    secure,
    sameSite,
    path: '/',
  };

  if (maxAgeMs !== undefined) {
    options.maxAge = maxAgeMs;
  }
  if (useCrossSiteCookie) {
    options.partitioned = true;
  }

  return options;
}

export function setSessionCookie(req: Request, res: Response, rawToken: string): void {
  res.cookie(SESSION_COOKIE_NAME, rawToken, buildCookieOptions(req, true, SESSION_MAX_AGE_MS));
}

export function clearSessionCookie(req: Request, res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, buildCookieOptions(req, true));
}

export function createCsrfTokenForSession(sessionTokenHash: string): string {
  return crypto.createHmac('sha256', CSRF_SECRET).update(sessionTokenHash).digest('hex');
}

export function issueCsrfCookie(req: Request, res: Response, explicitToken?: string): string {
  const token = explicitToken ?? crypto.randomBytes(32).toString('hex');
  res.cookie(CSRF_COOKIE_NAME, token, buildCookieOptions(req, false, SESSION_MAX_AGE_MS));
  return token;
}

function timingSafeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function hashPassword(password: string): { hash: string; salt: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, salt: string, storedHash: string): boolean {
  const candidate = crypto.scryptSync(password, salt, 64);
  const target = Buffer.from(storedHash, 'hex');
  if (candidate.length !== target.length) return false;
  return crypto.timingSafeEqual(candidate, target);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSession(userId: number): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_MS).toISOString();

  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(new Date().toISOString());
  db.prepare('INSERT INTO sessions (user_id, token_hash, expires_at) VALUES (?, ?, ?)').run(
    userId,
    tokenHash,
    expiresAt
  );

  return { rawToken, tokenHash };
}

export function revokeSession(tokenHash: string): void {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

export function revokeOtherUserSessions(userId: number, keepTokenHash: string): void {
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(userId, keepTokenHash);
}

export function ensureUserDefaults(userId: number): void {
  db.prepare('INSERT OR IGNORE INTO user_profiles (user_id) VALUES (?)').run(userId);
  db.prepare('INSERT OR IGNORE INTO user_settings (user_id) VALUES (?)').run(userId);
}

export function getActiveSessionFromCookie(req: Request): {
  user: { id: number; name: string; email: string; created_at: string };
  tokenHash: string;
} | null {
  const rawToken = typeof req.cookies?.[SESSION_COOKIE_NAME] === 'string'
    ? req.cookies[SESSION_COOKIE_NAME].trim()
    : '';

  if (!rawToken || rawToken.length < 32) {
    return null;
  }

  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.created_at, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | { id: number; name: string; email: string; created_at: string; expires_at: string }
    | undefined;

  if (!row) {
    return null;
  }

  if (new Date(row.expires_at).getTime() < Date.now()) {
    revokeSession(tokenHash);
    return null;
  }

  return {
    user: {
      id: row.id,
      name: row.name,
      email: row.email,
      created_at: row.created_at,
    },
    tokenHash,
  };
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const rawCookie = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof rawCookie !== 'string' || !rawCookie.trim()) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const session = getActiveSessionFromCookie(req);
  if (!session) {
    clearSessionCookie(req, res);
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }

  req.user = session.user;
  req.sessionTokenHash = session.tokenHash;
  next();
}

export function verifyCsrfProtection(req: Request, res: Response, next: NextFunction): void {
  if (SAFE_HTTP_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  // 1. Validate Origin (or Referer when Origin is absent) on state-changing requests
  const origin = req.get('origin');
  const referer = req.get('referer');

  if (origin) {
    if (!isRequestFromTrustedOrigin(req, origin)) {
      res.status(403).json({ error: 'Cross-origin request blocked by CSRF policy.' });
      return;
    }
  } else if (referer) {
    if (!isRequestFromTrustedOrigin(req, referer)) {
      res.status(403).json({ error: 'Untrusted request referer blocked by CSRF policy.' });
      return;
    }
  }

  // 2. Validate X-CSRF-Token header
  const headerToken = req.get('x-csrf-token')?.trim() ?? '';
  if (!headerToken || headerToken.length < 32) {
    res.status(403).json({ error: 'Missing or invalid CSRF token. Please refresh and try again.' });
    return;
  }

  const rawSessionCookie =
    typeof req.cookies?.[SESSION_COOKIE_NAME] === 'string'
      ? req.cookies[SESSION_COOKIE_NAME].trim()
      : '';

  // For authenticated cookie requests, verify the header matches the session-bound HMAC token.
  if (rawSessionCookie.length >= 32) {
    const expectedSessionCsrf = createCsrfTokenForSession(hashToken(rawSessionCookie));
    if (timingSafeCompareStrings(headerToken, expectedSessionCsrf)) {
      next();
      return;
    }
    // If the session cookie itself is stale/invalid, fall through to double-submit cookie check
    // on login/signup so a user with an expired cookie can still sign in cleanly.
    const isAuthEntryPath = req.path === '/auth/login' || req.path === '/auth/signup';
    if (!isAuthEntryPath) {
      res.status(403).json({ error: 'Invalid CSRF token for active session. Please refresh and try again.' });
      return;
    }
  }

  // For unauthenticated state-changing requests (login/signup), verify double-submit cookie match.
  const csrfCookie =
    typeof req.cookies?.[CSRF_COOKIE_NAME] === 'string' ? req.cookies[CSRF_COOKIE_NAME].trim() : '';

  if (!csrfCookie || !timingSafeCompareStrings(headerToken, csrfCookie)) {
    res.status(403).json({ error: 'CSRF verification failed. Please refresh and try again.' });
    return;
  }

  next();
}

