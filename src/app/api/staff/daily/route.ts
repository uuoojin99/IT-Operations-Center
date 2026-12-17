import { requireStaff } from '@/lib/auth';
import { handle, json, text } from '@/lib/http';
import { dailyDetail } from '@/lib/stats';

export const dynamic = 'force-dynamic';

/** 하루 집계. ?date=YYYY-MM-DD (한국 날짜) */
export const GET = handle(async (req: Request) => {
  await requireStaff();
  return json(await dailyDetail(text(new URL(req.url).searchParams.get('date'), 10)));
});
