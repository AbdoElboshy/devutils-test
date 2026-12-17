import { readFile, writeFile, rename, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

export const isSiteTheme = value => value === 'aurora';

export async function readSiteTheme(file) {
  if (!file) return 'aurora';
  try {
    const value = JSON.parse(await readFile(file, 'utf8'));
    if (value.theme === 'original') return 'aurora'; // Legacy setting, no file mutation.
    if (!isSiteTheme(value.theme)) throw new Error('Invalid theme setting');
    return value.theme;
  } catch (error) {
    if (error.code === 'ENOENT') return 'aurora';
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
