import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const base = (process.argv[2] || process.env.VISUAL_BASE_URL || '').replace(/\/$/, '');
assert.ok(base, 'Pass a local or Pages preview URL');
const config = JSON.parse(readFileSync('tests/visual-baselines.json', 'utf8'));
const output = path.resolve(process.env.VISUAL_OUTPUT_DIR || 'artifacts/visual');
mkdirSync(output, { recursive: true });

const browser = await chromium.launch({ headless: true });
const report = {base, schemaVersion:config.schemaVersion, viewports:{}, status:'PASS'};

async function layout(page, label) {
  const result = await page.evaluate(() => ({
    viewportWidth: innerWidth,
    viewportHeight: innerHeight,
    documentWidth: document.documentElement.scrollWidth,
    bodyWidth: document.body.scrollWidth,
    documentHeight: document.documentElement.scrollHeight,
  }));
  const overflow = Math.max(result.documentWidth, result.bodyWidth) - result.viewportWidth;
  assert.ok(overflow <= config.thresholds.maxHorizontalOverflowPx, `${label}: horizontal overflow ${overflow}px`);
  return result;
}

async function capture(page, viewport, screen) {
  const metrics = await layout(page, `${viewport}/${screen}`);
  await page.screenshot({
    path:path.join(output, `${viewport}-${screen}.png`),
    fullPage:true,
    animations:'disabled',
  });
  return metrics;
}

async function openTab(page, label) {
  const bottom = page.getByRole('navigation', {name:'Navigasi bawah'});
  if (await bottom.isVisible()) {
    await bottom.getByRole('button', {name:label}).click();
    return;
  }
  const primary = page.getByRole('navigation', {name:'Navigasi utama'});
  if (!(await primary.isVisible())) await page.getByRole('button', {name:'Buka menu'}).click();
  await primary.getByRole('button', {name:label}).click();
}

async function openParent(page) {
  const parentLink = page.locator('.parent-link');
  if (!(await parentLink.isVisible())) await page.getByRole('button', {name:'Buka menu'}).click();
  await parentLink.click();
  await page.locator('.parent-page').waitFor({state:'visible'});
}

async function assertModalFits(page, selector, label) {
  const box = await page.locator(selector).boundingBox();
  assert.ok(box, `${label}: modal is not visible`);
  const viewport = await page.evaluate(() => ({width:innerWidth,height:innerHeight}));
  const overflow = Math.max(0, -box.x, -box.y, box.x + box.width - viewport.width, box.y + box.height - viewport.height);
  assert.ok(overflow <= config.thresholds.maxModalOutsideViewportPx, `${label}: modal extends ${overflow}px outside viewport`);
  return box;
}

for (const [name, vp] of Object.entries(config.viewports)) {
  const context = await browser.newContext({
    viewport:{width:vp.width,height:vp.height},
    isMobile:vp.mobile,
    hasTouch:vp.mobile,
    deviceScaleFactor:1,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  await page.goto(base, {waitUntil:'networkidle'});
  await page.locator('.landing-shell').waitFor({state:'visible'});

  const mascot = await page.locator('.landing-mascot .mascot').boundingBox();
  assert.ok(mascot && mascot.width >= config.thresholds.minPikoWidthPx, `${name}: Piko illustration missing or too small`);
  const landing = await capture(page, name, 'landing');
  const ctaHeight = await page.getByRole('button',{name:/Mulai petualangan/i}).evaluate((el)=>el.getBoundingClientRect().height);
  assert.ok(ctaHeight >= config.thresholds.minPrimaryActionHeightPx, `${name}: primary CTA smaller than 44px`);

  await page.getByRole('button',{name:/Mulai petualangan/i}).click();
  await page.locator('.app-shell').waitFor({state:'visible'});
  const home = await capture(page,name,'home');
  const pages = {};

  for (const [tab, file] of [['Baca','read'],['Tulis','write'],['Latihan seru','games'],['Cerita','stories']]) {
    await openTab(page, tab);
    pages[file] = await capture(page,name,file);
    if (file === 'write') await page.locator('.writing-studio canvas').first().waitFor({state:'visible'});
    if (file === 'games') {
      await page.locator('.game-card').first().click();
      pages.gameModal = await assertModalFits(page,'.game-modal',`${name}/game-modal`);
      await page.screenshot({path:path.join(output,`${name}-game-modal.png`),fullPage:true,animations:'disabled'});
      await page.getByRole('button',{name:'Tutup permainan'}).click();
    }
    if (file === 'stories') {
      await page.locator('.story-card').first().click();
      pages.storyModal = await assertModalFits(page,'.story-modal',`${name}/story-modal`);
      await page.screenshot({path:path.join(output,`${name}-story-modal.png`),fullPage:true,animations:'disabled'});
      await page.getByRole('button',{name:'Tutup cerita'}).click();
    }
  }

  await openParent(page);
  const parent = await capture(page,name,'parent');
  await page.locator('.parent-page').getByRole('button',{name:/Masuk \/ Daftar/i}).click();
  const auth = await assertModalFits(page,'.auth-modal',`${name}/auth-modal`);
  await page.screenshot({path:path.join(output,`${name}-auth-modal.png`),fullPage:true,animations:'disabled'});

  const entry = {landing,home,pages,parent,auth};
  if (process.env.BALIS_TEST_ADMIN_EMAIL && process.env.BALIS_TEST_ADMIN_PASSWORD) {
    const modal = page.locator('.auth-modal');
    await modal.getByRole('button',{name:'Masuk',exact:true}).click();
    await modal.locator('input[autocomplete="email"]').fill(process.env.BALIS_TEST_ADMIN_EMAIL);
    await modal.locator('input[autocomplete="current-password"]').fill(process.env.BALIS_TEST_ADMIN_PASSWORD);
    await modal.getByRole('button',{name:'Masuk ke BALIS'}).click();
    await page.locator('.admin-cms-grid').waitFor({state:'visible'});
    entry.admin = await capture(page,name,'admin');
  }
  report.viewports[name] = entry;
  await context.close();
}
await browser.close();
writeFileSync(path.join(output,'visual-report.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
