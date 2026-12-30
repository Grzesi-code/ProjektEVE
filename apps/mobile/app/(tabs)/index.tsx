import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Plus, Settings2, Star, Pencil, Trash2 } from 'lucide-react-native';
import {
  AppText,
  Card,
  CircleButton,
  colors,
  haptic,
  radius,
  Sheet,
  space,
  StatusDot,
  EmptyState,
} from '@eve/ui';
import { filterConversations, formatRelativeTime, shortModelName, type ConversationSummary } from '@eve/core';
import { Field, SearchField } from '@/components/Field';
import { useConfirm } from '@/components/ConfirmProvider';
import { useApp } from '@/state/AppProvider';
import { useConversations } from '@/state/useConversations';

type Filter = 'all' | 'favorites' | 'today';

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: 'Wszystkie' },
  { id: 'favorites', label: 'Ulubione' },
  { id: 'today', label: 'Dzisiaj' },
];

export default function ConversationsScreen() {
  const router = useRouter();
  const confirm = useConfirm();
  const insets = useSafeAreaInsets();
  const { engine, connection, adapter, showNotice, bumpSessions } = useApp();
  const { conversations, loading, error, refreshing, refresh, remove, rename, toggleFavorite } = useConversations();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [creating, setCreating] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<ConversationSummary | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameBusy, setRenameBusy] = useState(false);

  const visible = useMemo(() => {
    const empty = conversations.map((c) => ({ ...c, preview: c.preview ?? '' }));
    return filterConversations(empty, query, filter);
  }, [conversations, query, filter]);

  const engineRunning = engine.status === 'running';

  const newConversation = useCallback(async () => {
    if (!adapter) {
      showNotice('Silnik jeszcze się uruchamia. Spróbuj za chwilę.');
      return;
    }
    if (creating) return;
    setCreating(true);
    try {
      const session = await adapter.createSession();
      bumpSessions();
      router.push(`/chat/${session.id}`);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Nie udało się utworzyć rozmowy.');
    } finally {
      setCreating(false);
    }
  }, [adapter, bumpSessions, creating, router, showNotice]);

  const closeMenu = () => setMenuFor(null);

  const onRename = (c: ConversationSummary) => {
    closeMenu();
    setRenameValue(c.title);
    setRenaming(c);
  };

  const submitRename = async () => {
    if (!renaming || renameBusy) return;
    const value = renameValue.trim();
    if (!value) return;
    setRenameBusy(true);
    try {
      const ok = await rename(renaming.id, value);
      if (ok) {
        showNotice('Zmieniono nazwę rozmowy.');
        setRenaming(null);
      }
    } finally {
      setRenameBusy(false);
    }
  };

  const onDelete = (c: ConversationSummary) => {
    closeMenu();
    confirm({
      title: 'Usunąć rozmowę?',
      message: `„${c.title}” zostanie trwale usunięta z silnika na telefonie.`,
      confirmLabel: 'Usuń',
      destructive: true,
      onConfirm: () => {
        void remove(c.id).then((ok) => {
          if (ok) showNotice('Usunięto rozmowę.');
        });
      },
    });
  };

  const onToggleFavorite = (c: ConversationSummary) => {
    closeMenu();
    toggleFavorite(c.id, c.favorite);
    haptic('select');
    showNotice(c.favorite ? 'Usunięto z ulubionych.' : 'Dodano do ulubionych.');
  };

  const header = (
    <View>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <AppText variant="display" style={{ letterSpacing: -0.5 }}>
            EVE
          </AppText>
          <AppText variant="mono" color={colors.textMuted} uppercase style={{ fontSize: 11, lineHeight: 15, letterSpacing: 0.8, marginTop: 2 }}>
            {engineRunning ? `Lokalnie · 127.0.0.1:${engine.port}` : engine.status === 'error' ? 'Silnik nie działa' : 'Uruchamiam silnik…'}
          </AppText>
        </View>
        <CircleButton icon={Settings2} accessibilityLabel="Ustawienia" variant="ghost" onPress={() => router.push('/(tabs)/settings')} />
      </View>

      <View style={{ marginTop: space.md }}>
        <SearchField value={query} onChangeText={setQuery} placeholder="Szukaj rozmów" />
      </View>

      <View style={styles.filters}>
        {FILTERS.map((f) => {
          const selected = filter === f.id;
          return (
            <Pressable
              key={f.id}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => {
                haptic('select');
                setFilter(f.id);
              }}
              style={[styles.filterPill, selected ? styles.filterPillSelected : null]}
            >
              <AppText variant="callout" weight="semibold" color={selected ? colors.black : colors.text} style={{ fontSize: 14, lineHeight: 19 }}>
                {f.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      {!engineRunning && loading ? (
        <Card style={{ marginTop: space.md, flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <StatusDot color={engine.status === 'error' ? colors.accent : colors.warn} size={9} />
          <AppText variant="callout" color={colors.textMuted} style={{ flex: 1 }}>
            Silnik startuje na telefonie. Lista rozmów pojawi się za chwilę.
          </AppText>
        </Card>
      ) : null}
      {error ? (
        <Card tone="danger" style={{ marginTop: space.md }}>
          <AppText variant="callout" color={colors.accentText}>
            {error}
          </AppText>
        </Card>
      ) : null}
    </View>
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top + space.sm }]}>
      <FlatList
        data={visible}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.listContent, { paddingBottom: 150 + Math.max(insets.bottom, 12) }]}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.white} colors={[colors.accent]} progressBackgroundColor={colors.surface} />}
        onScrollBeginDrag={closeMenu}
        ListEmptyComponent={
          loading ? (
            <View style={{ paddingVertical: space.huge }}>
              <AppText variant="mono" color={colors.textMuted} center uppercase>
                Wczytuję rozmowy…
              </AppText>
            </View>
          ) : conversations.length === 0 ? (
            <EmptyState
              title="O czym pogadamy?"
              description="Zacznij nową rozmowę. Wszystko zostaje na Twoim telefonie — bez konta i bez chmury EVE."
              actionLabel="Nowa rozmowa"
              icon={Plus}
              onAction={() => void newConversation()}
            />
          ) : (
            <EmptyState
              title="Nic tu nie ma"
              description={query ? 'Żadna rozmowa nie pasuje do wyszukiwania.' : filter === 'favorites' ? 'Nie masz jeszcze ulubionych rozmów. Przytrzymaj kartę rozmowy, żeby dodać ją do ulubionych.' : 'Dzisiaj nie było jeszcze rozmów.'}
              actionLabel={query ? 'Wyczyść filtr' : undefined}
              onAction={query ? () => setQuery('') : undefined}
            />
          )
        }
        renderItem={({ item }) => (
          <View style={{ marginBottom: space.sm }}>
            <ConversationCard
              item={item}
              menuOpen={menuFor === item.id}
              onOpen={() => {
                if (menuFor === item.id) {
                  closeMenu();
                  return;
                }
                router.push(`/chat/${item.id}`);
              }}
              onLongPress={() => {
                haptic('medium');
                setMenuFor(menuFor === item.id ? null : item.id);
              }}
              onToggleMenu={() => {
                haptic('light');
                setMenuFor(menuFor === item.id ? null : item.id);
              }}
              onFavorite={() => onToggleFavorite(item)}
              onRename={() => onRename(item)}
              onDelete={() => onDelete(item)}
              onStar={() => onToggleFavorite(item)}
            />
          </View>
        )}
      />

      <View pointerEvents="box-none" style={[styles.fabWrap, { bottom: Math.max(insets.bottom, 12) + 74 }]}>
        <CircleButton
          testID="new-conversation"
          icon={Plus}
          accessibilityLabel="Nowa rozmowa"
          variant="accent"
          size={56}
          iconSize={26}
          onPress={() => void newConversation()}
          disabled={creating}
        />
      </View>

      <Sheet visible={renaming !== null} onClose={() => setRenaming(null)} title="Zmień nazwę" subtitle="Nowa nazwa rozmowy">
        <Field
          shape="box"
          value={renameValue}
          onChangeText={setRenameValue}
          placeholder="Nazwa rozmowy"
          autoFocus
          maxLength={80}
          returnKeyType="done"
          onSubmitEditing={() => void submitRename()}
        />
        <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.lg }}>
          <Pressable accessibilityRole="button" onPress={() => setRenaming(null)} style={[styles.sheetBtn, styles.sheetBtnGhost]}>
            <AppText variant="body" weight="semibold">
              Anuluj
            </AppText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={renameBusy || renameValue.trim().length === 0}
            onPress={() => void submitRename()}
            style={[styles.sheetBtn, styles.sheetBtnPrimary, { opacity: renameBusy || renameValue.trim().length === 0 ? 0.4 : 1 }]}
          >
            <AppText variant="body" weight="semibold" color={colors.black}>
              Zapisz
            </AppText>
          </Pressable>
        </View>
      </Sheet>
    </View>
  );
}

function ConversationCard({
  item,
  menuOpen,
  onOpen,
  onLongPress,
  onToggleMenu,
  onFavorite,
  onRename,
  onDelete,
  onStar,
}: {
  item: ConversationSummary;
  menuOpen: boolean;
  onOpen: () => void;
  onLongPress: () => void;
  onToggleMenu: () => void;
  onFavorite: () => void;
  onRename: () => void;
  onDelete: () => void;
  onStar: () => void;
}) {
  const meta = [formatRelativeTime(item.updatedAt), item.messageCount ? `${item.messageCount} ${pluralMessages(item.messageCount)}` : null, item.model ? shortModelName(item.model) : null]
    .filter(Boolean)
    .join(' · ');
  const streaming = item.messageCount === undefined && false;
  return (
    <Card padded={false} onPress={onOpen} onLongPress={onLongPress} testID={`conversation-${item.id}`} accessibilityLabel={`Otwórz rozmowę: ${item.title}`}>
      <View style={styles.cardInner}>
        <View style={styles.cardRow}>
          <View style={styles.cardText}>
            <AppText variant="body" weight="semibold" numberOfLines={2} style={{ lineHeight: 23 }}>
              {item.title}
            </AppText>
            <AppText variant="mono" color={colors.textMuted} numberOfLines={1} style={{ fontSize: 11, lineHeight: 16, marginTop: 4 }}>
              {meta}
            </AppText>
            {item.preview ? (
              <AppText variant="callout" color={colors.textFaint} numberOfLines={1} style={{ marginTop: 4, fontSize: 14 }}>
                {item.preview}
              </AppText>
            ) : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={item.favorite ? 'Usuń z ulubionych' : 'Dodaj do ulubionych'}
            hitSlop={10}
            onPress={(e) => {
              e.stopPropagation?.();
              onStar();
            }}
            style={styles.starBtn}
          >
            {streaming ? <StatusDot color={colors.accent} size={8} /> : null}
            <Star size={18} color={item.favorite ? colors.accentText : colors.textFaint} fill={item.favorite ? colors.accentText : 'transparent'} strokeWidth={2} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Więcej opcji" hitSlop={10} onPress={(e) => { e.stopPropagation?.(); onToggleMenu(); }} style={styles.moreBtn}>
            <AppText variant="mono" color={colors.textMuted} style={{ fontSize: 16, lineHeight: 18 }}>
              ···
            </AppText>
          </Pressable>
        </View>
        {menuOpen ? (
          <View style={styles.menu}>
            <MenuAction icon={Star} label={item.favorite ? 'Usuń z ulubionych' : 'Dodaj do ulubionych'} onPress={onFavorite} />
            <MenuAction icon={Pencil} label="Zmień nazwę" onPress={onRename} />
            <MenuAction icon={Trash2} label="Usuń" tone="danger" onPress={onDelete} />
          </View>
        ) : null}
      </View>
    </Card>
  );
}

function MenuAction({ icon: Icon, label, tone, onPress }: { icon: typeof Star; label: string; tone?: 'danger'; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={(e) => {
        e.stopPropagation?.();
        haptic('light');
        onPress();
      }}
      style={({ pressed }) => [styles.menuAction, pressed ? { backgroundColor: colors.surface } : null]}
    >
      <Icon size={17} color={tone === 'danger' ? colors.accentText : colors.text} strokeWidth={2} />
      <AppText variant="callout" weight="medium" color={tone === 'danger' ? colors.accentText : colors.text}>
        {label}
      </AppText>
    </Pressable>
  );
}

function pluralMessages(n: number): string {
  if (n === 1) return 'wiadomość';
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) return 'wiadomości';
  return 'wiadomości';
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: space.screen },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 56 },
  filters: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  filterPill: {
    height: 38,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.stroke,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterPillSelected: { backgroundColor: colors.white, borderColor: colors.white },
  listContent: { flexGrow: 1 },
  cardInner: { overflow: 'hidden' },
  cardRow: { flexDirection: 'row', alignItems: 'flex-start', padding: space.lg, paddingRight: space.md, gap: space.xs },
  cardText: { flex: 1, minWidth: 0 },
  starBtn: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4 },
  moreBtn: { width: 30, height: 34, alignItems: 'center', justifyContent: 'center' },
  menu: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.stroke, paddingVertical: space.xs },
  menuAction: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 12 },
  fabWrap: { position: 'absolute', right: space.screen },
  sheetBtn: { flex: 1, height: 52, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  sheetBtnGhost: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.stroke },
  sheetBtnPrimary: { backgroundColor: colors.white },
});
