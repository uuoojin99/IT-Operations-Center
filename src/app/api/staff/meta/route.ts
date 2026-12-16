import { listStaff, listTypes } from '@/lib/admin';
import { requireStaff } from '@/lib/auth';
import { handle, json } from '@/lib/http';

export const dynamic = 'force-dynamic';

export const GET = handle(async () => {
  const me = await requireStaff();
  const [staff, types] = await Promise.all([listStaff(), listTypes(false)]);
  return json({
    me,
    staff: staff.map((s) => ({ id: s.id, name: s.name, active: s.active, openCount: s.openCount })),
    types: types.map((t) => ({ id: t.id, name: t.name, active: t.active })),
  });
});
