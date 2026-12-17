import { hashPassword, type StaffUser } from './auth';
import { isRole, isUrgency, type Role, type Urgency } from './constants';
import { query, queryOne, tx } from './db';
import { HttpError } from './http';

export type StaffAccount = { id: number; loginId: string; name: string; role: Role; active: boolean; openCount: number };

export async function listStaff(): Promise<StaffAccount[]> {
  const rows = await query<{ id: number; login_id: string; name: string; role: Role; active: boolean; open_count: number }>(
    `SELECT s.id, s.login_id, s.name, s.role, s.active,
            (SELECT count(*)::int FROM requests r WHERE r.assignee_id = s.id AND r.status = 'in_progress') AS open_count
       FROM staff s ORDER BY s.active DESC, s.name`,
  );
  return rows.map((r) => ({ id: r.id, loginId: r.login_id, name: r.name, role: r.role, active: r.active, openCount: r.open_count }));
}

const LOGIN_ID_RE = /^[a-zA-Z0-9._-]{3,40}$/;
const LOGIN_ID_RULE = '아이디는 영문, 숫자, . _ - 로 3~40자예요.';

export async function createStaff(input: { loginId: string; name: string; password: string; role: string }): Promise<void> {
  if (!LOGIN_ID_RE.test(input.loginId)) throw new HttpError(400, LOGIN_ID_RULE);
  if (input.password.length < 8) throw new HttpError(400, '비밀번호는 8자 이상이어야 해요.');
  if (!isRole(input.role)) throw new HttpError(400, '역할을 다시 골라 주세요.');
  const exists = await queryOne('SELECT 1 FROM staff WHERE login_id = $1', [input.loginId]);
  if (exists) throw new HttpError(409, '이미 있는 아이디예요.');
  await query('INSERT INTO staff (login_id, name, password_hash, role) VALUES ($1, $2, $3, $4)', [
    input.loginId, input.name, await hashPassword(input.password), input.role,
  ]);
}

export async function updateStaff(
  id: number,
  me: StaffUser,
  change: { name?: string; loginId?: string; role?: string; active?: boolean; password?: string },
): Promise<void> {
  await tx(async (db) => {
    // 관리자 수를 세는 동안 다른 변경이 끼어들지 않게 잠급니다.
    await db.query('LOCK TABLE staff IN SHARE ROW EXCLUSIVE MODE');
    const target = await queryOne<{ id: number; role: Role; active: boolean }>('SELECT id, role, active FROM staff WHERE id = $1', [id], db);
    if (!target) throw new HttpError(404, '계정을 찾을 수 없어요.');
    if (change.role !== undefined && !isRole(change.role)) throw new HttpError(400, '역할을 다시 골라 주세요.');
    const losesAdmin = target.role === 'admin' && target.active && (change.role === 'agent' || change.active === false);
    if (losesAdmin) {
      const admins = await queryOne<{ n: number }>("SELECT count(*)::int AS n FROM staff WHERE role = 'admin' AND active", [], db);
      if ((admins?.n ?? 0) <= 1) throw new HttpError(400, '사용 중인 관리자가 최소 한 명은 있어야 해요.');
    }
    if (change.active === false && id === me.id) throw new HttpError(400, '내 계정은 끌 수 없어요.');
    if (change.name) await db.query('UPDATE staff SET name = $2 WHERE id = $1', [id, change.name]);
    if (change.loginId !== undefined) {
      if (!LOGIN_ID_RE.test(change.loginId)) throw new HttpError(400, LOGIN_ID_RULE);
      const dup = await queryOne('SELECT 1 FROM staff WHERE login_id = $1 AND id <> $2', [change.loginId, id], db);
      if (dup) throw new HttpError(409, '이미 있는 아이디예요.');
      // 아이디만 바뀌고 비밀번호와 로그인 상태는 그대로예요. 다음 로그인부터 새 아이디를 써요.
      await db.query('UPDATE staff SET login_id = $2 WHERE id = $1', [id, change.loginId]);
    }
    if (change.role) await db.query('UPDATE staff SET role = $2 WHERE id = $1', [id, change.role]);
    if (change.active !== undefined) await db.query('UPDATE staff SET active = $2 WHERE id = $1', [id, change.active]);
    if (change.password !== undefined) {
      if (change.password.length < 8) throw new HttpError(400, '비밀번호는 8자 이상이어야 해요.');
      await db.query('UPDATE staff SET password_hash = $2 WHERE id = $1', [id, await hashPassword(change.password)]);
    }
    // 계정을 끄거나 비밀번호를 바꾸면 그 계정의 로그인을 모두 끊습니다.
    if (change.active === false || change.password !== undefined) {
      await db.query('DELETE FROM sessions WHERE staff_id = $1', [id]);
    }
  });
}

export type RequestType = { id: number; name: string; description: string; defaultUrgency: Urgency; sortOrder: number; active: boolean };

export async function listTypes(onlyActive: boolean): Promise<RequestType[]> {
  const rows = await query<{ id: number; name: string; description: string; default_urgency: Urgency; sort_order: number; active: boolean }>(
    `SELECT id, name, description, default_urgency, sort_order, active FROM request_types
      ${onlyActive ? 'WHERE active' : ''} ORDER BY sort_order, id`,
  );
  return rows.map((r) => ({
    id: r.id, name: r.name, description: r.description, defaultUrgency: r.default_urgency, sortOrder: r.sort_order, active: r.active,
  }));
}

export async function createType(input: { name: string; description: string; defaultUrgency: string }): Promise<void> {
  if (!isUrgency(input.defaultUrgency)) throw new HttpError(400, '기본 긴급도를 다시 골라 주세요.');
  const exists = await queryOne('SELECT 1 FROM request_types WHERE name = $1', [input.name]);
  if (exists) throw new HttpError(409, '같은 이름의 유형이 있어요.');
  await query(
    `INSERT INTO request_types (name, description, default_urgency, sort_order)
     VALUES ($1, $2, $3, (SELECT coalesce(max(sort_order), 0) + 1 FROM request_types))`,
    [input.name, input.description, input.defaultUrgency],
  );
}

export async function updateType(
  id: number,
  change: { name?: string; description?: string; defaultUrgency?: string; sortOrder?: number; active?: boolean },
): Promise<void> {
  const t = await queryOne('SELECT 1 FROM request_types WHERE id = $1', [id]);
  if (!t) throw new HttpError(404, '유형을 찾을 수 없어요.');
  if (change.defaultUrgency !== undefined && !isUrgency(change.defaultUrgency)) throw new HttpError(400, '기본 긴급도를 다시 골라 주세요.');
  if (change.name) {
    const dup = await queryOne('SELECT 1 FROM request_types WHERE name = $1 AND id <> $2', [change.name, id]);
    if (dup) throw new HttpError(409, '같은 이름의 유형이 있어요.');
  }
  await query(
    `UPDATE request_types SET
       name = coalesce($2, name),
       description = coalesce($3, description),
       default_urgency = coalesce($4, default_urgency),
       sort_order = coalesce($5, sort_order),
       active = coalesce($6, active)
     WHERE id = $1`,
    [id, change.name ?? null, change.description ?? null, change.defaultUrgency ?? null, change.sortOrder ?? null, change.active ?? null],
  );
}

export type Department = { id: number; name: string; floor: string };

export async function listDepartments(): Promise<Department[]> {
  return query<Department>('SELECT id, name, floor FROM departments ORDER BY sort_order, name');
}

export async function createDepartment(name: string, floor: string): Promise<void> {
  const exists = await queryOne('SELECT 1 FROM departments WHERE name = $1', [name]);
  if (exists) throw new HttpError(409, '이미 있는 부서예요.');
  await query('INSERT INTO departments (name, floor) VALUES ($1, $2)', [name, floor]);
}

export async function deleteDepartment(id: number): Promise<void> {
  await query('DELETE FROM departments WHERE id = $1', [id]);
}
