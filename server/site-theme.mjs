import { readFile, writeFile, rename, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

export const isSiteTheme = value => value === 'original' || value === 'aurora';

export async function readSiteTheme(file) {
  if (!file) return 'original';
  try {
    const value = JSON.parse(await readFile(file, 'utf8'));
    if (!isSiteTheme(value.theme)) throw new Error('Invalid theme setting');
    return value.theme;
  } catch (error) {
    if (error.code === 'ENOENT') return 'original';
    throw error;
  }
}

export async function writeSiteTheme(file, theme) {
  if (!file || !isSiteTheme(theme)) throw new Error('Invalid theme or storage');
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, JSON.stringify({ theme }) + '\n', { mode: 0o600, flag: 'wx' });
    await rename(temp, file);
  } finally {
    await unlink(temp).catch(() => {});
  }
}
