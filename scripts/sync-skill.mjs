// Regenerates the Flowreel skill (for Claude and any other AI) from the scene code guide, so both stay identical, and
// appends every built-in sound and icon name the editor has. The skill is written where agents look for project skills:
// skills/flowreel (the app bundles this one), .agents/skills/flowreel (Codex, Cursor, Gemini CLI, GitHub Copilot, VS Code)
// and .claude/skills/flowreel (Claude Code). They are copies, not symlinks, so they work on every OS. It also writes the table of older Lucide names the editor
// accepts, and the built-in sound table in docs/sound.md.
// Run after editing the guide, public/sounds/manifest.json or lucide-static: npm run sync:skill
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const nodes = require('lucide-static/icon-nodes.json');
const font = require('lucide-static/font/info.json');
const { version } = require('lucide-static/package.json');
const iconDir = new URL('../node_modules/lucide-static/icons/', import.meta.url);

const HEADER = `---
name: flowreel
description: Use when writing, editing, fixing or explaining Flowreel scene code (YAML, .scene.yaml), or when asked to make a motion graphic, explainer, reel or video in the Flowreel editor. Covers stories told in steps with captions, scenes timed to a voiceover, items that move along arrows or to new places, connected arrows with flowing dots, Lucide icons, meters, loops, glow highlights and spotlights, background patterns, themes (dark, paper) with colour names and fonts, the person's own images, and voiceover, music or sound effects. Not for other animation tools. Icons must come from the Icon names list and sounds from the Sound names list at the end.
---

`;

const names = Object.keys(nodes).sort();

// Older names ship as extra SVGs with the same drawing as the icon they became (most also share its font glyph).
const drawing = (name) =>
  readFileSync(new URL(`${name}.svg`, iconDir), 'utf8')
    .replace(/<!--[\s\S]*?-->/, '')
    .replace(/class="[^"]*"/, '')
    .trim();
const byDrawing = new Map();
for (const name of names) {
  const key = drawing(name);
  byDrawing.set(key, [...(byDrawing.get(key) ?? []), name]);
}
const byGlyph = new Map();
for (const name of names) {
  const code = font[name]?.encodedCode;
  if (code) byGlyph.set(code, [...(byGlyph.get(code) ?? []), name]);
}
const aliases = {};
for (const file of readdirSync(iconDir).sort()) {
  const old = file.replace(/\.svg$/, '');
  if (!file.endsWith('.svg') || old in nodes) continue;
  const sameDrawing = byDrawing.get(drawing(old)) ?? [];
  const sameGlyph = (byGlyph.get(font[old]?.encodedCode) ?? []).filter((name) => sameDrawing.includes(name));
  const target = sameGlyph.length === 1 ? sameGlyph[0] : sameDrawing.length === 1 ? sameDrawing[0] : undefined;
  if (!target) throw new Error(`can't tell which icon "${old}" became`);
  aliases[old] = target;
}
writeFileSync(new URL('../src/icons/aliases.json', import.meta.url), `${JSON.stringify(aliases, null, 2)}\n`);

const byLetter = new Map();
for (const name of names) byLetter.set(name[0], [...(byLetter.get(name[0]) ?? []), name]);
const iconSection = `
## Icon names

These are all ${names.length.toLocaleString('en-US')} icon names Flowreel has (Lucide ${version}). \`icon:\` takes exactly one of
them; any other name is refused, even if it exists on the Lucide website. Older Lucide names such as
\`alert-triangle\` or \`home\` are still accepted and become their current names (\`triangle-alert\`,
\`house\`), but write the names below.

${[...byLetter].map(([letter, list]) => `**${letter}**: ${list.join(', ')}`).join('\n\n')}
`;

const sounds = JSON.parse(readFileSync(new URL('../public/sounds/manifest.json', import.meta.url), 'utf8'));
const CATEGORY_LABELS = { whoosh: 'Whooshes', pop: 'Pops', click: 'Clicks and ticks', typing: 'Typing', notify: 'Notifications', success: 'Success', error: 'Errors', impact: 'Impacts', glitch: 'Glitches', riser: 'Risers', jingle: 'Jingles', music: 'Music' };
const soundSection = `
## Sound names

These are all ${sounds.length} built-in sounds. The entries of \`sounds:\` and the item keys \`sound\`, \`soundOut\` and
\`loopSound\` take exactly one of them, or the name of a file in My sounds (it has an extension, like \`intro.webm\`).

${Object.entries(CATEGORY_LABELS)
  .map(([category, label]) => [label, sounds.filter((s) => s.category === category)])
  .filter(([, list]) => list.length)
  .map(([label, list]) => `**${label}**: ${list.map((s) => `\`${s.name}\` (${s.description.toLowerCase()})`).join(', ')}`)
  .join('\n\n')}
`;

const guide = readFileSync(new URL('../docs/scene-format.md', import.meta.url), 'utf8');
const SKILL_DIRS = ['skills/flowreel', '.agents/skills/flowreel', '.claude/skills/flowreel'];
for (const dir of SKILL_DIRS) {
  mkdirSync(new URL(`../${dir}/`, import.meta.url), { recursive: true });
  writeFileSync(new URL(`../${dir}/SKILL.md`, import.meta.url), HEADER + guide + soundSection + iconSection);
}

// The built-in sound table in docs/sound.md, between its markers.
const soundDocUrl = new URL('../docs/sound.md', import.meta.url);
const START = '<!-- sound-names:start -->';
const END = '<!-- sound-names:end -->';
const soundDoc = readFileSync(soundDocUrl, 'utf8');
if (!soundDoc.includes(START) || !soundDoc.includes(END)) throw new Error(`docs/sound.md needs the ${START} and ${END} markers`);
const sourceOf = (s) => (s.generated ? 'generated by Flowreel' : `${s.author.replace(/ \(kenney\.nl\)$/, '')}, CC0`);
const soundTable = [
  '| Name | Category | Length | What it is | Source |',
  '|---|---|---|---|---|',
  ...Object.entries(CATEGORY_LABELS).flatMap(([category, label]) =>
    sounds.filter((s) => s.category === category).map((s) => `| \`${s.name}\` | ${label} | ${s.duration} s | ${s.description} | ${sourceOf(s)} |`),
  ),
].join('\n');
const before = soundDoc.slice(0, soundDoc.indexOf(START) + START.length);
const after = soundDoc.slice(soundDoc.indexOf(END));
writeFileSync(soundDocUrl, `${before}\n${soundTable}\n${after}`);
console.log(`${SKILL_DIRS.map((dir) => `${dir}/SKILL.md`).join(', ')} updated (${names.length} icons, ${sounds.length} sounds), docs/sound.md sound table, src/icons/aliases.json (${Object.keys(aliases).length} older names)`);
