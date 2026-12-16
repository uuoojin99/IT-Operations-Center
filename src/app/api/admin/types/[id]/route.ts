import { listTypes, updateType } from '@/lib/admin';
import { requireAdmin } from '@/lib/auth';
import { handle, intId, json, readJson, text } from '@/lib/http';

export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireAdmin();
  const id = intId((await ctx.params).id);
  const body = await readJson(req);
  const sort = Number(body.sortOrder);
  await updateType(id, {
    name: text(body.name, 30) || undefined,
    description: typeof body.description === 'string' ? text(body.description, 200) : undefined,
    defaultUrgency: body.defaultUrgency !== undefined ? text(body.defaultUrgency, 10) : undefined,
    sortOrder: body.sortOrder !== undefined && Number.isInteger(sort) ? sort : undefined,
    active: typeof body.active === 'boolean' ? body.active : undefined,
  });
  return json({ types: await listTypes(false) });
});
