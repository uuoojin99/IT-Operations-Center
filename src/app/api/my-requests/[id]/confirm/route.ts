import { handle, HttpError, intId, json, readJson, text } from '@/lib/http';
import { confirmByRequester } from '@/lib/requests';

/** 요청자가 처리 결과를 확인합니다: 해결됨(만족도) 또는 아직 안 됨(재요청 사유) */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const id = intId((await ctx.params).id);
  const body = await readJson(req);
  const key = { token: text(body.token, 64), name: text(body.name, 50), ext: text(body.ext, 20) };
  if (body.resolved === true) {
    const rating = Number(body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new HttpError(400, '만족도를 1~5점 중에서 골라 주세요.');
    await confirmByRequester(id, key, { resolved: true, rating });
  } else if (body.resolved === false) {
    const reason = text(body.reason, 1000);
    if (!reason) throw new HttpError(400, '무엇이 아직 안 되는지 적어 주세요.');
    await confirmByRequester(id, key, { resolved: false, reason });
  } else {
    throw new HttpError(400, '해결 여부를 골라 주세요.');
  }
  return json({ ok: true });
});
