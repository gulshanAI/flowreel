// End-to-end check for background patterns, in headless Google Chrome: a dot pattern draws on its lattice,
// drift moves it, the Background section and the top-bar Pattern button write the code, and the MP4 shows it.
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

const LENGTH = 2;
const sceneWith = (pattern) => `version: 1
name: Pattern E2E
canvas:
  size: 9:16
  length: ${LENGTH}
${pattern ? `  pattern:\n${pattern}` : ''}items:
  - id: card
    box: card
    at: [540, 1700]
    time: 0
    in: none
    out: none
`;
const DOTS = '    type: dots\n    opacity: 0.6\n    size: 4\n';
const brightness = ([r, g, b]) => Math.max(r, g, b);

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
  const paste = async (text) => {
    await page.getByRole('tab', { name: 'Code' }).click();
    await page.locator('.cm-content').click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText(text);
    await page.waitForTimeout(900);
    await page.getByRole('tab', { name: 'Properties' }).click();
  };

  await page.goto('http://localhost:5201/');
  await paste(sceneWith(DOTS));

  const ruler = await page.locator('.tl-ruler').boundingBox();
  const scrub = async (seconds) => {
    await page.mouse.click(ruler.x + (ruler.width * seconds) / LENGTH, ruler.y + ruler.height / 2);
    await page.waitForTimeout(150);
  };
  const stage = await page.locator('.stage-wrap').boundingBox();
  const scale = Math.min((stage.width - 64) / 1080, (stage.height - 64) / 1920);
  const screen = ([x, y]) => [stage.x + (stage.width - 1080 * scale) / 2 + x * scale, stage.y + (stage.height - 1920 * scale) / 2 + y * scale];
  /** The brightest pixel in a canvas-coordinate box. */
  const peak = (x0, y0, x1, y1) =>
    page.evaluate(
      ([a, b]) => {
        const canvas = document.querySelector('.stage-wrap canvas');
        const rect = canvas.getBoundingClientRect();
        const k = canvas.width / rect.width;
        const data = canvas
          .getContext('2d')
          .getImageData(Math.round((a[0] - rect.left) * k), Math.round((a[1] - rect.top) * k), Math.max(1, Math.round((b[0] - a[0]) * k)), Math.max(1, Math.round((b[1] - a[1]) * k))).data;
        let max = 0;
        for (let i = 0; i < data.length; i += 4) max = Math.max(max, data[i], data[i + 1], data[i + 2]);
        return max;
      },
      [screen([x0, y0]), screen([x1, y1])],
    );

  // 1. Dots sit on a 32 px lattice: bright at (544, 960), dark halfway to the next dot.
  const onDot = await peak(540, 956, 548, 964);
  const between = await peak(556, 972, 564, 980);
  assert.ok(onDot > 60 && between < 25, `dots draw on their lattice (on a dot ${onDot}, between dots ${between})`);
  await page.locator('.stage-wrap').screenshot({ path: join(outDir, 'pattern-dots.png') });

  // 2. Drift at 200 px/s moves the dots about half a spacing in 0.08 s.
  await paste(sceneWith(`${DOTS}    motion: drift\n    speed: 200\n`));
  await scrub(0.004);
  const before = await peak(540, 956, 548, 964);
  await scrub(0.08);
  const after = await peak(540, 956, 548, 964);
  assert.ok(before > 60 && after < before / 2, `drift moves the pattern (at 0 s ${before}, at 0.08 s ${after})`);

  // 3. Pick a pattern in the Background section (nothing selected) and it is written to the code.
  await paste(sceneWith(''));
  await page.getByRole('heading', { name: 'Background' }).waitFor();
  await page.getByRole('button', { name: 'Grid pattern' }).click();
  let code = await savedScene();
  assert.match(code, /\n {2}pattern: grid\n/, 'the Grid tile writes pattern: grid');

  // 4. Opacity turns the shorthand into a mapping.
  const opacity = page.getByRole('spinbutton', { name: /^Opacity/ });
  await opacity.fill('20');
  await opacity.press('Enter');
  code = await savedScene();
  assert.match(code, /\n {2}pattern:\n {4}type: grid\n {4}opacity: 0\.2\n/, 'Opacity is written under the pattern');
  await page.getByRole('button', { name: 'Grid pattern' }).click();
  code = await savedScene();
  assert.match(code, / {4}opacity: 0\.2\n/, 'clicking the selected tile again keeps its settings');

  // 5. With an item selected, the top-bar Pattern button brings the Background section back.
  await page.locator('.tl-labels').getByText('card', { exact: true }).click();
  assert.equal(await page.getByRole('heading', { name: 'Background' }).count(), 0, 'selecting an item hides the Background section');
  await page.getByRole('button', { name: 'Background pattern' }).click();
  await page.getByRole('heading', { name: 'Background' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Grid pattern' }).getAttribute('aria-pressed'), 'true');

  // 6. Motion: drift is written to the code.
  await page.getByRole('combobox', { name: /^Motion/ }).selectOption('drift');
  code = await savedScene();
  assert.match(code, / {4}motion: drift\n/, 'the Motion choice is written to the code');
  await page.screenshot({ path: join(outDir, 'pattern-panel.png') });

  // 7. Export: a frame of the video shows the grid lines above the background colour.
  await page.getByRole('button', { name: 'Export' }).click();
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), page.getByRole('button', { name: 'Start export' }).click()]);
  const videoPath = join(outDir, 'pattern.mp4');
  await download.saveAs(videoPath);
  const probe = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,nb_read_frames', '-of', 'json', videoPath]).toString(),
  );
  assert.equal(probe.streams[0].codec_name, 'h264');
  assert.equal(Number(probe.streams[0].nb_read_frames), LENGTH * 30);
  const raw = join(outDir, 'pattern-1.rgb');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', '1', '-i', videoPath, '-frames:v', '1', '-vf', 'crop=400:400:340:400', '-f', 'rawvideo', '-pix_fmt', 'rgb24', raw]);
  const bytes = readFileSync(raw);
  let lit = 0;
  for (let i = 0; i < bytes.length; i += 3) if (brightness([bytes[i], bytes[i + 1], bytes[i + 2]]) > 40) lit++;
  assert.ok(lit > 1000, `the exported video shows the grid (${lit} lit pixels)`);
  assert.deepEqual(errors, []);
  console.log('E2E pattern OK');
} finally {
  await browser.close();
  await server.close();
}
