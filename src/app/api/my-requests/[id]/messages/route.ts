import { handle, intId, json, readJson, requiredText, text } from '@/lib/http';
import { addRequesterMessage } from '@/lib/requests';

/** 요청자가 담당자에게 메시지를 보냅니다. 이 PC의 토큰이나 이름+내선이 맞는 요청에만 쓸 수 있어요. */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const id = intId((await ctx.params).id);
  const body = await readJson(req);
  const key = { token: text(body.token, 64), name: text(body.name, 50), ext: text(body.ext, 20) };
  await addRequesterMessage(id, key, requiredText(body.message, 2000, '메시지를 입력해 주세요.'));
  return json({ ok: true }, 201);
});
