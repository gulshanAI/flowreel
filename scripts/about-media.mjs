// Makes the About page's media from the real editor (Google Chrome, headless): loads examples/cache-hit.scene.yaml,
// screenshots the editor, exports the MP4, then shrinks it with ffmpeg for the page and draws the link-preview image.
// Writes src/about/media/{demo.mp4,demo.jpg,editor.jpg} and public/og-image.png. Run: node scripts/about-media.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mediaDir = join(root, 'src', 'about', 'media');
mkdirSync(mediaDir, { recursive: true });
const work = mkdtempSync(join(tmpdir(), 'flowreel-about-'));
const example = readFileSync(join(root, 'examples', 'cache-hit.scene.yaml'), 'utf8');
/** The moment shown in the poster, the screenshot and the link preview: step 2, the whole diagram lit. */
const STILL_AT = 6;
const LENGTH = 12;

const ffmpeg = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);

const server = await createServer({ root, logLevel: 'error', server: { port: 5197, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
  const page = await context.newPage();
  await page.goto('http://localhost:5197/');
  await page.getByRole('tab', { name: 'Code' }).click();
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText(example);
  await page.waitForTimeout(1200);

  const ruler = await page.locator('.tl-ruler').boundingBox();
  await page.mouse.click(ruler.x + ruler.width * (STILL_AT / LENGTH), ruler.y + ruler.height / 2);
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(mediaDir, 'editor.jpg'), type: 'jpeg', quality: 78 });

  await page.getByRole('button', { name: 'Export' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 180_000 }),
    page.getByRole('button', { name: 'Start export' }).click(),
  ]);
  const exported = join(work, 'export.mp4');
  await download.saveAs(exported);

  // Half size, no sound (the page plays it muted), small enough to autoplay on a phone.
  ffmpeg('-i', exported, '-an', '-vf', 'scale=540:960:flags=lanczos', '-c:v', 'libx264', '-preset', 'slow', '-crf', '30',
    '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-movflags', '+faststart', join(mediaDir, 'demo.mp4'));
  ffmpeg('-ss', String(STILL_AT), '-i', exported, '-frames:v', '1', '-vf', 'scale=540:960:flags=lanczos', '-q:v', '4', join(mediaDir, 'demo.jpg'));
  const still = join(work, 'still.png');
  ffmpeg('-ss', String(STILL_AT), '-i', exported, '-frames:v', '1', '-vf', 'scale=405:720:flags=lanczos', still);

  // Link preview, 1200×630: the headline beside the video's frame.
  const og = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  const frame = `data:image/png;base64,${readFileSync(still).toString('base64')}`;
  const font = `data:font/woff2;base64,${readFileSync(join(root, 'node_modules/@fontsource/inter/files/inter-latin-800-normal.woff2')).toString('base64')}`;
  const fontRegular = `data:font/woff2;base64,${readFileSync(join(root, 'node_modules/@fontsource/inter/files/inter-latin-400-normal.woff2')).toString('base64')}`;
  await og.setContent(`<!doctype html><html><head><style>
    @font-face { font-family: Inter; font-weight: 800; src: url(${font}) format('woff2'); }
    @font-face { font-family: Inter; font-weight: 400; src: url(${fontRegular}) format('woff2'); }
    body { margin: 0; width: 1200px; height: 630px; display: flex; align-items: center; gap: 64px; padding: 0 72px; box-sizing: border-box;
      font-family: Inter; color: #e8e8ec; background: #09090b radial-gradient(#26262b 1.5px, transparent 1.5px) 0 0 / 22px 22px; }
    .copy { flex: 1; }
    .brand { font-size: 30px; font-weight: 800; letter-spacing: -0.02em; margin-bottom: 36px; }
    .brand span { color: #f5a524; }
    h1 { margin: 0 0 24px; font-size: 60px; line-height: 1.05; font-weight: 800; letter-spacing: -0.035em; color: #fff; }
    h1 mark { background: #f5a524; color: #111; border-radius: 10px; padding: 0 12px; }
    p { margin: 0; font-size: 26px; line-height: 1.4; color: #a1a1aa; }
    img { width: 270px; height: 480px; border-radius: 22px; border: 8px solid #1f1f23; box-shadow: 0 0 0 1px #35353c; }
  </style></head><body><div class="copy"><div class="brand">Flow<span>reel</span></div>
    <h1>Animated videos that <mark>explain</mark> tech</h1><p>Free motion-graphics editor in your browser. Export MP4.</p></div>
    <img src="${frame}"></body></html>`);
  await og.evaluate(() => document.fonts.ready);
  await og.screenshot({ path: join(root, 'public', 'og-image.png') });
  console.log('About media written to src/about/media and public/og-image.png');
} finally {
  await browser.close();
  await server.close();
  rmSync(work, { recursive: true, force: true });
}
