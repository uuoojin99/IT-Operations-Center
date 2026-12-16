'use client';

/** JSON API 호출. 실패하면 서버가 준 오류 문구로 Error를 던집니다. */
export async function api<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const res = await fetch(url, {
    ...rest,
    headers: json !== undefined ? { 'Content-Type': 'application/json', ...(rest.headers ?? {}) } : rest.headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
    cache: 'no-store',
  });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    // 본문이 JSON이 아니면 아래에서 처리
  }
  if (!res.ok) {
    const msg = (data as { error?: string } | null)?.error ?? '연결에 문제가 있어요. 잠시 뒤 다시 시도해 주세요.';
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : '알 수 없는 오류가 났어요.';
}
