// End-to-end check for flowing arrows and meters, in headless Google Chrome: dots travel along a flowing
// arrow, a warning meter fills green → red, Flow and Steps are set from the Properties panel, and the MP4
// shows the dots.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'e2e', 'output');
mkdirSync(outDir, { recursive: true });

const scene = `version: 1
name: Flow E2E
canvas:
  size: 9:16
  length: 8
items:
  - id: user
    box: user
    at: [540, 300]
    time: 0
    in: none
  - id: server
    box: server
    at: [540, 1300]
    time: 0
    in: none
  - id: req
    arrow: user -> server
    flow: 10
    time: 0
    in: none
  - id: ram
    meter: RAM
    at: [540, 1650]
    level: 0% -> 100%
    warn: true
    time: 0
    in: none
    out: none
`;

const isAmber = ([r, g, b]) => r > 200 && g > 120 && g < 200 && b < 90;
const isGreen = ([r, g, b]) => g > 150 && r < 120 && b < 140;
const isRed = ([r, g, b]) => r > 200 && g < 110 && b < 110;

const server = await createServer({ root, logLevel: 'error', server: { port: 5198, strictPort: true } });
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

  await page.goto('http://localhost:5198/');
  await page.getByRole('tab', { name: 'Code' }).click();
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText(scene);
  await page.waitForTimeout(900);
  await page.getByRole('tab', { name: 'Properties' }).click();

  const ruler = await page.locator('.tl-ruler').boundingBox();
  const scrub = async (seconds) => {
    await page.mouse.click(ruler.x + (ruler.width * seconds) / 8, ruler.y + ruler.height / 2);
    await page.waitForTimeout(150);
  };
  const stage = await page.locator('.stage-wrap').boundingBox();
  const scale = Math.min((stage.width - 64) / 1080, (stage.height - 64) / 1920);
  const screen = ([x, y]) => [stage.x + (stage.width - 1080 * scale) / 2 + x * scale, stage.y + (stage.height - 1920 * scale) / 2 + y * scale];
  // Pixels in a canvas rectangle [x0, y0, x1, y1], as [r, g, b] triples.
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

  // 1. Dots travel along the arrow (between the boxes, x ≈ 540).
  let amber = 0;
  for (const t of [2, 3, 4, 5]) {
    await scrub(t);
    amber += (await pixels(520, 420, 560, 1180)).filter(isAmber).length;
  }
  assert.ok(amber > 0, 'amber flow dots appear along the arrow');

  // 2. The meter fills green early and red late (warning colours).
  await scrub(3);
  assert.ok((await pixels(270, 1660, 330, 1690)).some(isGreen), 'the meter starts green');
  await scrub(7.8);
  assert.ok((await pixels(270, 1660, 330, 1690)).some(isRed), 'and ends red');
  await page.screenshot({ path: join(outDir, 'flow-meter.png') });

  // 3. Raise the flow from the Properties panel.
  const row = (name) => page.locator('.tl-labels').getByText(name, { exact: true });
  await row('req').click();
  const flowField = page.getByLabel('Flow', { exact: true });
  await flowField.fill('20');
  await flowField.press('Enter');
  let code = await savedScene();
  assert.match(code, /flow: 20/, 'Flow in Properties writes the code');

  // 4. Switch the meter to steps from the Properties panel.
  await row('ram').click();
  await page.getByRole('combobox', { name: /^Level/ }).selectOption('steps');
  const steps = page.getByLabel('Steps', { exact: true });
  await steps.fill('1s 30%, 4s 95%');
  await steps.press('Enter');
  code = await savedScene();
  assert.match(code, /level: \[?"?1s 30%"?, "?4s 95%"?\]?/, 'Steps typed in Properties are written as the level');
  await steps.fill('later');
  await steps.press('Enter');
  assert.ok(await page.getByText('use a level like').isVisible(), 'a bad step list shows the message');
  code = await savedScene();
  assert.match(code, /4s 95%/, 'and keeps the old level');

  // 5. Export: the frames show the dots too.
  await page.getByRole('button', { name: 'Export' }).click();
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), page.getByRole('button', { name: 'Start export' }).click()]);
  const videoPath = join(outDir, 'flow.mp4');
  await download.saveAs(videoPath);
  const probe = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,nb_read_frames', '-of', 'json', videoPath]).toString(),
  );
  assert.equal(probe.streams[0].codec_name, 'h264');
  assert.equal(Number(probe.streams[0].nb_read_frames), 240);
  let videoAmber = 0;
  for (const t of ['3', '4', '5']) {
    const raw = join(outDir, `flow-${t}.rgb`);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', t, '-i', videoPath, '-frames:v', '1', '-vf', 'crop=60:760:510:420', '-f', 'rawvideo', '-pix_fmt', 'rgb24', raw]);
    const bytes = readFileSync(raw);
    for (let i = 0; i < bytes.length; i += 3) if (isAmber([bytes[i], bytes[i + 1], bytes[i + 2]])) videoAmber++;
  }
  assert.ok(videoAmber > 0, 'the exported video shows the flow dots');
  assert.deepEqual(errors, []);
  console.log('E2E flow OK');
} finally {
  await browser.close();
  await server.close();
}
