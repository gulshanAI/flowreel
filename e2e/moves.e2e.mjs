// End-to-end check for moves, in headless Google Chrome: a packet travels along an arrow and rests at its end, a box
// slides away and its arrow follows, dragging at the playhead writes a move into the code, and the MP4 shows the packet
// on the arrow mid-move.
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
name: Moves E2E
canvas:
  size: 9:16
  length: 6
items:
  - id: a
    box: a
    size: [240, 160]
    at: [300, 500]
    time: 0
    in: none
    out: none
  - id: b
    box: b
    size: [240, 160]
    at: [780, 500]
    time: 0
    in: none
    out: none
  - id: link
    arrow: a.right -> b.left
    route: straight
    time: 0
    in: none
    out: none
  - id: c
    box: c
    size: [240, 160]
    at: [300, 1200]
    time: 0
    in: none
    out: none
    moves:
      - time: 3 - 4
        to: [780, 1400]
        fill: "#1d4ed8"
  - id: down
    arrow: a.bottom -> c.top
    time: 0
    in: none
    out: none
  - id: packet
    icon: mail
    size: 80
    color: "#ef4444"
    thickness: 3
    at: [420, 500]
    time: 0
    in: none
    out: none
    moves:
      - time: 1 - 2
        along: link
`;
const reddish = ([r, g, b]) => r > 150 && r > g + 60 && r > b + 60;
const bluish = ([r, , b]) => b > 150 && b > r + 60;
const brightness = (pixels) => pixels.reduce((sum, [r, g, b]) => sum + r + g + b, 0) / pixels.length;

const server = await createServer({ root, logLevel: 'error', server: { port: 5203, strictPort: true } });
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

  await page.goto('http://localhost:5203/');
  await page.getByRole('tab', { name: 'Code' }).click();
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText(scene);
  await page.waitForTimeout(900);
  await page.getByRole('tab', { name: 'Properties' }).click();

  const ruler = await page.locator('.tl-ruler').boundingBox();
  const scrub = async (seconds) => {
    await page.mouse.click(ruler.x + (ruler.width * seconds) / 6, ruler.y + ruler.height / 2);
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
  let code = '';
  const block = (id) => code.split('- id: ').find((b) => b.startsWith(`${id}\n`));

  // 1. Mid-move: the packet is at the arrow's midpoint.
  await scrub(1.5);
  assert.ok((await pixels(510, 470, 570, 530)).some(reddish), 'the packet is on the arrow mid-move');
  await page.screenshot({ path: join(outDir, 'moves-mid.png') });

  // 2. Resting at the end of the arrow.
  await scrub(2.5);
  assert.ok((await pixels(630, 470, 690, 530)).some(reddish), 'the packet rests at the arrow end');
  assert.ok(!(await pixels(510, 470, 570, 530)).some(reddish), 'and has left the midpoint');

  // 3. The arrow follows the box.
  await scrub(2);
  assert.ok(brightness(await pixels(290, 1100, 310, 1115)) > 40, 'the arrow reaches the old top of c');
  await scrub(5);
  assert.ok((await pixels(760, 1380, 800, 1420)).some(bluish), 'c is at its new place and blue');
  assert.ok(brightness(await pixels(770, 1300, 790, 1315)) > 40, 'the arrow reaches the new top of c');
  assert.ok(brightness(await pixels(290, 1100, 310, 1115)) < 40, 'nothing is left at the old place');
  await page.screenshot({ path: join(outDir, 'moves-follow.png') });

  // 4. Dragging at the playhead writes a move.
  await scrub(5.5);
  const [fx, fy] = screen([780, 1400]);
  const [tx, ty] = screen([780, 1600]);
  await page.mouse.move(fx, fy);
  await page.mouse.down();
  await page.mouse.move(tx, ty, { steps: 10 });
  await page.mouse.up();
  code = await savedScene();
  const m = /- time: 4\.9 - 5\.5\n\s+to: \[([\d.]+), ([\d.]+)\]/.exec(block('c'));
  assert.ok(m && Math.abs(m[1] - 780) < 4 && Math.abs(m[2] - 1600) < 4, block('c'));
  await page.keyboard.press('ControlOrMeta+z');
  code = await savedScene();
  assert.ok(!block('c').includes('4.9 - 5.5'), 'undo removes the dragged move');

  // 5. Export.
  await page.getByRole('button', { name: 'Export' }).click();
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), page.getByRole('button', { name: 'Start export' }).click()]);
  const videoPath = join(outDir, 'moves.mp4');
  await download.saveAs(videoPath);
  const probe = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,nb_read_frames', '-of', 'json', videoPath]).toString(),
  );
  assert.equal(probe.streams[0].codec_name, 'h264');
  assert.equal(Number(probe.streams[0].nb_read_frames), 180);
  const crop = execFileSync('ffmpeg', ['-v', 'error', '-ss', '1.5', '-i', videoPath, '-frames:v', '1', '-vf', 'crop=60:60:510:470', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  const frame = [];
  for (let i = 0; i < crop.length; i += 3) frame.push([crop[i], crop[i + 1], crop[i + 2]]);
  assert.ok(frame.some(reddish), 'the exported frame at 1.5 s shows the packet on the arrow');
  assert.deepEqual(errors, []);
  console.log('E2E moves OK');
} finally {
  await browser.close();
  await server.close();
}
