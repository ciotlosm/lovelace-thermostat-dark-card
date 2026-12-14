import type { HassEntityState } from 'home-assistant-js-websocket';
import { badgeFor } from './sensors';

/**
 * What the frontend's entity registry says about an entity.
 *
 * Only the parts the card reads are named here; the frontend's entry carries
 * more, and the card ignores the rest.
 */
export interface RegistryEntity {
  entity_id: string;
  /** The device the entity belongs to — the same device as the thermostat. */
  device_id?: string;
  /** Whether the integration hides the entity from the user. */
  hidden?: boolean;
  entity_category?: 'config' | 'diagnostic';
}

/** What the card needs of the frontend to find the entities of a thermostat. */
export interface DiscoverySource {
  states: Record<string, HassEntityState>;
  /** The entity registry, as the frontend keeps it. */
  entities?: Record<string, RegistryEntity>;
}

/**
 * The entities that belong to the thermostat and that the card knows how to
 * draw: the battery, the valve, and the door or window contact of the same
 * device.
 *
 * Most thermostats report these themselves, so the card can find them without
 * being told about any of them. It reads them the way Home Assistant does — a
 * `valve.*` entity, a `sensor.*` entity with the battery device class, a
 * `binary_sensor.*` entity with the door or window device class — so it stays
 * free of any integration.
 *
 * What it leaves out:
 *
 * - entities of another device, and the thermostat itself;
 * - entities the integration hides, and the ones that only configure the
 *   device — those are settings, not readings;
 * - entities of no known kind. A device reports its humidity, its signal
 *   strength and its firmware as well, and nobody asked for those.
 *
 * The list comes back sorted, so the badges keep their places from one update
 * to the next.
 */
export function discoverEntityIds(source: DiscoverySource, climateEntityId: string): string[] {
  const registry = source.entities;
  if (!registry) return [];
  const deviceId = registry[climateEntityId]?.device_id;
  if (!deviceId) return [];

  const entityIds: string[] = [];
  for (const [entityId, entry] of Object.entries(registry)) {
    if (entityId === climateEntityId) continue;
    if (entry.device_id !== deviceId) continue;
    if (entry.hidden) continue;
    if (entry.entity_category === 'config') continue;
    const badge = badgeFor(source.states[entityId]);
    if (!badge || badge.kind === 'sensor') continue;
    entityIds.push(entityId);
  }
  return entityIds.sort();
}
