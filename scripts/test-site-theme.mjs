import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { isSiteTheme, readSiteTheme, writeSiteTheme } from '../server/site-theme.mjs';

const dir = await mkdtemp(path.join(os.tmpdir(), 'devutils-theme-'));
try {
  const staging = path.join(dir, 'staging.json');
  const production = path.join(dir, 'production.json');
  assert.equal(await readSiteTheme(''), 'aurora');
  assert.equal(await readSiteTheme(staging), 'aurora');
  assert.equal(isSiteTheme('aurora'), true);
  assert.equal(isSiteTheme('other'), false);
  await assert.rejects(writeSiteTheme(staging, 'other'));
  await writeSiteTheme(staging, 'aurora');
  assert.equal(await readSiteTheme(staging), 'aurora');
  assert.equal(await readSiteTheme(production), 'aurora');
  await assert.rejects(writeSiteTheme(staging, 'original'));
  await writeFile(staging, JSON.stringify({ theme: 'original' }));
  assert.equal(await readSiteTheme(staging), 'aurora');
  assert.deepEqual(JSON.parse(await readFile(staging, 'utf8')), { theme: 'original' });
  await writeFile(staging, '{invalid');
  await assert.rejects(readSiteTheme(staging));
  await assert.rejects(writeSiteTheme(path.join(dir, 'missing', 'file'), 'aurora'));
  console.log('Site theme storage checks passed.');
} finally { await rm(dir, { recursive: true, force: true }); }

// Execute the actual synchronous first-paint bootstrap with different preferences.
const bootstrap = await readFile(new URL('../public/theme-init.js', import.meta.url), 'utf8');
for (const [stored, systemDark, expected] of [
  ['"dark"', false, true], ['"light"', true, false],
  ['"system"', true, true], [null, false, false], ['invalid', true, true],
]) {
  let dark = null;
  const context = {
    localStorage: { getItem: () => stored },
    window: { matchMedia: () => ({ matches: systemDark }) },
    document: { documentElement: { classList: { toggle: (_, value) => { dark = value; } } } },
  };
  vm.runInNewContext(bootstrap, context);
  assert.equal(dark, expected);
}
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
assert.match(html, /<html lang="en" data-site-theme="aurora">/);
assert.match(html, /<script src="\/theme-init.js"><\/script>/);
console.log('First-paint theme checks passed.');
