/**
 * The data of the advanced screen, worked out from what Home Assistant's
 * history and logbook APIs return.
 *
 * The two APIs answer different questions and neither answers both:
 *
 * - The **history** says what the entity looked like over time: the setpoint
 *   it was following, and the HVAC mode it was in. It carries no context, so
 *   it cannot say who changed anything.
 * - The **logbook** says who did what: every entry carries the user behind the
 *   change. It carries no history, so it cannot say what the value was before.
 *
 * So the setpoint changes come from the history, and the user behind them from
 * the logbook, matched by the time the two share.
 */

/** One state of an entity, as the history API sends it. */
export interface HistoryState {
  /** The state itself. */
  s: string;
  /** The attributes of the state. */
  a?: Record<string, unknown>;
  /** When the state was last updated, in seconds since the epoch. */
  lu: number;
  /** When the state last changed, in seconds since the epoch. */
  lc?: number;
}

/** The history of one entity. */
export type HistoryStates = Record<string, HistoryState[]>;

/** One entry of the logbook. */
export interface LogbookEntry {
  /** When it happened, in seconds since the epoch. */
  when: number;
  name?: string;
  message?: string;
  entity_id?: string;
  state?: string;
  context_id?: string;
  context_user_id?: string | null;
  context_domain?: string | null;
  context_service?: string | null;
  context_source?: string | null;
  context_entity_id?: string | null;
}

/** Who made a change. */
export interface ChangeActor {
  /** The user who made it, when the logbook knows one. */
  userId: string | null;
  /** What made it, when it was not a user — an automation, a script. */
  source: string | null;
}

/** A change of the setpoint. */
export interface SetpointChange {
  /** When it happened, in seconds since the epoch. */
  time: number;
  /** The setpoint before the change, or `null` when there was none. */
  from: string | null;
  /** The setpoint after the change. */
  to: string | null;
  actor: ChangeActor;
}

/** A change of the HVAC mode. */
export interface ModeChange {
  /** When it happened, in seconds since the epoch. */
  time: number;
  /** The mode before the change, or `null` when there was none. */
  from: string | null;
  /** The mode after the change. */
  to: string;
  actor: ChangeActor;
}

/** Everything the advanced screen shows. */
export interface DetailData {
  /** The setpoint changes, newest first. */
  setpoints: SetpointChange[];
  /** The HVAC mode changes, newest first. */
  modes: ModeChange[];
}

/**
 * How far apart a change and the logbook entry about it may be, in seconds.
 *
 * The two APIs record the same change, but the logbook writes its entry when
 * the service is called and the history writes its state when the entity
 * reports the new value — a moment apart, never far.
 */
const ACTOR_MATCH_WINDOW = 300;

/** How many hours of history the advanced screen asks for. */
export const HISTORY_HOURS = 48;

/**
 * The setpoint an entity was following, as it is written down.
 *
 * A device in `heat_cool` follows a range, every other mode a single target.
 */
export function setpointOf(attributes: Record<string, unknown> | undefined): string | null {
  if (!attributes) return null;
  const temperature = attributes.temperature;
  if (typeof temperature === 'number' && Number.isFinite(temperature)) return String(temperature);
  const low = attributes.target_temp_low;
  const high = attributes.target_temp_high;
  if (typeof low === 'number' && typeof high === 'number') return `${low}–${high}`;
  return null;
}

/**
 * Who made a change at a given time.
 *
 * The logbook entry closest in time wins, and only when it is close enough:
 * a change nobody made through the interface has no user, and the entry of
 * something else that happened nearby is not its author.
 */
export function actorAt(time: number, entries: LogbookEntry[]): ChangeActor {
  let closest: LogbookEntry | undefined;
  let closestDelta = Number.POSITIVE_INFINITY;
  for (const entry of entries) {
    const delta = Math.abs(entry.when - time);
    if (delta < closestDelta) {
      closestDelta = delta;
      closest = entry;
    }
  }
  if (!closest || closestDelta > ACTOR_MATCH_WINDOW) return { userId: null, source: null };
  return {
    userId: closest.context_user_id ?? null,
    source: closest.context_user_id
      ? null
      : (closest.context_source ?? closest.context_domain ?? null),
  };
}

/**
 * The setpoint changes of an entity, newest first.
 *
 * The history of a climate entity holds a state for every change of its
 * attributes, so two states with a different setpoint are a change of it. The
 * time of the change is when the state was last updated: a climate entity
 * changes its setpoint without its state changing.
 */
export function setpointChanges(states: HistoryState[], entries: LogbookEntry[]): SetpointChange[] {
  const changes: SetpointChange[] = [];
  let previous: string | null = null;
  let previousTime = 0;
  for (const state of states) {
    const setpoint = setpointOf(state.a);
    if (setpoint === null) continue;
    if (setpoint !== previous) {
      // The first state of the history is the setpoint the entity already had
      // when the window began — that is not a change, so it is left out.
      if (previous !== null) {
        changes.push({
          time: state.lu,
          from: previous,
          to: setpoint,
          actor: actorAt(state.lu, entries),
        });
      }
      previous = setpoint;
      previousTime = state.lu;
    }
  }
  void previousTime;
  return changes.reverse();
}

/**
 * The HVAC mode changes of an entity, newest first.
 *
 * The state of a climate entity is its HVAC mode, so every change of the
 * state is a change of the mode. The time is when the state last changed,
 * which is not the same as when it was last updated.
 */
export function modeChanges(states: HistoryState[], entries: LogbookEntry[]): ModeChange[] {
  const changes: ModeChange[] = [];
  let previous: string | null = null;
  for (const state of states) {
    const mode = state.s;
    if (!mode || mode === 'unknown' || mode === 'unavailable') continue;
    if (previous !== null && mode !== previous) {
      changes.push({
        time: state.lc ?? state.lu,
        from: previous,
        to: mode,
        actor: actorAt(state.lc ?? state.lu, entries),
      });
    }
    previous = mode;
  }
  return changes.reverse();
}

/**
 * The names of the users Home Assistant knows, by their user id.
 *
 * A person entity carries the id of the user behind it, and its friendly name
 * is the name to show for a change that user made.
 */
export function userNames(
  states: Record<string, { attributes: Record<string, unknown> }>,
): Map<string, string> {
  const names = new Map<string, string>();
  for (const entity of Object.values(states)) {
    const userId = entity.attributes?.user_id;
    if (typeof userId !== 'string' || !userId) continue;
    const name = entity.attributes.friendly_name;
    names.set(userId, typeof name === 'string' ? name : userId);
  }
  return names;
}

/**
 * The data of the advanced screen, from what the two APIs returned.
 */
export function buildDetailData(
  history: HistoryStates,
  entityId: string,
  entries: LogbookEntry[],
): DetailData {
  const states = history[entityId] ?? [];
  return {
    setpoints: setpointChanges(states, entries),
    modes: modeChanges(states, entries),
  };
}
