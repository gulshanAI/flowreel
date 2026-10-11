import { useEffect, useState, type ReactNode } from 'react';
import { sceneToProject, stripCodeFence, type Located } from '../scene';
import { useEditor } from '../store/useEditor';
import { Icon } from '../ui/Icon';
import { IconButton } from '../ui/IconButton';
import { copyText } from '../ui/copyText';
import { downloadSkill, useAiDrawer } from './drawerState';
import { DESCRIPTION_TEMPLATE, EXAMPLE_DESCRIPTION, EXAMPLE_SCENE, SYSTEM_PROMPT } from './prompts';

type Result = { kind: 'loaded'; message: string } | { kind: 'problems'; problems: Located[] };

/** A slide-in panel that explains how to make Flowreel scenes with any AI, and applies what the AI sends back. */
export function AiDrawer() {
  const open = useAiDrawer((s) => s.open);
  const setOpen = useAiDrawer((s) => s.setOpen);
  const [draft, setDraft] = useState('');
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  if (!open) return null;

  const load = (text: string, message: string) => {
    const { problems } = sceneToProject(stripCodeFence(text));
    useEditor.getState().applySceneText(text);
    setResult(problems.length ? { kind: 'problems', problems } : { kind: 'loaded', message });
  };

  return (
    <div
      className="ai-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) setOpen(false);
      }}
    >
      <aside className="ai-drawer" role="dialog" aria-modal="true" aria-label="Make animations with any AI">
        <header className="ai-head">
          <Icon name="sparkles" size={18} />
          <h2>Make animations with any AI</h2>
          <IconButton icon="x" title="Close" onClick={() => setOpen(false)} />
        </header>
        <div className="ai-body">
          <p className="ai-lead">
            Give any AI the Flowreel skill, describe the animation you want, and paste its answer back here. It turns into a
            scene you can play, edit and export.
          </p>

          <Step n={1} title="Download the skill">
            <p>SKILL.md is the complete guide to Flowreel scene code: every item, animation and rule, with full examples.</p>
            <button type="button" className="btn primary" onClick={downloadSkill}>
              <Icon name="download" size={14} />
              Download SKILL.md
            </button>
          </Step>

          <Step n={2} title="Add it to your AI">
            <dl className="ai-tools">
              <dt>Claude</dt>
              <dd>
                Settings → Capabilities → Skills → Upload skill, then choose SKILL.md. If it asks for a .zip, put SKILL.md in a
                folder named <code>flowreel</code> and zip that folder. In Claude Code, save it as{' '}
                <code>~/.claude/skills/flowreel/SKILL.md</code>.
              </dd>
              <dt>ChatGPT</dt>
              <dd>
                Attach SKILL.md to a chat and send the system prompt below first. To reuse it, create a GPT: the system prompt goes
                in Instructions, SKILL.md in Knowledge.
              </dd>
              <dt>Gemini</dt>
              <dd>Create a Gem: the system prompt goes in Instructions, SKILL.md in Knowledge.</dd>
              <dt>Any other AI</dt>
              <dd>Paste the system prompt, then attach SKILL.md (or paste its text).</dd>
            </dl>
            <p className="hint">Menu names change now and then. Look for skills, custom instructions or knowledge files.</p>
          </Step>

          <Step n={3} title="System prompt">
            <CopyBlock label="System prompt" text={SYSTEM_PROMPT} rows={9} />
          </Step>

          <Step n={4} title="Describe your animation">
            <p>Fill this in and send it to the AI. Ask for changes the same way; it answers with the whole updated scene.</p>
            <CopyBlock label="Description template" text={DESCRIPTION_TEMPLATE} rows={10} />
          </Step>

          <Step n={5} title="Example">
            <CopyBlock label="Example description" text={EXAMPLE_DESCRIPTION} rows={10} />
            <details className="ai-example">
              <summary>The AI's answer (scene code)</summary>
              <pre>{EXAMPLE_SCENE}</pre>
            </details>
            <button type="button" className="btn" onClick={() => load(EXAMPLE_SCENE, 'Example loaded onto the canvas')}>
              <Icon name="play" size={14} />
              Try this example
            </button>
          </Step>

          <Step n={6} title="Paste the AI's answer">
            <textarea
              className="ai-paste"
              aria-label="The AI's code"
              placeholder={'```yaml\nitems:\n  - …\n```'}
              rows={8}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
            <button type="button" className="btn primary" disabled={!draft.trim()} onClick={() => load(draft, 'Loaded onto the canvas')}>
              Apply to canvas
            </button>
            {result?.kind === 'loaded' && <p className="ai-ok">✓ {result.message}</p>}
            {result?.kind === 'problems' && (
              <div className="ai-problems">
                <p>
                  {result.problems.length} problem{result.problems.length === 1 ? '' : 's'}; the canvas keeps the last valid scene.
                  Fix them here or in the Code tab, or ask the AI to fix them.
                </p>
                <ul>
                  {result.problems.slice(0, 5).map((problem, i) => (
                    <li key={i} className="ai-problem">
                      <span className="line">line {problem.line}</span> {problem.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Step>
        </div>
      </aside>
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="ai-step">
      <h3>
        <span className="ai-step-n">{n}</span>
        {title}
      </h3>
      {children}
    </section>
  );
}

function CopyBlock({ label, text, rows }: { label: string; text: string; rows: number }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const copy = async () => {
    setCopied(await copyText(text));
    window.setTimeout(() => setCopied(null), 2000);
  };
  return (
    <div className="ai-copy">
      <textarea readOnly aria-label={label} rows={rows} value={text} onFocus={(event) => event.currentTarget.select()} />
      <button type="button" className="btn" aria-label={`Copy ${label.toLowerCase()}`} onClick={() => void copy()}>
        <Icon name={copied ? 'check' : 'copy'} size={14} />
        {copied === null ? 'Copy' : copied ? 'Copied' : 'Select and copy'}
      </button>
    </div>
  );
}
