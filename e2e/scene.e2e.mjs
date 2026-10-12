// End-to-end check for scene code, in headless Google Chrome: paste an example into the Code tab,
// drag an item on the canvas and check the code keeps its comment, show a typo hint, export an MP4.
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
const example = readFileSync(join(root, 'examples', 'index-lookup.scene.yaml'), 'utf8');

const server = await createServer({ root, logLevel: 'error', server: { port: 5198, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));

  const replaceCode = async (text) => {
    await page.locator('.cm-content').click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText(text);
    await page.waitForTimeout(900);
  };
  const savedScene = async () => {
    await page.waitForTimeout(600);
    return page.evaluate(() => localStorage.getItem('motion-poc:scene'));
  };

  await page.goto('http://localhost:5198/');
  await page.getByRole('tab', { name: 'Code' }).click();
  await replaceCode(example);
  assert.equal(await page.locator('.tl-row:not(.tl-sound-row)').count(), 5, 'one timeline row per item in the example');
  assert.match(await page.locator('.code-status').textContent(), /In sync/);

  // Scrub to 7 s (everything on screen), then drag the "users" box 100 px down.
  const ruler = await page.locator('.tl-ruler').boundingBox();
  await page.mouse.click(ruler.x + ruler.width * (7 / 8), ruler.y + ruler.height / 2);
  const stage = await page.locator('.stage-wrap').boundingBox();
  const scale = Math.min((stage.width - 64) / 1080, (stage.height - 64) / 1920);
  const users = [stage.x + (stage.width - 1080 * scale) / 2 + 320 * scale, stage.y + (stage.height - 1920 * scale) / 2 + 960 * scale];
  await page.mouse.move(users[0], users[1]);
  await page.mouse.down();
  await page.mouse.move(users[0], users[1] + 100, { steps: 8 });
  await page.mouse.up();
  const afterDrag = await savedScene();
  assert.ok(afterDrag.includes('# How an index speeds up a lookup'), 'the comment is kept');
  assert.ok(!afterDrag.includes('at: [320, 960]'), 'users moved');
  assert.ok(!afterDrag.includes('rightOf: users'), 'db is pinned where it was');
  await page.screenshot({ path: join(outDir, 'scene-code.png') });

  // A typo shows a hint and leaves the canvas alone.
  await replaceCode(example.replace('icon: database', 'icon: databse'));
  assert.match(await page.locator('.code-problems').textContent(), /did you mean "database"/);
  assert.equal(await page.locator('.tl-row:not(.tl-sound-row)').count(), 5);
  await page.screenshot({ path: join(outDir, 'scene-code-problem.png') });
  await replaceCode(example);

  await page.getByRole('button', { name: 'Export' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 120_000 }),
    page.getByRole('button', { name: 'Start export' }).click(),
  ]);
  const videoPath = join(outDir, 'scene.mp4');
  await download.saveAs(videoPath);
  const probe = JSON.parse(
    execFileSync('ffprobe', [
      '-v', 'error', '-count_frames', '-select_streams', 'v:0',
      '-show_entries', 'stream=codec_name,width,height,nb_read_frames:format=duration',
      '-of', 'json', videoPath,
    ]).toString(),
  );
  assert.equal(probe.streams[0].codec_name, 'h264');
  assert.equal(Number(probe.streams[0].nb_read_frames), 240);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', '7', '-i', videoPath, '-frames:v', '1', join(outDir, 'scene-7s.png')]);
  assert.deepEqual(errors, []);
  console.log('E2E scene code OK:', JSON.stringify({ ...probe.streams[0], duration: probe.format.duration }));
} finally {
  await browser.close();
  await server.close();
}
