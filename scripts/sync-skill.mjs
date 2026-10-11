// Regenerates the Flowreel skill (for Claude and any other AI) from the scene code guide, so both stay identical. Run: npm run sync:skill
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const HEADER = `---
name: flowreel
description: Write Flowreel scene code (YAML). Flowreel turns it into animated, video-ready explainer scenes of text, boxes, circles, Lucide icons, connected arrows with flowing dots, meters and looping animations, each timed on a timeline. Use when asked to create or edit a Flowreel scene, motion graphic or explainer animation.
---

`;

const guide = readFileSync(new URL('../docs/scene-format.md', import.meta.url), 'utf8');
mkdirSync(new URL('../skills/flowreel/', import.meta.url), { recursive: true });
writeFileSync(new URL('../skills/flowreel/SKILL.md', import.meta.url), HEADER + guide);
console.log('skills/flowreel/SKILL.md updated');
