/**
 * Meal editor: manual entry and the correction screen after photo recognition.
 *
 * Every item shows where its numbers come from (product database vs manual
 * per-100 g values vs no data) and the uncertainty range from the recognition
 * confidence. The model never supplies kcal — only names and grams.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Check, Plus, Search, Sparkles, Trash2, X } from 'lucide-react-native';
import {
  AppText,
  BackButton,
  Card,
  Header,
  Pill,
  Screen,
  Sheet,
  colors,
  haptic,
  radius,
  space,
} from '@eve/ui';
import type { PluginHost } from '@eve/plugin-sdk';
import { itemMacros, itemPer100, kcalRange, mealMacros, roundMacros } from '../domain/nutrition';
import { lookupProduct, loadProductCache, type ProductLookupResult, findFallbackProduct } from '../data/openfoodfacts';
import type { FitConfidence, FitMacros, FoodProduct, MealItem, RecognitionOption } from '../domain/types';
import { ConfidenceChip, SourceChip, formatKcal } from './bits';
import type { CachedProduct, FitDb } from '../data/database';

/** Recognition metadata shown by the meal configurator. */
export type MealDraftRecognition = {
  dish?: string;
  confidence?: FitConfidence;
  question?: string;
  options?: RecognitionOption[];
};

/** Editable meal state shared between the editor and the host screen. */
export type MealDraft = {
  id?: string;
  /** Client-side key used to update the draft while the photo is still being analyzed. */
  clientId?: string;
  day: string;
  /** Original creation time (kept when editing an existing meal). */
  createdAt?: number;
  title: string;
  items: MealItem[];
  /** True when the items came from photo recognition (configurator screen). */
  recognized: boolean;
  /** True while the vision model is still analyzing the photo. */
  recognizing?: boolean;
  /** MIME type of the in-memory photo (for the preview). */
  photoMime?: string;
  /** AI suggestion, certainty, clarifying question and three options for the configurator. */
  recognition?: MealDraftRecognition;
  /** In-memory photo awaiting the keep/discard decision (recognition flow). */
  photoBase64?: string;
  /** Already-kept photo URI (editing an existing meal). */
  photoUri?: string;
};

type ItemState = MealItem & {
  /** Product search running for this item. */
  searching?: boolean;
  /** Last lookup outcome label for the source chip. */
  lookupSource?: ProductLookupResult['source'];
  /** Other names suggested by the model (configurator only). */
  alternatives?: string[];
  /** Set when a recognized/suggested name needs an automatic product lookup. */
  needsLookup?: boolean;
};

let itemSeq = 0;
function newItem(name = '', grams = 0): ItemState {
  itemSeq += 1;
  return {
    id: `item-${Date.now().toString(36)}-${itemSeq}`,
    name,
    grams,
    confidence: 'medium',
    product: null,
    manualPer100: null,
  };
}

function toMealItem(state: ItemState): MealItem {
  return {
    id: state.id,
    name: state.name,
    grams: state.grams,
    confidence: state.confidence,
    product: state.product ?? null,
    manualPer100: state.manualPer100 ?? null,
  };
}

function newItemId(prefix = 'item'): string {
  itemSeq += 1;
  return `${prefix}-${Date.now().toString(36)}-${itemSeq}`;
}

export function MealEditor({
  host,
  db,
  day,
  draft,
  onCancel,
  onSave,
  onDelete,
}: {
  host: PluginHost;
  db: FitDb;
  day: string;
  draft: MealDraft;
  onCancel: () => void;
  onSave: (draft: MealDraft, keepPhoto: boolean) => void;
  onDelete?: () => void;
}) {
  const [title, setTitle] = useState(draft.title);
  const [items, setItems] = useState<ItemState[]>(() => draft.items.map((item) => ({ ...item })));
  const [recognized, setRecognized] = useState(draft.recognized && !draft.recognizing);
  const [recognizing, setRecognizing] = useState(Boolean(draft.recognizing));
  const [aiQuestion, setAiQuestion] = useState<string | null>(draft.recognition?.question ?? null);
  const [aiConfidence, setAiConfidence] = useState<FitConfidence | null>(draft.recognition?.confidence ?? null);
  const [options, setOptions] = useState<RecognitionOption[]>(draft.recognition?.options ?? []);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [keepPhoto, setKeepPhoto] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<FoodProduct[]>([]);
  const [searching, setSearching] = useState(false);
  /** Item the product search was opened from (null = "first item without product"). */
  const [searchTargetId, setSearchTargetId] = useState<string | null>(null);
  const [manualFor, setManualFor] = useState<string | null>(null);
  const [manualDraft, setManualDraft] = useState<FitMacros>({ kcal: 0, protein: 0, fat: 0, carbs: 0 });
  const cacheRef = useRef<Map<string, CachedProduct> | null>(null);
  const photoPreviewRef = useRef(draft.photoBase64);

  // Load the product cache once per editor session.
  useEffect(() => {
    let cancelled = false;
    void loadProductCache(db).then((cache) => {
      if (!cancelled) cacheRef.current = cache;
    });
    return () => {
      cancelled = true;
    };
  }, [db]);

  /** Runs the product lookup for one item (cache → network within budget → fallback). */
  const runLookup = useCallback(
    async (item: ItemState) => {
      const name = item.name.trim();
      if (name.length === 0 || item.product) return;
      setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, searching: true } : it)));
      try {
        const cache = cacheRef.current ?? (await loadProductCache(db));
        cacheRef.current = cache;
        const result = await lookupProduct(db, name, day, Date.now(), cache);

        // If network search failed but we have candidates, let user pick
        // If no candidates at all, try local fallback
        let product = result.product;
        if (!product && result.candidates.length === 0 && result.source !== 'budget') {
          const fallback = findFallbackProduct(name);
          if (fallback) product = fallback;
        }

        setItems((prev) =>
          prev.map((it) =>
            it.id === item.id
              ? {
                  ...it,
                  searching: false,
                  product: product ?? it.product,
                  lookupSource: product ? (result.source === 'cache' ? 'cache' : product.source === 'local' ? 'local' : 'network') : result.source,
                }
              : it,
          ),
        );
        if (result.source === 'budget') {
          host.showNotice('Limit zapytań do bazy produktów na dziś wyczerpany — wpisz wartości ręcznie.');
        }
      } catch {
        setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, searching: false } : it)));
      }
    },
    [day, db, host],
  );

  // The photo is analyzed asynchronously while the configurator is already open;
  // sync the local state once the host replaces the draft with the AI result.
  const recognitionKey = draft.clientId ?? draft.id ?? 'editor';
  useEffect(() => {
    if (!draft.recognizing && draft.recognized) {
      setRecognizing(false);
      setRecognized(true);
      setTitle(draft.title);
      setItems(draft.items.map((item) => ({ ...item, needsLookup: true })));
      setAiQuestion(draft.recognition?.question ?? null);
      setAiConfidence(draft.recognition?.confidence ?? null);
      const nextOptions = draft.recognition?.options ?? [];
      setOptions(nextOptions);
      setSelectedOption(nextOptions.length > 0 ? 0 : null);
    } else if (!draft.recognizing && draft.recognizing !== undefined) {
      setRecognizing(false);
    }
    // Only react to the host swapping the recognition result for this draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recognitionKey, draft.recognizing]);

  // Auto-lookup for recognized/suggested items once (manual typing never triggers it).
  useEffect(() => {
    if (recognizing) return;
    for (const item of items) {
      if (item.needsLookup && !item.product && !item.searching && item.name.trim().length > 0) {
        updateItem(item.id, { needsLookup: false });
        void runLookup(item);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, recognizing, runLookup]);

  const totals = useMemo(() => mealMacros({ id: 'draft', day, createdAt: 0, items: items.map(toMealItem) }), [day, items]);
  const rounded = roundMacros(totals);
  const range = totals.kcal > 0 ? kcalRange(totals.kcal, items.some((i) => i.confidence === 'low') ? 'low' : items.some((i) => i.confidence === 'medium') ? 'medium' : 'high') : null;

  const updateItem = useCallback((id: string, patch: Partial<ItemState>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }, []);

  /** Applies one of the AI meal options (name + ingredient list) to the configurator. */
  const applyOption = useCallback((index: number) => {
    const option = options[index];
    if (!option) return;
    haptic('select');
    setSelectedOption(index);
    setTitle(option.name);
    setItems(
      option.items.map((item, itemIndex) => ({
        id: newItemId(`opt-${index}-${itemIndex}`),
        name: item.name,
        grams: item.grams,
        confidence: item.confidence,
        product: null,
        manualPer100: null,
        alternatives: item.alternatives,
        needsLookup: true,
      })),
    );
  }, [options]);

  /** Confirms or corrects an uncertain ingredient from the AI suggestions. */
  const applyItemName = useCallback(
    (item: ItemState, name: string) => {
      haptic('select');
      updateItem(item.id, {
        name,
        confidence: 'high',
        product: null,
        manualPer100: null,
        lookupSource: undefined,
        alternatives: undefined,
        needsLookup: true,
      });
    },
    [updateItem],
  );

  const removeItem = useCallback((id: string) => {
    haptic('light');
    setItems((prev) => prev.filter((it) => it.id !== id));
  }, []);

  const addItem = useCallback(() => {
    haptic('select');
    setItems((prev) => [...prev, newItem()]);
  }, []);

  const openManual = useCallback((item: ItemState) => {
    setManualFor(item.id);
    setManualDraft(item.manualPer100 ?? { kcal: 0, protein: 0, fat: 0, carbs: 0 });
  }, []);

  const saveManual = useCallback(() => {
    if (!manualFor) return;
    const clean: FitMacros = {
      kcal: Math.max(0, manualDraft.kcal),
      protein: Math.max(0, manualDraft.protein),
      fat: Math.max(0, manualDraft.fat),
      carbs: Math.max(0, manualDraft.carbs),
    };
    setItems((prev) => prev.map((it) => (it.id === manualFor ? { ...it, manualPer100: clean, product: null } : it)));
    setManualFor(null);
  }, [manualDraft, manualFor]);

  const runProductSearch = useCallback(async () => {
    const query = searchQuery.trim();
    if (query.length === 0) return;
    setSearching(true);
    setSearchResults([]);
    try {
      const cache = cacheRef.current ?? (await loadProductCache(db));
      cacheRef.current = cache;
      const result = await lookupProduct(db, query, day, Date.now(), cache);

      let results = result.candidates;

      // If no results from network, add fallback products
      if (results.length === 0 && result.source !== 'budget') {
        const fallback = findFallbackProduct(query);
        if (fallback) results = [fallback];
      }

      setSearchResults(results);

      if (results.length === 0) {
        if (result.source === 'budget') {
          host.showNotice('Limit zapytań na dziś wyczerpany.');
        } else if (result.source === 'none') {
          host.showNotice('Błąd połączenia — spróbuj ponownie lub wpisz wartości ręcznie.');
        } else {
          host.showNotice('Nie znaleziono — spróbuj inaczej nazwać lub wpisz ręcznie.');
        }
      }
    } catch {
      host.showNotice('Wyszukiwanie produktów nie powiodło się.');
    } finally {
      setSearching(false);
    }
  }, [day, db, host, searchQuery]);

  const applyProduct = useCallback(
    (itemID: string, product: FoodProduct) => {
      haptic('select');
      updateItem(itemID, { product, manualPer100: null, lookupSource: 'network' });
      setSearchOpen(false);
      setSearchQuery('');
      setSearchResults([]);
      setSearchTargetId(null);
    },
    [updateItem],
  );

  const handleSave = useCallback(() => {
    if (recognizing) return;
    const cleaned = items
      .filter((it) => it.name.trim().length > 0 && it.grams > 0)
      .map(toMealItem);
    onSave({ ...draft, title, items: cleaned }, keepPhoto && Boolean(photoPreviewRef.current));
  }, [draft, items, keepPhoto, onSave, recognizing, title]);

  const validItems = items.filter((it) => it.name.trim().length > 0 && it.grams > 0);

  return (
    <Screen bottomInset tabBarInset>
      <Header
        title={recognizing || recognized ? 'Konfigurator posiłku' : draft.id ? 'Edytuj posiłek' : 'Nowy posiłek'}
        subtitle={
          recognizing
            ? 'AI analizuje zdjęcie…'
            : recognized
              ? 'sprawdź sugestię AI i dopasuj posiłek'
              : undefined
        }
        left={<BackButton onPress={onCancel} />}
        right={
          onDelete ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Usuń posiłek"
              hitSlop={8}
              onPress={() => {
                haptic('warn');
                onDelete();
              }}
              style={styles.deleteBtn}
            >
              <Trash2 size={19} color={colors.accentText} strokeWidth={1.9} />
            </Pressable>
          ) : null
        }
      />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {recognizing ? (
          <Card style={styles.aiCard}>
            <View style={styles.busyRow}>
              <PhotoPreview draft={draft} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={styles.busyHead}>
                  <ActivityIndicator color={colors.accentText} />
                  <AppText variant="heading">Analizuję zdjęcie…</AppText>
                </View>
                <AppText variant="caption" color={colors.textMuted} style={{ marginTop: 4 }}>
                  AI sprawdza, co jest na zdjęciu. Za chwilę zobaczysz sugestię dania i trzy opcje do wyboru.
                </AppText>
              </View>
            </View>
          </Card>
        ) : null}

        {recognized ? (
          <Card style={styles.aiCard}>
            <View style={styles.aiHead}>
              <View style={styles.aiIcon}>
                <Sparkles size={18} color={colors.accentText} strokeWidth={1.9} />
              </View>
              <PhotoPreview draft={draft} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <AppText variant="label" color={colors.textFaint} uppercase>
                  Sugestia AI
                </AppText>
                <AppText variant="heading" style={{ marginTop: 2 }}>
                  {draft.recognition?.dish || title || 'Posiłek ze zdjęcia'}
                </AppText>
                <View style={styles.confidenceRow}>
                  {aiConfidence ? <ConfidenceChip confidence={aiConfidence} /> : null}
                  <AppText variant="caption" color={colors.textMuted} style={{ flex: 1 }}>
                    {aiConfidence === 'high'
                      ? 'AI jest pewne rozpoznania'
                      : 'AI nie ma pewności — sprawdź pytanie i składniki poniżej'}
                  </AppText>
                </View>
              </View>
            </View>
            {aiConfidence !== 'high' || aiQuestion ? (
              <View style={styles.questionBox}>
                <AppText variant="label" color={colors.accentText} uppercase>
                  AI dopyta
                </AppText>
                <AppText variant="callout" style={{ marginTop: 3 }}>
                  {aiQuestion ?? 'Czy składniki i gramatury się zgadzają? Popraw je poniżej, jeśli coś się nie zgadza.'}
                </AppText>
              </View>
            ) : null}
          </Card>
        ) : null}

        {recognized && options.length > 0 ? (
          <View style={styles.optionsBlock}>
            <AppText variant="label" color={colors.textFaint} uppercase>
              Co to może być? Wybierz opcję ({options.length})
            </AppText>
            <AppText variant="caption" color={colors.textMuted} style={{ marginTop: 3, marginBottom: space.sm }}>
              AI proponuje {options.length === 3 ? '3 wersje' : `${options.length} wersje`} dania. Wybierz właściwą —
              nazwa i składniki uzupełnią się same, a Ty możesz je jeszcze poprawić.
            </AppText>
            {options.map((option, index) => {
              const selected = selectedOption === index;
              return (
                <Pressable
                  key={`${option.name}-${index}`}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`Opcja ${index + 1}: ${option.name}`}
                  onPress={() => applyOption(index)}
                  style={({ pressed }) => [
                    styles.optionCard,
                    selected ? styles.optionCardOn : null,
                    pressed ? { opacity: 0.85 } : null,
                  ]}
                >
                  <View style={[styles.optionRadio, selected ? styles.optionRadioOn : null]}>
                    {selected ? <Check size={14} color={colors.white} strokeWidth={2.5} /> : null}
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <AppText variant="caption" color={colors.textFaint} uppercase>
                      Opcja {index + 1}
                    </AppText>
                    <AppText variant="callout" weight="medium" style={{ marginTop: 1 }}>
                      {option.name}
                    </AppText>
                    <AppText variant="caption" color={colors.textMuted} numberOfLines={2} style={{ marginTop: 2 }}>
                      {option.items.map((item) => `${item.name} ${Math.round(item.grams)} g`).join(' · ')}
                    </AppText>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {!recognizing ? (
          <Card padded={false} style={styles.titleCard}>
            <View style={styles.titleInputRow}>
              <AppText variant="caption" color={colors.textFaint} uppercase style={styles.titleHint}>
                Nazwa posiłku
              </AppText>
            <TextInputLike value={title} onChange={setTitle} placeholder="np. Obiad, przekąka…" />
            </View>
          </Card>
        ) : null}

        {!recognizing && items.length === 0 ? (
          <Card style={styles.emptyCard}>
            <AppText variant="callout" color={colors.textMuted} center>
              Brak składników. Dodaj pierwszy albo wyszukaj produktu w bazie.
            </AppText>
          </Card>
        ) : null}

        {items.map((item) => {
          const macros = roundMacros(itemMacros(item));
          const per100 = itemPer100(item);
          const hasNumbers = per100 !== null;
          const itemRange = hasNumbers && macros.kcal > 0 ? kcalRange(macros.kcal, item.confidence) : null;
          return (
            <Card key={item.id} style={styles.itemCard}>
              <View style={styles.itemHead}>
                <View style={styles.itemNameWrap}>
                  <TextInputLike
                    value={item.name}
                    onChange={(name) =>
                      updateItem(item.id, {
                        name,
                        confidence: 'high',
                        product: null,
                        manualPer100: null,
                        alternatives: undefined,
                      })
                    }
                    placeholder="Składnik (np. pierś z kurczaka)"
                    autoFocus={item.name.length === 0}
                  />
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Usuń składnik ${item.name}`}
                  hitSlop={8}
                  onPress={() => removeItem(item.id)}
                  style={styles.itemDelete}
                >
                  <X size={17} color={colors.textMuted} strokeWidth={2} />
                </Pressable>
              </View>

              <View style={styles.gramsRow}>
                <AppText variant="caption" color={colors.textFaint} uppercase style={styles.gramsLabel}>
                  Gramatura
                </AppText>
                <View style={styles.gramsControls}>
                  <Pill label="−10" size="sm" onPress={() => updateItem(item.id, { grams: Math.max(0, item.grams - 10) })} />
                  <GramsInput value={item.grams} onChange={(grams) => updateItem(item.id, { grams })} />
                  <Pill label="+10" size="sm" onPress={() => updateItem(item.id, { grams: item.grams + 10 })} />
                  <Pill label="+50" size="sm" onPress={() => updateItem(item.id, { grams: item.grams + 50 })} />
                </View>
              </View>

              <View style={styles.itemMeta}>
                {item.searching ? (
                  <View style={styles.searchingRow}>
                    <ActivityIndicator size="small" color={colors.accentText} />
                    <AppText variant="mono" color={colors.textMuted} style={{ fontSize: 11, lineHeight: 15 }}>
                      szukam produktu…
                    </AppText>
                  </View>
                ) : (
                  <View style={styles.chipRow}>
                    {recognized ? <ConfidenceChip confidence={item.confidence} /> : null}
                    {item.product ? (
                      <SourceChip source={item.lookupSource === 'cache' ? 'cache' : item.product.source === 'openfoodfacts' ? 'openfoodfacts' : item.product.source} />
                    ) : item.manualPer100 ? (
                      <SourceChip source="manual" />
                    ) : (
                      <SourceChip source="none" />
                    )}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Szukaj produktu w bazie"
                      hitSlop={6}
                      onPress={() => {
                        haptic('select');
                        setSearchTargetId(item.id);
                        setSearchOpen(true);
                        setSearchQuery(item.name);
                      }}
                      style={styles.searchBtn}
                    >
                      <Search size={14} color={colors.textMuted} strokeWidth={2} />
                      <AppText variant="mono" color={colors.textMuted} style={{ fontSize: 11, lineHeight: 15 }}>
                        szukaj
                      </AppText>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Wpisz wartości ręcznie"
                      hitSlop={6}
                      onPress={() => openManual(item)}
                      style={styles.searchBtn}
                    >
                      <AppText variant="mono" color={colors.textMuted} style={{ fontSize: 11, lineHeight: 15 }}>
                        ręcznie
                      </AppText>
                    </Pressable>
                  </View>
                )}
              </View>

              {recognized && (item.confidence !== 'high' || (item.alternatives?.length ?? 0) > 0) ? (
                <View style={styles.clarifyBox}>
                  <AppText variant="label" color={colors.accentText} uppercase>
                    {item.confidence === 'high' ? 'AI sugeruje też inne nazwy' : 'AI nie ma pewności — czy to:'}
                  </AppText>
                  <View style={styles.suggestionRow}>
                    {[item.name, ...(item.alternatives ?? [])].map((candidate) => (
                      <Pill
                        key={candidate}
                        label={candidate}
                        size="sm"
                        selected={candidate.toLocaleLowerCase('pl-PL') === item.name.toLocaleLowerCase('pl-PL')}
                        onPress={() => applyItemName(item, candidate)}
                      />
                    ))}
                  </View>
                  <AppText variant="caption" color={colors.textMuted} style={{ marginTop: space.xs }}>
                    Wybierz właściwą nazwę albo wpisz ją ręcznie w polu powyżej.
                  </AppText>
                </View>
              ) : null}

              {item.product ? (
                <AppText variant="caption" color={colors.textFaint} style={styles.productLine} numberOfLines={2}>
                  {item.product.name}
                  {item.product.brand ? ` · ${item.product.brand}` : ''} — {Math.round(item.product.per100.kcal)} kcal/100 g
                </AppText>
              ) : null}

              {hasNumbers ? (
                <View style={styles.itemNumbers}>
                  <AppText variant="mono" color={colors.text} style={{ fontSize: 13, lineHeight: 17 }}>
                    {formatKcal(macros.kcal)}
                    {itemRange ? `  (${Math.round(itemRange.min)}–${Math.round(itemRange.max)} kcal)` : ''}
                  </AppText>
                  <AppText variant="mono" color={colors.textMuted} style={{ fontSize: 11, lineHeight: 15 }}>
                    B:{macros.protein} · T:{macros.fat} · W:{macros.carbs} g
                  </AppText>
                </View>
              ) : (
                <AppText variant="caption" color={colors.warn} style={styles.noData}>
                  Brak danych o produkcie — pozycja nie jest liczona. Wyszukaj produktu w bazie albo wpisz wartości ręcznie.
                </AppText>
              )}
            </Card>
          );
        })}

        {!recognizing ? (
          <View style={styles.addRow}>
            <Pill label="Dodaj składnik" icon={Plus} onPress={addItem} />
            {items.length > 0 && !recognized ? (
              <Pill label="Wyszukaj produkt" icon={Search} onPress={() => { setSearchTargetId(null); setSearchQuery(''); setSearchResults([]); setSearchOpen(true); }} />
            ) : null}
          </View>
        ) : null}

        {!recognizing && draft.photoBase64 ? (
          <Card style={styles.photoCard}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: keepPhoto }}
              accessibilityLabel="Zachowaj zdjęcie posiłku"
              onPress={() => {
                haptic('select');
                setKeepPhoto((prev) => !prev);
              }}
              style={styles.photoRow}
            >
              <View style={[styles.checkbox, keepPhoto ? styles.checkboxOn : null]}>
                {keepPhoto ? <AppText variant="label" color={colors.white} style={{ fontSize: 11, lineHeight: 14 }}>✓</AppText> : null}
              </View>
              <AppText variant="callout" color={colors.text} style={{ flex: 1 }}>
                Zachowaj zdjęcie w dzienniku
              </AppText>
            </Pressable>
            <AppText variant="caption" color={colors.textFaint} style={{ marginTop: space.sm }}>
              Bez zaznaczenia zdjęcie jest kasowane po rozpoznaniu — w pamięci pozostaje tylko do chwili zapisu.
            </AppText>
          </Card>
        ) : null}

        <Card style={[styles.totalsCard, recognizing ? { opacity: 0.5 } : null]}>
          <View style={styles.totalsHead}>
            <AppText variant="heading">Razem</AppText>
            <AppText variant="mono" color={colors.text} style={{ fontSize: 15, lineHeight: 20 }}>
              {formatKcal(rounded.kcal)}
            </AppText>
          </View>
          {range ? (
            <AppText variant="mono" color={colors.textFaint} style={{ marginTop: 2, fontSize: 11, lineHeight: 15 }}>
              zakres niepewności: {Math.round(range.min)}–{Math.round(range.max)} kcal
            </AppText>
          ) : null}
          <AppText variant="mono" color={colors.textMuted} style={{ marginTop: space.sm, fontSize: 12, lineHeight: 16 }}>
            B:{rounded.protein} g · T:{rounded.fat} g · W:{rounded.carbs} g
          </AppText>
          {validItems.length === 0 && items.length > 0 ? (
            <AppText variant="caption" color={colors.warn} style={{ marginTop: space.sm }}>
              Uzupełnij nazwy i gramatury składników, które mają zostać zapisane.
            </AppText>
          ) : null}
        </Card>
      </ScrollView>

      <View style={styles.footer}>
        <Pill label="Anuluj" onPress={onCancel} size="lg" style={styles.footerBtn} />
        <Pill
          label={recognizing ? 'Analizuję…' : 'Zapisz posiłek'}
          onPress={handleSave}
          size="lg"
          tone="accent"
          selected
          style={styles.footerBtn}
          disabled={recognizing || (validItems.length === 0 && items.length > 0)}
        />
      </View>

      {/* Manual per-100 g values */}
      <Sheet visible={manualFor !== null} onClose={() => setManualFor(null)} title="Wartości ręczne" subtitle="na 100 g produktu" scroll>
        <View style={styles.manualGrid}>
          {(
            [
              ['kcal', 'Kalorie (kcal)'],
              ['protein', 'Białko (g)'],
              ['fat', 'Tłuszcze (g)'],
              ['carbs', 'Węgle (g)'],
            ] as Array<[keyof FitMacros, string]>
          ).map(([key, label]) => (
            <View key={key} style={styles.manualField}>
              <AppText variant="caption" color={colors.textFaint} uppercase>
                {label}
              </AppText>
              <GramsInput
                value={manualDraft[key]}
                onChange={(value) => setManualDraft((prev) => ({ ...prev, [key]: value }))}
                integer={key === 'kcal'}
              />
            </View>
          ))}
        </View>
        <Pill label="Zapisz wartości" onPress={saveManual} tone="accent" selected fullWidth style={{ marginTop: space.md }} />
      </Sheet>

      {/* Product search */}
      <Sheet visible={searchOpen} onClose={() => setSearchOpen(false)} title="Baza produktów" subtitle="Open Food Facts" scroll>
        <View style={styles.searchRow}>
          <View style={styles.searchInput}>
            <TextInputLike value={searchQuery} onChange={setSearchQuery} placeholder="Szukaj produktu…" />
          </View>
          <Pill label="Szukaj" icon={Search} onPress={() => void runProductSearch()} disabled={searching || searchQuery.trim().length === 0} />
        </View>
        {searching ? (
          <View style={styles.searchBusy}>
            <ActivityIndicator color={colors.accentText} />
            <AppText variant="mono" color={colors.textMuted} style={{ marginTop: space.sm, fontSize: 11, lineHeight: 15 }}>
              szukam…
            </AppText>
          </View>
        ) : null}
        {searchResults.map((product) => {
          // The item the sheet was opened from wins; otherwise the first item
          // without a product takes the match.
          const target =
            items.find((it) => it.id === searchTargetId) ??
            items.find((it) => it.name.trim().length > 0 && !it.product);
          const isLocal = product.source === 'local';
          return (
            <Pressable
              key={product.id}
              accessibilityRole="button"
              accessibilityLabel={`Wybierz produkt ${product.name}`}
              onPress={() => {
                if (target) applyProduct(target.id, product);
                else host.showNotice('Najpierw dodaj składnik bez produktu.');
              }}
              style={({ pressed }) => [styles.resultRow, pressed ? { backgroundColor: colors.surfaceRaised } : null]}
            >
              <View style={{ flex: 1 }}>
                <AppText variant="callout" weight="medium" numberOfLines={1}>
                  {product.name}
                </AppText>
                <AppText variant="mono" color={colors.textMuted} numberOfLines={1} style={{ fontSize: 11, lineHeight: 15, marginTop: 2 }}>
                  {product.brand ? `${product.brand} · ` : ''}
                  {Math.round(product.per100.kcal)} kcal · B:{Math.round(product.per100.protein)} · T:{Math.round(product.per100.fat)} · W:{Math.round(product.per100.carbs)} /100 g
                  {isLocal ? ' · lokalnie' : ' · OFF'}
                </AppText>
              </View>
            </Pressable>
          );
        })}
        {searchResults.length === 0 && !searching && searchQuery.trim().length > 0 ? (
          <AppText variant="caption" color={colors.textMuted} style={{ marginTop: space.md }}>
            Nie znaleziono. Spróbuj inaczej nazwać, skróć frazę albo wpisz wartości ręcznie.
          </AppText>
        ) : null}
      </Sheet>
    </Screen>
  );
}

/* ------------------------------ photo preview ------------------------------ */

function PhotoPreview({ draft }: { draft: MealDraft }) {
  const uri = draft.photoBase64
    ? `data:${draft.photoMime ?? 'image/jpeg'};base64,${draft.photoBase64}`
    : draft.photoUri;
  if (!uri) return null;
  return (
    <Image
      source={{ uri }}
      style={styles.photoThumb}
      resizeMode="cover"
      accessibilityLabel="Zdjęcie posiłku"
    />
  );
}

/* ------------------------------- small inputs ------------------------------ */

function TextInputLike({ value, onChange, placeholder, autoFocus }: { value: string; onChange: (value: string) => void; placeholder?: string; autoFocus?: boolean }) {
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={colors.textFaint}
      selectionColor={colors.accent}
      cursorColor={colors.accent}
      autoFocus={autoFocus}
      autoCorrect={false}
      style={styles.textInput}
      accessibilityLabel={placeholder}
    />
  );
}

function GramsInput({ value, onChange, integer }: { value: number; onChange: (value: number) => void; integer?: boolean }) {
  return (
    <TextInput
      value={value === 0 ? '' : String(integer ? Math.round(value) : value)}
      onChangeText={(text) => {
        const cleaned = text.replace(',', '.').replace(/[^0-9.]/g, '');
        const parsed = Number.parseFloat(cleaned);
        onChange(Number.isFinite(parsed) ? Math.max(0, parsed) : 0);
      }}
      keyboardType="decimal-pad"
      placeholder="0"
      placeholderTextColor={colors.textFaint}
      selectionColor={colors.accent}
      cursorColor={colors.accent}
      style={[styles.gramsInput, integer ? null : styles.gramsInputSmall]}
      accessibilityLabel="Wartość liczbowa"
    />
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: space.lg },
  aiCard: { marginBottom: space.md },
  aiHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  aiIcon: {
    width: 34,
    height: 34,
    borderRadius: radius.chip,
    borderWidth: 1,
    borderColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  busyRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  busyHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  photoThumb: { width: 68, height: 68, borderRadius: radius.cardSmall, backgroundColor: colors.surfaceRaised },
  confidenceRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm, flexWrap: 'wrap' },
  questionBox: {
    marginTop: space.md,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: radius.cardSmall,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    backgroundColor: colors.surfaceRaised,
  },
  optionsBlock: { marginBottom: space.md },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
    borderRadius: radius.cardSmall,
    borderWidth: 1,
    borderColor: colors.stroke,
    backgroundColor: colors.surface,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    marginBottom: space.sm,
  },
  optionCardOn: { borderColor: colors.accent, backgroundColor: colors.surfaceRaised },
  optionRadio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: colors.strokeStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  optionRadioOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  clarifyBox: {
    marginTop: space.sm,
    borderRadius: radius.cardSmall,
    borderWidth: 1,
    borderColor: colors.stroke,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  suggestionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.xs },
  titleCard: { marginBottom: space.md },
  titleInputRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  titleHint: { minWidth: 110 },
  emptyCard: { marginBottom: space.md, paddingVertical: space.xl },
  itemCard: { marginBottom: space.md },
  itemHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  itemNameWrap: { flex: 1 },
  itemDelete: { padding: 4 },
  gramsRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.md },
  gramsLabel: { minWidth: 78 },
  gramsControls: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  itemMeta: { marginTop: space.sm },
  chipRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  searchingRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  searchBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.chip, borderWidth: 1, borderColor: colors.stroke },
  productLine: { marginTop: space.sm },
  itemNumbers: { marginTop: space.sm, gap: 2 },
  noData: { marginTop: space.sm },
  addRow: { flexDirection: 'row', gap: space.sm, marginBottom: space.lg, flexWrap: 'wrap' },
  photoCard: { marginBottom: space.lg },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: colors.strokeStrong, alignItems: 'center', justifyContent: 'center' },
  checkboxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  totalsCard: { marginBottom: space.lg },
  totalsHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  footer: { flexDirection: 'row', gap: space.sm, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: colors.stroke },
  footerBtn: { flex: 1 },
  manualGrid: { gap: space.md },
  manualField: { gap: 4 },
  searchRow: { flexDirection: 'row', gap: space.sm, alignItems: 'center', marginBottom: space.md },
  searchInput: { flex: 1 },
  searchBusy: { paddingVertical: space.lg, alignItems: 'center' },
  resultRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.md, borderTopWidth: 1, borderTopColor: colors.stroke },
  deleteBtn: { padding: 6 },
  textInput: { flex: 1, color: colors.text, fontSize: 15, paddingVertical: 6, minWidth: 0 },
  gramsInput: { width: 72, borderWidth: 1, borderColor: colors.stroke, borderRadius: radius.chip, color: colors.text, fontSize: 15, paddingHorizontal: 10, paddingVertical: 7, backgroundColor: colors.surface },
  gramsInputSmall: { width: 60 },
});
