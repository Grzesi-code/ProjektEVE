import { describe, expect, it } from 'vitest';
import { buildMapHtml, mapFlyToScript, mapUpdateScript, parseMapMessage } from '../src/mapHtml';
import type { SavedPlace } from '../src/places';

const place: SavedPlace = { id: 'p1', name: 'Kawiarnia', lat: 52.23, lon: 21.01, createdAt: 1, source: 'manual' };

describe('buildMapHtml', () => {
  it('embeds Leaflet, OSM tiles, initial places and monochrome styling', () => {
    const html = buildMapHtml([place], { center: { lat: 52.2297, lon: 21.0122 }, zoom: 13 });
    expect(html).toContain('leaflet@1.9.4/dist/leaflet.js');
    expect(html).toContain('tile.openstreetmap.org/{z}/{x}/{y}.png');
    expect(html).toContain('OpenStreetMap');
    expect(html).toContain('grayscale(1) invert(1)');
    expect(html).toContain('"id":"p1","lat":52.23,"lon":21.01');
    expect(html).toContain('"zoom":13');
    expect(html).toContain('ReactNativeWebView.postMessage');
    expect(html).toContain('window.eveUpdate');
    expect(html).toContain('window.eveFlyTo');
  });

  it('escapes script-breaking characters in names', () => {
    const evil: SavedPlace = { ...place, name: '</script><script>alert(1)</script>' };
    const html = buildMapHtml([evil], { center: { lat: 0, lon: 0 }, zoom: 2 });
    expect(html).not.toContain('</script><script>alert(1)');
  });
});

describe('map scripts', () => {
  it('builds update and fly-to scripts with safe JSON', () => {
    const script = mapUpdateScript({
      places: [place],
      selectedID: 'p1',
      selected: { lat: 1, lon: 2 },
      draft: null,
    });
    expect(script).toContain('window.eveUpdate && window.eveUpdate(');
    expect(script).toContain('"selectedID":"p1"');
    expect(script.endsWith('; true;')).toBe(true);
    expect(mapFlyToScript(52.2297, 21.0122, 15)).toBe('window.eveFlyTo && window.eveFlyTo(52.2297, 21.0122, 15); true;');
  });
});

describe('parseMapMessage', () => {
  it('parses valid messages and rejects malformed ones', () => {
    expect(parseMapMessage('{"type":"ready"}')).toEqual({ type: 'ready' });
    expect(parseMapMessage('{"type":"pin","id":"p1"}')).toEqual({ type: 'pin', id: 'p1' });
    expect(parseMapMessage('{"type":"tap","lat":52.2,"lng":21.0}')).toEqual({ type: 'tap', lat: 52.2, lon: 21.0 });
    expect(parseMapMessage('{"type":"tap","lat":200,"lng":0}')).toBeNull();
    expect(parseMapMessage('{"type":"tap","lat":"x","lng":0}')).toBeNull();
    expect(parseMapMessage('not json')).toBeNull();
    expect(parseMapMessage('[]')).toBeNull();
  });
});
