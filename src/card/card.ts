import type { HassEntityState } from 'home-assistant-js-websocket';
import {
  type CSSResultGroup,
  css,
  html,
  LitElement,
  type PropertyValues,
  svg,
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
import { ICON_PATHS } from '../icons';
import { localize, setLanguage } from '../localize/index';
import { AUTO_SKIN, getAvailableSkins, isSkinName } from '../skins/index';
import { type SensorBadge, badgesFor, dialBadges } from '../sensors';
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
import {
  buildDetailData,
  type ChangeActor,
  type DetailData,
  HISTORY_HOURS,
  type HistoryStates,
  type LogbookEntry,
  userNames,
} from './detail-data';
import {
  ARC_SIZE,
  arcPath,
  arcPoint,
  gaugeScale,
  numbersOf,
  percentOf,
  RING_LENGTH,
  RING_RADIUS,
  RING_SIZE,
  ringOffset,
  type Scale,
  timelineSegments,
  timelineState,
} from './detail-graphics';
import '../dial/dial';

type SetTemperatureData = TemperatureChange & { entity_id: string };

/** How the advanced screen is doing. */
type DetailStatus = 'idle' | 'loading' | 'ready' | 'unavailable';

/** A change waiting out `pending`, with the HVAC mode it was made in. */
interface UnsentChange {
  data: SetTemperatureData;
  /** The version of the entity's HVAC mode the change was made in. */
  hvacModeVersion: number;
}

const MS_PER_SECOND = 1000;
const SECONDS_PER_HOUR = 3600;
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
  /** Whether the advanced screen is open. */
  @state() private _detailOpen = false;
  /** Which page of the advanced screen is in view. */
  @state() private _detailPage = 0;
  /** The fill and the text colour the dial is drawn in, for the screen to wear. */
  @state() private _accent = '';
  @state() private _accentText = '';
  /** What the advanced screen shows, once it has been loaded. */
  @state() private _detail: DetailData | null = null;
  /** How the loading of the advanced screen went. */
  @state() private _detailStatus: DetailStatus = 'idle';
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
            { name: 'detail_screen', selector: { boolean: {} } },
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
    // The dial draws itself after this card has rendered, so its colours are
    // read once it has finished: read earlier, the screen would wear the
    // colour the dial had before this update.
    void this.updateComplete
      .then(() => this._dial?.updateComplete)
      .then(() => {
        const { accent, text } = this._dialColours();
        if (accent !== this._accent || text !== this._accentText) {
          this._accent = accent;
          this._accentText = text;
        }
      });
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

    // Every entity the card knows about, and the ones the dial draws out of
    // them: the dial shows only what needs attention, while the advanced
    // screen lists them all.
    const badges = badgesFor(this.hass.states, this._badgeEntityIds());
    const shownBadges = dialBadges(badges, this._config.badges ?? 'auto');
    const detailScreen = this._config.detail_screen ?? false;

    return html`
      <ha-card>
        <div class="screens">
          <div class="screen ${this._detailOpen ? 'screen--behind' : ''}">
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
          .show_power_toggle=${showPowerToggle && !detailScreen}
          .show_detail_button=${detailScreen}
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
          @open-detail=${this._handleOpenDetail}
          @more-info=${this._handleMoreInfo}
        ></thermostat-dial>`,
            )}
          </div>
          ${this._detailOpen ? this._renderDetail(name, badges) : ''}
        </div>
      </ha-card>
    `;
  }

  // --- The advanced screen ---

  /**
   * The advanced screen of the card.
   *
   * It holds what the dial has no room for, one topic to a page: who changed
   * the setpoint last and what it was before, when the device was turned on
   * and off, and the entities the card was configured with. The pages lie side
   * by side and are turned by swiping, by the dots, or by the arrows. The power
   * button, which the dial gives up to make room for the button that opens this
   * screen, sits in the header so that it is on every page.
   */
  private _renderDetail(name: string, badges: SensorBadge[]): TemplateResult {
    // Temporary, for the design review: which of the two looks the screen wears.
    const variant = this._config.detail_variant === 'flat' ? 'flat' : 'disc';
    // A page without anything on it is left out, so the dots never lead to a
    // blank page.
    const pages: { title: string; body: TemplateResult | '' }[] = [
      { title: localize('detail_last_change'), body: this._renderLastChange() },
      {
        title: localize('detail_power_history'),
        // The disc has less room than the card: it lists the newest changes only.
        body: this._renderPowerHistory(variant === 'disc' ? 4 : 6),
      },
    ];
    if (badges.length) {
      pages.push({ title: localize('detail_sensors'), body: this._renderSensors(badges) });
    }
    const last = pages.length - 1;
    const pager = html`
      <div class="detail-pager" @scroll=${this._handlePagerScroll}>
        ${pages.map((page) => html`<section class="detail-page">${page.body}</section>`)}
      </div>
    `;
    return html`
      <div
        class="detail detail--${variant}"
        style=${`--detail-accent: ${this._accent}; --detail-on-accent: ${this._accentText}`}
      >
        <div class="detail-header">
          <button
            class="detail-round"
            @click=${this._handleCloseDetail}
            aria-label=${localize('detail_back')}
            title=${localize('detail_back')}
          >
            <svg viewBox="0 0 24 24"><path d=${ICON_PATHS.arrowLeft}></path></svg>
          </button>
          <span class="card-title detail-title">${name}</span>
          ${this._renderPowerButton()}
        </div>

        ${
          variant === 'disc'
            ? html`<div class="detail-disc"><div class="detail-face">${pager}</div></div>`
            : pager
        }

        <div class="detail-nav">
          <button
            class="detail-round"
            ?disabled=${this._detailPage === 0}
            @click=${() => this._showPage(this._detailPage - 1)}
            aria-label=${localize('detail_previous')}
            title=${localize('detail_previous')}
          >
            <svg viewBox="0 0 24 24"><path d=${ICON_PATHS.chevronLeft}></path></svg>
          </button>
          <div class="detail-dots">
            ${pages.map(
              (page, index) => html`
                <button
                  class="detail-dot ${index === this._detailPage ? 'detail-dot--active' : ''}"
                  aria-label=${page.title}
                  title=${page.title}
                  aria-current=${index === this._detailPage ? 'true' : 'false'}
                  @click=${() => this._showPage(index)}
                ></button>
              `,
            )}
          </div>
          <button
            class="detail-round"
            ?disabled=${this._detailPage === last}
            @click=${() => this._showPage(this._detailPage + 1)}
            aria-label=${localize('detail_next')}
            title=${localize('detail_next')}
          >
            <svg viewBox="0 0 24 24"><path d=${ICON_PATHS.chevronRight}></path></svg>
          </button>
        </div>
      </div>
    `;
  }

  /** The colours the dial is drawn in, so that the screen wears the same. */
  private _dialColours(): { accent: string; text: string } {
    const dial = this._dial;
    const disc = dial?.shadowRoot?.querySelector('.dial-disc');
    const face = dial?.shadowRoot?.querySelector('.dial');
    if (!disc || !face) return { accent: '', text: '' };
    // The token the disc draws with, not its animated fill: a colour read half
    // way through the fade of the dial would stay behind on the screen.
    return {
      accent: getComputedStyle(disc).getPropertyValue('--dial-accent').trim(),
      text: getComputedStyle(face).getPropertyValue('--dial-text-color').trim(),
    };
  }

  /** The range the thermostat can be set to, as the entity publishes it. */
  private _setpointRange(): { min: number | null; max: number | null } {
    const attrs = this.hass.states[this._config.entity]?.attributes ?? {};
    const number = (value: unknown): number | null =>
      typeof value === 'number' && Number.isFinite(value) ? value : null;
    return { min: number(attrs.min_temp), max: number(attrs.max_temp) };
  }

  /** Who changed the setpoint last, and what it was before. */
  private _renderLastChange(): TemplateResult {
    if (this._detailStatus === 'loading' || this._detailStatus === 'idle') {
      return html`<div class="detail-note">${localize('detail_loading')}</div>`;
    }
    if (this._detailStatus === 'unavailable') {
      return html`<div class="detail-note">${localize('detail_unavailable')}</div>`;
    }
    const change = this._detail?.setpoints[0];
    if (!change) {
      return html`
        <div class="detail-section">
          <div class="detail-section__title">${localize('detail_last_change')}</div>
          <div class="detail-note">${localize('detail_no_changes')}</div>
        </div>
      `;
    }
    const from = numbersOf(change.from);
    const to = numbersOf(change.to);
    const range = this._setpointRange();
    const scale = gaugeScale([...from, ...to], range.min, range.max);
    return html`
      <div class="detail-section">
        <div class="detail-section__title">${localize('detail_last_change')}</div>
        ${scale ? this._renderChangeArc(from, to, scale) : ''}
        <div class="detail-change">
          <span class="detail-change__values">
            <span class="detail-change__from">${change.from}</span>
            <span class="detail-change__arrow">→</span>
            <span class="detail-change__to">${change.to}</span>
          </span>
          <span class="detail-change__meta">
            ${this._renderActor(change.actor)} · ${this._formatTime(change.time)}
          </span>
        </div>
      </div>
    `;
  }

  /**
   * Where the setpoint moved on the scale of the thermostat.
   *
   * The arc is the whole range the device can be set to, the piece between the
   * two values is the move, and the dots are the values themselves: hollow
   * where it was, filled where it is now. A setpoint that is a range puts a dot
   * on each of its ends.
   */
  private _renderChangeArc(from: number[], to: number[], scale: Scale): TemplateResult {
    const points = [
      ...from.map((value) => ({ value, current: false })),
      ...to.map((value) => ({ value, current: true })),
    ];
    const lowest = arcPoint(scale.min, scale);
    const highest = arcPoint(scale.max, scale);
    // The pieces that are added from an expression are drawn with `svg`: a
    // template of its own would be read as HTML, and an HTML circle is not
    // drawn at all.
    return html`
      <svg class="detail-arc" viewBox="0 0 ${ARC_SIZE} ${ARC_SIZE}" aria-hidden="true">
        <path class="detail-arc__track" d=${arcPath(scale.min, scale.max, scale)}></path>
        ${
          from.length > 0 && to.length > 0
            ? svg`<path class="detail-arc__move" d=${arcPath(from[0], to[0], scale)}></path>`
            : ''
        }
        ${points.map((point) => {
          const at = arcPoint(point.value, scale);
          return svg`
            <circle
              class="detail-arc__point ${point.current ? 'detail-arc__point--current' : ''}"
              cx=${at.x}
              cy=${at.y}
              r="5"
            ></circle>
          `;
        })}
        <text class="detail-arc__label" x=${lowest.x} y="95" text-anchor="middle">${scale.min}</text>
        <text class="detail-arc__label" x=${highest.x} y="95" text-anchor="middle">${scale.max}</text>
      </svg>
    `;
  }

  /** When the device was turned on and off. */
  private _renderPowerHistory(rows: number): TemplateResult {
    const modes = this._detail?.modes ?? [];
    const changes = modes.slice(0, rows);
    const now = Math.floor(Date.now() / MS_PER_SECOND);
    const window = HISTORY_HOURS * SECONDS_PER_HOUR;
    const segments = timelineSegments(modes, now, window);
    return html`
      <div class="detail-section">
        <div class="detail-section__title">${localize('detail_power_history')}</div>
        ${
          modes.length > 0
            ? html`
              <div class="detail-timeline" aria-hidden="true">
                ${segments.map(
                  (segment) => html`
                    <span
                      class="detail-timeline__segment detail-timeline__segment--${timelineState(segment.mode)}"
                      style=${`flex-grow: ${Math.max(segment.end - segment.start, 1)}`}
                    ></span>
                  `,
                )}
              </div>
              <div class="detail-timeline__scale" aria-hidden="true">
                <span>${this._formatTime(now - window)}</span>
                <span>${this._formatTime(now)}</span>
              </div>
            `
            : ''
        }
        ${
          changes.length === 0
            ? html`<div class="detail-note">${localize('detail_no_changes')}</div>`
            : html`
              <ul class="detail-list">
                ${changes.map(
                  (change) => html`
                    <li class="detail-list__item">
                      <span class="detail-list__when">${this._formatTime(change.time)}</span>
                      <span class="detail-list__what">
                        ${change.from ? this._modeName(change.from) : ''} →
                        ${this._modeName(change.to)}
                      </span>
                    </li>
                  `,
                )}
              </ul>
            `
        }
      </div>
    `;
  }

  /** The entities the card was configured with. */
  private _renderSensors(badges: SensorBadge[]): TemplateResult | '' {
    if (!badges.length) return '';
    const middle = RING_SIZE / 2;
    return html`
      <div class="detail-section">
        <div class="detail-section__title">${localize('detail_sensors')}</div>
        <ul class="detail-list">
          ${badges.map((badge) => {
            const percent = percentOf(badge.value);
            // A reading that is no percentage has no gauge to fill, so it is
            // drawn without a ring: a ring always means "this much".
            return html`
              <li class="detail-list__item ${badge.alert ? 'detail-list__item--alert' : ''}">
                <span class="detail-list__icon">
                  ${
                    percent === null
                      ? ''
                      : html`
                        <svg
                          class="detail-ring"
                          viewBox="0 0 ${RING_SIZE} ${RING_SIZE}"
                          aria-hidden="true"
                        >
                          <circle
                            class="detail-ring__track"
                            cx=${middle}
                            cy=${middle}
                            r=${RING_RADIUS}
                          ></circle>
                          <circle
                            class="detail-ring__value"
                            cx=${middle}
                            cy=${middle}
                            r=${RING_RADIUS}
                            stroke-dasharray="${RING_LENGTH} ${RING_LENGTH}"
                            stroke-dashoffset=${ringOffset(percent)}
                            transform="rotate(-90 ${middle} ${middle})"
                          ></circle>
                        </svg>
                      `
                  }
                  <svg class="detail-icon" viewBox="0 0 24 24"><path d=${badge.icon}></path></svg>
                </span>
                <span class="detail-list__name">${badge.name}</span>
                <span class="detail-list__value ${badge.alert ? 'detail-list__value--alert' : ''}">
                  ${badge.value}
                </span>
              </li>
            `;
          })}
        </ul>
      </div>
    `;
  }

  /** The power button of the header, which the dial gave up for this screen. */
  private _renderPowerButton(): TemplateResult {
    const entity = this.hass.states[this._config.entity];
    const mode = entity?.state ?? 'off';
    const attrs = entity?.attributes ?? {};
    const features = this._supportedFeatures(attrs);
    if (!canTogglePower(mode, features)) return html``;
    const label = mode === 'off' ? localize('detail_power_on') : localize('detail_power_off');
    return html`
      <button
        class="detail-round detail-power"
        @click=${this._handleToggle}
        aria-label=${label}
        title=${label}
      >
        <svg viewBox="0 0 24 24"><path d=${ICON_PATHS.power}></path></svg>
      </button>
    `;
  }

  /** Who made a change — the user behind it, or what made it. */
  private _renderActor(actor: ChangeActor): string {
    if (actor.userId) {
      const name = userNames(this.hass.states).get(actor.userId);
      return name ?? actor.userId;
    }
    if (actor.source) return localize('detail_automation');
    return localize('detail_unknown');
  }

  /** The name of an HVAC mode, as the card writes it. */
  private _modeName(mode: string): string {
    const key = `mode_${mode}`;
    const label = localize(key);
    return label === key ? mode : label;
  }

  /** A moment in time, as the dashboard writes it. */
  private _formatTime(seconds: number): string {
    const date = new Date(seconds * 1000);
    const locale = this.hass.language;
    const time = date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
    const today = new Date();
    if (date.toDateString() === today.toDateString()) return time;
    const day = date.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
    return `${day} ${time}`;
  }

  /**
   * Open the advanced screen and load what it shows.
   *
   * The history and the logbook are asked for together: the history says what
   * the setpoint was, the logbook says who changed it.
   */
  private _handleOpenDetail(): void {
    this._detailOpen = true;
    // The screen always opens on its first page.
    this._detailPage = 0;
    void this._loadDetail();
  }

  private _handleCloseDetail(): void {
    this._detailOpen = false;
  }

  /** The page a swipe or a scroll has landed on. */
  private _handlePagerScroll(e: Event): void {
    const pager = e.currentTarget as HTMLElement;
    const width = pager.clientWidth;
    if (!width) return;
    const last = Math.max(pager.childElementCount - 1, 0);
    const page = Math.min(Math.max(Math.round(pager.scrollLeft / width), 0), last);
    if (page !== this._detailPage) this._detailPage = page;
  }

  /** Bring a page into view — from the arrows and from the dots. */
  private _showPage(index: number): void {
    const pager = this.shadowRoot?.querySelector<HTMLElement>('.detail-pager');
    if (!pager) return;
    const last = Math.max(pager.childElementCount - 1, 0);
    const page = Math.min(Math.max(index, 0), last);
    this._detailPage = page;
    const left = page * pager.clientWidth;
    if (typeof pager.scrollTo === 'function') pager.scrollTo({ left, behavior: 'smooth' });
    else pager.scrollLeft = left;
  }

  private async _loadDetail(): Promise<void> {
    const callWS = this.hass.callWS;
    const entityId = this._config.entity;
    if (!callWS) {
      this._detailStatus = 'unavailable';
      return;
    }
    this._detailStatus = 'loading';
    const end = new Date();
    const start = new Date(end.getTime() - HISTORY_HOURS * 60 * 60 * 1000);
    try {
      const [history, logbook] = await Promise.all([
        callWS<HistoryStates>({
          type: 'history/history_during_period',
          start_time: start.toISOString(),
          end_time: end.toISOString(),
          entity_ids: [entityId],
          // The attributes carry the setpoint, so they cannot be left out.
          minimal_response: false,
          no_attributes: false,
        }),
        callWS<LogbookEntry[]>({
          type: 'logbook/get_events',
          start_time: start.toISOString(),
          entity_ids: [entityId],
        }),
      ]);
      this._detail = buildDetailData(history, entityId, logbook ?? []);
      this._detailStatus = 'ready';
    } catch {
      // Without the recorder there is no history to show. The rest of the
      // screen — the entities and the power button — is still worth having.
      this._detail = null;
      this._detailStatus = 'unavailable';
    }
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
        /* The soft chip behind an icon — the tint the badges on the dial use. */
        --detail-chip: rgba(128, 128, 128, 0.28);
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

      /* --- The advanced screen --- */

      /* Both screens share one box: the dial stays where it is and keeps the
         height of the card, and the advanced screen is laid over it. The card
         therefore never changes size when the screen is opened. */
      .screens {
        position: relative;
      }
      .screen--behind {
        visibility: hidden;
      }
      .detail {
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: column;
        gap: 8px;
        min-height: 0;
      }
      .detail-header,
      .detail-nav {
        display: grid;
        grid-template-columns: 32px minmax(0, 1fr) 32px;
        align-items: center;
        gap: 8px;
      }
      /* The name of the card, drawn the way the dial screen draws it. */
      .detail-title {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      /* The round buttons of the screen — the same soft chip the badges on the
         dial sit on, so both screens read as one card. */
      .detail-round {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 32px;
        height: 32px;
        padding: 0;
        border: none;
        border-radius: 50%;
        background: var(--detail-chip);
        color: var(--primary-text-color);
        cursor: pointer;
        transition: opacity 0.15s ease;
      }
      .detail-round svg {
        width: 18px;
        height: 18px;
        fill: currentColor;
      }
      .detail-round:hover {
        opacity: 0.8;
      }
      .detail-round:disabled {
        opacity: 0.3;
        cursor: default;
      }
      /* The pages lie side by side, and the pager snaps to one of them. */
      .detail-pager {
        flex: 1 1 auto;
        min-height: 0;
        display: flex;
        overflow-x: auto;
        overflow-y: hidden;
        scroll-snap-type: x mandatory;
        scrollbar-width: none;
      }
      .detail-pager::-webkit-scrollbar {
        display: none;
      }
      .detail-page {
        flex: 0 0 100%;
        min-width: 0;
        scroll-snap-align: start;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 16px;
        padding: 4px 0;
      }
      .detail-dots {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 4px;
      }
      .detail-dot {
        display: grid;
        place-items: center;
        width: 24px;
        height: 24px;
        padding: 0;
        border: none;
        background: none;
        cursor: pointer;
      }
      .detail-dot::before {
        content: '';
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--divider-color);
        transition: background 0.2s ease, transform 0.2s ease;
      }
      .detail-dot--active::before {
        background: var(--primary-text-color);
        transform: scale(1.25);
      }
      .detail-section {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .detail-section__title {
        font-size: 12px;
        letter-spacing: 0.5px;
        text-transform: uppercase;
        color: var(--secondary-text-color);
      }
      .detail-note {
        font-size: 13px;
        color: var(--secondary-text-color);
      }
      .detail-change {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .detail-change__values {
        display: flex;
        align-items: baseline;
        gap: 8px;
        font-size: 22px;
        font-weight: bold;
      }
      .detail-change__from {
        color: var(--secondary-text-color);
      }
      .detail-change__arrow {
        color: var(--secondary-text-color);
        font-size: 16px;
      }
      .detail-change__meta {
        font-size: 13px;
        color: var(--secondary-text-color);
      }
      .detail-list {
        list-style: none;
        /* A list brings a padding and a margin of its own, which would set the
           rows in from the edge the title above them sits on. */
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .detail-list__item {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 14px;
      }
      /* The icon of a row sits in a ring: the reading fills it, the way a
         gauge does, and the icon stays in the middle. */
      .detail-list__icon {
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 32px;
        height: 32px;
        flex: 0 0 auto;
        color: var(--secondary-text-color);
      }
      .detail-ring {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        fill: none;
        stroke-width: 3.5;
      }
      .detail-ring__track {
        stroke: currentColor;
        opacity: 0.25;
      }
      .detail-ring__value {
        stroke: currentColor;
        stroke-linecap: round;
      }
      .detail-list__item--alert .detail-ring__value {
        stroke: var(--error-color);
      }
      .detail-icon {
        width: 16px;
        height: 16px;
        fill: currentColor;
      }
      .detail-list__name {
        flex: 1 1 auto;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .detail-list__value {
        color: var(--secondary-text-color);
      }
      .detail-list__value--alert {
        color: var(--error-color);
        font-weight: bold;
      }
      .detail-list__when {
        color: var(--secondary-text-color);
        min-width: 72px;
      }

      /* The arc of the last change: the range of the thermostat, the move
         between the two setpoints, and a dot on each of them. */
      .detail-arc {
        align-self: center;
        width: 108px;
        height: 108px;
        fill: none;
        stroke: currentColor;
        stroke-linecap: round;
      }
      .detail-arc__track {
        stroke-width: 3;
        opacity: 0.28;
      }
      .detail-arc__move {
        stroke-width: 8;
      }
      .detail-arc__point {
        fill: var(--detail-surface, var(--card-background-color));
        stroke-width: 3;
      }
      .detail-arc__point--current {
        fill: currentColor;
      }
      .detail-arc__label {
        fill: currentColor;
        stroke: none;
        font-size: 9px;
        opacity: 0.7;
      }

      /* The timeline of the power history: one stretch for every state the
         device was in, as wide as the state lasted. */
      .detail-timeline {
        display: flex;
        gap: 2px;
        height: 10px;
      }
      .detail-timeline__segment {
        flex: 1 1 0;
        min-width: 2px;
        border-radius: 999px;
        background: currentColor;
      }
      .detail-timeline__segment--off {
        opacity: 0.25;
      }
      .detail-timeline__segment--unknown {
        opacity: 0.12;
      }
      .detail-timeline__scale {
        display: flex;
        justify-content: space-between;
        font-size: 11px;
        color: var(--secondary-text-color);
      }

      /* --- The screen in the colours and the type of the dial --- */
      .detail--flat .detail-page {
        /* The block sits in the middle of the card, as it does in the disc: a
           column of its own, as wide on one page as on the next. */
        justify-content: safe center;
        align-items: center;
      }
      .detail--flat .detail-section {
        width: 100%;
        max-width: var(--detail-column, 280px);
      }
      .detail--flat .detail-arc {
        color: var(--detail-accent, var(--primary-text-color));
      }
      .detail--flat .detail-section__title {
        color: var(--detail-accent, var(--secondary-text-color));
        font-weight: 700;
        letter-spacing: 1px;
        /* Over the middle of the column, the way the name of the card sits
           over the middle of the header. */
        text-align: center;
      }
      .detail--flat .detail-change {
        align-items: center;
      }
      .detail--flat .detail-note,
      .detail--flat .detail-change__meta,
      .detail--flat .detail-list__when,
      .detail--flat .detail-timeline__scale {
        color: var(--primary-text-color);
        opacity: 0.75;
      }
      .detail--flat .detail-change__values {
        font-family: Helvetica, sans-serif;
        font-size: 34px;
        color: var(--detail-accent, var(--primary-text-color));
      }
      .detail--flat .detail-change__from,
      .detail--flat .detail-change__arrow {
        color: var(--primary-text-color);
        opacity: 0.6;
      }
      .detail--flat .detail-list__item {
        padding: 6px 12px;
        border-radius: 999px;
        background: var(--detail-chip);
      }
      .detail--flat .detail-list__icon {
        color: var(--detail-accent, var(--secondary-text-color));
      }
      .detail--flat .detail-list__name,
      .detail--flat .detail-list__value {
        color: var(--primary-text-color);
      }
      .detail--flat .detail-list__value {
        font-weight: 700;
      }
      /* What needs attention keeps the colour the dial gives its badge. */
      .detail--flat .detail-list__value--alert {
        color: var(--error-color);
      }
      .detail--flat .detail-round {
        color: var(--detail-accent, var(--primary-text-color));
      }
      .detail--flat .detail-dot--active::before {
        background: var(--detail-accent, var(--primary-text-color));
      }

      /* --- The screen inside the disc of the dial --- */
      .detail--disc .detail-disc {
        flex: 1 1 auto;
        min-height: 0;
        display: grid;
        place-items: center;
      }
      .detail--disc .detail-face {
        position: relative;
        height: 100%;
        max-width: 100%;
        /* The face stays a circle: its content must not stretch it. */
        min-width: 0;
        min-height: 0;
        aspect-ratio: 1 / 1;
        border-radius: 50%;
        overflow: hidden;
        display: block;
        background: var(--detail-accent, var(--secondary-background-color));
        color: var(--detail-on-accent, #fff);
        /* The drawings that are cut out of the disc take its colour. */
        --detail-surface: var(--detail-accent, var(--secondary-background-color));
      }
      /* The ring of ticks around the rim, the way the dial draws it. */
      .detail--disc .detail-face::before {
        content: '';
        position: absolute;
        inset: 4%;
        border-radius: 50%;
        background: repeating-conic-gradient(
          from 0deg,
          currentColor 0 0.8deg,
          transparent 0.8deg 4deg
        );
        opacity: 0.5;
        -webkit-mask: radial-gradient(circle, transparent 68%, #000 69%, #000 74%, transparent 75%);
        mask: radial-gradient(circle, transparent 68%, #000 69%, #000 74%, transparent 75%);
        pointer-events: none;
      }
      .detail--disc .detail-pager {
        /* Laid over the whole face: a width in percent would be measured
           against the grid around the face, not against the circle. */
        position: absolute;
        inset: 0;
        z-index: 1;
      }
      .detail--disc .detail-page {
        /* The padding belongs inside the width of a page, or every page would
           be wider than the disc and the rim would cut the text off. */
        box-sizing: border-box;
        padding: 12%;
        gap: 8px;
        align-items: center;
        text-align: center;
        /* Centred in the disc, but never out of reach when a page is taller. */
        justify-content: safe center;
      }
      .detail--disc .detail-section {
        align-items: center;
        gap: 4px;
        /* The section spans the disc, or every drawing in it would shrink to
           the width of the text beside it. */
        width: 100%;
      }
      .detail--disc .detail-section__title {
        color: currentColor;
        font-weight: 700;
        letter-spacing: 1px;
        opacity: 0.85;
      }
      .detail--disc .detail-note,
      .detail--disc .detail-change__meta,
      .detail--disc .detail-list__when,
      .detail--disc .detail-list__value,
      .detail--disc .detail-list__icon {
        color: currentColor;
      }
      .detail--disc .detail-change__values {
        font-family: Helvetica, sans-serif;
        font-size: 30px;
        color: currentColor;
      }
      .detail--disc .detail-change__from,
      .detail--disc .detail-change__arrow {
        color: currentColor;
        opacity: 0.7;
      }
      .detail--disc .detail-list {
        gap: 4px;
      }
      /* The rim cuts a circle short: a row that does not fit wraps instead of
         running out of the disc. */
      .detail--disc .detail-list__item {
        justify-content: center;
        flex-wrap: wrap;
        gap: 2px 6px;
        font-size: 12px;
      }
      .detail--disc .detail-list__when {
        min-width: 0;
      }
      .detail--disc .detail-list__name {
        flex: 0 1 auto;
      }
      .detail--disc .detail-list__value--alert {
        color: currentColor;
        font-weight: 700;
      }
      /* The drawings of the disc wear the colour of the disc, and span it. */
      .detail--disc .detail-arc {
        width: 104px;
        height: 104px;
      }
      .detail--disc .detail-timeline,
      .detail--disc .detail-timeline__scale,
      .detail--disc .detail-list {
        width: 100%;
      }
      .detail--disc .detail-timeline__scale {
        color: currentColor;
        opacity: 0.75;
      }
      .detail--disc .detail-list__item--alert .detail-ring__value {
        stroke: currentColor;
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
