import type { HassEntityState } from 'home-assistant-js-websocket';
import {
  type CSSResultGroup,
  css,
  html,
  LitElement,
  type PropertyValues,
  type TemplateResult,
} from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { DEFAULT_CONFIG } from '../const';
import type { ThermostatDial } from '../dial/dial';
import type { TemperatureChange } from '../dial/dial-interaction';
import { discoverEntityIds } from '../discovery';
import { applyCardTheme } from '../ha-theme';
import type { HomeAssistant } from '../ha-types';
import { hasEntityChanged } from '../ha-types';
import { localize, setLanguage } from '../localize/index';
import { AUTO_SKIN, getAvailableSkins, isSkinName } from '../skins/index';
import { badgesFor, dialBadges } from '../sensors';
import {
  canTogglePower,
  type HvacAction,
  isHvacAction,
  setpointIsAdjustable,
  setpointKind,
  TARGET_TEMPERATURE,
  TARGET_TEMPERATURE_RANGE,
  type ThermostatCardConfig,
  TURN_OFF,
  TURN_ON,
} from '../types';
import '../dial/dial';

type SetTemperatureData = TemperatureChange & { entity_id: string };

/** A change waiting out `pending`, with the HVAC mode it was made in. */
interface UnsentChange {
  data: SetTemperatureData;
  /** The version of the entity's HVAC mode the change was made in. */
  hvacModeVersion: number;
}

const MS_PER_SECOND = 1000;
/** The shortest edit mode, in seconds: long enough to reach the arrows after the dial opens. */
const MIN_EDIT_TIMEOUT = 1;

@customElement('thermostat-dark-card')
export class ThermostatDarkCard extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;
  @state() private _config!: ThermostatCardConfig;
  @query('thermostat-dial') private _dial?: ThermostatDial;
  /** The newest change, waiting `pending` seconds after the last one before it is sent. */
  private _unsentChange: UnsentChange | null = null;
  private _sendTimer: number | undefined;
  /** The newest change waiting to be sent while an earlier call is in flight. */
  private _queuedChange: SetTemperatureData | null = null;
  private _sending = false;
  /** The entity's state when the last answered call was made, to notice when it reports back. */
  private _stateBeforeCall: HassEntityState | null = null;
  /**
   * How many times the HVAC mode of each entity has changed.
   *
   * A change belongs to the mode it was made in: the same number means "heat
   * to" in one mode and "cool to" in the next, so a change made for another
   * mode no longer applies. Counting the changes — rather than only
   * comparing the mode when a change is sent — also catches a mode that
   * changed and came back before the change was sent.
   */
  private _hvacModeVersions = new Map<string, { mode: string | null; version: number }>();
  /** What the last search for the entities of the thermostat found, and what it read. */
  private _discovered: {
    config: unknown;
    registry: unknown;
    states: unknown;
    ids: string[];
  } | null = null;

  public static getConfigForm() {
    return {
      schema: [
        { name: 'entity', required: true, selector: { entity: { domain: 'climate' } } },
        { name: 'name', selector: { text: {} } },
        {
          type: 'grid',
          name: '',
          flatten: true,
          schema: [
            {
              name: 'skin',
              selector: { select: { options: getAvailableSkins(), mode: 'dropdown' } },
            },
            { name: 'step', selector: { number: { min: 0.5, max: 5, step: 0.5, mode: 'box' } } },
            { name: 'pending', selector: { number: { min: 0, max: 30, step: 0.5, mode: 'box' } } },
            {
              name: 'edit_timeout',
              selector: { number: { min: MIN_EDIT_TIMEOUT, max: 30, step: 0.5, mode: 'box' } },
            },
          ],
        },
        { name: 'ambient_temperature', selector: { entity: { domain: 'sensor' } } },
        { name: 'status_entity', selector: { entity: { domain: ['sensor', 'input_text'] } } },
        {
          name: 'entities',
          selector: {
            entity: {
              multiple: true,
              filter: [
                { domain: ['valve', 'sensor', 'binary_sensor'] },
                { device_class: 'battery' },
                { device_class: ['door', 'window', 'opening', 'garage_door'] },
              ],
            },
          },
        },
        { name: 'auto_entities', selector: { boolean: {} } },
        {
          name: 'badges',
          selector: {
            select: {
              mode: 'dropdown',
              options: [
                { value: 'auto', label: localize('editor_badges_auto') },
                { value: 'always', label: localize('editor_badges_always') },
                { value: 'off', label: localize('editor_badges_off') },
              ],
            },
          },
        },
        {
          type: 'grid',
          name: '',
          flatten: true,
          schema: [
            { name: 'hide_name', selector: { boolean: {} } },
            { name: 'readonly', selector: { boolean: {} } },
            { name: 'show_power_toggle', selector: { boolean: {} } },
            { name: 'show_preset_indicator', selector: { boolean: {} } },
            { name: 'show_current_as_primary', selector: { boolean: {} } },
          ],
        },
        { name: 'theme', selector: { theme: {} } },
      ],
      computeLabel: (schema: { name: string }) => {
        const key = `editor_${schema.name}`;
        const label = localize(key);
        // `localize` returns the key itself when there is no translation.
        return label === key ? schema.name : label;
      },
    };
  }

  public static getStubConfig(hass?: { states: Record<string, unknown> }): Record<string, unknown> {
    const entities = hass ? Object.keys(hass.states).filter((e) => e.startsWith('climate.')) : [];
    return { entity: entities[0] || 'climate.thermostat' };
  }

  public setConfig(config: ThermostatCardConfig): void {
    if (!config?.entity) {
      throw new Error('Entity is required');
    }
    if (!isSeconds(config.pending, 0)) {
      throw new Error('pending must be a number of seconds, 0 or more');
    }
    if (!isSeconds(config.edit_timeout, MIN_EDIT_TIMEOUT)) {
      throw new Error(`edit_timeout must be a number of seconds, ${MIN_EDIT_TIMEOUT} or more`);
    }
    this._config = {
      ...DEFAULT_CONFIG,
      ...config,
      // An unknown skin name is a typo, not a theme — fall back to `auto`.
      skin: config.skin && isSkinName(config.skin) ? config.skin : AUTO_SKIN,
    };
  }

  public getCardSize(): number {
    return 6;
  }

  public getGridOptions() {
    return {
      columns: 6,
      min_columns: 3,
    };
  }

  protected shouldUpdate(changedProps: PropertyValues): boolean {
    if (!this._config) return false;
    // Home Assistant knows the language of the dashboard — use it for the
    // card's own strings (the editor labels, the card picker name).
    setLanguage(this.hass?.language);
    // A theme change repaints the dial even when the entity state is the same.
    const oldHass = changedProps.get('hass') as HomeAssistant | undefined;
    if (oldHass && oldHass.themes?.darkMode !== this.hass.themes?.darkMode) return true;
    if (oldHass && oldHass.themes?.theme !== this.hass.themes?.theme) return true;
    // A theme that was changed or added has new data, and the card applies it.
    if (oldHass && oldHass.themes !== this.hass.themes) return true;
    // A change of the entity registry can bring a badge in or take one away.
    if (oldHass && oldHass.entities !== this.hass.entities) return true;
    return hasEntityChanged(
      this,
      changedProps,
      this._config.entity,
      this._config.ambient_temperature,
      this._config.status_entity,
      // The entities the card shows next to the dial are read on every
      // update, so a change of any of them has to repaint the card.
      ...this._badgeEntityIds(),
    );
  }

  /**
   * The entities the card shows next to the dial.
   *
   * The ones the card finds on the thermostat's own device come first, unless
   * the search was turned off; the ones of `entities` follow, in the order they
   * were configured. An entity that is both found and configured is drawn once.
   *
   * The search walks the whole registry, so the result is kept for as long as
   * the configuration, the registry and the states it was made from are the
   * same ones.
   */
  private _badgeEntityIds(): string[] {
    const config = this._config;
    const registry = this.hass?.entities;
    const states = this.hass?.states;
    const found = this._discovered;
    if (
      found &&
      found.config === config &&
      found.registry === registry &&
      found.states === states
    ) {
      return found.ids;
    }
    const ids: string[] = [];
    if (config.auto_entities !== false) {
      ids.push(...discoverEntityIds({ states: states ?? {}, entities: registry }, config.entity));
    }
    for (const entityId of config.entities ?? []) {
      if (!ids.includes(entityId)) ids.push(entityId);
    }
    this._discovered = { config, registry, states, ids };
    return ids;
  }

  protected updated(changedProps: PropertyValues): void {
    super.updated(changedProps);
    // A theme of the card's own wins over the theme of the dashboard.
    if (this.hass && this._config) {
      applyCardTheme(this, this.hass.themes, this._config.theme);
    }
    if (!changedProps.has('hass')) return;
    // Look at the mode on every update, so a change of it is noticed even
    // when the mode comes back before the next change is sent.
    this._hvacModeVersion(this._config.entity);
    this._settleOnceReported();
  }

  protected render(): TemplateResult {
    if (!this.hass || !this._config) return html``;

    const entity = this.hass.states[this._config.entity];
    if (!entity) {
      return html`
        <ha-card>
          <div class="warning">Entity not found: ${this._config.entity}</div>
        </ha-card>
      `;
    }

    const attrs = entity.attributes;

    // Resolve ambient temperature (external sensor or entity attribute)
    const currentTemp = this._resolveCurrentTemperature(attrs);

    // An entity that is unavailable reports neither an action nor a mode the
    // card can draw — fall back to "off" rather than an unstyled state.
    const hvacAction: HvacAction = isHvacAction(attrs.hvac_action)
      ? attrs.hvac_action
      : isHvacAction(entity.state)
        ? entity.state
        : 'off';
    const hvacMode = entity.state as string;
    const presetMode = (attrs.preset_mode as string) || null;

    // Which setpoint the device follows, per Home Assistant's climate spec:
    // a range in `heat_cool`, a single target in every other mode. The
    // setpoint of the other shape is left out, so the dial shows and changes
    // the one the device actually uses — a range sent to a device in `heat`
    // is accepted and then ignored.
    const features = this._supportedFeatures(attrs);
    const kind = setpointKind(hvacMode, features);
    const temperature = kind === 'range' ? null : ((attrs.temperature as number) ?? null);
    const targetTempLow = kind === 'single' ? null : ((attrs.target_temp_low as number) ?? null);
    const targetTempHigh = kind === 'single' ? null : ((attrs.target_temp_high as number) ?? null);
    // A device without a setpoint has nothing to change, and one that is not
    // reporting has nothing to send a change to. A device that is off does
    // take a target: Home Assistant stores it, and the device follows it
    // once its mode changes.
    const setpointReadonly = kind === 'none' || !setpointIsAdjustable(hvacMode);
    // The power button turns the device off or on. Home Assistant refuses
    // the call for a device that does not support that turn.
    const showPowerToggle =
      (this._config.show_power_toggle ?? true) && canTogglePower(hvacMode, features);

    const minTemp = this._config.range_min ?? (attrs.min_temp as number) ?? 7;
    const maxTemp = this._config.range_max ?? (attrs.max_temp as number) ?? 35;
    const step = this._config.step ?? (attrs.target_temp_step as number) ?? 0.5;

    const name =
      this._config.hide_name || this._config.name === false
        ? ''
        : (this._config.name ?? (attrs.friendly_name as string) ?? '');

    // The entities the card knows about, and the ones the dial draws out of
    // them: the dial shows only what needs attention.
    const shownBadges = dialBadges(
      badgesFor(this.hass.states, this._badgeEntityIds()),
      this._config.badges ?? 'auto',
    );

    return html`
      <ha-card>
        ${name ? html`<div class="card-title">${name}</div>` : ''}
        ${keyed(
          // A fresh dial per entity, so an edit never carries over to another thermostat.
          this._config.entity,
          html`<thermostat-dial
          .current_temperature=${currentTemp}
          .temperature=${temperature}
          .target_temp_low=${targetTempLow}
          .target_temp_high=${targetTempHigh}
          .min_temp=${minTemp}
          .max_temp=${maxTemp}
          .target_temp_step=${step}
          .hvac_action=${hvacAction}
          .hvac_mode=${hvacMode}
          .preset_mode=${presetMode}
          .diameter=${this._config.diameter}
          .num_ticks=${this._config.num_ticks}
          .tick_degrees=${this._config.tick_degrees}
          .edit_timeout=${this._editTimeout}
          .idle_zone=${this._config.idle_zone}
          .show_ticks=${this._config.show_ticks ?? true}
          .show_power_toggle=${showPowerToggle}
          .show_preset_indicator=${this._config.show_preset_indicator ?? true}
          .show_current_as_primary=${this._config.show_current_as_primary ?? true}
          .badges=${shownBadges}
          .readonly=${this._config.readonly ?? false}
          .setpoint_readonly=${setpointReadonly}
          .skin=${this._config.skin}
          .dark_mode=${this.hass.themes?.darkMode}
          .colors=${this._config.colors}
          ._presetIcons=${this._config.preset_icons}
          .status_text=${this._resolveStatusText()}
          @temperature-changed=${this._handleTemperatureChanged}
          @toggle=${this._handleToggle}
          @more-info=${this._handleMoreInfo}
        ></thermostat-dial>`,
        )}
      </ha-card>
    `;
  }

  private get _pending(): number {
    return this._config.pending ?? DEFAULT_CONFIG.pending;
  }

  /**
   * Never shorter than `pending`, so the dial shows a change until it is
   * sent, nor than a second, so the arrows stay open to be tapped.
   */
  private get _editTimeout(): number {
    return Math.max(this._config.edit_timeout ?? this._pending, this._pending, MIN_EDIT_TIMEOUT);
  }

  private _handleTemperatureChanged(e: CustomEvent<TemperatureChange>): void {
    // A change without a setpoint is not a change: Home Assistant would
    // reject the call, and the dial would keep showing a value that was
    // never sent.
    if (!isUsableChange(e.detail)) {
      this._dial?.cancelEditing();
      return;
    }
    const entityId = this._config.entity;
    this._unsentChange = {
      data: { entity_id: entityId, ...e.detail },
      hvacModeVersion: this._hvacModeVersion(entityId),
    };
    this._startSendTimer();
  }

  /**
   * The current version of an entity's HVAC mode, counting its changes.
   *
   * The mode is read on every Home Assistant update, so a mode that changes
   * and comes back is seen twice and counted twice — a change made for the
   * old mode does not become valid again just because the mode matches.
   */
  private _hvacModeVersion(entityId: string): number {
    const mode = this.hass.states[entityId]?.state ?? null;
    const known = this._hvacModeVersions.get(entityId);
    if (!known) {
      this._hvacModeVersions.set(entityId, { mode, version: 1 });
      return 1;
    }
    if (known.mode !== mode) {
      known.mode = mode;
      known.version += 1;
    }
    return known.version;
  }

  /**
   * The features the entity reports.
   *
   * Home Assistant publishes the setpoint attributes only for the features
   * the entity has, so an entity that does not report the flags at all is
   * read from the attributes it does publish.
   */
  private _supportedFeatures(attrs: Record<string, unknown>): number {
    const features = attrs.supported_features;
    if (typeof features === 'number' && Number.isFinite(features)) return features;
    // An entity that does not report the flags at all: the attributes say
    // which setpoints it has, but nothing says which turns it supports, so
    // those are assumed rather than taken away.
    let inferred = TURN_OFF | TURN_ON;
    if ('temperature' in attrs) inferred |= TARGET_TEMPERATURE;
    if ('target_temp_low' in attrs || 'target_temp_high' in attrs) {
      inferred |= TARGET_TEMPERATURE_RANGE;
    }
    return inferred;
  }

  /**
   * Send the newest change `pending` seconds after the last one, so a run of
   * taps makes one call. The timer belongs to the card rather than the dial,
   * and nothing clears it when the card leaves the page, so navigating away
   * does not lose the change. Closing or reloading the page still does.
   */
  private _startSendTimer(): void {
    window.clearTimeout(this._sendTimer);
    this._sendTimer = window.setTimeout(
      () => this._sendSettledChange(),
      this._pending * MS_PER_SECOND,
    );
  }

  private _sendSettledChange(): void {
    // The user is still choosing: wait until the drag has been over for `pending`.
    if (this._dial?.dragging) {
      this._startSendTimer();
      return;
    }
    const change = this._unsentChange;
    this._sendTimer = undefined;
    this._unsentChange = null;
    // A change made for another HVAC mode's setpoints no longer applies.
    if (!change || change.hvacModeVersion !== this._hvacModeVersion(change.data.entity_id)) {
      return;
    }
    this._queuedChange = change.data;
    if (!this._sending) void this._sendQueuedChanges();
  }

  /**
   * Send setpoint changes to Home Assistant one call at a time.
   *
   * Waiting for each call keeps them in the order the user made them, and
   * taps made while a call is in flight collapse into a single newest call.
   * This runs on promises rather than DOM events, so it finishes even after
   * the card has been taken off the page.
   */
  private async _sendQueuedChanges(): Promise<void> {
    this._sending = true;
    while (this._queuedChange) {
      const change = this._queuedChange;
      this._queuedChange = null;
      const stateBeforeCall = this.hass.states[change.entity_id];
      try {
        await this.hass.callService('climate', 'set_temperature', change);
        this._stateBeforeCall = stateBeforeCall;
      } catch {
        this._stateBeforeCall = null;
        // Home Assistant has already told the user why the call failed. Stop
        // showing the rejected value, unless a newer change is on its way.
        if (!this._queuedChange && !this._unsentChange) this._dial?.cancelEditing();
      }
    }
    this._sending = false;
    this._settleOnceReported();
  }

  /**
   * Let the dial show Home Assistant's setpoints again once every change has
   * been sent and Home Assistant has reported the entity since the last call.
   */
  private _settleOnceReported(): void {
    const stateBeforeCall = this._stateBeforeCall;
    if (!stateBeforeCall || this._sending || this._unsentChange) return;
    if (this.hass.states[stateBeforeCall.entity_id] === stateBeforeCall) return;
    this._stateBeforeCall = null;
    this._dial?.changeSettled();
  }

  private _handleToggle(): void {
    const entity = this.hass.states[this._config.entity];
    const service = entity.state === 'off' ? 'turn_on' : 'turn_off';
    this.hass.callService('climate', service, {
      entity_id: this._config.entity,
    });
  }

  private _handleMoreInfo(): void {
    const event = new CustomEvent('hass-more-info', {
      bubbles: true,
      composed: true,
      detail: { entityId: this._config.entity },
    });
    this.dispatchEvent(event);
  }

  /**
   * The temperature the dial shows as the current one, or `null` when there is
   * none to show.
   *
   * The configured `ambient_temperature` sensor wins whenever it holds a real
   * number — that is the whole point of configuring it. When that sensor is
   * unavailable, unknown or missing, the card falls back to the climate
   * entity's own reading; only when neither is usable does it report "no
   * temperature", so the dial can warn instead of drawing a wrong number.
   */
  private _resolveCurrentTemperature(attrs: Record<string, unknown>): number | null {
    const ambientId = this._config.ambient_temperature;
    if (ambientId) {
      const ambient = this.hass.states[ambientId];
      const parsed = this._toTemperature(ambient?.state);
      if (parsed !== null) return parsed;
    }
    return this._toTemperature(attrs.current_temperature);
  }

  /**
   * Read a temperature out of a raw entity value.
   *
   * Home Assistant reports temperatures as numbers, but a sensor's state is a
   * string that can be "unavailable", "unknown" or carry a unit. Everything
   * that is not a finite number is "no temperature".
   */
  private _toTemperature(value: unknown): number | null {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value === 'string') {
      const parsed = Number.parseFloat(value);
      return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
  }

  private _resolveStatusText(): string | null {
    if (!this._config.status_entity) return null;
    const entity = this.hass.states[this._config.status_entity];
    if (!entity) return null;
    const state = entity.state;
    if (!state || state === 'unknown' || state === 'unavailable') return null;
    return state;
  }

  static get styles(): CSSResultGroup {
    return css`
      ha-card {
        padding: 16px;
        overflow: hidden;
      }
      .card-title {
        font-size: 1.2em;
        color: var(--secondary-text-color);
        text-align: center;
        padding-bottom: 8px;
        font-weight: 400;
      }
      .warning {
        padding: 16px;
        color: var(--error-color);
      }

    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'thermostat-dark-card': ThermostatDarkCard;
  }
}

/** Whether `value` is unset or a number of seconds no less than `minimum`. */
function isSeconds(value: unknown, minimum: number): boolean {
  return (
    value === undefined || (typeof value === 'number' && Number.isFinite(value) && value >= minimum)
  );
}

/**
 * Whether a change carries a setpoint Home Assistant can use.
 *
 * A climate entity can be left without a setpoint — a relay that has never
 * been set, or one whose setpoint was cleared. Sending that on would ask
 * Home Assistant to set a temperature that does not exist.
 */
function isUsableChange(change: TemperatureChange): boolean {
  if ('temperature' in change) return change.temperature !== null;
  return change.target_temp_low !== null && change.target_temp_high !== null;
}
