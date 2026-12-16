import { requireStaff } from '@/lib/auth';
import { handle, HttpError, intId, json, readJson, requiredText, text } from '@/lib/http';
import {
  addMemo,
  getRequestDetail,
  resolveRequest,
  takeRequest,
  transferRequest,
  updateClassification,
} from '@/lib/requests';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (_req: Request, ctx: Ctx) => {
  await requireStaff();
  const id = intId((await ctx.params).id);
  return json({ request: await getRequestDetail(id) });
});

/** 요청 처리: take(가져가기), transfer(담당자 변경), memo, update(유형·긴급도), resolve(해결 완료) */
export const POST = handle(async (req: Request, ctx: Ctx) => {
  const me = await requireStaff();
  const id = intId((await ctx.params).id);
  const body = await readJson(req);
  switch (body.action) {
    case 'take':
      await takeRequest(id, me);
      break;
    case 'transfer':
      await transferRequest(id, me, intId(body.toStaffId), requiredText(body.reason, 500, '넘기는 사유를 적어 주세요.'));
      break;
    case 'memo':
      await addMemo(id, me, requiredText(body.memo, 2000, '메모를 입력해 주세요.'));
      break;
    case 'update':
      await updateClassification(id, me, {
        typeId: body.typeId !== undefined ? intId(body.typeId) : undefined,
        urgency: body.urgency !== undefined ? text(body.urgency, 10) : undefined,
      });
      break;
    case 'resolve': {
      const minutes = body.minutes === '' || body.minutes === undefined ? 0 : Number(body.minutes);
      if (!Number.isInteger(minutes) || minutes < 0 || minutes > 100000) throw new HttpError(400, '소요 시간은 분 단위 숫자로 적어 주세요.');
      await resolveRequest(id, me, {
        cause: requiredText(body.cause, 1000, '원인을 적어 주세요.'),
        action: requiredText(body.actionTaken, 2000, '조치 내용을 적어 주세요.'),
        parts: text(body.parts, 500),
        minutes,
      });
      break;
    }
    default:
      throw new HttpError(400, '알 수 없는 작업이에요.');
  }
  return json({ request: await getRequestDetail(id) });
});
