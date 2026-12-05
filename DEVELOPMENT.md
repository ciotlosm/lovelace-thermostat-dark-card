# Development

## Prerequisites

- Node.js 24+
- Podman (for running Home Assistant dev instance)

## Setup

```bash
npm install
```

## Development Workflow

Start the vite preview server (serves the built card on port 4000):

```bash
npm run build
npm run preview
```

Start Home Assistant dev instance:

```bash
npm run start:hass
```

This runs HA on port 8123 with the config from `.hass_dev/`. The card is loaded from `http://localhost:4000/thermostat-dark-card.js`.

For watch mode (auto-rebuild on file changes):

```bash
npm run dev
```

## Demo Page

A standalone interactive demo is available at `http://localhost:4000/` after building. The page is
`demo/index.html`; the build copies it to `dist/index.html`, so the preview server serves it at the root:

```bash
npm run build
npm run preview
# Open http://localhost:4000/
```

The demo lets you test the card without Home Assistant — skin, HVAC state, temperatures, dual mode,
presets and read-only mode. It does not cover every option: the power toggle, the preset indicator, the
color and preset-icon overrides, the status text entity, the external temperature sensor, the card
theme (`theme:`), the send delay (`pending`) and the expert rendering options are only exercised in
a real Home Assistant.

The dial never changes its own setpoint properties. It fires `temperature-changed` and keeps
showing the user's value until its owner calls `changeSettled()` (or `cancelEditing()` if the
change failed); after that it shows whatever its properties say. The card sends the newest value as
a `climate.set_temperature` call `pending` seconds after the last event, and calls
`changeSettled()` once the call has returned and Home Assistant has reported the entity again. The
demo plays Home Assistant's part by writing the value back to the dial and calling
`changeSettled()` at once, so anything else that hosts a bare `<thermostat-dial>` needs to do the
same.

It drives two independent layers: the **Home Assistant theme** (light/dark, which sets
the page background and the CSS variables the card reads) and the **card skin**
(which sets how the dial draws itself). The card can also have a theme of its own,
but that needs a real Home Assistant to hand out the themes.

A second page, `http://localhost:4000/theme-preview.html`, renders the card in
every skin under a simulated Home Assistant dashboard, with a light/dark switch.
Use it to check a skin against both modes. Add `?skin=<name>` to see one skin
on its own, and `&mode=dark` to start in dark mode.

## Skin Files

Each skin is a JSON file in `src/skins/`, discovered automatically at build
time. A file is a flat map of tokens, where the token name is the CSS variable
without the leading `--`:

```json
{
  "dial-off-fill": "#555",
  "dial-text-color": "#fff"
}
```

A file may add a `modes` object with `light` and `dark` sub-maps. Those
override the flat tokens for that mode, which is how a skin follows the
Home Assistant theme:

```json
{
  "dial-text-color": "var(--primary-text-color, #212121)",
  "modes": {
    "light": { "dial-idle-fill": "var(--secondary-background-color, #e5e5e5)" },
    "dark": { "dial-idle-fill": "var(--secondary-background-color, #282828)" }
  }
}
```

A skin **with** `modes` follows the Home Assistant light/dark mode. A skin
**without** keeps the same colors everywhere.

Two keys are flags rather than colors, so they never become CSS variables:

| Flag | What it does |
|------|--------------|
| `colored-ticks` | The active arc takes the HVAC state color instead of the skin's neutral |
| `state-text` | The center temperature takes the HVAC state color |

Both accept `"true"` and can sit in the flat map or in a `modes` block, so a
skin can use one in light and not in dark.

The mode comes from `hass.themes.darkMode`, which is the effective mode — it
already accounts for the theme the user picked in their profile and for a
theme's own light/dark variants. `src/card/card.ts` passes it to the dial as
`dark_mode`. When it is missing (a standalone demo, or a frontend too old to
report it) the dial falls back to `prefers-color-scheme`.

The CSS defaults in `src/dial/styles.ts` are the `dark` skin. Keep them in sync
with `src/skins/dark.json` — a fixed skin must not pick up the surrounding
Home Assistant theme by accident.

### Where the state color goes

The state colors are the ones the card has always used: `#e36304` for heating,
`#007af1` for cooling, `#a68b00` for drying. Do not tint them. A tinted disc
reads as softer, but it changes the character of the card, and the state color
is what the whole design is built around.

Where the color lands does depend on the mode:

- **Dark dashboard** — the disc is filled with the state color and the text
  stays light on top of it. The classic look.
- **Light dashboard** — the disc keeps its neutral surface and the center
  temperature takes the state color instead. A big saturated disc is heavy on
  a light card, and the number is what the eye goes to anyway.

That split is what the `state-text` flag in a skin file controls. It is a
per-mode flag, so a skin can do one thing in light and another in dark. The
flag is off unless a skin asks for it, and the `dark` and `light` skins leave
it off, so they keep their solid disc.

### Card Themes

The card can ask Home Assistant for a theme of its own with the `theme:` option.
`src/ha-theme.ts` does that: it looks the theme up in `hass.themes.themes`,
resolves the variables for the current mode, and sets them on the card element.
Being on the card, they win over the theme of the dashboard and cascade into the
shadow DOM.

Home Assistant applies the theme of a card inside every built-in card, so a
custom card never got one. The card does it itself instead, the way the
frontend does it:

- The variables of the theme are set as they are, with the `--` in front of
  their name.
- The variables of the mode the dashboard is in are used: the plain ones of the
  theme, plus `modes.light` or `modes.dark`.
- The `rgb` form of a hex color is set next to it (`--rgb-primary-color`), the
  way the frontend writes it, so `rgba(var(--rgb-primary-color), 0.5)` works.
- A variable the theme does not define keeps the value the dashboard gives it.
- Removing the option, or naming a theme that does not exist, takes the
  variables off again. A theme that does not exist is reported in the console,
  once.

The mode is the one of the dashboard (`hass.themes.darkMode`), the same one the
skins use. Home Assistant resolves the mode per theme only for the theme of
the whole dashboard, where a light-only theme turns the dashboard light; the
theme of a card follows the dashboard. Keep it that way — a card that switched
modes on its own would no longer match the dashboard it sits on.

The card does not apply the palette Home Assistant derives from a primary color,
and it does not apply the color the user picked in **Profile → Theme**. Both
need the color machinery of the frontend, and the card does not use those
variables.

A theme changes the colors the dial reads, not the design: the state colors
(orange, blue, yellow) stay the card's own, and a fixed skin (`dark`, `light`)
keeps every color it hardcodes.

## Project Structure

```
src/
├── card/
│   └── card.ts          # Main card element, HA integration
├── dial/
│   ├── dial.ts          # Dial component (SVG rendering, interaction)
│   ├── dial-arc.ts      # Ring/arc rendering
│   ├── dial-interaction.ts  # Edit mode controller (timer, adjustments)
│   ├── dial-ticks.ts    # Tick mark rendering
│   ├── styles.ts        # CSS styles
│   ├── svg-utils.ts     # Math utilities (rotation, clamping, etc.)
│   └── temperature-format.ts  # How a temperature is rounded for display
├── localize/
│   ├── index.ts         # Translation lookup
│   └── languages/       # One JSON file per language
├── skins/
│   ├── index.ts         # Skin loading and token resolution
│   └── *.json           # One file per skin
├── const.ts             # Constants and defaults
├── ha-theme.ts          # Applying a Home Assistant theme to the card
├── ha-types.ts          # Home Assistant type definitions
├── thermostat-dark-card.ts  # Entry point (registers card)
└── types.ts             # TypeScript interfaces
```

## Scripts

| Command | Description |
|---------|-------------|
| `npm run build` | Production build to `dist/` |
| `npm run dev` | Build with file watching |
| `npm run preview` | Serve `dist/` on port 4000 |
| `npm test` | Run the tests once |
| `npm run test:watch` | Run the tests on every change |
| `npm run typecheck` | Type check without emitting (`tsc --noEmit`) |
| `npm run lint` | Biome lint check |
| `npm run lint:fix` | Fix what the linter found |
| `npm run check` | Biome check (lint + format + organize imports) |
| `npm run check:fix` | Fix what the check found |
| `npm run format` | Format the sources |
| `npm run clean` | Remove `dist/` |
| `npm run start:hass` | Run HA dev container |

## Tests

Tests sit next to the code they cover as `*.test.ts` and run with [Vitest](https://vitest.dev/)
in a [happy-dom](https://github.com/capricorn86/happy-dom) document. They mount the real
`thermostat-dark-card` and `thermostat-dial` elements, so they exercise the Lit lifecycle,
shadow DOM and the events between the dial and the card. Home Assistant is a plain object with
a mocked `callService`.

happy-dom has no layout, so anything that depends on rendered sizes (the ring drag, touch target
scaling) needs its geometry stubbed, and a visual check in a real browser is still worth doing.

## Local Home Assistant Sandbox

The `.hass_dev/` directory holds the configuration of a local Home Assistant instance
(`npm run start:hass`). Only `configuration.yaml` is tracked — everything else in `.hass_dev/` is
gitignored — so the sandbox is a starting point rather than a fixture.

What the tracked configuration gives you: two `generic_thermostat` entities ("Living Room" and
"Bedroom") and the template sensors they read. Those entities are single-target: for dual mode
(heat/cool) and presets, add your own custom component under
`.hass_dev/custom_components/`, or point the card at a real climate entity.

## Build Configuration

- **Vite** for bundling (single JS output)
- **TypeScript** with strict mode
- **Target**: ES2017 for broad browser support
- **Output**: `dist/thermostat-dark-card.js`

## Home Assistant compatibility

The card runs on Home Assistant 2024.1 and newer — that is what `hacs.json` declares as the minimum
required version.

`getGridOptions()` — the card's own size in the sections view — is only read by Home Assistant 2024.11
and newer. On older versions the frontend ignores the method and the card falls back to the masonry
sizing (`getCardSize()`). The card itself works on both.

## Release

Releases are automated with [release-please](https://github.com/googleapis/release-please-action) via
`.github/workflows/release.yml`. There is no version to tag:

1. Merge the feature PR. release-please opens a `chore(main): release X.Y.Z` PR.
   The release PR follows `main`: every merge updates its notes and its version, so more pull
   requests can be merged while it is open, and they all go out together when it is merged. Every
   merge bumps the version -- by at least a patch -- and is listed in the notes.
2. Approve the held workflow run on that PR — see
   [Release Process](CONTRIBUTING.md#release-process) in CONTRIBUTING.md for why and how.
3. Merge the release PR. The GitHub release is created and the built
   `dist/thermostat-dark-card.js` is attached as the asset.
