import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ALLOWED_ATTACHMENT_TYPES, MAX_ATTACHMENTS, MAX_ATTACHMENT_BYTES } from './constants';
import { HttpError } from './http';

export function uploadDir(): string {
  return path.resolve(/* turbopackIgnore: true */ process.env.UPLOAD_DIR || path.join(process.cwd(), 'data', 'uploads'));
}

export type IncomingFile = { name: string; mime: string; bytes: Buffer };

/** 폼에서 받은 파일을 검사합니다. 이미지(png, jpg, gif, webp)만, 10MB까지, 3개까지. */
export async function readImageFiles(entries: FormDataEntryValue[]): Promise<IncomingFile[]> {
  const files = entries.filter((e): e is File => typeof e !== 'string' && e.size > 0);
  if (files.length > MAX_ATTACHMENTS) throw new HttpError(400, `첨부는 ${MAX_ATTACHMENTS}개까지 할 수 있어요.`);
  const out: IncomingFile[] = [];
  for (const f of files) {
    if (!ALLOWED_ATTACHMENT_TYPES[f.type]) throw new HttpError(400, '스크린샷 같은 이미지 파일(png, jpg, gif, webp)만 첨부할 수 있어요.');
    if (f.size > MAX_ATTACHMENT_BYTES) throw new HttpError(400, '첨부파일은 하나에 10MB까지 올릴 수 있어요.');
    out.push({ name: (f.name || 'screenshot').slice(0, 200), mime: f.type, bytes: Buffer.from(await f.arrayBuffer()) });
  }
  return out;
}

/** 파일을 저장하고 저장 이름을 돌려줍니다. 저장 이름은 날짜 폴더/임의 이름입니다. */
export async function saveFile(file: IncomingFile): Promise<string> {
  const now = new Date();
  const folder = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const stored = `${folder}/${randomUUID()}.${ALLOWED_ATTACHMENT_TYPES[file.mime]}`;
  await mkdir(/* turbopackIgnore: true */ path.join(uploadDir(), folder), { recursive: true });
  await writeFile(/* turbopackIgnore: true */ path.join(uploadDir(), stored), file.bytes, { flag: 'wx' });
  return stored;
}

function safePath(stored: string): string {
  if (!/^\d{6}\/[0-9a-f-]{36}\.(png|jpg|gif|webp)$/.test(stored)) throw new HttpError(404, '파일을 찾을 수 없어요.');
  return path.join(uploadDir(), stored);
}

export async function readStoredFile(stored: string): Promise<Buffer> {
  try {
    return await readFile(/* turbopackIgnore: true */ safePath(stored));
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(404, '파일을 찾을 수 없어요.');
  }
}

export async function removeStoredFile(stored: string): Promise<void> {
  await rm(/* turbopackIgnore: true */ safePath(stored), { force: true }).catch(() => {});
}
