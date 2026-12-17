import { DELAY_MINUTES, type Status, type Urgency } from './constants';
import { query, queryOne } from './db';
import { HttpError } from './http';
import { autoCloseResolved } from './requests';

const KST = `'Asia/Seoul'`;
// 날짜(date)에 바로 AT TIME ZONE을 쓰면 서버 시간대로 한 번 바뀌어 어긋나므로 timestamp로 바꾼 뒤 씁니다.
const TODAY_START = `((now() AT TIME ZONE ${KST})::date::timestamp AT TIME ZONE ${KST})`;

/* ------------------------------------------------------------------ */
/* 현황: 지금 이 순간                                                     */
/* ------------------------------------------------------------------ */

export type StatusBoard = {
  counts: {
    waiting: number;
    delayed: number;
    inProgress: number;
    awaitingConfirm: number;
    todayCreated: number;
    todayResolved: number;
    todayClosed: number;
  };
  staff: { id: number; name: string; inProgress: number; todayResolved: number }[];
  openByType: { name: string; count: number }[];
  oldestWaiting: { id: number; number: string; typeName: string; urgency: Urgency; requesterName: string; requesterDept: string; createdAt: string }[];
  daily: { date: string; created: number; resolved: number }[];
};

export async function statusBoard(): Promise<StatusBoard> {
  await autoCloseResolved();
  const [c, staff, openByType, oldest, daily] = await Promise.all([
    queryOne<Record<keyof StatusBoard['counts'], number>>(
      `SELECT
         count(*) FILTER (WHERE status = 'new')::int AS "waiting",
         count(*) FILTER (WHERE status = 'new' AND created_at < now() - make_interval(mins => $1))::int AS "delayed",
         count(*) FILTER (WHERE status = 'in_progress')::int AS "inProgress",
         count(*) FILTER (WHERE status = 'resolved')::int AS "awaitingConfirm",
         count(*) FILTER (WHERE created_at >= ${TODAY_START})::int AS "todayCreated",
         count(*) FILTER (WHERE resolved_at >= ${TODAY_START})::int AS "todayResolved",
         count(*) FILTER (WHERE closed_at >= ${TODAY_START})::int AS "todayClosed"
       FROM requests`,
      [DELAY_MINUTES],
    ),
    query<{ id: number; name: string; in_progress: number; today_resolved: number }>(
      `SELECT s.id, s.name,
              count(r.id) FILTER (WHERE r.status = 'in_progress')::int AS in_progress,
              count(r.id) FILTER (WHERE r.resolved_at >= ${TODAY_START})::int AS today_resolved
         FROM staff s LEFT JOIN requests r ON r.assignee_id = s.id
        WHERE s.active
        GROUP BY s.id, s.name
        ORDER BY in_progress DESC, s.name`,
    ),
    query<{ name: string; count: number }>(
      `SELECT t.name, count(*)::int AS count
         FROM requests r JOIN request_types t ON t.id = r.type_id
        WHERE r.status IN ('new', 'in_progress')
        GROUP BY t.name, t.sort_order ORDER BY count DESC, t.sort_order`,
    ),
    query<{ id: number; number: string; type_name: string; urgency: Urgency; requester_name: string; requester_dept: string; created_at: Date }>(
      `SELECT r.id, r.number, t.name AS type_name, r.urgency, r.requester_name, r.requester_dept, r.created_at
         FROM requests r JOIN request_types t ON t.id = r.type_id
        WHERE r.status = 'new' ORDER BY r.created_at LIMIT 5`,
    ),
    query<{ day: string; created: number; resolved: number }>(
      `SELECT to_char(d, 'YYYY-MM-DD') AS day,
              (SELECT count(*)::int FROM requests r
                WHERE r.created_at >= (d::timestamp AT TIME ZONE ${KST}) AND r.created_at < ((d + 1)::timestamp AT TIME ZONE ${KST})) AS created,
              (SELECT count(*)::int FROM requests r
                WHERE r.resolved_at >= (d::timestamp AT TIME ZONE ${KST}) AND r.resolved_at < ((d + 1)::timestamp AT TIME ZONE ${KST})) AS resolved
         FROM generate_series((now() AT TIME ZONE ${KST})::date - 13, (now() AT TIME ZONE ${KST})::date, interval '1 day') AS g(d0),
              LATERAL (SELECT g.d0::date AS d) x
        ORDER BY d`,
    ),
  ]);
  return {
    counts: c ?? { waiting: 0, delayed: 0, inProgress: 0, awaitingConfirm: 0, todayCreated: 0, todayResolved: 0, todayClosed: 0 },
    staff: staff.map((s) => ({ id: s.id, name: s.name, inProgress: s.in_progress, todayResolved: s.today_resolved })),
    openByType,
    oldestWaiting: oldest.map((r) => ({
      id: r.id, number: r.number, typeName: r.type_name, urgency: r.urgency,
      requesterName: r.requester_name, requesterDept: r.requester_dept, createdAt: r.created_at.toISOString(),
    })),
    daily: daily.map((d) => ({ date: d.day, created: d.created, resolved: d.resolved })),
  };
}

/* ------------------------------------------------------------------ */
/* 보고서: 기간별 집계                                                    */
/* ------------------------------------------------------------------ */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 보고서 기간을 검사합니다. 끝 날짜를 포함하고, 최대 1년(366일)까지. */
export function checkPeriod(from: string, to: string): { from: string; to: string } {
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) throw new HttpError(400, '기간을 YYYY-MM-DD로 골라 주세요.');
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) throw new HttpError(400, '없는 날짜예요.');
  if (b < a) throw new HttpError(400, '끝 날짜가 시작 날짜보다 앞이에요.');
  if ((b - a) / 86400000 > 366) throw new HttpError(400, '보고서 기간은 1년까지 고를 수 있어요.');
  return { from, to };
}

type Group = { name: string; count: number; resolved: number; avgResolveMin: number | null };

export type PeriodReport = {
  from: string;
  to: string;
  totals: {
    created: number;
    resolved: number;
    open: number;
    rerequested: number;
    avgTakeMin: number | null;
    avgResolveMin: number | null;
    workMinutes: number;
    ratingAvg: number | null;
    ratingCount: number;
  };
  byStatus: { status: Status; count: number }[];
  byType: Group[];
  byDept: Group[];
  byStaff: { name: string; handled: number; resolved: number; avgTakeMin: number | null; avgResolveMin: number | null; workMinutes: number; ratingAvg: number | null }[];
  repeatIps: { ip: string; count: number; name: string; dept: string; location: string; types: string }[];
  daily: { date: string; created: number; resolved: number }[];
};

const round1 = (v: number | string | null) => (v === null ? null : Math.round(Number(v) * 10) / 10);

export async function periodReport(fromRaw: string, toRaw: string): Promise<PeriodReport> {
  const { from, to } = checkPeriod(fromRaw, toRaw);
  await autoCloseResolved();
  // 기간: 시작일 0시 ~ 끝날 다음날 0시 (한국 시간), 기준은 접수 시각
  const inPeriod = `r.created_at >= ($1::date::timestamp AT TIME ZONE ${KST}) AND r.created_at < (($2::date + 1)::timestamp AT TIME ZONE ${KST})`;
  const p = [from, to];
  const take = `extract(epoch FROM (r.taken_at - r.created_at)) / 60`;
  const resolve = `extract(epoch FROM (r.resolved_at - r.created_at)) / 60`;
  const groupSql = (expr: string) =>
    `SELECT ${expr} AS name, count(*)::int AS count,
            count(r.resolved_at)::int AS resolved,
            avg(${resolve}) AS avg_resolve
       FROM requests r JOIN request_types t ON t.id = r.type_id
      WHERE ${inPeriod}
      GROUP BY 1 ORDER BY count DESC, 1`;
  type G = { name: string; count: number; resolved: number; avg_resolve: string | null };
  const toGroup = (g: G): Group => ({ name: g.name || '(비어 있음)', count: g.count, resolved: g.resolved, avgResolveMin: round1(g.avg_resolve) });

  const [totals, byStatus, byType, byDept, byStaff, repeatIps, daily] = await Promise.all([
    queryOne<{
      created: number; resolved: number; open: number; rerequested: number; avg_take: string | null; avg_resolve: string | null;
      work_minutes: number; rating_avg: string | null; rating_count: number;
    }>(
      `SELECT count(*)::int AS created,
              count(r.resolved_at)::int AS resolved,
              count(*) FILTER (WHERE r.status IN ('new', 'in_progress'))::int AS open,
              count(*) FILTER (WHERE EXISTS (SELECT 1 FROM request_events e
                                              WHERE e.request_id = r.id AND e.kind = 'requester_reply' AND e.content LIKE '재요청%'))::int AS rerequested,
              avg(${take}) AS avg_take,
              avg(${resolve}) AS avg_resolve,
              coalesce(sum(rp.minutes), 0)::int AS work_minutes,
              avg(r.rating) AS rating_avg,
              count(r.rating)::int AS rating_count
         FROM requests r LEFT JOIN reports rp ON rp.request_id = r.id
        WHERE ${inPeriod}`,
      p,
    ),
    query<{ status: Status; count: number }>(
      `SELECT r.status, count(*)::int AS count FROM requests r WHERE ${inPeriod} GROUP BY r.status`,
      p,
    ),
    query<G>(groupSql('t.name'), p),
    query<G>(groupSql('r.requester_dept'), p),
    query<{ name: string; handled: number; resolved: number; avg_take: string | null; avg_resolve: string | null; work_minutes: number; rating_avg: string | null }>(
      `SELECT s.name, count(*)::int AS handled, count(r.resolved_at)::int AS resolved,
              avg(${take}) AS avg_take, avg(${resolve}) AS avg_resolve,
              coalesce(sum(rp.minutes), 0)::int AS work_minutes, avg(r.rating) AS rating_avg
         FROM requests r JOIN staff s ON s.id = r.assignee_id LEFT JOIN reports rp ON rp.request_id = r.id
        WHERE ${inPeriod}
        GROUP BY s.id, s.name ORDER BY handled DESC, s.name`,
      p,
    ),
    query<{ ip: string; count: number; name: string | null; dept: string | null; location: string | null; types: string }>(
      `SELECT r.client_ip AS ip, count(*)::int AS count, l.name, l.dept, l.location,
              string_agg(DISTINCT t.name, ', ') AS types
         FROM requests r JOIN request_types t ON t.id = r.type_id LEFT JOIN ledger l ON l.ip = r.client_ip
        WHERE ${inPeriod} AND r.client_ip <> ''
        GROUP BY r.client_ip, l.name, l.dept, l.location
       HAVING count(*) >= 3
        ORDER BY count DESC, r.client_ip LIMIT 20`,
      p,
    ),
    query<{ day: string; created: number; resolved: number }>(
      `SELECT to_char(d, 'YYYY-MM-DD') AS day,
              (SELECT count(*)::int FROM requests r
                WHERE r.created_at >= (d::timestamp AT TIME ZONE ${KST}) AND r.created_at < ((d + 1)::timestamp AT TIME ZONE ${KST})) AS created,
              (SELECT count(*)::int FROM requests r
                WHERE r.resolved_at >= (d::timestamp AT TIME ZONE ${KST}) AND r.resolved_at < ((d + 1)::timestamp AT TIME ZONE ${KST})) AS resolved
         FROM generate_series($1::date, $2::date, interval '1 day') AS g(d0), LATERAL (SELECT g.d0::date AS d) x
        ORDER BY d`,
      p,
    ),
  ]);
  const t = totals!;
  return {
    from,
    to,
    totals: {
      created: t.created,
      resolved: t.resolved,
      open: t.open,
      rerequested: t.rerequested,
      avgTakeMin: round1(t.avg_take),
      avgResolveMin: round1(t.avg_resolve),
      workMinutes: t.work_minutes,
      ratingAvg: round1(t.rating_avg),
      ratingCount: t.rating_count,
    },
    byStatus,
    byType: byType.map(toGroup),
    byDept: byDept.map(toGroup),
    byStaff: byStaff.map((s) => ({
      name: s.name, handled: s.handled, resolved: s.resolved, avgTakeMin: round1(s.avg_take),
      avgResolveMin: round1(s.avg_resolve), workMinutes: s.work_minutes, ratingAvg: round1(s.rating_avg),
    })),
    repeatIps: repeatIps.map((r) => ({ ip: r.ip, count: r.count, name: r.name ?? '', dept: r.dept ?? '', location: r.location ?? '', types: r.types })),
    daily: daily.map((d) => ({ date: d.day, created: d.created, resolved: d.resolved })),
  };
}

/* ------------------------------------------------------------------ */
/* 일일: 하루를 골라 시간대별 흐름과 그날 요청 목록                         */
/* ------------------------------------------------------------------ */

export type DailyDetail = {
  date: string;
  counts: { created: number; resolved: number; closed: number; open: number; workMinutes: number; ratingAvg: number | null };
  hourly: { date: string; created: number; resolved: number }[];
  requests: {
    id: number; number: string; createdAt: string; typeName: string; urgency: Urgency; requesterName: string; requesterDept: string;
    assigneeName: string | null; status: Status; resolvedAt: string | null; cause: string | null; action: string | null; minutes: number | null;
  }[];
};

/** 그날(한국 시간) 접수했거나 해결한 요청. 시간대 차트는 '09'처럼 두 자리 시각을 date 칸에 넣어요. */
export async function dailyDetail(dateRaw: string): Promise<DailyDetail> {
  const { from: date } = checkPeriod(dateRaw, dateRaw);
  await autoCloseResolved();
  const start = `($1::date::timestamp AT TIME ZONE ${KST})`;
  const end = `(($1::date + 1)::timestamp AT TIME ZONE ${KST})`;
  const inDay = (col: string) => `(${col} >= ${start} AND ${col} < ${end})`;
  const [c, hourly, rows] = await Promise.all([
    queryOne<{ created: number; resolved: number; closed: number; open: number; work_minutes: number; rating_avg: string | null }>(
      `SELECT count(*) FILTER (WHERE ${inDay('r.created_at')})::int AS created,
              count(*) FILTER (WHERE ${inDay('r.resolved_at')})::int AS resolved,
              count(*) FILTER (WHERE ${inDay('r.closed_at')})::int AS closed,
              count(*) FILTER (WHERE ${inDay('r.created_at')} AND r.status IN ('new', 'in_progress'))::int AS open,
              coalesce(sum(rp.minutes) FILTER (WHERE ${inDay('r.resolved_at')}), 0)::int AS work_minutes,
              avg(r.rating) FILTER (WHERE ${inDay('r.closed_at')}) AS rating_avg
         FROM requests r LEFT JOIN reports rp ON rp.request_id = r.id`,
      [date],
    ),
    query<{ hour: number; created: number; resolved: number }>(
      `SELECT h AS hour,
              (SELECT count(*)::int FROM requests r WHERE ${inDay('r.created_at')}
                 AND extract(hour FROM r.created_at AT TIME ZONE ${KST}) = h) AS created,
              (SELECT count(*)::int FROM requests r WHERE ${inDay('r.resolved_at')}
                 AND extract(hour FROM r.resolved_at AT TIME ZONE ${KST}) = h) AS resolved
         FROM generate_series(0, 23) AS h ORDER BY h`,
      [date],
    ),
    query<{
      id: number; number: string; created_at: Date; type_name: string; urgency: Urgency; requester_name: string; requester_dept: string;
      assignee_name: string | null; status: Status; resolved_at: Date | null; cause: string | null; action: string | null; minutes: number | null;
    }>(
      `SELECT r.id, r.number, r.created_at, t.name AS type_name, r.urgency, r.requester_name, r.requester_dept,
              s.name AS assignee_name, r.status, r.resolved_at, rp.cause, rp.action, rp.minutes
         FROM requests r JOIN request_types t ON t.id = r.type_id
         LEFT JOIN staff s ON s.id = r.assignee_id LEFT JOIN reports rp ON rp.request_id = r.id
        WHERE ${inDay('r.created_at')} OR ${inDay('r.resolved_at')}
        ORDER BY r.created_at
        LIMIT 500`,
      [date],
    ),
  ]);
  return {
    date,
    counts: {
      created: c?.created ?? 0, resolved: c?.resolved ?? 0, closed: c?.closed ?? 0, open: c?.open ?? 0,
      workMinutes: c?.work_minutes ?? 0, ratingAvg: round1(c?.rating_avg ?? null),
    },
    // 업무 시간이 아닌 새벽 시간대는 요청이 있을 때만 보여 줍니다.
    hourly: hourly
      .filter((h) => (h.hour >= 7 && h.hour <= 20) || h.created || h.resolved)
      .map((h) => ({ date: String(h.hour).padStart(2, '0'), created: h.created, resolved: h.resolved })),
    requests: rows.map((r) => ({
      id: r.id, number: r.number, createdAt: r.created_at.toISOString(), typeName: r.type_name, urgency: r.urgency,
      requesterName: r.requester_name, requesterDept: r.requester_dept, assigneeName: r.assignee_name, status: r.status,
      resolvedAt: r.resolved_at?.toISOString() ?? null, cause: r.cause, action: r.action, minutes: r.minutes,
    })),
  };
}
