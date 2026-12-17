import { listDepartments, listTypes } from '@/lib/admin';
import { handle, json } from '@/lib/http';
import { clientIp } from '@/lib/ip';
import { findLedgerByIp } from '@/lib/ledger';

export const dynamic = 'force-dynamic';

/** 직원 요청 화면에 필요한 요청 유형, 부서 목록, 접속 IP, 관리대장에 등록된 이 자리의 요청자 정보 */
export const GET = handle(async (req: Request) => {
  const ip = clientIp(req.headers);
  const [types, departments, ledger] = await Promise.all([listTypes(true), listDepartments(), findLedgerByIp(ip)]);
  return json({
    types: types.map((t) => ({ id: t.id, name: t.name, description: t.description })),
    departments: departments.map((d) => d.name),
    ip,
    ledger,
  });
});
