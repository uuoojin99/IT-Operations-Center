import { describe, expect, it } from 'vitest';
import { isValidIp, parseLedgerText, requesterDiff, sortLedger, toCsv } from '@/lib/ledger-shared';
import { pickRequester } from '@/components/employee/EmployeeApp';

describe('parseLedgerText', () => {
  it('엑셀에서 복사한 탭 구분 표를 읽고 제목 줄은 건너뜁니다', () => {
    const r = parseLedgerText('IP\t이름\t부서\t내선\t자리\n10.10.3.42\t김민지\t재무팀\t3412\t3층 B-12\n10.10.3.43\t이서준\t재무팀\t\t');
    expect(r.errors).toEqual([]);
    expect(r.rows).toEqual([
      { ip: '10.10.3.42', name: '김민지', dept: '재무팀', ext: '3412', location: '3층 B-12', memo: '' },
      { ip: '10.10.3.43', name: '이서준', dept: '재무팀', ext: '', location: '', memo: '' },
    ]);
  });

  it('CSV의 큰따옴표 안 쉼표는 나누지 않습니다', () => {
    const r = parseLedgerText('10.0.0.1,홍길동,총무팀,100,"3층, 창가",노트북');
    expect(r.rows[0]).toMatchObject({ location: '3층, 창가', memo: '노트북' });
  });

  it('잘못된 IP는 줄 번호와 함께 알려 주고, 같은 IP는 아래 줄을 씁니다', () => {
    const r = parseLedgerText('10.0.0.1,가\n\n999.1.1.1,나\n10.0.0.1,다');
    expect(r.rows).toEqual([{ ip: '10.0.0.1', name: '다', dept: '', ext: '', location: '', memo: '' }]);
    expect(r.errors.map((e) => e.line)).toEqual([3, 4]);
  });
});

describe('isValidIp', () => {
  it('IPv4 범위를 확인합니다', () => {
    expect(isValidIp('192.168.0.255')).toBe(true);
    expect(isValidIp('192.168.0.256')).toBe(false);
    expect(isValidIp('10.0.0')).toBe(false);
    expect(isValidIp('::ffff:10.1.2.3')).toBe(true);
  });
});

describe('requesterDiff', () => {
  const ledger = { name: '김민지', dept: '재무팀', ext: '3412', location: '3층 B-12' };
  it('직원이 비워 둔 칸은 다르다고 보지 않습니다', () => {
    expect(requesterDiff(ledger, { name: '김민지', dept: '재무팀', ext: '', location: '' })).toEqual([]);
  });
  it('바뀐 칸만 알려 줍니다', () => {
    expect(requesterDiff(ledger, { name: '김민지', dept: '회계팀', ext: '3412', location: '3층  B-12' })).toEqual(['dept']);
  });
});

describe('toCsv', () => {
  it('BOM을 붙이고, 쉼표·따옴표를 감싸고, 수식으로 읽힐 값을 막습니다', () => {
    expect(toCsv(['a', 'b'], [['x,y', '=1+1'], ['say "hi"', -3]])).toBe('\uFEFFa,b\r\n"x,y",\'=1+1\r\n"say ""hi""",-3\r\n');
  });
});

describe('pickRequester', () => {
  const ledger = { name: '김민지', dept: '재무팀', ext: '3412', location: 'B-12', updatedAt: '2026-12-10T00:00:00.000Z' };
  const local = { name: '김민지', dept: '회계팀', ext: '3412', location: 'B-12' };
  it('PC에 저장한 정보가 없으면 관리대장을 씁니다', () => {
    expect(pickRequester(null, ledger).source).toBe('ledger');
  });
  it('직원이 관리대장 수정 뒤에 고쳤으면 직원 값을 씁니다', () => {
    expect(pickRequester({ ...local, savedAt: '2026-12-11T00:00:00.000Z' }, ledger)).toEqual({ requester: local, source: 'local' });
  });
  it('관리대장이 더 최근에 고쳐졌으면 관리대장을 씁니다', () => {
    expect(pickRequester({ ...local, savedAt: '2026-12-09T00:00:00.000Z' }, ledger).requester?.dept).toBe('재무팀');
  });
});

describe('sortLedger', () => {
  const row = (ip: string, dept: string, requestCount = 0) => ({ ip, name: '', dept, ext: '', location: '', memo: '', requestCount, updatedAt: '' });
  const rows = [row('10.0.0.10', '재무팀', 1), row('10.0.0.9', '', 5), row('10.0.0.2', '개발팀', 3)];
  it('IP는 숫자 순서로 정렬합니다', () => {
    expect(sortLedger(rows, 'ip', 'asc').map((r) => r.ip)).toEqual(['10.0.0.2', '10.0.0.9', '10.0.0.10']);
    expect(sortLedger(rows, 'ip', 'desc').map((r) => r.ip)).toEqual(['10.0.0.10', '10.0.0.9', '10.0.0.2']);
  });
  it('빈 칸은 내림차순에서도 맨 아래에 둡니다', () => {
    expect(sortLedger(rows, 'dept', 'desc').map((r) => r.dept)).toEqual(['재무팀', '개발팀', '']);
  });
  it('요청 수로 정렬합니다', () => {
    expect(sortLedger(rows, 'requestCount', 'desc').map((r) => r.requestCount)).toEqual([5, 3, 1]);
  });
});
