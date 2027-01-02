/**
 * EVE Fit manifest — the only part of the plugin the host imports eagerly
 * (settings screen, consent, tab registration). Pure data; no React Native.
 */
import type { PluginManifest } from '@eve/plugin-sdk';

export const EVE_FIT_MANIFEST: PluginManifest = {
  id: 'dev.eve.plugin.fit',
  name: 'EVE Fit',
  version: '0.4.0',
  minCoreVersion: '0.11.0',
  description:
    'Trener EVE (AI układa plan dnia: posiłki, trening, woda, przypomnienia), dziennik posiłków (ręcznie lub ze zdjęcia), plan żywieniowy z ankietą i listą zakupów, kalkulator BMI, BMR i TDEE z historią ważenia, bilans kalorii i makroskładników, plany treningowe z timerem przerw oraz osobny czat fitness. Wszystko zapisywane lokalnie na telefonie.',
  permissions: ['storage', 'notifications', 'camera', 'network', 'ai', 'chat', 'widget'],
  capabilities: ['tab', 'chat'],
  tab: { label: 'Fit' },
};

/** Polish labels for the permission preview in the install consent. */
export const EVE_FIT_PERMISSION_LABELS: Record<string, string> = {
  storage: 'Dane (posiłki, plany, historia) w prywatnym katalogu aplikacji EVE.',
  notifications: 'Lokalne przypomnienia o posiłkach i treningach (bezpusz, bez kont).',
  camera: 'Aparat i galeria — zdjęcie posiłku wysyłane do modelu raz, w celu rozpoznania.',
  network: 'Zapytania do bazy produktów Open Food Facts (tylko nazwa produktu, HTTPS).',
  ai: 'Wywołania lokalnego modelu: rozpoznawanie zdjęcia, plan trenera EVE, układanie planu posiłków i czat Fit.',
  chat: 'Rozmowa „Fit” w aplikacji (osobny prompt, wspólny silnik).',
  widget: 'Najbliższe posiłki i trening z planu trenera w widżecie EVE na ekranie głównym.',
};