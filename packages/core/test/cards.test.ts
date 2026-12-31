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

  it('keeps every stats tile (no caps) and skips malformed entries', () => {
    const items: Array<Record<string, unknown>> = Array.from({ length: 9 }, (_, i) => ({ label: `L${i}`, value: `V${i}` }));
    items[3] = { label: 'no value' }; // malformed: no value → skipped by the parser
    const card = parseEveCard(JSON.stringify({ type: 'stats', title: 'Kwartał', items }));
    expect(card?.type === 'stats' && card.items).toHaveLength(8);
  });

  it('does not truncate long texts or long lists anymore', () => {
    const long = 'zdanie '.repeat(200); // ~1200 chars
    const card = parseEveCard(JSON.stringify({ type: 'note', text: long }));
    expect(card?.type === 'note' && card.text.length).toBeGreaterThan(1000);
    const steps = parseEveCard(
      JSON.stringify({ type: 'steps', items: Array.from({ length: 20 }, (_, i) => ({ title: `Krok ${i}` })) }),
    );
    expect(steps?.type === 'steps' && steps.items).toHaveLength(20);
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

describe('parseEveCard — new types (v2 catalog)', () => {
  it('parses steps, timeline, table, checklist, progress, ranking, score and link', () => {
    expect(parseEveCard('{"type":"steps","items":[{"title":"Rozgrzej piekarnik","description":"180°C"}]}')).toMatchObject({
      type: 'steps',
      items: [{ title: 'Rozgrzej piekarnik' }],
    });
    expect(parseEveCard('{"type":"timeline","items":[{"time":"8:00","title":"Kawa","icon":"coffee"}]}')).toMatchObject({
      type: 'timeline',
      items: [{ time: '8:00', icon: 'coffee' }],
    });
    expect(parseEveCard('{"type":"table","headers":["Cecha","A","B"],"rows":[["Waga","1 kg","2 kg"]]}')).toMatchObject({
      type: 'table',
      headers: ['Cecha', 'A', 'B'],
    });
    expect(parseEveCard('{"type":"checklist","items":[{"text":"Mleko","checked":true}]}')).toMatchObject({
      type: 'checklist',
      items: [{ text: 'Mleko', checked: true }],
    });
    expect(parseEveCard('{"type":"progress","title":"Oszczędzanie","value":320,"target":500,"unit":"zł","deadline":"marzec"}')).toMatchObject({
      type: 'progress',
      value: 320,
      target: 500,
    });
    expect(parseEveCard('{"type":"ranking","items":[{"rank":1,"title":"Hotel X","value":"450 zł/noc"}]}')).toMatchObject({
      type: 'ranking',
      items: [{ rank: 1 }],
    });
    expect(parseEveCard('{"type":"score","home":"Legia","away":"Częstochowa","homeScore":2,"awayScore":1,"status":"LIVE","minute":67}')).toMatchObject({
      type: 'score',
      homeScore: 2,
      status: 'LIVE',
    });
    expect(parseEveCard('{"type":"reminder","title":"Odbiór paczki","at":"2027-01-01T18:00","note":"w punkcie na Ul. Długiej"}')).toMatchObject({
      type: 'reminder',
      title: 'Odbiór paczki',
      at: Date.parse('2027-01-01T18:00'),
    });
    expect(parseEveCard('{"type":"reminder","title":"X","at":1893456000}')).toMatchObject({ type: 'reminder', at: 1893456000000 }); // sekundy → ms
    expect(parseEveCard('{"type":"reminder","title":"bez terminu"}')).toBeNull();
    expect(parseEveCard('{"type":"link","url":"https://example.com/artykul","title":"Artykuł"}')).toMatchObject({
      type: 'link',
      url: 'https://example.com/artykul',
      domain: 'example.com',
    });
  });

  it('expands weather with hourly, daily, alerts and extra metrics', () => {
    const card = parseEveCard(
      '{"type":"weather","location":"Kraków","temp":3,"wind":"12 km/h","humidity":80,"pressure":1013,"sunrise":"07:40","sunset":"15:50","hourly":[{"time":"23:00","temp":3}],"daily":[{"day":"jutro","min":-1,"max":5}],"alerts":[{"title":"Obraz","severity":"żółte"}],"source":{"name":"IMGW","url":"https://imgw.pl"}}',
    );
    expect(card).toMatchObject({
      type: 'weather',
      wind: '12 km/h',
      humidity: 80,
      hourly: [{ time: '23:00', temp: 3 }],
      daily: [{ day: 'jutro' }],
      alerts: [{ title: 'Obraz' }],
      source: { name: 'IMGW', url: 'https://imgw.pl' },
    });
  });

  it('parses stats trend, sparkline and unit', () => {
    const card = parseEveCard('{"type":"stats","unit":"°C","sparkline":[1,2,3,4,5,6,7],"items":[{"label":"Dziś","value":"6","trend":"▲ 12%","tone":"ok"}]}');
    expect(card).toMatchObject({ type: 'stats', unit: '°C', sparkline: [1, 2, 3, 4, 5, 6, 7] });
    expect(card?.type === 'stats' && card.items[0]).toMatchObject({ trend: '▲ 12%', tone: 'ok' });
  });

  it('strips raw HTML from text fields', () => {
    const card = parseEveCard('{"type":"note","text":"<script>alert(1)</script>bezpieczny <b>tekst</b>"}');
    expect(card?.type === 'note' && card.text).toBe('bezpieczny tekst');
  });

  it('preserves line breaks in body fields (bullet lists stay on separate lines)', () => {
    const card = parseEveCard('{"type":"note","text":"Pakowanie:\\n• dokumenty\\n• ładowarka"}');
    expect(card?.type === 'note' && card.text).toBe('Pakowanie:\n• dokumenty\n• ładowarka');
    const weather = parseEveCard('{"type":"weather","location":"X","temp":1,"summary":"linia 1\\nlinia 2\\n\\nakapit"}');
    expect(weather?.type === 'weather' && weather.summary).toBe('linia 1\nlinia 2\n\nakapit');
    const steps = parseEveCard('{"type":"steps","items":[{"title":"Krok","description":"a\\nb"}]}');
    expect(steps?.type === 'steps' && steps.items[0]?.description).toBe('a\nb');
  });

  it('collapses spaces but keeps labels single-line', () => {
    const card = parseEveCard('{"type":"weather","location":"  Warszawa,   Polska ","temp":1,"condition":"słonecznie   dziś"}');
    expect(card).toMatchObject({ location: 'Warszawa, Polska', condition: 'słonecznie dziś' });
  });

  it('rejects non-https URLs and non-image thumbnails but keeps data:image', () => {
    expect(parseEveCard('{"type":"link","url":"http://example.com"}')).toBeNull();
    expect(parseEveCard('{"type":"link","url":"javascript:alert(1)"}')).toBeNull();
    expect(parseEveCard('{"type":"note","text":"ok","checklist":[{"text":"a","checked":false}]}')).toMatchObject({ type: 'note' });
    const file = parseEveCard('{"type":"file","name":"x.pdf","thumbnail":"data:image/png;base64,AAA"}');
    expect(file?.type === 'file' && file.thumbnail).toBe('data:image/png;base64,AAA');
    const evil = parseEveCard('{"type":"file","name":"x.pdf","thumbnail":"file:///etc/passwd"}');
    expect(evil?.type === 'file' && evil.thumbnail).toBeUndefined();
  });

  it('parses actions (open https-only, copy, navigate) and drops the rest', () => {
    const card = parseEveCard(
      '{"type":"note","text":"t","actions":[{"type":"open","label":"Otwórz","url":"https://eve.example"},{"type":"open","label":"Złe","url":"http://zle.pl"},{"type":"copy","label":"Kopiuj","text":"42"},{"type":"navigate","label":"Nawiguj","lat":52.2,"lon":21.0},{"type":"hack"}]}',
    );
    expect(card?.type === 'note' && card.actions).toEqual([
      { type: 'open', label: 'Otwórz', url: 'https://eve.example' },
      { type: 'copy', label: 'Kopiuj', text: '42' },
      { type: 'navigate', label: 'Nawiguj', lat: 52.2, lon: 21.0 },
    ]);
  });

  it('degrades a broken card to its fallback text instead of failing', () => {
    const card = parseEveCard('{"type":"score","home":"brak","fallback":"Mecz Legia — Częstochowa jeszcze się nie rozpoczął."}');
    expect(card).toMatchObject({ type: 'note', text: 'Mecz Legia — Częstochowa jeszcze się nie rozpoczął.', badge: 'EVE' });
    // unknown type with fallback → note; without fallback → null (code-block fallback upstream)
    expect(parseEveCard('{"type":"kryptowaluty","fallback":"Kurs BCH: 3200 USD"}')).toMatchObject({ type: 'note', text: 'Kurs BCH: 3200 USD' });
    expect(parseEveCard('{"type":"kryptowaluty"}')).toBeNull();
  });
});

describe('cards prompt in AGENTS.md', () => {
  it('teaches the model the card catalog', () => {
    const prompt = renderCardsPrompt();
    expect(prompt).toContain('```eve-card');
    expect(prompt).toContain('"type":"weather"');
    for (const type of ['`weather`', '`file`', '`location`', '`stats`', '`note`', '`steps`', '`timeline`', '`table`', '`checklist`', '`progress`', '`link`', '`ranking`', '`score`', '`reminder`']) {
      expect(prompt).toContain(type);
    }
    // no content limits anywhere in the instructions anymore
    expect(prompt).not.toContain('Twarde limity');
    expect(prompt).not.toMatch(/maks \d/);
    const agents = renderAgentsMd(DEFAULT_MEMORY);
    expect(agents).toContain('## Karty wizualne (eve-card)');
    expect(agents.indexOf('## Karty wizualne')).toBeLessThan(agents.indexOf('## Pamięć'));
  });
});