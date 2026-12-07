import { CARD_VERSION } from './const';
import { localize } from './localize/index';
import './card/card';

/* eslint-disable no-console */
console.info(
  `%c THERMOSTAT-DARK-CARD %c v${CARD_VERSION} `,
  'color: white; background: #555; font-weight: 700;',
  'color: white; background: #e36304; font-weight: 700;',
);
/* eslint-enable no-console */

// Register in HA card picker
const customCards = (window as unknown as { customCards: unknown[] }).customCards ?? [];
(window as unknown as { customCards: unknown[] }).customCards = customCards;
customCards.push({
  type: 'thermostat-dark-card',
  name: localize('card_name'),
  description: localize('card_description'),
  preview: true,
  // Where the card's own documentation lives. Home Assistant shows this as a
  // link next to the card in the editor.
  documentationURL: 'https://github.com/ciotlosm/lovelace-thermostat-dark-card',
  /**
   * Offer the card when the user adds a climate entity.
   *
   * Home Assistant collects these suggestions and shows them next to its own
   * cards when an entity is added to a dashboard. Without this the card is only
   * findable by name in the card picker.
   *
   * The hook is ignored by Home Assistant versions before 2026.6.
   */
  getEntitySuggestion: (_hass: unknown, entityId: string) =>
    entityId.startsWith('climate.')
      ? { config: { type: 'thermostat-dark-card', entity: entityId } }
      : null,
});
