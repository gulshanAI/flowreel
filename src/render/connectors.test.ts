import { describe, expect, it } from 'vitest';
import { connectorPoints, partialPolyline, polylineBox, type Bounds } from './connectors';

const rect = (x: number, y: number, width = 100, height = 50): Bounds => ({ x, y, width, height, round: false });

describe('connectorPoints', () => {
  it('runs a straight connector between facing edges, leaving a gap', () => {
    expect(connectorPoints(rect(0, 0), rect(300, 0), 'straight', 10)).toEqual([110, 25, 290, 25]);
  });

  it('stops at the edge of a circle along a diagonal', () => {
    const circle: Bounds = { x: 0, y: 0, width: 100, height: 100, round: true };
    const [sx, sy] = connectorPoints(circle, rect(400, 400, 100, 100), 'straight', 0);
    expect(sx).toBeCloseTo(50 + 50 / Math.SQRT2);
    expect(sy).toBeCloseTo(50 + 50 / Math.SQRT2);
  });

  it('draws nothing between overlapping items', () => {
    expect(connectorPoints(rect(0, 0), rect(40, 0), 'straight')).toEqual([]);
  });

  it('routes an elbow along the dominant horizontal axis', () => {
    expect(connectorPoints(rect(0, 0), rect(300, 200), 'elbow', 10)).toEqual([110, 25, 200, 25, 200, 225, 290, 225]);
  });

  it('routes an elbow vertically when the items are stacked', () => {
    expect(connectorPoints(rect(0, 0), rect(150, 300), 'elbow', 10)).toEqual([50, 60, 50, 175, 200, 175, 200, 290]);
  });
});

describe('partialPolyline', () => {
  it('cuts a polyline at a fraction of its length', () => {
    expect(partialPolyline([0, 0, 100, 0, 100, 100], 0.75)).toEqual([0, 0, 100, 0, 100, 50]);
  });

  it('returns nothing at zero and everything at one', () => {
    expect(partialPolyline([0, 0, 10, 0], 0)).toEqual([]);
    expect(partialPolyline([0, 0, 10, 0], 1)).toEqual([0, 0, 10, 0]);
  });
});

describe('polylineBox', () => {
  it('encloses every point', () => {
    expect(polylineBox([110, 25, 200, 25, 200, 225])).toEqual({ x: 110, y: 25, width: 90, height: 200 });
  });
});
