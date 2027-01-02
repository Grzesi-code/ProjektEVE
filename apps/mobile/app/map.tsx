import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type Ref } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import * as Location from 'expo-location';
import { ArrowLeft, LocateFixed, MapPin, Trash2 } from 'lucide-react-native';
import { AppText, Card, Chip, CircleButton, colors, haptic, Pill, radius, space, SwipeBackView } from '@eve/ui';
import {
  buildMapHtml,
  formatCoords,
  mapFlyToScript,
  mapUpdateScript,
  parseMapMessage,
  type MapPoint,
  type SavedPlace,
} from '@eve/core';
import { useConfirm } from '@/components/ConfirmProvider';
import { Field } from '@/components/Field';
import { useApp } from '@/state/AppProvider';

// react-native-webview's Android typings clash with the generic default export under React 19
// types; the runtime component is the regular Android WebView that accepts `injectJavaScript` on refs.
const WebViewAny = WebView as unknown as ComponentType<Record<string, unknown> & { ref?: Ref<unknown> }>;

/** Where the map opens when there are no saved pins yet (Warsaw, Poland). */
const FALLBACK_CENTER: MapPoint = { lat: 52.2297, lon: 21.0122 };
const FALLBACK_ZOOM = 12;

type Draft = MapPoint & { fromPick: boolean };

export default function MapScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ pick?: string }>();
  const pick = (Array.isArray(params.pick) ? params.pick[0] : params.pick) === '1';

  const { places, savePlace, deletePlace, setPendingLocation, showNotice } = useApp();
  const confirm = useConfirm();

  // react-native-webview exposes `injectJavaScript` on the Android ref, typed as `unknown`.
  const webRef = useRef<unknown>(null);
  const inject = useCallback((script: string) => {
    const ref = webRef.current as { injectJavaScript?: (js: string) => void } | null;
    ref?.injectJavaScript?.(script);
  }, []);
  const [ready, setReady] = useState(false);
  const [selectedID, setSelectedID] = useState<string | null>(null);
  const [selected, setSelected] = useState<MapPoint | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [locating, setLocating] = useState(false);

  // The document is built once; later changes are pushed with injectJavaScript (no reload/flicker).
  const placesAtOpen = useRef<SavedPlace[]>(places);
  const initialHtml = useMemo(() => {
    const first = placesAtOpen.current[0];
    const center = first ? { lat: first.lat, lon: first.lon } : FALLBACK_CENTER;
    const zoom = first ? 15 : FALLBACK_ZOOM;
    return buildMapHtml(placesAtOpen.current, { center, zoom });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedPlace = useMemo(() => (selectedID ? places.find((p) => p.id === selectedID) : undefined), [places, selectedID]);

  const flyTo = useCallback(
    (lat: number, lon: number, zoom = 15) => {
      inject(mapFlyToScript(lat, lon, zoom));
    },
    [inject],
  );

  const pushMarkers = useCallback(() => {
    inject(
      mapUpdateScript({
        places,
        selectedID,
        selected,
        draft: draft ? { lat: draft.lat, lon: draft.lon } : null,
      }),
    );
  }, [draft, inject, places, selected, selectedID]);

  useEffect(() => {
    if (ready) pushMarkers();
  }, [ready, pushMarkers]);

  // A deleted pin can no longer stay selected.
  useEffect(() => {
    if (selectedID && !places.some((p) => p.id === selectedID)) setSelectedID(null);
  }, [places, selectedID]);

  const onMessage = useCallback(
    (event: WebViewMessageEvent) => {
      const msg = parseMapMessage(event.nativeEvent.data);
      if (!msg) return;
      if (msg.type === 'ready') {
        setReady(true);
        return;
      }
      if (msg.type === 'pin') {
        haptic('light');
        setDraft(null);
        setSelected(null);
        setSelectedID(msg.id);
        const place = places.find((p) => p.id === msg.id);
        if (place) flyTo(place.lat, place.lon, 15);
        return;
      }
      if (msg.type === 'tap') {
        haptic('light');
        setSelectedID(null);
        if (pick) {
          setDraft(null);
          setSelected({ lat: Number(msg.lat.toFixed(6)), lon: Number(msg.lon.toFixed(6)) });
        } else {
          setSelected(null);
          setName('');
          setNote('');
          setDraft({ lat: Number(msg.lat.toFixed(6)), lon: Number(msg.lon.toFixed(6)), fromPick: false });
        }
      }
    },
    [flyTo, pick, places],
  );

  const locateMe = useCallback(async () => {
    if (locating) return;
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        showNotice('Brak dostępu do lokalizacji. Włącz go w ustawieniach Androida.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const lat = Number(pos.coords.latitude.toFixed(6));
      const lon = Number(pos.coords.longitude.toFixed(6));
      flyTo(lat, lon, 16);
      setSelectedID(null);
      haptic('select');
      if (pick) {
        setDraft(null);
        setSelected({ lat, lon });
      } else {
        setSelected(null);
        setName('');
        setNote('');
        setDraft({ lat, lon, fromPick: false });
      }
    } catch {
      showNotice('Nie udało się ustalić lokalizacji. Spróbuj ponownie.');
    } finally {
      setLocating(false);
    }
  }, [flyTo, locating, pick, showNotice]);

  const closeCard = useCallback(() => {
    setDraft(null);
    setSelected(null);
    setSelectedID(null);
  }, []);

  const saveDraft = useCallback(() => {
    if (!draft) return;
    const saved = savePlace({
      name: name.trim() || 'Zapisane miejsce',
      note: note.trim() || undefined,
      lat: draft.lat,
      lon: draft.lon,
      source: draft.fromPick ? 'chat' : 'manual',
    });
    haptic('success');
    setDraft(null);
    setSelected(null);
    setSelectedID(saved.id);
    showNotice('Zapisano pin na mapie.');
  }, [draft, name, note, savePlace, showNotice]);

  const useInChat = useCallback(
    (point: MapPoint, label?: string) => {
      setPendingLocation({ lat: point.lat, lon: point.lon, ...(label ? { name: label } : {}) });
      haptic('success');
      if (router.canGoBack()) router.back();
      else router.replace('/');
    },
    [router, setPendingLocation],
  );

  const removeSelectedPin = useCallback(() => {
    if (!selectedID) return;
    const place = selectedPlace;
    confirm({
      title: 'Usunąć pin z mapy?',
      message: place ? `„${place.name}” zniknie z zapisanych miejsc na tym telefonie.` : 'Pin zniknie z zapisanych miejsc na tym telefonie.',
      confirmLabel: 'Usuń',
      destructive: true,
      onConfirm: () => {
        deletePlace(selectedID);
        setSelectedID(null);
        haptic('select');
        showNotice('Usunięto pin z mapy.');
      },
    });
  }, [confirm, deletePlace, selectedID, selectedPlace, showNotice]);

  const goBack = useCallback(() => {
    haptic('select');
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);

  return (
    <SwipeBackView style={[styles.root, { paddingTop: insets.top + 4 }]} onBack={goBack}>
      <View style={styles.header}>
        <CircleButton icon={ArrowLeft} accessibilityLabel="Wróć" variant="ghost" onPress={goBack} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText variant="heading" numberOfLines={1}>
            Mapa
          </AppText>
          <AppText variant="mono" color={colors.textMuted} numberOfLines={1} style={{ fontSize: 11, lineHeight: 15, letterSpacing: 0.5 }}>
            OpenStreetMap · {places.length} {places.length === 1 ? 'pin' : 'pinów'} lokalnie
          </AppText>
        </View>
        {pick ? <Chip label="Do rozmowy" color={colors.accentText} style={{ borderColor: colors.accent }} /> : null}
      </View>

      <View style={styles.mapCard}>
        <WebViewAny
          ref={webRef}
          source={{ html: initialHtml, baseUrl: 'https://eve.local' }}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          scrollEnabled={false}
          overScrollMode="never"
          bounces={false}
          setSupportMultipleWindows={false}
          mixedContentMode="never"
          onMessage={onMessage}
          style={styles.web}
          containerStyle={styles.web}
        />
        <View style={styles.mapHint} pointerEvents="none">
          <Chip label={pick ? 'Dotknij mapy lub pinu' : 'Dotknij mapy, aby dodać pin'} />
        </View>
        <View style={styles.locateWrap}>
          <CircleButton
            icon={LocateFixed}
            accessibilityLabel="Pokaż moją lokalizację"
            variant="default"
            size={46}
            iconSize={21}
            onPress={() => void locateMe()}
            disabled={locating}
            style={styles.locateBtn}
          />
        </View>
      </View>

      <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        {draft ? (
          <Card style={styles.card}>
            <View style={styles.cardHead}>
              <MapPin size={16} color={colors.accentText} strokeWidth={2} />
              <AppText variant="label" color={colors.textMuted} uppercase style={{ flex: 1 }}>
                Nowy pin
              </AppText>
              <AppText variant="mono" color={colors.textMuted} style={{ fontSize: 11, lineHeight: 15 }}>
                {formatCoords(draft.lat, draft.lon)}
              </AppText>
            </View>
            <Field
              containerStyle={{ marginTop: space.md }}
              shape="box"
              value={name}
              onChangeText={setName}
              placeholder="Nazwa miejsca"
              maxLength={80}
              returnKeyType="done"
              onSubmitEditing={saveDraft}
            />
            <Field
              containerStyle={{ marginTop: space.sm }}
              shape="box"
              value={note}
              onChangeText={setNote}
              placeholder="Notatka (opcjonalnie)"
              maxLength={400}
            />
            <View style={styles.btnRow}>
              <Pill icon={MapPin} label="Zapisz pin" selected onPress={saveDraft} />
              <Pill label="Anuluj" tone="outline" onPress={closeCard} />
            </View>
          </Card>
        ) : selectedPlace ? (
          <Card style={styles.card}>
            <View style={styles.cardHead}>
              <View style={styles.pinBadge}>
                <MapPin size={16} color={colors.accentText} strokeWidth={2.2} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <AppText variant="title" numberOfLines={1}>
                  {selectedPlace.name}
                </AppText>
                <AppText variant="mono" color={colors.textMuted} style={{ fontSize: 11, lineHeight: 16, marginTop: 2 }}>
                  {formatCoords(selectedPlace.lat, selectedPlace.lon)}
                </AppText>
              </View>
            </View>
            {selectedPlace.note ? (
              <AppText variant="callout" color={colors.textMuted} style={{ marginTop: space.sm }}>
                {selectedPlace.note}
              </AppText>
            ) : null}
            <View style={[styles.btnRow, { marginTop: space.md }]}>
              {pick ? (
                <Pill
                  icon={MapPin}
                  label="Użyj w rozmowie"
                  selected
                  onPress={() => useInChat({ lat: selectedPlace.lat, lon: selectedPlace.lon }, selectedPlace.name)}
                />
              ) : null}
              <Pill icon={Trash2} label="Usuń pin" tone="outline" size="sm" onPress={removeSelectedPin} />
              <Pill label="Zamknij" tone="outline" size="sm" onPress={closeCard} />
            </View>
          </Card>
        ) : selected ? (
          <Card style={styles.card}>
            <View style={styles.cardHead}>
              <MapPin size={16} color={colors.accentText} strokeWidth={2} />
              <AppText variant="label" color={colors.textMuted} uppercase style={{ flex: 1 }}>
                Wybrany punkt
              </AppText>
              <Pressable accessibilityRole="button" accessibilityLabel="Anuluj wybór" hitSlop={8} onPress={closeCard}>
                <AppText variant="mono" color={colors.textMuted} style={{ fontSize: 11, lineHeight: 15 }}>
                  ANULUJ
                </AppText>
              </Pressable>
            </View>
            <AppText variant="title" style={{ marginTop: space.sm }}>
              {formatCoords(selected.lat, selected.lon)}
            </AppText>
            <View style={[styles.btnRow, { marginTop: space.md }]}>
              {pick ? (
                <Pill icon={MapPin} label="Wyślij do rozmowy" selected onPress={() => useInChat(selected)} />
              ) : null}
              <Pill
                label="Zapisz jako pin"
                tone="outline"
                size="sm"
                onPress={() => {
                  setName('');
                  setNote('');
                  setDraft({ lat: selected.lat, lon: selected.lon, fromPick: pick });
                  setSelected(null);
                }}
              />
            </View>
          </Card>
        ) : (
          <View style={styles.hintCard}>
            <AppText variant="callout" color={colors.textMuted} style={{ flex: 1 }}>
              {pick
                ? 'Dotknij mapy albo zapisanej pinezki, aby wybrać miejsce, które trafi do rozmowy.'
                : 'Dotknij mapy, aby dodać pin. Zapisane miejsca zostają tylko na tym telefonie.'}
            </AppText>
          </View>
        )}
      </View>
    </SwipeBackView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 56, paddingHorizontal: space.md },
  mapCard: {
    flex: 1,
    marginHorizontal: space.md,
    marginTop: space.xs,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.stroke,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  web: { flex: 1, backgroundColor: '#000' },
  mapHint: { position: 'absolute', top: space.md, left: space.md },
  locateWrap: { position: 'absolute', right: space.md, bottom: space.lg },
  locateBtn: { shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  bottom: { paddingHorizontal: space.md, paddingTop: space.md },
  card: { padding: space.lg, borderRadius: radius.card, backgroundColor: colors.surface },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  pinBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accent,
  },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  hintCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.stroke,
  },
});
