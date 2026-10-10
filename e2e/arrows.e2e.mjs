// End-to-end check for smart arrows, in headless Google Chrome: connect two boxes by dragging from a hover
// dot (also of a selected box), drop on empty canvas to create a connected box, double-click to label, re-attach
// and refuse ends, move boxes (the arrow follows during the drag), export an MP4.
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
  // Where an item's connection dot is drawn: DOT_OFFSET screen px outside the middle of a side.
  const DOT_OFFSET = 14;
  const dot = ([x, y], [w, h], side) => {
    const out = DOT_OFFSET / scale;
    return { top: [x, y - h / 2 - out], bottom: [x, y + h / 2 + out], left: [x - w / 2 - out, y], right: [x + w / 2 + out, y] }[side];
  };
  const BOX = [360, 200];
  // Brightest pixel in a small vertical band around a canvas point (lines are light, the canvas is near black).
  const brightness = ([x, y]) =>
    page.evaluate(([sx, sy]) => {
      const canvas = document.querySelector('.stage-wrap canvas');
      const rect = canvas.getBoundingClientRect();
      const k = canvas.width / rect.width;
      const data = canvas.getContext('2d').getImageData(Math.round((sx - rect.left) * k), Math.round((sy - rect.top - 4) * k), 1, Math.round(8 * k)).data;
      let max = 0;
      for (let i = 0; i < data.length; i += 4) max = Math.max(max, (data[i] + data[i + 1] + data[i + 2]) / 3);
      return max;
    }, screen([x, y]));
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
  await drag(dot([300, 500], BOX, 'right'), [780, 1300]);
  let code = await savedScene();
  assert.match(code, /arrow: a\.right -> b/, 'dragging from the right dot to b connects them');
  await page.screenshot({ path: join(outDir, 'arrows-connected.png') });

  // 2. Hover B, drag from its bottom dot to empty canvas: a connected copy appears there.
  await page.mouse.move(...screen([780, 1300]));
  await page.waitForTimeout(150);
  await drag(dot([780, 1300], BOX, 'bottom'), [780, 1650]);
  code = await savedScene();
  assert.match(code, /id: box1\n\s+box: ""/, 'a new box is created');
  assert.match(code, /arrow: b\.bottom -> box1/, 'and connected from b');

  // 2b. box1 is selected now: dragging from its dot still connects (it must not grab the resize handle under it).
  await page.mouse.move(...screen([780, 1650]));
  await page.waitForTimeout(150);
  await drag(dot([780, 1650], BOX, 'left'), [540, 900]);
  code = await savedScene();
  assert.match(code, /arrow: box1\.left -> wall/, 'dragging from a dot of the selected box connects it');
  assert.ok(!code.split('- id: ').find((block) => block.startsWith('box1\n')).includes('size:'), 'and does not resize it');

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

  // 6. Dropping arrow1's end (on the wall's top) onto its own start item, a, is refused.
  await page.getByText('arrow1', { exact: true }).first().click();
  await page.waitForTimeout(300);
  await drag([540, 830], [300, 500]);
  code = await savedScene();
  assert.match(code, /arrow: a\.right -> wall/, 'an arrow cannot end on the item it starts from');

  // 7. While A is being dragged (not yet released), its arrow already leaves from A's new spot.
  await page.mouse.move(...screen([300, 560]));
  await page.mouse.down();
  await page.mouse.move(...screen([100, 560]), { steps: 12 });
  await page.waitForTimeout(100);
  const during = await brightness([400, 500]);
  await page.screenshot({ path: join(outDir, 'arrows-mid-drag.png') });
  await page.mouse.up();
  assert.ok(during > 120, `the arrow follows A during the drag (brightness ${during})`);
  code = await savedScene();
  assert.match(code, /id: a\n\s+box: A\n\s+at: \[(9\d|10\d)(\.\d+)?, 500\]/, 'A moved (to about x 100; screen pixels round it)');

  // 8. Export.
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
