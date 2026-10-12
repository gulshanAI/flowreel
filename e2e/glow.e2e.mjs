// End-to-end check for glows, in headless Google Chrome: a box glows in its own colour inside its window
// and not outside it, a spotlight dims the other items but not the caption it follows, the Glow section in
// Properties writes the code, the timeline shows the glow, and the MP4 exports.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'e2e', 'output');
mkdirSync(outDir, { recursive: true });

const scene = `version: 1
name: Glow E2E
canvas:
  size: 9:16
  length: 8
items:
  - id: api
    box: api
    at: [540, 500]
    time: 0
    in: none
    out: none
    glow: [2s - 4s, cap]
    glowColor: "#38bdf8"
    glowStrength: 1.5
  - id: other
    box: other
    at: [540, 1000]
    time: 0
    in: none
    out: none
  - id: db
    box: db
    at: [540, 1400]
    time: 0
    in: none
    out: none
    glow: cap
    glowColor: "#ef4444"
    focus: true
  - id: cap
    text: step two
    at: [540, 1700]
    time: 5 - 7
    in: none
    out: none
`;

const bluish = ([r, , b]) => b > 120 && b > r + 60;
const reddish = ([r, , b]) => r > 120 && r > b + 60;
const amber = ([r, g, b]) => r > 120 && g > 60 && r > b + 60;
const brightness = (pixels) => pixels.reduce((sum, [r, g, b]) => sum + r + g + b, 0) / pixels.length;

const server = await createServer({ root, logLevel: 'error', server: { port: 5201, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await (await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } })).newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  const savedScene = async () => {
    await page.waitForTimeout(600);
    return page.evaluate(() => localStorage.getItem('motion-poc:scene'));
  };

  await page.goto('http://localhost:5201/');
  await page.getByRole('tab', { name: 'Code' }).click();
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText(scene);
  await page.waitForTimeout(900);
  await page.getByRole('tab', { name: 'Properties' }).click();

  const ruler = await page.locator('.tl-ruler').boundingBox();
  const scrub = async (seconds) => {
    await page.mouse.click(ruler.x + (ruler.width * seconds) / 8, ruler.y + ruler.height / 2);
    await page.waitForTimeout(120);
  };
  const stage = await page.locator('.stage-wrap').boundingBox();
  const scale = Math.min((stage.width - 64) / 1080, (stage.height - 64) / 1920);
  const screen = ([x, y]) => [stage.x + (stage.width - 1080 * scale) / 2 + x * scale, stage.y + (stage.height - 1920 * scale) / 2 + y * scale];
  const pixels = (x0, y0, x1, y1) =>
    page.evaluate(
      ([a, b]) => {
        const canvas = document.querySelector('.stage-wrap canvas');
        const rect = canvas.getBoundingClientRect();
        const k = canvas.width / rect.width;
        const data = canvas
          .getContext('2d')
          .getImageData(Math.round((a[0] - rect.left) * k), Math.round((a[1] - rect.top) * k), Math.max(1, Math.round((b[0] - a[0]) * k)), Math.max(1, Math.round((b[1] - a[1]) * k))).data;
        const out = [];
        for (let i = 0; i < data.length; i += 4) out.push([data[i], data[i + 1], data[i + 2]]);
        return out;
      },
      [screen([x0, y0]), screen([x1, y1])],
    );
  const row = (name) => page.locator('.tl-labels').getByText(name, { exact: true });

  // 1. The api box (right edge at x 720) has a blue halo just outside it inside its window, and none outside it.
  await scrub(1);
  assert.ok(!(await pixels(725, 480, 745, 520)).some(bluish), 'no glow before the window');
  await scrub(3);
  assert.ok((await pixels(725, 480, 745, 520)).some(bluish), 'a blue halo around the box inside its window');
  await page.screenshot({ path: join(outDir, 'glow-on.png') });
  await scrub(4.6);
  assert.ok(!(await pixels(725, 480, 745, 520)).some(bluish), 'gone after the window');

  // 2. While the caption is on screen, db glows red and the spotlight dims the other box but not the caption.
  const otherBefore = brightness(await pixels(400, 950, 680, 1050));
  const capBefore = brightness(await pixels(440, 1680, 640, 1720));
  await scrub(6);
  assert.ok((await pixels(725, 1380, 745, 1420)).some(reddish), 'db glows red while the caption is on screen');
  const otherDuring = brightness(await pixels(400, 950, 680, 1050));
  assert.ok(otherDuring < otherBefore * 0.7, `the spotlight dims the other box (${otherBefore.toFixed(1)} → ${otherDuring.toFixed(1)})`);
  assert.ok(brightness(await pixels(440, 1680, 640, 1720)) > capBefore + 10, 'the caption it follows stays bright');
  assert.ok(!(await pixels(420, 440, 660, 470)).some(bluish), "a glowing box dimmed by another item's spotlight doesn't fill with its glow colour");
  await page.screenshot({ path: join(outDir, 'glow-spotlight.png') });

  // 3. Properties: Add a glow to `other`, lit at the playhead (it starts one fade earlier), then turn on its spotlight;
  //    the timeline shows the window.
  await scrub(1);
  await row('other').click();
  const glowSection = page.locator('section.section', { has: page.locator('h4', { hasText: /^Glow$/ }) });
  await glowSection.getByRole('button', { name: 'Add' }).click();
  let code = await savedScene();
  const block = (id) => code.split('- id: ').find((b) => b.startsWith(`${id}\n`));
  assert.match(block('other'), /glow: 0.7s - 2.7s/, 'Add writes a 2 s window that is fully lit at the playhead');
  assert.ok((await pixels(725, 980, 745, 1020)).some(amber), 'and the glow shows at the playhead right away');
  await glowSection.getByLabel('Spotlight (dim everything else)').check();
  code = await savedScene();
  assert.match(block('other'), /focus: true/, 'Spotlight writes focus: true');
  assert.ok((await page.locator('.tl-bar-glow').count()) >= 3, 'the timeline shows each glow window');
  await page.screenshot({ path: join(outDir, 'glow-properties.png') });

  // 4. Export.
  await page.getByRole('button', { name: 'Export' }).click();
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), page.getByRole('button', { name: 'Start export' }).click()]);
  const videoPath = join(outDir, 'glow.mp4');
  await download.saveAs(videoPath);
  const probe = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,nb_read_frames', '-of', 'json', videoPath]).toString(),
  );
  assert.equal(probe.streams[0].codec_name, 'h264');
  assert.equal(Number(probe.streams[0].nb_read_frames), 240);
  assert.deepEqual(errors, []);
  console.log('E2E glow OK');
} finally {
  await browser.close();
  await server.close();
}
