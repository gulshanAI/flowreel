// End-to-end check for phones and tablets, in headless Google Chrome emulating an iPhone 13 (touch) and a 1024 px tablet:
// the layout fits, and adding, selecting, dragging, connecting, zooming, trimming, code and export all work by touch.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from 'playwright';
import { createServer } from 'vite';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'e2e', 'output');
mkdirSync(outDir, { recursive: true });

const RECT = [360, 200];
const CIRCLE = [220, 220];
// Touch connect dots sit this many screen pixels outside the middle of a side (TOUCH_SIZES.dotOffset in EditorStage).
const TOUCH_DOT_OFFSET = 24;

const server = await createServer({ root, logLevel: 'error', server: { port: 5202, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const context = await browser.newContext({ ...devices['iPhone 13'], acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));

  // Touches go through the browser's input pipeline, like real fingers: touch events, pointer events, touch-action.
  const cdp = await context.newCDPSession(page);
  const touches = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const lerp = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  const swipe = async (from, to, steps = 12) => {
    await touches('touchStart', [from]);
    for (let i = 1; i <= steps; i++) await touches('touchMove', [lerp(from, to, i / steps)]);
    await touches('touchEnd', []);
    await page.waitForTimeout(300);
  };
  const tap = async (point) => {
    await touches('touchStart', [point]);
    await touches('touchEnd', []);
    await page.waitForTimeout(300);
  };
  const pinch = async ([cx, cy], fromGap, toGap, steps = 12) => {
    const at = (gap) => [
      [cx - gap / 2, cy],
      [cx + gap / 2, cy],
    ];
    await touches('touchStart', at(fromGap));
    for (let i = 1; i <= steps; i++) await touches('touchMove', at(fromGap + ((toGap - fromGap) * i) / steps));
    await touches('touchEnd', []);
    await page.waitForTimeout(300);
  };
  // The canvas at the fit view, measured again whenever the sheet opens or closes.
  const fit = async () => {
    await page.waitForTimeout(300); // the stage resizes and redraws after the sheet opens or closes
    const stage = await page.locator('.stage-wrap').boundingBox();
    const scale = Math.min((stage.width - 64) / 1080, (stage.height - 64) / 1920);
    const screen = ([x, y]) => [stage.x + (stage.width - 1080 * scale) / 2 + x * scale, stage.y + (stage.height - 1920 * scale) / 2 + y * scale];
    return { scale, screen };
  };
  const project = async () => {
    await page.waitForTimeout(600);
    return JSON.parse(await page.evaluate(() => localStorage.getItem('motion-poc:project')));
  };
  const scene = async () => {
    await page.waitForTimeout(600);
    return page.evaluate(() => localStorage.getItem('motion-poc:scene'));
  };
  const centre = (item) => [item.x + item.width / 2, item.y + item.height / 2];
  const tab = (name) => page.locator('.tabbar').getByRole('button', { name, exact: true });

  await page.goto('http://localhost:5202/');
  await page.waitForTimeout(800);

  // 1. Nothing runs off the screen, and the canvas has room.
  const width = page.viewportSize().width;
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal scroll');
  for (const box of await Promise.all((await page.locator('.topbar button').all()).map((b) => b.boundingBox()))) {
    assert.ok(box.x >= 0 && box.x + box.width <= width, `top bar button on screen (${box.x}…${box.x + box.width})`);
  }
  const stageBox = await page.locator('.stage-wrap').boundingBox();
  assert.ok(stageBox.width >= 300 && stageBox.height >= 300, `the canvas has room (${stageBox.width}×${stageBox.height})`);
  await page.getByRole('button', { name: 'More' }).tap();
  assert.ok(await page.getByRole('menuitem', { name: 'Download skill' }).isVisible(), 'the ⋯ menu has Download skill');
  assert.ok(await page.getByRole('menuitem', { name: 'New project' }).isVisible(), 'and New project');
  await page.getByRole('button', { name: 'More' }).tap();
  await page.screenshot({ path: join(outDir, 'mobile-start.png') });

  // 2. Add a rectangle from the Add sheet: it lands in the middle and the sheet closes.
  await tab('Add').tap();
  await page.getByRole('button', { name: 'Rectangle' }).tap();
  assert.equal(await page.locator('.sheet').count(), 0, 'adding closes the sheet');
  let rect = (await project()).items[0];
  assert.equal(rect.type, 'rect');
  assert.deepEqual(centre(rect), [540, 960]);

  // 3. A tap on empty canvas deselects; a tap on the rectangle selects it, and the Edit sheet shows it.
  let view = await fit();
  await tap(view.screen([150, 150]));
  await tab('Edit').tap();
  assert.equal(await page.locator('.section-head h4', { hasText: /^Canvas$/ }).count(), 1, 'nothing selected: the Canvas section shows');
  await tab('Edit').tap();
  view = await fit();
  await tap(view.screen(centre(rect)));
  await tab('Edit').tap();
  assert.equal(await page.locator('.props-head .name-input').inputValue(), rect.name, 'the tapped rectangle is selected');
  await page.screenshot({ path: join(outDir, 'mobile-edit.png') });
  await tab('Edit').tap();

  // 4. One finger drags it.
  view = await fit();
  await swipe(view.screen(centre(rect)), view.screen([540, 1460]));
  rect = (await project()).items[0];
  assert.ok(Math.abs(centre(rect)[1] - 1460) <= 8, `the drag moved it down (centre y ${centre(rect)[1]})`);

  // 5. Add a circle (selected, so its connect dots show) and drag from its bottom dot onto the rectangle.
  await tab('Add').tap();
  await page.getByRole('button', { name: 'Circle' }).tap();
  view = await fit();
  const bottomDot = [540, 960 + CIRCLE[1] / 2 + TOUCH_DOT_OFFSET / view.scale];
  await swipe(view.screen(bottomDot), view.screen(centre(rect)));
  assert.match(await scene(), /arrow: \S+\.bottom -> \S+/, 'dragging from the dot connects the circle to the rectangle');
  await page.screenshot({ path: join(outDir, 'mobile-connected.png') });

  // 6. Two fingers zoom in around the rectangle (which stays put), a drag then moves it a third as far, and Fit resets.
  view = await fit();
  const before = (await project()).items.find((item) => item.id === rect.id);
  const rectOnScreen = view.screen(centre(before));
  await pinch(rectOnScreen, 60, 180);
  let after = (await project()).items.find((item) => item.id === rect.id);
  assert.deepEqual([after.x, after.y], [before.x, before.y], 'the pinch leaves the rectangle where it was');
  assert.ok(await page.getByRole('button', { name: 'Fit canvas' }).isVisible(), 'Fit shows when zoomed in');
  await page.screenshot({ path: join(outDir, 'mobile-zoomed.png') });
  await swipe(rectOnScreen, [rectOnScreen[0] + 60, rectOnScreen[1]]);
  after = (await project()).items.find((item) => item.id === rect.id);
  const expected = 60 / (view.scale * 3);
  assert.ok(Math.abs(after.x - before.x - expected) <= 6, `at 3× a 60 px drag moves ${expected.toFixed(1)} (moved ${after.x - before.x})`);
  await page.getByRole('button', { name: 'Fit canvas' }).tap();
  assert.equal(await page.getByRole('button', { name: 'Fit canvas' }).count(), 0, 'Fit returns to the fit view');

  // 7. Trim the rectangle's bar in the Timeline sheet by dragging its right edge.
  await tab('Timeline').tap();
  await page.waitForTimeout(300); // bars get their width once the tracks are measured
  const label = await page.locator('.tl-label').first().boundingBox();
  await swipe([label.x + 80, label.y + label.height / 2], [label.x + 10, label.y + label.height / 2]);
  assert.equal(await page.locator('.tl-body').evaluate((el) => el.scrollLeft), 0, "a sideways swipe doesn't scroll the timeline");
  const bar = page.locator('.tl-bar').filter({ has: page.locator('.tl-bar-label', { hasText: new RegExp(`^${rect.name}$`) }) });
  const edge = await bar.locator('.tl-edge.right').boundingBox();
  const edgeAt = [edge.x + edge.width / 2, edge.y + edge.height / 2];
  await swipe(edgeAt, [edgeAt[0] - 40, edgeAt[1]]);
  await page.screenshot({ path: join(outDir, 'mobile-timeline.png') });
  after = (await project()).items.find((item) => item.id === rect.id);
  assert.ok(after.end < rect.end - 0.5, `the bar's end moved earlier (${rect.end} → ${after.end})`);
  await tab('Timeline').tap();

  // 8. The Code sheet shows the scene.
  await tab('Code').tap();
  assert.ok(await page.locator('.cm-content').isVisible(), 'the code editor shows');
  await tab('Code').tap();

  // 9. The Export dialog fits the screen.
  await page.getByRole('button', { name: 'Export' }).tap();
  const dialog = await page.locator('.dialog').boundingBox();
  assert.ok(dialog.x >= 15 && dialog.x + dialog.width <= width - 15, `the dialog fits (${dialog.x}…${dialog.x + dialog.width})`);
  await page.screenshot({ path: join(outDir, 'mobile-export.png') });
  await page.getByRole('button', { name: 'Close' }).tap();

  assert.deepEqual(errors, [], 'no page errors');

  // 10. A 1024 px tablet gets the compact three-column editor, top bar included.
  const tablet = await (await browser.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true })).newPage();
  await tablet.goto('http://localhost:5202/');
  await tablet.waitForTimeout(800);
  const bar1024 = await tablet.evaluate(() => {
    const top = document.querySelector('.topbar');
    return { scroll: top.scrollWidth, client: top.clientWidth, stage: document.querySelector('.stage-wrap').getBoundingClientRect().width };
  });
  assert.ok(bar1024.scroll <= bar1024.client, 'the compact top bar fits');
  assert.ok(bar1024.stage > 300, `the compact canvas has room (${bar1024.stage})`);
  await tablet.screenshot({ path: join(outDir, 'mobile-tablet.png') });

  console.log('E2E mobile OK');
} finally {
  await browser.close();
  await server.close();
}
