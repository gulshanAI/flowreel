import { describe, expect, it } from 'vitest';
import page from '../../about/index.html?raw';
import editorPage from '../../index.html?raw';
import robots from '../../public/robots.txt?raw';
import sitemap from '../../public/sitemap.xml?raw';
import llms from '../../public/llms.txt?raw';
import license from '../../LICENSE?raw';
import pkg from '../../package.json';

const SITE = 'https://flowreel.ahabyte.com';
const REPO = 'https://github.com/gulshanAI/flowreel';
const meta = (html: string, attr: string, key: string) =>
  html.match(new RegExp(`<meta ${attr}="${key}" content="([^"]*)"`))?.[1];
const title = (html: string) => html.match(/<title>([^<]*)<\/title>/)?.[1] ?? '';
const decode = (text: string) => text.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

interface Question {
  name: string;
  acceptedAnswer: { text: string };
}
const graph = (): Record<string, unknown>[] => {
  const json = page.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
  return JSON.parse(json ?? 'null')['@graph'];
};

describe('About page', () => {
  it('has a search-sized title and description', () => {
    expect(title(page)).toContain('Flowreel');
    expect(title(page).length).toBeLessThanOrEqual(65);
    const description = meta(page, 'name', 'description') ?? '';
    expect(description.length).toBeGreaterThanOrEqual(120);
    expect(description.length).toBeLessThanOrEqual(160);
  });

  it('names its own address and one main heading', () => {
    expect(page).toContain(`<link rel="canonical" href="${SITE}/about/" />`);
    expect(meta(page, 'property', 'og:url')).toBe(`${SITE}/about/`);
    expect(page.match(/<h1[\s>]/g)).toHaveLength(1);
  });

  it('link previews use an image the site serves', () => {
    const image = meta(page, 'property', 'og:image') ?? '';
    expect(image).toBe(`${SITE}/og-image.png`);
    expect(Object.keys(import.meta.glob('../../public/og-image.png'))).toHaveLength(1);
    expect(meta(editorPage, 'property', 'og:image')).toBe(image);
  });

  it('describes Flowreel as a free web app in structured data', () => {
    const app = graph().find((node) => node['@type'] === 'WebApplication');
    expect(app).toMatchObject({ name: 'Flowreel', url: `${SITE}/`, isAccessibleForFree: true, offers: { price: '0' } });
  });

  it('marks up exactly the questions and answers the page shows', () => {
    const faq = graph().find((node) => node['@type'] === 'FAQPage') as { mainEntity: Question[] };
    const shown = [...page.matchAll(/<summary>([^<]*)<\/summary>\s*<p>([^<]*)<\/p>/g)].map(([, q, a]) => [decode(q), decode(a)]);
    expect(faq.mainEntity.map((q) => [q.name, q.acceptedAnswer.text])).toEqual(shown);
    expect(shown.length).toBeGreaterThan(0);
  });

  it('says Flowreel is open source, with its repository and licence, on both pages', () => {
    for (const html of [page, editorPage]) {
      expect(title(html).toLowerCase()).toContain('open-source');
      expect(html).toContain(REPO);
      expect(html).toContain('https://opensource.org/licenses/MIT');
    }
    const source = graph().find((node) => node['@type'] === 'SoftwareSourceCode');
    expect(source).toMatchObject({ codeRepository: REPO, license: 'https://opensource.org/licenses/MIT' });
    expect(graph().find((node) => node['@type'] === 'WebApplication')).toMatchObject({ sameAs: [REPO] });
    expect(pkg).toMatchObject({ license: 'MIT', homepage: SITE, repository: { url: `git+${REPO}.git` } });
    expect(license).toContain('MIT License');
  });

  it('gives AI agents an llms.txt that points at the skill the build serves', () => {
    expect(llms.startsWith('# Flowreel\n')).toBe(true);
    for (const link of [`${SITE}/SKILL.md`, `${SITE}/scene.schema.json`, `${SITE}/about/`, REPO]) expect(llms).toContain(`(${link}`);
    expect(pkg.scripts.build).toContain("'skills/flowreel/SKILL.md', 'dist/SKILL.md'");
  });

  it('is listed in the sitemap, which robots.txt points to', () => {
    expect(sitemap).toContain(`<loc>${SITE}/</loc>`);
    expect(sitemap).toContain(`<loc>${SITE}/about/</loc>`);
    expect(robots).toContain(`Sitemap: ${SITE}/sitemap.xml`);
  });
});
