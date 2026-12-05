import type { HassTheme, HomeAssistant, ThemeVars } from './ha-types';

/**
 * The variables of a theme for the mode the dashboard is in.
 *
 * A theme holds the variables that are the same in every mode, plus the ones
 * that differ per mode. The mode that applies is the one of the dashboard.
 *
 * This is what Home Assistant does with the theme of a card: it applies the
 * mode of the dashboard and does not resolve the mode of the theme itself. A
 * theme that has only a light mode on a dark dashboard therefore keeps its
 * plain variables, not its light ones. Home Assistant resolves the mode per
 * theme only for the theme of the whole dashboard, where a light-only theme
 * turns the dashboard light.
 */
export function themeVariables(theme: HassTheme, darkMode: boolean): ThemeVars {
  const mode = darkMode ? theme.modes?.dark : theme.modes?.light;
  const vars: ThemeVars = {};
  for (const [key, value] of Object.entries(theme)) {
    // The modes are variables of their own kind, not a variable.
    if (key === 'modes') continue;
    if (typeof value === 'string') vars[key] = value;
  }
  return { ...vars, ...mode };
}

/** What a card has set on itself for its theme. */
interface CardTheme {
  /** The CSS variables the card has set itself. */
  keys: string[];
  /** The theme the variables were made from. */
  name?: string;
  /** The dark mode the variables were made for. */
  darkMode?: boolean;
  /** The theme data the variables were made from. */
  themes?: HomeAssistant['themes'];
}

/** What every card has applied to itself, so it can take it back off. */
const applied = new WeakMap<HTMLElement, CardTheme>();

/** The themes that were already reported as missing, to keep the console quiet. */
const reported = new Set<string>();

/**
 * Apply a theme to a card.
 *
 * Home Assistant applies the theme of the dashboard to the page. A card can
 * ask for a theme of its own: the card then sets the variables of that theme
 * on itself, and they win over the ones of the dashboard.
 *
 * Only the variables of the theme are set. A variable the theme does not
 * define keeps the value the dashboard gives it.
 *
 * Calling this again with the same theme does nothing, so it is safe to call
 * it on every update of the card.
 */
export function applyCardTheme(
  element: HTMLElement,
  themes: HomeAssistant['themes'],
  name: string | undefined,
): void {
  const darkMode = themes?.darkMode ?? false;
  const current = applied.get(element);
  if (
    current &&
    current.name === name &&
    current.darkMode === darkMode &&
    current.themes === themes
  ) {
    return;
  }

  const theme = name ? themes?.themes?.[name] : undefined;
  if (!theme) {
    if (name && !reported.has(name)) {
      reported.add(name);
      console.warn(`thermostat-dark-card: there is no theme named "${name}"`);
    }
    for (const key of current?.keys ?? []) {
      element.style.removeProperty(key);
    }
    applied.delete(element);
    return;
  }

  const vars = themeVariables(theme, darkMode);
  const keys: string[] = [];
  for (const [key, value] of Object.entries(vars)) {
    element.style.setProperty(`--${key}`, value);
    keys.push(`--${key}`);
    const rgb = hexToRgb(value);
    if (rgb) {
      element.style.setProperty(`--rgb-${key}`, rgb);
      keys.push(`--rgb-${key}`);
    }
  }
  // Take off the variables of the previous theme that this one does not set.
  for (const key of current?.keys ?? []) {
    if (!keys.includes(key)) element.style.removeProperty(key);
  }

  applied.set(element, { keys, name, darkMode, themes });
}

/**
 * The `r, g, b` form of a hex color, the way the frontend writes it next to
 * the color itself: `rgba(var(--rgb-primary-color), 0.5)`.
 */
function hexToRgb(value: string): string | undefined {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
  if (!match) return undefined;
  let hex = match[1];
  if (hex.length === 3) {
    hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
  }
  return [0, 2, 4].map((start) => parseInt(hex.slice(start, start + 2), 16)).join(',');
}
