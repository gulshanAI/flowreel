// Regenerates the Claude skill from the scene code guide, so both stay identical. Run: npm run sync:skill
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const HEADER = `---
name: motion-scene
description: Write scene code (YAML) for the Motion Graphic Editor, which turns it into animated, video-ready explainer scenes made of text, boxes, circles, Lucide icons and connected arrows, each with in/out animations on a timeline. Use when asked to create or edit a motion graphic, explainer animation or scene for this editor.
---

`;

const guide = readFileSync(new URL('../docs/scene-format.md', import.meta.url), 'utf8');
mkdirSync(new URL('../skills/motion-scene/', import.meta.url), { recursive: true });
writeFileSync(new URL('../skills/motion-scene/SKILL.md', import.meta.url), HEADER + guide);
console.log('skills/motion-scene/SKILL.md updated');
