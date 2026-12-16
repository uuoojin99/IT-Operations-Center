import { startSession, verifyLogin } from '@/lib/auth';
import { handle, HttpError, json, readJson, text } from '@/lib/http';

export const POST = handle(async (req: Request) => {
  const body = await readJson(req);
  const loginId = text(body.loginId, 40);
  const password = typeof body.password === 'string' ? body.password.slice(0, 200) : '';
  if (!loginId || !password) throw new HttpError(400, '아이디와 비밀번호를 입력해 주세요.');
  const user = await verifyLogin(loginId, password);
  if (!user) throw new HttpError(401, '아이디 또는 비밀번호가 맞지 않아요.');
  await startSession(user.id);
  return json({ ok: true });
});
