import { requireStaff } from '@/lib/auth';
import { handle, json } from '@/lib/http';
import { staffSummary } from '@/lib/requests';

export const dynamic = 'force-dynamic';

export const GET = handle(async () => {
  const me = await requireStaff();
  return json(await staffSummary(me));
});
