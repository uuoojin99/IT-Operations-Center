import { requireStaff } from '@/lib/auth';
import { handle, intId, json, readJson } from '@/lib/http';
import { cleanFields, deleteLedgerEntry, dismissSuggestion, updateLedgerEntry } from '@/lib/ledger';

type Ctx = { params: Promise<{ id: string }> };

/** 한 줄 고치기. body.dismiss가 true면 직원 변경 내용을 반영하지 않고 확인만 합니다. */
export const PATCH = handle(async (req: Request, ctx: Ctx) => {
  const me = await requireStaff();
  const id = intId((await ctx.params).id);
  const body = await readJson(req);
  if (body.dismiss === true) await dismissSuggestion(id, me);
  else await updateLedgerEntry(id, cleanFields(body), me);
  return json({ ok: true });
});

export const DELETE = handle(async (_req: Request, ctx: Ctx) => {
  await requireStaff();
  await deleteLedgerEntry(intId((await ctx.params).id));
  return json({ ok: true });
});
