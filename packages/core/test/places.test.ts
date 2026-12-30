import { describe, expect, it } from 'vitest';
import {
  addPlace,
  formatCoords,
  locationPromptBlock,
  normalizePlaces,
  osmUrl,
  removePlace,
  updatePlace,
} from '../src/places';

describe('places', () => {
  it('normalizes stored data and drops invalid coordinates', () => {
    const places = normalizePlaces([
      { id: 'a', name: '  Kawiarnia  ', lat: 52.23, lon: 21.01, createdAt: 5, source: 'chat', sessionID: 's1' },
      { id: 'b', name: 'Złe', lat: 200, lon: 0 },
      { id: 'c', name: 'Brak', lat: 'x', lon: 0 },
      null,
      { id: 'a', name: 'Duplikat', lat: 1, lon: 1 },
    ]);
    expect(places).toHaveLength(1);
    expect(places[0]).toMatchObject({ id: 'a', name: 'Kawiarnia', lat: 52.23, lon: 21.01, source: 'chat', sessionID: 's1' });
    expect(normalizePlaces('nope')).toEqual([]);
  });

  it('adds, updates and removes pins', () => {
    const { places, place } = addPlace([], { name: '', lat: 50.06, lon: 19.94, note: '  warto wrócić ' }, 1000, () => 'abc');
    expect(place).toMatchObject({ id: 'place_rsabc', name: 'Zapisane miejsce', note: 'warto wrócić', source: 'manual' });
    expect(place.createdAt).toBe(1000);

    const renamed = updatePlace(places, place.id, { name: 'Kraków', note: '' });
    expect(renamed[0]).toMatchObject({ name: 'Kraków' });
    expect(renamed[0]!.note).toBeUndefined();

    expect(removePlace(renamed, place.id)).toEqual([]);
  });

  it('rejects out-of-range coordinates', () => {
    expect(() => addPlace([], { lat: 91, lon: 0 })).toThrow();
    expect(() => addPlace([], { lat: 0, lon: -181 })).toThrow();
  });

  it('formats coordinates, OSM links and the prompt location block', () => {
    expect(formatCoords(52.2297, 21.0122)).toBe('52.2297° N, 21.0122° E');
    expect(formatCoords(-33.8688, -70.6693)).toBe('33.8688° S, 70.6693° W');
    expect(osmUrl(52.2297, 21.0122)).toContain('mlat=52.229700&mlon=21.012200#map=16/52.229700/21.012200');
    const block = locationPromptBlock({ name: 'Warszawa', lat: 52.2297, lon: 21.0122 });
    expect(block).toContain('Warszawa');
    expect(block).toContain('52.2297° N');
    expect(block).toContain('openstreetmap.org');
    expect(locationPromptBlock({ lat: 0, lon: 0 })).not.toContain(': *');
  });
});
