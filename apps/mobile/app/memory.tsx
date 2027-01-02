import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Brain, FileText, Pin, PinOff, Plus, Trash2 } from 'lucide-react-native';
import {
  AppText,
  BackButton,
  Card,
  CircleButton,
  colors,
  Divider,
  ListRow,
  Pill,
  radius,
  SectionLabel,
  Sheet,
  space,
  SwipeBackView,
  Toggle,
  useKeyboardHeight,
} from '@eve/ui';
import {
  profileHasContent,
  renderAgentsMd,
  renderMemoryMd,
  type MemoryProfile,
} from '@eve/core';
import { Field } from '@/components/Field';
import { useConfirm } from '@/components/ConfirmProvider';
import { useApp } from '@/state/AppProvider';

type MemoryFileName = 'AGENTS.md' | 'MEMORY.md';

function formatWhen(timestamp: number | undefined): string {
  if (!timestamp) return 'brak daty';
  try {
    return new Date(timestamp).toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export default function MemoryScreen() {
  const router = useRouter();
  const confirm = useConfirm();
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight();
  const {
    memory,
    updateMemoryProfile,
    updateMemorySettings,
    addMemoryFact,
    removeMemoryFact,
    toggleMemoryFactPin,
    clearMemoryFacts,
    clearMemoryProfile,
    clearSessionMemory,
    settings,
    showNotice,
  } = useApp();

  const [draft, setDraft] = useState<MemoryProfile>(memory.profile);
  const [factText, setFactText] = useState('');
  const [fileSheet, setFileSheet] = useState<MemoryFileName | null>(null);

  // Saved profile (trimmed) replaces the draft; edits made only in this screen never trigger this.
  useEffect(() => {
    setDraft(memory.profile);
  }, [memory.profile]);

  const dirty =
    draft.preferredName.trim() !== memory.profile.preferredName ||
    draft.aboutUser.trim() !== memory.profile.aboutUser ||
    draft.persona.trim() !== memory.profile.persona;

  const summaryEntries = useMemo(
    () =>
      Object.entries(memory.sessions)
        .filter(([, s]) => Boolean(s.summary?.trim()))
        .sort((a, b) => (b[1].updatedAt ?? 0) - (a[1].updatedAt ?? 0)),
    [memory.sessions],
  );

  const sessionLabel = useCallback(
    (id: string) => settings.localMeta[id]?.customTitle?.trim() || `Rozmowa ${id.length > 12 ? `${id.slice(0, 12)}…` : id}`,
    [settings.localMeta],
  );

  const saveProfile = () => {
    updateMemoryProfile({
      preferredName: draft.preferredName.trim(),
      aboutUser: draft.aboutUser.trim(),
      persona: draft.persona.trim(),
    });
    showNotice('Zapisano profil i personę EVE.');
  };

  const onAddFact = () => {
    const text = factText.trim();
    if (!text) return;
    addMemoryFact(text);
    setFactText('');
    showNotice('Dodano fakt do pamięci długotrwałej.');
  };

  const onClearProfile = () => {
    confirm({
      title: 'Wyczyścić profil i personę?',
      message: 'Imię, opis użytkownika i własna persona zostaną usunięte. Fakty i streszczenia zostaną.',
      confirmLabel: 'Wyczyść',
      destructive: true,
      onConfirm: () => {
        clearMemoryProfile();
        showNotice('Wyczyszczono profil i personę.');
      },
    });
  };

  const onClearFacts = () => {
    confirm({
      title: 'Wyczyścić wszystkie fakty?',
      message: 'Wszystkie zapamiętane fakty o użytkowniku zostaną trwale usunięte.',
      confirmLabel: 'Wyczyść',
      destructive: true,
      onConfirm: () => {
        clearMemoryFacts();
        showNotice('Wyczyszczono pamięć długotrwałą (fakty).');
      },
    });
  };

  const onClearSummary = (id: string) => {
    confirm({
      title: 'Usunąć streszczenie?',
      message: 'EVE zapomni streszczenie tej rozmowy. Historia czatu zostanie bez zmian.',
      confirmLabel: 'Usuń',
      destructive: true,
      onConfirm: () => {
        clearSessionMemory(id);
        showNotice('Usunięto streszczenie rozmowy.');
      },
    });
  };

  const onClearAllSummaries = () => {
    confirm({
      title: 'Usunąć wszystkie streszczenia?',
      message: 'Pamięć krótkotrwała wszystkich rozmów zostanie wyczyszczona. Same rozmowy zostaną.',
      confirmLabel: 'Usuń wszystko',
      destructive: true,
      onConfirm: () => {
        clearSessionMemory();
        showNotice('Wyczyszczono pamięć krótkotrwałą.');
      },
    });
  };

  const profileFilled = profileHasContent(memory.profile);

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/settings');
  }, [router]);

  return (
    <SwipeBackView style={[styles.root, { paddingTop: insets.top + space.sm }]} onBack={goBack}>
      <View style={styles.header}>
        <BackButton onPress={goBack} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText variant="display" style={{ letterSpacing: -0.5 }}>
            Pamięć
          </AppText>
          <AppText variant="mono" color={colors.textMuted} uppercase style={{ fontSize: 11, lineHeight: 15, letterSpacing: 0.8, marginTop: 2 }}>
            profil · fakty · streszczenia
          </AppText>
        </View>
        <Pill label={memory.settings.enabled ? 'WŁĄCZONA' : 'WYŁĄCZONA'} size="sm" selected={memory.settings.enabled} onPress={() => updateMemorySettings({ enabled: !memory.settings.enabled })} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: 120 + keyboardHeight + Math.max(insets.bottom, 12) }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Card padded={false} style={{ marginTop: space.md }}>
          <ListRow
            icon={Brain}
            title="Pamięć EVE"
            subtitle={
              memory.settings.enabled
                ? 'EVE pamięta Cię między rozmowami — wszystko lokalnie na telefonie'
                : 'wyłączona — profil, fakty i streszczenia nie trafiają do modelu'
            }
            right={<Toggle value={memory.settings.enabled} onValueChange={(v) => updateMemorySettings({ enabled: v })} accessibilityLabel="Pamięć EVE" />}
            showChevron={false}
          />
          <Divider inset={16} />
          <View style={styles.statusRow}>
            <Pill label={`${memory.facts.length} faktów`} size="sm" />
            <Pill label={`${summaryEntries.length} streszczeń`} size="sm" />
            <Pill label={profileFilled ? 'profil uzupełniony' : 'profil pusty'} size="sm" />
          </View>
        </Card>

        {/* PROFIL I PERSONA */}
        <SectionLabel>PROFIL I PERSONA</SectionLabel>
        <Card>
          <AppText variant="label" color={colors.textMuted} uppercase>
            Jak się do Ciebie zwracać
          </AppText>
          <Field
            containerStyle={{ marginTop: space.sm }}
            value={draft.preferredName}
            onChangeText={(preferredName) => setDraft((d) => ({ ...d, preferredName }))}
            placeholder="np. Grześ"
            maxLength={120}
            autoCapitalize="words"
          />

          <AppText variant="label" color={colors.textMuted} uppercase style={{ marginTop: space.lg }}>
            O mnie
          </AppText>
          <Field
            shape="box"
            multiline
            containerStyle={{ marginTop: space.sm }}
            value={draft.aboutUser}
            onChangeText={(aboutUser) => setDraft((d) => ({ ...d, aboutUser }))}
            placeholder="Praca, zainteresowania, ważne osoby, preferencje…"
            maxLength={2000}
            style={styles.multiline}
          />

          <AppText variant="label" color={colors.textMuted} uppercase style={{ marginTop: space.lg }}>
            Persona EVE / dodatkowe instrukcje
          </AppText>
          <Field
            shape="box"
            multiline
            containerStyle={{ marginTop: space.sm }}
            value={draft.persona}
            onChangeText={(persona) => setDraft((d) => ({ ...d, persona }))}
            placeholder="np. Mów do mnie krótko i bezpośrednio. Używaj humoru, gdy pasuje."
            maxLength={2000}
            style={styles.multiline}
          />

          <View style={styles.profileActions}>
            <Pill
              label={dirty ? 'Zapisz profil i personę' : 'Zapisano'}
              selected={dirty}
              disabled={!dirty}
              onPress={saveProfile}
            />
            {dirty ? (
              <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setDraft(memory.profile)}>
                <AppText variant="caption" color={colors.textMuted}>
                  Anuluj zmiany
                </AppText>
              </Pressable>
            ) : null}
          </View>
          <AppText variant="caption" color={colors.textMuted} style={{ marginTop: space.md }}>
            Profil i persona trafiają do pliku AGENTS.md, który silnik wczytuje przy każdej rozmowie. Nie musisz nic zapisywać w czacie.
          </AppText>
          {profileFilled ? (
            <Pressable accessibilityRole="button" hitSlop={8} onPress={onClearProfile} style={{ marginTop: space.md }}>
              <AppText variant="caption" color={colors.accentText}>
                Wyczyść profil i personę
              </AppText>
            </Pressable>
          ) : null}
        </Card>

        {/* PAMIĘĆ DŁUGOTRWAŁA */}
        <SectionLabel>PAMIĘĆ DŁUGOTRWAŁA — FAKTY</SectionLabel>
        <Card padded={false}>
          {memory.facts.length === 0 ? (
            <View style={styles.emptyPad}>
              <AppText variant="callout" color={colors.textMuted}>
                Jeszcze nic nie zapamiętano. Dodaj fakt ręcznie albo napisz w czacie „zapamiętaj, że…”, a EVE zapisze go automatycznie.
              </AppText>
            </View>
          ) : (
            memory.facts.map((fact, index) => (
              <View key={fact.id}>
                {index > 0 ? <Divider inset={16} /> : null}
                <View style={styles.factRow}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <AppText variant="body">{fact.text}</AppText>
                    <AppText variant="mono" color={fact.pinned ? colors.textMuted : colors.textFaint} uppercase style={{ fontSize: 10, lineHeight: 14, letterSpacing: 0.6, marginTop: 4 }}>
                      {fact.pinned ? 'przypięty · chroniony przed automatycznym czyszczeniem' : 'dodany automatycznie'}
                    </AppText>
                  </View>
                  <CircleButton
                    icon={fact.pinned ? Pin : PinOff}
                    accessibilityLabel={fact.pinned ? 'Odepnij fakt' : 'Przypnij fakt'}
                    variant={fact.pinned ? 'default' : 'ghost'}
                    size={36}
                    iconSize={16}
                    onPress={() => toggleMemoryFactPin(fact.id)}
                  />
                  <CircleButton
                    icon={Trash2}
                    accessibilityLabel="Usuń fakt"
                    variant="ghost"
                    size={36}
                    iconSize={16}
                    onPress={() => removeMemoryFact(fact.id)}
                  />
                </View>
              </View>
            ))
          )}
        </Card>
        <View style={styles.addRow}>
          <Field
            containerStyle={{ flex: 1 }}
            value={factText}
            onChangeText={setFactText}
            placeholder="np. Lubię zieloną herbatę"
            maxLength={240}
            returnKeyType="done"
            onSubmitEditing={onAddFact}
          />
          <CircleButton icon={Plus} accessibilityLabel="Dodaj fakt" variant="accent" size={46} iconSize={22} onPress={onAddFact} disabled={!factText.trim()} />
        </View>
        {memory.facts.length > 0 ? (
          <Pressable accessibilityRole="button" hitSlop={8} onPress={onClearFacts} style={{ marginTop: space.md, alignSelf: 'flex-start' }}>
            <AppText variant="caption" color={colors.accentText}>
              Wyczyść wszystkie fakty
            </AppText>
          </Pressable>
        ) : null}

        {/* PAMIĘĆ KRÓTKOTRWAŁA */}
        <SectionLabel>PAMIĘĆ KRÓTKOTRWAŁA — STRESZCZENIA</SectionLabel>
        <Card padded={false}>
          {summaryEntries.length === 0 ? (
            <View style={styles.emptyPad}>
              <AppText variant="callout" color={colors.textMuted}>
                Brak streszczeń. Gdy rozmowa zrobi się dłuższa (ok. 10 nowych wiadomości), EVE streści jej starszą część i będzie ją pamiętać w dalszej rozmowie.
              </AppText>
            </View>
          ) : (
            summaryEntries.map(([id, s], index) => (
              <View key={id}>
                {index > 0 ? <Divider inset={16} /> : null}
                <View style={styles.summaryRow}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <AppText variant="callout" weight="semibold" numberOfLines={1}>
                      {sessionLabel(id)}
                    </AppText>
                    <AppText variant="mono" color={colors.textFaint} uppercase style={{ fontSize: 10, lineHeight: 14, letterSpacing: 0.6, marginTop: 2 }}>
                      zaktualizowano {formatWhen(s.updatedAt)}
                    </AppText>
                    <AppText variant="callout" color={colors.textMuted} style={{ marginTop: space.sm }} numberOfLines={6}>
                      {s.summary}
                    </AppText>
                  </View>
                  <CircleButton icon={Trash2} accessibilityLabel="Usuń streszczenie rozmowy" variant="ghost" size={36} iconSize={16} onPress={() => onClearSummary(id)} />
                </View>
              </View>
            ))
          )}
        </Card>
        {summaryEntries.length > 0 ? (
          <Pressable accessibilityRole="button" hitSlop={8} onPress={onClearAllSummaries} style={{ marginTop: space.md, alignSelf: 'flex-start' }}>
            <AppText variant="caption" color={colors.accentText}>
              Wyczyść wszystkie streszczenia
            </AppText>
          </Pressable>
        ) : null}

        {/* AUTOMATYZACJA */}
        <SectionLabel>AUTOMATYZACJA</SectionLabel>
        <Card padded={false}>
          <ListRow
            icon={Brain}
            title="Automatyczne streszczenia"
            subtitle="streszcza starszą część długiej rozmowy (pamięć krótkotrwała)"
            right={<Toggle value={memory.settings.autoSummary} onValueChange={(v) => updateMemorySettings({ autoSummary: v })} accessibilityLabel="Automatyczne streszczenia" />}
            showChevron={false}
          />
          <Divider inset={16} />
          <ListRow
            icon={Pin}
            title="Automatyczne zapamiętywanie faktów"
            subtitle="po każdej odpowiedzi wyodrębnia trwałe fakty o Tobie (pamięć długotrwała)"
            right={<Toggle value={memory.settings.autoExtract} onValueChange={(v) => updateMemorySettings({ autoExtract: v })} accessibilityLabel="Automatyczne zapamiętywanie faktów" />}
            showChevron={false}
          />
          <Divider inset={16} />
          <View style={styles.notePad}>
            <AppText variant="caption" color={colors.textMuted}>
              Automatyzacja korzysta z aktualnie wybranego modelu (dodatkowe zapytania w tle). Przy płatnych providerach może zużywać tokeny. Możesz ją wyłączyć i dodawać fakty albo streszczać rozmowy ręcznie.
            </AppText>
          </View>
        </Card>

        {/* PLIKI */}
        <SectionLabel>PLIKI PAMIĘCI</SectionLabel>
        <Card padded={false}>
          <ListRow
            icon={FileText}
            title="AGENTS.md"
            subtitle="persona i profil — wczytywany przez silnik"
            value="Podgląd"
            onPress={() => setFileSheet('AGENTS.md')}
          />
          <Divider inset={16} />
          <ListRow
            icon={FileText}
            title="MEMORY.md"
            subtitle="fakty i streszczenia rozmów"
            value="Podgląd"
            onPress={() => setFileSheet('MEMORY.md')}
          />
          <Divider inset={16} />
          <View style={styles.notePad}>
            <AppText variant="mono" color={colors.textFaint} style={{ fontSize: 11, lineHeight: 16 }}>
              ~/.config/opencode/AGENTS.md{'\n'}~/.config/opencode/MEMORY.md
            </AppText>
            <AppText variant="caption" color={colors.textMuted} style={{ marginTop: space.sm }}>
              Pliki są generowane automatycznie z tego ekranu i zapisywane wyłącznie w prywatnym katalogu silnika na telefonie. Po wyłączeniu pamięci są usuwane.
            </AppText>
          </View>
        </Card>

        <AppText variant="mono" color={colors.textFaint} center uppercase style={{ marginTop: space.xxl, fontSize: 11, lineHeight: 15, letterSpacing: 0.7 }}>
          0 chmury · 0 kont · pamięć tylko na telefonie
        </AppText>
      </ScrollView>

      <Sheet visible={fileSheet !== null} onClose={() => setFileSheet(null)} title={fileSheet ?? 'Plik pamięci'} subtitle="podgląd · generowany automatycznie" maxHeightRatio={0.86} scroll>
        <ScrollView style={{ maxHeight: 480 }} showsVerticalScrollIndicator={false}>
          <View style={styles.filePreview}>
            <AppText variant="code" color={colors.text} selectable>
              {fileSheet === 'AGENTS.md' ? renderAgentsMd(memory) : renderMemoryMd(memory)}
            </AppText>
          </View>
        </ScrollView>
      </Sheet>
    </SwipeBackView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.screen, minHeight: 56, marginBottom: space.xs },
  content: { paddingHorizontal: space.screen },
  statusRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.md },
  multiline: { minHeight: 72, maxHeight: 160, fontSize: 15, lineHeight: 21 },
  profileActions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.md, marginTop: space.lg },
  emptyPad: { padding: space.lg },
  notePad: { paddingHorizontal: space.lg, paddingVertical: space.md },
  factRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingLeft: space.lg, paddingRight: space.sm, paddingVertical: space.md },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.md },
  summaryRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.xs, paddingLeft: space.lg, paddingRight: space.sm, paddingVertical: space.md },
  filePreview: { backgroundColor: colors.bg, borderRadius: radius.cardSmall, borderWidth: 1, borderColor: colors.stroke, padding: space.md },
});
