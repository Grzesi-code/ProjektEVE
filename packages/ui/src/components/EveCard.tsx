import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Image, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Book,
  Briefcase,
  Car,
  Check,
  ChevronDown,
  Circle,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Coffee,
  Copy,
  Dumbbell,
  ExternalLink,
  FileText,
  Film,
  Globe,
  Heart,
  Home,
  ListChecks,
  MapPin,
  Moon,
  Music,
  Navigation,
  Plane,
  ShoppingCart,
  Sparkles,
  Star,
  Sun,
  Sunrise,
  Sunset,
  Utensils,
  Wind,
  Zap,
  Clock,
  type LucideIcon,
} from 'lucide-react-native';
import {
  formatCoords,
  type CardAction,
  type CardCommon,
  type EveCard,
  type StatsTone,
  type WeatherIcon,
} from '@eve/core';
import { colors, radius, space } from '../tokens';
import { haptic } from '../haptics';
import { AppText } from './AppText';

/**
 * Native renderers for the ```eve-card protocol v2 (see packages/core/src/cards.ts). The model
 * supplies the data; EVE owns the look — Nothing-style black cards, mono labels, red only for
 * state. No content limits: long lists and long texts render in full.
 *
 * Shared mechanics: animated entrance (haptic once per unique card), collapsible `details`,
 * `actions` row (open/copy/navigate), footer with clickable https `source`, `updated` and
 * `confidence`, long-press-to-copy on metric tiles.
 */

const WEATHER_ICONS: Record<WeatherIcon, LucideIcon> = {
  sun: Sun,
  'clear-night': Moon,
  'partly-cloudy': CloudSun,
  cloudy: Cloud,
  rain: CloudRain,
  drizzle: CloudDrizzle,
  snow: CloudSnow,
  thunder: CloudLightning,
  fog: CloudFog,
  wind: Wind,
};

/** Icons a timeline item may name (lowercase, english). */
const TIMELINE_ICONS: Record<string, LucideIcon> = {
  clock: Clock,
  home: Home,
  utensils: Utensils,
  car: Car,
  briefcase: Briefcase,
  dumbbell: Dumbbell,
  music: Music,
  film: Film,
  book: Book,
  plane: Plane,
  coffee: Coffee,
  'shopping-cart': ShoppingCart,
  heart: Heart,
  star: Star,
  zap: Zap,
};

const TONE_COLORS: Record<StatsTone, string> = {
  default: colors.textMuted,
  ok: colors.ok,
  warn: colors.warn,
  accent: colors.accentText,
};

/** Haptic fires once per unique card (module scope survives FlatList re-mounts on scroll). */
const seenCards = new Set<string>();
function cardKey(card: EveCard): string {
  try {
    const json = JSON.stringify(card);
    return `${card.type}:${json.length}:${json.slice(0, 96)}`;
  } catch {
    return card.type;
  }
}

function formatSize(size: string | number | undefined): string {
  if (size === undefined) return '';
  if (typeof size === 'string') return size;
  if (!Number.isFinite(size) || size <= 0) return '';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} kB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

/* --------------------------------- primitives --------------------------------- */

function IconBox({ icon: Icon, label, size = 17, iconColor }: { icon: LucideIcon; label: string; size?: number; iconColor?: string }) {
  return (
    <View style={styles.iconBox} accessibilityLabel={label}>
      <Icon size={size} color={iconColor ?? colors.text} strokeWidth={2} accessibilityLabel={label} />
    </View>
  );
}

function Badge({ text, color }: { text: string; color?: string }) {
  return (
    <View style={styles.badge}>
      <AppText variant="mono" color={color ?? colors.textMuted} uppercase style={{ fontSize: 10, lineHeight: 14, letterSpacing: 0.8 }}>
        {text}
      </AppText>
    </View>
  );
}

/** Metric tile; long-press copies the value. */
function MetricTile({
  label,
  value,
  hint,
  trend,
  tone,
  wide,
  onCopyText,
}: {
  label: string;
  value: string;
  hint?: string;
  trend?: string;
  tone?: StatsTone;
  wide?: boolean;
  onCopyText?: (text: string) => void;
}) {
  const trendColor = tone ? TONE_COLORS[tone] : trend ? (trend.includes('▼') || trend.includes('-') ? colors.accentText : colors.ok) : undefined;
  return (
    <Pressable
      accessibilityLabel={`${label}: ${value}${hint ? `, ${hint}` : ''}. Długie naciśnięcie kopiuje wartość.`}
      onLongPress={() => {
        if (!onCopyText) return;
        haptic('success');
        onCopyText(value);
      }}
      delayLongPress={350}
      style={[styles.metricTile, wide ? styles.metricTileWide : null]}
    >
      <AppText variant="mono" color={colors.textMuted} uppercase numberOfLines={1} style={{ fontSize: 10, lineHeight: 14, letterSpacing: 0.7 }}>
        {label}
      </AppText>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
        <AppText variant="callout" weight="medium" numberOfLines={1} style={{ fontSize: 14, lineHeight: 20 }}>
          {value}
        </AppText>
        {trend ? (
          <AppText variant="caption" weight="medium" color={trendColor ?? colors.textMuted} numberOfLines={1} style={{ fontSize: 11, lineHeight: 16 }}>
            {trend}
          </AppText>
        ) : null}
      </View>
      {hint ? (
        <AppText variant="caption" color={trendColor ?? colors.textMuted} numberOfLines={1} style={{ fontSize: 11, lineHeight: 16 }}>
          {hint}
        </AppText>
      ) : null}
    </Pressable>
  );
}

function Collapsible({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={open ? 'Zwiń szczegóły' : 'Rozwiń szczegóły'}
        onPress={() => {
          haptic('light');
          setOpen((o) => !o);
        }}
        hitSlop={6}
        style={styles.detailsHead}
      >
        <AppText variant="mono" color={colors.textMuted} uppercase style={{ fontSize: 10, lineHeight: 14, letterSpacing: 0.8, flex: 1 }}>
          Szczegóły
        </AppText>
        <ChevronDown size={14} color={colors.textMuted} strokeWidth={2.2} style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }} />
      </Pressable>
      {open ? (
        <AppText variant="callout" color={colors.textMuted} selectable style={{ marginTop: space.sm, lineHeight: 21, fontSize: 14 }}>
          {text}
        </AppText>
      ) : null}
    </View>
  );
}

function ActionButton({ action, onOpenLink, onCopyText }: { action: CardAction; onOpenLink?: (url: string) => void; onCopyText?: (text: string) => void }) {
  const Icon = action.type === 'navigate' ? Navigation : action.type === 'copy' ? Copy : ExternalLink;
  const onPress = () => {
    haptic('select');
    if (action.type === 'open') onOpenLink?.(action.url);
    else if (action.type === 'copy') onCopyText?.(action.text);
    else if (action.type === 'navigate') {
      // geo: intent — opens the system maps; no network involved
      void Linking.openURL(`geo:${action.lat},${action.lon}?q=${action.lat},${action.lon}`);
    }
  };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={action.label}
      onPress={onPress}
      style={({ pressed }) => [styles.actionBtn, pressed ? { backgroundColor: colors.surfaceRaised } : null]}
    >
      <Icon size={13} color={colors.text} strokeWidth={2.2} />
      <AppText variant="caption" weight="medium" style={{ fontSize: 12, lineHeight: 17 }}>
        {action.label}
      </AppText>
    </Pressable>
  );
}

/** Footer: clickable https source + updated + (low/medium) confidence. */
function CardFooter({ common, onOpenLink }: { common: CardCommon; onOpenLink?: (url: string) => void }) {
  const hasSource = Boolean(common.source?.name || common.source?.url);
  const hasConfidence = common.confidence === 'low' || common.confidence === 'medium';
  if (!hasSource && !common.updated && !hasConfidence) return null;
  const confidenceLabel = common.confidence === 'low' ? 'NISKA' : common.confidence === 'medium' ? 'ŚREDNIA' : undefined;
  return (
    <View style={styles.footer}>
      {common.source ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`Źródło: ${common.source.name}${common.source.url ? ', otwiera link' : ''}`}
          disabled={!common.source.url}
          hitSlop={6}
          onPress={() => {
            if (!common.source?.url) return;
            haptic('select');
            onOpenLink?.(common.source.url!);
          }}
          style={styles.footerItem}
        >
          <Globe size={11} color={common.source.url ? colors.accentText : colors.textFaint} strokeWidth={2.2} />
          <AppText
            variant="mono"
            color={common.source.url ? colors.accentText : colors.textMuted}
            numberOfLines={1}
            style={{ fontSize: 10, lineHeight: 14, letterSpacing: 0.4, textDecorationLine: common.source.url ? 'underline' : 'none' }}
          >
            {common.source.name ?? common.source.url}
          </AppText>
        </Pressable>
      ) : null}
      {common.updated ? (
        <View style={styles.footerItem}>
          <AppText variant="mono" color={colors.textFaint} numberOfLines={1} style={{ fontSize: 10, lineHeight: 14, letterSpacing: 0.4 }}>
            {common.updated}
          </AppText>
        </View>
      ) : null}
      {hasConfidence && confidenceLabel ? (
        <View style={styles.footerItem}>
          <AppText variant="mono" color={colors.warn} uppercase style={{ fontSize: 10, lineHeight: 14, letterSpacing: 0.4 }}>
            pewność: {confidenceLabel}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

/** Card container: animated entrance + type content + details + actions + footer. */
function CardShell({
  card,
  onOpenLink,
  onCopyText,
  children,
}: {
  card: EveCard;
  onOpenLink?: (url: string) => void;
  onCopyText?: (text: string) => void;
  children: ReactNode;
}) {
  const common = card as CardCommon;
  const opacity = useRef(new Animated.Value(0)).current;
  const translate = useRef(new Animated.Value(8)).current;
  useEffect(() => {
    const key = cardKey(card);
    if (!seenCards.has(key)) {
      seenCards.add(key);
      if (seenCards.size > 400) seenCards.clear();
      haptic('light');
    }
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }),
      Animated.timing(translate, { toValue: 0, duration: 220, useNativeDriver: true }),
    ]).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Animated.View style={{ opacity, transform: [{ translateY: translate }] }}>
      <View style={styles.shell}>
        {children}
        {common.details ? <Collapsible text={common.details} /> : null}
        {common.actions && common.actions.length > 0 ? (
          <View style={styles.actionsRow}>
            {common.actions.map((action, i) => (
              <ActionButton key={i} action={action} onOpenLink={onOpenLink} onCopyText={onCopyText} />
            ))}
          </View>
        ) : null}
        <CardFooter common={common} onOpenLink={onOpenLink} />
      </View>
    </Animated.View>
  );
}

/* ---------------------------------- content ---------------------------------- */

function Head({ icon, iconColor, title, subtitle, badge }: { icon: LucideIcon; iconColor?: string; title: string; subtitle?: string; badge?: string }) {
  return (
    <View style={styles.head}>
      <IconBox icon={icon} label={title} iconColor={iconColor} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="callout" weight="semibold" numberOfLines={2} style={{ fontSize: 15, lineHeight: 21 }}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" color={colors.textMuted} numberOfLines={2} style={{ fontSize: 12, lineHeight: 17 }}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {badge ? <Badge text={badge} /> : null}
    </View>
  );
}

function WeatherContent({ card, onCopyText }: { card: Extract<EveCard, { type: 'weather' }>; onCopyText?: (t: string) => void }) {
  const Icon = WEATHER_ICONS[card.icon ?? 'cloudy'] ?? Cloud;
  const metrics: Array<{ label: string; value: string }> = [];
  if (card.feelsLike !== undefined) metrics.push({ label: 'Odczuwalna', value: `${Math.round(card.feelsLike)}°` });
  if (card.min !== undefined) metrics.push({ label: 'Min', value: `${Math.round(card.min)}°` });
  if (card.max !== undefined) metrics.push({ label: 'Maks', value: `${Math.round(card.max)}°` });
  if (card.precip !== undefined) metrics.push({ label: 'Opady', value: `${Math.round(card.precip)}%` });
  if (card.wind) metrics.push({ label: 'Wiatr', value: card.wind });
  if (card.humidity !== undefined) metrics.push({ label: 'Wilg.', value: `${Math.round(card.humidity)}%` });
  if (card.pressure !== undefined) metrics.push({ label: 'Ciśnienie', value: `${Math.round(card.pressure)} hPa` });
  return (
    <>
      <Head icon={Icon} title={card.location} subtitle={card.condition} badge="Pogoda" />
      {card.alerts?.map((alert, i) => (
        <View key={i} style={styles.alertRow}>
          <AlertTriangle size={14} color={colors.warn} strokeWidth={2.2} />
          <AppText variant="caption" color={colors.warn} style={{ flex: 1, fontSize: 12, lineHeight: 17 }}>
            {alert.title}
            {alert.severity ? ` (${alert.severity})` : ''}
          </AppText>
        </View>
      ))}
      <View style={styles.weatherMain}>
        <AppText variant="display" weight="bold" style={{ fontSize: 34, lineHeight: 40 }}>
          {Math.round(card.temp)}
          <AppText variant="title" color={colors.textMuted} style={{ fontSize: 18, lineHeight: 24 }}>
            °C
          </AppText>
        </AppText>
        <Icon size={30} color={colors.text} strokeWidth={1.7} accessibilityLabel={card.condition ?? 'pogoda'} />
      </View>
      {metrics.length > 0 ? (
        <View style={styles.metricRow}>
          {metrics.map((m) => (
            <MetricTile key={m.label} label={m.label} value={m.value} onCopyText={onCopyText} />
          ))}
        </View>
      ) : null}
      {card.hourly && card.hourly.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hourlyRow}>
          {card.hourly.map((h, i) => {
            const HIcon = (h.icon && WEATHER_ICONS[h.icon]) || Icon;
            return (
              <View key={i} style={styles.hourlyChip}>
                <AppText variant="mono" color={colors.textMuted} style={{ fontSize: 10, lineHeight: 14 }}>
                  {h.time}
                </AppText>
                <HIcon size={16} color={colors.text} strokeWidth={1.9} accessibilityLabel={h.time} />
                <AppText variant="caption" weight="medium" style={{ fontSize: 12, lineHeight: 16 }}>
                  {Math.round(h.temp)}°
                </AppText>
              </View>
            );
          })}
        </ScrollView>
      ) : null}
      {card.daily && card.daily.length > 0 ? (
        <View style={styles.dailyRow}>
          {card.daily.map((d, i) => {
            const DIcon = (d.icon && WEATHER_ICONS[d.icon]) || Icon;
            return (
              <View key={i} style={styles.dailyTile}>
                <AppText variant="caption" color={colors.textMuted} numberOfLines={1} style={{ fontSize: 12, lineHeight: 17 }}>
                  {d.day}
                </AppText>
                <DIcon size={18} color={colors.text} strokeWidth={1.9} accessibilityLabel={d.day} />
                <AppText variant="callout" weight="medium" style={{ fontSize: 13, lineHeight: 18 }}>
                  {d.min !== undefined ? `${Math.round(d.min)}°` : ''}
                  {d.min !== undefined && d.max !== undefined ? ' – ' : ''}
                  {d.max !== undefined ? `${Math.round(d.max)}°` : ''}
                </AppText>
                {d.precip !== undefined ? (
                  <AppText variant="mono" color={colors.textFaint} style={{ fontSize: 10, lineHeight: 14 }}>
                    {Math.round(d.precip)}%
                  </AppText>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}
      {card.sunrise || card.sunset ? (
        <View style={styles.sunRow}>
          {card.sunrise ? (
            <View style={styles.footerItem}>
              <Sunrise size={12} color={colors.textMuted} strokeWidth={2} />
              <AppText variant="mono" color={colors.textMuted} style={{ fontSize: 10, lineHeight: 14 }}>
                wschód {card.sunrise}
              </AppText>
            </View>
          ) : null}
          {card.sunset ? (
            <View style={styles.footerItem}>
              <Sunset size={12} color={colors.textMuted} strokeWidth={2} />
              <AppText variant="mono" color={colors.textMuted} style={{ fontSize: 10, lineHeight: 14 }}>
                zachód {card.sunset}
              </AppText>
            </View>
          ) : null}
        </View>
      ) : null}
      {card.summary ? (
        <AppText variant="callout" color={colors.textMuted} selectable style={{ lineHeight: 21, fontSize: 14 }}>
          {card.summary}
        </AppText>
      ) : null}
    </>
  );
}

function FileContent({ card }: { card: Extract<EveCard, { type: 'file' }> }) {
  const size = formatSize(card.size);
  const bits = [size, card.mime, card.pages !== undefined ? `${card.pages} stron` : undefined].filter(Boolean).join(' · ');
  return (
    <>
      <View style={styles.head}>
        {card.thumbnail ? (
          <Image source={{ uri: card.thumbnail }} style={styles.thumb} accessibilityLabel={`Miniatura: ${card.name}`} />
        ) : (
          <IconBox icon={FileText} label={card.name} />
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText variant="callout" weight="semibold" numberOfLines={2} style={{ fontSize: 15, lineHeight: 21 }}>
            {card.name}
          </AppText>
          {bits ? (
            <AppText variant="caption" color={colors.textMuted} numberOfLines={1} style={{ fontSize: 12, lineHeight: 17 }}>
              {bits}
            </AppText>
          ) : null}
        </View>
        <Badge text="Plik" />
      </View>
      {card.note ? (
        <AppText variant="callout" color={colors.textMuted} selectable style={{ lineHeight: 21, fontSize: 14 }}>
          {card.note}
        </AppText>
      ) : null}
    </>
  );
}

function LocationContent({ card, onOpenLink, onCopyText }: { card: Extract<EveCard, { type: 'location' }>; onOpenLink?: (u: string) => void; onCopyText?: (t: string) => void }) {
  const hasCoords = card.lat !== undefined && card.lon !== undefined;
  const common = card as CardCommon;
  const hasNavigate = common.actions?.some((a) => a.type === 'navigate');
  return (
    <>
      <Head icon={MapPin} iconColor={colors.accentText} title={card.name} subtitle={hasCoords ? formatCoords(card.lat!, card.lon!) : undefined} badge="Miejsce" />
      {card.distance || card.openHours ? (
        <View style={styles.metricRow}>
          {card.distance ? <MetricTile label="Odległość" value={card.distance} onCopyText={onCopyText} /> : null}
          {card.openHours ? <MetricTile label="Otwarte" value={card.openHours} onCopyText={onCopyText} /> : null}
        </View>
      ) : null}
      {card.note ? (
        <AppText variant="callout" color={colors.textMuted} selectable style={{ lineHeight: 21, fontSize: 14 }}>
          {card.note}
        </AppText>
      ) : null}
      {hasCoords && !hasNavigate ? (
        <View style={styles.actionsRow}>
          <ActionButton action={{ type: 'navigate', label: 'Nawiguj', lat: card.lat!, lon: card.lon! }} onOpenLink={onOpenLink} />
        </View>
      ) : null}
    </>
  );
}

function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  return (
    <View style={styles.sparkline} accessibilityLabel={`Wykres: ${values.join(', ')}`}>
      {values.map((v, i) => {
        const h = 4 + Math.round(((v - min) / span) * 20);
        const isLast = i === values.length - 1;
        return <View key={i} style={[styles.sparkBar, { height: h, backgroundColor: isLast ? colors.accent : colors.strokeStrong }]} />;
      })}
    </View>
  );
}

function StatsContent({ card, onCopyText }: { card: Extract<EveCard, { type: 'stats' }>; onCopyText?: (t: string) => void }) {
  return (
    <>
      {card.title || card.unit ? (
        <View style={styles.head}>
          <IconBox icon={BarChart3} label={card.title ?? 'Metryki'} />
          <View style={{ flex: 1, minWidth: 0 }}>
            {card.title ? (
              <AppText variant="callout" weight="semibold" numberOfLines={1} style={{ fontSize: 15, lineHeight: 21 }}>
                {card.title}
              </AppText>
            ) : null}
            {card.unit ? (
              <AppText variant="caption" color={colors.textMuted} style={{ fontSize: 12, lineHeight: 17 }}>
                wartości w {card.unit}
              </AppText>
            ) : null}
          </View>
        </View>
      ) : null}
      {card.sparkline && card.sparkline.length > 1 ? <Sparkline values={card.sparkline} /> : null}
      <View style={styles.metricGrid}>
        {card.items.map((item, i) => (
          <MetricTile
            key={`${item.label}-${i}`}
            wide
            label={item.label}
            value={card.unit && !item.value.includes(card.unit) ? `${item.value} ${card.unit}` : item.value}
            hint={item.hint}
            trend={item.trend}
            tone={item.tone}
            onCopyText={onCopyText}
          />
        ))}
      </View>
    </>
  );
}

function ChecklistItems({ items, interactive }: { items: Array<{ text: string; checked?: boolean }>; interactive?: boolean }) {
  const [checked, setChecked] = useState<boolean[]>(() => items.map((i) => Boolean(i.checked)));
  return (
    <View style={{ gap: space.sm }}>
      {items.map((item, i) => {
        const on = interactive ? (checked[i] ?? false) : Boolean(item.checked);
        return (
          <Pressable
            key={i}
            accessibilityRole={interactive ? 'checkbox' : undefined}
            accessibilityLabel={item.text}
            accessibilityState={interactive ? { checked: on } : undefined}
            disabled={!interactive}
            hitSlop={interactive ? 6 : undefined}
            onPress={() => {
              if (!interactive) return;
              haptic('select');
              setChecked((prev) => prev.map((v, idx) => (idx === i ? !v : v)));
            }}
            style={styles.listRow}
          >
            <View style={[styles.checkbox, on ? styles.checkboxOn : null]}>
              {on ? <Check size={10} color={colors.white} strokeWidth={3.2} /> : null}
            </View>
            <AppText variant="callout" color={on ? colors.textMuted : colors.text} style={{ flex: 1, fontSize: 14, lineHeight: 20, textDecorationLine: on ? 'line-through' : 'none' }}>
              {item.text}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

function NoteContent({ card }: { card: Extract<EveCard, { type: 'note' }> }) {
  const done = card.checklist?.filter((i) => i.checked).length ?? 0;
  return (
    <>
      <Head
        icon={card.pinned ? Star : Sparkles}
        iconColor={card.pinned ? colors.warn : undefined}
        title={card.title ?? 'Notatka'}
        badge={card.badge}
      />
      <AppText variant="callout" selectable style={{ lineHeight: 21, fontSize: 14 }}>
        {card.text}
      </AppText>
      {card.checklist && card.checklist.length > 0 ? (
        <>
          <AppText variant="mono" color={colors.textMuted} uppercase style={{ fontSize: 10, lineHeight: 14, letterSpacing: 0.8 }}>
            {done}/{card.checklist.length} odhaczone
          </AppText>
          <ChecklistItems items={card.checklist} interactive />
        </>
      ) : null}
      {card.expiresAt ? (
        <AppText variant="mono" color={colors.textFaint} style={{ fontSize: 10, lineHeight: 14 }}>
          ważne do: {card.expiresAt}
        </AppText>
      ) : null}
    </>
  );
}

function StepsContent({ card }: { card: Extract<EveCard, { type: 'steps' }> }) {
  return (
    <>
      {card.title ? (
        <Head icon={ListChecks} title={card.title} />
      ) : null}
      <View style={{ gap: space.md }}>
        {card.items.map((item, i) => (
          <View key={i} style={styles.listRow}>
            <View style={styles.stepNum}>
              <AppText variant="mono" weight="medium" style={{ fontSize: 12, lineHeight: 16 }}>
                {i + 1}
              </AppText>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <AppText variant="callout" weight="medium" style={{ fontSize: 14, lineHeight: 20 }}>
                {item.title}
              </AppText>
              {item.description ? (
                <AppText variant="callout" color={colors.textMuted} selectable style={{ fontSize: 13, lineHeight: 19, marginTop: 2 }}>
                  {item.description}
                </AppText>
              ) : null}
            </View>
          </View>
        ))}
      </View>
    </>
  );
}

function TimelineContent({ card }: { card: Extract<EveCard, { type: 'timeline' }> }) {
  return (
    <>
      {card.title ? (
        <Head icon={Clock} title={card.title} />
      ) : null}
      <View style={{ gap: space.md }}>
        {card.items.map((item, i) => {
          const Icon = (item.icon && TIMELINE_ICONS[item.icon]) || Circle;
          return (
            <View key={i} style={styles.listRow}>
              <AppText variant="mono" color={colors.textMuted} style={{ width: 44, fontSize: 11, lineHeight: 16, marginTop: 2 }}>
                {item.time}
              </AppText>
              <IconBox icon={Icon} label={item.title} size={14} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <AppText variant="callout" weight="medium" numberOfLines={2} style={{ fontSize: 14, lineHeight: 20 }}>
                  {item.title}
                </AppText>
                {item.note ? (
                  <AppText variant="callout" color={colors.textMuted} numberOfLines={2} selectable style={{ fontSize: 13, lineHeight: 18, marginTop: 1 }}>
                    {item.note}
                  </AppText>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
    </>
  );
}

function TableCardContent({ card }: { card: Extract<EveCard, { type: 'table' }> }) {
  const colWidth = card.headers.length > 3 ? 110 : undefined;
  return (
    <>
      {card.title ? (
        <Head icon={BarChart3} title={card.title} />
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={{ minWidth: card.headers.length * 96 }}>
          <View style={styles.tableHeader}>
            {card.headers.map((h, ci) => (
              <AppText key={ci} variant="caption" weight="semibold" numberOfLines={2} style={[styles.tableCell, colWidth ? { width: colWidth } : { flex: 1 }]}>
                {h}
              </AppText>
            ))}
          </View>
          {card.rows.map((row, ri) => (
            <View key={ri} style={[styles.tableRow, ri === card.rows.length - 1 ? null : styles.tableRowBorder]}>
              {card.headers.map((_, ci) => (
                <AppText
                  key={ci}
                  variant="callout"
                  color={ci === 0 ? colors.text : colors.textMuted}
                  weight={ci === 0 ? 'medium' : undefined}
                  numberOfLines={3}
                  style={[styles.tableCell, colWidth ? { width: colWidth } : { flex: 1 }]}
                >
                  {row[ci] ?? ''}
                </AppText>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
    </>
  );
}

function ChecklistContent({ card }: { card: Extract<EveCard, { type: 'checklist' }> }) {
  return (
    <>
      {card.title ? (
        <Head icon={ListChecks} title={card.title} badge={`${card.items.filter((i) => i.checked).length}/${card.items.length}`} />
      ) : (
        <Head icon={ListChecks} title="Do odhaczenia" badge={`${card.items.filter((i) => i.checked).length}/${card.items.length}`} />
      )}
      <ChecklistItems items={card.items} interactive />
    </>
  );
}

function ProgressContent({ card }: { card: Extract<EveCard, { type: 'progress' }> }) {
  const pct = card.target > 0 ? Math.max(0, Math.min(100, Math.round((card.value / card.target) * 100))) : 0;
  const unit = card.unit ? ` ${card.unit}` : '';
  return (
    <>
      <Head icon={BarChart3} title={card.title ?? 'Postęp'} badge={`${pct}%`} />
      <View>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${pct}%`, backgroundColor: pct >= 100 ? colors.ok : colors.accent }]} />
        </View>
        <View style={styles.progressLabels}>
          <AppText variant="callout" weight="medium" style={{ fontSize: 14, lineHeight: 20 }}>
            {card.value}
            {unit} / {card.target}
            {unit}
          </AppText>
          {card.deadline ? (
            <AppText variant="mono" color={colors.textFaint} style={{ fontSize: 10, lineHeight: 16 }}>
              do: {card.deadline}
            </AppText>
          ) : null}
        </View>
      </View>
      {card.note ? (
        <AppText variant="callout" color={colors.textMuted} selectable style={{ lineHeight: 21, fontSize: 14 }}>
          {card.note}
        </AppText>
      ) : null}
    </>
  );
}

function LinkContent({ card, onOpenLink }: { card: Extract<EveCard, { type: 'link' }>; onOpenLink?: (u: string) => void }) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${card.title ?? card.url}. Otwiera ${card.domain ?? card.url}`}
      onPress={() => {
        haptic('select');
        onOpenLink?.(card.url);
      }}
    >
      <View style={styles.head}>
        <IconBox icon={Globe} label={card.domain ?? card.url} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText variant="callout" weight="semibold" numberOfLines={2} style={{ fontSize: 15, lineHeight: 21 }}>
            {card.title ?? card.url}
          </AppText>
          {card.domain ? (
            <AppText variant="mono" color={colors.accentText} numberOfLines={1} style={{ fontSize: 11, lineHeight: 16, letterSpacing: 0.4 }}>
              {card.domain}
            </AppText>
          ) : null}
        </View>
        <ExternalLink size={15} color={colors.textMuted} strokeWidth={2} />
      </View>
      {card.description ? (
        <AppText variant="callout" color={colors.textMuted} selectable style={{ lineHeight: 21, fontSize: 14 }}>
          {card.description}
        </AppText>
      ) : null}
    </Pressable>
  );
}

function RankingContent({ card, onCopyText }: { card: Extract<EveCard, { type: 'ranking' }>; onCopyText?: (t: string) => void }) {
  return (
    <>
      {card.title ? (
        <Head icon={Star} title={card.title} />
      ) : null}
      <View style={{ gap: space.sm }}>
        {card.items.map((item, i) => (
          <View key={i} style={styles.listRow}>
            <AppText variant="mono" color={colors.textMuted} style={{ width: 22, fontSize: 12, lineHeight: 18, marginTop: 1 }}>
              {item.rank ?? i + 1}.
            </AppText>
            <View style={{ flex: 1, minWidth: 0 }}>
              <AppText variant="callout" weight="medium" numberOfLines={2} style={{ fontSize: 14, lineHeight: 20 }}>
                {item.title}
              </AppText>
              {item.subtitle ? (
                <AppText variant="callout" color={colors.textMuted} numberOfLines={2} selectable style={{ fontSize: 13, lineHeight: 18, marginTop: 1 }}>
                  {item.subtitle}
                </AppText>
              ) : null}
            </View>
            {item.value ? (
              <Pressable
                accessibilityLabel={`${item.title}: ${item.value}. Długie naciśnięcie kopiuje.`}
                onLongPress={() => {
                  if (!onCopyText) return;
                  haptic('success');
                  onCopyText(item.value!);
                }}
                delayLongPress={350}
              >
                <AppText variant="callout" weight="medium" color={TONE_COLORS[item.tone ?? 'default']} numberOfLines={1} style={{ fontSize: 13, lineHeight: 18, maxWidth: 110 }}>
                  {item.value}
                </AppText>
              </Pressable>
            ) : null}
          </View>
        ))}
      </View>
    </>
  );
}

function ScoreContent({ card }: { card: Extract<EveCard, { type: 'score' }> }) {
  const live = (card.status ?? '').toUpperCase().includes('LIVE') || (card.status ?? '').toUpperCase().includes('NA ŻYWO');
  return (
    <>
      <View style={styles.scoreRow}>
        <View style={styles.scoreTeam}>
          <AppText variant="callout" weight="semibold" numberOfLines={2} center style={{ fontSize: 14, lineHeight: 19 }}>
            {card.home}
          </AppText>
        </View>
        <View style={styles.scoreBox}>
          <AppText variant="title" weight="bold" style={{ fontSize: 22, lineHeight: 28 }}>
            {card.homeScore} : {card.awayScore}
          </AppText>
          {live ? (
            <View style={[styles.badge, { borderColor: colors.accent }]}>
              <AppText variant="mono" color={colors.accentText} uppercase style={{ fontSize: 10, lineHeight: 14, letterSpacing: 0.8 }}>
                {card.minute !== undefined ? `LIVE · ${card.minute}'` : 'LIVE'}
              </AppText>
            </View>
          ) : card.status || card.minute !== undefined ? (
            <AppText variant="mono" color={colors.textMuted} numberOfLines={1} style={{ fontSize: 10, lineHeight: 14 }}>
              {card.minute !== undefined ? `${card.minute}'` : ''} {card.status ?? ''}
            </AppText>
          ) : null}
        </View>
        <View style={styles.scoreTeam}>
          <AppText variant="callout" weight="semibold" numberOfLines={2} center style={{ fontSize: 14, lineHeight: 19 }}>
            {card.away}
          </AppText>
        </View>
      </View>
      {card.note ? (
        <AppText variant="callout" color={colors.textMuted} selectable style={{ lineHeight: 21, fontSize: 14 }}>
          {card.note}
        </AppText>
      ) : null}
    </>
  );
}

function ReminderContent({ card }: { card: Extract<EveCard, { type: 'reminder' }> }) {
  const when = new Date(card.at);
  const label = Number.isFinite(when.getTime())
    ? when.toLocaleString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
    : '';
  const past = card.at < Date.now();
  return (
    <>
      <Head icon={Bell} title={card.title} subtitle={label || undefined} badge={past ? 'PO MINIE' : 'PRZYPOMNIENIE'} />
      {card.note ? (
        <AppText variant="callout" color={colors.textMuted} selectable style={{ lineHeight: 21, fontSize: 14 }}>
          {card.note}
        </AppText>
      ) : null}
      {!past ? (
        <AppText variant="mono" color={colors.textFaint} style={{ fontSize: 10, lineHeight: 14 }}>
          zaplanowane lokalnie w EVE — powiadomienie zadziała także po restarcie telefonu
        </AppText>
      ) : null}
    </>
  );
}

/* ----------------------------------- export ----------------------------------- */

export type EveCardViewProps = {
  card: EveCard;
  /** opens https links (source footer, open actions, link cards) */
  onOpenLink?: (url: string) => void;
  /** copies text (tile long-press, copy actions) */
  onCopyText?: (text: string) => void;
};

/** Renders one validated card from the ```eve-card protocol. */
export function EveCardView({ card, onOpenLink, onCopyText }: EveCardViewProps) {
  switch (card.type) {
    case 'weather':
      return (
        <CardShell card={card} onOpenLink={onOpenLink} onCopyText={onCopyText}>
          <WeatherContent card={card} onCopyText={onCopyText} />
        </CardShell>
      );
    case 'file':
      return (
        <CardShell card={card} onOpenLink={onOpenLink} onCopyText={onCopyText}>
          <FileContent card={card} />
        </CardShell>
      );
    case 'location':
      return (
        <CardShell card={card} onOpenLink={onOpenLink} onCopyText={onCopyText}>
          <LocationContent card={card} onOpenLink={onOpenLink} onCopyText={onCopyText} />
        </CardShell>
      );
    case 'stats':
      return (
        <CardShell card={card} onOpenLink={onOpenLink} onCopyText={onCopyText}>
          <StatsContent card={card} onCopyText={onCopyText} />
        </CardShell>
      );
    case 'note':
      return (
        <CardShell card={card} onOpenLink={onOpenLink} onCopyText={onCopyText}>
          <NoteContent card={card} />
        </CardShell>
      );
    case 'steps':
      return (
        <CardShell card={card} onOpenLink={onOpenLink} onCopyText={onCopyText}>
          <StepsContent card={card} />
        </CardShell>
      );
    case 'timeline':
      return (
        <CardShell card={card} onOpenLink={onOpenLink} onCopyText={onCopyText}>
          <TimelineContent card={card} />
        </CardShell>
      );
    case 'table':
      return (
        <CardShell card={card} onOpenLink={onOpenLink} onCopyText={onCopyText}>
          <TableCardContent card={card} />
        </CardShell>
      );
    case 'checklist':
      return (
        <CardShell card={card} onOpenLink={onOpenLink} onCopyText={onCopyText}>
          <ChecklistContent card={card} />
        </CardShell>
      );
    case 'progress':
      return (
        <CardShell card={card} onOpenLink={onOpenLink} onCopyText={onCopyText}>
          <ProgressContent card={card} />
        </CardShell>
      );
    case 'link':
      return (
        <CardShell card={card} onOpenLink={onOpenLink} onCopyText={onCopyText}>
          <LinkContent card={card} onOpenLink={onOpenLink} />
        </CardShell>
      );
    case 'ranking':
      return (
        <CardShell card={card} onOpenLink={onOpenLink} onCopyText={onCopyText}>
          <RankingContent card={card} onCopyText={onCopyText} />
        </CardShell>
      );
    case 'score':
      return (
        <CardShell card={card} onOpenLink={onOpenLink} onCopyText={onCopyText}>
          <ScoreContent card={card} />
        </CardShell>
      );
    case 'reminder':
      return (
        <CardShell card={card} onOpenLink={onOpenLink} onCopyText={onCopyText}>
          <ReminderContent card={card} />
        </CardShell>
      );
    default:
      return null;
  }
}

const styles = StyleSheet.create({
  shell: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.stroke,
    padding: space.lg,
    gap: space.md,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.stroke,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.stroke,
    backgroundColor: colors.surfaceRaised,
  },
  weatherMain: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: space.xs },
  alertRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: 'rgba(255,176,32,0.10)',
    borderRadius: radius.chip,
    borderWidth: 1,
    borderColor: 'rgba(255,176,32,0.35)',
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  metricRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  metricTile: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.chip,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.stroke,
    minWidth: 72,
    gap: 1,
  },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  metricTileWide: {
    flexGrow: 1,
    flexBasis: '44%',
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.chip,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.stroke,
    gap: 1,
  },
  sparkline: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 26 },
  sparkBar: { width: 5, borderRadius: 2.5 },
  hourlyRow: { gap: space.sm, paddingVertical: 2 },
  hourlyChip: {
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: space.sm,
    borderRadius: radius.chip,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.stroke,
    minWidth: 52,
  },
  dailyRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  dailyTile: {
    alignItems: 'center',
    gap: 2,
    flexGrow: 1,
    flexBasis: '28%',
    paddingHorizontal: space.sm,
    paddingVertical: space.sm,
    borderRadius: radius.chip,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.stroke,
  },
  sunRow: { flexDirection: 'row', gap: space.lg },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.stroke,
    paddingTop: space.sm,
  },
  footerItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  detailsHead: { flexDirection: 'row', alignItems: 'center', minHeight: 24 },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.stroke,
  },
  listRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  checkbox: {
    width: 16,
    height: 16,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.strokeStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 3,
  },
  checkboxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  stepNum: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.stroke,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  tableHeader: {
    flexDirection: 'row',
    gap: space.sm,
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.chip,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    marginBottom: space.xs,
  },
  tableRow: { flexDirection: 'row', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm },
  tableRowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.stroke },
  tableCell: { minWidth: 0 },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.stroke,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 3 },
  progressLabels: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.sm },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  scoreTeam: { flex: 1, minWidth: 0 },
  scoreBox: { alignItems: 'center', gap: 4 },
  thumb: { width: 34, height: 34, borderRadius: 11, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.stroke },
});