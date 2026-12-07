import { describe, expect, it } from 'vitest';
import type { HassEntityState } from 'home-assistant-js-websocket';
import { badgeFor, badgesFor, dialBadges, LOW_BATTERY_PERCENT } from './sensors';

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

describe('the badges next to the dial', () => {
  it('shows the position of a valve', () => {
    const badge = badgeFor(
      entity('valve.radiator', 'open', {
        friendly_name: 'Radiator valve',
        current_position: 68,
        is_closed: false,
      }),
    );
    expect(badge?.kind).toBe('valve');
    expect(badge?.value).toBe('68 %');
    expect(badge?.name).toBe('Radiator valve');
  });

  it('shows a closed valve as closed', () => {
    const badge = badgeFor(
      entity('valve.radiator', 'closed', { current_position: 0, is_closed: true }),
    );
    expect(badge?.value).toBe('Closed');
  });

  it('wants attention while a valve is open, and not while it is closed', () => {
    const open = badgeFor(entity('valve.radiator', 'open', { current_position: 68 }));
    const closed = badgeFor(entity('valve.radiator', 'closed', { current_position: 0 }));
    expect({ open: open?.attention, closed: closed?.attention }).toEqual({
      open: true,
      closed: false,
    });
  });

  it('reads a valve without a position by its state', () => {
    const open = badgeFor(entity('valve.radiator', 'open'));
    const closed = badgeFor(entity('valve.radiator', 'closed'));
    expect({ open: open?.value, closed: closed?.value }).toEqual({
      open: 'Open',
      closed: 'Closed',
    });
    expect(open?.attention).toBe(true);
  });

  it('shows the battery of a sensor with the battery device class', () => {
    const badge = badgeFor(
      entity('sensor.battery', '87', {
        device_class: 'battery',
        unit_of_measurement: '%',
        friendly_name: 'Battery',
      }),
    );
    expect(badge?.kind).toBe('battery');
    expect(badge?.value).toBe('87 %');
    expect(badge?.alert).toBe(false);
  });

  it('leaves a battery that is not low out of the dial', () => {
    const badge = badgeFor(
      entity('sensor.battery', '87', { device_class: 'battery', unit_of_measurement: '%' }),
    );
    expect(badge?.attention).toBe(false);
  });

  it('reads a battery that is low as a battery that wants attention', () => {
    const badge = badgeFor(
      entity('sensor.battery', '12', {
        device_class: 'battery',
        unit_of_measurement: '%',
      }),
    );
    expect(badge?.value).toBe('12 %');
    expect(badge?.alert).toBe(true);
    expect(badge?.attention).toBe(true);
  });

  it('calls a battery low only below the threshold', () => {
    const at = badgeFor(
      entity('sensor.battery', String(LOW_BATTERY_PERCENT), { device_class: 'battery' }),
    );
    const below = badgeFor(
      entity('sensor.battery', String(LOW_BATTERY_PERCENT - 1), { device_class: 'battery' }),
    );
    expect({ at: at?.attention, below: below?.attention }).toEqual({ at: false, below: true });
  });

  it('reads a battery that is reported without a device class', () => {
    const badge = badgeFor(
      entity('sensor.thermostat_battery', '55', {
        unit_of_measurement: '%',
        friendly_name: 'Thermostat battery',
      }),
    );
    expect(badge?.kind).toBe('battery');
  });

  it('wants attention for a binary battery sensor only while it reports low', () => {
    const low = badgeFor(entity('binary_sensor.battery', 'on', { device_class: 'battery' }));
    const ok = badgeFor(entity('binary_sensor.battery', 'off', { device_class: 'battery' }));
    expect({ low: low?.attention, ok: ok?.attention }).toEqual({ low: true, ok: false });
  });

  it('shows an open door as open and as something that wants attention', () => {
    const badge = badgeFor(
      entity('binary_sensor.door', 'on', {
        device_class: 'door',
        friendly_name: 'Front door',
      }),
    );
    expect(badge?.kind).toBe('door');
    expect(badge?.value).toBe('Open');
    expect(badge?.alert).toBe(true);
    expect(badge?.attention).toBe(true);
  });

  it('shows a closed door as closed', () => {
    const badge = badgeFor(entity('binary_sensor.door', 'off', { device_class: 'door' }));
    expect(badge?.value).toBe('Closed');
    expect(badge?.alert).toBe(false);
  });

  it('leaves a closed door out of the dial', () => {
    const badge = badgeFor(entity('binary_sensor.door', 'off', { device_class: 'door' }));
    expect(badge?.attention).toBe(false);
  });

  it('draws a door that is shut differently from one that stands open', () => {
    const shut = badgeFor(entity('binary_sensor.door', 'off', { device_class: 'door' }));
    const open = badgeFor(entity('binary_sensor.door', 'on', { device_class: 'door' }));
    expect(shut?.icon).not.toBe(open?.icon);
  });

  it('draws a window that is shut differently from one that stands open', () => {
    const shut = badgeFor(entity('binary_sensor.window', 'off', { device_class: 'window' }));
    const open = badgeFor(entity('binary_sensor.window', 'on', { device_class: 'window' }));
    expect(shut?.icon).not.toBe(open?.icon);
  });

  it('draws a door and a window differently', () => {
    const door = badgeFor(entity('binary_sensor.door', 'on', { device_class: 'door' }));
    const window = badgeFor(entity('binary_sensor.window', 'on', { device_class: 'window' }));
    expect(door?.icon).not.toBe(window?.icon);
  });

  it('shows a window as a window', () => {
    const badge = badgeFor(entity('binary_sensor.window', 'on', { device_class: 'window' }));
    expect(badge?.kind).toBe('window');
  });

  it('shows a sensor of no known kind with its own state', () => {
    const badge = badgeFor(
      entity('sensor.humidity', '55', {
        device_class: 'humidity',
        unit_of_measurement: '%',
        friendly_name: 'Humidity',
      }),
    );
    expect(badge?.kind).toBe('sensor');
    expect(badge?.value).toBe('55 %');
  });

  it('always wants attention for a sensor of no known kind', () => {
    const badge = badgeFor(entity('sensor.humidity', '55', { device_class: 'humidity' }));
    expect(badge?.attention).toBe(true);
  });

  it('has no badge for an entity that is not there', () => {
    expect(badgeFor(undefined)).toBeNull();
  });

  it('has no badge for an entity that reports nothing', () => {
    expect(badgeFor(entity('sensor.battery', 'unavailable'))).toBeNull();
    expect(badgeFor(entity('sensor.battery', 'unknown'))).toBeNull();
  });

  it('has no badge for a battery that reports no number', () => {
    expect(badgeFor(entity('sensor.battery', 'unknown', { device_class: 'battery' }))).toBeNull();
  });

  it('keeps the order of the configured entities', () => {
    const states = {
      'valve.radiator': entity('valve.radiator', 'open', { current_position: 40 }),
      'binary_sensor.door': entity('binary_sensor.door', 'off', { device_class: 'door' }),
    };
    const badges = badgesFor(states, ['valve.radiator', 'binary_sensor.door']);
    expect(badges.map((badge) => badge.entityId)).toEqual(['valve.radiator', 'binary_sensor.door']);
  });

  it('leaves out an entity it cannot read', () => {
    const badges = badgesFor({}, ['valve.gone']);
    expect(badges).toEqual([]);
  });

  it('has no badges without configured entities', () => {
    expect(badgesFor({}, undefined)).toEqual([]);
  });
});

describe('the badges the dial draws', () => {
  const states = {
    'valve.radiator': entity('valve.radiator', 'open', { current_position: 40 }),
    'sensor.battery': entity('sensor.battery', '87', { device_class: 'battery' }),
    'binary_sensor.door': entity('binary_sensor.door', 'off', { device_class: 'door' }),
    'binary_sensor.window': entity('binary_sensor.window', 'on', { device_class: 'window' }),
  };
  const badges = badgesFor(states, [
    'valve.radiator',
    'sensor.battery',
    'binary_sensor.door',
    'binary_sensor.window',
  ]);

  it('draws only what needs attention by default', () => {
    expect(dialBadges(badges, 'auto').map((badge) => badge.entityId)).toEqual([
      'valve.radiator',
      'binary_sensor.window',
    ]);
  });

  it('draws every badge when asked to', () => {
    expect(dialBadges(badges, 'always')).toEqual(badges);
  });

  it('draws none when turned off', () => {
    expect(dialBadges(badges, 'off')).toEqual([]);
  });

  it('draws nothing when there is nothing that needs attention', () => {
    const quiet = badgesFor(
      {
        'sensor.battery': entity('sensor.battery', '87', { device_class: 'battery' }),
        'binary_sensor.door': entity('binary_sensor.door', 'off', { device_class: 'door' }),
      },
      ['sensor.battery', 'binary_sensor.door'],
    );
    expect(dialBadges(quiet, 'auto')).toEqual([]);
  });
});
