// 첫 관리자 계정을 만들거나 비밀번호를 다시 정합니다.
// 사용법: npm run create-admin -- <아이디> <이름>
// 비밀번호는 화면에 보이지 않게 입력받습니다.
import pg from 'pg';
import bcrypt from 'bcryptjs';

const [loginId, name] = process.argv.slice(2);
if (!loginId || !name) {
  console.error('사용법: npm run create-admin -- <아이디> <이름>');
  process.exit(1);
}

async function askHidden(prompt) {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD;
  process.stdout.write(prompt);
  const stdin = process.stdin;
  stdin.setRawMode?.(true);
  stdin.resume();
  stdin.setEncoding('utf8');
  return new Promise((resolve) => {
    let value = '';
    stdin.on('data', function onData(ch) {
      if (ch === '\r' || ch === '\n' || ch === '\u0004') {
        stdin.setRawMode?.(false);
        stdin.pause();
        stdin.removeListener('data', onData);
        process.stdout.write('\n');
        resolve(value);
      } else if (ch === '\u0003') {
        process.exit(1);
      } else if (ch === '\u007f') {
        value = value.slice(0, -1);
      } else {
        value += ch;
      }
    });
  });
}

const password = await askHidden('비밀번호(8자 이상): ');
if (password.length < 8) {
  console.error('비밀번호는 8자 이상이어야 합니다.');
  process.exit(1);
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
const hash = await bcrypt.hash(password, 12);
await client.query(
  `INSERT INTO staff (login_id, name, password_hash, role)
   VALUES ($1, $2, $3, 'admin')
   ON CONFLICT (login_id) DO UPDATE SET name = EXCLUDED.name, password_hash = EXCLUDED.password_hash, role = 'admin', active = true`,
  [loginId, name, hash],
);
await client.query('DELETE FROM sessions WHERE staff_id = (SELECT id FROM staff WHERE login_id = $1)', [loginId]);
await client.end();
console.log(`관리자 계정 준비 완료: ${loginId} (${name})`);
