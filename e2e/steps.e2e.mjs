// End-to-end check for steps, in headless Google Chrome: captions, items appearing and leaving, gliding, joining arrows,
// editing a step by dragging, the Steps lane, and the MP4.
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
name: Steps E2E
canvas:
  size: 9:16
  length: 9
items:
  - id: a
    box: a
    size: [240, 160]
    at: [300, 600]
    in: none
    out: none
  - id: b
    box: b
    size: [240, 160]
    at: [780, 600]
    fill: "#1d4ed8"
    in: none
    out: none
  - id: link
    arrow: a.right -> b.left
    route: straight
    in: none
    out: none
steps:
  - say: First caption
    add: [a]
  - say: Second caption
    add: [b]
    move:
      a: [300, 1200]
  - say: Third caption
    remove: [b]
`;
const bluish = ([r, , b]) => b > 150 && b > r + 60;
const brightness = (pixels) => pixels.reduce((sum, [r, g, b]) => sum + r + g + b, 0) / pixels.length;

const server = await createServer({ root, logLevel: 'error', server: { port: 5204, strictPort: true } });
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

  await page.goto('http://localhost:5204/');
  await page.getByRole('tab', { name: 'Code' }).click();
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText(scene);
  await page.waitForTimeout(900);
  await page.getByRole('tab', { name: 'Properties' }).click();

  const ruler = await page.locator('.tl-ruler').boundingBox();
  const scrub = async (seconds) => {
    await page.mouse.click(ruler.x + (ruler.width * seconds) / 9, ruler.y + ruler.height / 2);
    await page.waitForTimeout(150);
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
  const diff = (p, q) => p.reduce((sum, [r, g, b], i) => sum + Math.abs(r - q[i][0]) + Math.abs(g - q[i][1]) + Math.abs(b - q[i][2]), 0) / p.length;

  // 1. Step 1.
  await scrub(1.5);
  const captionOne = await pixels(340, 1690, 740, 1750);
  const aOne = brightness(await pixels(280, 1180, 320, 1220));
  assert.ok(captionOne.some(([r, g, b]) => r > 180 && g > 180 && b > 180), 'the first caption is drawn');
  assert.ok(!(await pixels(760, 580, 800, 620)).some(bluish), 'b is not there in step 1');
  assert.ok(brightness(await pixels(530, 595, 550, 605)) < 40, 'no arrow in step 1');
  await page.screenshot({ path: join(outDir, 'steps-1.png') });

  // 2. Step 2.
  await scrub(4.5);
  assert.ok((await pixels(760, 580, 800, 620)).some(bluish), 'b is blue in step 2');
  assert.ok(brightness(await pixels(280, 1180, 320, 1220)) > aOne, 'a has moved down');
  assert.ok(brightness(await pixels(290, 590, 310, 610)) < 40, 'a left its old place');
  assert.ok(brightness(await pixels(525, 885, 555, 915)) > 40, 'the arrow joins the moved a to b');
  const captionTwo = await pixels(340, 1690, 740, 1750);
  await page.screenshot({ path: join(outDir, 'steps-2.png') });

  // 3. Step 3.
  await scrub(7.5);
  assert.ok(!(await pixels(760, 580, 800, 620)).some(bluish), 'b is gone in step 3');
  assert.ok(brightness(await pixels(525, 885, 555, 915)) < 40, 'and so is the arrow');

  // 4. Captions differ.
  assert.ok(diff(captionOne, captionTwo) > 3, 'the captions differ between steps');

  // 5. Drag in step 3.
  const [fx, fy] = screen([300, 1200]);
  const [tx, ty] = screen([500, 1200]);
  await page.mouse.move(fx, fy);
  await page.mouse.down();
  await page.mouse.move(tx, ty, { steps: 10 });
  await page.mouse.up();
  let code = await savedScene();
  const third = code.split('- say: Third caption')[1] ?? '';
  const m = /move:\s*\n\s+a: \[([\d.]+),/.exec(third);
  assert.ok(m && Math.abs(m[1] - 500) < 4, code);
  await page.keyboard.press('ControlOrMeta+z');
  code = await savedScene();
  assert.ok(!/a: \[[\d.]+, [\d.]+\]/.test((code.split('- say: Third caption')[1] ?? '')), 'undo removes the dragged move');

  // 6. Steps lane.
  await page.locator('.tl-step').nth(2).click();
  await page.waitForTimeout(200);
  assert.ok((await page.locator('.tl-time').first().textContent()).includes('00:06.80'), 'the Steps lane jumps to the settled time');

  // 7. Export.
  await page.getByRole('button', { name: 'Export' }).click();
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 180_000 }), page.getByRole('button', { name: 'Start export' }).click()]);
  const videoPath = join(outDir, 'steps.mp4');
  await download.saveAs(videoPath);
  const probe = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,nb_read_frames', '-of', 'json', videoPath]).toString(),
  );
  assert.equal(probe.streams[0].codec_name, 'h264');
  assert.equal(Number(probe.streams[0].nb_read_frames), 270);
  const crop = execFileSync('ffmpeg', ['-v', 'error', '-ss', '4.5', '-i', videoPath, '-frames:v', '1', '-vf', 'crop=40:40:760:580', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  const frame = [];
  for (let i = 0; i < crop.length; i += 3) frame.push([crop[i], crop[i + 1], crop[i + 2]]);
  assert.ok(frame.some(bluish), 'the exported frame at 4.5 s shows b');
  assert.deepEqual(errors, []);
  console.log('E2E steps OK');
} finally {
  await browser.close();
  await server.close();
}
