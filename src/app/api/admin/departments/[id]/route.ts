import { deleteDepartment, listDepartments } from '@/lib/admin';
import { requireAdmin } from '@/lib/auth';
import { handle, intId, json } from '@/lib/http';

export const DELETE = handle(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireAdmin();
  await deleteDepartment(intId((await ctx.params).id));
  return json({ departments: await listDepartments() });
});
