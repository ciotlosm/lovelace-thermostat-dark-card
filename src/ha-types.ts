import type { HassEntityState } from 'home-assistant-js-websocket';
import type { PropertyValues } from 'lit';
import type { RegistryEntity } from './discovery';

/**
 * The variables of a theme: the name of a CSS variable (without the `--`) and
 * the value it gets.
 */
export interface ThemeVars {
  [key: string]: string;
}

/**
 * One theme of Home Assistant.
 *
 * A theme is a flat list of variables, plus the variables that differ between
 * light and dark mode. The frontend applies the theme of the dashboard to the
 * page; a card applies a theme of its own to itself.
 */
export interface HassTheme {
  /** The variables that differ between light and dark mode. */
  modes?: {
    light?: ThemeVars;
    dark?: ThemeVars;
  };
  /** Every other variable of the theme. */
  [key: string]: unknown;
}

export interface HomeAssistant {
  states: Record<string, HassEntityState>;
  callService(domain: string, service: string, data?: Record<string, unknown>): Promise<void>;
  /**
   * A command over the websocket connection to Home Assistant.
   *
   * The card uses it for the history and logbook APIs, which are not part of
   * the state of the dashboard and have to be asked for. Optional, so a
   * frontend that does not offer it — or the standalone demo — still works.
   */
  callWS?: <T>(message: Record<string, unknown>) => Promise<T>;
  language: string;
  /**
   * The entity registry, as the frontend keeps it.
   *
   * The card reads it to find the battery, the valve and the door or window
   * contact that belong to the thermostat, so that most cards have nothing to
   * configure. Optional, so a frontend that does not offer it — or the
   * standalone demo — leaves the card with the entities of its configuration
   * alone.
   */
  entities?: Record<string, RegistryEntity>;
  /**
   * The frontend's theme state.
   *
   * `darkMode` is the effective mode — it already accounts for the theme the
   * user picked in their profile and for a theme that defines its own light
   * and dark variants. Optional so a frontend that does not report it (or the
   * standalone demo) still works.
   */
  themes?: {
    darkMode: boolean;
    theme?: string;
    default_theme?: string;
    default_dark_theme?: string | null;
    /** Every theme Home Assistant knows, by name. */
    themes?: Record<string, HassTheme>;
  };
}

/**
 * Whether any of the given entities changed since the last update.
 *
 * The card reads more than one entity — the climate entity itself, the
 * ambient temperature sensor and the status text entity — and every one of
 * them can change what the card draws. Pass all of them, or the card keeps a
 * stale reading on screen.
 */
export function hasEntityChanged(
  element: { hass?: HomeAssistant },
  changedProps: PropertyValues,
  ...entityIds: (string | undefined)[]
): boolean {
  if (changedProps.has('_config')) return true;
  const oldHass = changedProps.get('hass') as HomeAssistant | undefined;
  if (!oldHass) return true;
  return entityIds.some(
    (entityId) =>
      entityId !== undefined && oldHass.states[entityId] !== element.hass?.states[entityId],
  );
}

export function fireEvent(node: HTMLElement, type: string, detail?: Record<string, unknown>): void {
  node.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, detail }));
}
