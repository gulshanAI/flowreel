import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './app/App';
import { useFiles } from './assets/files';
import { syncImageSizes } from './images/sync';
import { ensureFonts } from './render/fonts';
import { useEditor } from './store/useEditor';
import { saveProject, saveSceneText } from './store/persistence';

let saveTimer: number | undefined;
useEditor.subscribe((state, previous) => {
  if (state.project === previous.project && state.sceneText === previous.sceneText) return;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    const { project, sceneText } = useEditor.getState();
    saveProject(project);
    saveSceneText(sceneText);
  }, 300);
});

void useFiles.getState().init();

// A picture that arrives (My images read, or a picture added) sizes the images that name it without a size.
useFiles.subscribe((state, previous) => {
  if (state.images !== previous.images) syncImageSizes();
});

// Render only once Inter is loaded: canvas text and text-box measuring both depend on it.
void ensureFonts().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
