export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

/** 라우트 핸들러의 오류를 사용자에게 보여 줄 수 있는 JSON 응답으로 바꿉니다. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      console.error(err);
      return json({ error: '서버에서 오류가 났어요. 잠시 뒤 다시 시도해 주세요.' }, 500);
    }
  };
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    if (body && typeof body === 'object' && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch {
    // 아래에서 오류로 처리
  }
  throw new HttpError(400, '요청 형식이 올바르지 않아요.');
}

/** 앞뒤 공백을 지우고 길이를 제한한 문자열. 문자열이 아니면 빈 문자열. */
export function text(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  return v.trim().slice(0, max);
}

/** 비어 있으면 message로 400 오류를 냅니다. */
export function requiredText(v: unknown, max: number, message: string): string {
  const s = text(v, max);
  if (!s) throw new HttpError(400, message);
  return s;
}

export function intId(v: unknown): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : NaN;
  if (!Number.isSafeInteger(n) || n <= 0) throw new HttpError(400, '잘못된 번호예요.');
  return n;
}
