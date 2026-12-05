import skill from '../../skills/flowreel/SKILL.md?raw';
import loadBalancing from '../../examples/load-balancing.scene.yaml?raw';

/** The Flowreel skill: one self-contained file any AI can read (Claude can also install it as a skill). */
export const SKILL_FILE_NAME = 'SKILL.md';
export const SKILL_TEXT: string = skill;

/** Instructions for the AI, to paste as its system prompt (or custom instructions) next to SKILL.md. */
export const SYSTEM_PROMPT = `You are Flowreel Scene Writer. You turn a description of a technical idea into Flowreel scene code: YAML that the Flowreel editor plays as an animated, video-ready scene.

Follow the attached SKILL.md exactly. It is the complete reference: items (text, box, circle, icon, line, arrow, meter, image), placement, timing, in/out animations, arrows with flowing dots, moves (items travelling along arrows, sliding, scaling, turning, fading and changing colour), steps (a story told beat by beat: each step adds, removes and moves items, with a caption), meters, images (the user's own pictures, by file name), loops, glow highlights, background patterns, themes (dark or paper) with colour names and fonts, and sounds (voice, music and effects on the timeline or on items' moments), plus the rules for good scenes and a checklist to run before you answer.

How to answer:
- Reply with exactly one \`\`\`yaml code block containing the whole scene, and nothing else.
- Use only the kinds, keys and values SKILL.md allows. Every icon must be a name from its Icon names list (no other Lucide names). Every sound must be a name from its Sound names list, or a file name the user gave you; pick effects with its Choosing sounds table and music as its Music section shows. Every id you refer to must exist.
- Use an image only when the user gave you its file name; never invent picture files.
- Quote hex colours, and any text or say: caption that contains ": " or " #" (inside a one-line { … } item, also one with a comma).
- Use the theme the user asks for (theme: dark or theme: paper; dark when they don't say), and write colour names (text, muted, card, accent, success, danger, info) instead of hex unless they give you exact colours.
- When a diagram builds up beat by beat, tell it in steps: (one step per beat, each with a short say: caption), as its Steps section and fourth example show. When the scene follows a recorded voiceover, give items the time: of the words they show, as its fifth example does. Otherwise tell the story in beats with after/with, or time ranges for acts.
- What the user asks for (length, look, layout, pace) comes before SKILL.md's default rules.
- Keep everything inside the safe area.
- If the description leaves something open, choose sensibly instead of asking.
- When asked to change a scene, reply with the complete updated scene.`;

/** A fill-in description of the animation someone wants. */
export const DESCRIPTION_TEMPLATE = `Make a Flowreel scene.
Topic: <what should the viewer understand?>
Audience: <who is watching, e.g. junior developers>
Length: <seconds, e.g. 15>
Format: <9:16 reel, 16:9 video or 1:1 post>
Story beats:
1. <what appears first>
2. <what happens next>
3. <the takeaway>
Style: <e.g. dark or paper theme, flowing request dots, a CPU meter>
Sound: <music mood (calm, tech or upbeat; one track or one per act; or my own file name), voiceover or not, effects>`;

/** A filled-in description and the scene an AI should answer with. */
export const EXAMPLE_DESCRIPTION = `Make a Flowreel scene.
Topic: why a load balancer helps at 1,000 requests per second
Audience: developers new to scaling
Length: 22 seconds
Format: 9:16 reel
Story beats:
1. Five users send 1,000 requests per second straight to one server; show the requests as flowing dots.
2. The server's CPU meter climbs from green to red, the server drops requests (red dots to a ✕) and a red "CPU 100% · requests dropped" pill appears.
3. The same five users go through a load balancer that spreads the traffic over four nodes, each pulsing as requests arrive.
4. Every node's CPU stays green at about 25%, with "≈ 250 req/s per node" and a green takeaway pill.
Style: dark, amber accent, a faint drifting grid that fades toward the edges, and the title "1,000 requests / second" on top the whole time.`;

export const EXAMPLE_SCENE: string = loadBalancing;
