import { describe, expect, it } from 'vitest';
import { EVE_CARD_FENCE, parseEveCard, renderCardsPrompt } from '../src/cards';
import { DEFAULT_MEMORY, renderAgentsMd } from '../src/memory';

describe('parseEveCard', () => {
  it('parses a weather card with all fields', () => {
    const card = parseEveCard(
      '{"type":"weather","location":"Warszawa, Polska","temp":6,"condition":"Umiarkowane zachmurzenie","icon":"cloudy","feelsLike":5,"min":4,"max":7,"precip":25,"updated":"30 grudnia, godz. 22:20","summary":"Jesienna aura."}',
    );
    expect(card).toMatchObject({ type: 'weather', location: 'Warszawa, Polska', temp: 6, precip: 25 });
  });

  it('normalizes icon aliases and numeric strings', () => {
    const card = parseEveCard('{"type":"weather","city":"Kraków","temperature":"7,5","icon":"Storm","feels_like":4}');
    expect(card).toMatchObject({ type: 'weather', location: 'Kraków', temp: 7.5, icon: 'thunder', feelsLike: 4 });
  });

  it('drops out-of-range coordinates instead of failing the whole card', () => {
    const card = parseEveCard('{"type":"location","name":"Berlin","lat":999,"lon":21.01}');
    expect(card).toMatchObject({ type: 'location', name: 'Berlin', lon: 21.01 });
    expect((card as { lat?: number }).lat).toBeUndefined();
  });

  it('caps stats tiles at six and skips malformed entries', () => {
    const items: Array<Record<string, unknown>> = Array.from({ length: 9 }, (_, i) => ({ label: `L${i}`, value: `V${i}` }));
    items[3] = { label: 'no value' }; // malformed: no value → skipped by the parser
    const card = parseEveCard(JSON.stringify({ type: 'stats', title: 'Kwartał', items }));
    expect(card?.type === 'stats' && card.items).toHaveLength(6);
  });

  it('accepts note as an escape-hatch card', () => {
    expect(parseEveCard('{"type":"note","title":"Pamiętaj","text":"Odbiór w piątek.","badge":"Przypomnienie"}')).toMatchObject({
      type: 'note',
      text: 'Odbiór w piątek.',
    });
  });

  it('returns null for bad JSON, unknown types and missing required fields', () => {
    expect(parseEveCard('nie json')).toBeNull();
    expect(parseEveCard('{"type":"weather","temp":6}')).toBeNull(); // brak lokalizacji
    expect(parseEveCard('{"type":"kryptowaluty","x":1}')).toBeNull();
    expect(parseEveCard('[1,2,3]')).toBeNull();
    expect(parseEveCard('{"type":"stats","items":[]}')).toBeNull();
  });

  it('uses the fence name the renderer expects', () => {
    expect(EVE_CARD_FENCE).toBe('eve-card');
  });
});

describe('cards prompt in AGENTS.md', () => {
  it('teaches the model the card catalog', () => {
    const prompt = renderCardsPrompt();
    expect(prompt).toContain('```eve-card');
    expect(prompt).toContain('"type":"weather"');
    expect(prompt).toContain('"type":"stats"');
    const agents = renderAgentsMd(DEFAULT_MEMORY);
    expect(agents).toContain('## Karty wizualne (eve-card)');
    expect(agents.indexOf('## Karty wizualne')).toBeLessThan(agents.indexOf('## Pamięć'));
  });
});