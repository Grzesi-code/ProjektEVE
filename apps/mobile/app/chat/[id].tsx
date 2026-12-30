import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  FlatList,
  Image,
  PanResponder,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import {
  ArrowLeft,
  ArrowUp,
  Brain,
  Camera,
  Check,
  Copy,
  Globe,
  ImagePlus,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Sparkles,
  Square,
  Star,
  Trash2,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react-native';
import {
  AppText,
  Card,
  Chip,
  CircleButton,
  colors,
  haptic,
  Markdown,
  Pill,
  radius,
  Sheet,
  space,
  TypingDots,
  useKeyboardHeight,
} from '@eve/ui';
import {
  shortModelName,
  type Attachment,
  type Message,
  type MessagePart,
  type ModelInfo,
  type ReasoningPart,
  type TextPart,
  type ToolPart,
} from '@eve/core';
import { Field } from '@/components/Field';
import { ModelPickerSheet } from '@/components/ModelPickerSheet';
import { useConfirm } from '@/components/ConfirmProvider';
import { useApp } from '@/state/AppProvider';
import { useChat } from '@/state/useChat';

const MAX_ATTACHMENTS = 4;

export default function ChatScreen() {
  const router = useRouter();
  const confirm = useConfirm();
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight();
  const params = useLocalSearchParams<{ id: string }>();
  const sessionID = typeof params.id === 'string' ? params.id : Array.isArray(params.id) ? params.id[0]! : '';

  const {
    adapter,
    engine,
    connection,
    models,
    credentials,
    defaultModel,
    settings,
    setModelKey,
    updateSettings,
    refreshModels,
    showNotice,
    setLocalMeta,
    bumpSessions,
    memory,
    clearSessionMemory,
  } = useApp();
  const { state, loading, send, stop, retry, reload, memoryBusy, summarizeNow } = useChat(sessionID);

  const [title, setTitle] = useState('Rozmowa');
  const [favorite, setFavorite] = useState(false);
  const [text, setText] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [sending, setSending] = useState(false);
  const [modelSheet, setModelSheet] = useState(false);
  const [attachSheet, setAttachSheet] = useState(false);
  const [menuSheet, setMenuSheet] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [refreshModelsBusy, setRefreshModelsBusy] = useState(false);
  const listRef = useRef<FlatList<Message>>(null);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  // Auto-scroll only while the user is at the bottom of the conversation. Scrolling up
  // (even a fast fling through a long history) must not yank the list back to the newest
  // message when virtualization changes the content size.
  const autoFollowRef = useRef(true);

  const currentModel: ModelInfo | undefined = defaultModel ?? models[0];
  // While the model list is still loading (e.g. right after returning to the app) fall back to
  // the persisted model key instead of showing a misleading "Wybierz model" in the header.
  const persistedModelLabel = settings.modelKey ? settings.modelKey.slice(settings.modelKey.indexOf('/') + 1) : '';
  const modelLabel = currentModel ? shortModelName(currentModel) : persistedModelLabel || 'Wybierz model';
  const goBackToChats = useCallback(() => {
    haptic('select');
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);
  const swipeBackEnabled = settings.swipeBack !== false;
  // Horizontal swipe anywhere over the message list goes back to the chat list, like the
  // back gesture in iOS Messenger. Vertical scrolling and taps are left alone.
  const swipeBackResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponderCapture: (_event, gesture) =>
          swipeBackEnabled && Math.abs(gesture.dx) > 18 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 2,
        onPanResponderTerminationRequest: () => true,
        onPanResponderRelease: (_event, gesture) => {
          const distance = Math.abs(gesture.dx);
          const fast = Math.abs(gesture.vx) > 0.45 && distance > 30;
          if (distance > 80 || fast) goBackToChats();
        },
      }),
    [goBackToChats, swipeBackEnabled],
  );
  const configuredProviders = useMemo(() => new Set(credentials.map((c) => c.integrationID)), [credentials]);
  const streaming = state.streaming;
  const messages = state.messages;
  const lastMessage = messages[messages.length - 1];
  const hasText = text.trim().length > 0;
  const sessionSummary = memory.sessions[sessionID]?.summary?.trim();

  // Load session meta (title + local favourite flag).
  useEffect(() => {
    if (!adapter || !sessionID) return;
    let cancelled = false;
    adapter
      .listSessions()
      .then((list) => {
        if (cancelled) return;
        const found = list.find((s) => s.id === sessionID);
        const meta = settings.localMeta[sessionID];
        if (found) setTitle(meta?.customTitle?.trim() ? meta.customTitle : found.title);
        setFavorite(Boolean(found?.favorite ?? meta?.favorite));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adapter, sessionID]);

  // Scroll to the newest content as it streams in.
  const scrollToEnd = useCallback((animated = true) => {
    if (!autoFollowRef.current) return;
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated }));
  }, []);
  const handleListScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const distanceFromEnd = contentSize.height - (contentOffset.y + layoutMeasurement.height);
    if (distanceFromEnd <= 72) autoFollowRef.current = true;
  }, []);
  const handleScrollBeginDrag = useCallback(() => {
    // Stop following immediately on touch, before the first scroll event arrives.
    autoFollowRef.current = false;
  }, []);
  useEffect(() => {
    scrollToEnd(messages.length <= 2);
  }, [messages.length, scrollToEnd]);
  const lastTextLength = lastMessage ? lastMessage.parts.reduce((n, p) => n + (p.type === 'text' ? p.text.length : 0), 0) : 0;
  useEffect(() => {
    if (streaming) scrollToEnd(false);
  }, [lastTextLength, streaming, scrollToEnd]);

  const doSend = useCallback(async () => {
    const body = text;
    if (sending || streaming) return;
    if (!body.trim() && attachments.length === 0) return;
    if (!adapter) {
      showNotice('Silnik nie jest jeszcze gotowy.');
      return;
    }
    if (attachments.length === 0 && body.trim().length > 0 && title === 'Nowa rozmowa') {
      // The engine titles sessions itself; nothing to do here — kept for clarity.
    }
    setSending(true);
    setText('');
    const toSend = attachments;
    setAttachments([]);
    haptic('light');
    autoFollowRef.current = true;
    scrollToEnd();
    const ok = await send(body, toSend);
    setSending(false);
    if (!ok && !adapter) {
      setText(body);
      setAttachments(toSend);
    }
    void refreshModels;
    // Give the engine a moment to create the session title, then refresh the header.
    setTimeout(() => {
      adapter
        ?.listSessions()
        .then((list) => {
          const found = list.find((s) => s.id === sessionID);
          if (found) setTitle((prev) => (prev === 'Nowa rozmowa' || prev === 'Rozmowa' ? found.title : prev));
        })
        .catch(() => {});
      bumpSessions();
    }, 2500);
  }, [adapter, attachments, bumpSessions, refreshModels, scrollToEnd, send, sending, sessionID, showNotice, streaming, text, title]);

  const pickFromLibrary = async () => {
    try {
      const remaining = MAX_ATTACHMENTS - attachments.length;
      if (remaining <= 0) {
        showNotice(`Możesz dodać maksymalnie ${MAX_ATTACHMENTS} zdjęcia.`);
        return;
      }
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        showNotice('Brak dostępu do zdjęć. Włącz go w ustawieniach Androida.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: remaining,
        quality: 0.6,
        base64: true,
      });
      if (result.canceled) return;
      addPicked(result.assets);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Nie udało się wybrać zdjęcia.');
    }
  };

  const takePhoto = async () => {
    try {
      if (attachments.length >= MAX_ATTACHMENTS) {
        showNotice(`Możesz dodać maksymalnie ${MAX_ATTACHMENTS} zdjęcia.`);
        return;
      }
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        showNotice('Brak dostępu do aparatu. Włącz go w ustawieniach Androida.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.6, base64: true });
      if (result.canceled) return;
      addPicked(result.assets);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Nie udało się zrobić zdjęcia.');
    }
  };

  const addPicked = (assets: ImagePicker.ImagePickerAsset[]) => {
    const next: Attachment[] = [];
    for (const asset of assets) {
      if (!asset.base64) continue;
      const mime = asset.mimeType ?? 'image/jpeg';
      next.push({
        id: `att_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
        uri: `data:${mime};base64,${asset.base64}`,
        mime,
        name: asset.fileName ?? `zdjecie.${mime.split('/')[1] ?? 'jpg'}`,
        data: asset.base64,
        width: asset.width,
        height: asset.height,
      });
    }
    if (next.length === 0) {
      showNotice('Nie udało się odczytać zdjęcia.');
      return;
    }
    setAttachments((prev) => [...prev, ...next].slice(0, MAX_ATTACHMENTS));
    setAttachSheet(false);
  };

  const copyText = async (value: string) => {
    try {
      await Clipboard.setStringAsync(value);
      haptic('success');
      showNotice('Skopiowano do schowka.');
    } catch {
      showNotice('Nie udało się skopiować.');
    }
  };

  const saveRename = async () => {
    const clean = renameValue.trim();
    if (!clean || !adapter) return;
    try {
      await adapter.renameSession(sessionID, clean);
      setTitle(clean);
      setMenuSheet(false);
      bumpSessions();
      showNotice('Zmieniono nazwę rozmowy.');
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Nie udało się zmienić nazwy.');
    }
  };

  const toggleFavorite = () => {
    const next = !favorite;
    setFavorite(next);
    setLocalMeta(sessionID, { favorite: next });
    haptic('select');
    showNotice(next ? 'Dodano do ulubionych.' : 'Usunięto z ulubionych.');
  };

  const deleteConversation = () => {
    setMenuSheet(false);
    confirm({
      title: 'Usunąć rozmowę?',
      message: `„${title}” zostanie trwale usunięta z silnika na telefonie.`,
      confirmLabel: 'Usuń',
      destructive: true,
      onConfirm: () => {
        if (!adapter) return;
        adapter
          .deleteSession(sessionID)
          .then(() => {
            clearSessionMemory(sessionID);
            bumpSessions();
            showNotice('Usunięto rozmowę.');
            router.back();
          })
          .catch((err) => showNotice(err instanceof Error ? err.message : 'Nie udało się usunąć rozmowy.'));
      },
    });
  };

  const onSelectModel = (m: ModelInfo) => {
    setModelKey(m.key);
    haptic('select');
    showNotice(`Model: ${m.name}`);
  };

  const refresh = async () => {
    setRefreshModelsBusy(true);
    try {
      await refreshModels();
    } finally {
      setRefreshModelsBusy(false);
    }
  };

  const headerRight = (
    <CircleButton
      icon={MoreHorizontal}
      accessibilityLabel="Więcej opcji rozmowy"
      variant="ghost"
      onPress={() => {
        setRenameValue(title);
        setMenuSheet(true);
      }}
    />
  );

  // Android 16 is edge-to-edge: the window no longer resizes for the IME, so pad by the real keyboard height.
  return (
    <View style={[styles.root, { paddingBottom: keyboardHeight }]}>
      <View style={[styles.top, { paddingTop: insets.top + 4 }]}>
        <View style={styles.header}>
          <CircleButton icon={ArrowLeft} accessibilityLabel="Wróć do rozmów" variant="ghost" onPress={() => router.back()} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <AppText variant="heading" numberOfLines={1}>
              {title}
            </AppText>
            <AppText variant="mono" color={colors.textMuted} numberOfLines={1} style={{ fontSize: 11, lineHeight: 15, letterSpacing: 0.5 }}>
              {modelLabel}
            </AppText>
          </View>
          {headerRight}
        </View>

        {connection === 'reconnecting' || (connection === 'connecting' && !streaming) ? (
          <View style={styles.banner}>
            <TypingDots count={3} size={4} />
            <AppText variant="mono" color={colors.textMuted} uppercase style={{ fontSize: 11, lineHeight: 15, letterSpacing: 0.7 }}>
              {connection === 'reconnecting' ? 'Łączę ponownie…' : 'Łączę z silnikiem…'}
            </AppText>
          </View>
        ) : streaming ? (
          <View style={styles.progressLine}>
            {Array.from({ length: 28 }).map((_, i) => {
              const activeDot = (Math.floor(Date.now() / 120) + i) % 28;
              return <View key={i} style={[styles.progressDot, { backgroundColor: activeDot < 4 ? colors.accent : activeDot < 8 ? colors.textMuted : colors.stroke }]} />;
            })}
          </View>
        ) : null}
      </View>

      <View style={{ flex: 1 }} {...swipeBackResponder.panHandlers}>
        {messages.length === 0 && !loading ? (
          <View style={styles.emptyChat}>
          <View style={styles.emptyBadge}>
            <Sparkles size={22} color={colors.text} strokeWidth={1.8} />
          </View>
          <AppText variant="title" center style={{ marginTop: space.lg }}>
            O czym pogadamy?
          </AppText>
          <AppText variant="callout" color={colors.textMuted} center style={{ marginTop: space.sm, maxWidth: 300 }}>
            Napisz wiadomość poniżej. Rozmowa i klucze zostają na tym telefonie.
          </AppText>
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          style={{ flex: 1 }}
          contentContainerStyle={styles.messages}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={handleListScroll}
          onScrollBeginDrag={handleScrollBeginDrag}
          onContentSizeChange={() => scrollToEnd(false)}
          onLayout={() => scrollToEnd(false)}
          ListHeaderComponent={
            !adapter ? (
              <Card style={{ marginBottom: space.md }}>
                <AppText variant="callout" color={colors.textMuted}>
                  Silnik nie jest jeszcze gotowy. Rozmowa wczyta się po jego uruchomieniu.
                </AppText>
              </Card>
            ) : undefined
          }
          renderItem={({ item, index }) => (
            <MessageBubble
              message={item}
              isLast={index === messages.length - 1}
              streaming={streaming && index === messages.length - 1}
              onCopy={copyText}
              onRetry={() => void retry()}
              retryDisabled={streaming || sending}
            />
          )}
          ListFooterComponent={
            streaming ? (
              <View style={styles.thinkingRow}>
                <TypingDots />
                <Chip label={hasAssistantText(lastMessage) ? 'pisze' : 'myśli'} />
              </View>
            ) : undefined
          }
        />
        )}
      </View>

      {state.error && !streaming ? (
        <View style={{ paddingHorizontal: space.screen, paddingBottom: space.sm }}>
          <Card tone="danger" style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md }}>
            <AppText variant="callout" color={colors.accentText} style={{ flex: 1 }}>
              {state.error}
            </AppText>
            <CircleButton icon={X} accessibilityLabel="Zamknij błąd" variant="ghost" size={32} iconSize={16} onPress={() => reload()} />
          </Card>
        </View>
      ) : null}

      <View style={[styles.composerWrap, { paddingBottom: Math.max(insets.bottom, 8) }]}>
        <View style={styles.composer}>
          {attachments.length > 0 ? (
            <View style={styles.thumbs}>
              {attachments.map((a) => (
                <View key={a.id} style={styles.thumbWrap}>
                  <Image source={{ uri: a.uri }} style={styles.thumb} resizeMode="cover" />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Usuń zdjęcie"
                    hitSlop={8}
                    onPress={() => setAttachments((prev) => prev.filter((x) => x.id !== a.id))}
                    style={styles.thumbRemove}
                  >
                    <X size={12} color={colors.white} strokeWidth={2.6} />
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}

          <TextInput
            ref={inputRef}
            value={text}
            onChangeText={setText}
            placeholder="Napisz wiadomość…"
            placeholderTextColor={colors.textFaint}
            selectionColor={colors.accent}
            cursorColor={colors.accent}
            multiline
            style={styles.input}
            editable={Boolean(adapter)}
          />

          <View style={styles.composerRow}>
            <CircleButton icon={Plus} accessibilityLabel="Dodaj zdjęcie" size={40} iconSize={20} onPress={() => setAttachSheet(true)} disabled={!adapter || streaming} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Model: ${modelLabel}. Zmień model`}
              onPress={() => {
                haptic('select');
                setModelSheet(true);
              }}
              style={({ pressed }) => [styles.modelPill, pressed ? { opacity: 0.8 } : null]}
            >
              <Sparkles size={14} color={currentModel?.free ? colors.text : colors.accentText} strokeWidth={2} />
              <AppText variant="mono" color={colors.text} numberOfLines={1} style={{ fontSize: 12, lineHeight: 16, maxWidth: 128 }}>
                {modelLabel}
              </AppText>
            </Pressable>
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: settings.webSearch }}
              accessibilityLabel={settings.webSearch ? 'Wyszukiwanie w sieci włączone' : 'Wyszukiwanie w sieci wyłączone'}
              onPress={() => {
                haptic('select');
                updateSettings({ webSearch: !settings.webSearch });
                showNotice(settings.webSearch ? 'Wyszukiwanie w sieci wyłączone.' : 'Wyszukiwanie w sieci włączone.');
              }}
              style={[styles.roundToggle, settings.webSearch ? { borderColor: colors.accent, backgroundColor: colors.accentSoft } : null]}
            >
              <Globe size={18} color={settings.webSearch ? colors.accentText : colors.textMuted} strokeWidth={2} />
            </Pressable>

            <View style={{ flex: 1 }} />

            {streaming ? (
              <CircleButton
                icon={Square}
                accessibilityLabel="Zatrzymaj generowanie"
                variant="outlineAccent"
                size={46}
                iconSize={18}
                onPress={() => void stop()}
                style={{ backgroundColor: colors.black }}
              />
            ) : (
              <CircleButton
                testID="chat-send"
                icon={hasText || attachments.length > 0 ? ArrowUp : undefined}
                accessibilityLabel={hasText || attachments.length > 0 ? 'Wyślij wiadomość' : 'Mikrofon wkrótce'}
                variant={hasText || attachments.length > 0 ? 'accent' : 'ghost'}
                size={46}
                iconSize={22}
                disabled={sending || !adapter || (!hasText && attachments.length === 0)}
                onPress={() => void doSend()}
              />
            )}
          </View>
        </View>
      </View>

      {/* Model picker */}
      <ModelPickerSheet
        visible={modelSheet}
        onClose={() => setModelSheet(false)}
        models={models}
        configuredProviders={configuredProviders}
        selectedKey={currentModel?.key}
        onSelect={onSelectModel}
        onRefresh={refresh}
        refreshing={refreshModelsBusy}
      />

      {/* Attachments */}
      <Sheet visible={attachSheet} onClose={() => setAttachSheet(false)} title="Dodaj zdjęcie" subtitle={`${attachments.length} z ${MAX_ATTACHMENTS} wybranych`}>
        <View style={{ gap: space.sm }}>
          <AttachOption icon={Camera} label="Zrób zdjęcie" onPress={() => { setAttachSheet(false); void takePhoto(); }} />
          <AttachOption icon={ImagePlus} label="Wybierz z galerii" onPress={() => { setAttachSheet(false); void pickFromLibrary(); }} />
        </View>
        <AppText variant="caption" color={colors.textMuted} style={{ marginTop: space.md }}>
          Zdjęcia są wysyłane tylko do wybranego przez Ciebie providera modelu. EVE ich nie przechowuje poza rozmową na telefonie.
        </AppText>
      </Sheet>

      {/* Conversation options */}
      <Sheet visible={menuSheet} onClose={() => setMenuSheet(false)} title={title} subtitle="Opcje rozmowy">
        <Field
          shape="box"
          value={renameValue}
          onChangeText={setRenameValue}
          placeholder="Nazwa rozmowy"
          maxLength={80}
          returnKeyType="done"
          onSubmitEditing={() => void saveRename()}
          right={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Zapisz nazwę"
              onPress={() => void saveRename()}
              disabled={!renameValue.trim()}
              style={[styles.renameSave, { opacity: renameValue.trim() ? 1 : 0.35 }]}
            >
              <Check size={17} color={colors.black} strokeWidth={2.6} />
            </Pressable>
          }
        />
        <View style={styles.memoryBlock}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Brain size={16} color={colors.textMuted} strokeWidth={2} />
            <AppText variant="label" color={colors.textMuted} uppercase>
              Pamięć krótkotrwała
            </AppText>
          </View>
          {sessionSummary ? (
            <AppText variant="callout" color={colors.textMuted} numberOfLines={4} style={{ marginTop: space.sm }}>
              {sessionSummary}
            </AppText>
          ) : (
            <AppText variant="caption" color={colors.textFaint} style={{ marginTop: space.sm }}>
              {memory.settings.enabled
                ? 'Brak streszczenia. EVE streszcza starszą część rozmowy automatycznie po ok. 10 nowych wiadomościach.'
                : 'Pamięć jest wyłączona w Ustawieniach → Pamięć i persona.'}
            </AppText>
          )}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md }}>
            <Pill
              icon={Brain}
              label={memoryBusy ? 'Aktualizuję pamięć…' : 'Streść teraz'}
              size="sm"
              onPress={() => void summarizeNow()}
              disabled={memoryBusy || !memory.settings.enabled}
            />
            {sessionSummary ? (
              <Pill
                label="Wyczyść streszczenie"
                size="sm"
                tone="outline"
                onPress={() => {
                  clearSessionMemory(sessionID);
                  showNotice('Usunięto streszczenie rozmowy.');
                }}
              />
            ) : null}
          </View>
        </View>
        <View style={{ gap: space.sm, marginTop: space.md }}>
          <AttachOption icon={Star} label={favorite ? 'Usuń z ulubionych' : 'Dodaj do ulubionych'} onPress={toggleFavorite} />
          <AttachOption icon={Trash2} label="Usuń rozmowę" tone="danger" onPress={deleteConversation} />
        </View>
        <View style={{ height: space.sm }} />
      </Sheet>
    </View>
  );
}

/* --------------------------------- pieces --------------------------------- */

function hasAssistantText(message: Message | undefined): boolean {
  if (!message) return false;
  return message.parts.some((p) => p.type === 'text' && p.text.trim().length > 0);
}

function AttachOption({ icon: Icon, label, onPress, tone }: { icon: LucideIcon; label: string; onPress: () => void; tone?: 'danger' }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        haptic('light');
        onPress();
      }}
      style={({ pressed }) => [styles.option, tone === 'danger' ? { borderColor: colors.accent } : null, pressed ? { backgroundColor: colors.surface } : null]}
    >
      <Icon size={19} color={tone === 'danger' ? colors.accentText : colors.text} strokeWidth={2} />
      <AppText variant="body" weight="medium" color={tone === 'danger' ? colors.accentText : colors.text}>
        {label}
      </AppText>
    </Pressable>
  );
}

function MessageBubble({
  message,
  isLast,
  streaming,
  onCopy,
  onRetry,
  retryDisabled,
}: {
  message: Message;
  isLast: boolean;
  streaming: boolean;
  onCopy: (value: string) => void | Promise<void>;
  onRetry: () => void;
  retryDisabled: boolean;
}) {
  if (message.role === 'user') {
    const texts = message.parts.filter((p): p is TextPart => p.type === 'text');
    const images = message.parts.filter((p): p is MessagePart & { type: 'image'; uri: string; mime: string } => p.type === 'image');
    const failed = message.status === 'error';
    return (
      <View style={styles.userWrap}>
        <View style={[styles.userBubble, failed ? { borderColor: colors.accent } : null]}>
          {images.length > 0 ? (
            <View style={styles.userImages}>
              {images.map((img) => (
                <Image key={img.id} source={{ uri: img.uri }} style={styles.userImage} resizeMode="cover" />
              ))}
            </View>
          ) : null}
          {texts.map((t) => (
            <AppText key={t.id} variant="body" style={{ lineHeight: 24 }}>
              {t.text}
            </AppText>
          ))}
          {failed ? (
            <AppText variant="caption" color={colors.accentText} style={{ marginTop: space.xs }}>
              {message.error ?? 'Nie udało się wysłać wiadomości.'}
            </AppText>
          ) : null}
        </View>
      </View>
    );
  }

  const reasoning = message.parts.filter((p): p is ReasoningPart => p.type === 'reasoning');
  const tools = message.parts.filter((p): p is ToolPart => p.type === 'tool');
  const texts = message.parts.filter((p): p is TextPart => p.type === 'text');
  const fullText = texts.map((t) => t.text).join('\n\n').trim();
  const showError = message.status === 'error';

  return (
    <View style={styles.assistantWrap}>
      {reasoning.map((r) => (
        <ReasoningCard key={r.id} part={r} defaultOpen={streaming} />
      ))}
      {tools.map((t) => (
        <ToolCard key={t.id} part={t} />
      ))}
      {texts.map((t, i) => (
        <View key={t.id} style={{ marginTop: i === 0 ? 0 : space.md }}>
          <Markdown text={t.text} onCopyCode={(code) => void onCopy(code)} />
        </View>
      ))}

      {showError ? (
        <View style={{ marginTop: space.sm }}>
          <Card tone="danger" style={{ padding: space.md }}>
            <AppText variant="callout" color={colors.accentText}>
              {message.error ?? 'Model nie odpowiedział. Spróbuj ponownie.'}
            </AppText>
            {isLast ? (
              <Pill
                label="Ponów"
                icon={RefreshCw}
                tone="accent"
                size="sm"
                onPress={onRetry}
                disabled={retryDisabled}
                style={{ marginTop: space.md }}
              />
            ) : null}
          </Card>
        </View>
      ) : null}

      {message.status === 'aborted' && !fullText ? (
        <AppText variant="caption" color={colors.textMuted} style={{ marginTop: space.xs }}>
          Zatrzymano generowanie.
        </AppText>
      ) : null}

      {fullText.length > 0 ? (
        <View style={styles.msgFooter}>
          <CircleButton icon={Copy} accessibilityLabel="Kopiuj odpowiedź" variant="ghost" size={36} iconSize={16} onPress={() => void onCopy(fullText)} />
          {isLast && !streaming ? (
            <CircleButton icon={RefreshCw} accessibilityLabel="Wygeneruj ponownie" variant="ghost" size={36} iconSize={16} onPress={onRetry} disabled={retryDisabled} />
          ) : null}
          {message.cost !== undefined && message.cost > 0 ? (
            <AppText variant="mono" color={colors.textFaint} style={{ fontSize: 11, lineHeight: 16, marginLeft: 4 }}>
              ${message.cost.toFixed(4)}
            </AppText>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function ReasoningCard({ part, defaultOpen }: { part: ReasoningPart; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  useEffect(() => {
    if (defaultOpen) setOpen(true);
  }, [defaultOpen]);
  return (
    <View style={styles.reasoning}>
      <Pressable accessibilityRole="button" accessibilityLabel={open ? 'Zwiń myślenie' : 'Rozwiń myślenie'} onPress={() => { haptic('light'); setOpen((o) => !o); }} style={styles.reasoningHead}>
        <Sparkles size={14} color={colors.textMuted} strokeWidth={2} />
        <AppText variant="mono" color={colors.textMuted} uppercase style={{ fontSize: 11, lineHeight: 15, letterSpacing: 0.7, flex: 1 }}>
          Myślenie
        </AppText>
        <AppText variant="mono" color={colors.textFaint} style={{ fontSize: 11, lineHeight: 15 }}>
          {open ? 'ZWIŃ' : `POKAŻ · ${part.text.length} ZN.`}
        </AppText>
      </Pressable>
      {open ? (
        <AppText variant="callout" color={colors.textMuted} style={{ marginTop: space.sm, lineHeight: 21, fontSize: 14 }}>
          {part.text}
        </AppText>
      ) : null}
    </View>
  );
}

function ToolCard({ part }: { part: ToolPart }) {
  const [open, setOpen] = useState(false);
  const isWeb = part.name.toLowerCase().includes('web') || part.name.toLowerCase().includes('search') || part.name.toLowerCase().includes('fetch');
  const Icon = isWeb ? Globe : Wrench;
  const statusLabel = part.status === 'completed' ? 'GOTOWE' : part.status === 'error' ? 'BŁĄD' : 'W TRAKCIE';
  const statusColor = part.status === 'completed' ? colors.ok : part.status === 'error' ? colors.accentText : colors.textMuted;
  const detail = part.error ?? part.output ?? '';
  const title = part.title || part.name;
  return (
    <View style={styles.tool}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${statusLabel}`} onPress={() => { haptic('light'); setOpen((o) => !o); }} style={styles.toolHead}>
        <View style={styles.toolIcon}>
          <Icon size={15} color={colors.text} strokeWidth={2} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText variant="callout" weight="medium" numberOfLines={1} style={{ fontSize: 14, lineHeight: 20 }}>
            {title}
          </AppText>
          <AppText variant="mono" color={statusColor} uppercase style={{ fontSize: 11, lineHeight: 15, letterSpacing: 0.7, marginTop: 1 }}>
            {statusLabel}
          </AppText>
        </View>
        {detail ? (
          <AppText variant="mono" color={colors.textFaint} style={{ fontSize: 11, lineHeight: 15 }}>
            {open ? 'ZWIŃ' : 'POKAŻ'}
          </AppText>
        ) : null}
      </Pressable>
      {open && detail ? (
        <AppText variant="callout" color={part.error ? colors.accentText : colors.textMuted} numberOfLines={8} style={{ marginTop: space.sm, lineHeight: 21, fontSize: 14 }}>
          {detail}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  top: { paddingHorizontal: space.sm, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 56, paddingHorizontal: space.xs },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.chip,
    paddingHorizontal: space.md,
    paddingVertical: 6,
    marginHorizontal: space.md,
    marginBottom: space.xs,
    alignSelf: 'flex-start',
  },
  progressLine: { flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center', paddingVertical: 6, paddingHorizontal: space.md },
  progressDot: { width: 3, height: 3, borderRadius: 1.5 },
  messages: { paddingHorizontal: space.screen, paddingTop: space.md, paddingBottom: space.xl },
  emptyChat: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xxl },
  emptyBadge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.stroke,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thinkingRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.md, paddingHorizontal: 4 },

  userWrap: { alignItems: 'flex-end', marginBottom: space.lg },
  userBubble: {
    maxWidth: '85%',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.stroke,
    borderRadius: radius.bubbleUser,
    borderTopRightRadius: radius.bubbleUserCorner,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    gap: space.sm,
  },
  userImages: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  userImage: { width: 96, height: 96, borderRadius: 12, backgroundColor: colors.surfaceRaised },

  assistantWrap: { marginBottom: space.xl, paddingHorizontal: 4 },
  msgFooter: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: space.sm, marginLeft: -6 },

  reasoning: {
    backgroundColor: colors.surface,
    borderRadius: radius.cardSmall,
    borderWidth: 1,
    borderColor: colors.stroke,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    marginBottom: space.sm,
  },
  reasoningHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 28 },

  tool: {
    backgroundColor: colors.surface,
    borderRadius: radius.cardSmall,
    borderWidth: 1,
    borderColor: colors.stroke,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    marginBottom: space.sm,
  },
  toolHead: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 36 },
  toolIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.stroke,
    alignItems: 'center',
    justifyContent: 'center',
  },

  memoryBlock: {
    marginTop: space.md,
    padding: space.md,
    borderRadius: radius.cardSmall,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.stroke,
  },
  composerWrap: { paddingHorizontal: space.md, paddingTop: space.xs, backgroundColor: colors.bg },
  composer: {
    backgroundColor: colors.surface,
    borderRadius: radius.sheet,
    borderWidth: 1,
    borderColor: colors.stroke,
    paddingHorizontal: space.sm,
    paddingTop: space.sm,
    paddingBottom: space.sm,
  },
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: space.xs, paddingBottom: space.sm },
  thumbWrap: { width: 56, height: 56 },
  thumb: { width: 56, height: 56, borderRadius: 12, backgroundColor: colors.surfaceRaised },
  thumbRemove: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.surface,
  },
  input: {
    color: colors.text,
    fontFamily: 'Inter_400Regular',
    fontSize: 16,
    lineHeight: 22,
    minHeight: 24,
    maxHeight: 5 * 22 + 8,
    paddingHorizontal: space.sm,
    paddingTop: 2,
    paddingBottom: space.sm,
    textAlignVertical: 'top',
  },
  composerRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: 2 },
  modelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 40,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.stroke,
    flexShrink: 1,
  },
  roundToggle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.stroke,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 54,
    paddingHorizontal: space.lg,
    borderRadius: radius.cardSmall,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.stroke,
  },
  renameSave: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
});
