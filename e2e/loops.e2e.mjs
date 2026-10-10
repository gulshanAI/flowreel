// End-to-end check for loops, in headless Google Chrome: a pulsing box swells and settles on its rhythm,
// a server pulses when flow dots reach it, the Loop section in Properties writes the code, drags and resizes
// mid-loop keep what the user did, and the MP4 exports.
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
name: Loops E2E
canvas:
  size: 9:16
  length: 8
items:
  - id: beat
    box: beat
    at: [540, 400]
    time: 0
    in: none
    out: none
    loop: pulse 1s
    every: 2s
    strength: 3
  - id: user
    box: user
    at: [540, 900]
    time: 0
    in: none
    out: none
  - id: server
    box: server
    at: [540, 1500]
    time: 0
    in: none
    out: none
    loop: pulse 0.4s
    on: arrivals
    strength: 3
  - arrow: user -> server
    flow: 1
    time: 0
    in: none
    out: none
  - id: src
    box: src
    size: [200, 100]
    at: [900, 250]
    time: 0
    in: none
    out: none
  - id: sink
    box: sink
    size: [200, 100]
    at: [900, 1000]
    time: 0
    in: none
    out: none
    loop: bounce 3s
    on: arrivals
    repeat: 1
    strength: 2
  - arrow: src -> sink
    flow: 1
    time: 0
    in: none
    out: none
  - id: throb
    box: throb
    size: [200, 100]
    at: [200, 1750]
    time: 0
    in: none
    out: none
    loop: pulse 1s
    every: 1s
    strength: 0.3
`;

// The card fill (#161618) against the canvas background (#0b0b0c).
const isCard = ([r, g, b]) => r >= 18 && g >= 18 && b >= 18;

const server = await createServer({ root, logLevel: 'error', server: { port: 5199, strictPort: true } });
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

  await page.goto('http://localhost:5199/');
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

  // 1. The beat box (right edge at x 720) swells past x 735 at the peak of a cycle, and settles between cycles.
  await scrub(0.5);
  assert.ok((await pixels(735, 395, 760, 405)).some(isCard), 'the pulsing box swells at the peak of a cycle');
  await page.screenshot({ path: join(outDir, 'loops-peak.png') });
  await scrub(1.5);
  assert.ok(!(await pixels(735, 395, 760, 405)).some(isCard), 'and is back to its size between cycles');

  // 2. The server pulses when dots reach it: swollen at some moments, at rest at others.
  let swollen = 0;
  let rest = 0;
  for (let i = 0; i < 40; i++) {
    await scrub(2 + i * 0.15);
    if ((await pixels(735, 1495, 760, 1505)).some(isCard)) swollen++;
    else rest++;
  }
  assert.ok(swollen > 0 && rest > 0, `the server reacts to arriving dots (swollen ${swollen}, at rest ${rest})`);

  // 3. Change the loop from the Properties panel.
  await row('beat').click();
  await page.getByRole('combobox', { name: /^Loop/ }).selectOption('shake');
  let code = await savedScene();
  const beat = () => code.split('- id: ').find((block) => block.startsWith('beat\n'));
  assert.match(beat(), /loop: shake/, 'the Loop type set in Properties is written to the code');
  assert.ok(!beat().includes('every:'), 'with the new type\'s default spacing');
  assert.match(beat(), /strength: 3/, 'keeping the strength');
  const repeat = page.getByLabel('Repeat', { exact: true });
  await repeat.fill('2');
  await repeat.press('Enter');
  code = await savedScene();
  assert.match(beat(), /repeat: 2/, 'Repeat is written to the code');

  const centerOf = (id) => {
    const block = code.split('- id: ').find((b) => b.startsWith(`${id}\n`));
    const match = /at: \[([\d.-]+), ([\d.-]+)\]/.exec(block);
    return [Number(match[1]), Number(match[2])];
  };
  const sizeOf = (id) => {
    const block = code.split('- id: ').find((b) => b.startsWith(`${id}\n`));
    const match = /size: \[([\d.]+), ([\d.]+)\]/.exec(block);
    return [Number(match[1]), Number(match[2])];
  };

  // 4. Drag the sink while paused mid-bounce (its first dot arrived at about 1.75 s; the bounce lasts 3 s):
  //    both axes of the drag are kept.
  await scrub(3.25);
  await page.mouse.move(...screen([900, 960]));
  await page.mouse.down();
  await page.mouse.move(...screen([1050, 1080]), { steps: 12 });
  await page.mouse.up();
  code = await savedScene();
  const [sx, sy] = centerOf('sink');
  assert.ok(Math.abs(sx - 1050) < 8 && Math.abs(sy - 1120) < 8, `a drag mid-bounce keeps both axes (sink at ${sx}, ${sy})`);

  // 5. Resize the pulsing throb box while the video plays: it gets wider, its left edge stays put.
  await scrub(1);
  await row('throb').click();
  await page.waitForTimeout(200);
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  await page.mouse.move(...screen([300, 1750]));
  await page.mouse.down();
  await page.mouse.move(...screen([300, 1750]).map((v, i) => (i === 0 ? v + 60 : v)), { steps: 10 });
  await page.mouse.up();
  await page.keyboard.press('Space');
  code = await savedScene();
  const [tw] = sizeOf('throb');
  const [tx] = centerOf('throb');
  assert.ok(tw > 300, `resizing during playback widens the box (width ${tw})`);
  assert.ok(Math.abs(tx - tw / 2 - 100) < 8, `and keeps its left edge (left ${tx - tw / 2})`);

  // 6. Export.
  await page.getByRole('button', { name: 'Export' }).click();
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), page.getByRole('button', { name: 'Start export' }).click()]);
  const videoPath = join(outDir, 'loops.mp4');
  await download.saveAs(videoPath);
  const probe = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,nb_read_frames', '-of', 'json', videoPath]).toString(),
  );
  assert.equal(probe.streams[0].codec_name, 'h264');
  assert.equal(Number(probe.streams[0].nb_read_frames), 240);
  assert.deepEqual(errors, []);
  console.log('E2E loops OK');
} finally {
  await browser.close();
  await server.close();
}
