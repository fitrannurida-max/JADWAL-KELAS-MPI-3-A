import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';
import type { PenggunaRow, PeranPengguna } from './db.ts';

export interface AuthUser {
  id_user: number | null;
  nama: string;
  username: string;
  peran: PeranPengguna;
  is_env_admin: boolean;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
      authToken?: string;
    }
  }
}

const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const SCRYPT_KEYLEN = 64;

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, SCRYPT_KEYLEN).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(plain: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const expected = Buffer.from(expectedHex, 'hex');
    const actual = crypto.scryptSync(plain, salt, expected.length);
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function getEnvAdminConfig(): { username: string; password: string } | null {
  const password = process.env.ADMIN_PASSWORD?.trim() ?? '';
  if (!password) return null;
  const username = (process.env.ADMIN_USERNAME?.trim() || 'admin').toLowerCase();
  return { username, password };
}

export function verifyEnvAdminCredentials(username: string, password: string): boolean {
  const envAdmin = getEnvAdminConfig();
  if (!envAdmin) return false;
  const userMatch = timingSafeStringEqual(username.trim().toLowerCase(), envAdmin.username);
  const passMatch = timingSafeStringEqual(password, envAdmin.password);
  return userMatch && passMatch;
}

export function hasAnyDbAdmin(): boolean {
  const row = db
    .prepare("SELECT COUNT(1) AS total FROM pengguna WHERE peran = 'admin'")
    .get() as { total: number };
  return row.total > 0;
}

export function needsAdminSetup(): boolean {
  return getEnvAdminConfig() === null && !hasAnyDbAdmin();
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function pruneExpiredSessions(): void {
  db.prepare('DELETE FROM sesi WHERE expires_at <= ?').run(Date.now());
}

export function createSession(idUser: number | null, isEnvAdmin: boolean): string {
  pruneExpiredSessions();
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const expiresAt = Date.now() + SESSION_TTL_MS;
  db.prepare(
    'INSERT INTO sesi (token_hash, id_user, is_env_admin, expires_at) VALUES (?, ?, ?, ?)',
  ).run(tokenHash, idUser, isEnvAdmin ? 1 : 0, expiresAt);
  return rawToken;
}

export function revokeSession(rawToken: string): void {
  db.prepare('DELETE FROM sesi WHERE token_hash = ?').run(hashToken(rawToken));
}

export function extractBearerToken(req: Request): string | null {
  const header = req.header('authorization');
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 0 && token.length <= 256 ? token : null;
}

export function resolveSessionUser(rawToken: string): AuthUser | null {
  const tokenHash = hashToken(rawToken);
  const session = db
    .prepare('SELECT id_user, is_env_admin, expires_at FROM sesi WHERE token_hash = ?')
    .get(tokenHash) as { id_user: number | null; is_env_admin: number; expires_at: number } | undefined;

  if (!session) return null;
  if (session.expires_at <= Date.now()) {
    db.prepare('DELETE FROM sesi WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  if (session.is_env_admin === 1) {
    const envAdmin = getEnvAdminConfig();
    if (!envAdmin) return null;
    return {
      id_user: null,
      nama: 'Admin Kelas',
      username: envAdmin.username,
      peran: 'admin',
      is_env_admin: true,
    };
  }

  if (session.id_user === null) return null;
  const user = db
    .prepare('SELECT id_user, nama, username, peran FROM pengguna WHERE id_user = ?')
    .get(session.id_user) as unknown as Pick<PenggunaRow, 'id_user' | 'nama' | 'username' | 'peran'> | undefined;

  if (!user) return null;
  return {
    id_user: user.id_user,
    nama: user.nama,
    username: user.username,
    peran: user.peran,
    is_env_admin: false,
  };
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
    return;
  }
  const user = resolveSessionUser(token);
  if (!user) {
    res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.' });
    return;
  }
  req.authUser = user;
  req.authToken = token;
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (req.authUser?.peran !== 'admin') {
      res.status(403).json({ error: 'Akses ditolak. Fitur ini hanya untuk Admin Kelas / Wali Kelas.' });
      return;
    }
    next();
  });
}

// Simple in-memory rate limiter for login attempts
interface RateBucket {
  count: number;
  resetAt: number;
}
const loginBuckets = new Map<string, RateBucket>();
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_ATTEMPTS = 25;

export function checkLoginRateLimit(key: string): boolean {
  const now = Date.now();
  const bucket = loginBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    loginBuckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (bucket.count >= RATE_MAX_ATTEMPTS) return false;
  bucket.count += 1;
  return true;
}

export function resetLoginRateLimit(key: string): void {
  loginBuckets.delete(key);
}
