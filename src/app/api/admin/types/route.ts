import { createType, listTypes } from '@/lib/admin';
import { requireAdmin } from '@/lib/auth';
import { handle, json, readJson, requiredText, text } from '@/lib/http';

export const dynamic = 'force-dynamic';

export const GET = handle(async () => {
  await requireAdmin();
  return json({ types: await listTypes(false) });
});

export const POST = handle(async (req: Request) => {
  await requireAdmin();
  const body = await readJson(req);
  await createType({
    name: requiredText(body.name, 30, '유형 이름을 입력해 주세요.'),
    description: text(body.description, 200),
    defaultUrgency: text(body.defaultUrgency, 10) || 'normal',
  });
  return json({ types: await listTypes(false) }, 201);
});
