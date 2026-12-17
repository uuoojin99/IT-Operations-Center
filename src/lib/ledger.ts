import type { StaffUser } from './auth';
import { query, queryOne, tx } from './db';
import { HttpError, text } from './http';
import {
  isValidIp, LEDGER_LIMITS, requesterDiff,
  type LedgerFields, type RequesterInfo,
} from './ledger-shared';
import { normalizeIp } from './ip';

export type LedgerEntry = LedgerFields & {
  id: number;
  updatedAt: string;
  updatedBy: string;
  requestCount: number;
  /** 관리대장을 고친 뒤 이 IP에서 들어온 요청 중 가장 최근 것의 요청자 정보가 다르면 채워집니다. */
  suggestion: (RequesterInfo & { number: string; at: string; fields: (keyof RequesterInfo)[] }) | null;
};

export type UnregisteredIp = RequesterInfo & { ip: string; number: string; at: string; requestCount: number };

type Row = {
  id: number; ip: string; name: string; dept: string; ext: string; location: string; memo: string;
  updated_at: Date; updated_by: string; request_count: number;
  s_number: string | null; s_name: string | null; s_dept: string | null; s_ext: string | null; s_location: string | null; s_at: Date | null;
};

/** 입력값을 검사하고 길이를 맞춘 관리대장 행 */
export function cleanFields(body: Record<string, unknown>): LedgerFields {
  const rawIp = text(body.ip, LEDGER_LIMITS.ip);
  if (!rawIp) throw new HttpError(400, 'IP를 입력해 주세요.');
  if (!isValidIp(rawIp)) throw new HttpError(400, `IP 형식이 아니에요: ${rawIp}`);
  return {
    ip: normalizeIp(rawIp),
    name: text(body.name, LEDGER_LIMITS.name),
    dept: text(body.dept, LEDGER_LIMITS.dept),
    ext: text(body.ext, LEDGER_LIMITS.ext),
    location: text(body.location, LEDGER_LIMITS.location),
    memo: text(body.memo, LEDGER_LIMITS.memo),
  };
}

export async function listLedger(q = ''): Promise<LedgerEntry[]> {
  const params: unknown[] = [];
  let where = '';
  if (q) {
    params.push(`%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    where = `WHERE l.ip ILIKE $1 OR l.name ILIKE $1 OR l.dept ILIKE $1 OR l.ext ILIKE $1 OR l.location ILIKE $1 OR l.memo ILIKE $1`;
  }
  const rows = await query<Row>(
    `SELECT l.*,
            (SELECT count(*)::int FROM requests r WHERE r.client_ip = l.ip) AS request_count,
            s.number AS s_number, s.requester_name AS s_name, s.requester_dept AS s_dept,
            s.requester_ext AS s_ext, s.requester_location AS s_location, s.created_at AS s_at
       FROM ledger l
       LEFT JOIN LATERAL (
         SELECT r.number, r.requester_name, r.requester_dept, r.requester_ext, r.requester_location, r.created_at
           FROM requests r
          WHERE r.client_ip = l.ip AND r.created_at > l.updated_at
          ORDER BY r.created_at DESC LIMIT 1
       ) s ON true
      ${where}
      ORDER BY l.dept, l.ip
      LIMIT 3000`,
    params,
  );
  return rows.map((r) => {
    const base: RequesterInfo = { name: r.name, dept: r.dept, ext: r.ext, location: r.location };
    let suggestion: LedgerEntry['suggestion'] = null;
    if (r.s_number) {
      const sub: RequesterInfo = { name: r.s_name ?? '', dept: r.s_dept ?? '', ext: r.s_ext ?? '', location: r.s_location ?? '' };
      const fields = requesterDiff(base, sub);
      if (fields.length) suggestion = { ...sub, number: r.s_number, at: r.s_at!.toISOString(), fields };
    }
    return {
      id: r.id, ip: r.ip, ...base, memo: r.memo,
      updatedAt: r.updated_at.toISOString(), updatedBy: r.updated_by, requestCount: r.request_count, suggestion,
    };
  });
}

/** 최근 90일 동안 요청이 들어왔지만 관리대장에 없는 IP와 그 IP의 마지막 요청자 정보 */
export async function listUnregistered(): Promise<UnregisteredIp[]> {
  const rows = await query<{
    ip: string; number: string; requester_name: string; requester_dept: string; requester_ext: string;
    requester_location: string; created_at: Date; request_count: number;
  }>(
    `SELECT DISTINCT ON (r.client_ip)
            r.client_ip AS ip, r.number, r.requester_name, r.requester_dept, r.requester_ext, r.requester_location, r.created_at,
            count(*) OVER (PARTITION BY r.client_ip)::int AS request_count
       FROM requests r
      WHERE r.client_ip <> '' AND r.created_at > now() - interval '90 days'
        AND NOT EXISTS (SELECT 1 FROM ledger l WHERE l.ip = r.client_ip)
      ORDER BY r.client_ip, r.created_at DESC
      LIMIT 200`,
  );
  return rows.map((r) => ({
    ip: r.ip, number: r.number, name: r.requester_name, dept: r.requester_dept, ext: r.requester_ext,
    location: r.requester_location, at: r.created_at.toISOString(), requestCount: r.request_count,
  }));
}

/** 여러 줄을 한 번에 넣습니다. overwrite가 false면 이미 있는 IP는 건너뜁니다. */
export async function upsertLedger(
  rows: LedgerFields[],
  me: StaffUser,
  overwrite: boolean,
): Promise<{ added: number; updated: number; skipped: number }> {
  if (!rows.length) throw new HttpError(400, '등록할 줄이 없어요.');
  if (rows.length > 3000) throw new HttpError(400, '한 번에 3000줄까지 넣을 수 있어요.');
  return tx(async (db) => {
    let added = 0;
    let updated = 0;
    let skipped = 0;
    for (const r of rows) {
      const res = await queryOne<{ inserted: boolean }>(
        `INSERT INTO ledger (ip, name, dept, ext, location, memo, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (ip) DO ${overwrite
           ? `UPDATE SET name = EXCLUDED.name, dept = EXCLUDED.dept, ext = EXCLUDED.ext, location = EXCLUDED.location,
                         memo = CASE WHEN EXCLUDED.memo = '' THEN ledger.memo ELSE EXCLUDED.memo END,
                         updated_at = now(), updated_by = EXCLUDED.updated_by`
           : 'NOTHING'}
         RETURNING (xmax = 0) AS inserted`,
        [r.ip, r.name, r.dept, r.ext, r.location, r.memo, me.name],
        db,
      );
      if (!res) skipped++;
      else if (res.inserted) added++;
      else updated++;
    }
    return { added, updated, skipped };
  });
}

export async function updateLedgerEntry(id: number, fields: LedgerFields, me: StaffUser): Promise<void> {
  const dup = await queryOne('SELECT 1 FROM ledger WHERE ip = $1 AND id <> $2', [fields.ip, id]);
  if (dup) throw new HttpError(409, `${fields.ip}는 이미 관리대장에 있어요.`);
  const res = await query(
    `UPDATE ledger SET ip = $2, name = $3, dept = $4, ext = $5, location = $6, memo = $7, updated_at = now(), updated_by = $8
      WHERE id = $1 RETURNING id`,
    [id, fields.ip, fields.name, fields.dept, fields.ext, fields.location, fields.memo, me.name],
  );
  if (!res.length) throw new HttpError(404, '관리대장에서 찾을 수 없어요.');
}

/** 직원이 적은 정보를 반영하지 않고 확인만 했다고 표시합니다. 이후 새 요청이 다르면 다시 뜹니다. */
export async function dismissSuggestion(id: number, me: StaffUser): Promise<void> {
  await query('UPDATE ledger SET updated_at = now(), updated_by = $2 WHERE id = $1', [id, me.name]);
}

export async function deleteLedgerEntry(id: number): Promise<void> {
  await query('DELETE FROM ledger WHERE id = $1', [id]);
}

/** 직원 요청 화면에서 접속 IP로 요청자 정보를 찾습니다. */
export async function findLedgerByIp(ip: string): Promise<(RequesterInfo & { updatedAt: string }) | null> {
  if (!ip) return null;
  const r = await queryOne<{ name: string; dept: string; ext: string; location: string; updated_at: Date }>(
    'SELECT name, dept, ext, location, updated_at FROM ledger WHERE ip = $1',
    [ip],
  );
  if (!r || !r.name) return null;
  return { name: r.name, dept: r.dept, ext: r.ext, location: r.location, updatedAt: r.updated_at.toISOString() };
}
