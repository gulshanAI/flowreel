import guide from '../../docs/scene-format.md?raw';
import schema from '../../public/scene.schema.json?raw';

/** The format reference plus the JSON Schema: everything an AI needs to write a valid scene. */
export function aiGuideText(): string {
  return `${guide.trim()}\n\n## JSON Schema\n\n\`\`\`json\n${schema.trim()}\n\`\`\`\n`;
}
