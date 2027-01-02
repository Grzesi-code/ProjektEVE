import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  FlatList,
  Image,
  Linking,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { File as FsFile } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Brain,
  Camera,
  Check,
  ClipboardPaste,
  Copy,
  FilePlus,
  FileText,
  Globe,
  ImagePlus,
  MapPin,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Sparkles,
  Square,
  Star,
  Telescope,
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
import { getClipboardImage, hasClipboardImage } from '@eve/runtime';
import {
  formatCoords,
  resolveChatModes,
  shortModelName,
  type Attachment,
  type FilePart,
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

/**
 * Attachment caps. Deliberately generous: EVE has no server, so the only real limits are the
 * phone's memory and what the chosen provider accepts.
 */
const MAX_ATTACHMENTS = 30;
/** Hard cap per file — anything above this is refused outright. */
const MAX_FILE_BYTES = 600 * 1024 * 1024;
/**
 * Above this size a file is NOT base64-encoded into the message (that would blow up JS memory);
 * it travels to the model as a file path instead, and the user is warned before sending.
 */
const LARGE_FILE_BYTES = 50 * 1024 * 1024;
const LOCATION_MIME = 'application/vnd.eve.location';

function newAttachmentID(): string {
  return `att_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

const MIME_BY_EXT: Record<string, string> = {
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  json: 'application/json',
  xml: 'application/xml',
  html: 'text/html',
  htm: 'text/html',
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

/** Some providers report `application/octet-stream` (or nothing) for documents; refine by extension. */
function guessMime(name: string, reported?: string | null): string {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();
  const byExt = ext ? MIME_BY_EXT[ext] : undefined;
  if (!reported || reported === 'application/octet-stream') return byExt ?? 'application/octet-stream';
  return reported;
}

function formatBytes(bytes: number | undefined): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} kB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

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
    refreshModels,
    showNotice,
    setLocalMeta,
    bumpSessions,
    memory,
    clearSessionMemory,
    pendingLocation,
    setPendingLocation,
  } = useApp();
  const { state, loading, send, stop, retry, reload, memoryBusy, summarizeNow } = useChat(sessionID);

  // Per-chat modes (web search defaults to the global setting; the rest are off until toggled).
  const chatMeta = settings.localMeta[sessionID];
  const modes = useMemo(() => resolveChatModes(chatMeta, settings.webSearch), [chatMeta, settings.webSearch]);
  const toggleMode = useCallback(
    (key: 'webSearch' | 'thinking' | 'deepResearch') => {
      haptic('select');
      if (key === 'deepResearch') {
        const next = !modes.deepResearch;
        setLocalMeta(sessionID, next ? { deepResearch: true, webSearch: true } : { deepResearch: false });
        showNotice(next ? 'Deep Research włączony — model wykona wiele wyszukiwań i przygotuje raport.' : 'Deep Research wyłączony.');
      } else if (key === 'webSearch') {
        const next = !modes.webSearch;
        setLocalMeta(sessionID, modes.deepResearch ? { deepResearch: false, webSearch: next } : { webSearch: next });
        showNotice(
          next
            ? 'Wyszukiwanie w sieci włączone dla tej rozmowy.'
            : modes.deepResearch
              ? 'Wyszukiwanie w sieci i Deep Research wyłączone.'
              : 'Wyszukiwanie w sieci wyłączone dla tej rozmowy.',
        );
      } else {
        const next = !modes.thinking;
        setLocalMeta(sessionID, { thinking: next });
        showNotice(next ? 'Myślenie włączone — model najpierw przeanalizuje problem.' : 'Myślenie wyłączone.');
      }
    },
    [modes, sessionID, setLocalMeta, showNotice],
  );

  const [title, setTitle] = useState('Rozmowa');
  const [favorite, setFavorite] = useState(false);
  const [text, setText] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [sending, setSending] = useState(false);
  const [modelSheet, setModelSheet] = useState(false);
  const [attachSheet, setAttachSheet] = useState(false);
  const [clipText, setClipText] = useState('');
  const [clipHasImage, setClipHasImage] = useState(false);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [menuSheet, setMenuSheet] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [refreshModelsBusy, setRefreshModelsBusy] = useState(false);
  const listRef = useRef<FlatList<Message>>(null);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  // Auto-scroll only while the user is at the bottom of the conversation.
  // We track explicit user scrolling intent and momentum to prevent the list from
  // yanking back to the newest message when virtualization changes content size.
  const autoFollowRef = useRef(true);
  const userScrollingRef = useRef(false);
  const momentumScrollingRef = useRef(false);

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
        // Require stronger horizontal intent: dx > 24px AND dx > 2.5 * dy
        // This prevents vertical scrolling and shallow diagonal gestures from triggering back
        onMoveShouldSetPanResponderCapture: (_event, gesture) =>
          swipeBackEnabled && Math.abs(gesture.dx) > 24 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 2.5,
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

  // Scroll to the newest content as it streams in. Streaming deltas fire many calls per
  // second; coalescing them into one requestAnimationFrame removes the "pulsing"/jumping
  // scroll on long conversations (several callers would otherwise fight inside one frame).
  const scrollRafRef = useRef<number | null>(null);
  const scrollToEnd = useCallback((animated = true) => {
    if (!autoFollowRef.current || userScrollingRef.current || momentumScrollingRef.current) return;
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      listRef.current?.scrollToEnd({ animated });
    });
  }, []);
  const handleListScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const distanceFromEnd = contentSize.height - (contentOffset.y + layoutMeasurement.height);
    // Only auto-follow when truly at the bottom (within 24px) and not during user/momentum scroll
    if (!userScrollingRef.current && !momentumScrollingRef.current && distanceFromEnd <= 24) {
      autoFollowRef.current = true;
    }
    setShowScrollDown(distanceFromEnd > 320);
  }, []);
  const handleScrollBeginDrag = useCallback(() => {
    // Stop following immediately on touch, before the first scroll event arrives.
    userScrollingRef.current = true;
    autoFollowRef.current = false;
  }, []);

  const handleMomentumScrollBegin = useCallback(() => {
    momentumScrollingRef.current = true;
    autoFollowRef.current = false;
  }, []);

  const handleMomentumScrollEnd = useCallback(() => {
    momentumScrollingRef.current = false;
    // Re-enable auto-follow only if we're actually at the bottom
    // The next scroll event will check distance and set autoFollowRef accordingly
  }, []);

  const handleScrollEndDrag = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    userScrollingRef.current = false;
    // If momentum didn't start (no fling), re-evaluate follow state based on position
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const distanceFromEnd = contentSize.height - (contentOffset.y + layoutMeasurement.height);
    if (!momentumScrollingRef.current && distanceFromEnd <= 24) {
      autoFollowRef.current = true;
    }
  }, []);
  useEffect(() => {
    scrollToEnd(messages.length <= 2);
  }, [messages.length, scrollToEnd]);

  // Only auto-scroll on content size change when we're truly following and user isn't scrolling
  useEffect(() => {
    if (autoFollowRef.current && !userScrollingRef.current && !momentumScrollingRef.current) {
      scrollToEnd(false);
    }
  }, [messages.length]);
  const lastTextLength = lastMessage ? lastMessage.parts.reduce((n, p) => n + (p.type === 'text' ? p.text.length : 0), 0) : 0;
  useEffect(() => {
    if (streaming) scrollToEnd(false);
  }, [lastTextLength, streaming, scrollToEnd]);

  // Clipboard paste: text via expo-clipboard, images via the native module (Android 10+ only
  // allows clipboard reads while the app has window focus — hence the refresh on focus/mount).
  const refreshClipboard = useCallback(async () => {
    try {
      const t = (await Clipboard.getStringAsync()) ?? '';
      setClipText(t.trim().length > 0 && t.length <= 20_000 ? t : '');
      setClipHasImage(hasClipboardImage());
    } catch {
      setClipText('');
      setClipHasImage(false);
    }
  }, []);
  useEffect(() => {
    void refreshClipboard();
  }, [refreshClipboard]);

  const onPasteFromClipboard = () => {
    haptic('select');
    if (clipHasImage) {
      const base64 = getClipboardImage();
      if (!base64) {
        setClipHasImage(false);
        showNotice('Schowek nie zawiera zdjęcia.');
        return;
      }
      if (attachments.length >= MAX_ATTACHMENTS) {
        showNotice(`Możesz dodać maksymalnie ${MAX_ATTACHMENTS} załączniki.`);
        return;
      }
      // Magic bytes decide the format: JPEG base64 starts with "/9j/", PNG with "iVBOR".
      const mime = base64.startsWith('/9j/') ? 'image/jpeg' : base64.startsWith('iVBOR') ? 'image/png' : 'image/jpeg';
      setAttachments((prev) =>
        [
          ...prev,
          {
            id: newAttachmentID(),
            kind: 'image' as const,
            uri: `data:${mime};base64,${base64}`,
            mime,
            name: `schowek-${Date.now().toString(36)}.${mime === 'image/jpeg' ? 'jpg' : 'png'}`,
            data: base64,
          },
        ].slice(0, MAX_ATTACHMENTS),
      );
      setClipHasImage(false);
      showNotice('Dodano zdjęcie ze schowka.');
      return;
    }
    if (clipText) {
      setText((prev) => (prev.trim().length > 0 ? `${prev}\n${clipText}` : clipText));
      setClipText('');
    }
  };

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
        id: newAttachmentID(),
        kind: 'image',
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

  /** Document picker: any file type; images become pictures, everything else an inline document. */
  const pickFile = async () => {
    try {
      const remaining = MAX_ATTACHMENTS - attachments.length;
      if (remaining <= 0) {
        showNotice(`Możesz dodać maksymalnie ${MAX_ATTACHMENTS} załączniki.`);
        return;
      }
      // `base64` is a web-only option of expo-document-picker; on Android we read the cached copy ourselves.
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      const next: Attachment[] = [];
      const large: Attachment[] = [];
      let skippedSize = 0;
      let skippedRead = 0;
      for (const asset of result.assets.slice(0, remaining)) {
        let size = asset.size;
        try {
          const file = new FsFile(asset.uri);
          if (size === undefined) size = file.size ?? undefined;
        } catch {
          // size unknown; the read below decides
        }
        if (size !== undefined && size > MAX_FILE_BYTES) {
          skippedSize++;
          continue;
        }
        const mime = guessMime(asset.name, asset.mimeType);
        const isImage = mime.startsWith('image/');
        // Very large files are never base64-encoded (memory): they travel as a file path.
        if (size !== undefined && size > LARGE_FILE_BYTES) {
          large.push({ id: newAttachmentID(), kind: isImage ? 'image' : 'file', uri: asset.uri, mime, name: asset.name, size });
          continue;
        }
        let base64: string | undefined;
        try {
          base64 = await new FsFile(asset.uri).base64();
        } catch {
          base64 = undefined;
        }
        if (!base64) {
          skippedRead++;
          continue;
        }
        next.push({
          id: newAttachmentID(),
          kind: isImage ? 'image' : 'file',
          uri: isImage ? `data:${mime};base64,${base64}` : asset.uri,
          mime,
          name: asset.name,
          data: base64,
          size,
        });
      }
      if (skippedSize > 0) showNotice(`Pominięto ${skippedSize} plik(i) większe niż 600 MB.`);
      else if (skippedRead > 0) showNotice('Nie udało się odczytać wybranego pliku.');
      if (next.length > 0) {
        setAttachments((prev) => [...prev, ...next].slice(0, MAX_ATTACHMENTS));
        setAttachSheet(false);
      }
      if (large.length > 0) {
        const total = large.reduce((sum, a) => sum + (a.size ?? 0), 0);
        setAttachSheet(false);
        confirm({
          title: 'Pliki są bardzo duże',
          message: `Wybrane pliki ważą ${formatBytes(total)} (powyżej 50 MB). Nie są wklejane do wiadomości — trafią do modelu jako ścieżka pliku i provider może ich nie przyjąć. Wysłać mimo to?`,
          confirmLabel: 'Wyślij mimo to',
          onConfirm: () => setAttachments((prev) => [...prev, ...large].slice(0, MAX_ATTACHMENTS)),
        });
      }
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Nie udało się wybrać pliku.');
    }
  };

  /** Shares the current GPS position as a chat attachment (no reverse geocoding, no EVE server). */
  const shareMyLocation = async () => {
    try {
      if (attachments.length >= MAX_ATTACHMENTS) {
        showNotice(`Możesz dodać maksymalnie ${MAX_ATTACHMENTS} załączniki.`);
        return;
      }
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        showNotice('Brak dostępu do lokalizacji. Włącz go w ustawieniach Androida.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const lat = Number(pos.coords.latitude.toFixed(6));
      const lon = Number(pos.coords.longitude.toFixed(6));
      setAttachments((prev) =>
        prev.length >= MAX_ATTACHMENTS
          ? prev
          : [...prev, { id: newAttachmentID(), kind: 'location', uri: '', mime: LOCATION_MIME, lat, lon }],
      );
      setAttachSheet(false);
    } catch {
      showNotice('Nie udało się ustalić lokalizacji. Spróbuj ponownie.');
    }
  };

  // A location picked on the map screen arrives here and is attached to the pending message.
  useEffect(() => {
    if (!pendingLocation) return;
    const name = pendingLocation.name?.trim() || undefined;
    setAttachments((prev) =>
      prev.length >= MAX_ATTACHMENTS
        ? prev
        : [
            ...prev,
            {
              id: newAttachmentID(),
              kind: 'location',
              uri: '',
              mime: LOCATION_MIME,
              name,
              lat: pendingLocation.lat,
              lon: pendingLocation.lon,
            },
          ],
    );
    setPendingLocation(null);
  }, [pendingLocation, setPendingLocation]);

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
          windowSize={11}
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          updateCellsBatchingPeriod={50}
          onScroll={handleListScroll}
          onScrollBeginDrag={handleScrollBeginDrag}
          onScrollEndDrag={handleScrollEndDrag}
          onMomentumScrollBegin={handleMomentumScrollBegin}
          onMomentumScrollEnd={handleMomentumScrollEnd}
          onContentSizeChange={() => {
            if (autoFollowRef.current && !userScrollingRef.current && !momentumScrollingRef.current) {
              scrollToEnd(false);
            }
          }}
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
        {showScrollDown ? (
          <View style={styles.scrollDownWrap} pointerEvents="box-none">
            <CircleButton
              icon={ArrowDown}
              accessibilityLabel="Przewiń do najnowszych wiadomości"
              size={40}
              iconSize={18}
              onPress={() => {
                autoFollowRef.current = true;
                setShowScrollDown(false);
                listRef.current?.scrollToEnd({ animated: true });
              }}
            />
          </View>
        ) : null}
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
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.modesRow}
            style={styles.modesScroll}
          >
            <Pill
              icon={Globe}
              label="Sieć"
              size="sm"
              selected={modes.webSearch}
              onPress={() => toggleMode('webSearch')}
              testID="mode-websearch"
            />
            <Pill
              icon={Brain}
              label="Myślenie"
              size="sm"
              selected={modes.thinking}
              onPress={() => toggleMode('thinking')}
              testID="mode-thinking"
            />
            <Pill
              icon={Telescope}
              label="Deep Research"
              size="sm"
              selected={modes.deepResearch}
              onPress={() => toggleMode('deepResearch')}
              testID="mode-research"
            />
          </ScrollView>

          {attachments.length > 0 ? (
            <View style={styles.thumbs}>
              {attachments.map((a) => {
                const remove = () => setAttachments((prev) => prev.filter((x) => x.id !== a.id));
                if (a.kind === 'location') {
                  const label = a.name?.trim() || formatCoords(a.lat ?? 0, a.lon ?? 0);
                  return (
                    <View key={a.id} style={styles.attachChip}>
                      <MapPin size={14} color={colors.accentText} strokeWidth={2} />
                      <AppText variant="caption" color={colors.text} numberOfLines={1} style={{ maxWidth: 150 }}>
                        {label}
                      </AppText>
                      <Pressable accessibilityRole="button" accessibilityLabel="Usuń lokalizację" hitSlop={8} onPress={remove}>
                        <X size={14} color={colors.textMuted} strokeWidth={2.4} />
                      </Pressable>
                    </View>
                  );
                }
                if (a.kind === 'file') {
                  const size = formatBytes(a.size);
                  return (
                    <View key={a.id} style={styles.attachChip}>
                      <FileText size={14} color={colors.text} strokeWidth={2} />
                      <AppText variant="caption" color={colors.text} numberOfLines={1} style={{ maxWidth: 140 }}>
                        {a.name ?? 'plik'}
                        {size ? ` · ${size}` : ''}
                      </AppText>
                      <Pressable accessibilityRole="button" accessibilityLabel="Usuń plik" hitSlop={8} onPress={remove}>
                        <X size={14} color={colors.textMuted} strokeWidth={2.4} />
                      </Pressable>
                    </View>
                  );
                }
                return (
                  <View key={a.id} style={styles.thumbWrap}>
                    <Image source={{ uri: a.uri }} style={styles.thumb} resizeMode="cover" />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Usuń zdjęcie"
                      hitSlop={8}
                      onPress={remove}
                      style={styles.thumbRemove}
                    >
                      <X size={12} color={colors.white} strokeWidth={2.6} />
                    </Pressable>
                  </View>
                );
              })}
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
            onFocus={() => void refreshClipboard()}
          />

          <View style={styles.composerRow}>
            <CircleButton icon={Plus} accessibilityLabel="Dodaj załącznik" size={40} iconSize={20} onPress={() => setAttachSheet(true)} disabled={!adapter || streaming} />
            {clipText || clipHasImage ? (
              <CircleButton
                icon={ClipboardPaste}
                accessibilityLabel={clipHasImage ? 'Wklej zdjęcie ze schowka' : 'Wklej tekst ze schowka'}
                variant="ghost"
                size={40}
                iconSize={19}
                onPress={onPasteFromClipboard}
              />
            ) : null}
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
      <Sheet
        visible={attachSheet}
        onClose={() => setAttachSheet(false)}
        title="Dodaj do rozmowy"
        subtitle={attachments.length > 0 ? `${attachments.length} z ${MAX_ATTACHMENTS} załączników gotowych` : `możesz dodać do ${MAX_ATTACHMENTS}`}
      >
        <View style={{ gap: space.lg }}>
          <AttachSection title="Aparat i galeria">
            <View style={{ gap: space.sm }}>
              <AttachOption icon={Camera} label="Zrób zdjęcie" description="Aparat — zdjęcie trafia od razu do modelu." onPress={() => { setAttachSheet(false); void takePhoto(); }} />
              <AttachOption icon={ImagePlus} label="Wybierz z galerii" description="Kilka zdjęć na raz." onPress={() => { setAttachSheet(false); void pickFromLibrary(); }} />
            </View>
          </AttachSection>
          <AttachSection title="Pliki">
            <AttachOption
              icon={FilePlus}
              label="Dodaj plik"
              description="PDF-y, dokumenty, archiwa… do 600 MB; powyżej 50 MB pytamy przed wysłaniem."
              onPress={() => { setAttachSheet(false); void pickFile(); }}
            />
          </AttachSection>
          <AttachSection title="Lokalizacja">
            <View style={{ gap: space.sm }}>
              <AttachOption
                icon={MapPin}
                label="Moja lokalizacja"
                description="Aktualne GPS — same współrzędne, bez odwrotnej geokodowania."
                onPress={() => { setAttachSheet(false); void shareMyLocation(); }}
              />
              <AttachOption
                icon={MapPin}
                label="Wybierz miejsce na mapie"
                description="Pin postawiony ręcznie na mapie EVE."
                onPress={() => {
                  setAttachSheet(false);
                  router.push('/map?pick=1');
                }}
              />
            </View>
          </AttachSection>
          {attachments.length > 0 ? (
            <AttachOption
              icon={Trash2}
              tone="danger"
              label={`Usuń wszystkie (${attachments.length})`}
              description="Wyczyść listę załączników przed wysłaniem."
              onPress={() => {
                setAttachments([]);
                setAttachSheet(false);
              }}
            />
          ) : null}
        </View>
        <AppText variant="caption" color={colors.textMuted} style={{ marginTop: space.md }}>
          Zdjęcia, pliki i lokalizacja lecą tylko do wybranego przez Ciebie providera modelu. EVE nie przechowuje ich na swoich serwerach — bo ich nie ma.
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

function AttachOption({
  icon: Icon,
  label,
  description,
  onPress,
  tone,
}: {
  icon: LucideIcon;
  label: string;
  description?: string;
  onPress: () => void;
  tone?: 'danger';
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={description ? `${label}. ${description}` : label}
      onPress={() => {
        haptic('light');
        onPress();
      }}
      style={({ pressed }) => [styles.option, tone === 'danger' ? { borderColor: colors.accent } : null, pressed ? { backgroundColor: colors.surface } : null]}
    >
      <View style={[styles.optionIcon, tone === 'danger' ? { borderColor: colors.accentSoft } : null]}>
        <Icon size={18} color={tone === 'danger' ? colors.accentText : colors.text} strokeWidth={2} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="body" weight="medium" color={tone === 'danger' ? colors.accentText : colors.text}>
          {label}
        </AppText>
        {description ? (
          <AppText variant="caption" color={colors.textMuted} style={{ fontSize: 12, lineHeight: 17, marginTop: 1 }}>
            {description}
          </AppText>
        ) : null}
      </View>
    </Pressable>
  );
}

/** Grouped section inside the attachment sheet. */
function AttachSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: space.sm }}>
      <AppText variant="label" color={colors.textFaint} uppercase style={{ marginLeft: 4 }}>
        {title}
      </AppText>
      {children}
    </View>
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
    const files = message.parts.filter((p): p is FilePart => p.type === 'file');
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
          {files.length > 0 ? (
            <View style={styles.userImages}>
              {files.map((f) => (
                <View key={f.id} style={styles.userFileChip}>
                  <FileText size={14} color={colors.textMuted} strokeWidth={2} />
                  <AppText variant="caption" color={colors.text} numberOfLines={1} style={{ maxWidth: 190 }}>
                    {f.name}
                  </AppText>
                </View>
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
          <Markdown
            text={t.text}
            onCopyCode={(code) => void onCopy(code)}
            onOpenLink={(url) => {
              void Linking.openURL(url);
            }}
          />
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
  scrollDownWrap: { position: 'absolute', right: space.lg, bottom: space.md, zIndex: 10 },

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
  modesScroll: { marginBottom: space.xs },
  modesRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.xs, paddingVertical: 2 },
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, paddingHorizontal: space.xs, paddingBottom: space.sm },
  attachChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingLeft: 10,
    paddingRight: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.stroke,
  },
  thumbWrap: { width: 56, height: 56 },
  thumb: { width: 56, height: 56, borderRadius: 12, backgroundColor: colors.surfaceRaised },
  userFileChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.chip,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.stroke,
    maxWidth: '100%',
  },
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
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.cardSmall,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.stroke,
  },
  optionIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.stroke,
    alignItems: 'center',
    justifyContent: 'center',
  },
  renameSave: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
});
