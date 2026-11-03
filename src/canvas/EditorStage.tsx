import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type DragEvent } from 'react';
import { Arrow, Circle, Group, Layer, Line, Rect, Shape, Stage, Transformer } from 'react-konva';
import type Konva from 'konva';
import { useEditor } from '../store/useEditor';
import { resolveItem } from '../engine/resolveItem';
import { backdropOpacity, describeItem, drawContext, frameAt, linkPath } from '../render/describe';
import { patternShapeConfig } from '../render/pattern';
import { boundsOf, contains, inflate, NORMAL, sidePoint, SIDES } from '../render/geometry';
import { flatten, pointAlong } from '../render/paths';
import { routePath } from '../render/routing';
import { addImageFiles } from '../images/addImages';
import { useNotice } from '../ui/notices';
import { getImage, imagesVersion, subscribeImages } from '../images/images';
import { getIconImage, iconImagesVersion, subscribeIconImages } from '../icons/iconImages';
import { hasLibraryDrag, hasSoundDrag, readLibraryDrag, readSoundDrag } from '../panels/libraryDrag';
import { useElementSize } from '../ui/useElementSize';
import { useTouch } from '../ui/useMediaQuery';
import { linkLabel } from '../model/createItem';
import { projectLook } from '../model/theme';
import { defaultRoute, moveLink, withEnd } from '../model/links';
import { round2 } from '../model/math';
import { sourceFromName } from '../model/sound';
import { NodeView } from './NodeView';
import { dragEdit, motionPath, transformEdit } from './moveEdit';
import { editTarget, ridersOf } from '../engine/move';
import { effectiveProject, isCaption, stepEditTarget } from '../engine/steps';
import { stepDragEdit, stepTransformEdit, type StepEdit } from './stepEdit';
import { acceptBox } from './boundBox';
import { FIT_VIEW, isFit, pinchView, viewTransform, type Pinch, type View } from './viewMath';
import { Icon } from '../ui/Icon';
import type { Item, Link, LinkEnd, Point, Project, Side } from '../model/types';

const ACCENT = '#f5a524';
const DARK = '#111111';
// Screen pixels; divided by the zoom so they look the same at any canvas size. Fingers get bigger targets.
// Dots sit dotOffset outside each side, clear of the transformer's resize handles on the side; on touch they span
// 14–34 px out, below the rotate anchor at 40–56 px.
const MOUSE_SIZES = { dot: 6, dotOffset: 14, handle: 7, snap: 18, anchor: 9, rotate: 28 };
const TOUCH_SIZES = { dot: 10, dotOffset: 24, handle: 12, snap: 28, anchor: 16, rotate: 48 };
const HIT_BAND = 14;
const MIN_DRAG = 3;
const MIN_CREATE_DRAG = 30;

/** What a dragged end would attach to: an item, at a side if the pointer is on one of its dots. */
interface Target {
  item: string;
  side?: Side;
}

type Gesture =
  | { kind: 'connect'; from: { item: string; side: Side }; pointer: Point; target?: Target; moved: number }
  | { kind: 'end'; linkId: string; end: 'from' | 'to'; pointer: Point; target?: Target; moved: number };

const asEnd = (target: Target): LinkEnd => (target.side ? { item: target.item, side: target.side } : { item: target.item });
const roundPoint = ([x, y]: Point): Point => [round2(x), round2(y)];

/** A line or arrow with one end moved; a route still at its default follows the default for the new ends. */
function relink(link: Link, which: 'from' | 'to', end: LinkEnd): Link {
  const next = withEnd(link, which, end);
  const route = link.route === defaultRoute(link.from, link.to) ? defaultRoute(next.from, next.to) : link.route;
  return { ...next, route };
}

/** `scaling`: the gesture edits a move, whose scale is uniform about the centre, so only corners make sense. */
function anchorsFor(item: Item, scaling: boolean): string[] {
  if (scaling || item.type === 'text' || item.type === 'icon' || item.image?.shape === 'circle') return ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
  return ['top-left', 'top-center', 'top-right', 'middle-left', 'middle-right', 'bottom-left', 'bottom-center', 'bottom-right'];
}

/** The saved project with a pending gesture applied (the item patched, or the steps replaced); undefined when it changes nothing. */
function pendingProject(project: Project, id: string, edit: { patch?: Partial<Item>; steps?: Project['steps']; refused?: string }): Project | undefined {
  if (edit.refused) return undefined;
  if (edit.steps) return { ...project, steps: edit.steps };
  if (edit.patch) return { ...project, items: project.items.map((item) => (item.id === id ? { ...item, ...edit.patch } : item)) };
  return undefined;
}

const setCursor = (event: Konva.KonvaEventObject<MouseEvent>, cursor: string) => {
  const stage = event.target.getStage();
  if (stage) stage.container().style.cursor = cursor;
};

export function EditorStage() {
  const project = useEditor((s) => s.project);
  const time = useEditor((s) => s.time);
  const selectedId = useEditor((s) => s.selectedId);
  const { select, updateItem, addItem, setPlaying, connect, connectToNew, setTime } = useEditor.getState();
  useSyncExternalStore(subscribeIconImages, iconImagesVersion);
  useSyncExternalStore(subscribeImages, imagesVersion);
  const touch = useTouch();
  const sizes = touch ? TOUCH_SIZES : MOUSE_SIZES;

  const wrapRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(wrapRef);
  const [view, setView] = useState<View>(FIT_VIEW);
  const { scale, originX, originY } = viewTransform(view, size, project);
  // A new canvas size starts from the fit view.
  useEffect(() => setView(FIT_VIEW), [project.width, project.height]);
  /** Screen pixels in canvas units. */
  const px = (screen: number) => screen / scale;

  // While an item is dragged, its arrows re-route from where the drag would put it; the store changes once, on release.
  // `project` is the saved project with the drag applied; drawContext puts the steps on top of it, so a dragged item keeps its step timing.
  const [moving, setMoving] = useState<{ id: string; project: Project } | null>(null);
  const ctx = useMemo(() => drawContext(moving?.project ?? project, getIconImage, getImage, true), [project, moving]);
  const timingCtx = useMemo(() => (moving ? drawContext(project, getIconImage, getImage, true) : ctx), [project, moving, ctx]);
  const shown = useMemo(() => effectiveProject(project), [project]);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const [labelEdit, setLabelEdit] = useState<{ id: string; value: string; x: number; y: number } | null>(null);
  const cancelLabel = useRef(false);
  const [note, setNote] = useState<string | null>(null);
  const noteTimer = useRef<number | undefined>(undefined);
  const showNote = (text: string) => {
    window.clearTimeout(noteTimer.current);
    setNote(text);
    noteTimer.current = window.setTimeout(() => setNote(null), 2500);
  };
  useEffect(() => () => window.clearTimeout(noteTimer.current), []);
  const lineName = (id: string) => live.current.project.items.find((other) => other.id === id)?.name ?? id;

  const groupRefs = useRef(new Map<string, Konva.Group>());
  const transformerRef = useRef<Konva.Transformer>(null);
  const selected = project.items.find((item) => item.id === selectedId) ?? null;
  /** The selected item as steps show it (its timing comes from them). */
  const shownSelected = selected ? (shown.items.find((item) => item.id === selected.id) ?? selected) : null;
  /** The transform handles edit a move or a step's change (not the item itself): corners only, uniform about the centre. */
  const selectedStepTarget = selected && !selected.link ? stepEditTarget(project, selected.id, time) : undefined;
  const editingMove = !!selected && !selected.link && (selectedStepTarget ? selectedStepTarget.kind === 'step' : editTarget(selected, time).kind !== 'item');

  // Gesture handlers run outside React's render; they read the latest values from here.
  const live = useRef({ project, shown, time, scale, originX, originY, sizes, view, size, ctx });
  live.current = { project, shown, time, scale, originX, originY, sizes, view, size, ctx };
  /** The item's box at the playhead, with its moves. */
  const boxAt = (item: Item, t = live.current.time) => live.current.ctx.bounds(item.id, t) ?? boundsOf(item);

  // Item groups mount/unmount as the playhead moves, so re-attach the transformer after every render.
  useEffect(() => {
    const transformer = transformerRef.current;
    if (!transformer) return;
    const node = selected && !selected.link ? groupRefs.current.get(selected.id) : undefined;
    transformer.nodes(node ? [node] : []);
    transformer.getLayer()?.batchDraw();
  });

  const toCanvas = (clientX: number, clientY: number): Point => {
    const rect = wrapRef.current!.getBoundingClientRect();
    const { originX: ox, originY: oy, scale: s } = live.current;
    return [(clientX - rect.left - ox) / s, (clientY - rect.top - oy) / s];
  };

  /** The topmost visible item (not a line) under a canvas point, with a small margin around it. */
  const itemAt = (point: Point, exclude?: string | ReadonlySet<string>): Item | undefined => {
    const { shown: p, time: t, scale: s, sizes: z } = live.current;
    for (let i = p.items.length - 1; i >= 0; i--) {
      const item = p.items[i];
      if (item.link || isCaption(item.id) || (typeof exclude === 'string' ? item.id === exclude : exclude?.has(item.id)) || !resolveItem(item, t).visible) continue;
      if (contains(inflate(boxAt(item), (z.dotOffset + z.dot + 4) / s), point)) return item;
    }
    return undefined;
  };

  const targetAt = (point: Point, exclude?: string | ReadonlySet<string>): Target | undefined => {
    const item = itemAt(point, exclude);
    if (!item) return undefined;
    const bounds = boxAt(item);
    const side = SIDES.find((s) => {
      const [x, y] = sidePoint(bounds, s);
      return Math.hypot(x - point[0], y - point[1]) <= live.current.sizes.snap / live.current.scale;
    });
    return side ? { item: item.id, side } : { item: item.id };
  };

  const finishGesture = (g: Gesture) => {
    if (g.moved < MIN_DRAG) return;
    if (g.kind === 'connect') {
      if (g.target) connect({ item: g.from.item, side: g.from.side }, asEnd(g.target));
      else if (g.moved >= MIN_CREATE_DRAG) connectToNew(g.from, roundPoint(g.pointer));
      return;
    }
    const item = live.current.project.items.find((other) => other.id === g.linkId);
    if (!item?.link) return;
    const other = g.end === 'from' ? item.link.to : item.link.from;
    // Both ends on one item is refused: dropping on the other end's item changes nothing.
    if (!g.target && 'item' in other && itemAt(g.pointer)?.id === other.item) return;
    updateItem(item.id, { link: relink(item.link, g.end, g.target ? asEnd(g.target) : { point: roundPoint(g.pointer) }) });
  };

  /** Cancels the connect or end gesture in progress, if any. */
  const cancelGesture = useRef<(() => void) | null>(null);

  /** Follows the pointer until release (commit), or Esc or a pointer cancel (nothing changes). The store only changes on commit: one undo step. */
  const runGesture = (start: Gesture, event: PointerEvent) => {
    setPlaying(false);
    setHoverId(null);
    const startX = event.clientX;
    const startY = event.clientY;
    let exclude: string | ReadonlySet<string> | undefined;
    if (start.kind === 'connect') exclude = start.from.item;
    else {
      const link = live.current.project.items.find((item) => item.id === start.linkId)?.link;
      const other = link && (start.end === 'from' ? link.to : link.from);
      // The other end's item, and the items that travel along this line (a line can't attach to its own riders).
      const skip = ridersOf(live.current.project.items, start.linkId);
      if (other && 'item' in other) skip.add(other.item);
      exclude = skip;
    }
    let current = start;
    setGesture(current);
    const move = (e: PointerEvent) => {
      if (e.pointerId !== event.pointerId) return;
      const pointer = toCanvas(e.clientX, e.clientY);
      const moved = Math.max(current.moved, Math.hypot(e.clientX - startX, e.clientY - startY));
      current = { ...current, pointer, target: targetAt(pointer, exclude), moved };
      setGesture(current);
    };
    const stop = (commit: boolean) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key);
      cancelGesture.current = null;
      setGesture(null);
      if (commit) finishGesture(current);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId === event.pointerId) stop(true);
    };
    const cancel = (e: PointerEvent) => {
      if (e.pointerId === event.pointerId) stop(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') stop(false);
    };
    cancelGesture.current = () => stop(false);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key);
  };

  /** True from a second finger landing until every finger lifts: meanwhile the canvas only zooms and pans. */
  const pinching = useRef(false);
  useEffect(() => {
    const wrap = wrapRef.current!;
    const points = new Map<number, Point>();
    let pinch: { ids: [number, number]; start: Pinch } | null = null;
    const local = (event: PointerEvent): Point => {
      const rect = wrap.getBoundingClientRect();
      return [event.clientX - rect.left, event.clientY - rect.top];
    };
    const span = (a: Point, b: Point) => ({ mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as Point, dist: Math.hypot(a[0] - b[0], a[1] - b[1]) });
    // Capture-phase listeners on the wrapper see each finger before Konva; stopping them keeps Konva from dragging or selecting.
    const down = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') return;
      // The only finger down: anything still tracked is stale. A lift can land outside the wrapper (and be missed) when the
      // canvas goes away under a finger, for example while the sheet is dragged to full height.
      if (event.isPrimary) {
        points.clear();
        pinch = null;
        pinching.current = false;
      }
      points.set(event.pointerId, local(event));
      if (pinching.current) {
        event.stopPropagation();
        return;
      }
      if (points.size < 2) return;
      event.stopPropagation();
      pinching.current = true;
      // Whatever the first finger began is undone: a drag or resize snaps back, a new arrow is dropped.
      for (const node of groupRefs.current.values()) if (node.isDragging()) node.stopDrag();
      transformerRef.current?.stopTransform();
      cancelGesture.current?.();
      const [a, b] = [...points.keys()];
      pinch = { ids: [a, b], start: { view: live.current.view, ...span(points.get(a)!, points.get(b)!) } };
    };
    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'touch' || !points.has(event.pointerId)) return;
      points.set(event.pointerId, local(event));
      if (!pinching.current) return;
      event.stopPropagation();
      const a = pinch && points.get(pinch.ids[0]);
      const b = pinch && points.get(pinch.ids[1]);
      if (!pinch || !a || !b) return;
      const { mid, dist } = span(a, b);
      setView(pinchView(pinch.start, mid, dist, live.current.size, live.current.project));
    };
    const up = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') return;
      points.delete(event.pointerId);
      if (!pinching.current) return;
      event.stopPropagation();
      pinch = null; // Lifting either finger ends the zoom; the rest of the touch does nothing.
      if (points.size === 0) pinching.current = false;
    };
    const touch = (event: TouchEvent) => {
      if (pinching.current || event.touches.length > 1) event.stopPropagation();
    };
    const pointerTypes = [
      ['pointerdown', down],
      ['pointermove', move],
      ['pointerup', up],
      ['pointercancel', up],
    ] as const;
    const touchTypes = ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const;
    for (const [type, listener] of pointerTypes) wrap.addEventListener(type, listener, true);
    for (const type of touchTypes) wrap.addEventListener(type, touch, true);
    return () => {
      for (const [type, listener] of pointerTypes) wrap.removeEventListener(type, listener, true);
      for (const type of touchTypes) wrap.removeEventListener(type, touch, true);
    };
  }, []);

  const previewPath = useMemo((): Point[] => {
    if (!gesture) return [];
    if (gesture.kind === 'connect') {
      const fromBounds = ctx.bounds(gesture.from.item, time);
      if (!fromBounds) return [];
      const targetBounds = gesture.target && ctx.bounds(gesture.target.item, time);
      const to = targetBounds ? { bounds: targetBounds, side: gesture.target!.side } : { point: gesture.pointer };
      // Like the arrow it will become, it routes around what is on screen now.
      const obstacles = ctx.during ? ctx.during(time, time + 0.01, time) : ctx.obstacles;
      return routePath({ from: { bounds: fromBounds, side: gesture.from.side }, to, route: 'elbow', obstacles });
    }
    const item = project.items.find((other) => other.id === gesture.linkId);
    if (!item?.link) return [];
    const end = gesture.target ? asEnd(gesture.target) : { point: gesture.pointer };
    return linkPath({ ...item, link: relink(item.link, gesture.end, end) }, ctx, time);
  }, [gesture, ctx, project.items, time]);

  const selectedPath = useMemo(() => (selected?.link && !gesture ? linkPath(selected, ctx, time) : []), [selected, ctx, gesture, time]);
  // Step-aware, so a step's changes show their route too.
  const route = useMemo(
    () => (shownSelected && !shownSelected.link && shownSelected.moves?.length && !gesture ? motionPath(shownSelected, ctx, time) : undefined),
    [shownSelected, ctx, time, gesture],
  );
  // Touch has no hover: the selected item, if on screen now, shows its dots instead.
  const hovered = hoverId ? project.items.find((item) => item.id === hoverId && !item.link) : undefined;
  const touchDots = touch && selected && !selected.link && shownSelected && resolveItem(shownSelected, time).visible ? selected : undefined;
  const dotItem = gesture || moving ? undefined : (hovered ?? touchDots);
  const targetItem = gesture?.target ? project.items.find((item) => item.id === gesture.target!.item) : undefined;

  const openLabelEditor = (item: Item) => {
    const path = linkPath(item, ctx, live.current.time);
    if (path.length < 2) return;
    const [x, y] = pointAlong(path, 0.5);
    setLabelEdit({ id: item.id, value: item.text?.content ?? '', x: originX + x * scale, y: originY + y * scale });
  };

  const commitLabel = (id: string, value: string) => {
    const item = live.current.project.items.find((other) => other.id === id);
    if (!item) return;
    const content = value.trim();
    if ((item.text?.content ?? '') === content) return;
    const { theme, font } = projectLook(live.current.project);
    updateItem(id, { text: content ? { ...(item.text ?? linkLabel('', undefined, theme, font)), content } : undefined });
  };

  /** Applies what a gesture on a step-controlled item changed. False when nothing changed (refused, or off screen): the node goes back. */
  const applyStepEdit = (id: string, edit: StepEdit): boolean => {
    if (edit.refused) {
      showNote(edit.refused);
      return false;
    }
    if (!edit.patch && !edit.steps) return false;
    if (edit.patch && !Object.keys(edit.patch).length) return false;
    const t = live.current.time;
    if (edit.patch) updateItem(id, edit.patch);
    if (edit.steps) useEditor.getState().setSteps(edit.steps);
    if (edit.jumpTo !== undefined && Math.abs(edit.jumpTo - t) > 1e-6) setTime(edit.jumpTo);
    return true;
  };

  const onDrop = (event: DragEvent) => {
    const sound = readSoundDrag(event.dataTransfer);
    if (sound) {
      event.preventDefault();
      const item = itemAt(toCanvas(event.clientX, event.clientY));
      if (item) updateItem(item.id, { sounds: { ...item.sounds, in: { source: sourceFromName(sound), volume: 1 } } });
      return;
    }
    const dropped = Array.from(event.dataTransfer.files);
    if (dropped.length && scale > 0) {
      event.preventDefault();
      const [x, y] = toCanvas(event.clientX, event.clientY);
      void addImageFiles(dropped, { x, y }).then((problems) => {
        if (problems.length) useNotice.getState().show(problems.join(' · '));
      });
      return;
    }
    const data = readLibraryDrag(event.dataTransfer);
    if (!data || scale === 0) return;
    event.preventDefault();
    const [x, y] = toCanvas(event.clientX, event.clientY);
    addItem(data.type, { center: { x, y }, iconName: data.iconName, imageFile: data.imageFile });
  };

  return (
    <div
      className="stage-wrap"
      ref={wrapRef}
      onDragOver={(event) => {
        if (hasLibraryDrag(event.dataTransfer) || hasSoundDrag(event.dataTransfer) || event.dataTransfer.types.includes('Files')) event.preventDefault();
      }}
      onDrop={onDrop}
    >
      {scale > 0 && (
        <Stage
          width={size.width}
          height={size.height}
          onPointerDown={(event) => {
            if (event.target === event.target.getStage()) select(null);
          }}
          onMouseMove={(event) => {
            if (gesture || moving) return;
            const id = itemAt(toCanvas(event.evt.clientX, event.evt.clientY))?.id ?? null;
            if (id !== hoverId) setHoverId(id);
          }}
          onMouseLeave={() => setHoverId(null)}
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
                onPointerDown={() => select(null)}
              />
              <Group clipX={0} clipY={0} clipWidth={project.width} clipHeight={project.height}>
                {project.pattern && <Shape {...patternShapeConfig(project, time, backdropOpacity(timingCtx, time))} />}
                {shown.items.map((item) => {
                  // Loop timing (when dots arrive) comes from the saved project, so it holds still while an item is dragged.
                  const resolved = frameAt(item, time, timingCtx);
                  if (!resolved.visible) return null;
                  const { group: look, children, hitBox, hitPath, behind, isolate } = describeItem(item, resolved, ctx);
                  // A see-through item that glows is drawn with its glow as one image, faded once (so the glow can't show through it).
                  const group = isolate ? { ...look, opacity: 1 } : look;
                  if (isCaption(item.id)) {
                    return (
                      <Group key={item.id} opacity={isolate ? look.opacity : 1} isolated={!!isolate} listening={false}>
                        {behind && behind.length > 0 && (
                          <Group {...group} listening={false}>
                            {behind.map((child, index) => (
                              <NodeView key={index} desc={child} />
                            ))}
                          </Group>
                        )}
                        <Group {...group} listening={false} draggable={false}>
                          {children.map((child, index) => (
                            <NodeView key={index} desc={child} />
                          ))}
                        </Group>
                      </Group>
                    );
                  }
                  return (
                    <Group key={item.id} opacity={isolate ? look.opacity : 1} isolated={!!isolate}>
                      {behind && behind.length > 0 && (
                        <Group {...group} listening={false}>
                          {behind.map((child, index) => (
                            <NodeView key={index} desc={child} />
                          ))}
                        </Group>
                      )}
                      <Group
                        {...group}
                        ref={(node) => {
                          if (node) groupRefs.current.set(item.id, node);
                          else groupRefs.current.delete(item.id);
                        }}
                        // Not while a connect or end gesture runs: the press's follow-up mousedown/touchstart lands after the
                        // dot or handle it started on is gone, on whatever is underneath.
                        draggable={!gesture && (!item.link || ('point' in item.link.from && 'point' in item.link.to))}
                        onPointerDown={() => select(item.id)}
                        onDblClick={() => {
                          if (item.link) openLabelEditor(item);
                        }}
                        onDblTap={() => {
                          if (item.link) openLabelEditor(item);
                        }}
                        onDragStart={() => {
                          setPlaying(false);
                          setHoverId(null);
                          select(item.id);
                        }}
                        onDragMove={(event) => {
                          if (item.link) return;
                          if (stepEditTarget(project, item.id, time)) {
                            const edit = stepDragEdit(project, item, resolved, time, event.target.x(), event.target.y(), lineName);
                            const pending = pendingProject(project, item.id, edit);
                            if (pending) setMoving({ id: item.id, project: pending });
                            return;
                          }
                          const edit = dragEdit(item, resolved, time, event.target.x(), event.target.y(), lineName);
                          if (!edit.refused) setMoving({ id: item.id, project: pendingProject(project, item.id, edit)! });
                        }}
                        onDragEnd={(event) => {
                          setMoving(null);
                          if (pinching.current) {
                            event.target.position({ x: group.x, y: group.y });
                            return;
                          }
                          if (item.link) {
                            updateItem(item.id, { link: moveLink(item.link, event.target.x() - group.x, event.target.y() - group.y) });
                            return;
                          }
                          if (stepEditTarget(project, item.id, time)) {
                            const edit = stepDragEdit(project, item, resolved, time, event.target.x(), event.target.y(), lineName);
                            if (!applyStepEdit(item.id, edit)) event.target.position({ x: group.x, y: group.y });
                            return;
                          }
                          const edit = dragEdit(item, resolved, time, event.target.x(), event.target.y(), lineName);
                          if (edit.refused) {
                            event.target.position({ x: group.x, y: group.y });
                            showNote(edit.refused);
                            return;
                          }
                          updateItem(item.id, edit.patch);
                          if (edit.jumpTo !== undefined && Math.abs(edit.jumpTo - time) > 1e-6) setTime(edit.jumpTo);
                        }}
                        // Playback would keep re-applying the loop's scale and rotation over the resize.
                        onTransformStart={() => setPlaying(false)}
                        onTransformEnd={(event) => {
                          const node = event.target;
                          if (pinching.current) {
                            node.setAttrs({ x: group.x, y: group.y, rotation: group.rotation, scaleX: group.scaleX, scaleY: group.scaleY });
                            return;
                          }
                          const nodeTransform = { x: node.x(), y: node.y(), scaleX: node.scaleX(), scaleY: node.scaleY(), rotation: node.rotation() };
                          if (stepEditTarget(project, item.id, time)) {
                            const stepEdit = stepTransformEdit(project, item, resolved, time, nodeTransform, lineName);
                            node.scaleX(resolved.scale);
                            node.scaleY(resolved.scale);
                            if (!applyStepEdit(item.id, stepEdit)) node.setAttrs({ x: group.x, y: group.y, rotation: group.rotation });
                            return;
                          }
                          const edit = transformEdit(item, resolved, time, nodeTransform, lineName);
                          // react-konva only re-applies props that changed; scale props didn't, so reset by hand.
                          node.scaleX(resolved.scale);
                          node.scaleY(resolved.scale);
                          if (edit.refused || !Object.keys(edit.patch).length) {
                            node.setAttrs({ x: group.x, y: group.y, rotation: group.rotation });
                            if (edit.refused) showNote(edit.refused);
                            return;
                          }
                          updateItem(item.id, edit.patch);
                          if (edit.jumpTo !== undefined && Math.abs(edit.jumpTo - time) > 1e-6) setTime(edit.jumpTo);
                        }}
                      >
                        {hitPath ? (
                          <Line points={hitPath} stroke="transparent" strokeWidth={1} hitStrokeWidth={px(HIT_BAND)} />
                        ) : (
                          <Rect {...hitBox} fill="transparent" />
                        )}
                        {children.map((child, index) => (
                          <NodeView key={index} desc={child} />
                        ))}
                      </Group>
                    </Group>
                  );
                })}
              </Group>

              {route && (
                <Group listening={false}>
                  <Line points={flatten(route.points)} stroke={ACCENT} strokeWidth={px(2)} dash={[px(6), px(6)]} opacity={0.5} lineCap="round" lineJoin="round" />
                  {route.ends.map(([x, y], i) => (
                    <Circle key={i} x={x} y={y} radius={px(4)} fill={ACCENT} opacity={0.85} />
                  ))}
                </Group>
              )}

              {dotItem &&
                SIDES.map((side) => {
                  const [x, y] = sidePoint(boxAt(dotItem), side);
                  const [nx, ny] = NORMAL[side];
                  return (
                    <Circle
                      key={side}
                      x={x + nx * px(sizes.dotOffset)}
                      y={y + ny * px(sizes.dotOffset)}
                      radius={px(sizes.dot)}
                      fill={ACCENT}
                      stroke={DARK}
                      strokeWidth={px(1.5)}
                      onMouseEnter={(e) => setCursor(e, 'crosshair')}
                      onMouseLeave={(e) => setCursor(e, 'default')}
                      onPointerDown={(e) => {
                        e.cancelBubble = true;
                        runGesture({ kind: 'connect', from: { item: dotItem.id, side }, pointer: [x, y], moved: 0 }, e.evt);
                      }}
                    />
                  );
                })}

              {/* Drawn after the hover dots: an end handle sitting on an item's side wins over that item's dot. */}
              {selectedPath.length >= 2 && (
                <>
                  <Line points={flatten(selectedPath)} stroke={ACCENT} strokeWidth={px(2)} opacity={0.7} lineCap="round" lineJoin="round" listening={false} />
                  {(['from', 'to'] as const).map((end) => {
                    const [x, y] = end === 'from' ? selectedPath[0] : selectedPath[selectedPath.length - 1];
                    return (
                      <Circle
                        key={end}
                        x={x}
                        y={y}
                        radius={px(sizes.handle)}
                        fill={DARK}
                        stroke={ACCENT}
                        strokeWidth={px(2)}
                        onMouseEnter={(e) => setCursor(e, 'crosshair')}
                        onMouseLeave={(e) => setCursor(e, 'default')}
                        onPointerDown={(e) => {
                          e.cancelBubble = true;
                          runGesture({ kind: 'end', linkId: selected!.id, end, pointer: [x, y], moved: 0 }, e.evt);
                        }}
                      />
                    );
                  })}
                </>
              )}

              {gesture && (
                <Group listening={false}>
                  {targetItem && (
                    <>
                      <Rect {...inflate(boxAt(targetItem), px(6))} stroke={ACCENT} strokeWidth={px(2)} cornerRadius={px(8)} />
                      {SIDES.map((side) => {
                        const [x, y] = sidePoint(boxAt(targetItem), side);
                        const snapped = gesture.target?.side === side;
                        return <Circle key={side} x={x} y={y} radius={px(snapped ? 8 : 5)} fill={snapped ? ACCENT : DARK} stroke={ACCENT} strokeWidth={px(1.5)} />;
                      })}
                    </>
                  )}
                  {previewPath.length >= 2 && (
                    <Arrow
                      points={flatten(previewPath)}
                      stroke={ACCENT}
                      fill={ACCENT}
                      strokeWidth={px(2.5)}
                      dash={[px(8), px(6)]}
                      pointerLength={px(10)}
                      pointerWidth={px(10)}
                      lineCap="round"
                      lineJoin="round"
                    />
                  )}
                </Group>
              )}
            </Group>
            <Transformer
              ref={transformerRef}
              enabledAnchors={selected ? anchorsFor(selected, editingMove) : []}
              keepRatio={selected?.type === 'text' || selected?.type === 'icon' || selected?.type === 'image' || editingMove}
              centeredScaling={editingMove}
              flipEnabled={false}
              rotateAnchorOffset={sizes.rotate}
              anchorSize={sizes.anchor}
              anchorStroke={ACCENT}
              anchorFill={DARK}
              borderStroke={ACCENT}
              boundBoxFunc={acceptBox}
              onPointerDown={(event) => {
                event.cancelBubble = true;
              }}
            />
          </Layer>
        </Stage>
      )}
      {note && <div className="stage-note">{note}</div>}
      {labelEdit && (
        <input
          className="label-editor"
          style={{ left: labelEdit.x, top: labelEdit.y }}
          autoFocus
          value={labelEdit.value}
          placeholder="Label"
          aria-label="Line label"
          onChange={(e) => setLabelEdit({ ...labelEdit, value: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              cancelLabel.current = true;
              e.currentTarget.blur();
            }
          }}
          onBlur={() => {
            if (!cancelLabel.current) commitLabel(labelEdit.id, labelEdit.value);
            cancelLabel.current = false;
            setLabelEdit(null);
          }}
        />
      )}
      {!isFit(view) && (
        <button type="button" className="btn fit-btn" aria-label="Fit canvas" title="Fit the canvas to the screen" onClick={() => setView(FIT_VIEW)}>
          <Icon name="scan" size={14} />
          Fit
        </button>
      )}
    </div>
  );
}
