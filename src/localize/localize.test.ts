import { describe, expect, it } from 'vitest';
import { localize } from './index';
import en from './languages/en.json';
import hu from './languages/hu.json';
import zhHans from './languages/zh-Hans.json';
import zhHant from './languages/zh-Hant.json';

describe('localize', () => {
  it('returns the English string for English', () => {
    expect(localize('editor_name', 'en')).toEqual('Name');
  });

  it('falls back to English for an unsupported language', () => {
    expect(localize('editor_name', 'xx')).toEqual('Name');
  });

  it('returns the key itself when no language has it', () => {
    expect(localize('editor_nothing', 'en')).toEqual('editor_nothing');
  });

  it('serves Hungarian', () => {
    expect(localize('editor_name', 'hu')).toEqual(hu.editor_name);
  });
});

describe('localize with the Chinese locales', () => {
  it.each(['zh-Hans', 'zh-CN', 'zh-SG', 'zh-MY'])('serves Simplified Chinese for %s', (locale) => {
    expect(localize('editor_name', locale)).toEqual(zhHans.editor_name);
  });

  it.each(['zh-Hant', 'zh-TW', 'zh-HK', 'zh-MO', 'zh'])(
    'serves Traditional Chinese for %s',
    (locale) => {
      expect(localize('editor_name', locale)).toEqual(zhHant.editor_name);
    },
  );

  it('keeps the two scripts apart', () => {
    expect(localize('card_name', 'zh-Hans')).not.toEqual(localize('card_name', 'zh-Hant'));
  });

  it('ignores the casing of the locale', () => {
    expect(localize('editor_name', 'ZH-TW')).toEqual(zhHant.editor_name);
    expect(localize('editor_name', 'zh-hans')).toEqual(zhHans.editor_name);
  });
});

describe('the translation files', () => {
  it('translates every English key in Hungarian', () => {
    expect(Object.keys(hu)).toEqual(Object.keys(en));
  });

  it('translates every English key in Chinese', () => {
    expect(Object.keys(zhHans)).toEqual(Object.keys(en));
    expect(Object.keys(zhHant)).toEqual(Object.keys(en));
  });
});
