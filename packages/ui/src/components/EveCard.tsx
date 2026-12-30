import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  BarChart3,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  FileText,
  MapPin,
  Moon,
  Sparkles,
  Sun,
  Wind,
  type LucideIcon,
} from 'lucide-react-native';
import { formatCoords, type EveCard, type StatsTone, type WeatherIcon } from '@eve/core';
import { colors, radius, space } from '../tokens';
import { AppText } from './AppText';

/**
 * Native renderers for the ```eve-card protocol (see packages/core/src/cards.ts). The model
 * supplies a few tokens of data; EVE owns the look — Nothing-style black cards, mono labels,
 * red only for state. Unknown/broken blocks never reach here (the parser falls back to code).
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

function formatSize(size: string | number | undefined): string {
  if (size === undefined) return '';
  if (typeof size === 'string') return size;
  if (!Number.isFinite(size) || size <= 0) return '';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} kB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function Shell({ children }: { children: ReactNode }) {
  return <View style={styles.shell}>{children}</View>;
}

function Head({ icon: Icon, iconColor, title, subtitle, badge }: { icon: LucideIcon; iconColor?: string; title: string; subtitle?: string; badge?: string }) {
  return (
    <View style={styles.head}>
      <View style={styles.iconBox}>
        <Icon size={17} color={iconColor ?? colors.text} strokeWidth={2} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="callout" weight="semibold" numberOfLines={1} style={{ fontSize: 15, lineHeight: 21 }}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" color={colors.textMuted} numberOfLines={1} style={{ fontSize: 12, lineHeight: 17 }}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {badge ? (
        <View style={styles.badge}>
          <AppText variant="mono" color={colors.textMuted} uppercase style={{ fontSize: 10, lineHeight: 14, letterSpacing: 0.8 }}>
            {badge}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

function WeatherCard({ card }: { card: Extract<EveCard, { type: 'weather' }> }) {
  const Icon = WEATHER_ICONS[card.icon ?? 'cloudy'] ?? Cloud;
  const metrics: Array<{ label: string; value: string }> = [];
  if (card.feelsLike !== undefined) metrics.push({ label: 'Odczuwalna', value: `${Math.round(card.feelsLike)}°` });
  if (card.min !== undefined) metrics.push({ label: 'Min', value: `${Math.round(card.min)}°` });
  if (card.max !== undefined) metrics.push({ label: 'Maks', value: `${Math.round(card.max)}°` });
  if (card.precip !== undefined) metrics.push({ label: 'Opady', value: `${Math.round(card.precip)}%` });
  return (
    <Shell>
      <Head icon={Icon} title={card.location} subtitle={card.condition} badge="Pogoda" />
      <View style={styles.weatherMain}>
        <AppText variant="display" weight="bold" style={{ fontSize: 34, lineHeight: 40 }}>
          {Math.round(card.temp)}
          <AppText variant="title" color={colors.textMuted} style={{ fontSize: 18, lineHeight: 24 }}>
            °C
          </AppText>
        </AppText>
        <Icon size={30} color={colors.text} strokeWidth={1.7} />
      </View>
      {metrics.length > 0 ? (
        <View style={styles.metricRow}>
          {metrics.map((m) => (
            <View key={m.label} style={styles.metricTile}>
              <AppText variant="mono" color={colors.textMuted} uppercase style={{ fontSize: 10, lineHeight: 14, letterSpacing: 0.7 }}>
                {m.label}
              </AppText>
              <AppText variant="callout" weight="medium" style={{ fontSize: 14, lineHeight: 20 }}>
                {m.value}
              </AppText>
            </View>
          ))}
        </View>
      ) : null}
      {card.summary ? (
        <AppText variant="callout" color={colors.textMuted} style={{ lineHeight: 21, fontSize: 14 }}>
          {card.summary}
        </AppText>
      ) : null}
      {card.updated ? (
        <AppText variant="mono" color={colors.textFaint} style={{ fontSize: 10, lineHeight: 14, textAlign: 'right' }}>
          {card.updated}
        </AppText>
      ) : null}
    </Shell>
  );
}

function FileCard({ card }: { card: Extract<EveCard, { type: 'file' }> }) {
  const size = formatSize(card.size);
  const subtitle = [size, card.mime].filter(Boolean).join(' · ') || undefined;
  return (
    <Shell>
      <Head icon={FileText} title={card.name} subtitle={subtitle} badge="Plik" />
      {card.note ? (
        <AppText variant="callout" color={colors.textMuted} style={{ lineHeight: 21, fontSize: 14 }}>
          {card.note}
        </AppText>
      ) : null}
    </Shell>
  );
}

function LocationCard({ card }: { card: Extract<EveCard, { type: 'location' }> }) {
  const hasCoords = card.lat !== undefined && card.lon !== undefined;
  return (
    <Shell>
      <Head
        icon={MapPin}
        iconColor={colors.accentText}
        title={card.name}
        subtitle={hasCoords ? formatCoords(card.lat!, card.lon!) : undefined}
        badge="Miejsce"
      />
      {card.note ? (
        <AppText variant="callout" color={colors.textMuted} style={{ lineHeight: 21, fontSize: 14 }}>
          {card.note}
        </AppText>
      ) : null}
    </Shell>
  );
}

const TONE_COLORS: Record<StatsTone, string> = {
  default: colors.textMuted,
  ok: colors.ok,
  warn: colors.warn,
  accent: colors.accentText,
};

function StatsCard({ card }: { card: Extract<EveCard, { type: 'stats' }> }) {
  return (
    <Shell>
      {card.title ? (
        <AppText variant="callout" weight="semibold" style={{ fontSize: 15, lineHeight: 21 }}>
          {card.title}
        </AppText>
      ) : null}
      <View style={styles.metricGrid}>
        {card.items.map((item, i) => (
          <View key={`${item.label}-${i}`} style={styles.metricTileWide}>
            <AppText variant="mono" color={colors.textMuted} uppercase numberOfLines={1} style={{ fontSize: 10, lineHeight: 14, letterSpacing: 0.7 }}>
              {item.label}
            </AppText>
            <AppText variant="body" weight="semibold" numberOfLines={1} style={{ fontSize: 16, lineHeight: 22 }}>
              {item.value}
            </AppText>
            {item.hint ? (
              <AppText variant="caption" color={TONE_COLORS[item.tone ?? 'default']} numberOfLines={1} style={{ fontSize: 11, lineHeight: 16 }}>
                {item.hint}
              </AppText>
            ) : null}
          </View>
        ))}
      </View>
    </Shell>
  );
}

function NoteCard({ card }: { card: Extract<EveCard, { type: 'note' }> }) {
  return (
    <Shell>
      <Head icon={Sparkles} title={card.title ?? 'Notatka'} badge={card.badge} />
      <AppText variant="callout" style={{ lineHeight: 21, fontSize: 14 }}>
        {card.text}
      </AppText>
    </Shell>
  );
}

/** Renders one validated card from the ```eve-card protocol. */
export function EveCardView({ card }: { card: EveCard }) {
  switch (card.type) {
    case 'weather':
      return <WeatherCard card={card} />;
    case 'file':
      return <FileCard card={card} />;
    case 'location':
      return <LocationCard card={card} />;
    case 'stats':
      return <StatsCard card={card} />;
    case 'note':
      return <NoteCard card={card} />;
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
});