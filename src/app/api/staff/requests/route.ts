import { requireStaff } from '@/lib/auth';
import { handle, json, text } from '@/lib/http';
import { listQueue, type QueueView } from '@/lib/requests';

export const dynamic = 'force-dynamic';

const VIEWS: QueueView[] = ['inbox', 'mine', 'records'];

export const GET = handle(async (req: Request) => {
  const me = await requireStaff();
  const sp = new URL(req.url).searchParams;
  const viewParam = sp.get('view') as QueueView;
  const view = VIEWS.includes(viewParam) ? viewParam : 'inbox';
  const num = (k: string) => {
    const v = Number(sp.get(k));
    return Number.isSafeInteger(v) && v > 0 ? v : undefined;
  };
  const requests = await listQueue(view, me, {
    status: sp.get('status') ?? undefined,
    typeId: num('typeId'),
    assigneeId: num('assigneeId'),
    q: text(sp.get('q'), 100) || undefined,
    from: sp.get('from') ?? undefined,
    to: sp.get('to') ?? undefined,
  });
  return json({ requests });
});
