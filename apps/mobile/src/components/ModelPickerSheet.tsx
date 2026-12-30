import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Check, RefreshCw } from 'lucide-react-native';
import {
  AppText,
  Card,
  CircleButton,
  colors,
  Sheet,
  space,
} from '@eve/ui';
import { filterModels, formatPrice, sortModels, type ModelInfo } from '@eve/core';
import { Field } from './Field';

export type ModelPickerSheetProps = {
  visible: boolean;
  onClose: () => void;
  models: ModelInfo[];
  /** provider ids for which the engine has a stored key */
  configuredProviders: Set<string>;
  selectedKey?: string;
  onSelect: (model: ModelInfo) => void;
  onRefresh?: () => void | Promise<void>;
  refreshing?: boolean;
  title?: string;
};

/** Bottom sheet for picking the default / current model. Shared by chat and settings. */
export function ModelPickerSheet({
  visible,
  onClose,
  models,
  configuredProviders,
  selectedKey,
  onSelect,
  onRefresh,
  refreshing,
  title = 'Model',
}: ModelPickerSheetProps) {
  const [query, setQuery] = useState('');
  const sorted = useMemo(() => sortModels(models, configuredProviders), [models, configuredProviders]);
  const filtered = useMemo(() => filterModels(sorted, undefined, query), [sorted, query]);
  const free = sorted.filter((m) => m.free).length;

  return (
    <Sheet visible={visible} onClose={onClose} title={title} subtitle={`${models.length} modeli · ${free} darmowych`} maxHeightRatio={0.86}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Field
          containerStyle={{ flex: 1 }}
          value={query}
          onChangeText={setQuery}
          placeholder="Szukaj modelu lub providera…"
          autoCapitalize="none"
          autoCorrect={false}
        />
        {onRefresh ? (
          <CircleButton icon={RefreshCw} accessibilityLabel="Odśwież listę modeli" size={44} onPress={() => void onRefresh()} disabled={refreshing} />
        ) : null}
      </View>

      {filtered.length === 0 ? (
        <Card style={{ marginTop: space.lg }}>
          <AppText variant="heading">{models.length === 0 ? 'Brak modeli' : 'Brak wyników'}</AppText>
          <AppText variant="callout" color={colors.textMuted} style={{ marginTop: space.sm }}>
            {models.length === 0
              ? 'Silnik nie zwrócił jeszcze listy modeli. Odśwież za chwilę albo dodaj klucz providera w Ustawieniach.'
              : 'Żaden model nie pasuje do wyszukiwania.'}
          </AppText>
        </Card>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(m) => m.key}
          style={{ marginTop: space.md }}
          contentContainerStyle={{ paddingBottom: space.md }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          ItemSeparatorComponent={() => <View style={styles.sep} />}
          renderItem={({ item }) => {
            const active = item.key === selectedKey;
            const price = formatPrice(item);
            return (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${item.name}, ${item.providerName}`}
                onPress={() => {
                  onSelect(item);
                  onClose();
                }}
                style={({ pressed }) => [styles.row, pressed ? { backgroundColor: colors.surface } : null]}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <AppText variant="body" weight="medium" numberOfLines={1}>
                    {item.name}
                  </AppText>
                  <AppText variant="mono" color={colors.textMuted} numberOfLines={1} style={{ fontSize: 12, lineHeight: 17, marginTop: 2 }}>
                    {item.providerName} · {price || item.id}
                    {item.contextLimit ? ` · ${Math.round(item.contextLimit / 1000)}k kontekstu` : ''}
                  </AppText>
                </View>
                {active ? (
                  <View style={styles.selected}>
                    <Check size={13} color={colors.white} strokeWidth={2.8} />
                  </View>
                ) : (
                  <View style={styles.radio} />
                )}
              </Pressable>
            );
          }}
        />
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12, paddingHorizontal: space.xs, minHeight: 58 },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.stroke },
  selected: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: colors.strokeStrong },
});
