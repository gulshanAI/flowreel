import { useEffect, useMemo, useRef, useSyncExternalStore, type DragEvent } from 'react';
import { Group, Layer, Line, Rect, Stage, Transformer } from 'react-konva';
import type Konva from 'konva';
import { useEditor } from '../store/useEditor';
import { resolveItem } from '../engine/resolveItem';
import { describeItem, drawContext } from '../render/describe';
import { moveLink } from '../model/links';
import { getIconImage, iconImagesVersion, subscribeIconImages } from '../icons/iconImages';
import { hasLibraryDrag, readLibraryDrag } from '../panels/libraryDrag';
import { useElementSize } from '../ui/useElementSize';
import { NodeView } from './NodeView';
import { dragPatch, transformPatch } from './transformMath';
import { acceptBox } from './boundBox';
import type { Item } from '../model/types';

const PADDING = 32;
const ACCENT = '#f5a524';

function anchorsFor(item: Item): string[] {
  if (item.type === 'text' || item.type === 'icon') return ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
  return ['top-left', 'top-center', 'top-right', 'middle-left', 'middle-right', 'bottom-left', 'bottom-center', 'bottom-right'];
}

export function EditorStage() {
  const project = useEditor((s) => s.project);
  const time = useEditor((s) => s.time);
  const selectedId = useEditor((s) => s.selectedId);
  const { select, updateItem, addItem, setPlaying } = useEditor.getState();
  useSyncExternalStore(subscribeIconImages, iconImagesVersion);

  const wrapRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(wrapRef);
  const scale =
    size.width > 0 && size.height > 0
      ? Math.max(0.01, Math.min((size.width - PADDING * 2) / project.width, (size.height - PADDING * 2) / project.height))
      : 0;
  const originX = (size.width - project.width * scale) / 2;
  const originY = (size.height - project.height * scale) / 2;

  const groupRefs = useRef(new Map<string, Konva.Group>());
  const transformerRef = useRef<Konva.Transformer>(null);
  const selected = project.items.find((item) => item.id === selectedId) ?? null;
  const ctx = useMemo(() => drawContext(project, getIconImage), [project]);

  // Item groups mount/unmount as the playhead moves, so re-attach the transformer after every render.
  useEffect(() => {
    const transformer = transformerRef.current;
    if (!transformer) return;
    const node = selected && !selected.link ? groupRefs.current.get(selected.id) : undefined;
    transformer.nodes(node ? [node] : []);
    transformer.getLayer()?.batchDraw();
  });

  const toProjectPoint = (clientX: number, clientY: number) => {
    const rect = wrapRef.current!.getBoundingClientRect();
    return { x: (clientX - rect.left - originX) / scale, y: (clientY - rect.top - originY) / scale };
  };

  const onDrop = (event: DragEvent) => {
    const data = readLibraryDrag(event.dataTransfer);
    if (!data || scale === 0) return;
    event.preventDefault();
    addItem(data.type, { center: toProjectPoint(event.clientX, event.clientY), iconName: data.iconName });
  };

  return (
    <div
      className="stage-wrap"
      ref={wrapRef}
      onDragOver={(event) => {
        if (hasLibraryDrag(event.dataTransfer)) event.preventDefault();
      }}
      onDrop={onDrop}
    >
      {scale > 0 && (
        <Stage
          width={size.width}
          height={size.height}
          onMouseDown={(event) => {
            if (event.target === event.target.getStage()) select(null);
          }}
        >
          <Layer>
            <Group x={originX} y={originY} scaleX={scale} scaleY={scale}>
              <Rect
                width={project.width}
                height={project.height}
                fill={project.background}
                shadowColor="black"
                shadowBlur={40}
                shadowOpacity={0.6}
                onMouseDown={() => select(null)}
              />
              <Group clipX={0} clipY={0} clipWidth={project.width} clipHeight={project.height}>
                {project.items.map((item) => {
                  const resolved = resolveItem(item, time);
                  if (!resolved.visible) return null;
                  const { group, children, hitBox, hitPath } = describeItem(item, resolved, ctx);
                  return (
                    <Group
                      key={item.id}
                      {...group}
                      ref={(node) => {
                        if (node) groupRefs.current.set(item.id, node);
                        else groupRefs.current.delete(item.id);
                      }}
                      draggable={!item.link || ('point' in item.link.from && 'point' in item.link.to)}
                      onMouseDown={() => select(item.id)}
                      onDragStart={() => {
                        setPlaying(false);
                        select(item.id);
                      }}
                      onDragEnd={(event) => {
                        if (item.link) {
                          updateItem(item.id, { link: moveLink(item.link, event.target.x() - group.x, event.target.y() - group.y) });
                          return;
                        }
                        updateItem(item.id, dragPatch(item, resolved, event.target.x(), event.target.y()));
                      }}
                      onTransformEnd={(event) => {
                        const node = event.target;
                        const patch = transformPatch(item, resolved, {
                          x: node.x(),
                          y: node.y(),
                          scaleX: node.scaleX(),
                          scaleY: node.scaleY(),
                          rotation: node.rotation(),
                        });
                        // react-konva only re-applies props that changed; scale props didn't, so reset by hand.
                        node.scaleX(resolved.scale);
                        node.scaleY(resolved.scale);
                        updateItem(item.id, patch);
                      }}
                    >
                      {hitPath ? (
                        <Line points={hitPath} stroke="transparent" strokeWidth={1} hitStrokeWidth={14 / scale} />
                      ) : (
                        <Rect {...hitBox} fill="transparent" />
                      )}
                      {children.map((child, index) => (
                        <NodeView key={index} desc={child} />
                      ))}
                    </Group>
                  );
                })}
              </Group>
            </Group>
            <Transformer
              ref={transformerRef}
              enabledAnchors={selected ? anchorsFor(selected) : []}
              keepRatio={selected?.type === 'text' || selected?.type === 'icon'}
              flipEnabled={false}
              rotateAnchorOffset={28}
              anchorSize={9}
              anchorStroke={ACCENT}
              anchorFill="#111111"
              borderStroke={ACCENT}
              boundBoxFunc={acceptBox}
              onMouseDown={(event) => {
                event.cancelBubble = true;
              }}
            />
          </Layer>
        </Stage>
      )}
    </div>
  );
}
