// End-to-end check: loads a sample project into the real editor (Google Chrome, headless), scrubs the
// timeline, exports through the UI, and verifies the MP4 with ffprobe. Run: npm run test:e2e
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

const anim = (type, duration = 0.5, easing = 'easeOut') => ({ type, duration, easing });
const style = (overrides = {}) => ({ fill: 'transparent', stroke: '#f4f4f5', strokeWidth: 4, cornerRadius: 0, ...overrides });
const text = (content, overrides = {}) => ({
  content,
  fontSize: 72,
  fontWeight: 600,
  color: '#f4f4f5',
  align: 'center',
  pill: { enabled: false, color: '#2e2e33', padding: 16 },
  ...overrides,
});
const base = { rotation: 0, opacity: 1, end: 3, animOut: anim('fade') };

const project = {
  name: 'E2E Sample',
  width: 1080,
  height: 1920,
  background: '#0b0b0c',
  duration: 3,
  items: [
    { ...base, id: 't1', type: 'text', name: 'Title', x: 140, y: 300, width: 800, height: 87, style: style(), text: text('Relational means'), start: 0, animIn: anim('slideUp') },
    { ...base, id: 't2', type: 'text', name: 'SQL', x: 440, y: 420, width: 200, height: 107, style: style(), text: text('SQL', { pill: { enabled: true, color: '#2e2e33', padding: 20 } }), start: 0.4, animIn: anim('typewriter', 0.6, 'linear') },
    { ...base, id: 'r1', type: 'rect', name: 'users', x: 140, y: 800, width: 360, height: 200, style: style({ fill: '#161618', stroke: '#2c2c31', strokeWidth: 2, cornerRadius: 16 }), text: text('users', { fontSize: 40, fontWeight: 500 }), start: 0.8, animIn: anim('pop', 0.5, 'back') },
    { ...base, id: 'a1', type: 'arrow', name: 'arrow', x: 530, y: 888, width: 220, height: 24, style: style(), start: 1.2, animIn: anim('draw', 0.6) },
    { ...base, id: 'i1', type: 'icon', name: 'database', x: 790, y: 820, width: 160, height: 160, style: style({ strokeWidth: 1.5 }), icon: { name: 'database' }, start: 1.6, animIn: anim('pop', 0.5, 'back') },
  ],
};

const server = await createServer({ root, logLevel: 'error', server: { port: 5199, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await context.addInitScript((saved) => localStorage.setItem('motion-poc:project', JSON.stringify(saved)), project);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));

  await page.goto('http://localhost:5199/');
  await page.locator('.tl-row').first().waitFor();

  // Scrub to 2.5 s (all items at rest) and screenshot the editor.
  const ruler = await page.locator('.tl-ruler').boundingBox();
  await page.mouse.click(ruler.x + ruler.width * (2.5 / 3), ruler.y + ruler.height / 2);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(outDir, 'editor.png') });

  await page.getByRole('button', { name: 'Export' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 120_000 }),
    page.getByRole('button', { name: 'Start export' }).click(),
  ]);
  const videoPath = join(outDir, 'e2e.mp4');
  await download.saveAs(videoPath);

  const probe = JSON.parse(
    execFileSync('ffprobe', [
      '-v', 'error', '-count_frames', '-select_streams', 'v:0',
      '-show_entries', 'stream=codec_name,width,height,avg_frame_rate,nb_read_frames:format=duration',
      '-of', 'json', videoPath,
    ]).toString(),
  );
  const [stream] = probe.streams;
  assert.equal(stream.codec_name, 'h264');
  assert.equal(stream.width, 1080);
  assert.equal(stream.height, 1920);
  assert.equal(Number(stream.nb_read_frames), 90);
  assert.ok(Math.abs(Number(probe.format.duration) - 3) < 0.1, `duration ${probe.format.duration}`);

  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', '2.5', '-i', videoPath, '-frames:v', '1', join(outDir, 'frame-2.5s.png')]);
  assert.deepEqual(errors, []);
  console.log('E2E export OK:', JSON.stringify({ ...stream, duration: probe.format.duration }));
} finally {
  await browser.close();
  await server.close();
}
