import { handle, json, readJson, text } from '@/lib/http';
import { listMyRequests } from '@/lib/requests';

/** 이 PC에서 보낸 요청, 또는 이름·내선번호로 찾은 요청 */
export const POST = handle(async (req: Request) => {
  const body = await readJson(req);
  const requests = await listMyRequests({
    token: text(body.token, 64),
    name: text(body.name, 50),
    ext: text(body.ext, 20),
  });
  return json({ requests });
});
