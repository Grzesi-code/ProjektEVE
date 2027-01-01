import { describe, expect, it } from 'vitest';
import { extractJson, parseRecognition } from '../src/domain/recognition';

describe('extractJson', () => {
  it('parses a plain JSON object', () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
  });

  it('extracts JSON embedded in prose and code fences', () => {
    expect(extractJson('Oto wynik:\n```json\n{"items":[{"name":"ryż","grams":200}]}\n```\nMam nadzieję, że pomaga.')).toEqual({
      items: [{ name: 'ryż', grams: 200 }],
    });
  });

  it('handles strings containing braces and escapes', () => {
    // The JSON string value contains a literal `}` and an escaped quote (`\"` in JSON).
    expect(extractJson('prefiks {"text":"zawiera } nawias i \\" cudzysłów","ok":true} sufiks')).toEqual({
      text: 'zawiera } nawias i " cudzysłów',
      ok: true,
    });
  });

  it('returns null for garbage', () => {
    expect(extractJson('nie ma tu żadnego json')).toBeNull();
    expect(extractJson('{"unclosed": [')).toBeNull();
  });
});

describe('parseRecognition', () => {
  it('parses the strict {items:[...]} contract', () => {
    const result = parseRecognition('{"items":[{"name":"Pierś z kurczaka","grams":150,"confidence":"high"},{"name":"Ryż jaśminowy","grams":200,"confidence":"medium"}]}');
    expect(result).toEqual({
      items: [
        { name: 'Pierś z kurczaka', grams: 150, confidence: 'high' },
        { name: 'Ryż jaśminowy', grams: 200, confidence: 'medium' },
      ],
    });
  });

  it('accepts a bare array and Polish key variants', () => {
    const result = parseRecognition('[{"nazwa":"Zupa pomidorowa","gramy":"250 g","pewność":"niska"}]');
    expect(result).toEqual({ items: [{ name: 'Zupa pomidorowa', grams: 250, confidence: 'low' }] });
  });

  it('accepts {potrawy:[...]} and {skladniki:[...]} shapes', () => {
    expect(parseRecognition('{"potrawy":[{"name":"Sałatka","grams":120}]}')?.items).toEqual([
      { name: 'Sałatka', grams: 120, confidence: 'medium' },
    ]);
    expect(parseRecognition('{"skladniki":[{"name":"Masło","grams":10}]}')?.items).toEqual([
      { name: 'Masło', grams: 10, confidence: 'medium' },
    ]);
  });

  it('parses comma decimals and strips units from grams', () => {
    expect(parseRecognition('{"items":[{"name":"Jajka","grams":"1,5 marg. (150 g)","confidence":"high"}]}')).toBeNull();
    expect(parseRecognition('{"items":[{"name":"Masło","grams":"15 g"}]}')?.items[0]?.grams).toBe(15);
    expect(parseRecognition('{"items":[{"name":"Oliwa","grams":"12,5"}]}')?.items[0]?.grams).toBe(13);
  });

  it('drops entries without a usable name or grams', () => {
    const result = parseRecognition('{"items":[{"grams":100},{"name":"","grams":100},{"name":"Woda","grams":0},{"name":"Chleb","grams":80}]}');
    expect(result?.items).toEqual([{ name: 'Chleb', grams: 80, confidence: 'medium' }]);
  });

  it('clamps absurd gram values', () => {
    const result = parseRecognition('{"items":[{"name":"Ser","grams":99999},{"name":"Sól","grams":20}]}');
    expect(result?.items).toEqual([
      { name: 'Ser', grams: 3000, confidence: 'medium' },
      { name: 'Sól', grams: 20, confidence: 'medium' },
    ]);
  });

  it('strips HTML noise from names', () => {
    expect(parseRecognition('{"items":[{"name":"<b>Pomidor</b> <em>świeży</em>","grams":120}]}')?.items[0]?.name).toBe('Pomidor świeży');
  });

  it('normalizes unknown confidence to medium and Polish synonyms', () => {
    expect(parseRecognition('{"items":[{"name":"X","grams":10,"confidence":"wysoka"}]}')?.items[0]?.confidence).toBe('high');
    expect(parseRecognition('{"items":[{"name":"X","grams":10,"confidence":"średnia"}]}')?.items[0]?.confidence).toBe('medium');
    expect(parseRecognition('{"items":[{"name":"X","grams":10,"confidence":"??? "}]}')?.items[0]?.confidence).toBe('medium');
  });

  it('returns null when nothing usable remains', () => {
    expect(parseRecognition('{"items":[]}')).toBeNull();
    expect(parseRecognition('zdjęcie pokazuje coś dziwnego')).toBeNull();
    expect(parseRecognition('')).toBeNull();
  });

  it('caps the number of items at 25', () => {
    const items = Array.from({ length: 40 }, (_, i) => `{"name":"Pozycja ${i}","grams":100}`);
    const result = parseRecognition(`{"items":[${items.join(',')}]}`);
    expect(result?.items).toHaveLength(25);
  });
});