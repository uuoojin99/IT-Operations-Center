// 관리대장에서 화면과 서버가 함께 쓰는 규칙 (DB 없이 동작)

import { normalizeIp } from './ip';

export type LedgerFields = { ip: string; name: string; dept: string; ext: string; location: string; memo: string };
export type RequesterInfo = { name: string; dept: string; ext: string; location: string };

export const LEDGER_LIMITS = { ip: 45, name: 50, dept: 50, ext: 20, location: 100, memo: 200 } as const;

export const LEDGER_COLUMNS = ['IP', '이름', '부서', '내선', '자리', '메모'] as const;

export type ParseResult = {
  rows: LedgerFields[];
  errors: { line: number; message: string }[];
};

function clip(v: string | undefined, max: number): string {
  return (v ?? '').trim().slice(0, max);
}

/** IPv4는 숫자 4개, 각 0~255. IPv6도 normalizeIp를 통과하면 받습니다. */
export function isValidIp(raw: string): boolean {
  const ip = normalizeIp(raw);
  if (!ip) return false;
  if (ip.includes(':')) return true;
  const parts = ip.split('.');
  return parts.length === 4 && parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255);
}

function splitLine(line: string): string[] {
  if (line.includes('\t')) return line.split('\t');
  // 쉼표 구분(CSV). 큰따옴표로 감싼 칸 안의 쉼표는 나누지 않습니다.
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out;
}

/**
 * 엑셀에서 복사한 표(탭 구분)나 CSV를 관리대장 행으로 바꿉니다.
 * 칸 순서: IP, 이름, 부서, 내선, 자리, 메모. 첫 줄이 제목 줄이면 건너뜁니다.
 * 같은 IP가 두 번 나오면 아래쪽 줄을 씁니다.
 */
export function parseLedgerText(input: string): ParseResult {
  const lines = input.replace(/^\uFEFF/, '').split(/\r?\n/);
  const byIp = new Map<string, LedgerFields>();
  const errors: ParseResult['errors'] = [];
  lines.forEach((raw, i) => {
    const line = raw.trimEnd();
    if (!line.trim()) return;
    const cells = splitLine(line).map((c) => c.trim());
    const lineNo = i + 1;
    if (byIp.size === 0 && errors.length === 0 && /ip/i.test(cells[0]) && !isValidIp(cells[0])) return; // 제목 줄
    const ip = normalizeIp(cells[0] ?? '');
    if (!cells[0]) return void errors.push({ line: lineNo, message: 'IP가 비어 있어요.' });
    if (!isValidIp(cells[0])) return void errors.push({ line: lineNo, message: `IP 형식이 아니에요: ${cells[0].slice(0, 40)}` });
    const row: LedgerFields = {
      ip,
      name: clip(cells[1], LEDGER_LIMITS.name),
      dept: clip(cells[2], LEDGER_LIMITS.dept),
      ext: clip(cells[3], LEDGER_LIMITS.ext),
      location: clip(cells[4], LEDGER_LIMITS.location),
      memo: clip(cells.slice(5).join(' '), LEDGER_LIMITS.memo),
    };
    if (byIp.has(ip)) errors.push({ line: lineNo, message: `${ip}가 위에도 있어서 이 줄로 바꿔 넣어요.` });
    byIp.set(ip, row);
  });
  return { rows: [...byIp.values()], errors };
}

/**
 * 직원이 요청할 때 적은 정보가 관리대장과 다른 칸을 찾습니다.
 * 직원이 비워 둔 칸은 '모름'으로 보고 비교하지 않습니다.
 */
export function requesterDiff(ledger: RequesterInfo, submitted: RequesterInfo): (keyof RequesterInfo)[] {
  const keys: (keyof RequesterInfo)[] = ['name', 'dept', 'ext', 'location'];
  return keys.filter((k) => {
    const s = submitted[k].trim();
    return s !== '' && s.replace(/\s+/g, ' ') !== ledger[k].trim().replace(/\s+/g, ' ');
  });
}

export const FIELD_LABEL: Record<keyof RequesterInfo, string> = { name: '이름', dept: '부서', ext: '내선', location: '자리' };

/** 엑셀에서 한글이 깨지지 않도록 BOM을 붙인 CSV */
export function toCsv(header: readonly string[], rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    let s = v === null || v === undefined ? '' : String(v);
    // 엑셀이 수식으로 읽지 않게 막습니다.
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '\uFEFF' + [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

export type LedgerSortKey = 'ip' | 'name' | 'dept' | 'ext' | 'location' | 'memo' | 'requestCount' | 'updatedAt';
type Sortable = LedgerFields & { requestCount: number; updatedAt: string };

/** IP를 숫자 순서로 비교할 수 있는 값 (10.0.0.9 < 10.0.0.10) */
function ipKey(ip: string): string {
  if (ip.includes(':')) return `z${ip}`;
  return ip.split('.').map((p) => p.padStart(3, '0')).join('.');
}

const collator = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' });

/**
 * 관리대장 정렬. 빈 칸은 방향과 상관없이 항상 맨 아래에 둡니다.
 * 값이 같으면 IP 순서로 정렬합니다.
 */
export function sortLedger<T extends Sortable>(rows: T[], key: LedgerSortKey, dir: 'asc' | 'desc'): T[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (key === 'requestCount') {
      const d = (a.requestCount - b.requestCount) * sign;
      if (d) return d;
    } else {
      const av = key === 'ip' ? ipKey(a.ip) : String(a[key] ?? '');
      const bv = key === 'ip' ? ipKey(b.ip) : String(b[key] ?? '');
      if (!av !== !bv) return av ? -1 : 1;
      const d = collator.compare(av, bv) * sign;
      if (d) return d;
    }
    return ipKey(a.ip) < ipKey(b.ip) ? -1 : ipKey(a.ip) > ipKey(b.ip) ? 1 : 0;
  });
}
