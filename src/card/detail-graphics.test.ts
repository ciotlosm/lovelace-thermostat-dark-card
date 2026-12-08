import { describe, expect, it } from 'vitest';
import type { ModeChange } from './detail-data';
import {
  ARC_CENTRE,
  ARC_RADIUS,
  ARC_START_DEGREES,
  ARC_SWEEP_DEGREES,
  arcPath,
  arcPoint,
  gaugeScale,
  numbersOf,
  percentOf,
  RING_LENGTH,
  ringOffset,
  timelineSegments,
  timelineState,
} from './detail-graphics';

const HOUR = 3600;

function change(time: number, from: string | null, to: string): ModeChange {
  return { time, from, to, actor: { userId: null, source: null } };
}

describe('the numbers of a setpoint', () => {
  it('reads a single target', () => {
    expect(numbersOf('21')).toEqual([21]);
  });

  it('reads a range', () => {
    expect(numbersOf('20–22')).toEqual([20, 22]);
  });

  it('reads a target with a decimal', () => {
    expect(numbersOf('23.5')).toEqual([23.5]);
  });

  it('has none when there is no setpoint', () => {
    expect(numbersOf(null)).toEqual([]);
    expect(numbersOf(undefined)).toEqual([]);
    expect(numbersOf('none')).toEqual([]);
  });
});

describe('the scale of an arc', () => {
  it('is the range of the thermostat', () => {
    expect(gaugeScale([21, 23.5], 15, 30)).toEqual({ min: 15, max: 30 });
  });

  it('fits the values when the thermostat publishes no range', () => {
    expect(gaugeScale([21, 23.5], null, null)).toEqual({ min: 20, max: 24.5 });
  });

  it('stretches to hold a value outside the range', () => {
    expect(gaugeScale([21, 32], 15, 30)).toEqual({ min: 15, max: 32 });
    expect(gaugeScale([10, 21], 15, 30)).toEqual({ min: 10, max: 30 });
  });

  it('is never without width', () => {
    expect(gaugeScale([21], 21, 21)).toEqual({ min: 20, max: 22 });
  });

  it('is nothing without a value', () => {
    expect(gaugeScale([], 15, 30)).toBeNull();
  });
});

describe('the point of an arc', () => {
  const scale = { min: 15, max: 30 };

  it('begins at the lower left and ends at the lower right', () => {
    const start = arcPoint(scale.min, scale);
    const end = arcPoint(scale.max, scale);
    expect(start.degrees).toBe(ARC_START_DEGREES);
    expect(end.degrees).toBe(ARC_START_DEGREES + ARC_SWEEP_DEGREES);
    expect(start.x).toBeLessThan(ARC_CENTRE);
    expect(start.y).toBeGreaterThan(ARC_CENTRE);
    expect(end.x).toBeGreaterThan(ARC_CENTRE);
    expect(end.y).toBeGreaterThan(ARC_CENTRE);
  });

  it('sits on the radius of the arc', () => {
    const point = arcPoint(22, scale);
    const distance = Math.hypot(point.x - ARC_CENTRE, point.y - ARC_CENTRE);
    expect(distance).toBeCloseTo(ARC_RADIUS, 6);
  });

  it('passes over the top in the middle of the scale', () => {
    const middle = arcPoint(22.5, scale);
    expect(middle.y).toBeLessThan(ARC_CENTRE);
  });

  it('keeps a value outside the scale on the arc', () => {
    expect(arcPoint(40, scale).degrees).toBe(ARC_START_DEGREES + ARC_SWEEP_DEGREES);
    expect(arcPoint(0, scale).degrees).toBe(ARC_START_DEGREES);
  });
});

describe('the path of an arc', () => {
  const scale = { min: 15, max: 30 };

  it('draws the whole scale the long way round', () => {
    const path = arcPath(scale.min, scale.max, scale);
    expect(path).toMatch(/^M [\d.]+ [\d.]+ A 42 42 0 1 1 [\d.]+ [\d.]+$/);
  });

  it('draws a short move the short way round', () => {
    const path = arcPath(21, 23.5, scale);
    expect(path).toContain('A 42 42 0 0 1');
  });

  it('draws the same arc whichever value comes first', () => {
    expect(arcPath(23.5, 21, scale)).toBe(arcPath(21, 23.5, scale));
  });
});

describe('the stretches of the timeline', () => {
  const end = 100 * HOUR;
  const window = 48 * HOUR;

  it('covers the whole window with nothing known', () => {
    expect(timelineSegments([], end, window)).toEqual([{ start: end - window, end, mode: null }]);
  });

  it('runs from the oldest change to the end of the window', () => {
    const modes = [change(end - 2 * HOUR, 'off', 'heat'), change(end - 5 * HOUR, 'heat', 'off')];
    expect(timelineSegments(modes, end, window)).toEqual([
      { start: end - window, end: end - 5 * HOUR, mode: 'heat' },
      { start: end - 5 * HOUR, end: end - 2 * HOUR, mode: 'off' },
      { start: end - 2 * HOUR, end, mode: 'heat' },
    ]);
  });

  it('opens the window in the state a change before it left behind', () => {
    const modes = [change(end - 2 * HOUR, 'off', 'heat'), change(end - 60 * HOUR, 'heat', 'off')];
    expect(timelineSegments(modes, end, window)).toEqual([
      { start: end - window, end: end - 2 * HOUR, mode: 'off' },
      { start: end - 2 * HOUR, end, mode: 'heat' },
    ]);
  });

  it('leaves out a change at or after the end of the window', () => {
    const modes = [change(end + HOUR, 'off', 'heat'), change(end - 2 * HOUR, 'heat', 'off')];
    expect(timelineSegments(modes, end, window)).toEqual([
      { start: end - window, end: end - 2 * HOUR, mode: 'heat' },
      { start: end - 2 * HOUR, end, mode: 'off' },
    ]);
  });

  it('covers the window without a gap or an overlap', () => {
    const modes = [
      change(end - 2 * HOUR, 'off', 'heat'),
      change(end - 5 * HOUR, 'heat', 'off'),
      change(end - 30 * HOUR, 'off', 'heat'),
    ];
    const segments = timelineSegments(modes, end, window);
    expect(segments[0]?.start).toBe(end - window);
    expect(segments[segments.length - 1]?.end).toBe(end);
    for (let index = 1; index < segments.length; index += 1) {
      expect(segments[index]?.start).toBe(segments[index - 1]?.end);
    }
  });
});

describe('how a stretch of the timeline is drawn', () => {
  it('is off only for the off mode', () => {
    expect(timelineState('off')).toBe('off');
    expect(timelineState('heat')).toBe('on');
    expect(timelineState('heat_cool')).toBe('on');
  });

  it('is unknown when nothing says', () => {
    expect(timelineState(null)).toBe('unknown');
  });
});

describe('the percentage of a reading', () => {
  it('reads a percentage', () => {
    expect(percentOf('68 %')).toBe(68);
    expect(percentOf('87%')).toBe(87);
    expect(percentOf('12.5 %')).toBe(12.5);
  });

  it('keeps a reading inside the ring', () => {
    expect(percentOf('140 %')).toBe(100);
    expect(percentOf('-5 %')).toBe(0);
  });

  it('has none when the reading is not a percentage', () => {
    expect(percentOf('Open')).toBeNull();
    expect(percentOf('Closed')).toBeNull();
    expect(percentOf('21.5 °C')).toBeNull();
  });
});

describe('the ring of a gauge', () => {
  it('is empty at nothing and full at a hundred', () => {
    expect(ringOffset(0)).toBeCloseTo(RING_LENGTH, 6);
    expect(ringOffset(100)).toBeCloseTo(0, 6);
  });

  it('covers half the ring at fifty', () => {
    expect(ringOffset(50)).toBeCloseTo(RING_LENGTH / 2, 6);
  });

  it('keeps a reading outside the ring on the ring', () => {
    expect(ringOffset(140)).toBeCloseTo(0, 6);
    expect(ringOffset(-10)).toBeCloseTo(RING_LENGTH, 6);
  });
});
