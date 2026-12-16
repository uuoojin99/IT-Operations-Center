import { createStaff, listStaff } from '@/lib/admin';
import { requireAdmin } from '@/lib/auth';
import { handle, json, readJson, requiredText, text } from '@/lib/http';

export const dynamic = 'force-dynamic';

export const GET = handle(async () => {
  await requireAdmin();
  return json({ staff: await listStaff() });
});

export const POST = handle(async (req: Request) => {
  await requireAdmin();
  const body = await readJson(req);
  await createStaff({
    loginId: requiredText(body.loginId, 40, '아이디를 입력해 주세요.'),
    name: requiredText(body.name, 50, '이름을 입력해 주세요.'),
    password: typeof body.password === 'string' ? body.password : '',
    role: text(body.role, 10) || 'agent',
  });
  return json({ staff: await listStaff() }, 201);
});
