import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { isSiteTheme, readSiteTheme, writeSiteTheme } from '../server/site-theme.mjs';

const dir = await mkdtemp(path.join(os.tmpdir(), 'devutils-theme-'));
try {
  const staging = path.join(dir, 'staging.json');
  const production = path.join(dir, 'production.json');
  assert.equal(await readSiteTheme(''), 'original');
  assert.equal(await readSiteTheme(staging), 'original');
  assert.equal(isSiteTheme('aurora'), true);
  assert.equal(isSiteTheme('other'), false);
  await assert.rejects(writeSiteTheme(staging, 'other'));
  await writeSiteTheme(staging, 'aurora');
  assert.equal(await readSiteTheme(staging), 'aurora');
  assert.equal(await readSiteTheme(production), 'original');
  await writeSiteTheme(staging, 'original');
  assert.deepEqual(JSON.parse(await readFile(staging, 'utf8')), { theme: 'original' });
  await writeFile(staging, '{invalid');
  await assert.rejects(readSiteTheme(staging));
  await assert.rejects(writeSiteTheme(path.join(dir, 'missing', 'file'), 'aurora'));
  console.log('Site theme storage checks passed.');
} finally { await rm(dir, { recursive: true, force: true }); }
