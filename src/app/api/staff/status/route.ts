import { requireStaff } from '@/lib/auth';
import { handle, json } from '@/lib/http';
import { statusBoard } from '@/lib/stats';

export const dynamic = 'force-dynamic';

export const GET = handle(async () => {
  await requireStaff();
  return json(await statusBoard());
});
