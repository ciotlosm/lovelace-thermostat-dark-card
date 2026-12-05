import { describe, expect, it, vi } from 'vitest';
import { applyCardTheme, themeVariables } from './ha-theme';
import type { HomeAssistant } from './ha-types';

const NORD: HomeAssistant['themes'] = {
  darkMode: false,
  theme: 'default',
  themes: {
    Nord: {
      'primary-color': '#5e81ac',
      'primary-text-color': '#d8dee9',
      'card-background-color': '#2e3440',
    },
    'Light only': {
      'primary-text-color': '#212121',
    },
    'Light mode only': {
      'primary-text-color': '#111111',
      modes: {
        light: { 'primary-text-color': '#222222' },
      },
    },
    'Both modes': {
      'primary-text-color': '#111111',
      modes: {
        light: { 'primary-text-color': '#222222' },
        dark: { 'primary-text-color': '#eeeeee' },
      },
    },
  },
};

function element(): HTMLElement {
  return document.createElement('div');
}

describe('themeVariables', () => {
  it('takes the variables of the theme', () => {
    const vars = themeVariables(NORD.themes!.Nord, false);
    expect(vars['primary-text-color']).toBe('#d8dee9');
  });

  it('leaves out the modes, which are not a variable', () => {
    const vars = themeVariables(NORD.themes!['Both modes'], false);
    expect(vars).not.toHaveProperty('modes');
  });

  it('takes the variables of the mode the dashboard is in', () => {
    expect(themeVariables(NORD.themes!['Both modes'], false)['primary-text-color']).toBe('#222222');
    expect(themeVariables(NORD.themes!['Both modes'], true)['primary-text-color']).toBe('#eeeeee');
  });

  it('keeps the variables of the theme when it has no mode', () => {
    const vars = themeVariables(NORD.themes!['Light only'], true);
    expect(vars['primary-text-color']).toBe('#212121');
  });

  it('does not apply the light mode of a theme on a dark dashboard', () => {
    // Home Assistant applies the mode of the dashboard to the theme of a
    // card, and does not resolve the mode of the theme itself.
    expect(themeVariables(NORD.themes!['Light mode only'], true)['primary-text-color']).toBe(
      '#111111',
    );
    expect(themeVariables(NORD.themes!['Light mode only'], false)['primary-text-color']).toBe(
      '#222222',
    );
  });
});

describe('applyCardTheme', () => {
  it('sets the variables of the theme on the card', () => {
    const card = element();
    applyCardTheme(card, NORD, 'Nord');
    expect(card.style.getPropertyValue('--primary-text-color')).toBe('#d8dee9');
    expect(card.style.getPropertyValue('--card-background-color')).toBe('#2e3440');
  });

  it('sets the rgb form of a color, the way the frontend writes it', () => {
    const card = element();
    applyCardTheme(card, NORD, 'Nord');
    expect(card.style.getPropertyValue('--rgb-primary-color')).toBe('94,129,172');
  });

  it('sets the variables of the mode the dashboard is in', () => {
    const card = element();
    applyCardTheme(card, { ...NORD, darkMode: true }, 'Both modes');
    expect(card.style.getPropertyValue('--primary-text-color')).toBe('#eeeeee');
  });

  it('leaves the variables the theme does not define to the dashboard', () => {
    const card = element();
    applyCardTheme(card, NORD, 'Nord');
    expect(card.style.getPropertyValue('--secondary-text-color')).toBe('');
  });

  it('takes the variables off again when the theme is removed', () => {
    const card = element();
    applyCardTheme(card, NORD, 'Nord');
    applyCardTheme(card, NORD, undefined);
    expect(card.style.getPropertyValue('--primary-text-color')).toBe('');
    expect(card.style.getPropertyValue('--rgb-primary-color')).toBe('');
  });

  it('takes the variables of the old theme off when the theme changes', () => {
    const card = element();
    applyCardTheme(card, NORD, 'Nord');
    applyCardTheme(card, NORD, 'Light only');
    expect(card.style.getPropertyValue('--card-background-color')).toBe('');
    expect(card.style.getPropertyValue('--primary-text-color')).toBe('#212121');
  });

  it('leaves the card alone when there is no theme', () => {
    const card = element();
    card.style.setProperty('--primary-text-color', '#123456');
    applyCardTheme(card, NORD, undefined);
    expect(card.style.getPropertyValue('--primary-text-color')).toBe('#123456');
  });

  it('reports a theme that does not exist and leaves the card alone', () => {
    const card = element();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    applyCardTheme(card, NORD, 'No such theme');
    expect(warn).toHaveBeenCalled();
    expect(card.style.getPropertyValue('--primary-text-color')).toBe('');
    warn.mockRestore();
  });

  it('does nothing when nothing changed', () => {
    const card = element();
    applyCardTheme(card, NORD, 'Nord');
    const setProperty = vi.spyOn(card.style, 'setProperty');
    applyCardTheme(card, NORD, 'Nord');
    expect(setProperty).not.toHaveBeenCalled();
    setProperty.mockRestore();
  });

  it('applies a theme that changed', () => {
    const card = element();
    applyCardTheme(card, NORD, 'Nord');
    const changed: HomeAssistant['themes'] = {
      ...NORD,
      themes: { ...NORD.themes, Nord: { 'primary-text-color': '#ffffff' } },
    };
    applyCardTheme(card, changed, 'Nord');
    expect(card.style.getPropertyValue('--primary-text-color')).toBe('#ffffff');
  });
});
