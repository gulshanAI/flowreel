// End-to-end check for "use with any AI", in headless Google Chrome: the AI drawer opens from the top bar and
// the Code tab, SKILL.md downloads, the system prompt copies, the example loads, and AI answers pasted into
// the drawer apply (fenced code works; broken code shows a problem and keeps the scene).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const server = await createServer({ root, logLevel: 'error', server: { port: 5200, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:5200' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  const savedScene = async () => {
    await page.waitForTimeout(600);
    return page.evaluate(() => localStorage.getItem('motion-poc:scene'));
  };
  const downloadText = async (click) => {
    const [download] = await Promise.all([page.waitForEvent('download'), click()]);
    return { name: download.suggestedFilename(), text: readFileSync(await download.path(), 'utf8') };
  };
  const row = (name) => page.locator('.tl-labels').getByText(name, { exact: true });

  await page.goto('http://localhost:5200/');
  assert.match(await page.title(), /^Flowreel: /);

  // 1. The top bar downloads the skill.
  let skill = await downloadText(() => page.getByRole('button', { name: 'Download skill' }).click());
  assert.equal(skill.name, 'SKILL.md');
  assert.ok(skill.text.startsWith('---\nname: flowreel\n'), 'the download is the Flowreel skill');

  // 2. The AI button opens the drawer, which downloads the same skill.
  await page.getByRole('button', { name: 'Use with AI' }).click();
  const drawer = page.getByRole('dialog', { name: 'Make animations with any AI' });
  await drawer.waitFor();
  skill = await downloadText(() => drawer.getByRole('button', { name: 'Download SKILL.md' }).click());
  assert.equal(skill.name, 'SKILL.md');
  for (const tool of ['Claude', 'ChatGPT', 'Gemini']) assert.ok(await drawer.getByText(tool, { exact: true }).first().isVisible(), `steps for ${tool}`);

  // 3. The system prompt copies.
  await drawer.getByRole('button', { name: 'Copy system prompt' }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.ok(copied.startsWith('You are Flowreel Scene Writer.'), 'the system prompt is on the clipboard');
  await drawer.getByRole('button', { name: 'Copy description template' }).click();
  assert.ok((await page.evaluate(() => navigator.clipboard.readText())).includes('Story beats:'), 'the template is on the clipboard');

  // 4. The example loads onto the canvas.
  await drawer.getByRole('button', { name: 'Try this example' }).click();
  assert.ok((await savedScene()).includes('Load balancer'), 'the example scene is loaded');
  assert.ok(await row('lb').isVisible(), 'its items are on the timeline');

  // 5. A pasted AI answer, still wrapped in a code fence, applies.
  const paste = drawer.getByLabel("The AI's code");
  await paste.fill('```yaml\nitems:\n  - id: hello\n    text: Hello AI\n```');
  await drawer.getByRole('button', { name: 'Apply to canvas' }).click();
  assert.ok((await savedScene()).includes('Hello AI'), 'the pasted scene is loaded');
  assert.ok(await drawer.getByText('Loaded onto the canvas').isVisible());

  // 6. Broken code shows a problem and keeps the current scene.
  await paste.fill('items:\n  - text: [oops');
  await drawer.getByRole('button', { name: 'Apply to canvas' }).click();
  assert.ok(await drawer.locator('.ai-problem').first().isVisible(), 'the problem is shown');
  assert.ok(await row('hello').isVisible(), 'the canvas keeps the last valid scene');

  // 7. Esc closes it; the Code tab opens it again.
  await page.keyboard.press('Escape');
  await drawer.waitFor({ state: 'hidden' });
  await page.getByRole('tab', { name: 'Code' }).click();
  await page.locator('.code-footer').getByRole('button', { name: 'Use with AI' }).click();
  await drawer.waitFor();
  await page.waitForTimeout(400);
  assert.equal(await page.locator('.ai-overlay').count(), 1, 'the drawer stays open');
  await page.screenshot({ path: join(root, 'e2e', 'output', 'ai-drawer.png') });
  assert.deepEqual(errors, []);
  console.log('E2E AI OK');
} finally {
  await browser.close();
  await server.close();
}
