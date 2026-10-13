import { describe, expect, it } from 'vitest';
import { flowArrivals, flowDots } from './flow';
import { pathLength } from './paths';
import type { Flow, Point } from '../model/types';

const line: Point[] = [
  [0, 0],
  [1000, 0],
];
const flow = (dots: number, speed = 100): Flow => ({ dots, speed, color: '#f5a524' });
const xs = (time: number, f = flow(8)) => flowDots(line, f, time, 'a:8', 6).map((d) => d.point[0]);

describe('flowDots', () => {
  it('is repeatable for the same seed and changes with the seed', () => {
    expect(flowDots(line, flow(8), 7, 'a:8', 6)).toEqual(flowDots(line, flow(8), 7, 'a:8', 6));
    expect(flowDots(line, flow(8), 7, 'b:8', 6)).not.toEqual(flowDots(line, flow(8), 7, 'a:8', 6));
  });

  it('lets the first dot leave the start at time 0 and travel at the flow speed', () => {
    expect(xs(0)).toEqual([0]);
    expect(Math.max(...xs(2.5))).toBeCloseTo(250);
  });

  it('keeps about `dots` on the path once running', () => {
    let total = 0;
    const samples = 200;
    for (let i = 0; i < samples; i++) total += xs(20 + i * 0.37).length;
    const average = total / samples;
    expect(average).toBeGreaterThan(8 * 0.7);
    expect(average).toBeLessThan(8 * 1.3);
  });

  it('spaces dots unevenly, like real traffic', () => {
    const sorted = xs(30, flow(12)).sort((a, b) => a - b);
    const gaps = sorted.slice(1).map((x, i) => x - sorted[i]);
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    const spread = Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length);
    expect(spread / mean).toBeGreaterThan(0.3);
  });

  it('never lets dots overlap', () => {
    const short: Point[] = [
      [0, 0],
      [200, 0],
    ];
    for (const time of [5, 9.3, 14.7]) {
      const sorted = flowDots(short, flow(50, 300), time, 'dense', 6)
        .map((d) => d.point[0])
        .sort((a, b) => a - b);
      for (let i = 1; i < sorted.length; i++) expect(sorted[i] - sorted[i - 1]).toBeGreaterThanOrEqual(15 - 1e-6);
    }
  });

  it('fades dots in at the start and out at the end', () => {
    const single = (time: number) => flowDots(line, flow(1, 100), time, 'one', 6).find((d) => Math.abs(d.point[0] - time * 100) < 1e-6)!;
    expect(single(0.1).opacity).toBeCloseTo(0.25);
    expect(single(5).opacity).toBe(1);
    expect(single(9.9).opacity).toBeCloseTo(0.25);
  });

  it('follows bends in the path', () => {
    const bend: Point[] = [
      [0, 0],
      [100, 0],
      [100, 100],
    ];
    const [dot] = flowDots(bend, flow(1, 100), 1.5, 'one', 6);
    expect(dot.point[0]).toBeCloseTo(100);
    expect(dot.point[1]).toBeCloseTo(50);
  });

  it('draws nothing before it starts or on a tiny path', () => {
    expect(flowDots(line, flow(8), -0.1, 'a', 6)).toEqual([]);
    expect(
      flowDots(
        [
          [0, 0],
          [0.5, 0],
        ],
        flow(8),
        3,
        'a',
        6,
      ),
    ).toEqual([]);
    expect(flowDots([[0, 0]], flow(8), 3, 'a', 6)).toEqual([]);
  });

  it('reports when dots reach the end, matching where flowDots draws them', () => {
    const arrivals = flowArrivals(pathLength(line), flow(8), 'a:8', 6, 30);
    expect(arrivals[0]).toBeCloseTo(10);
    for (const a of arrivals.slice(0, 5)) {
      const just = flowDots(line, flow(8), a - 0.001, 'a:8', 6).map((d) => d.point[0]);
      expect(Math.max(...just)).toBeGreaterThan(999);
    }
    expect(arrivals.every((a) => a <= 30)).toBe(true);
    expect(flowArrivals(0, flow(8), 'a', 6, 30)).toEqual([]);
  });

  it('stays fast on a long, dense flow', () => {
    const begin = performance.now();
    for (let frame = 0; frame < 30; frame++) flowDots(line, flow(50, 2000), 120 - frame / 30, 'busy', 6);
    expect(performance.now() - begin).toBeLessThan(200);
  });
});

describe('reference length', () => {
  const flow = { dots: 4, speed: 100, color: '#fff' };
  const path: Point[] = [[0, 0], [400, 0]];

  it('changes nothing when the path keeps its length', () => {
    expect(flowDots(path, flow, 3, 's', 4, 400)).toEqual(flowDots(path, flow, 3, 's', 4));
  });

  it('keeps dots on schedule on a stretched path: same share of the path, same arrivals', () => {
    const stretched: Point[] = [[0, 0], [800, 0]];
    const short = flowDots(path, flow, 3, 's', 4);
    const long = flowDots(stretched, flow, 3, 's', 4, 400);
    expect(long.map((d) => d.point[0])).toEqual(short.map((d) => d.point[0] * 2));
    expect(flowArrivals(400, flow, 's', 4, 10)).toEqual(flowArrivals(pathLength(path), flow, 's', 4, 10));
  });
});
