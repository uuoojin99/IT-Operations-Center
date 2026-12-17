import { requireStaff } from '@/lib/auth';
import { handle, json, text } from '@/lib/http';
import { periodReport } from '@/lib/stats';

export const dynamic = 'force-dynamic';

/** 기간별 보고서. ?from=YYYY-MM-DD&to=YYYY-MM-DD (끝 날짜 포함, 접수일 기준) */
export const GET = handle(async (req: Request) => {
  await requireStaff();
  const sp = new URL(req.url).searchParams;
  return json(await periodReport(text(sp.get('from'), 10), text(sp.get('to'), 10)));
});
