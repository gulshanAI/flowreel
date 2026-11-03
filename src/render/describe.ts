import type { Glow, Item, Link, LinkEnd, Point, Project, TextProps } from '../model/types';
import { phaseDurations, resolveItem, settledLength, settledTime, type Resolved } from '../engine/resolveItem';
import { applyLoop, type LoopTiming } from '../engine/loop';
import { applyGlow, FOCUS_DIM, focusAt, NO_FOCUS, type Focus, type GlowTiming } from '../engine/glow';
import { ease } from '../engine/easing';
import { PALETTE } from '../model/defaults';
import { levelAt, METER_LABEL_SIZE, warnColor } from '../model/meter';
import { flowArrivals, flowDots } from './flow';
import { LINE_HEIGHT, measureTextWidth, pillPadding } from '../model/textFit';
import { clamp } from '../model/math';
import { boundsOf, type Bounds, type Box } from './geometry';
import { flatten, partialPath, pathBox, pathLength, pointAlong } from './paths';
import { applyMoves, poseAt, posedItem, type MoveLookup } from '../engine/move';
import { linksTo } from '../model/links';
import { effectiveProject, stepSpans } from '../engine/steps';
import { fontFamily, type FontName } from '../model/fonts';
import { projectFont, themeOf, type Theme } from '../model/theme';
import { routePath, type RouteEnd } from './routing';
import { gifFrame, imageProgress, imageRenderSize, imageWindow, type ImageLookup } from './imageLayout';
import { imageRadius } from '../model/image';
import { defaultLabel } from '../model/createItem';

export type NodeKind = 'Rect' | 'Ellipse' | 'Line' | 'Arrow' | 'Text' | 'Image';

export interface NodeDesc {
  kind: NodeKind;
  config: Record<string, unknown>;
}

export interface GroupDesc {
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  opacity: number;
}

/** Konva-agnostic drawing description shared by the editor (react-konva) and the exporter (Konva). */
export interface ItemDesc {
  group: GroupDesc;
  /** Placed items: local coordinates, the box spans 0..width, 0..height. Lines: canvas coordinates. */
  children: NodeDesc[];
  /** Hit area in the group's coordinates; also the selection box in the editor. */
  hitBox: { x: number; y: number; width: number; height: number };
  /** Lines and arrows: the whole path, for a hit band along it. */
  hitPath?: number[];
  /** Drawn just behind the item in a group with the same transform (its glow, then ping rings), outside its selection and hit area. */
  behind?: NodeDesc[];
  /**
   * Draw `behind` and the item as one image with `group.opacity` applied once (a Konva isolated group), so a
   * see-through item doesn't show its glow copy through itself. Only set while it glows below full opacity.
   */
  isolate?: boolean;
}

export type IconLookup = (
  name: string,
  color: string,
  strokeWidth: number,
  size: number,
) => CanvasImageSource | undefined;

/** What drawing needs besides the item itself (including when other items start and dots arrive, for loops, the spotlight, for glows, and lines' paths, for moves). */
export interface DrawContext extends LoopTiming, GlowTiming, MoveLookup {
  icon: IconLookup;
  /** Pictures by name: undefined while loading, 'missing' when the device lacks them. */
  image: ImageLookup;
  /** Draw a dashed placeholder for a picture that is missing or loading (the editor), or nothing (the export). */
  placeholders: boolean;
  /** An item's box at rest, or at time `t` where its moves put it (scaled about its moved centre; rotation ignored). */
  bounds: (id: string, t?: number) => Bounds | undefined;
  /** Items that elbow lines route around. */
  obstacles: Box[];
  /** The items on screen at some point between `start` and `end` (at rest, or where their moves put them at `t`); a line only routes around those. */
  during?: (start: number, end: number, t?: number) => Box[];
  /** The length a flowing line's dots keep to: its path when they start. */
  flowLength?: (line: Item) => number;
  /** Canvas colour, behind line labels. */
  background: string;
  /** The project's theme: where drop shadows get their look. */
  theme: Theme;
  /** The scene's font, for text that has no label of its own to take one from (an unlabelled meter's percentage). */
  font: FontName;
}

export function drawContext(project: Project, icon: IconLookup, image: ImageLookup = () => undefined, placeholders = false): DrawContext {
  const shown = effectiveProject(project);
  const byId = new Map(shown.items.map((item) => [item.id, item]));
  const bounds = new Map<string, Bounds>();
  const spans = new Map<string, { start: number; end: number }>();
  const timed: { id: string; box: Bounds; start: number; end: number }[] = [];
  for (const item of shown.items) {
    spans.set(item.id, { start: item.start, end: item.end });
    if (item.link) continue;
    const box = boundsOf(item);
    bounds.set(item.id, box);
    // Items that ride lines aren't obstacles: a line would swerve around its own packets.
    if (!item.moves?.some((m) => m.along)) timed.push({ id: item.id, box, start: item.start, end: item.end });
  }
  for (const s of stepSpans(project.steps ?? [], project.duration)) spans.set(s.id, { start: s.start, end: s.end });
  // Paths at the moments moves finish are asked for again and again (where finished along-moves rest): kept. Others aren't.
  const moveEnds = new Set(shown.items.flatMap((item) => (item.moves ?? []).map((m) => m.end)));
  const paths = new Map<string, Point[] | undefined>();
  const flowLengths = new Map<string, number>();
  // Items whose pose is being worked out: asking again means a cycle (A rides a line attached to B, which rides one attached to A).
  const posing = new Set<string>();
  const boundsAt = (id: string, t?: number): Bounds | undefined => {
    const box = bounds.get(id);
    const item = byId.get(id);
    if (!box || t === undefined || !item?.moves?.length || posing.has(id)) return box;
    posing.add(id);
    try {
      const pose = poseAt(item, t, ctx);
      if (!pose) return box;
      const width = box.width * pose.scale;
      const height = box.height * pose.scale;
      return { x: pose.center[0] - width / 2, y: pose.center[1] - height / 2, width, height, round: box.round };
    } finally {
      posing.delete(id);
    }
  };
  const arrivals = new Map<string, number[]>();
  // The spotlight, worked out once per time and only when some glow has one.
  const focusing = shown.items.filter((item) => item.glow?.focus);
  let focusTime = NaN;
  let focusNow: Focus = NO_FOCUS;
  const ctx: DrawContext = {
    icon,
    image,
    placeholders,
    bounds: boundsAt,
    obstacles: timed.map((o) => o.box),
    during: (start, end, t) =>
      timed.filter((o) => o.start < end && start < o.end).map((o) => (t === undefined ? o.box : (boundsAt(o.id, t) ?? o.box))),
    background: shown.background,
    theme: themeOf(shown),
    font: projectFont(shown),
    startOf: (id) => spans.get(id)?.start,
    spanOf: (id) => spans.get(id),
    path: (lineId, t, mover) => {
      const line = byId.get(lineId);
      if (!line?.link || linksTo(line, mover)) return undefined;
      const key = `${lineId}@${t}`;
      if (paths.has(key)) return paths.get(key);
      const path = linkPath(line, ctx, t);
      const result = path.length >= 2 ? path : undefined;
      if (moveEnds.has(t)) paths.set(key, result);
      return result;
    },
    flowLength: (line) => {
      let length = flowLengths.get(line.id);
      if (length === undefined) {
        // The path's length when the dots start; if the ends overlapped then (under 1 px), the first length of 1 px or more
        // sampled every 0.1 s up to the line's end, or 0 if there never is one.
        const begin = line.start + phaseDurations(line).inDur;
        length = pathLength(linkPath(line, ctx, begin));
        for (let i = 1; length < 1 && begin + i * 0.1 <= line.end + 1e-9; i++) length = pathLength(linkPath(line, ctx, begin + i * 0.1));
        if (length < 1) length = 0;
        flowLengths.set(line.id, length);
      }
      return length;
    },
    focus: (t) => {
      if (!focusing.length) return NO_FOCUS;
      if (t !== focusTime) {
        focusTime = t;
        focusNow = focusAt(focusing, t, ctx.spanOf);
      }
      return focusNow;
    },
    // Worked out on first use, only for items whose loops react to arriving dots.
    arrivals: (id) => {
      let list = arrivals.get(id);
      if (!list) {
        list = [];
        for (const line of shown.items) {
          const flow = line.link?.flow;
          const to = line.link?.to;
          if (!flow || !to || !('item' in to) || to.item !== id) continue;
          const begin = line.start + phaseDurations(line).inDur;
          for (const a of flowArrivals(ctx.flowLength!(line), flow, flowSeed(line), dotRadius(line), line.end - begin)) {
            if (begin + a < line.end) list.push(begin + a);
          }
        }
        list.sort((a, b) => a - b);
        arrivals.set(id, list);
      }
      return list;
    },
  };
  return ctx;
}

/** How an item looks at time `t`: its in/out animation, its moves, its loop and its glow. The editor and the exporter both use it. */
export function frameAt(item: Item, t: number, ctx: DrawContext): Resolved {
  const r = resolveItem(item, t);
  const moved = r.visible && item.moves?.length ? applyMoves(item, r, poseAt(item, t, ctx)) : r;
  return applyGlow(item, applyLoop(item, moved, t, ctx), t, ctx);
}

/** Opacity of the background pattern: dimmed like the items while a spotlight is on. */
export const backdropOpacity = (ctx: DrawContext, t: number): number => 1 - FOCUS_DIM * ctx.focus(t).amount;

/** Dots of a flowing line: their repeatable pattern and their size (shared by drawing and arrival times). */
const flowSeed = (item: Item) => `${item.id}:${item.link!.flow!.dots}`;
const dotRadius = (item: Item) => Math.max(4, item.style.strokeWidth * 1.5);

/** Each glow is two halos: a wide soft one and a tight bright one (blur radii at strength 1). */
const GLOW_FAR = 44;
const GLOW_NEAR = 12;
/** Glows are this much larger than the item, so a thin rim of colour shows around it. */
const GLOW_RIM = 3;
const GLOW_LINE = 6;
/** Icons glow from a copy with thicker strokes, so a rim shows around them too. */
const GLOW_ICON_STROKE = 1;

/** A copy of one of the item's shapes in the glow colour, drawn behind the item, which hides all but its rim and halo. */
function glowCopy(body: NodeDesc, item: Item, glow: Glow, amount: number, ctx: DrawContext): NodeDesc | undefined {
  const { color } = glow;
  // A drop shadow the item carries must not shift the halo: it stays centred.
  const look = { shadowColor: color, shadowOpacity: 1, shadowOffsetX: 0, shadowOffsetY: 0, opacity: amount };
  const c = body.config as Record<string, number>;
  switch (body.kind) {
    case 'Rect':
    case 'Ellipse': {
      const grown =
        body.kind === 'Rect'
          ? { x: c.x - GLOW_RIM, y: c.y - GLOW_RIM, width: c.width + 2 * GLOW_RIM, height: c.height + 2 * GLOW_RIM, cornerRadius: (c.cornerRadius ?? 0) + GLOW_RIM }
          : { radiusX: c.radiusX + GLOW_RIM, radiusY: c.radiusY + GLOW_RIM };
      // Without a fill a ring goes round the outline; a filled copy would show as a solid block.
      const paint = !body.config.fill || body.config.fill === 'transparent' ? { fillEnabled: false, stroke: color, strokeWidth: GLOW_RIM } : { fill: color, strokeWidth: 0 };
      return { kind: body.kind, config: { ...c, ...grown, ...paint, ...look } };
    }
    case 'Text':
      return { kind: 'Text', config: { ...c, fill: color, ...look } };
    case 'Image': {
      const image = item.icon && ctx.icon(item.icon.name, color, item.style.strokeWidth + GLOW_ICON_STROKE, iconRenderSize(item));
      return image ? { kind: 'Image', config: { ...c, image, ...look } } : undefined;
    }
    case 'Line':
    case 'Arrow':
      return {
        kind: body.kind,
        config: { ...c, stroke: color, ...(body.kind === 'Arrow' && { fill: color }), strokeWidth: c.strokeWidth + GLOW_LINE, dashEnabled: false, ...look },
      };
  }
}

/** The drop shadow an item's style asks for, in the theme's look; nothing when it has none. */
function shadowLook(item: Item, ctx: DrawContext): Record<string, unknown> {
  const kind = item.style.shadow;
  // A kind this version doesn't know (from a newer save) draws no shadow.
  if (kind !== 'soft' && kind !== 'hard') return {};
  const { color, opacity, blur, offset } = ctx.theme.shadows[kind];
  return { shadowColor: color, shadowOpacity: opacity, shadowBlur: blur, shadowOffsetX: offset[0], shadowOffsetY: offset[1], shadowForStrokeEnabled: false };
}

/** Glow nodes for an item whose main shape is `body`, wide halo first (none while its glow is off). */
function glowNodes(body: NodeDesc | undefined, item: Item, r: Resolved, ctx: DrawContext): NodeDesc[] {
  const glow = item.glow;
  const copy = body && glow && r.glow > 0 ? glowCopy(body, item, glow, r.glow, ctx) : undefined;
  if (!copy || !glow) return [];
  return [GLOW_FAR, GLOW_NEAR].map((blur) => ({ kind: copy.kind, config: { ...copy.config, shadowBlur: blur * glow.strength } }));
}

const LINK_HIT_PADDING = 12;
const LABEL_PAD_X = 10;
const LABEL_PAD_Y = 4;

/** Icons are rasterized in 32 px steps so resizing doesn't re-render them on every pixel. */
export function iconRenderSize(item: Pick<Item, 'width' | 'height' | 'moves'>): number {
  // A move can draw the icon larger than it is: raster for the biggest scale so it stays crisp.
  const scale = Math.max(1, ...(item.moves ?? []).map((m) => m.scale ?? 1));
  return Math.min(2048, Math.ceil((Math.max(item.width, item.height, 1) * scale) / 32) * 32);
}

/** The whole path of a line or arrow (at time `t`, with attached items where their moves put them); empty when an attached item is missing or the ends overlap. */
export function linkPath(item: Item, ctx: Pick<DrawContext, 'bounds' | 'obstacles' | 'during'>, t?: number): Point[] {
  const link = item.link;
  if (!link) return [];
  const end = (e: LinkEnd): RouteEnd | undefined => {
    if ('point' in e) return { point: e.point };
    const bounds = ctx.bounds(e.item, t);
    if (!bounds) return undefined;
    return e.side ? { bounds, side: e.side } : { bounds };
  };
  const from = end(link.from);
  const to = end(link.to);
  // Route around what is on screen while the line is fully shown, not around items that only appear as it fades out.
  const { inDur, outDur } = phaseDurations(item);
  const shownFrom = item.start + inDur;
  const shownTo = item.end - outDur;
  const whole = shownFrom >= shownTo;
  const obstacles = ctx.during ? ctx.during(whole ? item.start : shownFrom, whole ? item.end : shownTo, t) : ctx.obstacles;
  return from && to ? routePath({ from, to, route: link.route, obstacles }) : [];
}

interface TextBox {
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  wrap: 'word' | 'none';
  align?: TextProps['align'];
  padding?: number;
}

function textNode(text: TextProps, box: TextBox): NodeDesc {
  return {
    kind: 'Text',
    config: {
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      text: box.text,
      fontSize: text.fontSize,
      fontFamily: fontFamily(text.font),
      fontStyle: String(text.fontWeight),
      fill: text.color,
      align: box.align ?? text.align,
      verticalAlign: 'middle',
      lineHeight: LINE_HEIGHT,
      wrap: box.wrap,
      padding: box.padding ?? 0,
    },
  };
}

function lineNode(item: Item, link: Link, points: number[]): NodeDesc {
  const { stroke, strokeWidth } = item.style;
  const config: Record<string, unknown> = { points, stroke, strokeWidth, lineCap: 'round', lineJoin: 'round' };
  if (link.dash) config.dash = [strokeWidth * 3, strokeWidth * 2.5];
  if (link.heads === 'none') return { kind: 'Line', config };
  const head = strokeWidth * 3 + 6;
  Object.assign(config, {
    fill: stroke,
    pointerLength: head,
    pointerWidth: head,
    pointerAtBeginning: link.heads === 'start' || link.heads === 'both',
    pointerAtEnding: link.heads === 'end' || link.heads === 'both',
  });
  return { kind: 'Arrow', config };
}

/** A label on a background-coloured chip that cuts the line, centred on `at`. */
function labelNodes(item: Item, [x, y]: Point, background: string): NodeDesc[] {
  const label = item.text!;
  const lines = label.content.split('\n');
  const textWidth = Math.max(...lines.map((line) => measureTextWidth(line, label.fontSize, label.fontWeight, label.font)));
  const width = textWidth + 2 * LABEL_PAD_X + 2;
  const height = lines.length * label.fontSize * LINE_HEIGHT + 2 * LABEL_PAD_Y;
  const box = { x: x - width / 2, y: y - height / 2, width, height };
  return [
    { kind: 'Rect', config: { ...box, fill: background, cornerRadius: 6 } },
    {
      kind: 'Text',
      config: {
        ...box,
        text: label.content,
        fontSize: label.fontSize,
        fontFamily: fontFamily(label.font),
        fontStyle: String(label.fontWeight),
        fill: item.style.stroke,
        align: 'center',
        verticalAlign: 'middle',
        lineHeight: LINE_HEIGHT,
        wrap: 'none',
      },
    },
  ];
}

/** Lines and arrows draw in canvas coordinates along their routed path. */
function describeLink(item: Item, r: Resolved, ctx: DrawContext, t: number): ItemDesc {
  const link = item.link!;
  const path = linkPath(item, ctx, t);
  const box = pathBox(path);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const progress = clamp(r.drawProgress, 0, 1);
  const shown = partialPath(path, progress);
  const children: NodeDesc[] = [];
  const line = shown.length >= 2 ? lineNode(item, link, flatten(shown)) : undefined;
  if (line) children.push(line);
  const glow = glowNodes(line, item, r, ctx);
  const opacity = clamp(item.opacity * r.opacity, 0, 1);
  if (link.flow) {
    const radius = dotRadius(item);
    for (const dot of flowDots(path, link.flow, settledTime(item, r), flowSeed(item), radius, ctx.flowLength?.(item) ?? pathLength(path))) {
      children.push({
        kind: 'Ellipse',
        config: {
          x: dot.point[0],
          y: dot.point[1],
          radiusX: radius,
          radiusY: radius,
          fill: link.flow.color,
          opacity: dot.opacity,
          shadowColor: link.flow.color,
          shadowBlur: radius * 2.5,
          shadowOpacity: 0.9,
        },
      });
    }
  }
  if (item.text?.content && path.length >= 2 && progress >= 0.5) children.push(...labelNodes(item, pointAlong(path, 0.5), ctx.background));
  const pad = LINK_HIT_PADDING;
  return {
    group: {
      x: cx + r.dx,
      y: cy + r.dy,
      offsetX: cx,
      offsetY: cy,
      rotation: 0,
      scaleX: r.scale,
      scaleY: r.scale,
      opacity,
    },
    children,
    hitBox: { x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad },
    hitPath: path.length >= 2 ? flatten(path) : undefined,
    behind: glow,
    isolate: glow.length > 0 && opacity < 1,
  };
}

const METER_GAP = 12;
const METER_INSET = 4;
/** The track keeps at least this height while the header shows; the header row never shrinks below 10 px. */
const METER_MIN_TRACK = 8;
const METER_MIN_ROW = 10;

/** Label and live percentage on top, then a capsule track with the bar filling it (from the bottom when tall). */
function meterNodes(item: Item, r: Resolved, ctx: DrawContext): NodeDesc[] {
  const meter = item.meter;
  if (!meter) return [];
  const w = Math.max(0, item.width);
  const h = Math.max(0, item.height);
  const value = clamp(levelAt(meter.level, settledTime(item, r), settledLength(item)), 0, 100);
  const label = item.text?.content ? item.text : undefined;
  // Without a label, the percentage takes the theme's text colour and the scene's font.
  const color = item.text?.color ?? ctx.theme.colors.text;
  const font = item.text ? item.text.font : ctx.font;
  const vertical = h > w;
  const lines = [
    ...(label ? [{ text: label.content, weight: label.fontWeight }] : []),
    ...(meter.percent ? [{ text: `${Math.round(value)}%`, weight: 600 }] : []),
  ];
  // Header rows (stacked when tall, one shared row when wide) shrink to leave room for the track, or go.
  let rows = vertical ? lines.length : Math.min(1, lines.length);
  let row = (item.text?.fontSize ?? METER_LABEL_SIZE) * 1.25;
  if (rows) row = Math.min(row, (h - METER_GAP - METER_MIN_TRACK) / rows);
  if (row < METER_MIN_ROW) rows = 0;
  const fontSize = row / 1.25;
  const nodes: NodeDesc[] = [];
  if (rows) {
    lines.forEach((line, i) => {
      const align = vertical ? 'center' : i === lines.length - 1 && meter.percent ? 'right' : 'left';
      nodes.push({
        kind: 'Text',
        config: {
          x: 0,
          y: vertical ? i * row : 0,
          width: w,
          height: row,
          text: line.text,
          fontSize,
          fontFamily: fontFamily(font),
          fontStyle: String(line.weight),
          fill: color,
          align,
          verticalAlign: 'middle',
          wrap: 'none',
        },
      });
    });
  }
  const trackY = rows ? rows * row + METER_GAP : 0;
  const trackH = Math.max(0, h - trackY);
  const { fill, stroke, strokeWidth } = item.style;
  nodes.push({ kind: 'Rect', config: { x: 0, y: trackY, width: w, height: trackH, fill, stroke, strokeWidth, cornerRadius: Math.min(w, trackH) / 2 } });
  const inset = Math.min(METER_INSET, trackH / 4, w / 4);
  const innerW = Math.max(0, w - 2 * inset);
  const innerH = Math.max(0, trackH - 2 * inset);
  const length = ((vertical ? innerH : innerW) * value) / 100;
  if (length >= 0.5) {
    const bar = vertical
      ? { x: inset, y: trackY + inset + innerH - length, width: innerW, height: length }
      : { x: inset, y: trackY + inset, width: length, height: innerH };
    nodes.push({ kind: 'Rect', config: { ...bar, fill: meter.warn ? warnColor(value) : meter.color, cornerRadius: Math.min(bar.width, bar.height) / 2 } });
  }
  return nodes;
}

export function describeItem(source: Item, r: Resolved, ctx: DrawContext, t = source.start + r.age): ItemDesc {
  if (source.link) return describeLink(source, r, ctx, t);
  // Moves change the item's opacity and colours: draw it as its pose has it.
  const item = r.pose ? posedItem(source, r.pose) : source;
  const { width: w, height: h } = item;
  const { fill, stroke, strokeWidth, cornerRadius } = item.style;
  const group: GroupDesc = {
    x: item.x + w / 2 + r.dx,
    y: item.y + h / 2 + r.dy,
    offsetX: w / 2,
    offsetY: h / 2,
    rotation: item.rotation + r.rotation,
    scaleX: r.scale,
    scaleY: r.scale,
    opacity: clamp(item.opacity * r.opacity, 0, 1),
  };
  const children: NodeDesc[] = [];
  // Ping rings sit behind the item, growing out of its outline and fading.
  const rings: NodeDesc[] = [];
  for (const p of r.rings) {
    const grow = 6 + 40 * (item.loop?.strength ?? 1) * ease('easeOut', p);
    const look = { stroke: item.loop?.color ?? PALETTE.accent, strokeWidth: 3, opacity: 0.9 * (1 - p) ** 2 };
    if (item.type === 'circle' || item.image?.shape === 'circle') {
      rings.push({ kind: 'Ellipse', config: { x: w / 2, y: h / 2, radiusX: w / 2 + grow, radiusY: h / 2 + grow, ...look } });
    } else {
      const corner = (item.type === 'rect' ? Math.min(cornerRadius, w / 2, h / 2) : 12) + grow;
      rings.push({ kind: 'Rect', config: { x: -grow, y: -grow, width: w + 2 * grow, height: h + 2 * grow, cornerRadius: corner, ...look } });
    }
  }
  const pushLabel = () => {
    if (item.text?.content) {
      children.push(textNode(item.text, { x: 0, y: 0, width: w, height: h, text: item.text.content, wrap: 'word', padding: 8 }));
    }
  };

  let frameBody: NodeDesc | undefined;
  /** An image whose picture is missing or still loading: only its placeholder (editor) or nothing (export) is drawn. */
  let noPicture = false;
  switch (item.type) {
    case 'rect':
      children.push({
        kind: 'Rect',
        config: { x: 0, y: 0, width: w, height: h, fill, stroke, strokeWidth, cornerRadius: Math.min(cornerRadius, w / 2, h / 2), ...shadowLook(item, ctx) },
      });
      pushLabel();
      break;
    case 'circle':
      children.push({
        kind: 'Ellipse',
        config: { x: w / 2, y: h / 2, radiusX: w / 2, radiusY: h / 2, fill, stroke, strokeWidth, ...shadowLook(item, ctx) },
      });
      pushLabel();
      break;
    case 'text': {
      if (!item.text) break;
      const pad = pillPadding(item);
      if (item.text.pill.enabled) {
        const border = item.text.pill.border;
        children.push({
          kind: 'Rect',
          config: { x: 0, y: 0, width: w, height: h, fill: item.text.pill.color,
            cornerRadius: Math.min(h / 2, 14),
            ...(border && border !== 'transparent' && { stroke: border, strokeWidth: 3 }),
          },
        });
      }
      const content = item.text.content;
      const typing = r.textProgress < 1;
      children.push(
        textNode(item.text, {
          x: pad.x,
          y: 0,
          width: Math.max(1, w - 2 * pad.x),
          height: h,
          text: typing ? content.slice(0, Math.round(r.textProgress * content.length)) : content,
          wrap: 'none',
          // Typed text grows from where the full text starts, not from the center.
          align: typing ? 'left' : item.text.align,
        }),
      );
      break;
    }
    case 'meter':
      children.push(...meterNodes(item, r, ctx));
      break;
    case 'icon': {
      if (!item.icon) break;
      const size = iconRenderSize(item);
      const blend = r.pose?.iconBlend;
      if (blend) {
        const from = ctx.icon(item.icon.name, blend.from, strokeWidth, size);
        const to = ctx.icon(item.icon.name, blend.to, strokeWidth, size);
        if (from) children.push({ kind: 'Image', config: { x: 0, y: 0, width: w, height: h, image: from } });
        if (to) children.push({ kind: 'Image', config: { x: 0, y: 0, width: w, height: h, image: to, opacity: blend.amount } });
        break;
      }
      const image = ctx.icon(item.icon.name, stroke, strokeWidth, size);
      if (image) children.push({ kind: 'Image', config: { x: 0, y: 0, width: w, height: h, image } });
      break;
    }
    case 'image': {
      if (!item.image) break;
      const radius = imageRadius(item);
      const look = ctx.image(item.image.file, imageRenderSize(item));
      if (!look || look === 'missing') {
        // The export draws nothing; the editor a dashed frame with the file name (no fill or border to double its outline).
        noPicture = true;
        if (!ctx.placeholders) break;
        children.push({ kind: 'Rect', config: { x: 0, y: 0, width: w, height: h, stroke: '#8a8a90', strokeWidth: 2, dash: [12, 8], cornerRadius: radius, fillEnabled: false } });
        children.push(
          textNode(
            { ...defaultLabel(), fontSize: Math.max(14, Math.min(28, w / 12)), color: '#8a8a90' },
            { x: 0, y: 0, width: w, height: h, text: look === 'missing' ? `${item.image.file}\nnot on this device` : item.image.file, wrap: 'word', padding: 8 },
          ),
        );
        break;
      }
      // The glow follows the frame, whatever the picture inside it shows.
      frameBody = { kind: 'Rect', config: { x: 0, y: 0, width: w, height: h, cornerRadius: radius, fill: '#000000' } };
      // The drop shadow goes on the fill when there is one, else on the picture.
      const filled = !!fill && fill !== 'transparent';
      const shadow = shadowLook(item, ctx);
      if (filled) children.push({ kind: 'Rect', config: { x: 0, y: 0, width: w, height: h, fill, cornerRadius: radius, ...shadow } });
      const win = imageWindow(look, { width: w, height: h }, item.image, imageProgress(item, t));
      const source = look.frames?.length && look.delays ? look.frames[gifFrame(look.delays, t - item.start)] : look.source;
      const round = item.image.fit === 'cover' ? radius : Math.min(radius, win.dest.width / 2, win.dest.height / 2);
      children.push({ kind: 'Image', config: { ...win.dest, image: source, crop: win.crop, cornerRadius: round, ...(!filled && shadow) } });
      if (strokeWidth > 0 && stroke !== 'transparent') {
        children.push({ kind: 'Rect', config: { x: 0, y: 0, width: w, height: h, stroke, strokeWidth, cornerRadius: radius, fillEnabled: false } });
      }
      break;
    }
    default:
      // Lines and arrows without a link (none after migration) draw nothing.
      break;
  }
  const hitBox = { x: 0, y: 0, width: w, height: h };
  if (noPicture) return { group, children, hitBox, behind: [], isolate: false };
  // The glow follows the item's main shape: the first that isn't text (box, pill, meter track, icon), or the text itself.
  const body = frameBody ?? children.find((c) => c.kind !== 'Text') ?? children[0];
  const glow = glowNodes(body, item, r, ctx);
  return { group, children, hitBox, behind: [...glow, ...rings], isolate: glow.length > 0 && group.opacity < 1 };
}
