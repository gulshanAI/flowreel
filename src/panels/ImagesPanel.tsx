import { useEffect, useRef, useState } from 'react';
import { fileStore, useFiles } from '../assets/files';
import { IMAGE_ACCEPT, usedImages } from '../model/image';
import { addImageFiles } from '../images/addImages';
import { useEditor } from '../store/useEditor';
import { Icon } from '../ui/Icon';
import { IconButton } from '../ui/IconButton';
import { startLibraryDrag } from './libraryDrag';

/** A picture's thumbnail, from its bytes on this device. */
function Thumb({ name }: { name: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    let made: string | null = null;
    void fileStore()
      .get(name)
      .then((record) => {
        if (!alive || !record) return;
        made = URL.createObjectURL(record.blob);
        setUrl(made);
      });
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [name]);
  return url ? <img src={url} alt="" draggable={false} /> : <Icon name="image" size={20} />;
}

/** My images: upload pictures (each goes on the canvas too), click or drag one to add it, remove it. */
export function ImagesPanel({ draggable = true, onAdded }: { draggable?: boolean; onAdded?: () => void }) {
  const images = useFiles((s) => s.images);
  const fallback = useFiles((s) => s.fallback);
  const mayClear = useFiles((s) => s.mayClear);
  const [problem, setProblem] = useState<string | null>(null);
  const uploadRef = useRef<HTMLInputElement>(null);

  const upload = async (list: FileList) => {
    setProblem(null);
    const problems = await addImageFiles(Array.from(list));
    if (problems.length) setProblem(problems.join(' · '));
    if (problems.length < list.length) onAdded?.();
  };

  const add = (name: string) => {
    useEditor.getState().addItem('image', { imageFile: name });
    onAdded?.();
  };

  const remove = (name: string) => {
    const used = usedImages(useEditor.getState().project).includes(name);
    const question = used
      ? `Remove ${name} from My images? This project uses it; it shows as missing until you add the file again.`
      : `Remove ${name} from My images?`;
    if (window.confirm(question)) void useFiles.getState().remove(name);
  };

  return (
    <div className="images">
      <h3 className="panel-title">My images</h3>
      <div className="sounds-actions">
        <button type="button" className="btn" onClick={() => uploadRef.current?.click()}>
          <Icon name="upload" size={14} />
          Upload
        </button>
        <input
          ref={uploadRef}
          type="file"
          accept={IMAGE_ACCEPT}
          multiple
          hidden
          onChange={(event) => {
            if (event.target.files) void upload(event.target.files);
            event.target.value = '';
          }}
        />
      </div>
      {problem && <p className="hint error">{problem}</p>}
      {fallback && <p className="hint">This browser isn't keeping files: they last until you close the page. Save a project file to keep them.</p>}
      {!fallback && mayClear && <p className="hint">The browser may clear these files. Save a project file to keep a copy.</p>}
      <div className="image-grid">
        {images.map((image) => (
          <div key={image.name} className="image-tile">
            <button
              type="button"
              className="image-thumb"
              title={`Add ${image.name} (click, or drag onto the canvas)`}
              draggable={draggable}
              onDragStart={draggable ? (event) => startLibraryDrag(event.dataTransfer, { type: 'image', imageFile: image.name }) : undefined}
              onClick={() => add(image.name)}
            >
              <Thumb name={image.name} />
            </button>
            <span className="image-name">{image.name}</span>
            <IconButton icon="trash" title={`Remove ${image.name}`} onClick={() => remove(image.name)} />
          </div>
        ))}
      </div>
      {images.length === 0 && <p className="hint">Upload a logo, a screenshot or a GIF, drop one on the canvas, or paste one with ⌘V. They stay on this device.</p>}
    </div>
  );
}
