import { handle, HttpError, intId, json, requiredText, text } from '@/lib/http';
import { clientIp } from '@/lib/ip';
import { createRequest } from '@/lib/requests';
import { readImageFiles } from '@/lib/uploads';

/** 직원이 요청을 등록합니다. 로그인 없이 쓰고, 접속 IP를 자동으로 기록합니다. */
export const POST = handle(async (req: Request) => {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new HttpError(400, '요청 형식이 올바르지 않아요.');
  }
  const typeRaw = form.get('typeId');
  if (!typeRaw) throw new HttpError(400, '요청 유형을 골라 주세요.');
  const result = await createRequest({
    typeId: intId(typeRaw),
    content: text(form.get('content'), 4000),
    name: requiredText(form.get('name'), 50, '이름을 입력해 주세요.'),
    dept: requiredText(form.get('dept'), 50, '부서를 입력해 주세요.'),
    ext: text(form.get('ext'), 20),
    location: text(form.get('location'), 100),
    ip: clientIp(req.headers),
    token: text(form.get('token'), 64),
    files: await readImageFiles(form.getAll('files')),
  });
  return json(result, 201);
});
