/**
 * 요청한 PC의 IP를 구합니다.
 * Nginx가 X-Real-IP에 실제 접속 IP를 넣어 주므로 그것을 먼저 씁니다.
 * (Nginx 설정: deploy/nginx/it-operations-center.conf)
 */
export function clientIp(headers: Headers): string {
  const realIp = headers.get('x-real-ip');
  const forwarded = headers.get('x-forwarded-for');
  const raw = (realIp || forwarded?.split(',')[0] || '').trim();
  return normalizeIp(raw);
}

export function normalizeIp(raw: string): string {
  let ip = raw.trim();
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  if (ip === '::1') ip = '127.0.0.1';
  // IP에 쓰이는 문자만 남깁니다.
  if (!/^[0-9a-fA-F:.]{2,45}$/.test(ip)) return '';
  return ip;
}
