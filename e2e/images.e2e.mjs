// End-to-end check for images, in headless Google Chrome: upload, paste, drop (PNG, SVG, GIF), drawing at their own
// shape, a GIF changing frames with time, an image in a step, a missing picture, and the MP4.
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

// A 4x4 GIF, red then blue, 0.2 s a frame.
const gifPath = join(outDir, 'tiny.gif');
execFileSync('ffmpeg', [
  '-v', 'error', '-y',
  '-f', 'lavfi', '-i', 'color=c=red:s=4x4:d=0.2:r=5',
  '-f', 'lavfi', '-i', 'color=c=blue:s=4x4:d=0.2:r=5',
  '-filter_complex', '[0][1]concat=n=2:v=1,split[a][b];[a]palettegen=max_colors=4:reserve_transparent=0[p];[b][p]paletteuse',
  '-loop', '0', gifPath,
]);
const TINY_GIF = readFileSync(gifPath).toString('base64');
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="#ffd400"/></svg>';

const scene = `version: 1
name: Images E2E
canvas:
  size: 9:16
  length: 8
items:
  - id: halves
    image: halves.png
    at: [540, 400]
    size: [600, 300]
    time: 0
    in: none
  - id: gif
    image: tiny.gif
    at: [300, 1000]
    size: 200
    time: 0
    in: none
  - id: drop
    image: drop.svg
    at: [780, 1000]
    size: [300, 150]
    time: 0
    in: none
  - id: gone
    image: missing.png
    at: [540, 1500]
    size: [300, 200]
    time: 0
    in: none
  - id: later
    image: paste-1.png
    at: [540, 1300]
    size: 200
    in: none
steps:
  - say: First
    add: []
  - say: Second
    add: [later]
`;
const reddish = ([r, , b]) => r > 180 && b < 80;
const bluish = ([r, , b]) => b > 180 && r < 80;
const yellowish = ([r, g, b]) => r > 200 && g > 180 && b < 80;
const greenish = ([r, g]) => g > 180 && r < 100;
// The 2 px frame is thin at editor zoom, so its anti-aliased pixels are dimmer than the stroke colour (#8a8a90).
const grey = ([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b) < 20 && r >= 55 && r <= 160;
const fraction = (list, test) => list.filter(test).length / list.length;

const server = await createServer({ root, logLevel: 'error', server: { port: 5205, strictPort: true } });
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

  await page.goto('http://localhost:5205/');

  const makePng = (w, h, parts) =>
    page.evaluate(
      ([w, h, parts]) => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const g = c.getContext('2d');
        for (const [color, x, width] of parts) {
          g.fillStyle = color;
          g.fillRect(x, 0, width, h);
        }
        return c.toDataURL('image/png').split(',')[1];
      },
      [w, h, parts],
    );
  const redBlue = await makePng(400, 200, [['#ff0000', 0, 200], ['#0000ff', 200, 200]]);
  const green = await makePng(64, 64, [['#00ff00', 0, 64]]);

  // Upload.
  await page.getByRole('tab', { name: 'Images' }).click();
  await page.locator('.library input[type=file]').setInputFiles({ name: 'halves.png', mimeType: 'image/png', buffer: Buffer.from(redBlue, 'base64') });
  await page.waitForTimeout(1000);
  let code = await savedScene();
  assert.ok(code.includes('image: halves.png') && code.includes('size: [600, 300]'), code);

  // Paste.
  await page.evaluate((b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], 'image.png', { type: 'image/png' }));
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
  }, green);
  await page.waitForTimeout(800);
  code = await savedScene();
  assert.ok(code.includes('image: paste-1.png'), code);

  // Drop.
  const wrap = await page.locator('.stage-wrap').boundingBox();
  await page.evaluate(
    ([svg, gif, x, y]) => {
      const bytes = Uint8Array.from(atob(gif), (c) => c.charCodeAt(0));
      const dt = new DataTransfer();
      dt.items.add(new File([svg], 'drop.svg', { type: 'image/svg+xml' }));
      dt.items.add(new File([bytes], 'tiny.gif', { type: 'image/gif' }));
      document.querySelector('.stage-wrap').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: x, clientY: y }));
    },
    [SVG, TINY_GIF, wrap.x + wrap.width / 2, wrap.y + wrap.height / 2],
  );
  await page.waitForTimeout(1000);
  code = await savedScene();
  assert.ok(code.includes('image: drop.svg') && code.includes('image: tiny.gif'), code);

  // The known scene.
  await page.getByRole('tab', { name: 'Code' }).click();
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText(scene);
  await page.waitForTimeout(900);
  await page.getByRole('tab', { name: 'Properties' }).click();
  await page.waitForTimeout(500);

  const ruler = await page.locator('.tl-ruler').boundingBox();
  const scrub = async (seconds) => {
    await page.mouse.click(ruler.x + (ruler.width * seconds) / 8, ruler.y + ruler.height / 2);
    await page.waitForTimeout(400);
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

  // Drawing at t = 0.1.
  await scrub(0.1);
  await page.screenshot({ path: join(outDir, 'images-1.png') });
  assert.ok(fraction(await pixels(370, 380, 410, 420), reddish) > 0.9, 'the PNG left half is red');
  assert.ok(fraction(await pixels(670, 380, 710, 420), bluish) > 0.9, 'the PNG right half is blue');
  assert.ok(fraction(await pixels(280, 980, 320, 1020), reddish) > 0.9, 'the GIF starts red');
  assert.ok(fraction(await pixels(760, 980, 800, 1020), yellowish) > 0.9, 'the SVG is yellow');
  // The frame is 300x200 at [540, 1500], so its top edge is y = 1400. Take the 1 px row (a canvas pixel at editor zoom
  // is about 3.4 units) that holds the line, and check the line is dashed: partly grey, partly dark gaps.
  let strip = [];
  let best = -1;
  for (let y = 1394; y <= 1406; y += 1.5) {
    const row = await pixels(400, y, 680, y + 1.5);
    if (fraction(row, grey) > best) {
      best = fraction(row, grey);
      strip = row;
    }
  }
  assert.ok(fraction(strip, grey) >= 0.2, 'the missing picture frame has grey dashes');
  assert.ok(fraction(strip, ([r, g, b]) => r + g + b < 60) >= 0.2, 'with dark gaps between them, so it is dashed');
  assert.ok(fraction(await pixels(400, 1560, 430, 1590), ([r, g, b]) => r + g + b < 60) > 0.9, 'the frame is empty inside, not filled');

  // GIF frames.
  await scrub(0.3);
  assert.ok(fraction(await pixels(280, 980, 320, 1020), bluish) > 0.9, 'the GIF is blue at 0.3 s');

  // Step.
  await scrub(1);
  assert.ok(!(await pixels(500, 1260, 580, 1340)).some(greenish), 'the pasted picture is not there in step 1');
  await scrub(4.5);
  assert.ok(fraction(await pixels(500, 1260, 580, 1340), greenish) > 0.9, 'the pasted picture is green in step 2');
  await page.screenshot({ path: join(outDir, 'images-2.png') });

  // Export.
  await page.getByRole('button', { name: 'Export' }).click();
  assert.ok((await page.locator('text=Left out, not on this device').first().textContent()).includes('missing.png'), 'the dialog lists missing.png');
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 180_000 }), page.getByRole('button', { name: 'Start export' }).click()]);
  const videoPath = join(outDir, 'images.mp4');
  await download.saveAs(videoPath);
  const probe = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,nb_read_frames', '-of', 'json', videoPath]).toString(),
  );
  assert.equal(probe.streams[0].codec_name, 'h264');
  assert.equal(Number(probe.streams[0].nb_read_frames), 240);
  const frameAt = (seconds, x, y, w, h) => {
    const crop = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(seconds), '-i', videoPath, '-frames:v', '1', '-vf', `crop=${w}:${h}:${x}:${y}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
    const out = [];
    for (let i = 0; i < crop.length; i += 3) out.push([crop[i], crop[i + 1], crop[i + 2]]);
    return out;
  };
  assert.ok(fraction(frameAt(0.1, 370, 380, 40, 40), reddish) > 0.9, 'MP4: PNG left half red');
  assert.ok(fraction(frameAt(0.1, 670, 380, 40, 40), bluish) > 0.9, 'MP4: PNG right half blue');
  assert.ok(fraction(frameAt(0.1, 280, 980, 40, 40), reddish) > 0.9, 'MP4: GIF red at 0.1 s');
  assert.ok(fraction(frameAt(0.3, 280, 980, 40, 40), bluish) > 0.9, 'MP4: GIF blue at 0.3 s');
  assert.ok(fraction(frameAt(0.1, 760, 980, 40, 40), yellowish) > 0.9, 'MP4: SVG yellow at 0.1 s');
  assert.ok(fraction(frameAt(4.5, 500, 1260, 80, 80), greenish) > 0.9, 'MP4: pasted green square at 4.5 s');
  assert.deepEqual(errors, []);
  console.log('E2E images OK');
} finally {
  await browser.close();
  await server.close();
}
