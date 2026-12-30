import type { SavedPlace } from './places';

/** A point shown on the EVE map: a saved pin, the currently selected point, or a new-pin draft. */
export type MapPoint = { lat: number; lon: number };

export type MapInit = {
  center: MapPoint;
  zoom: number;
};

export type MapUpdate = {
  places: SavedPlace[];
  /** highlighted saved pin id */
  selectedID?: string | null;
  /** unsaved point chosen in "pick a location" mode */
  selected?: MapPoint | null;
  /** point of a new pin being named */
  draft?: MapPoint | null;
};

/** JSON that is safe to embed inside an inline `<script>` block. */
function safeJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

const LEAFLET_CSS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
const LEAFLET_JS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

/** Free-form JSON message posted from the map WebView back to the app. */
export function parseMapMessage(raw: string): { type: 'tap'; lat: number; lon: number } | { type: 'pin'; id: string } | { type: 'ready' } | null {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.type === 'ready') return { type: 'ready' };
    if (parsed.type === 'pin' && typeof parsed.id === 'string') return { type: 'pin', id: parsed.id };
    if (parsed.type === 'tap') {
      const lat = Number(parsed.lat);
      // Leaflet posts `lng`; also accept `lon` for symmetry with the rest of the codebase.
      const lon = Number(parsed.lng ?? parsed.lon);
      if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
        return { type: 'tap', lat, lon };
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Builds the self-contained Leaflet + OpenStreetMap document shown in the EVE map WebView.
 * The map is styled monochrome (Nothing OS look): inverted grayscale OSM tiles, white pins,
 * Nothing red for the selected point. No API key and no EVE server involved.
 *
 * Messages posted to React Native: `{type:'ready'}`, `{type:'tap',lat,lon}`, `{type:'pin',id}`.
 * JS API callable from the app: `window.eveUpdate(payload)`, `window.eveFlyTo(lat, lon, zoom)`.
 */
export function buildMapHtml(places: SavedPlace[], init: MapInit): string {
  const data = safeJson({
    places: places.map((p) => ({ id: p.id, lat: p.lat, lon: p.lon })),
    center: init.center,
    zoom: init.zoom,
  });
  return `<!DOCTYPE html>
<html lang="pl">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<link rel="stylesheet" href="${LEAFLET_CSS}" />
<style>
  html, body { height: 100%; margin: 0; padding: 0; background: #000; overflow: hidden; }
  #map { position: absolute; inset: 0; background: #0b0b0c; }
  .leaflet-container { background: #0b0b0c; font-family: sans-serif; }
  .leaflet-tile-pane { filter: grayscale(1) invert(1) contrast(0.9) brightness(0.92); }
  .leaflet-control-attribution {
    background: rgba(0,0,0,0.62) !important;
    color: #6b6b73 !important;
    font: 10px/14px monospace !important;
    padding: 1px 6px !important;
    border-top-left-radius: 8px;
  }
  .leaflet-control-attribution a { color: #a1a1aa !important; }
  .leaflet-marker-icon { background: transparent; border: 0; }
  .pin {
    width: 22px; height: 22px; border-radius: 50%;
    background: #0b0b0c; border: 2px solid #ffffff;
    box-shadow: 0 0 0 2px rgba(0,0,0,0.55), 0 4px 10px rgba(0,0,0,0.65);
    display: flex; align-items: center; justify-content: center;
    box-sizing: border-box;
  }
  .pin span { width: 6px; height: 6px; border-radius: 50%; background: #ffffff; }
  .pin.sel { border-color: #D71921; background: #D71921; width: 28px; height: 28px; }
  .pin.sel span { background: #ffffff; width: 8px; height: 8px; }
  .pin.tmp { border-color: #D71921; background: #0b0b0c; }
  .pin.tmp span { background: #D71921; }
  #veil {
    position: absolute; inset: 0; z-index: 900; display: flex; align-items: center; justify-content: center;
    background: #000; color: #a1a1aa; font: 13px/20px monospace; letter-spacing: 1px; text-transform: uppercase;
    text-align: center; padding: 24px; transition: opacity 0.25s ease;
  }
  #veil.hide { opacity: 0; pointer-events: none; }
  #veil.gone { display: none; }
</style>
</head>
<body>
<div id="map"></div>
<div id="veil">Ładuję mapę…</div>
<script src="${LEAFLET_JS}"></script>
<script>
(function () {
  var INIT = ${data};
  function post(msg) {
    try { window.ReactNativeWebView.postMessage(JSON.stringify(msg)); } catch (e) {}
  }
  var veil = document.getElementById('veil');
  if (typeof L === 'undefined') {
    veil.textContent = 'Nie udało się wczytać mapy. Sprawdź połączenie z internetem.';
    return;
  }
  var map = L.map('map', { zoomControl: false, attributionControl: true, minZoom: 3, maxZoom: 19, tap: false })
    .setView([INIT.center.lat, INIT.center.lon], INIT.zoom);
  L.tileLayer('${OSM_TILES}', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(map);

  var layer = L.layerGroup().addTo(map);
  function pinIcon(kind) {
    var size = kind === 'sel' ? 28 : 22;
    return L.divIcon({
      className: '',
      html: '<div class="pin ' + kind + '"><span></span></div>',
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2]
    });
  }
  window.eveUpdate = function (payload) {
    layer.clearLayers();
    var places = (payload && payload.places) || [];
    var selectedID = payload && payload.selectedID;
    for (var i = 0; i < places.length; i++) {
      (function (p) {
        var isSel = p.id === selectedID;
        var m = L.marker([p.lat, p.lon], { icon: pinIcon(isSel ? 'sel' : 'pin'), keyboard: false, riseOnHover: true });
        m.on('click', function (e) {
          if (e && e.originalEvent) { L.DomEvent.stopPropagation(e); }
          post({ type: 'pin', id: p.id });
        });
        m.addTo(layer);
      })(places[i]);
    }
    if (payload && payload.selected) {
      L.marker([payload.selected.lat, payload.selected.lon], { icon: pinIcon('sel'), keyboard: false }).addTo(layer);
    }
    if (payload && payload.draft) {
      L.marker([payload.draft.lat, payload.draft.lon], { icon: pinIcon('tmp'), keyboard: false }).addTo(layer);
    }
  };
  window.eveFlyTo = function (lat, lon, zoom) {
    map.setView([lat, lon], Math.round(zoom || 15), { animate: true });
  };
  map.on('click', function (e) {
    post({ type: 'tap', lat: e.latlng.lat, lng: e.latlng.lng });
  });
  window.eveUpdate({ places: INIT.places, selectedID: null, selected: null, draft: null });
  veil.className = 'hide';
  setTimeout(function () { veil.className = 'gone'; }, 350);
  post({ type: 'ready' });
})();
</script>
</body>
</html>`;
}

/** `injectJavaScript` payload that refreshes all markers without reloading the WebView. */
export function mapUpdateScript(update: MapUpdate): string {
  return `window.eveUpdate && window.eveUpdate(${safeJson(update)}); true;`;
}

/** `injectJavaScript` payload that moves the map camera to a point. */
export function mapFlyToScript(lat: number, lon: number, zoom = 15): string {
  return `window.eveFlyTo && window.eveFlyTo(${Number(lat)}, ${Number(lon)}, ${Number(zoom)}); true;`;
}
