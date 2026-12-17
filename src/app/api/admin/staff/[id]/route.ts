import { listStaff, updateStaff } from '@/lib/admin';
import { requireAdmin } from '@/lib/auth';
import { handle, intId, json, readJson, text } from '@/lib/http';

export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin();
  const id = intId((await ctx.params).id);
  const body = await readJson(req);
  await updateStaff(id, me, {
    name: text(body.name, 50) || undefined,
    loginId: body.loginId !== undefined ? text(body.loginId, 40) : undefined,
    role: body.role !== undefined ? text(body.role, 10) : undefined,
    active: typeof body.active === 'boolean' ? body.active : undefined,
    password: typeof body.password === 'string' ? body.password : undefined,
  });
  return json({ staff: await listStaff() });
});
