import type { HassEntityState } from 'home-assistant-js-websocket';
import { ICON_PATHS } from './icons';
import { localize } from './localize/index';

/**
 * What a badge next to the dial shows.
 *
 * The badges are derived from the entities the card knows about, so the card
 * stays free of any integration: a valve is a `valve.*` entity, a battery is a
 * `sensor.*` entity with the battery device class, and a door or window is a
 * `binary_sensor.*` entity with the matching device class.
 */
export type BadgeKind = 'valve' | 'battery' | 'door' | 'window' | 'sensor';

/**
 * Which badges the dial shows.
 *
 * - `auto` shows only what needs attention: a battery that is low, a door or
 *   window that stands open, a valve that is not closed. A card that has
 *   nothing to report shows no badge at all.
 * - `always` shows every entity, whatever it reports.
 * - `off` shows none.
 *
 * The advanced screen lists every entity in all three cases, so `auto` hides
 * nothing — it only keeps the dial quiet.
 */
export type BadgeDisplay = 'auto' | 'always' | 'off';

/** One badge next to the dial. */
export interface SensorBadge {
  /** The entity the badge reads. */
  entityId: string;
  kind: BadgeKind;
  /** The path of the MDI icon, on its own 24x24 viewBox. */
  icon: string;
  /** The value the badge shows, e.g. "68 %". */
  value: string;
  /** The friendly name of the entity. */
  name: string;
  /** Whether the reading is a warning — an open door, a battery that is low. */
  alert: boolean;
  /**
   * Whether the reading is worth a place on the dial when the dial shows only
   * what needs attention.
   *
   * A battery is worth it while it is low, a door or window while it stands
   * open, and a valve while it lets anything through — those are the readings
   * that say something is happening. An entity of no known kind is always
   * worth it: the card has nothing to judge it by, and somebody asked for it.
   */
  attention: boolean;
}

/** The device classes that mean "a door or a window". */
const OPENING_DEVICE_CLASSES = ['door', 'window', 'opening', 'garage_door'];

/**
 * A battery below this many percent is a battery that wants attention.
 *
 * Below it the badge appears on the dial; at or above it the dial stays quiet.
 * Thirty percent leaves time to change a battery before the device drops out,
 * which is what the low-battery warnings of the integrations themselves tend
 * to use.
 */
export const LOW_BATTERY_PERCENT = 30;

/**
 * Whether a sensor is a battery.
 *
 * Home Assistant has a device class for it, but plenty of integrations report
 * the battery as a plain sensor in percent. The name is what tells those
 * apart — so the card reads the name as well, and only when it says battery.
 */
function isBatterySensor(entity: HassEntityState): boolean {
  if (entity.attributes.device_class === 'battery') return true;
  if (entity.attributes.unit_of_measurement !== '%') return false;
  const name = String(entity.attributes.friendly_name ?? entity.entity_id);
  return /batter|akk|bater|accu|batari/i.test(name);
}

/** The percentage a battery sensor reports, or `null` when it reports none. */
function batteryPercent(state: string): number | null {
  const parsed = Number.parseFloat(state);
  return Number.isFinite(parsed) ? parsed : null;
}

/** A state that is a real reading, rather than "unknown" or "unavailable". */
function isReadable(state: string): boolean {
  return state !== '' && state !== 'unknown' && state !== 'unavailable';
}

/**
 * The longest value a badge shows.
 *
 * The value sits beside its badge in the corner of the dial, and the corner
 * runs out of room before the disc does — so a long value is cut short
 * rather than allowed to reach over the round face.
 */
const MAX_BADGE_VALUE = 7;

/** The value of a badge, cut short when it is too long for the corner. */
function badgeValue(value: string): string {
  if (value.length <= MAX_BADGE_VALUE) return value;
  return `${value.slice(0, MAX_BADGE_VALUE - 1)}…`;
}

/**
 * The badge an entity deserves, or `null` when it has none.
 *
 * An entity the card cannot read — one that is gone, or one that reports
 * nothing — has no badge: there is nothing to show next to the dial.
 */
export function badgeFor(entity: HassEntityState | undefined): SensorBadge | null {
  if (!entity || !isReadable(entity.state)) return null;

  const name = String(entity.attributes.friendly_name ?? entity.entity_id);
  const domain = entity.entity_id.split('.')[0];
  const deviceClass = String(entity.attributes.device_class ?? '');

  if (domain === 'valve') {
    const position = entity.attributes.current_position;
    const percent = typeof position === 'number' ? Math.round(position) : null;
    // A valve that reports a position is closed only at zero; one that reports
    // none is closed when it says so.
    const closed =
      entity.attributes.is_closed === true ||
      (percent !== null ? percent === 0 : entity.state === 'closed');
    const value = closed
      ? localize('sensor_closed')
      : percent !== null
        ? `${percent} %`
        : localize('sensor_open');
    return {
      entityId: entity.entity_id,
      kind: 'valve',
      icon: ICON_PATHS.valve,
      value,
      name,
      // A valve that lets something through is not a warning, it is the
      // heating working — but it is worth a place on the dial while it does.
      alert: false,
      attention: !closed,
    };
  }

  if (domain === 'binary_sensor') {
    if (deviceClass === 'battery') {
      // A binary battery sensor is "on" when the battery is low.
      const low = entity.state === 'on';
      return {
        entityId: entity.entity_id,
        kind: 'battery',
        icon: low ? ICON_PATHS.batteryAlert : ICON_PATHS.battery,
        value: low ? localize('sensor_low') : localize('sensor_ok'),
        name,
        alert: low,
        attention: low,
      };
    }
    if (OPENING_DEVICE_CLASSES.includes(deviceClass)) {
      const open = entity.state === 'on';
      const isWindow = deviceClass === 'window';
      return {
        entityId: entity.entity_id,
        kind: isWindow ? 'window' : 'door',
        // The icon says the same as the value: a door that stands open and a
        // door that is shut do not look the same.
        icon: isWindow
          ? open
            ? ICON_PATHS.windowOpen
            : ICON_PATHS.windowClosed
          : open
            ? ICON_PATHS.doorOpen
            : ICON_PATHS.doorClosed,
        value: open ? localize('sensor_open') : localize('sensor_closed'),
        name,
        alert: open,
        attention: open,
      };
    }
  }

  if (domain === 'sensor' && isBatterySensor(entity)) {
    const percent = batteryPercent(entity.state);
    if (percent === null) return null;
    const low = percent < LOW_BATTERY_PERCENT;
    return {
      entityId: entity.entity_id,
      kind: 'battery',
      icon: low ? ICON_PATHS.batteryAlert : ICON_PATHS.battery,
      value: `${Math.round(percent)} %`,
      name,
      alert: low,
      attention: low,
    };
  }

  // Anything else is shown with its own state, so a card can carry a sensor
  // the card has no special drawing for.
  const unit = entity.attributes.unit_of_measurement;
  const value = unit ? `${entity.state} ${unit}` : entity.state;
  return {
    entityId: entity.entity_id,
    kind: 'sensor',
    icon: ICON_PATHS.information,
    value: badgeValue(value),
    name,
    alert: false,
    attention: true,
  };
}

/**
 * The badges of the given entities, in the order they were given.
 *
 * An entity that cannot be read is left out rather than shown as an error —
 * the badge is an addition to the card, not a part of it.
 */
export function badgesFor(
  states: Record<string, HassEntityState>,
  entityIds: string[] | undefined,
): SensorBadge[] {
  if (!entityIds?.length) return [];
  const badges: SensorBadge[] = [];
  for (const entityId of entityIds) {
    const badge = badgeFor(states[entityId]);
    if (badge) badges.push(badge);
  }
  return badges;
}

/** The badges the dial draws, out of all the badges the card has. */
export function dialBadges(badges: SensorBadge[], display: BadgeDisplay): SensorBadge[] {
  if (display === 'off') return [];
  if (display === 'always') return badges;
  return badges.filter((badge) => badge.attention);
}
