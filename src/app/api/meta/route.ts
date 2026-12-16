import { listDepartments, listTypes } from '@/lib/admin';
import { handle, json } from '@/lib/http';
import { clientIp } from '@/lib/ip';

export const dynamic = 'force-dynamic';

/** 직원 요청 화면에 필요한 요청 유형, 부서 목록, 접속 IP */
export const GET = handle(async (req: Request) => {
  const [types, departments] = await Promise.all([listTypes(true), listDepartments()]);
  return json({
    types: types.map((t) => ({ id: t.id, name: t.name, description: t.description })),
    departments: departments.map((d) => d.name),
    ip: clientIp(req.headers),
  });
});
