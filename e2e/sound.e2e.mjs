// End-to-end check for sound, in headless Google Chrome with a fake microphone: a sound attached from Properties
// writes the code, a recorded voiceover lands on the Voice row and survives a reload, a .flowreel file carries it to a
// fresh browser, and the exported MP4 has an AAC track with sound exactly where the scene puts it. A short phone check
// follows: a sound clip can be selected on the timeline and edited by touch.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'e2e', 'output');
mkdirSync(outDir, { recursive: true });

const scene = `version: 1
name: Sound E2E
canvas:
  size: 9:16
  length: 6
sounds:
  - sound: ding
    at: 1
items:
  - id: box
    box: box
    at: [540, 1200]
    time: 0 - 6
    in: none
    out: none
`;

/** Loudest level, in dB, of the MP4's sound between two times. */
function loudest(file, from, to) {
  const { stderr } = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-ss', String(from), '-t', String(to - from), '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' });
  const match = /max_volume:\s*(-?[\d.]+|-inf) dB/.exec(stderr);
  return match ? (match[1] === '-inf' ? -Infinity : Number(match[1])) : -Infinity;
}

const server = await createServer({ root, logLevel: 'error', server: { port: 5202, strictPort: true } });
await server.listen();
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
});
const errors = [];
const alerts = [];
const watch = (page) => {
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  // No alert is expected anywhere here; accept it so the run cannot hang, and fail at the end.
  page.on('dialog', (dialog) => {
    alerts.push(dialog.message());
    dialog.accept();
  });
};
const open = async () => {
  const context = await browser.newContext({ acceptDownloads: true, permissions: ['microphone'], viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  watch(page);
  await page.goto('http://localhost:5202/');
  return page;
};
const savedScene = async (page) => {
  await page.waitForTimeout(600);
  return page.evaluate(() => localStorage.getItem('motion-poc:scene'));
};

try {
  const page = await open();
  await page.getByRole('tab', { name: 'Code' }).click();
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText(scene);
  await page.waitForTimeout(900);
  await page.getByRole('tab', { name: 'Properties' }).click();

  // Attach a whoosh to the box from Properties.
  await page.locator('.tl-label', { hasText: 'box' }).first().click();
  await page.locator('.sound-moment').first().locator('select').selectOption('whoosh');
  assert.match(await savedScene(page), /sound: whoosh/);

  // Record a voiceover from 3.5 s.
  const ruler = await page.locator('.tl-ruler').boundingBox();
  await page.mouse.click(ruler.x + (ruler.width * 3.5) / 6, ruler.y + ruler.height / 2);
  await page.getByRole('tab', { name: 'Sounds' }).click();
  // Chrome's fake microphone plays short beeps, which noise suppression could take out.
  await page.getByLabel('Reduce background noise').uncheck();
  await page.getByRole('button', { name: 'Record voice' }).click();
  await page.locator('.record-overlay', { hasText: 'Recording' }).waitFor({ timeout: 8000 });
  await page.waitForTimeout(2000);
  await page.keyboard.press('Space');
  await page.locator('.sound-row', { hasText: 'voice-1.' }).waitFor({ timeout: 8000 });
  const recorded = await savedScene(page);
  assert.match(recorded, /voice: voice-1\.\w+/);
  assert.match(recorded, /at: 3\.\d/);
  assert.equal(await page.locator('.tl-clip.voice:not(.missing)').count(), 1);

  // It survives a reload.
  await page.reload();
  // My sounds opens after the page renders; the clip shows as missing until it has.
  await page.locator('.tl-clip.voice:not(.missing)').waitFor({ timeout: 8000 });

  // Save a project file; open it in a fresh browser with empty storage.
  await page.getByRole('button', { name: 'More' }).first().click();
  const [saved] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Save project file' }).click()]);
  const projectPath = join(outDir, 'sound.flowreel');
  await saved.saveAs(projectPath);
  const entries = unzipSync(readFileSync(projectPath));
  assert.ok(Object.keys(entries).some((name) => /^files\/voice-1\./.test(name)), 'the project file carries the recording');

  const fresh = await open();
  await fresh.locator('input[accept=".flowreel"]').setInputFiles(projectPath);
  await fresh.locator('.tl-clip.voice:not(.missing)').waitFor({ timeout: 8000 });

  // Export and check the sound.
  await fresh.getByRole('button', { name: 'Export' }).click();
  const [video] = await Promise.all([fresh.waitForEvent('download', { timeout: 120000 }), fresh.getByRole('button', { name: 'Start export' }).click()]);
  const videoPath = join(outDir, 'sound.mp4');
  await video.saveAs(videoPath);
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', videoPath], { encoding: 'utf8' }));
  const audio = probe.streams.find((s) => s.codec_type === 'audio');
  assert.ok(probe.streams.some((s) => s.codec_type === 'video'), 'a video track');
  assert.equal(audio?.codec_name, 'aac');
  assert.equal(Number(audio.sample_rate), 48000);
  assert.equal(audio.channels, 2);
  assert.ok(Math.abs(Number(probe.format.duration) - 6) < 0.15, `about 6 s, got ${probe.format.duration}`);
  assert.ok(loudest(videoPath, 0.05, 0.5) > -30, 'the whoosh at the start');
  assert.ok(loudest(videoPath, 1.1, 1.9) > -30, 'the ding at 1 s');
  assert.ok(loudest(videoPath, 2.6, 3.3) < -60, 'silence between them and the voice');
  assert.ok(loudest(videoPath, 3.7, 5.4) > -45, 'the recorded voice from 3.5 s');

  // Phone: select a sound clip on the timeline and its Properties render.
  const phoneContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const phone = await phoneContext.newPage();
  watch(phone);
  await phone.goto('http://localhost:5202/');
  await phone.waitForTimeout(800);
  const tab = (name) => phone.locator('.tabbar').getByRole('button', { name, exact: true });
  await tab('Code').tap();
  await phone.locator('.cm-content').click();
  await phone.keyboard.press('ControlOrMeta+a');
  await phone.keyboard.insertText(scene);
  await phone.waitForTimeout(900);
  await tab('Timeline').tap();
  await phone.locator('.tl-bar.tl-clip').first().tap();
  await tab('Edit').tap();
  await phone.getByText('Row', { exact: true }).first().waitFor({ timeout: 5000 });
  assert.ok(await phone.locator('select').filter({ hasText: /Effects/ }).first().isVisible(), 'the clip Row select shows');

  assert.deepEqual(alerts, [], 'no alert was expected');
  assert.deepEqual(errors, []);
  console.log('sound e2e: ok');
} finally {
  await browser.close();
  await server.close();
}
