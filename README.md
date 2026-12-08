# Thermostat Dark Card

[English](https://github.com/ciotlosm/lovelace-thermostat-dark-card/blob/main/README.md) | 🌐 Supports: English, 中文 (Chinese Simplified), 繁體中文 (Chinese Traditional), Slovenčina (Slovak)

[![Marketplace | HACS](https://img.shields.io/badge/Marketplace%20%7C%20HACS-Default-orange.svg?style=for-the-badge)](https://hacs.xyz/docs/marketplace/)
[![GitHub Release](https://img.shields.io/github/v/release/ciotlosm/lovelace-thermostat-dark-card?style=for-the-badge)](https://github.com/ciotlosm/lovelace-thermostat-dark-card/releases)
[![Build](https://img.shields.io/github/actions/workflow/status/ciotlosm/lovelace-thermostat-dark-card/release.yml?style=for-the-badge)](https://github.com/ciotlosm/lovelace-thermostat-dark-card/actions)
[![License](https://img.shields.io/github/license/ciotlosm/lovelace-thermostat-dark-card?style=for-the-badge)](https://github.com/ciotlosm/lovelace-thermostat-dark-card/blob/main/LICENSE)
[![Downloads](https://img.shields.io/github/downloads/ciotlosm/lovelace-thermostat-dark-card/total?style=for-the-badge)](https://github.com/ciotlosm/lovelace-thermostat-dark-card/releases)

A round, Nest-style thermostat dial for Home Assistant that follows your dashboard theme — no YAML needed.

<!-- Add screenshot: place your preview image at docs/preview.png -->
<p align="center">
  <img src="https://raw.githubusercontent.com/ciotlosm/lovelace-thermostat-dark-card/main/docs/preview.png" alt="Thermostat Dark Card" width="280">
</p>

**Requires Home Assistant 2024.1 or newer.** Installing from the Marketplace needs 2026.11 or newer.

📦 [Installation](#installation) · 🎛️ [Add a card](#add-a-card) · 🎨 [Skins](#skins) · ⚙️ [Configuration](#configuration) · 🩺 [Troubleshooting](#troubleshooting) · 📝 [Changelog](https://github.com/ciotlosm/lovelace-thermostat-dark-card/blob/main/CHANGELOG.md)

## Contents

- [Installation](#installation) · [Add a card](#add-a-card) · [Interaction](#interaction) · [Temperature display](#temperature-display)
- [Configuration](#configuration) — [UI options](#ui-options) · [Advanced](#advanced-options-yaml-only) · [Expert](#expert-options-use-at-your-own-risk) · [Entities next to the dial](#entities-next-to-the-dial) · [Advanced screen](#advanced-screen) · [Skins](#skins) · [Colors](#color-overrides) · [Preset icons](#preset-icons) · [External sensor](#external-temperature-sensor) · [No temperature reported](#when-no-temperature-is-reported) · [HVAC modes](#hvac-modes)
- [Troubleshooting](#troubleshooting) · [Help translate](#help-translate) · [Contributing](#contributing) · [License](#license)

**Key features:**
- Pure SVG rendering — lightweight, no images, optimized for low bandwidth
- Single and dual (heat/cool) temperature modes
- Ring drag interaction for setting temperature
- Chevron controls with finger-sized touch targets on narrow cards
- Predictive state feedback while editing
- Follows the Home Assistant theme — light and dark, with your theme's colors
- Fixed dark, light, transparent and glassy skins if you prefer them
- Preset mode indicators (eco, away, home, sleep, boost, comfort, activity)
- Responsive — scales to any card size

## Installation

<!-- ha-marketplace:exclude-start -->

### Marketplace (Home Assistant 2026.11 and newer)

Home Assistant 2026.11 ships HACS as the built-in **Marketplace**, under
**Settings → Marketplace**. There is nothing to install first.

[![Open your Home Assistant instance and open a repository inside the Home Assistant Marketplace.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=ciotlosm&repository=lovelace-thermostat-dark-card&category=plugin)

Or manually:

1. Open **Settings → Marketplace**
2. Search for "Thermostat Dark Card"
3. Install it, then reload your browser

The Marketplace installs the card as a dashboard resource for you, so there is no
resource to add by hand.

### HACS (Home Assistant 2026.10 and older)

[![Open your Home Assistant instance and open a repository inside the Home Assistant Community Store.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=ciotlosm&repository=lovelace-thermostat-dark-card&category=plugin)

1. Open HACS in Home Assistant
2. Search for "Thermostat Dark Card"
3. Install and restart Home Assistant

### Manual

1. Download `thermostat-dark-card.js` from the [latest release](https://github.com/ciotlosm/lovelace-thermostat-dark-card/releases)
2. Place it in `config/www/`
3. Add the resource in Settings → Dashboards → Resources:
   - URL: `/local/thermostat-dark-card.js`
   - Type: JavaScript Module

<!-- ha-marketplace:exclude-end -->

> **Upgrading to Home Assistant 2026.11?** The Marketplace takes over from HACS
> automatically. Everything you installed stays installed and keeps updating.
> Dashboard resources move to `/local/community/<repository name>/` — the old
> `/hacsfiles/` paths keep working.

## Add a card

1. Open a dashboard and choose **Edit dashboard**.
2. Select **Add card**.
3. Search for **Thermostat Dark Card**.
4. Pick your climate entity — the editor pre-selects the first `climate.*` entity it finds.
5. Save. Every option in [UI Options](#ui-options) can be set in the visual editor; the rest is YAML.

For dashboard YAML, start with this and replace the entity with your own:

```yaml
type: custom:thermostat-dark-card
entity: climate.living_room
```

## Interaction

| Gesture | Result |
|---------|--------|
| Tap the dial | Enter edit mode — the chevrons appear |
| Tap ▲ / ▼ | Raise / lower the target temperature by one step |
| Drag on the tick ring | Set the temperature to the dragged position |
| Tap the tick ring | Nothing — a plain tap never changes the setpoint |
| Long-press / right-click | Open the Home Assistant entity dialog |

The chevrons are the primary control on small screens. Their touch targets grow automatically as
the card gets narrower, so they stay large enough to hit with a finger.

### When a change reaches Home Assistant

A change is sent `pending` seconds (3 by default) after your last tap on an arrow or the end of your
last drag on the ring, so a run of taps makes a single `climate.set_temperature` call. While you are
still dragging, nothing is sent. Opening edit mode and letting it close again sends nothing.

You can leave the view during that wait: the change is still sent. Closing the app or reloading the
page during it loses the change. `pending: 0` sends each change as soon as it is made.

The dial stays in edit mode for `edit_timeout` seconds after your last touch. It defaults to
`pending`, and is never shorter than `pending` or one second. Until it closes, it shows the setpoint
you chose. Once it closes, it shows the setpoint Home Assistant reports. If Home Assistant rejects a
change, the dial goes back to the real setpoint straight away. A change still waiting when the HVAC
mode changes (for example, when the thermostat is switched off) is not sent.

For example, to send changes after half a second but keep the arrows open for three:

```yaml
type: custom:thermostat-dark-card
entity: climate.living_room
pending: 0.5
edit_timeout: 3
```

## Temperature display

The dial shows temperatures with the precision of the thermostat's step: whole degrees when the
step is 1 or more (typical for °F), one decimal when it is smaller (typical for °C). Values are
rounded to the nearest degree or tenth, the same way Home Assistant rounds them on its own cards,
so a 68.9 °F setpoint reads 69.

Only the text is rounded. The card keeps working with the exact value the entity reports: the
tick ring, the pointer and every setpoint it sends to Home Assistant use full precision.

### Which temperature leads the middle

One temperature is the big number in the middle of the dial and the other one rides the rim.
By default the **current** temperature leads and the setpoint rides the rim. Set
`show_current_as_primary: false` to give the setpoint the middle instead — the layout
Home Assistant's own thermostat card uses.

```yaml
type: custom:thermostat-dark-card
entity: climate.living_room
show_current_as_primary: false
```

The option carries the name Home Assistant gives it, so the same config means the same thing in
both cards. The default differs, because this card has always led with the current temperature.

Either way, the setpoint takes the middle while you are editing it — it is the value the
chevrons change.

## Configuration

### UI Options

These are available in the visual card editor:

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `entity` | string | **required** | Climate entity ID |
| `name` | string / false | entity name | Card title. `false` hides it (YAML only — the editor offers `hide_name` instead) |
| `hide_name` | boolean | `false` | Hide the card title |
| `skin` | string | `auto` | `auto` (follows the HA theme), `dark`, `light`, `transparent`, or `glassy` |
| `step` | number | from entity | Temperature step override (celsius only). Also sets the [display precision](#temperature-display) |
| `readonly` | boolean | `false` | Disable all interaction (display only) |
| `ambient_temperature` | string | — | External temperature sensor entity ID |
| `status_entity` | string | — | Entity whose state is shown as text above temperature |
| `entities` | list | — | Extra entities next to the dial, added to the ones the card finds itself ([details](#entities-next-to-the-dial)) |
| `auto_entities` | boolean | `true` | Find the battery, valve and door/window contact of the thermostat's own device ([details](#entities-next-to-the-dial)) |
| `badges` | string | `auto` | What the dial shows: `auto` (only what needs attention), `always`, or `off` ([details](#entities-next-to-the-dial)) |
| `detail_screen` | boolean | `false` | Swap the power button for a button that opens the [advanced screen](#advanced-screen) |
| `show_power_toggle` | boolean | `true` | Show power on/off button |
| `show_preset_indicator` | boolean | `true` | Show preset mode icon |
| `show_current_as_primary` | boolean | `true` | Show the current temperature as the big number in the middle of the dial, and the setpoint on the rim. `false` gives the setpoint the middle instead ([details](#which-temperature-leads-the-middle)) |
| `theme` | string | — | A Home Assistant theme for this card alone ([details](#skin-and-home-assistants-theme-option)) |
| `pending` | number | `3` | Seconds after the last change before it is sent; `0` sends at once ([details](#when-a-change-reaches-home-assistant)) |
| `edit_timeout` | number | `pending` | Seconds without a touch before the dial leaves edit mode; at least `pending` and 1 ([details](#when-a-change-reaches-home-assistant)) |

### Advanced Options (YAML only)

For fine-tuning behavior — not exposed in UI:

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `idle_zone` | number | `0` | Minimum gap between low/high targets in dual mode |
| `range_min` | number | from entity | Override minimum temperature |
| `range_max` | number | from entity | Override maximum temperature |
| `colors` | object | — | Custom color overrides — `heating`, `cooling`, `idle`, `off`, `text` (see below) |
| `preset_icons` | object | — | Map preset names to icons (see below) |

### Expert Options (use at your own risk)

Internal rendering parameters — changing these may break the dial appearance:

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `diameter` | number | `400` | SVG viewBox size (all proportions are relative to this) |
| `num_ticks` | number | `150` | Number of tick marks on the ring |
| `tick_degrees` | number | `300` | Arc span of tick marks (degrees) |
| `show_ticks` | boolean | `true` | Show tick marks |

### Entities next to the dial

The dial is a circle drawn in a square, so its corners are empty — and the card
can hold a few badges there: the valve position, the battery, and a door or
window contact. They are read the way Home Assistant itself reads them, so the
card stays free of any integration:

| Entity | What its badge shows |
|--------|----------------------|
| `valve.*` | the position (`68 %`), or `Closed` |
| `sensor.*` with the battery device class | the battery in percent |
| `binary_sensor.*` with the battery device class | `Low` while it reports low |
| `binary_sensor.*` with the door, window, opening or garage door device class | `Open` or `Closed` |
| anything else | its own state |

**Nothing to configure.** The card looks for the battery, the valve and the door
or window contact of the same device as the thermostat. It leaves out entities of
another device, entities the integration hides, entities that only configure the
device, and entities of no known kind.

**Linking more.** `entities` adds to what the card finds, so a window contact that
lives on another device can be linked without giving up the battery and the valve
the card found itself:

```yaml
type: custom:thermostat-dark-card
entity: climate.living_room
entities:
  - binary_sensor.living_room_window
  - valve.living_room_valve
```

Set `auto_entities: false` to leave the card with that list alone.

**What the dial shows.** By default only what needs attention: a battery below
30 %, a door or window that stands open, a valve that is not closed. A card with
nothing to report shows no badge at all. `badges: always` shows every entity and
`badges: off` shows none; the advanced screen lists them all either way.

### Advanced screen

`detail_screen: true` swaps the power button on the dial for a button that opens a
second screen, which holds what the dial has no room for. The screen is laid over
the dial, so the card keeps the height it has on the dial screen, and it turns
like a small book of pages:

- **Last change** — who changed the setpoint last, and what it was before, drawn on
  an arc of the range the thermostat can be set to
- **Power history** — when the device was turned on and off, as a bar of the last
  48 hours above the list of changes
- **Sensors** — every entity of the card, with its value; a reading in percent
  fills a ring around its icon (this page is left out when the card has no
  entities)

Move between the pages by swiping or scrolling sideways, with the dots, or with the
arrows. The power button the dial gave up sits in the header, so that it is on
every page.

The history comes from Home Assistant's recorder and logbook. Without them the
screen still shows the sensors and the power button, and says that the history is
not available.

### Skins

A skin is how the card draws itself. It is not the same thing as a Home
Assistant theme — see [Three layers: theme, card theme, skin](#three-layers-theme-card-theme-skin) below.

| Skin | Behaviour |
|------|-----------|
| `auto` | **Default.** Follows the Home Assistant theme. On a dark dashboard the disc is solid orange when heating, like always; on a light dashboard the disc stays neutral and the state color moves to the center temperature |
| `dark` | Fixed dark skin — the same colors on every dashboard, light or dark |
| `light` | Fixed light skin — the same colors on every dashboard, light or dark |
| `transparent` | No disc background, so the card background shows through. Text and ticks follow the Home Assistant theme |
| `glassy` | Like `transparent`, with a cyan accent for the active arc |

**The default skin follows your dashboard; the others do not**

<p align="center">
  <img src="https://raw.githubusercontent.com/ciotlosm/lovelace-thermostat-dark-card/main/docs/theme-comparison.png" alt="The default skin on a light and a dark dashboard, and the four fixed skins" width="480">
</p>

`dark` and `light` hardcode every color. `transparent` and `glassy` draw no disc,
but their text and ticks still come from the Home Assistant theme.

```yaml
type: custom:thermostat-dark-card
entity: climate.living_room
skin: auto
```

`auto` reads the theme Home Assistant is actually using. That includes the theme
you picked in **Profile → Theme** and a theme's own light/dark variants, so the
card repaints as soon as you switch mode — no reload needed.

It keeps the palette the card has always had: orange for heating, blue for
cooling, yellow for drying. Only the neutral parts — the tick ring, the preset
and power icons — are taken from your Home Assistant theme.

Where the state color lands depends on the mode:

- **Dark dashboard** — the disc is filled with the state color and the text
  stays light on top of it. The classic look.
- **Light dashboard** — the disc keeps its neutral surface and the center
  temperature takes the state color instead: orange while heating, blue while
  cooling, back to the theme's text color when idle. A big saturated disc is
  heavy on a light card, and the number is what the eye goes to anyway.

The `dark` and `light` skins ignore the Home Assistant theme on purpose: they
look the same everywhere, which is what you want when a card sits on a shared
wall tablet. Use `light` if you want the solid orange disc on a light dashboard.

#### Three layers: theme, card theme, skin

There are three independent things in play, and it is worth keeping them apart:

| | What it controls | Where you set it |
|---|---|---|
| **Home Assistant theme** | The whole dashboard — page background, card surface, text colors | Home Assistant, **Profile → Theme** |
| **Card theme** | The same variables, for this card alone | This card's `theme:` option |
| **Card skin** | How the dial itself is drawn | This card's `skin:` option |

The card skin only ever repaints the dial. It never changes the dashboard around
it, and the Home Assistant theme never overrides a fixed skin. The `auto` skin is
the one that links them: it reads the theme variables and repaints whenever you
switch between light and dark.

#### `skin:` and Home Assistant's `theme:` option

A card can ask Home Assistant for a theme of its own, and this card does that
for you: it sets the variables of that theme on itself, so they win over the
ones of the dashboard. The two can be used together:

```yaml
type: custom:thermostat-dark-card
entity: climate.living_room
skin: auto
theme: Nord        # a Home Assistant theme
```

The card takes the colors of the Nord theme — its background, its text color,
its secondary text color, its success and error colors — and leaves everything
the theme does not define to the dashboard. The theme follows the light or dark
mode of the dashboard, the way every other Home Assistant theme does.

A theme changes the colors, not the design. The state colors of the dial —
orange for heating, blue for cooling — stay the card's own, and the `dark` and
`light` skins keep every color they hardcode. The surface around the dial does
follow the theme, because that is the card's background and not the skin's.

Only the variables of the theme are applied, the colors it names. The color
palette Home Assistant derives from a primary color is not part of it.

> **Migrating from 2.x.** The skin used to be called `theme:`. It is now called
> `skin:`, so `theme:` is free for the theme of the card. Rename the option in
> your YAML:
>
> ```yaml
> # before
> theme: light
> # after
> skin: light
> ```
>
> The card does not read `theme:` as a skin any more. A leftover `theme: light`
> asks for a theme named "light", which does not exist: the card says so in the
> console and keeps the theme of the dashboard.

Transparent skin example with a room photo:

```yaml
type: custom:thermostat-dark-card
entity: climate.bedroom
skin: transparent
colors:
  text: "#ffffff"
card_mod:
  style: |
    ha-card {
      background: url("/local/bedroom.jpg") center/cover no-repeat;
    }
```

With a custom background, pin the text color with `colors.text` — the default
follows the Home Assistant theme, which may not contrast with your photo.

### Color Overrides

Override disc colors via YAML (not available in visual editor):

```yaml
type: custom:thermostat-dark-card
entity: climate.living_room
colors:
  heating: "#ff5500"
  cooling: "#0088ff"
  idle: "#1a1a1a"
  off: "#444444"
  text: "#ffffff"
```

### Preset Icons

Map custom preset mode names to built-in icons:

```yaml
type: custom:thermostat-dark-card
entity: climate.ecobee
preset_icons:
  vacation: eco
  night: sleep
  party: boost
```

Available icon names: `eco`, `away`, `home`, `sleep`, `boost`, `comfort`, `activity`

Built-in mappings (no config needed):
- `eco`, `away` → leaf
- `home` → house
- `sleep` → moon
- `boost` → flame
- `comfort` → sun
- `activity` → person

Unknown presets show no icon unless mapped via `preset_icons`.

### External Temperature Sensor

Use a separate sensor for the ambient temperature display instead of the climate entity's built-in sensor:

```yaml
type: custom:thermostat-dark-card
entity: climate.living_room
ambient_temperature: sensor.living_room_external_temp
```

The sensor wins whenever it holds a real number. When it is `unavailable`, `unknown` or missing,
the card falls back to the climate entity's own reading.

### When No Temperature Is Reported

Not every thermostat reports a current temperature. A device that is offline, a relay that never
publishes a sensor reading, or a climate entity that is unavailable all leave the card without a
number to show.

The card does not guess and does not freeze on a stale value. Instead:

- The center of the dial carries a **warning sign** instead of the temperature
- The target temperature, the power button and the rest of the card keep working
- The pointer and the active arc are left out — there is no position on the scale to draw them at
- While editing, the setpoint takes the center — it is the value the chevrons change — and the
  sign comes back when the edit ends

The sign is a plain SVG shape, so it needs no icon font and follows the skin's warning color. The
triangle is outlined in the text color, which keeps it readable on every disc color — orange when
heating, blue when cooling, dark when idle.

### HVAC Modes

The card follows Home Assistant's rules for climate entities:

- **`heat_cool` follows a range**, every other mode follows a single target. The card shows
  and changes the setpoint the device actually follows, so a range is never sent to a device
  in `heat` — the range is not the setpoint it follows there.
- **A device that is off can still be set.** The target is stored and the device follows it once
  its mode changes, so the setpoint stays adjustable while the device is off — the way Home
  Assistant's own card allows it.
- **A device with no setpoint at all** (a purifier that only fans the air) gets no setpoint
  control either: there is nothing to change, and `climate.set_temperature` refuses the call.
  The power button is hidden for a device that cannot be turned off or on.
- **A change still waiting to be sent is dropped when the mode changes.** The same number
  means "heat to" in one mode and "cool to" in the next, so it no longer applies.
- **In `auto`, `dry` and `fan_only`** the device decides what it does — it follows a
  schedule of its own, or it neither heats nor cools. The dial keeps the action the entity
  reports instead of guessing one from the setpoint.

## Troubleshooting

**The card is missing, or still the old version.** Reload the browser with the cache bypassed
(`Ctrl+Shift+R` / `Cmd+Shift+R`). After upgrading to Home Assistant 2026.11 the dashboard resource
moves to `/local/community/lovelace-thermostat-dark-card/` — the old `/hacsfiles/` path keeps working.

**The console says `there is no theme named "light"`.** A leftover 2.x option. The skin is called
`skin:` now — see [Migrating from 2.x](#skin-and-home-assistants-theme-option).

**The dial shows a warning sign instead of a temperature.** The entity reports no current
temperature — see [When No Temperature Is Reported](#when-no-temperature-is-reported).

**There is no setpoint control, or no power button.** The device reports no setpoint, or cannot be
turned off and on — see [HVAC Modes](#hvac-modes).

**A skin does not look like the screenshots.** An unknown `skin:` value falls back to `auto`.

**A change was lost.** Closing the app or reloading the page while a change is waiting out `pending`
drops it — see [When a change reaches Home Assistant](#when-a-change-reaches-home-assistant).

## Help translate

The card ships English, Simplified Chinese, Traditional Chinese and Slovak, and it follows the
language of your Home Assistant dashboard. A new language is one file:

1. Copy [`src/localize/languages/en.json`](https://github.com/ciotlosm/lovelace-thermostat-dark-card/blob/main/src/localize/languages/en.json)
   to `src/localize/languages/<locale>.json` (`fr.json`, `de.json`, …)
2. Translate the values and keep the keys as they are
3. Open a pull request — the build picks the file up on its own, and CI reports any key that is
   missing against `en.json`

## Contributing

Pull requests are welcome. The workflow, the release process and the commit conventions are in
[CONTRIBUTING.md](https://github.com/ciotlosm/lovelace-thermostat-dark-card/blob/main/CONTRIBUTING.md);
the local setup is in
[DEVELOPMENT.md](https://github.com/ciotlosm/lovelace-thermostat-dark-card/blob/main/DEVELOPMENT.md).

## License

MIT
---

## Support

If you find this card useful, consider buying me a coffee:

<a href="https://www.buymeacoffee.com/gUEVWJc" target="_blank"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me A Coffee" height="40"></a>
