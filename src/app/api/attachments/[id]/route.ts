import { requireStaff } from '@/lib/auth';
import { queryOne } from '@/lib/db';
import { handle, HttpError, intId } from '@/lib/http';
import { readStoredFile } from '@/lib/uploads';

export const dynamic = 'force-dynamic';

/** 첨부 이미지는 담당자만 볼 수 있습니다. */
export const GET = handle(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireStaff();
  const id = intId((await ctx.params).id);
  const a = await queryOne<{ stored_name: string; mime_type: string; original_name: string }>(
    'SELECT stored_name, mime_type, original_name FROM attachments WHERE id = $1',
    [id],
  );
  if (!a) throw new HttpError(404, '파일을 찾을 수 없어요.');
  const bytes = await readStoredFile(a.stored_name);
  return new Response(new Uint8Array(bytes), {
    headers: {
      'Content-Type': a.mime_type,
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(a.original_name)}`,
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    },
  });
});
