import { useEffect, useMemo, useRef, useState } from 'react';
import { basicSetup, EditorView } from 'codemirror';
import { Annotation, EditorState, StateEffect } from '@codemirror/state';
import { yaml as yamlLanguage } from '@codemirror/lang-yaml';
import { linter, lintGutter, type Diagnostic } from '@codemirror/lint';
import { oneDark } from '@codemirror/theme-one-dark';
import { parse as parseYamlValue } from 'yaml';
import { useEditor } from '../store/useEditor';
import { beginGesture, endGesture } from '../store/editorStore';
import { sceneToProject, type Located } from '../scene';
import { exportFileName } from '../export/frameSchedule';
import { downloadBlob } from '../export/download';
import { Icon } from '../ui/Icon';
import { IconButton } from '../ui/IconButton';
import { useAiDrawer } from '../ai/drawerState';
import { copyText } from '../ui/copyText';
import { minimalChange } from './minimalChange';
import { missingFileWarnings } from '../scene/missing';
import { useFiles } from '../assets/files';

/** Asks the linter to run again although the code didn't change (My sounds changed). */
const RefreshLint = StateEffect.define<null>();

const APPLY_DELAY = 400;
/** Marks editor changes that came from the store, so they aren't applied back. */
const External = Annotation.define<boolean>();

const toDiagnostic = (problem: Located): Diagnostic => ({
  from: problem.from,
  to: problem.to,
  severity: 'error',
  message: problem.message,
});

const toWarning = (problem: Located): Diagnostic => ({ ...toDiagnostic(problem), severity: 'warning' });
const fileWarnings = (text: string) => {
  const { files, images, ready } = useFiles.getState();
  if (!ready) return []; // nothing to compare with until My sounds has loaded
  const names = new Set([...files, ...images].map((file) => file.name));
  return missingFileWarnings(text, (name) => names.has(name));
};

const panelTheme = EditorView.theme(
  {
    '&': { height: '100%', backgroundColor: 'var(--panel)', fontSize: '12px' },
    '.cm-scroller': { fontFamily: "ui-monospace, 'SF Mono', Menlo, monospace", lineHeight: '1.55' },
    '.cm-gutters': { backgroundColor: 'var(--panel)', borderRight: '1px solid var(--border)' },
    '&.cm-focused': { outline: 'none' },
  },
  { dark: true },
);

export function CodePanel() {
  const sceneText = useEditor((s) => s.sceneText);
  const projectName = useEditor((s) => s.project.name);
  const problems = useMemo(() => sceneToProject(sceneText).problems, [sceneText]);
  const files = useFiles((s) => s.files);
  const images = useFiles((s) => s.images);
  const filesReady = useFiles((s) => s.ready);
  const missing = useMemo(() => (problems.length ? 0 : fileWarnings(sceneText).length), [sceneText, problems, files, images, filesReady]);
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const pendingRef = useRef<number | undefined>(undefined);
  const fileRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let focused = false;
    const apply = () => {
      window.clearTimeout(pendingRef.current);
      pendingRef.current = undefined;
      const text = viewRef.current?.state.doc.toString();
      if (text !== undefined && text !== useEditor.getState().sceneText) useEditor.getState().applySceneText(text);
    };
    const view = new EditorView({
      parent: hostRef.current!,
      state: EditorState.create({
        doc: useEditor.getState().sceneText,
        extensions: [
          // Earlier extensions win: the panel theme overrides One Dark's background.
          panelTheme,
          basicSetup,
          yamlLanguage(),
          oneDark,
          lintGutter(),
          linter(
            (v) => {
              const text = v.state.doc.toString();
              const found = sceneToProject(text).problems;
              return found.length ? found.map(toDiagnostic) : fileWarnings(text).map(toWarning);
            },
            { delay: APPLY_DELAY, needsRefresh: (update) => update.transactions.some((tr) => tr.effects.some((effect) => effect.is(RefreshLint))) },
          ),
          EditorView.updateListener.of((update) => {
            if (!update.docChanged || update.transactions.some((tr) => tr.annotation(External))) return;
            window.clearTimeout(pendingRef.current);
            pendingRef.current = window.setTimeout(apply, APPLY_DELAY);
          }),
          // One focus session of the editor is one undo step.
          EditorView.domEventHandlers({
            focus: () => {
              if (focused) return;
              focused = true;
              beginGesture(useEditor);
            },
            blur: () => {
              apply();
              if (!focused) return;
              focused = false;
              endGesture(useEditor);
            },
          }),
        ],
      }),
    });
    viewRef.current = view;
    return () => {
      apply();
      if (focused) endGesture(useEditor);
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  // Canvas edits (and undo) change the code in the store; show them without moving the cursor.
  useEffect(() => {
    const view = viewRef.current;
    if (!view || pendingRef.current !== undefined) return;
    const current = view.state.doc.toString();
    if (current !== sceneText) view.dispatch({ changes: minimalChange(current, sceneText), annotations: External.of(true) });
  }, [sceneText]);

  // The linter only re-runs when the code changes (forceLinting does nothing once it has run); refresh it when My sounds changes or finishes loading.
  useEffect(() => {
    viewRef.current?.dispatch({ effects: RefreshLint.of(null) });
  }, [files, images, filesReady]);

  const flash = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(null), 2500);
  };

  const copy = async (text: string, what: string) => {
    flash((await copyText(text)) ? `${what} copied` : 'Copy failed: the browser blocked the clipboard');
  };

  const copyJson = () => {
    try {
      void copy(JSON.stringify(parseYamlValue(sceneText), null, 2), 'JSON');
    } catch {
      flash('Fix the problems first');
    }
  };

  const open = async (file: File) => {
    const text = await file.text();
    const view = viewRef.current;
    if (view) view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, annotations: External.of(true) });
    useEditor.getState().applySceneText(text);
  };

  const jump = (problem: Located) => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ selection: { anchor: Math.min(problem.from, view.state.doc.length) }, scrollIntoView: true });
    view.focus();
  };

  return (
    <div className="code-panel">
      <div className="code-toolbar">
        <span className={`code-status${problems.length ? ' bad' : ''}`}>
          {problems.length
            ? `⚠ ${problems.length} problem${problems.length > 1 ? 's' : ''}: canvas shows the last valid version`
            : `✓ In sync${missing ? ` · ${missing} sound file${missing > 1 ? 's' : ''} not on this device` : ''}`}
        </span>
        <div className="code-actions">
          <IconButton icon="copy" title="Copy code" onClick={() => void copy(sceneText, 'Code')} />
          <IconButton icon="braces" title="Copy as JSON" onClick={copyJson} />
          <IconButton
            icon="download"
            title="Download .scene.yaml"
            onClick={() => downloadBlob(new Blob([sceneText], { type: 'text/yaml' }), exportFileName(projectName).replace(/\.mp4$/, '.scene.yaml'))}
          />
          <IconButton icon="folder-open" title="Open a .yaml or .json file" onClick={() => fileRef.current?.click()} />
          <input
            ref={fileRef}
            type="file"
            accept=".yaml,.yml,.json"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void open(file);
              event.target.value = '';
            }}
          />
        </div>
      </div>
      <div className="code-editor" ref={hostRef} />
      {problems.length > 0 && (
        <ul className="code-problems">
          {problems.map((problem, i) => (
            <li key={i}>
              <button type="button" onClick={() => jump(problem)}>
                <span className="line">line {problem.line}</span>
                {problem.message}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="code-footer">
        <button type="button" className="btn ai-btn" aria-label="Use with AI" onClick={() => useAiDrawer.getState().setOpen(true)}>
          <Icon name="sparkles" size={14} />
          Use with AI
        </button>
        <span className="muted">{notice ?? 'Let any AI write the scene: get the skill, describe it, paste the answer.'}</span>
      </div>
    </div>
  );
}
