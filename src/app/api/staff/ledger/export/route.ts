import { requireStaff } from '@/lib/auth';
import { isoDate } from '@/lib/format';
import { handle } from '@/lib/http';
import { listLedger } from '@/lib/ledger';
import { LEDGER_COLUMNS, toCsv } from '@/lib/ledger-shared';

export const dynamic = 'force-dynamic';

/** 관리대장 전체를 CSV로 내려받습니다. 같은 형식으로 다시 붙여 넣어 등록할 수 있어요. */
export const GET = handle(async () => {
  await requireStaff();
  const rows = await listLedger();
  const csv = toCsv(
    [...LEDGER_COLUMNS, '최근 수정', '수정한 사람'],
    rows.map((r) => [r.ip, r.name, r.dept, r.ext, r.location, r.memo, r.updatedAt.slice(0, 10), r.updatedBy]),
  );
  const name = encodeURIComponent(`관리대장_${isoDate(new Date())}.csv`);
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename*=UTF-8''${name}`,
      'Cache-Control': 'no-store',
    },
  });
});
