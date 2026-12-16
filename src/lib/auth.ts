import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import bcrypt from 'bcryptjs';
import { query, queryOne } from './db';
import { HttpError } from './http';
import type { Role } from './constants';

export const SESSION_COOKIE = 'itops_session';
const SESSION_DAYS = 7;

export type StaffUser = { id: number; loginId: string; name: string; role: Role };

type StaffRow = { id: number; login_id: string; name: string; role: Role };

function toUser(r: StaffRow): StaffUser {
  return { id: r.id, loginId: r.login_id, name: r.name, role: r.role };
}

export async function verifyLogin(loginId: string, password: string): Promise<StaffUser | null> {
  const row = await queryOne<StaffRow & { password_hash: string }>(
    'SELECT id, login_id, name, role, password_hash FROM staff WHERE login_id = $1 AND active',
    [loginId],
  );
  // 계정이 없어도 비교 시간을 비슷하게 맞춥니다.
  const hash = row?.password_hash ?? '$2b$12$sBlC0QgaVSMCO9cxr1jJ9.oZQ.K3gxA5429tDats73yd10x7ebSWC';
  const ok = await bcrypt.compare(password, hash);
  return row && ok ? toUser(row) : null;
}

export async function startSession(staffId: number): Promise<void> {
  const id = randomBytes(32).toString('hex');
  await query("DELETE FROM sessions WHERE expires_at < now()");
  await query(`INSERT INTO sessions (id, staff_id, expires_at) VALUES ($1, $2, now() + interval '${SESSION_DAYS} days')`, [id, staffId]);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, id, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export async function endSession(): Promise<void> {
  const jar = await cookies();
  const id = jar.get(SESSION_COOKIE)?.value;
  if (id) await query('DELETE FROM sessions WHERE id = $1', [id]);
  jar.delete(SESSION_COOKIE);
}

/** 로그인한 담당자. 로그인하지 않았거나 계정이 꺼져 있으면 null. */
export async function currentStaff(): Promise<StaffUser | null> {
  const jar = await cookies();
  const id = jar.get(SESSION_COOKIE)?.value;
  if (!id || !/^[0-9a-f]{64}$/.test(id)) return null;
  const row = await queryOne<StaffRow>(
    `SELECT s.id, s.login_id, s.name, s.role
       FROM sessions x JOIN staff s ON s.id = x.staff_id
      WHERE x.id = $1 AND x.expires_at > now() AND s.active`,
    [id],
  );
  return row ? toUser(row) : null;
}

export async function requireStaff(): Promise<StaffUser> {
  const me = await currentStaff();
  if (!me) throw new HttpError(401, '로그인이 필요해요.');
  return me;
}

export async function requireAdmin(): Promise<StaffUser> {
  const me = await requireStaff();
  if (me.role !== 'admin') throw new HttpError(403, '관리자만 할 수 있어요.');
  return me;
}

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}
