/** 在独立的临时浏览器上下文中验证生产构建，仅读写测试站点的模拟数据。 */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const channel = process.env.BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : 'chrome');
const server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0 } });
const url = 'http://127.0.0.1:' + server.httpServer.address().port;
let browser;
try {
  browser = await chromium.launch({ channel, headless: true });
  for (const fallback of [false, true]) {
    const context = await browser.newContext({
      timezoneId: 'America/New_York', locale: 'en-US', reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.clock.setFixedTime(new Date('2026-01-01T17:00:00Z'));
    await page.addInitScript(forceFallback => {
      if (forceFallback) Object.defineProperty(globalThis, 'Temporal', { value: undefined });
      if (localStorage.getItem('aevum.events.v1')) return;
      localStorage.setItem('aevum.events.v1', JSON.stringify([
        { id: 'a', name: 'First', date: '2026-01-02' },
        { id: 'b', name: 'Second', date: '2026-01-10', tags: ['preset_tagWork'] },
        { id: 'c', name: 'Ranges', date: '2026-02-01', ranges: [
          { start: '2026-02-01', end: '2026-02-02' }, { start: '2026-03-01' },
        ] },
      ]));
    }, fallback);
    await page.goto(url);
    const cards = page.locator('event-card');
    await cards.nth(2).waitFor();
    assert.equal(await cards.first().locator('.value').innerText(), '1');
    const second = await cards.nth(1).elementHandle();
    await page.locator('.fchip').nth(2).click();
    assert.equal(await cards.count(), 1);
    assert.equal(await cards.first().evaluate((el, original) => el === original, second), true);
    assert.equal(await cards.first().locator('.value').innerText(), '9');
    const display = cards.first().locator('time-display');
    await display.evaluate(async el => {
      el.event = { ...el.event, date: '2026-01-05' };
      await el.updateComplete;
    });
    assert.equal(await display.locator('.value').innerText(), '4');
    await display.evaluate(async el => {
      el.event = { ...el.event, date: '2026-01-02', granularity: 'dhms' };
      await el.updateComplete;
    });
    assert.deepEqual(await display.locator('.value').allInnerTexts(), ['0', '12', '0', '0']);

    // 首次安装时激活不代表接管当前页面。先在线导航一次，确认已由SW控制。
    await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated');
    const controlled = await page.goto(url + '/index.html');
    assert.ok(controlled?.fromServiceWorker(), 'Expected a controlled navigation before going offline');
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await cards.nth(2).waitFor();

    // 断网后验证导航响应来源，再首次打开编辑页，覆盖兼容包和路由分块。
    await context.setOffline(true);
    const offline = await page.goto(url + '/');
    assert.ok(offline?.ok() && offline.fromServiceWorker(), 'Expected offline navigation from the service worker');
    await cards.nth(2).waitFor();
    await page.locator('md-fab').click();
    await page.locator('.date-field').click();
    const picker = page.locator('dialog[open] date-calendar');
    const focus = picker.locator('.day[tabindex="0"]');
    await focus.waitFor();
    const initial = await focus.getAttribute('data-iso');
    await focus.press('ArrowRight');
    assert.notEqual(await focus.getAttribute('data-iso'), initial);
    const title = picker.locator('.title-label');
    const before = await title.innerText();
    const box = await picker.locator('.viewport').boundingBox();
    assert.ok(box);
    await page.mouse.move(box.x + box.width * 0.8, box.y + 20);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.2, box.y + 20, { steps: 5 });
    await page.mouse.up();
    await picker.locator('.title-label').filter({ hasNotText: before }).waitFor();
    assert.equal(await focus.count(), 1);
    // 即使存档整体损坏，也不能在空首页上继续写入、覆盖原文。
    await page.evaluate(() => localStorage.setItem('aevum.events.v1', '[{'));
    await page.goto(url + '/index.html');
    await page.locator('#boot-skeleton-retry').waitFor();
    assert.equal(await page.locator('home-page').count(), 0);
    assert.equal(await page.evaluate(() => localStorage.getItem('aevum.events.v1')), '[{');
    assert.deepEqual(errors, []);
    await context.close();
    console.log('Browser checks passed (' + (fallback ? 'forced polyfill' : 'default runtime') + ')');
  }
} finally {
  await browser?.close();
  const closed = once(server.httpServer, 'close');
  server.httpServer.close();
  await closed;
}
