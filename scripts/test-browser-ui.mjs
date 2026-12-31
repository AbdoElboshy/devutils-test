import { chromium as playwright } from 'playwright-core';
import assert from 'node:assert/strict';
import axe from 'axe-core';
// Isolated local browser smoke: all API replies below are synthetic fixtures.
// No production access or real accounts. Start Vite locally before running.
const base = process.env.DEVUTILS_UI_BASE_URL ?? 'http://127.0.0.1:5173';
const url = new URL(base);
if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.protocol !== 'http:') throw new Error('Browser smoke only permits an isolated local HTTP server.');
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
if (!executablePath) throw new Error('Set PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH to a local Chromium/Chrome executable.');
const browser = await playwright.launch({ executablePath, args: process.env.UI_BROWSER_NO_SANDBOX === '1' ? ['--no-sandbox'] : [], headless: true });
const now='2026-01-01T00:00:00Z';
const user={id:'test-user',email:'test@example.invalid',displayName:'Test User',emailVerified:true,planId:'team',createdAt:now};
const users=Array.from({length:5},(_,i)=>({id:'user-'+i,email:`user${i}@example.invalid`,createdAt:now,lastSignInAt:null,bannedUntil:null,suspended:false,role:null,planId:'free'}));
const results=[];
for (const scheme of ['light', 'dark']) for (const viewport of [{width:320,height:720},{width:375,height:812},{width:768,height:1024},{width:1440,height:900}]) {
 const context=await browser.newContext({ viewport, colorScheme:scheme });
 await context.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if (u.origin!==base) return route.abort();
  if(u.pathname==='/runtime-config.js') return route.fulfill({contentType:'application/javascript',body:'window.__DEVUTILS_CONFIG__={authMode:"server",accountsEnabled:true};'});
  if(!u.pathname.startsWith('/api/')) return route.continue();
  let body=[];
  if(u.pathname==='/api/auth/me') body={user};
  else if(u.pathname==='/api/admin/me') body={role:'super_admin',userId:user.id,email:user.email};
  else if(u.pathname==='/api/admin/registry') body={tools:[],categories:[],baseToolIds:[],visibilityOptions:['published','draft','archived']};
  else if(u.pathname==='/api/admin/users') body={users,total:5,authTotal:5,page:1,pageSize:25};
  else if(u.pathname==='/api/account/profile') body={user_id:user.id,display_name:user.displayName,timezone:'UTC',locale:'en',theme:'dark',preferences:{}};
  else if(u.pathname==='/api/account/usage') body={tool_runs:0,workflow_runs:0,api_requests:0,integration_calls:0,period_start:now};
  else if(u.pathname==='/api/account/teams') body={teams:[{id:'team-a',name:'Platform Engineering',role:'owner',memberCount:3,created_at:now},{id:'team-b',name:'Operations',role:'member',memberCount:2,created_at:now}]};
  else if(u.pathname==='/api/account/invitations' || u.pathname.endsWith('/invitations')) body={invitations:[]};
  else if(u.pathname.startsWith('/api/account/teams/') && u.pathname.endsWith('/members')) body={members:[]};
  else if(u.pathname.startsWith('/api/account/teams/') && u.pathname.endsWith('/workflows')) body={workflows:[]};
  else if(u.pathname.startsWith('/api/account/teams/') && u.pathname.endsWith('/collections')) body={collections:[]};
  else if(u.pathname==='/api/account/collections') body=[{id:'test-collection',name:'Example collection',description:'',created_at:now,updated_at:now}];
  else if(u.pathname==='/api/account/collections/test-collection/items') body=[{target_id:'json',kind:'tool',created_at:now}];
  else if(u.pathname==='/api/registry') body={};
  return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
 });
 const page=await context.newPage();
 const errors=[]; page.on('pageerror',e=>errors.push(e.message));
 for (const path of ['/','/tools','/admin/users','/account/collections','/account/teams','/workflows','/json','/login','/signup','/forgot-password']) {
  await page.goto(base+path,{waitUntil:'domcontentloaded'}); await page.waitForTimeout(750);
  const metrics=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,width:document.documentElement.clientWidth,title:document.title,h1:document.querySelector('h1')?.textContent}));
  results.push({viewport:viewport.width,path,...metrics,overflow:metrics.scroll>metrics.width+1});
  if (path === '/login') { assert.equal(await page.getByLabel('Email').count(), 1); assert.equal(await page.getByLabel('Password', { exact: true }).count(), 1); }
  if (path === '/signup') assert.equal(await page.getByLabel('Confirm password').count(), 1);
  if (path === '/admin/users') await page.getByText('user0@example.invalid').waitFor();
  if (path === '/account/collections') await page.getByText('Example collection').waitFor();
  if (process.env.UI_AXE === '1' && [320,1440].includes(viewport.width) && ['/', '/admin/users', '/account/collections', '/account/teams', '/json'].includes(path)) {
    await page.addScriptTag({ content: axe.source });
    const audit = await page.evaluate(async () => await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa'] } }));
    assert.deepEqual(audit.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.map(n => ({target:n.target, summary:n.failureSummary})) })), [], `Accessibility violations: ${scheme} ${viewport.width}px ${path}`);
  }
  assert.ok(!metrics.overflow, `${path} causes page-wide overflow at ${viewport.width}px`);
  if (path === '/admin/users') {
    await page.getByText('user0@example.invalid').waitFor();
    const action = page.getByRole('button', { name: 'Suspend' }).first();
    const bounds = await action.boundingBox();
    if (viewport.width < 768) assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= viewport.width, 'Mobile user actions must be visible without horizontal scrolling');
    await action.click();
    assert.equal(await page.getByRole('dialog', { name: 'Confirm administrative action' }).count(), 1);
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('dialog', { name: 'Confirm administrative action' }).count(), 0);
    if (process.env.UI_BROWSER_SCREENSHOTS === '1') await page.screenshot({path:`.cache/users-${viewport.width}.png`,fullPage:true});
  }
  if (path === '/account/teams') {
    const teamCard = page.getByRole('button', { name: /Platform Engineering.*Open workspace/ });
    await teamCard.waitFor();
    assert.equal(await page.getByRole('heading', { name: 'Shared collections' }).count(), 0);
    if (process.env.UI_BROWSER_SCREENSHOTS === '1') await page.screenshot({path:`.cache/teams-${scheme}-${viewport.width}.png`,fullPage:true});
    await teamCard.click();
    await page.getByRole('heading', { name: 'Platform Engineering' }).waitFor();
    assert.equal(await page.getByRole('heading', { name: 'Shared workflows' }).count(), 1);
    assert.equal(await page.getByRole('heading', { name: 'Shared collections' }).count(), 1);
    const detailWidth = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: document.documentElement.clientWidth }));
    assert.ok(detailWidth.scroll <= detailWidth.width + 1, `Team detail overflows at ${viewport.width}px`);
    if (process.env.UI_AXE === '1' && [320,1440].includes(viewport.width)) {
      await page.addScriptTag({ content: axe.source });
      const audit = await page.evaluate(async () => await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa'] } }));
      assert.deepEqual(audit.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => ({target:n.target, summary:n.failureSummary})) })), [], `Team detail accessibility: ${scheme} ${viewport.width}px`);
    }
    if (process.env.UI_BROWSER_SCREENSHOTS === '1') await page.screenshot({path:`.cache/team-detail-${scheme}-${viewport.width}.png`,fullPage:true});
    await page.getByRole('button', { name: 'All teams' }).click();
    assert.equal(await teamCard.evaluate(el => document.activeElement === el), true, 'Returning to the overview restores card focus');
  }
  if (path === '/account/collections') {
    await page.getByText('Example collection').waitFor();
    if (process.env.UI_BROWSER_SCREENSHOTS === '1') await page.screenshot({path:`.cache/collections-${viewport.width}.png`,fullPage:true});
  }
 }
 await page.goto(base+'/',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(500);
 const search=page.getByRole('button',{name:'Search',exact:true});
 if(await search.isVisible()) await search.click(); else await page.getByRole('button',{name:/Search tools/}).first().click();
 const input=page.getByRole('combobox',{name:'Search tools, workflows, categories and errors'});
 assert.equal(await input.evaluate(el=>document.activeElement===el),true,'Search input focus');
 await page.keyboard.press('Escape');
 assert.equal(await page.getByRole('dialog',{name:'Search DevUtils'}).count(),0,'Search closes on Escape');
 if (viewport.width>=640) {
   const account=page.getByRole('button',{name:/^Account menu/}); await account.click(); assert.equal(await account.getAttribute('aria-expanded'),'true');
   await page.locator('h1').first().click(); assert.equal(await account.getAttribute('aria-expanded'),'false');
 }
 assert.deepEqual(errors, [], `Unexpected browser errors at ${viewport.width}px`);
 console.log(`Browser checks passed: ${scheme} at ${viewport.width}px`);
 await context.close();
}
console.log(`Checked ${results.length} route/viewport combinations with synthetic data.`);
await browser.close();
