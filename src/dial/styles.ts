import { css } from 'lit';

export const dialStyles = css`
  :host {
    display: block;
  }

  .dial-container {
    display: flex;
    flex-direction: column;
    align-items: center;
  }

  .dial {
    user-select: none;
    cursor: pointer;
    touch-action: none;
    width: 100%;
    height: auto;

    /* Theme-aware colors. These defaults are the "dark" skin and must stay
       in sync with src/skins/dark.json — a fixed skin may not pick up the
       surrounding Home Assistant theme by accident. Skins that do follow the
       HA theme set their own tokens over these. */
    --dial-off-fill: #555;
    --dial-idle-fill: #222;
    --dial-heating-fill: #e36304;
    --dial-cooling-fill: #007af1;
    --dial-drying-fill: #a68b00;
    --dial-text-color: #fff;
    --dial-path-color: rgba(255, 255, 255, 0.3);
    --dial-path-active-color: rgba(255, 255, 255, 0.8);
    --dial-path-active-large-color: rgba(255, 255, 255, 1);
    --dial-leaf-color: #13eb13;
    --dial-toggle-color: rgba(255, 255, 255, 0.75);
    /* The badges in the corners sit on the card, not on the disc, so they
       carry their own colors: a soft tint of the text color behind the icon,
       and the text color on it. */
    --dial-badge-background: rgba(128, 128, 128, 0.28);
    --dial-badge-icon: var(--dial-text-color);
    /* The warning sign stands for a missing temperature. It follows the Home
       Assistant theme's error color unless the skin sets its own. */
    --dial-warning-color: var(--error-color, #db4437);
  }

  /* Warning sign — a triangle with an exclamation mark, drawn in place of the
     current temperature when the thermostat does not report one. The triangle
     carries the warning color, the outline and the mark the text color: the
     disc behind them is the HVAC color, and a warning red on orange or blue
     would be invisible. */
  .dial-warning__triangle {
    fill: var(--dial-warning-color);
    stroke: var(--dial-text-color);
    stroke-linejoin: round;
  }
  .dial-warning__mark {
    fill: none;
    stroke: var(--dial-text-color);
    stroke-linecap: round;
  }
  .dial-warning__dot {
    fill: var(--dial-text-color);
    stroke: none;
  }

  /* Disc background — colored by hvac_action. Each state names the fill it
     draws with in --dial-accent, so that the advanced screen can wear the
     same colour without reading the animated fill. */
  .dial-disc {
    transition: fill 0.5s ease, opacity 0.5s ease;
    --dial-accent: var(--dial-idle-fill);
    fill: var(--dial-accent);
  }
  .dial-disc--off {
    --dial-accent: var(--dial-off-fill);
  }
  .dial-disc--idle {
    --dial-accent: var(--dial-idle-fill);
  }
  .dial-disc--heating {
    --dial-accent: var(--dial-heating-fill);
  }
  .dial-disc--cooling {
    --dial-accent: var(--dial-cooling-fill);
  }
  .dial-disc--drying {
    --dial-accent: var(--dial-drying-fill);
  }
  .dial-disc--preheating {
    --dial-accent: var(--dial-heating-fill);
  }
  .dial-disc--defrosting {
    --dial-accent: var(--dial-cooling-fill);
  }
  .dial-disc--fan {
    --dial-accent: var(--dial-idle-fill);
  }

  /* Off state uses grey fill (handled by disc color) */

  /* Ticks */
  .dial-tick {
    fill: var(--dial-path-color);
  }
  .dial-tick--active {
    fill: var(--dial-path-active-color);
  }
  .dial-tick--large {
    fill: var(--dial-path-active-large-color);
  }

  /* Center text */
  .dial-text {
    fill: var(--dial-text-color);
    text-anchor: middle;
    dominant-baseline: central;
    font-family: Helvetica, sans-serif;
  }
  /* The center temperature can carry the HVAC state color, so a theme can
     show the state on the number instead of on the whole disc. */
  .dial-text--ambient,
  .dial-text--target,
  .dial-text--low,
  .dial-text--high {
    fill: var(--dial-center-text-color, var(--dial-text-color));
  }
  .dial-text--ambient {
    font-size: 120px;
    font-weight: bold;
    opacity: 1;
    transition: opacity 0.3s ease;
  }
  .dial-text--status {
    font-size: 22px;
    font-weight: bold;
    text-transform: uppercase;
    letter-spacing: 1px;
    opacity: 0.8;
  }
  .dial-text--target {
    font-size: 120px;
    font-weight: bold;
    opacity: 0;
    transition: opacity 0.3s ease;
  }
  .dial-text--low,
  .dial-text--high {
    font-size: 60px;
    font-weight: bold;
    opacity: 0;
    transition: opacity 0.3s ease;
  }

  /* Which value leads the middle.
     The setpoint leads while the dial is being edited, and at rest when the
     card is set to lead with the setpoint instead of the current
     temperature. The host carries the attribute that says so. */
  :host([setpoint-leads]) .dial-text--ambient {
    opacity: 0;
  }
  :host([setpoint-leads]) .dial-text--target {
    opacity: 1;
  }
  :host([setpoint-leads]) .dial-text--low,
  :host([setpoint-leads]) .dial-text--high {
    opacity: 1;
  }

  /* Ring (edit mode indicator — thin outline at edge) */
  .dial-ring {
    opacity: 0;
    transition: opacity 0.3s ease;
  }
  :host([editing]) .dial-ring {
    opacity: 1;
  }

  /* Ring labels (temperature values on the tick ring) */
  .dial-ring-label {
    font-size: 22px;
    font-weight: bold;
  }

  /* Pointer tick — thicker, extends inward */
  .dial-pointer {
    fill: var(--dial-path-active-large-color);
  }
  :host([off]) .dial-pointer {
    fill: var(--dial-path-color);
  }

  /* Controls (chevrons) */
  .dial-chevron {
    cursor: pointer;
    opacity: 0.45;
    transition: opacity 0.15s ease;
  }
  .dial-chevron path {
    fill: none;
    stroke: var(--dial-text-color);
    stroke-width: 4px;
  }
  .dial-chevron:active {
    opacity: 1;
  }

  /* Indicators */
  .dial-preset {
    fill: var(--dial-leaf-color);
    opacity: 0;
    transition: opacity 0.5s ease;
  }
  .dial-preset--visible {
    opacity: 1;
  }

  .dial-power {
    cursor: pointer;
    transition: opacity 0.3s ease;
  }
  .dial-power path {
    fill: var(--dial-toggle-color);
    transition: fill 0.3s ease;
  }
  /* Dimmed when the thermostat is off, but still the theme's own color. */
  :host([off]) .dial-power path {
    opacity: 0.4;
  }
  .dial-power:hover {
    opacity: 0.8;
  }
  .dial-power--hidden {
    opacity: 0;
    pointer-events: none;
  }

  .dial-thermo {
    fill: var(--dial-path-active-color);
    opacity: 0;
    transition: opacity 0.3s ease;
    pointer-events: none;
  }
  .dial-thermo--visible {
    opacity: 1;
  }

  /* The button that opens the advanced screen. It takes the place of the
     power button, so it is drawn the same way. */
  .dial-detail {
    cursor: pointer;
    transition: opacity 0.3s ease;
  }
  .dial-detail path {
    fill: var(--dial-toggle-color);
    transition: fill 0.3s ease;
  }
  .dial-detail:hover {
    opacity: 0.8;
  }
  .dial-detail--hidden {
    opacity: 0;
    pointer-events: none;
  }

  /* Badges in the corners of the dial — a valve that is open a part of the
     way, a battery, a door that stands open. They sit on the card rather than
     on the disc, so they carry their own background. */
  .dial-badge__disc {
    fill: var(--dial-badge-background);
  }
  .dial-badge__icon {
    fill: var(--dial-badge-icon);
  }
  .dial-badge--alert .dial-badge__disc {
    fill: var(--dial-warning-color);
  }
  .dial-badge--alert .dial-badge__icon {
    fill: #fff;
  }
  .dial-badge__value {
    fill: var(--dial-text-color);
    font-weight: bold;
    opacity: 0.9;
  }
`;
