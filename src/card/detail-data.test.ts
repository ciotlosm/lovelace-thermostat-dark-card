import { describe, expect, it } from 'vitest';
import {
  actorAt,
  buildDetailData,
  type HistoryState,
  modeChanges,
  setpointChanges,
  setpointOf,
  userNames,
} from './detail-data';

const HOUR = 3600;

function state(
  mode: string,
  setpoint: number | undefined,
  time: number,
  attributes: Record<string, unknown> = {},
): HistoryState {
  return {
    s: mode,
    a: setpoint === undefined ? attributes : { temperature: setpoint, ...attributes },
    lu: time,
  };
}

describe('the setpoint of a state', () => {
  it('reads a single target', () => {
    expect(setpointOf({ temperature: 22 })).toBe('22');
  });

  it('reads a range', () => {
    expect(setpointOf({ target_temp_low: 19, target_temp_high: 24 })).toBe('19–24');
  });

  it('has no setpoint without one', () => {
    expect(setpointOf({})).toBeNull();
    expect(setpointOf(undefined)).toBeNull();
  });
});

describe('the changes of the setpoint', () => {
  it('finds the change and what it was before', () => {
    const states = [state('heat', 21, 1000), state('heat', 22, 2000), state('heat', 23.5, 3000)];
    const changes = setpointChanges(states, []);
    expect(changes).toHaveLength(2);
    // The newest change comes first.
    expect(changes[0]).toMatchObject({ from: '22', to: '23.5', time: 3000 });
    expect(changes[1]).toMatchObject({ from: '21', to: '22', time: 2000 });
  });

  it('does not count the setpoint the entity already had', () => {
    const changes = setpointChanges([state('heat', 21, 1000)], []);
    expect(changes).toEqual([]);
  });

  it('does not count a state that does not change the setpoint', () => {
    const changes = setpointChanges([state('heat', 21, 1000), state('heat', 21, 2000)], []);
    expect(changes).toEqual([]);
  });
});

describe('the changes of the HVAC mode', () => {
  it('finds every change of the mode', () => {
    const states = [
      state('off', 21, 1000),
      state('heat', 21, 2000),
      state('heat', 21, 3000),
      state('off', 21, 4000),
    ];
    const changes = modeChanges(states, []);
    expect(changes).toHaveLength(2);
    expect(changes[0]).toMatchObject({ from: 'heat', to: 'off', time: 4000 });
    expect(changes[1]).toMatchObject({ from: 'off', to: 'heat', time: 2000 });
  });

  it('leaves out a mode that is not a mode', () => {
    const changes = modeChanges([state('unavailable', 21, 1000)], []);
    expect(changes).toEqual([]);
  });
});

describe('who made a change', () => {
  const entries = [
    {
      when: 1000,
      context_user_id: 'user-marius',
      context_domain: 'climate',
      context_service: 'set_temperature',
    },
  ];

  it('finds the user of a change', () => {
    expect(actorAt(1000, entries)).toEqual({ userId: 'user-marius', source: null });
  });

  it('has no user for a change nobody made through the interface', () => {
    expect(actorAt(1000, [])).toEqual({ userId: null, source: null });
  });

  it('has no user for a change that is further away than the window', () => {
    expect(actorAt(1000 + 3600, entries).userId).toBeNull();
  });

  it('names the source of a change that was not made by a user', () => {
    const automation = [{ when: 1000, context_user_id: null, context_source: 'automation' }];
    expect(actorAt(1000, automation)).toEqual({ userId: null, source: 'automation' });
  });
});

describe('the names of the users', () => {
  it('reads the name of the person behind a user id', () => {
    const names = userNames({
      'person.marius': { attributes: { user_id: 'user-marius', friendly_name: 'Marius' } },
    });
    expect(names.get('user-marius')).toBe('Marius');
  });

  it('has no name for a user without a person', () => {
    expect(userNames({}).size).toBe(0);
  });
});

describe('the data of the advanced screen', () => {
  it('puts the history of the entity together', () => {
    const now = 100000;
    const history = {
      'climate.living_room': [state('heat', 21, now - 2 * HOUR), state('heat', 22, now - HOUR)],
    };
    const data = buildDetailData(history, 'climate.living_room', []);
    expect(data.setpoints[0]).toMatchObject({ from: '21', to: '22' });
    expect(data.modes).toEqual([]);
  });

  it('has nothing for an entity without a history', () => {
    const data = buildDetailData({}, 'climate.living_room', []);
    expect(data.setpoints).toEqual([]);
    expect(data.modes).toEqual([]);
  });
});
