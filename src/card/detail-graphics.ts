/**
 * The drawings of the advanced screen: where a setpoint moved on the scale of
 * the thermostat, when the device was on and off, and how full a gauge is.
 *
 * Every drawing is worked out here, apart from the card, so that the numbers
 * behind it can be checked on their own.
 */

import type { ModeChange } from './detail-data';

/** The size of the drawing an arc is drawn in. */
export const ARC_SIZE = 100;
/** The middle of that drawing. */
export const ARC_CENTRE = ARC_SIZE / 2;
/** The radius of the arc, in the units of the drawing. */
export const ARC_RADIUS = 42;
/**
 * Where the arc begins, in degrees, and how far it sweeps.
 *
 * It opens at the bottom, the way the dial does: the scale runs from the lower
 * left, over the top, to the lower right.
 */
export const ARC_START_DEGREES = 135;
export const ARC_SWEEP_DEGREES = 270;

/** The size of the drawing a ring is drawn in, and the radius of the ring. */
export const RING_SIZE = 28;
export const RING_RADIUS = 11;
/** The length of the whole ring, which a percentage covers a part of. */
export const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/** The scale a drawing is measured on. */
export interface Scale {
  min: number;
  max: number;
}

/** One stretch of the history window. */
export interface TimelineSegment {
  /** When the stretch began, in seconds since the epoch. */
  start: number;
  /** When it ended. */
  end: number;
  /** The mode the device was in, or `null` when nothing says. */
  mode: string | null;
}

/** The numbers a setpoint carries, e.g. `21` or `20–22`. */
export function numbersOf(text: string | null | undefined): number[] {
  if (!text) return [];
  const found = text.match(/\d+(?:\.\d+)?/g);
  return found ? found.map(Number).filter((value) => Number.isFinite(value)) : [];
}

/**
 * The scale an arc is drawn on.
 *
 * The thermostat publishes the range it can be set to, and that is the scale
 * the dial itself uses. A reading outside it — a history that reaches further
 * than the device says it can — stretches the scale rather than being drawn
 * off the arc.
 */
export function gaugeScale(values: number[], min: number | null, max: number | null): Scale | null {
  if (values.length === 0) return null;
  const lowest = Math.min(...values);
  const highest = Math.max(...values);
  const floor = min !== null && Number.isFinite(min) ? min : lowest - 1;
  const ceiling = max !== null && Number.isFinite(max) ? max : highest + 1;
  const from = Math.min(floor, lowest);
  const to = Math.max(ceiling, highest);
  // A scale of no width would put every value in the same place.
  return to > from ? { min: from, max: to } : { min: from - 1, max: from + 1 };
}

/** The point of the arc a value sits on. */
export function arcPoint(value: number, scale: Scale): { x: number; y: number; degrees: number } {
  const span = scale.max - scale.min;
  const fraction = span > 0 ? (value - scale.min) / span : 0;
  const clamped = Math.min(Math.max(fraction, 0), 1);
  const degrees = ARC_START_DEGREES + ARC_SWEEP_DEGREES * clamped;
  const radians = (degrees * Math.PI) / 180;
  return {
    x: ARC_CENTRE + ARC_RADIUS * Math.cos(radians),
    y: ARC_CENTRE + ARC_RADIUS * Math.sin(radians),
    degrees,
  };
}

/**
 * The path of the arc between two values.
 *
 * The arc is drawn the short way round when it can be: a change from 20 to 22
 * is a short piece of the scale, whichever of the two is the older one.
 */
export function arcPath(from: number, to: number, scale: Scale): string {
  const start = arcPoint(Math.min(from, to), scale);
  const end = arcPoint(Math.max(from, to), scale);
  const large = end.degrees - start.degrees > 180 ? 1 : 0;
  const point = (at: { x: number; y: number }) => `${at.x.toFixed(2)} ${at.y.toFixed(2)}`;
  return `M ${point(start)} A ${ARC_RADIUS} ${ARC_RADIUS} 0 ${large} 1 ${point(end)}`;
}

/**
 * The stretches of the history window, oldest first.
 *
 * The changes are newest first, so they are walked backwards from the end of
 * the window: every change closes the stretch before it and opens the one
 * that follows. A change that happened before the window began says which
 * state the window opens in.
 */
export function timelineSegments(
  modes: ModeChange[],
  end: number,
  windowSeconds: number,
): TimelineSegment[] {
  const start = end - windowSeconds;
  const segments: TimelineSegment[] = [];
  let cursor = end;
  // The newest change at or before the end of the window says what the device
  // was doing when the window closed; a later one has not happened yet.
  let mode: string | null = modes.find((change) => change.time <= end)?.to ?? null;
  for (const change of modes) {
    // A change at or after the cursor is one the walk has already covered.
    if (change.time >= cursor) continue;
    if (change.time <= start) {
      // The window opens in the state this change left the device in.
      mode = change.to;
      break;
    }
    segments.push({ start: change.time, end: cursor, mode });
    cursor = change.time;
    mode = change.from;
  }
  if (cursor > start) segments.push({ start, end: cursor, mode });
  return segments.reverse();
}

/** How a stretch of the timeline is drawn: on, off, or nothing known. */
export function timelineState(mode: string | null): 'on' | 'off' | 'unknown' {
  if (mode === null) return 'unknown';
  return mode === 'off' ? 'off' : 'on';
}

/** The percentage a reading carries, e.g. `68 %` — or `null` when it carries none. */
export function percentOf(value: string): number | null {
  const found = value.match(/(-?\d+(?:\.\d+)?)\s*%/);
  if (!found) return null;
  const parsed = Number(found[1]);
  if (!Number.isFinite(parsed)) return null;
  return Math.min(Math.max(parsed, 0), 100);
}

/** How much of the ring a percentage covers. */
export function ringOffset(percent: number): number {
  const clamped = Math.min(Math.max(percent, 0), 100);
  return RING_LENGTH * (1 - clamped / 100);
}
