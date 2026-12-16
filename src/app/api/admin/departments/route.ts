import { createDepartment, listDepartments } from '@/lib/admin';
import { requireAdmin } from '@/lib/auth';
import { handle, json, readJson, requiredText, text } from '@/lib/http';

export const dynamic = 'force-dynamic';

export const GET = handle(async () => {
  await requireAdmin();
  return json({ departments: await listDepartments() });
});

export const POST = handle(async (req: Request) => {
  await requireAdmin();
  const body = await readJson(req);
  await createDepartment(requiredText(body.name, 50, '부서 이름을 입력해 주세요.'), text(body.floor, 20));
  return json({ departments: await listDepartments() }, 201);
});
