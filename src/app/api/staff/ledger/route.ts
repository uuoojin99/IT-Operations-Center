import { requireStaff } from '@/lib/auth';
import { handle, HttpError, json, readJson, text } from '@/lib/http';
import { cleanFields, listLedger, listUnregistered, upsertLedger } from '@/lib/ledger';

export const dynamic = 'force-dynamic';

/** 관리대장 목록과, 요청은 들어왔지만 관리대장에 없는 IP */
export const GET = handle(async (req: Request) => {
  await requireStaff();
  const q = text(new URL(req.url).searchParams.get('q'), 100);
  const [entries, unregistered] = await Promise.all([listLedger(q), listUnregistered()]);
  return json({ entries, unregistered });
});

/** 한 줄 또는 여러 줄 등록. body: { rows: [{ip, name, dept, ext, location, memo}], overwrite } */
export const POST = handle(async (req: Request) => {
  const me = await requireStaff();
  const body = await readJson(req);
  if (!Array.isArray(body.rows)) throw new HttpError(400, '등록할 줄이 없어요.');
  const rows = body.rows.map((r, i) => {
    if (!r || typeof r !== 'object') throw new HttpError(400, `${i + 1}번째 줄 형식이 올바르지 않아요.`);
    return cleanFields(r as Record<string, unknown>);
  });
  const result = await upsertLedger(rows, me, body.overwrite !== false);
  return json(result, 201);
});
