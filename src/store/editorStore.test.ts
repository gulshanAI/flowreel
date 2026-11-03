import { describe, expect, it } from 'vitest';
import { beginGesture, createEditorStore, endGesture } from './editorStore';
import { defaultProject } from '../model/defaults';
import { resolveItem, REST } from '../engine/resolveItem';
import { sceneToProject } from '../scene';
import { newLoop } from '../engine/loop';
import { newGlow } from '../engine/glow';
import { newClip } from '../model/sound';
import { createItem, linkLabel } from '../model/createItem';
import { projectLook } from '../model/theme';
import { parse } from 'yaml';
import { newPattern } from '../model/pattern';
import { drawContext, linkPath } from '../render/describe';
import { round2 } from '../model/math';
import { setImageSizeLookup } from '../model/imageSizes';

const fresh = () => createEditorStore(defaultProject());
const items = (store: ReturnType<typeof fresh>) => store.getState().project.items;

describe('items', () => {
  it('addItem appends, selects and centers the item on the canvas', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    expect(store.getState().selectedId).toBe(id);
    expect(items(store)).toHaveLength(1);
    const [item] = items(store);
    expect(item.x + item.width / 2).toBe(540);
    expect(item.y + item.height / 2).toBe(960);
  });

  it('addItem starts the item one in-animation before the playhead, so it is fully in at the playhead', () => {
    const store = fresh();
    store.getState().setTime(4);
    store.getState().addItem('circle');
    expect(items(store)[0].start).toBe(3.5);
    expect(store.getState().time).toBe(4);
    expect(resolveItem(items(store)[0], 4)).toEqual({ ...REST, age: expect.any(Number) });
  });

  it.each([10, 9.7])('addItem near the end (playhead %s) leaves the new item fully visible at the playhead', (time) => {
    const store = fresh();
    store.getState().setTime(time);
    store.getState().addItem('rect');
    expect(resolveItem(items(store)[0], store.getState().time)).toEqual({ ...REST, age: expect.any(Number) });
  });

  it('addItem at the very start moves the playhead to where the new item is fully in', () => {
    const store = fresh();
    store.getState().addItem('rect');
    expect(items(store)[0].start).toBe(0);
    expect(store.getState().time).toBe(0.5);
    expect(resolveItem(items(store)[0], store.getState().time)).toEqual({ ...REST, age: expect.any(Number) });
  });

  it('updateItem clamps timing into the project duration', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    store.getState().updateItem(id, { start: -2, end: 50 });
    expect(items(store)[0]).toMatchObject({ start: 0, end: 10 });
  });

  it('updateItem keeps end at least 0.1 s after start', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    store.getState().updateItem(id, { start: 6, end: 5 });
    expect(items(store)[0]).toMatchObject({ start: 6, end: 6.1 });
  });

  it('updateItem clamps opacity to 0..1', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    store.getState().updateItem(id, { opacity: 3 });
    expect(items(store)[0].opacity).toBe(1);
  });

  it('re-fits text items when their text changes', () => {
    const store = fresh();
    const id = store.getState().addItem('text');
    const before = items(store)[0];
    store.getState().updateItem(id, { text: { ...before.text!, content: 'A much longer piece of text' } });
    expect(items(store)[0].width).toBeGreaterThan(before.width);
  });

  it('removeItem clears the selection of the removed item', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    store.getState().removeItem(id);
    expect(items(store)).toHaveLength(0);
    expect(store.getState().selectedId).toBeNull();
  });

  it('duplicateItem inserts an offset copy above the original and selects it', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    const copyId = store.getState().duplicateItem(id)!;
    const [original, copy] = items(store);
    expect(copy.id).toBe(copyId);
    expect(copy.id).not.toBe(original.id);
    expect(copy.x).toBe(original.x + 24);
    expect(store.getState().selectedId).toBe(copyId);
  });

  it('moveLayer swaps paint order and ignores moves past either end', () => {
    const store = fresh();
    const a = store.getState().addItem('rect');
    const b = store.getState().addItem('circle');
    store.getState().moveLayer(a, 'up');
    expect(items(store).map((i) => i.id)).toEqual([b, a]);
    store.getState().moveLayer(a, 'up');
    expect(items(store).map((i) => i.id)).toEqual([b, a]);
  });
  it('removeItem also removes lines and arrows connected to it', () => {
    const store = fresh();
    const a = store.getState().addItem('rect');
    const b = store.getState().addItem('circle');
    const arrow = store.getState().addItem('arrow');
    store.getState().updateItem(arrow, { link: { from: { item: a }, to: { item: b }, route: 'elbow', dash: false, heads: 'end' } });
    store.getState().select(arrow);
    store.getState().removeItem(b);
    expect(items(store).map((item) => item.id)).toEqual([a]);
    expect(store.getState().selectedId).toBeNull();
  });

  it('duplicateItem names the copy after its new readable id', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    expect(store.getState().duplicateItem(id)).toBe('box2');
    expect(items(store)[1].name).toBe('box2');
  });
});

describe('project settings', () => {
  it('sets and clears the background pattern, one undo step each', () => {
    const store = fresh();
    store.getState().updateProject({ pattern: newPattern('dots') });
    expect(store.getState().project.pattern).toEqual(newPattern('dots'));
    expect(store.getState().sceneText).toContain('  pattern: dots\n');
    store.getState().updateProject({ pattern: undefined });
    expect(store.getState().project.pattern).toBeUndefined();
    store.temporal.getState().undo();
    expect(store.getState().project.pattern?.type).toBe('dots');
    store.temporal.getState().undo();
    expect(store.getState().project.pattern).toBeUndefined();
  });

  it('rounds canvas size to even numbers and clamps it to 200..3840', () => {
    const store = fresh();
    store.getState().updateProject({ width: 1081, height: 99999 });
    expect(store.getState().project).toMatchObject({ width: 1082, height: 3840 });
    store.getState().updateProject({ width: 10 });
    expect(store.getState().project.width).toBe(200);
  });

  it('ignores non-numeric sizes', () => {
    const store = fresh();
    store.getState().updateProject({ width: Number.NaN });
    expect(store.getState().project.width).toBe(1080);
  });

  it('clamps duration to 1..120 seconds', () => {
    const store = fresh();
    store.getState().updateProject({ duration: 500 });
    expect(store.getState().project.duration).toBe(120);
    store.getState().updateProject({ duration: 0 });
    expect(store.getState().project.duration).toBe(1);
  });

  it('shrinking the duration clamps items and the playhead', () => {
    const store = fresh();
    store.getState().setTime(8);
    store.getState().addItem('rect');
    store.getState().updateProject({ duration: 5 });
    expect(items(store)[0]).toMatchObject({ start: 4.9, end: 5 });
    expect(store.getState().time).toBe(5);
  });
});

describe('playhead', () => {
  it('setTime clamps to the project duration', () => {
    const store = fresh();
    store.getState().setTime(-1);
    expect(store.getState().time).toBe(0);
    store.getState().setTime(99);
    expect(store.getState().time).toBe(10);
  });
});

describe('undo/redo', () => {
  it('undoes and redoes project edits', () => {
    const store = fresh();
    store.getState().addItem('rect');
    store.temporal.getState().undo();
    expect(items(store)).toHaveLength(0);
    store.temporal.getState().redo();
    expect(items(store)).toHaveLength(1);
  });

  it('does not record playhead, playback or selection changes', () => {
    const store = fresh();
    store.getState().setTime(3);
    store.getState().setPlaying(true);
    store.getState().select(null);
    expect(store.temporal.getState().pastStates).toHaveLength(0);
  });

  it('records a gesture of many updates as a single undo step', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    const originalX = items(store)[0].x;
    const pastBefore = store.temporal.getState().pastStates.length;
    beginGesture(store);
    for (const x of [1, 2, 3]) store.getState().updateItem(id, { x });
    endGesture(store);
    expect(store.temporal.getState().pastStates).toHaveLength(pastBefore + 1);
    store.temporal.getState().undo();
    expect(items(store)[0].x).toBe(originalX);
  });

  it('records nothing for a gesture that changed nothing', () => {
    const store = fresh();
    store.getState().addItem('rect');
    const pastBefore = store.temporal.getState().pastStates.length;
    beginGesture(store);
    endGesture(store);
    expect(store.temporal.getState().pastStates).toHaveLength(pastBefore);
  });

  it('nested gestures record one undo step and keep recording paused until the outermost ends', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    const originalX = items(store)[0].x;
    const pastBefore = store.temporal.getState().pastStates.length;
    beginGesture(store); // e.g. a focused input
    store.getState().updateItem(id, { x: 1 });
    beginGesture(store); // e.g. a timeline drag started while the input is focused
    endGesture(store); // the input blurs first
    store.getState().updateItem(id, { x: 2 });
    store.getState().updateItem(id, { x: 3 });
    endGesture(store); // the drag ends
    expect(store.temporal.getState().pastStates).toHaveLength(pastBefore + 1);
    store.temporal.getState().undo();
    expect(items(store)[0].x).toBe(originalX);
  });
});

describe('scene code', () => {
  const SCENE = '# my scene\nitems:\n  - id: a\n    box: A\n    at: [540, 960]\n';

  it('starts with code describing the project', () => {
    const text = fresh().getState().sceneText;
    expect(text).toContain('canvas:');
    expect(text).toContain('items: []');
  });

  it('patches the code when the canvas changes', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    expect(store.getState().sceneText).toContain(`id: ${id}`);
  });

  it('applies valid code to the project', () => {
    const store = fresh();
    store.getState().applySceneText(SCENE);
    expect(items(store).map((item) => item.id)).toEqual(['a']);
    expect(store.getState().sceneText).toBe(SCENE);
  });

  it('keeps the project when the code is invalid', () => {
    const store = fresh();
    store.getState().addItem('rect');
    const before = store.getState().project;
    store.getState().applySceneText('items:\n  - text: [oops');
    expect(store.getState().project).toBe(before);
    expect(store.getState().sceneText).toBe('items:\n  - text: [oops');
  });

  it('keeps comments in the code when the canvas changes', () => {
    const store = fresh();
    store.getState().applySceneText(SCENE);
    store.getState().updateItem('a', { x: 10 });
    expect(store.getState().sceneText).toContain('# my scene');
    expect(store.getState().sceneText).toContain('at: [190, 960]');
  });

  it('undo restores both the project and the exact code', () => {
    const store = fresh();
    store.getState().applySceneText(SCENE);
    store.getState().updateItem('a', { x: 10 });
    store.temporal.getState().undo();
    expect(store.getState().sceneText).toBe(SCENE);
    expect(items(store)[0].x).toBe(360);
  });

  it('keeps the selection when applied code still has the item', () => {
    const store = fresh();
    store.getState().applySceneText(SCENE);
    store.getState().select('a');
    store.getState().applySceneText(SCENE.replace('box: A', 'box: B'));
    expect(store.getState().selectedId).toBe('a');
  });

  it('records a whole typing session as one undo step', () => {
    const store = fresh();
    const original = store.getState().sceneText;
    beginGesture(store);
    store.getState().applySceneText('items:\n  - id: a\n    box: A\n');
    store.getState().applySceneText('items:\n  - id: a\n    box: AB\n');
    endGesture(store);
    store.temporal.getState().undo();
    expect(store.getState().sceneText).toBe(original);
  });

  it('keeps the code valid, with its comments, when a text is cleared', () => {
    const store = fresh();
    store.getState().applySceneText('# keep\nitems:\n  - id: title\n    text: Hello\n    at: [540, 300]\n  - id: sub\n    text: world\n    below: title\n');
    const title = items(store)[0];
    store.getState().updateItem('title', { text: { ...title.text!, content: '' } });
    expect(store.getState().sceneText).toContain('# keep');
    expect(sceneToProject(store.getState().sceneText).project).not.toBeNull();
  });

  it('accepts code pasted with its Markdown code fence', () => {
    const store = fresh();
    store.getState().applySceneText('```yaml\nitems:\n  - id: a\n    box: A\n```\n');
    expect(items(store).map((item) => item.id)).toEqual(['a']);
    expect(store.getState().sceneText).toBe('items:\n  - id: a\n    box: A\n');
  });
});


describe('connecting', () => {
  it('connect adds a rounded-elbow arrow between two items and selects it', () => {
    const store = fresh();
    const a = store.getState().addItem('rect');
    const b = store.getState().addItem('circle');
    const id = store.getState().connect({ item: a, side: 'right' }, { item: b });
    expect(items(store).at(-1)).toMatchObject({
      id,
      type: 'arrow',
      link: { from: { item: a, side: 'right' }, to: { item: b }, route: 'elbow', dash: false, heads: 'end' },
    });
    expect(store.getState().selectedId).toBe(id);
  });

  it('connectToNew adds a copy of the box where the drag ended, connected, as one undo step', () => {
    const store = fresh();
    const a = store.getState().addItem('rect');
    store.getState().updateItem(a, { width: 200, height: 100, style: { ...items(store)[0].style, fill: '#ff0000' } });
    const before = store.temporal.getState().pastStates.length;
    const id = store.getState().connectToNew({ item: a, side: 'bottom' }, [540, 1500])!;
    const created = items(store).find((item) => item.id === id)!;
    expect(created).toMatchObject({ type: 'rect', width: 200, height: 100, x: 440, y: 1450 });
    expect(created.style.fill).toBe('#ff0000');
    expect(items(store).at(-1)!.link).toMatchObject({ from: { item: a, side: 'bottom' }, to: { item: id } });
    expect(store.getState().selectedId).toBe(id);
    expect(store.temporal.getState().pastStates).toHaveLength(before + 1);
  });

  it('connectToNew makes a box when the source is text or an icon', () => {
    const store = fresh();
    const text = store.getState().addItem('text');
    const id = store.getState().connectToNew({ item: text }, [540, 1500])!;
    expect(items(store).find((item) => item.id === id)!.type).toBe('rect');
  });

  it('connectToNew does nothing when the drag ends on its own source', () => {
    const store = fresh();
    const a = store.getState().addItem('rect');
    store.getState().updateItem(a, { x: 440, y: 900, width: 200, height: 100 });
    const before = store.temporal.getState().pastStates.length;
    expect(store.getState().connectToNew({ item: a, side: 'bottom' }, [540, 950])).toBeNull();
    expect(items(store)).toHaveLength(1);
    expect(store.temporal.getState().pastStates).toHaveLength(before);
  });

  it('connectToNew moves the new box clear of a source it would overlap, leaving a 60 px gap', () => {
    const store = fresh();
    const a = store.getState().addItem('rect');
    store.getState().updateItem(a, { x: 440, y: 900, width: 200, height: 100 });
    const below = store.getState().connectToNew({ item: a, side: 'bottom' }, [560, 1020])!;
    expect(items(store).find((item) => item.id === below)).toMatchObject({ x: 460, y: 1060 });
    const left = store.getState().connectToNew({ item: a, side: 'left' }, [400, 940])!;
    expect(items(store).find((item) => item.id === left)).toMatchObject({ x: 180, y: 890 });
  });

  it('connectToNew ignores an unknown source', () => {
    expect(fresh().getState().connectToNew({ item: 'nope' }, [0, 0])).toBeNull();
  });
});

describe('loops', () => {
  it('removing an item lets loops that started with it start on their own', () => {
    const store = fresh();
    const alarm = store.getState().addItem('rect');
    const server = store.getState().addItem('rect');
    store.getState().updateItem(server, { loop: { ...newLoop('shake'), start: { item: alarm, delay: 0.5 } } });
    store.getState().removeItem(alarm);
    expect(items(store).find((item) => item.id === server)!.loop!.start).toEqual({ delay: 0.5 });
  });

  it('removing an item also frees loops that started with the lines removed alongside it', () => {
    const store = fresh();
    const a = store.getState().addItem('rect');
    const b = store.getState().addItem('rect');
    store.getState().connect({ item: a }, { item: b });
    const line = items(store).find((item) => item.link)!.id;
    const c = store.getState().addItem('rect');
    store.getState().updateItem(c, { loop: { ...newLoop('pulse'), start: { item: line, delay: 0.5 } } });
    store.getState().removeItem(a);
    expect(items(store).find((item) => item.id === c)!.loop!.start).toEqual({ delay: 0.5 });
  });

  it('keeps the scene code (and its comments) when a loop switches to arriving dots', () => {
    const store = fresh();
    store.getState().applySceneText('# keep me\nitems:\n  - id: s # the server\n    box: s\n    loop: pulse\n    every: 3s\n');
    const server = items(store)[0];
    store.getState().updateItem(server.id, { loop: { ...server.loop!, on: 'arrivals' } });
    const text = store.getState().sceneText;
    expect(text).toContain('# keep me');
    expect(text).toContain('# the server');
    expect(text).toContain('on: arrivals');
  });

  it('rounds loop times to hundredths, so the scene code can hold them', () => {
    const store = fresh();
    store.getState().applySceneText('# keep me\nitems:\n  - id: s\n    box: s\n    loop: pulse\n');
    const server = items(store)[0];
    store.getState().updateItem(server.id, { loop: { ...server.loop!, duration: 0.375, start: { delay: 0.125 }, strength: 1.234 } });
    expect(items(store)[0].loop).toMatchObject({ duration: 0.38, start: { delay: 0.13 }, strength: 1.23 });
    expect(store.getState().sceneText).toContain('# keep me');
  });
});

describe('glows', () => {
  it('removing an item drops the glow windows that followed it, and the glow when none are left', () => {
    const store = fresh();
    const caption = store.getState().addItem('text');
    const a = store.getState().addItem('rect');
    const b = store.getState().addItem('rect');
    store.getState().updateItem(a, { glow: newGlow([{ item: caption }, { from: 1, to: 2 }]) });
    store.getState().updateItem(b, { glow: newGlow([{ item: caption }]) });
    store.getState().removeItem(caption);
    expect(items(store).find((item) => item.id === a)!.glow!.windows).toEqual([{ from: 1, to: 2 }]);
    expect(items(store).find((item) => item.id === b)!.glow).toBeUndefined();
  });

  it('writes glow edits into the scene code, keeping its comments', () => {
    const store = fresh();
    store.getState().applySceneText('# keep me\nitems:\n  - id: s\n    box: s\n    glow: 1s - 3s\n');
    store.getState().updateItem('s', { glow: { ...items(store)[0].glow!, windows: [{ from: 1.234, to: 1 }] } });
    expect(store.getState().sceneText).toContain('# keep me');
    expect(store.getState().sceneText).toContain('glow: 1.23s - 1.33s');
  });

  it('rounds glow times and strength, and keeps windows forward', () => {
    const store = fresh();
    const a = store.getState().addItem('rect');
    store.getState().updateItem(a, { glow: { ...newGlow([{ from: 1.234, to: 1 }]), strength: 1.555 } });
    expect(items(store)[0].glow).toMatchObject({ windows: [{ from: 1.23, to: 1.33 }], strength: 1.56 });
  });
});

describe('sound clips', () => {
  const clips = (store: ReturnType<typeof fresh>) => store.getState().project.sounds ?? [];

  it('addClip puts a clip at the playhead, selects it and gives it a kind-named id', () => {
    const store = fresh();
    store.getState().setTime(2);
    const id = store.getState().addClip('effect', { builtin: 'whoosh' });
    expect(id).toBe('sound1');
    expect(store.getState().selectedId).toBe('sound1');
    expect(clips(store)).toEqual([expect.objectContaining({ id: 'sound1', kind: 'effect', at: 2, source: { builtin: 'whoosh' } })]);
  });

  it('a clip added with the playhead near the end moves earlier to fit, or to 0 when its length is unknown', () => {
    const store = fresh();
    const duration = store.getState().project.duration;
    store.getState().setTime(duration);
    store.getState().addClip('effect', { builtin: 'whoosh' }, undefined, 2);
    store.getState().addClip('effect', { builtin: 'whoosh' });
    store.getState().addClip('effect', { builtin: 'whoosh' }, undefined, duration + 5);
    store.getState().addClip('effect', { builtin: 'whoosh' }, duration);
    expect(clips(store).map((clip) => clip.at)).toEqual([duration - 2, 0, 0, duration - 0.05]);
  });

  it('a clip that fits stays at the playhead', () => {
    const store = fresh();
    store.getState().setTime(1);
    store.getState().addClip('effect', { builtin: 'whoosh' }, undefined, 2);
    expect(clips(store)[0].at).toBe(1);
  });

  it('item ids skip ids that clips use, and clip ids skip item ids', () => {
    const store = fresh();
    store.getState().addClip('music', { builtin: 'riser' });
    expect(store.getState().addItem('icon', { iconName: 'music' })).toBe('music2');
    expect(store.getState().addClip('music', { builtin: 'riser' })).toBe('music3');
  });

  it('moving a clip to the Music row turns on looping and lowering under the voice', () => {
    const store = fresh();
    const id = store.getState().addClip('effect', { builtin: 'riser' });
    store.getState().updateClip(id, { kind: 'music' });
    expect(clips(store)[0]).toMatchObject({ kind: 'music', loop: true, duck: true });
    store.getState().updateClip(id, { kind: 'voice' });
    expect(clips(store)[0]).toMatchObject({ kind: 'voice', loop: false, duck: false });
  });

  it('Delete and duplicate work on a selected clip', () => {
    const store = fresh();
    const id = store.getState().addClip('effect', { builtin: 'ding' }, 1);
    const copy = store.getState().duplicateItem(id);
    expect(copy).toBe('sound2');
    expect(clips(store).map((clip) => [clip.id, clip.at])).toEqual([['sound1', 1], ['sound2', 1.5]]);
    store.getState().removeItem('sound1');
    expect(clips(store).map((clip) => clip.id)).toEqual(['sound2']);
  });

  it('removing the last clip leaves no sounds list, and clears its selection', () => {
    const store = fresh();
    const id = store.getState().addClip('voice', { file: 'voice-1.webm' });
    store.getState().removeClip(id);
    expect(store.getState().project.sounds).toBeUndefined();
    expect(store.getState().selectedId).toBeNull();
  });

  it('shortening the video keeps clips inside it', () => {
    const store = fresh();
    store.getState().addClip('effect', { builtin: 'ding' }, 8);
    store.getState().updateProject({ duration: 5 });
    expect(clips(store)[0].at).toBe(4.95);
  });

  it('removing a loop drops the loop sound', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    store.getState().updateItem(id, { loop: newLoop('pulse'), sounds: { loop: { source: { builtin: 'ding' }, volume: 1 }, in: { source: { builtin: 'whoosh' }, volume: 1 } } });
    store.getState().updateItem(id, { loop: undefined });
    expect(items(store)[0].sounds).toEqual({ in: { source: { builtin: 'whoosh' }, volume: 1 } });
  });

  it('undo brings a removed clip back', () => {
    const store = fresh();
    const id = store.getState().addClip('effect', { builtin: 'ding' });
    store.getState().removeClip(id);
    store.temporal.getState().undo();
    expect(clips(store).map((clip) => clip.id)).toEqual([id]);
  });
});

describe('moves in the store', () => {
  it('sorts and rounds moves on update', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    store.getState().updateItem(id, {
      moves: [
        { start: 3.333, end: 4, easing: 'linear', scale: 2 },
        { start: 1, end: 2, easing: 'linear', to: [10.123, 20] },
      ],
    });
    const [item] = items(store);
    expect(item.moves!.map((m) => m.start)).toEqual([1, 3.33]);
    expect(item.moves![0].to).toEqual([10.12, 20]);
  });

  it('turns a move along a removed arrow into a move to where that arrow ended', () => {
    const store = fresh();
    const a = store.getState().addItem('rect', { center: { x: 200, y: 300 } });
    const b = store.getState().addItem('rect', { center: { x: 800, y: 300 } });
    const line = store.getState().connect({ item: a, side: 'right' }, { item: b, side: 'left' });
    const p = store.getState().addItem('icon', { center: { x: 100, y: 900 }, iconName: 'mail' });
    store.getState().updateItem(p, { moves: [{ start: 1, end: 2, easing: 'linear', along: { line, reverse: false, turn: false } }] });
    const before = store.getState().project;
    const arrowEnd = linkPath(before.items.find((item) => item.id === line)!, drawContext(before, () => undefined), 2).at(-1)!;
    store.getState().removeItem(b);
    const packet = items(store).find((item) => item.id === p)!;
    expect(items(store).some((item) => item.id === line)).toBe(false);
    expect(packet.moves![0].along).toBeUndefined();
    expect(packet.moves![0].to).toEqual([round2(arrowEnd[0]), round2(arrowEnd[1])]);
  });

  it('shifts the moves of a duplicate with it', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    store.getState().updateItem(id, { moves: [{ start: 1, end: 2, easing: 'linear', to: [100, 100] }] });
    const copy = store.getState().duplicateItem(id)!;
    expect(items(store).find((item) => item.id === copy)!.moves![0].to).toEqual([124, 124]);
  });
});

describe('steps in the store', () => {
  const steps = (store: ReturnType<typeof fresh>) => store.getState().project.steps ?? [];

  it('adds a step after the one at the playhead, selects it, and lengthens the video when needed', () => {
    const store = fresh();
    const first = store.getState().addStep();
    expect(first).toBe('step1');
    store.getState().updateStep(first, { hold: 9 });
    store.getState().setTime(1);
    const second = store.getState().addStep();
    expect(steps(store).map((s) => s.id)).toEqual(['step1', 'step2']);
    expect(store.getState().selectedId).toBe(second);
    expect(store.getState().project.duration).toBe(12);
  });

  it('lengthens the video when a step grows past its end, never shortens it', () => {
    const store = fresh();
    const first = store.getState().addStep();
    store.getState().setTime(1);
    const second = store.getState().addStep();
    store.getState().updateStep(second, { hold: 9 });
    expect(store.getState().project.duration).toBe(12);
    store.getState().updateStep(second, { hold: 1 });
    expect(store.getState().project.duration).toBe(12);
    expect(first).toBe('step1');
  });

  it('removing an item takes it out of every step', () => {
    const store = fresh();
    const a = store.getState().addItem('rect');
    const s1 = store.getState().addStep();
    store.getState().updateStep(s1, { add: [a] });
    const s2 = store.getState().addStep(s1);
    store.getState().updateStep(s2, { move: { [a]: { scale: 2 } }, remove: [a] });
    store.getState().removeItem(a);
    expect(steps(store).map((s) => [s.add, s.remove, s.move])).toEqual([
      [[], [], {}],
      [[], [], {}],
    ]);
  });

  it('deleting a step hands its adds and removes on', () => {
    const store = fresh();
    const a = store.getState().addItem('rect');
    const b = store.getState().addItem('circle');
    const s1 = store.getState().addStep();
    const s2 = store.getState().addStep(s1);
    const s3 = store.getState().addStep(s2);
    store.getState().updateStep(s1, { add: [a] });
    store.getState().updateStep(s2, { add: [b], remove: [a] });
    store.getState().removeStep(s2);
    expect(steps(store).map((s) => [s.id, s.add, s.remove])).toEqual([
      [s1, [a, b], []],
      [s3, [], [a]],
    ]);
  });

  it('removing the first step hands its adds to the next one', () => {
    const store = fresh();
    const a = store.getState().addItem('rect');
    const s1 = store.getState().addStep();
    const s2 = store.getState().addStep(s1);
    store.getState().updateStep(s1, { add: [a] });
    store.getState().removeStep(s1);
    expect(steps(store)).toMatchObject([{ id: s2, add: [a] }]);
  });

  it('moves a step earlier or later', () => {
    const store = fresh();
    const s1 = store.getState().addStep();
    const s2 = store.getState().addStep(s1);
    store.getState().moveStep(s2, 'earlier');
    expect(steps(store).map((s) => s.id)).toEqual([s2, s1]);
  });

  it('a duplicate of an item steps control joins the same steps', () => {
    const store = fresh();
    const a = store.getState().addItem('rect');
    const s1 = store.getState().addStep();
    store.getState().updateStep(s1, { add: [a] });
    const copy = store.getState().duplicateItem(a)!;
    expect(steps(store)[0].add).toEqual([a, copy]);
  });

  it('Delete on a selected step removes it, and its id frees up for new items', () => {
    const store = fresh();
    const s1 = store.getState().addStep();
    store.getState().removeItem(s1);
    expect(steps(store)).toEqual([]);
  });

  it('items and clips that ran to the end of the video still do after a step lengthens it', () => {
    const base = defaultProject();
    const make = (id: string, start: number, end: number) => ({ ...createItem('rect', { center: { x: 300, y: 300 }, time: 0, projectDuration: 6, existing: [] }), id, name: id, start, end });
    const project = {
      ...base,
      duration: 6,
      items: [make('title', 0, 6), make('early', 0, 4)],
      sounds: [{ ...newClip('sound1', 'effect', { builtin: 'ding' }, 2), length: 4 }, { ...newClip('sound2', 'effect', { builtin: 'ding' }, 1), length: 2 }],
    };
    const store = createEditorStore(project);
    const s1 = store.getState().addStep();
    const s2 = store.getState().addStep(s1);
    store.getState().addStep(s2);
    const state = store.getState();
    expect(state.project.duration).toBe(9);
    expect(state.project.items.map((item) => [item.id, item.start, item.end])).toEqual([
      ['title', 0, 9],
      ['early', 0, 4],
    ]);
    expect(state.project.sounds!.map((clip) => [clip.id, clip.at, clip.length])).toEqual([
      ['sound1', 2, 7],
      ['sound2', 1, 2],
    ]);
    const read = sceneToProject(state.sceneText);
    expect(read.problems).toEqual([]);
    expect(read.project!.items.map((item) => [item.id, item.end])).toEqual([
      ['title', 9],
      ['early', 4],
    ]);
    store.temporal.getState().undo();
    expect(store.getState().project.items[0].end).toBe(6);
  });

  it("drops a step change a shorter hold pushes onto the item's own move, so the code still reads", () => {
    const store = fresh();
    const a = store.getState().addItem('rect');
    store.getState().updateItem(a, { moves: [{ start: 1.5, end: 2, easing: 'linear', scale: 2 }] });
    const s1 = store.getState().addStep();
    store.getState().updateStep(s1, { add: [a] });
    const s2 = store.getState().addStep(s1);
    store.getState().updateStep(s2, { move: { [a]: { to: [500, 500] } } });
    expect(steps(store)[1].move).toEqual({ [a]: { to: [500, 500] } });
    store.getState().updateStep(s1, { hold: 1.5 });
    expect(steps(store)[1].move).toEqual({});
    const read = sceneToProject(store.getState().sceneText);
    expect(read.problems).toEqual([]);
    expect(read.project!.steps!.map((s) => s.hold)).toEqual([1.5, 3]);
  });

  it('a new canvas size moves captions left at the default place to the new default', () => {
    const store = fresh();
    store.getState().addStep();
    store.getState().updateProject({ captions: { at: [540, 1720], fontSize: 50, color: '#ffffff', pill: false } });
    store.getState().updateProject({ width: 1920, height: 1080 });
    expect(store.getState().project.captions).toEqual({ at: [960, 880], fontSize: 50, color: '#ffffff', pill: false });
    store.getState().updateProject({ captions: { at: [960, 300], fontSize: 50, color: '#ffffff', pill: false } });
    store.getState().updateProject({ width: 1080, height: 1920 });
    expect(store.getState().project.captions!.at).toEqual([960, 300]);
  });

  it('a glow that followed a removed step lets go', () => {
    const store = fresh();
    const a = store.getState().addItem('rect');
    const s1 = store.getState().addStep();
    store.getState().updateItem(a, { glow: { windows: [{ item: s1 }], color: '#ffffff', strength: 1, breathe: false, focus: false } });
    store.getState().removeStep(s1);
    expect(items(store)[0].glow).toBeUndefined();
  });

  it('adds an image at its picture shape', () => {
    setImageSizeLookup((file) => (file === 'shot.png' ? { width: 1000, height: 500 } : undefined));
    const store = createEditorStore(defaultProject());
    const id = store.getState().addItem('image', { imageFile: 'shot.png', center: { x: 540, y: 960 } });
    const item = store.getState().project.items.find((i) => i.id === id)!;
    expect(item.image?.file).toBe('shot.png');
    expect([item.width, item.height]).toEqual([600, 300]);
    expect(store.getState().sceneText).toContain('image: shot.png');
    setImageSizeLookup(() => undefined);
  });
});

describe("editor-made items in a themed scene", () => {
  const fromScene = (text: string) => createEditorStore(sceneToProject(text).project!, text);
  const MONO = '# mono scene\ncanvas:\n  font: mono\nitems:\n  - id: a # the box\n    box: A\n    at: [540, 600]\n';
  const PAPER = '# paper scene\ncanvas:\n  theme: paper\nitems:\n  - id: a # the box\n    box: A\n    at: [540, 600]\n';

  it('adds a meter in the canvas font and keeps the comments in the code', () => {
    const store = fromScene(MONO);
    const id = store.getState().addItem('meter');
    expect(items(store).find((item) => item.id === id)!.text!.font).toBe('mono');
    const text = store.getState().sceneText;
    expect(text).toContain('# mono scene');
    expect(text).toContain('# the box');
    expect(text).toContain(`id: ${id}`);
  });

  it('adds an arrow label the way the panel does and keeps the comments in the code', () => {
    const store = fromScene(MONO);
    const id = store.getState().connect({ item: 'a' }, { point: [540, 1500] });
    const { theme, font } = projectLook(store.getState().project);
    store.getState().updateItem(id, { text: { ...linkLabel('', undefined, theme, font), content: 'GET' } });
    const text = store.getState().sceneText;
    expect(text).toContain('# mono scene');
    expect(text).toContain('# the box');
    expect(text).toContain('label: GET');
  });

  it("adds items in the scene's theme, writing none of its defaults", () => {
    const store = fromScene(PAPER);
    const id = store.getState().addItem('rect');
    expect(items(store).find((item) => item.id === id)!.style.fill).toBe('#ffffff');
    const text = store.getState().sceneText;
    expect(text).toContain('# paper scene');
    expect(text).toContain('# the box');
    const written = parse(text).items.find((item: { id: string }) => item.id === id);
    expect(written).not.toHaveProperty('fill');
    expect(written).not.toHaveProperty('border');
  });

  it('connects in the scene theme', () => {
    const store = fromScene(PAPER);
    const id = store.getState().connectToNew({ item: 'a' }, [540, 1400])!;
    const arrow = items(store).find((item) => item.link)!;
    expect(arrow.style.stroke).toBe('#1c2116');
    expect(items(store).find((item) => item.id === id)!.style.fill).toBe('#ffffff');
    expect(store.getState().sceneText).toContain('# the box');
    expect(parse(store.getState().sceneText).items.every((item: Record<string, unknown>) => !('fill' in item) && !('color' in item))).toBe(true);
  });
});
