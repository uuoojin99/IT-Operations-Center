import type { PoolClient } from 'pg';
import { AUTO_CLOSE_DAYS, isStatus, isUrgency, type Status, type Urgency } from './constants';
import { query, queryOne, tx, type Db } from './db';
import { HttpError } from './http';
import { removeStoredFile, saveFile, type IncomingFile } from './uploads';
import type { StaffUser } from './auth';

type Actor =
  | { type: 'staff'; staffId: number; name: string }
  | { type: 'requester'; name: string }
  | { type: 'system'; name: string };

type EventKind = 'created' | 'taken' | 'transferred' | 'memo' | 'status' | 'updated' | 'requester_reply' | 'requester_message';

function staffActor(me: StaffUser): Actor {
  return { type: 'staff', staffId: me.id, name: me.name };
}

async function addEvent(db: Db, requestId: number, actor: Actor, kind: EventKind, content = ''): Promise<void> {
  await db.query(
    `INSERT INTO request_events (request_id, actor_type, staff_id, actor_name, kind, content)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [requestId, actor.type, actor.type === 'staff' ? actor.staffId : null, actor.name, kind, content],
  );
}

export function formatRequestNumber(year: number, seq: number): string {
  return `IT-${year}-${String(seq).padStart(4, '0')}`;
}

/* ------------------------------------------------------------------ */
/* 요청 등록 (직원)                                                      */
/* ------------------------------------------------------------------ */

export type NewRequestInput = {
  typeId: number;
  content: string;
  name: string;
  dept: string;
  ext: string;
  location: string;
  ip: string;
  token: string;
  files: IncomingFile[];
};

export async function createRequest(input: NewRequestInput): Promise<{ id: number; number: string }> {
  const stored: string[] = [];
  try {
    for (const f of input.files) stored.push(await saveFile(f));
    return await tx(async (db) => {
      const type = await queryOne<{ id: number; name: string; default_urgency: Urgency }>(
        'SELECT id, name, default_urgency FROM request_types WHERE id = $1 AND active',
        [input.typeId],
        db,
      );
      if (!type) throw new HttpError(400, '요청 유형을 다시 골라 주세요.');

      const counter = await queryOne<{ year: number; last: number }>(
        `INSERT INTO request_counters (year, last)
         VALUES (extract(year FROM now() AT TIME ZONE 'Asia/Seoul')::int, 1)
         ON CONFLICT (year) DO UPDATE SET last = request_counters.last + 1
         RETURNING year, last`,
        [],
        db,
      );
      const number = formatRequestNumber(counter!.year, counter!.last);

      const row = await queryOne<{ id: number }>(
        `INSERT INTO requests (number, type_id, urgency, content, requester_name, requester_dept,
                               requester_ext, requester_location, client_ip, client_token)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id`,
        [number, type.id, type.default_urgency, input.content, input.name, input.dept, input.ext, input.location, input.ip, input.token],
        db,
      );
      const id = row!.id;
      for (let i = 0; i < input.files.length; i++) {
        const f = input.files[i];
        await db.query(
          'INSERT INTO attachments (request_id, original_name, stored_name, mime_type, size_bytes) VALUES ($1, $2, $3, $4, $5)',
          [id, f.name, stored[i], f.mime, f.bytes.length],
        );
      }
      await addEvent(db, id, { type: 'requester', name: input.name }, 'created',
        input.files.length ? `요청 등록 · 첨부 ${input.files.length}개` : '요청 등록');
      return { id, number };
    });
  } catch (err) {
    await Promise.all(stored.map((s) => removeStoredFile(s)));
    throw err;
  }
}

/** 해결 완료 후 요청자 확인이 없는 요청을 자동으로 종료합니다. */
export async function autoCloseResolved(): Promise<void> {
  await query(
    `WITH closed AS (
       UPDATE requests SET status = 'closed', closed_at = now(), updated_at = now()
        WHERE status = 'resolved' AND resolved_at < now() - make_interval(days => $1)
        RETURNING id
     )
     INSERT INTO request_events (request_id, actor_type, actor_name, kind, content)
     SELECT id, 'system', '시스템', 'status', '요청자 확인이 ${AUTO_CLOSE_DAYS}일 동안 없어 자동 종료' FROM closed`,
    [AUTO_CLOSE_DAYS],
  );
}

/* ------------------------------------------------------------------ */
/* 내 요청 (직원)                                                        */
/* ------------------------------------------------------------------ */

export type RequesterKey = { token: string; name: string; ext: string };

/** 이 PC의 토큰으로 보낸 요청, 또는 이름과 내선번호가 모두 같은 요청 */
function requesterWhere(key: RequesterKey, offset: number): { sql: string; params: string[] } {
  const parts: string[] = [];
  const params: string[] = [];
  if (key.token) {
    params.push(key.token);
    parts.push(`r.client_token = $${offset + params.length}`);
  }
  if (key.name && key.ext) {
    params.push(key.name, key.ext);
    parts.push(`(r.requester_name = $${offset + params.length - 1} AND r.requester_ext = $${offset + params.length})`);
  }
  if (!parts.length) throw new HttpError(400, '이름과 내선번호를 입력해 주세요.');
  return { sql: `(${parts.join(' OR ')})`, params };
}

export type MyRequest = {
  id: number;
  number: string;
  typeName: string;
  content: string;
  status: Status;
  assigneeName: string | null;
  createdAt: string;
  resolvedAt: string | null;
  rating: number | null;
  report: { cause: string; action: string } | null;
  notes: { at: string; by: string; kind: string; content: string }[];
};

export async function listMyRequests(key: RequesterKey): Promise<MyRequest[]> {
  await autoCloseResolved();
  const where = requesterWhere(key, 0);
  const rows = await query<{
    id: number; number: string; type_name: string; content: string; status: Status; assignee_name: string | null;
    created_at: Date; resolved_at: Date | null; rating: number | null; cause: string | null; action: string | null;
  }>(
    `SELECT r.id, r.number, t.name AS type_name, r.content, r.status, s.name AS assignee_name,
            r.created_at, r.resolved_at, r.rating, rp.cause, rp.action
       FROM requests r
       JOIN request_types t ON t.id = r.type_id
       LEFT JOIN staff s ON s.id = r.assignee_id
       LEFT JOIN reports rp ON rp.request_id = r.id
      WHERE ${where.sql}
      ORDER BY r.created_at DESC
      LIMIT 50`,
    where.params,
  );
  if (!rows.length) return [];
  // 요청자에게는 대화(담당자 메모·요청자 메시지)와 진행 상황만 보여 줍니다.
  const notes = await query<{ request_id: number; created_at: Date; actor_name: string; kind: string; content: string }>(
    `SELECT request_id, created_at, actor_name, kind, content
       FROM request_events
      WHERE request_id = ANY($1) AND kind IN ('taken', 'memo', 'status', 'requester_reply', 'requester_message')
      ORDER BY created_at`,
    [rows.map((r) => r.id)],
  );
  return rows.map((r) => ({
    id: r.id,
    number: r.number,
    typeName: r.type_name,
    content: r.content,
    status: r.status,
    assigneeName: r.assignee_name,
    createdAt: r.created_at.toISOString(),
    resolvedAt: r.resolved_at?.toISOString() ?? null,
    rating: r.rating,
    report: r.cause !== null ? { cause: r.cause, action: r.action ?? '' } : null,
    notes: notes
      .filter((n) => n.request_id === r.id)
      .map((n) => ({ at: n.created_at.toISOString(), by: n.actor_name, kind: n.kind, content: n.content })),
  }));
}

/** 요청자가 해결 여부를 답합니다. 해결됨이면 종료, 아니면 처리 중으로 돌아갑니다. */
export async function confirmByRequester(
  requestId: number,
  key: RequesterKey,
  answer: { resolved: true; rating: number } | { resolved: false; reason: string },
): Promise<void> {
  await tx(async (db) => {
    const where = requesterWhere(key, 1);
    const r = await queryOne<{ id: number; status: Status; requester_name: string }>(
      `SELECT r.id, r.status, r.requester_name FROM requests r WHERE r.id = $1 AND ${where.sql} FOR UPDATE`,
      [requestId, ...where.params],
      db,
    );
    if (!r) throw new HttpError(404, '요청을 찾을 수 없어요.');
    if (r.status !== 'resolved') throw new HttpError(409, '이미 확인했거나 아직 처리 중인 요청이에요.');
    const actor: Actor = { type: 'requester', name: r.requester_name };
    if (answer.resolved) {
      await db.query(
        "UPDATE requests SET status = 'closed', rating = $2, closed_at = now(), updated_at = now() WHERE id = $1",
        [r.id, answer.rating],
      );
      await addEvent(db, r.id, actor, 'requester_reply', `해결 확인 · 만족도 ${answer.rating}점`);
    } else {
      await db.query(
        "UPDATE requests SET status = 'in_progress', resolved_at = NULL, updated_at = now() WHERE id = $1",
        [r.id],
      );
      await addEvent(db, r.id, actor, 'requester_reply', `재요청: ${answer.reason}`);
    }
  });
}

/** 요청자가 진행 중인 요청에 메시지를 남깁니다. 담당자 화면에 알림이 뜹니다. */
export async function addRequesterMessage(requestId: number, key: RequesterKey, message: string): Promise<void> {
  await tx(async (db) => {
    const where = requesterWhere(key, 1);
    const r = await queryOne<{ id: number; status: Status; requester_name: string }>(
      `SELECT r.id, r.status, r.requester_name FROM requests r WHERE r.id = $1 AND ${where.sql} FOR UPDATE`,
      [requestId, ...where.params],
      db,
    );
    if (!r) throw new HttpError(404, '요청을 찾을 수 없어요.');
    if (r.status === 'closed') throw new HttpError(409, '종료된 요청이에요. 새 요청으로 보내 주세요.');
    await addEvent(db, r.id, { type: 'requester', name: r.requester_name }, 'requester_message', message);
    await db.query('UPDATE requests SET updated_at = now() WHERE id = $1', [r.id]);
  });
}

/* ------------------------------------------------------------------ */
/* 담당자 화면                                                           */
/* ------------------------------------------------------------------ */

export type QueueView = 'inbox' | 'mine' | 'records';

export type QueueFilters = {
  status?: string;
  typeId?: number;
  assigneeId?: number;
  q?: string;
  from?: string;
  to?: string;
};

export type QueueRow = {
  id: number;
  number: string;
  typeName: string;
  urgency: Urgency;
  content: string;
  requesterName: string;
  requesterDept: string;
  requesterExt: string;
  requesterLocation: string;
  clientIp: string;
  status: Status;
  assigneeId: number | null;
  assigneeName: string | null;
  createdAt: string;
  attachmentCount: number;
};

const URGENCY_ORDER = "CASE r.urgency WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END";

export async function listQueue(view: QueueView, me: StaffUser, filters: QueueFilters = {}): Promise<QueueRow[]> {
  await autoCloseResolved();
  const where: string[] = [];
  const params: unknown[] = [];
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  let order = 'r.created_at DESC';
  if (view === 'inbox') {
    where.push("r.status = 'new'");
    order = `${URGENCY_ORDER}, r.created_at`;
  } else if (view === 'mine') {
    where.push(`r.assignee_id = ${p(me.id)}`, "r.status IN ('in_progress', 'resolved')");
    order = `CASE r.status WHEN 'in_progress' THEN 0 ELSE 1 END, ${URGENCY_ORDER}, r.created_at`;
  } else {
    if (filters.status && isStatus(filters.status)) where.push(`r.status = ${p(filters.status)}`);
    if (filters.typeId) where.push(`r.type_id = ${p(filters.typeId)}`);
    if (filters.assigneeId) where.push(`r.assignee_id = ${p(filters.assigneeId)}`);
    if (filters.from && /^\d{4}-\d{2}-\d{2}$/.test(filters.from)) {
      where.push(`r.created_at >= (${p(filters.from)}::date::timestamp AT TIME ZONE 'Asia/Seoul')`);
    }
    if (filters.to && /^\d{4}-\d{2}-\d{2}$/.test(filters.to)) {
      where.push(`r.created_at < ((${p(filters.to)}::date + 1)::timestamp AT TIME ZONE 'Asia/Seoul')`);
    }
    if (filters.q) {
      const like = p(`%${filters.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
      where.push(`(r.number ILIKE ${like} OR r.content ILIKE ${like} OR r.requester_name ILIKE ${like}
                  OR r.requester_dept ILIKE ${like} OR r.client_ip ILIKE ${like} OR t.name ILIKE ${like})`);
    }
  }
  const rows = await query<{
    id: number; number: string; type_name: string; urgency: Urgency; content: string; requester_name: string;
    requester_dept: string; requester_ext: string; requester_location: string; client_ip: string; status: Status;
    assignee_id: number | null; assignee_name: string | null; created_at: Date; attachment_count: number;
  }>(
    `SELECT r.id, r.number, t.name AS type_name, r.urgency, r.content, r.requester_name, r.requester_dept,
            r.requester_ext, r.requester_location, r.client_ip, r.status, r.assignee_id, s.name AS assignee_name,
            r.created_at, (SELECT count(*)::int FROM attachments a WHERE a.request_id = r.id) AS attachment_count
       FROM requests r
       JOIN request_types t ON t.id = r.type_id
       LEFT JOIN staff s ON s.id = r.assignee_id
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY ${order}
      LIMIT 300`,
    params,
  );
  return rows.map((r) => ({
    id: r.id,
    number: r.number,
    typeName: r.type_name,
    urgency: r.urgency,
    content: r.content,
    requesterName: r.requester_name,
    requesterDept: r.requester_dept,
    requesterExt: r.requester_ext,
    requesterLocation: r.requester_location,
    clientIp: r.client_ip,
    status: r.status,
    assigneeId: r.assignee_id,
    assigneeName: r.assignee_name,
    createdAt: r.created_at.toISOString(),
    attachmentCount: r.attachment_count,
  }));
}

export type RequestDetail = QueueRow & {
  typeId: number;
  takenAt: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  rating: number | null;
  attachments: { id: number; name: string; size: number }[];
  report: { cause: string; action: string; parts: string; minutes: number; staffName: string } | null;
  events: { id: number; at: string; by: string; kind: string; content: string }[];
  sameIp: { id: number; number: string; typeName: string; content: string; status: Status; createdAt: string }[];
};

export async function getRequestDetail(id: number): Promise<RequestDetail> {
  const r = await queryOne<{
    id: number; number: string; type_id: number; type_name: string; urgency: Urgency; content: string;
    requester_name: string; requester_dept: string; requester_ext: string; requester_location: string; client_ip: string;
    status: Status; assignee_id: number | null; assignee_name: string | null; created_at: Date; taken_at: Date | null;
    resolved_at: Date | null; closed_at: Date | null; rating: number | null;
  }>(
    `SELECT r.*, t.name AS type_name, s.name AS assignee_name
       FROM requests r JOIN request_types t ON t.id = r.type_id LEFT JOIN staff s ON s.id = r.assignee_id
      WHERE r.id = $1`,
    [id],
  );
  if (!r) throw new HttpError(404, '요청을 찾을 수 없어요.');
  const [attachments, report, events, sameIp] = await Promise.all([
    query<{ id: number; original_name: string; size_bytes: number }>(
      'SELECT id, original_name, size_bytes FROM attachments WHERE request_id = $1 ORDER BY id',
      [id],
    ),
    queryOne<{ cause: string; action: string; parts: string; minutes: number; staff_name: string }>(
      'SELECT rp.cause, rp.action, rp.parts, rp.minutes, s.name AS staff_name FROM reports rp JOIN staff s ON s.id = rp.staff_id WHERE rp.request_id = $1',
      [id],
    ),
    query<{ id: string; created_at: Date; actor_name: string; kind: string; content: string }>(
      'SELECT id, created_at, actor_name, kind, content FROM request_events WHERE request_id = $1 ORDER BY created_at, id',
      [id],
    ),
    r.client_ip
      ? query<{ id: number; number: string; type_name: string; content: string; status: Status; created_at: Date }>(
          `SELECT r.id, r.number, t.name AS type_name, r.content, r.status, r.created_at
             FROM requests r JOIN request_types t ON t.id = r.type_id
            WHERE r.client_ip = $1 AND r.id <> $2
            ORDER BY r.created_at DESC LIMIT 10`,
          [r.client_ip, id],
        )
      : Promise.resolve([]),
  ]);
  return {
    id: r.id,
    number: r.number,
    typeId: r.type_id,
    typeName: r.type_name,
    urgency: r.urgency,
    content: r.content,
    requesterName: r.requester_name,
    requesterDept: r.requester_dept,
    requesterExt: r.requester_ext,
    requesterLocation: r.requester_location,
    clientIp: r.client_ip,
    status: r.status,
    assigneeId: r.assignee_id,
    assigneeName: r.assignee_name,
    createdAt: r.created_at.toISOString(),
    takenAt: r.taken_at?.toISOString() ?? null,
    resolvedAt: r.resolved_at?.toISOString() ?? null,
    closedAt: r.closed_at?.toISOString() ?? null,
    rating: r.rating,
    attachmentCount: attachments.length,
    attachments: attachments.map((a) => ({ id: a.id, name: a.original_name, size: a.size_bytes })),
    report: report
      ? { cause: report.cause, action: report.action, parts: report.parts, minutes: report.minutes, staffName: report.staff_name }
      : null,
    events: events.map((e) => ({ id: Number(e.id), at: e.created_at.toISOString(), by: e.actor_name, kind: e.kind, content: e.content })),
    sameIp: sameIp.map((x) => ({
      id: x.id, number: x.number, typeName: x.type_name, content: x.content, status: x.status, createdAt: x.created_at.toISOString(),
    })),
  };
}

async function lockRequest(db: PoolClient, id: number) {
  const r = await queryOne<{ id: number; status: Status; assignee_id: number | null; type_id: number; urgency: Urgency }>(
    'SELECT id, status, assignee_id, type_id, urgency FROM requests WHERE id = $1 FOR UPDATE',
    [id],
    db,
  );
  if (!r) throw new HttpError(404, '요청을 찾을 수 없어요.');
  return r;
}

/** 담당자가 접수함에서 요청을 직접 가져갑니다. 먼저 가져간 사람이 담당합니다. */
export async function takeRequest(id: number, me: StaffUser): Promise<void> {
  await tx(async (db) => {
    const r = await lockRequest(db, id);
    if (r.status !== 'new') throw new HttpError(409, '이미 다른 담당자가 가져간 요청이에요.');
    await db.query(
      "UPDATE requests SET status = 'in_progress', assignee_id = $2, taken_at = now(), updated_at = now() WHERE id = $1",
      [id, me.id],
    );
    await addEvent(db, id, staffActor(me), 'taken', `${me.name} 담당`);
  });
}

/** 다른 담당자에게 넘깁니다. 지금 담당자나 관리자만 넘길 수 있고, 사유가 이력에 남습니다. */
export async function transferRequest(id: number, me: StaffUser, toStaffId: number, reason: string): Promise<void> {
  await tx(async (db) => {
    const r = await lockRequest(db, id);
    if (r.status !== 'new' && r.status !== 'in_progress') throw new HttpError(409, '처리가 끝난 요청은 넘길 수 없어요.');
    if (r.status === 'in_progress' && r.assignee_id !== me.id && me.role !== 'admin') {
      throw new HttpError(403, '담당자 본인이나 관리자만 넘길 수 있어요.');
    }
    if (r.assignee_id === toStaffId) throw new HttpError(400, '지금 담당자와 같은 사람이에요.');
    const target = await queryOne<{ id: number; name: string }>('SELECT id, name FROM staff WHERE id = $1 AND active', [toStaffId], db);
    if (!target) throw new HttpError(400, '넘길 담당자를 다시 골라 주세요.');
    const from = r.assignee_id
      ? (await queryOne<{ name: string }>('SELECT name FROM staff WHERE id = $1', [r.assignee_id], db))?.name ?? '알 수 없음'
      : '미배정';
    await db.query(
      `UPDATE requests SET status = 'in_progress', assignee_id = $2, taken_at = coalesce(taken_at, now()), updated_at = now()
        WHERE id = $1`,
      [id, target.id],
    );
    await addEvent(db, id, staffActor(me), 'transferred', `${from} → ${target.name} · 사유: ${reason}`);
  });
}

export async function addMemo(id: number, me: StaffUser, memo: string): Promise<void> {
  await tx(async (db) => {
    await lockRequest(db, id);
    await addEvent(db, id, staffActor(me), 'memo', memo);
    await db.query('UPDATE requests SET updated_at = now() WHERE id = $1', [id]);
  });
}

export async function updateClassification(
  id: number,
  me: StaffUser,
  change: { typeId?: number; urgency?: string },
): Promise<void> {
  await tx(async (db) => {
    const r = await lockRequest(db, id);
    const notes: string[] = [];
    if (change.typeId && change.typeId !== r.type_id) {
      const t = await queryOne<{ name: string }>('SELECT name FROM request_types WHERE id = $1', [change.typeId], db);
      if (!t) throw new HttpError(400, '요청 유형을 다시 골라 주세요.');
      await db.query('UPDATE requests SET type_id = $2, updated_at = now() WHERE id = $1', [id, change.typeId]);
      notes.push(`유형 → ${t.name}`);
    }
    if (change.urgency !== undefined && change.urgency !== r.urgency) {
      if (!isUrgency(change.urgency)) throw new HttpError(400, '긴급도를 다시 골라 주세요.');
      await db.query('UPDATE requests SET urgency = $2, updated_at = now() WHERE id = $1', [id, change.urgency]);
      const label = { urgent: '긴급', high: '높음', normal: '보통', low: '낮음' }[change.urgency];
      notes.push(`긴급도 → ${label}`);
    }
    if (notes.length) await addEvent(db, id, staffActor(me), 'updated', notes.join(', '));
  });
}

export type ReportInput = { cause: string; action: string; parts: string; minutes: number };

/** 처리 보고서를 쓰고 해결 완료로 바꿉니다. 이후 요청자가 해결 여부를 확인합니다. */
export async function resolveRequest(id: number, me: StaffUser, report: ReportInput): Promise<void> {
  await tx(async (db) => {
    const r = await lockRequest(db, id);
    if (r.status !== 'in_progress') throw new HttpError(409, '처리 중인 요청만 해결 완료로 바꿀 수 있어요.');
    if (r.assignee_id !== me.id && me.role !== 'admin') throw new HttpError(403, '담당자 본인이나 관리자만 완료할 수 있어요.');
    await db.query(
      `INSERT INTO reports (request_id, cause, action, parts, minutes, staff_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (request_id) DO UPDATE
         SET cause = EXCLUDED.cause, action = EXCLUDED.action, parts = EXCLUDED.parts,
             minutes = EXCLUDED.minutes, staff_id = EXCLUDED.staff_id, updated_at = now()`,
      [id, report.cause, report.action, report.parts, report.minutes, me.id],
    );
    await db.query("UPDATE requests SET status = 'resolved', resolved_at = now(), updated_at = now() WHERE id = $1", [id]);
    await addEvent(db, id, staffActor(me), 'status', '해결 완료 · 처리 보고서 작성');
  });
}

/** 담당자 화면의 메뉴 숫자와 새 요청·재요청 알림에 쓰는 요약 */
export async function staffSummary(me: StaffUser) {
  const row = await queryOne<{
    new_count: number; mine_count: number; latest_new_id: number | null; latest_reply_id: string | null; latest_message_id: string | null;
  }>(
    `SELECT
       (SELECT count(*)::int FROM requests WHERE status = 'new') AS new_count,
       (SELECT count(*)::int FROM requests WHERE status = 'in_progress' AND assignee_id = $1) AS mine_count,
       (SELECT max(id) FROM requests WHERE status = 'new') AS latest_new_id,
       (SELECT max(e.id) FROM request_events e JOIN requests r ON r.id = e.request_id
         WHERE e.kind = 'requester_reply' AND r.assignee_id = $1 AND r.status = 'in_progress') AS latest_reply_id,
       (SELECT max(e.id) FROM request_events e JOIN requests r ON r.id = e.request_id
         WHERE e.kind = 'requester_message' AND (r.assignee_id = $1 OR r.status = 'new')) AS latest_message_id`,
    [me.id],
  );
  return {
    newCount: row?.new_count ?? 0,
    mineCount: row?.mine_count ?? 0,
    latestNewId: row?.latest_new_id ?? 0,
    latestReplyId: Number(row?.latest_reply_id ?? 0),
    latestMessageId: Number(row?.latest_message_id ?? 0),
  };
}
