// End-to-end check for smart arrows, in headless Google Chrome: connect two boxes by dragging from a hover
// dot, drop on empty canvas to create a connected box, double-click to label, move a box, export an MP4.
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
name: Arrows E2E
canvas:
  size: 9:16
  length: 6
items:
  - id: a
    box: A
    at: [300, 500]
  - id: b
    box: B
    at: [780, 1300]
  - id: wall
    box: wall
    size: [700, 120]
    at: [540, 900]
`;

const server = await createServer({ root, logLevel: 'error', server: { port: 5197, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  const savedScene = async () => {
    await page.waitForTimeout(600);
    return page.evaluate(() => localStorage.getItem('motion-poc:scene'));
  };

  await page.goto('http://localhost:5197/');
  await page.getByRole('tab', { name: 'Code' }).click();
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText(scene);
  await page.waitForTimeout(900);
  await page.getByRole('tab', { name: 'Properties' }).click();

  // Scrub to 3 s, where every box is on screen; map canvas points to the screen.
  const ruler = await page.locator('.tl-ruler').boundingBox();
  await page.mouse.click(ruler.x + ruler.width * 0.5, ruler.y + ruler.height / 2);
  const stage = await page.locator('.stage-wrap').boundingBox();
  const scale = Math.min((stage.width - 64) / 1080, (stage.height - 64) / 1920);
  const screen = ([x, y]) => [stage.x + (stage.width - 1080 * scale) / 2 + x * scale, stage.y + (stage.height - 1920 * scale) / 2 + y * scale];
  const drag = async (from, to) => {
    await page.mouse.move(...screen(from));
    await page.mouse.down();
    await page.mouse.move(...screen(to), { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(300);
  };

  // 1. Hover A, drag from its right dot onto B.
  await page.mouse.move(...screen([300, 500]));
  await page.waitForTimeout(150);
  await drag([480, 500], [780, 1300]);
  let code = await savedScene();
  assert.match(code, /arrow: a\.right -> b/, 'dragging from the right dot to b connects them');
  await page.screenshot({ path: join(outDir, 'arrows-connected.png') });

  // 2. Hover B, drag from its bottom dot to empty canvas: a connected copy appears there.
  await page.mouse.move(...screen([780, 1300]));
  await page.waitForTimeout(150);
  await drag([780, 1400], [780, 1650]);
  code = await savedScene();
  assert.match(code, /id: box1\n\s+box: ""/, 'a new box is created');
  assert.match(code, /arrow: b\.bottom -> box1/, 'and connected from b');

  // 3. Double-click the short vertical arrow between b and box1, and label it.
  await page.mouse.click(10, 10);
  await page.mouse.dblclick(...screen([780, 1475]));
  await page.locator('.label-editor').fill('cache miss');
  await page.keyboard.press('Enter');
  code = await savedScene();
  assert.match(code, /label: cache miss/, 'the label is saved');

  // 4. Select the first arrow and drag its end handle (just above B's top) onto the wall: it re-attaches.
  await page.getByText('arrow1', { exact: true }).first().click();
  await page.waitForTimeout(300);
  await drag([780, 1190], [540, 900]);
  code = await savedScene();
  assert.match(code, /arrow: a\.right -> wall/, 'dragging an end handle re-attaches that end');

  // 5. Move B: its arrow stays attached.
  await drag([700, 1300], [600, 1250]);
  code = await savedScene();
  assert.match(code, /arrow: b\.bottom -> box1/);
  assert.ok(!code.includes('at: [780, 1300]'), 'b moved');
  await page.screenshot({ path: join(outDir, 'arrows-moved.png') });

  // 6. Export.
  await page.getByRole('button', { name: 'Export' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 120_000 }),
    page.getByRole('button', { name: 'Start export' }).click(),
  ]);
  const videoPath = join(outDir, 'arrows.mp4');
  await download.saveAs(videoPath);
  const probe = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,nb_read_frames', '-of', 'json', videoPath]).toString(),
  );
  assert.equal(probe.streams[0].codec_name, 'h264');
  assert.equal(Number(probe.streams[0].nb_read_frames), 180);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', '4', '-i', videoPath, '-frames:v', '1', join(outDir, 'arrows-4s.png')]);
  assert.deepEqual(errors, []);
  console.log('E2E arrows OK');
} finally {
  await browser.close();
  await server.close();
}
