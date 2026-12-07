import { describe, expect, it } from 'vitest';
import type { HassEntityState } from 'home-assistant-js-websocket';
import { discoverEntityIds, type RegistryEntity } from './discovery';

const CLIMATE = 'climate.living_room';
const DEVICE = 'device-thermostat';
const OTHER_DEVICE = 'device-window-contact';

function entity(
  entityId: string,
  state: string,
  attributes: Record<string, unknown> = {},
): HassEntityState {
  return {
    entity_id: entityId,
    state,
    attributes,
    last_changed: '2026-12-07T10:00:00.000Z',
    last_updated: '2026-12-07T10:00:00.000Z',
    context: { id: '1', user_id: null, parent_id: null },
  } as HassEntityState;
}

function registry(
  entries: Record<string, Partial<RegistryEntity>>,
): Record<string, RegistryEntity> {
  const result: Record<string, RegistryEntity> = {};
  for (const [entityId, entry] of Object.entries(entries)) {
    result[entityId] = { entity_id: entityId, device_id: DEVICE, ...entry };
  }
  return result;
}

const states: Record<string, HassEntityState> = {
  [CLIMATE]: entity(CLIMATE, 'heat', { temperature: 21 }),
  'valve.living_room': entity('valve.living_room', 'open', { current_position: 40 }),
  'sensor.living_room_battery': entity('sensor.living_room_battery', '87', {
    device_class: 'battery',
  }),
  'binary_sensor.living_room_window': entity('binary_sensor.living_room_window', 'on', {
    device_class: 'window',
  }),
  'sensor.living_room_humidity': entity('sensor.living_room_humidity', '55', {
    device_class: 'humidity',
  }),
  'binary_sensor.front_door': entity('binary_sensor.front_door', 'on', { device_class: 'door' }),
};

const entities = registry({
  [CLIMATE]: {},
  'valve.living_room': {},
  'sensor.living_room_battery': {},
  'binary_sensor.living_room_window': {},
  'sensor.living_room_humidity': {},
  'binary_sensor.front_door': { device_id: OTHER_DEVICE },
});

describe('finding the entities of a thermostat', () => {
  it('finds the valve, the battery and the window of the same device', () => {
    expect(discoverEntityIds({ states, entities }, CLIMATE)).toEqual([
      'binary_sensor.living_room_window',
      'sensor.living_room_battery',
      'valve.living_room',
    ]);
  });

  it('leaves out an entity of another device', () => {
    expect(discoverEntityIds({ states, entities }, CLIMATE)).not.toContain(
      'binary_sensor.front_door',
    );
  });

  it('leaves out an entity of no known kind', () => {
    expect(discoverEntityIds({ states, entities }, CLIMATE)).not.toContain(
      'sensor.living_room_humidity',
    );
  });

  it('leaves out the thermostat itself', () => {
    expect(discoverEntityIds({ states, entities }, CLIMATE)).not.toContain(CLIMATE);
  });

  it('leaves out an entity the integration hides', () => {
    const hidden = registry({
      [CLIMATE]: {},
      'sensor.living_room_battery': { hidden: true },
    });
    expect(discoverEntityIds({ states, entities: hidden }, CLIMATE)).toEqual([]);
  });

  it('leaves out an entity that only configures the device', () => {
    const config = registry({
      [CLIMATE]: {},
      'binary_sensor.living_room_window': { entity_category: 'config' },
    });
    expect(discoverEntityIds({ states, entities: config }, CLIMATE)).toEqual([]);
  });

  it('keeps a diagnostic entity, which is where a battery tends to live', () => {
    const diagnostic = registry({
      [CLIMATE]: {},
      'sensor.living_room_battery': { entity_category: 'diagnostic' },
    });
    expect(discoverEntityIds({ states, entities: diagnostic }, CLIMATE)).toEqual([
      'sensor.living_room_battery',
    ]);
  });

  it('leaves out an entity that has no state', () => {
    const withoutState = { ...states };
    delete withoutState['valve.living_room'];
    expect(discoverEntityIds({ states: withoutState, entities }, CLIMATE)).not.toContain(
      'valve.living_room',
    );
  });

  it('finds nothing without an entity registry', () => {
    expect(discoverEntityIds({ states }, CLIMATE)).toEqual([]);
  });

  it('finds nothing when the thermostat belongs to no device', () => {
    const noDevice = registry({ [CLIMATE]: { device_id: undefined }, 'valve.living_room': {} });
    expect(discoverEntityIds({ states, entities: noDevice }, CLIMATE)).toEqual([]);
  });
});
