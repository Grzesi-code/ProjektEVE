import { Fragment, useMemo, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Check, Copy } from 'lucide-react-native';
import { useState } from 'react';
import { EVE_CARD_FENCE, parseEveCard, type EveCard } from '@eve/core';
import { colors, fonts, radius, space } from '../tokens';
import { haptic } from '../haptics';
import { AppText } from './AppText';
import { useEveTheme } from '../theme';
import { EveCardView } from './EveCard';

type ListItem = { text: string; level: number; ordered: boolean; checked?: boolean };

type Block =
  | { kind: 'code'; lang: string; code: string }
  /** a valid ```eve-card block, rendered natively */
  | { kind: 'card'; card: EveCard }
  /** an ```eve-card fence that is still streaming (incomplete JSON) — subtle skeleton */
  | { kind: 'cardPending' }
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'paragraph'; lines: string[] }
  | { kind: 'list'; items: ListItem[] }
  | { kind: 'quote'; lines: string[] }
  | { kind: 'table'; header: string[]; rows: string[][] }
  | { kind: 'divider' };

/** Table row candidate: starts or ends with a pipe (models emit both `| a | b` and `a | b`). */
function isTableRow(line: string): boolean {
  return /^\s*\|/.test(line) || /\|\s*$/.test(line);
}

/** Delimiter row under a table header: only pipes, dashes, colons and spaces, with at least one dash. */
const TABLE_DELIM = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

function isTableDelim(line: string): boolean {
  return line.includes('-') && TABLE_DELIM.test(line);
}

function splitTableRow(line: string): string[] {
  let t = line.trim();
  if (t.startsWith('|')) t = t.slice(1);
  if (t.endsWith('|')) t = t.slice(0, -1);
  return t.split('|').map((c) => c.trim());
}

function indentLevel(prefix: string): number {
  const spaces = prefix.replace(/\t/g, '    ').length;
  return Math.min(Math.floor(spaces / 2), 3);
}

/** `[ ] task` / `[x] done` → checkbox item. */
function parseTask(text: string): { text: string; checked?: boolean } {
  const m = text.match(/^\[([ xX])\]\s+(.*)$/);
  if (!m) return { text };
  return { text: m[2]!, checked: m[1]!.toLowerCase() === 'x' };
}

/** Minimal, dependency-free markdown block parser (enough for chat answers). */
export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    const fence = line.match(/^\s*```(\S*)\s*$/);
    if (fence) {
      const lang = fence[1] ?? '';
      const code: string[] = [];
      i += 1;
      let closed = false;
      while (i < lines.length) {
        if (/^\s*```\s*$/.test(lines[i]!)) {
          closed = true;
          break;
        }
        code.push(lines[i]!);
        i += 1;
      }
      i += 1; // skip closing fence (when there is one)
      const body = code.join('\n');
      if (lang === EVE_CARD_FENCE) {
        const card = parseEveCard(body);
        if (card) blocks.push({ kind: 'card', card });
        else if (!closed) blocks.push({ kind: 'cardPending' }); // still streaming — skeleton
        else blocks.push({ kind: 'code', lang: 'json', code: body }); // broken card → honest fallback
      } else {
        blocks.push({ kind: 'code', lang, code: body });
      }
      continue;
    }
    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      blocks.push({ kind: 'divider' });
      i += 1;
      continue;
    }
    const heading = line.match(/^\s*(#{1,6})\s+(.*)$/);
    if (heading) {
      blocks.push({ kind: 'heading', level: heading[1]!.length, text: heading[2]!.trim() });
      i += 1;
      continue;
    }
    if (/^\s*>\s?/.test(line)) {
      const quote: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i]!)) {
        quote.push(lines[i]!.replace(/^\s*>\s?/, ''));
        i += 1;
      }
      blocks.push({ kind: 'quote', lines: quote });
      continue;
    }
    // Tables: a row line followed by a `|---|---|` delimiter, then more row lines.
    if (line.includes('|') && i + 1 < lines.length && isTableDelim(lines[i + 1]!)) {
      const header = splitTableRow(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i]!.trim() !== '' && lines[i]!.includes('|') && !isTableDelim(lines[i]!)) {
        rows.push(splitTableRow(lines[i]!));
        i += 1;
      }
      blocks.push({ kind: 'table', header, rows });
      continue;
    }
    const bullet = /^(\s*)([-*+•])\s+(.*)$/;
    const numbered = /^(\s*)(\d+)[.)]\s+(.*)$/;
    if (bullet.test(line) || numbered.test(line)) {
      const items: ListItem[] = [];
      while (i < lines.length) {
        const l = lines[i]!;
        const b = l.match(bullet);
        const n = l.match(numbered);
        if (b) {
          const task = parseTask(b[3]!);
          items.push({ text: task.text, level: indentLevel(b[1] ?? ''), ordered: false, checked: task.checked });
          i += 1;
        } else if (n) {
          const task = parseTask(n[3]!);
          items.push({ text: task.text, level: indentLevel(n[1] ?? ''), ordered: true, checked: task.checked });
          i += 1;
        } else if (l.trim() === '' && i + 1 < lines.length && (bullet.test(lines[i + 1]!) || numbered.test(lines[i + 1]!))) {
          i += 1; // loose list
        } else break;
      }
      blocks.push({ kind: 'list', items });
      continue;
    }
    if (line.trim() === '') {
      i += 1;
      continue;
    }
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i]!.trim() !== '' &&
      !/^\s*```/.test(lines[i]!) &&
      !/^\s*#{1,6}\s+/.test(lines[i]!) &&
      !bullet.test(lines[i]!) &&
      !numbered.test(lines[i]!) &&
      !/^\s*>\s?/.test(lines[i]!) &&
      !(lines[i]!.includes('|') && i + 1 < lines.length && isTableDelim(lines[i + 1]!))
    ) {
      para.push(lines[i]!);
      i += 1;
    }
    if (para.length > 0) blocks.push({ kind: 'paragraph', lines: para });
    else i += 1;
  }
  return blocks;
}

const INLINE = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*\n]+\*|_[^_\n]+_|\[[^\]]+\]\([^)\s]+\))/g;

/** Inline markdown → nested Text nodes (bold, italic, code, links). */
export function renderInline(text: string, keyPrefix: string, opts: { monoSize?: number; codeFont?: string; linkColor?: string; onOpenLink?: (url: string) => void } = {}): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  let key = 0;
  for (const m of text.matchAll(INLINE)) {
    const idx = m.index ?? 0;
    if (idx > last) nodes.push(<Fragment key={`${keyPrefix}-t${key++}`}>{text.slice(last, idx)}</Fragment>);
    const token = m[0];
    if (token.startsWith('**') || token.startsWith('__')) {
      nodes.push(
        <AppText key={`${keyPrefix}-b${key++}`} variant="body" weight="bold">
          {token.slice(2, -2)}
        </AppText>,
      );
    } else if (token.startsWith('`')) {
      nodes.push(
        <AppText key={`${keyPrefix}-c${key++}`} variant="code" color={colors.text} style={[styles.inlineCode, opts.monoSize ? { fontSize: opts.monoSize, lineHeight: opts.monoSize + 6 } : null]}>
          {token.slice(1, -1)}
        </AppText>,
      );
    } else if (token.startsWith('[')) {
      const link = token.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
      const label = link?.[1] ?? token;
      const url = link?.[2] ?? '';
      nodes.push(
        <AppText
          key={`${keyPrefix}-l${key++}`}
          variant="body"
          color={opts.linkColor ?? colors.accentText}
          onPress={url ? () => opts.onOpenLink?.(url) : undefined}
          suppressHighlighting
          style={{ textDecorationLine: 'underline' }}
        >
          {label}
        </AppText>,
      );
    } else {
      nodes.push(
        <AppText key={`${keyPrefix}-i${key++}`} variant="body" style={{ fontStyle: 'italic' }}>
          {token.slice(1, -1)}
        </AppText>,
      );
    }
    last = idx + token.length;
  }
  if (last < text.length) nodes.push(<Fragment key={`${keyPrefix}-t${key++}`}>{text.slice(last)}</Fragment>);
  return nodes;
}

function CodeBlock({ lang, code, onCopy }: { lang: string; code: string; onCopy?: (code: string) => void }) {
  const [copied, setCopied] = useState(false);
  const { scale } = useEveTheme();
  return (
    <View style={styles.code}>
      <View style={styles.codeHeader}>
        <AppText variant="mono" color={colors.textMuted} uppercase style={{ fontSize: 11, lineHeight: 15, letterSpacing: 0.6 }}>
          {lang || 'kod'}
        </AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Kopiuj kod"
          hitSlop={10}
          onPress={() => {
            haptic('success');
            onCopy?.(code);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          style={styles.copyBtn}
        >
          {copied ? <Check size={13} color={colors.ok} strokeWidth={2.2} /> : <Copy size={13} color={colors.text} strokeWidth={2} />}
          <AppText variant="mono" style={{ fontSize: 11, lineHeight: 15, color: copied ? colors.ok : colors.text }}>
            {copied ? 'SKOPIOWANO' : 'KOPIUJ'}
          </AppText>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ padding: space.md }}>
        <AppText variant="code" style={{ fontSize: Math.round(13 * scale * 10) / 10, lineHeight: Math.round(20 * scale) }}>
          {code}
        </AppText>
      </ScrollView>
    </View>
  );
}

/** Markdown table: equal-width columns, hairline rows, semibold header. */
function TableView({ header, rows }: { header: string[]; rows: string[][] }) {
  return (
    <View style={styles.table}>
      <View style={styles.tableHeader}>
        {header.map((cell, ci) => (
          <AppText key={ci} variant="caption" weight="semibold" numberOfLines={2} style={[styles.tableCell, { flex: 1 }]}>
            {cell}
          </AppText>
        ))}
      </View>
      {rows.map((row, ri) => (
        <View key={ri} style={[styles.tableRow, ri === rows.length - 1 ? null : styles.tableRowBorder]}>
          {header.map((_, ci) => (
            <AppText key={ci} variant="callout" color={colors.textMuted} style={[styles.tableCell, { flex: 1 }]}>
              {row[ci] ?? ''}
            </AppText>
          ))}
        </View>
      ))}
    </View>
  );
}

/** Skeleton shown while an ```eve-card fence is still streaming (ChatGPT-style "answer is useful while incomplete"). */
function CardPending() {
  return (
    <View style={styles.cardPending}>
      <View style={styles.pendingIcon} />
      <View style={{ flex: 1, gap: 6 }}>
        <View style={[styles.pendingLine, { width: '45%' }]} />
        <View style={[styles.pendingLine, { width: '70%' }]} />
      </View>
      <AppText variant="mono" color={colors.textFaint} uppercase style={{ fontSize: 10, lineHeight: 14, letterSpacing: 0.8 }}>
        KARTA…
      </AppText>
    </View>
  );
}

export type MarkdownProps = {
  text: string;
  onCopyCode?: (code: string) => void;
  onOpenLink?: (url: string) => void;
};

/** Renders an assistant answer in Nothing style: calm white type on black, mono code cards. */
export function Markdown({ text, onCopyCode, onOpenLink }: MarkdownProps) {
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  return (
    <View style={{ gap: space.md }}>
      {blocks.map((block, bi) => {
        switch (block.kind) {
          case 'code':
            return <CodeBlock key={bi} lang={block.lang} code={block.code} onCopy={onCopyCode} />;
          case 'divider':
            return <View key={bi} style={{ height: 1, backgroundColor: colors.stroke, marginVertical: space.xs }} />;
          case 'heading': {
            const isBig = block.level <= 2;
            return (
              <AppText key={bi} variant={isBig ? 'heading' : 'body'} weight="semibold" style={{ marginTop: bi === 0 ? 0 : space.xs }}>
                {renderInline(block.text, `h${bi}`, { onOpenLink })}
              </AppText>
            );
          }
          case 'quote':
            return (
              <View key={bi} style={styles.quote}>
                <AppText variant="callout" color={colors.textMuted}>
                  {renderInline(block.lines.join('\n'), `q${bi}`, { onOpenLink })}
                </AppText>
              </View>
            );
          case 'card':
            return <EveCardView key={bi} card={block.card} onOpenLink={onOpenLink} onCopyText={onCopyCode} />;
          case 'cardPending':
            return <CardPending key={bi} />;
          case 'table':
            return <TableView key={bi} header={block.header} rows={block.rows} />;
          case 'list':
            return (
              <View key={bi} style={{ gap: space.sm }}>
                {block.items.map((item, ii) => (
                  <View key={ii} style={[styles.listItem, item.level > 0 ? { paddingLeft: item.level * 14 } : null]}>
                    {item.checked !== undefined ? (
                      <View style={[styles.checkbox, item.checked ? styles.checkboxOn : null]}>
                        {item.checked ? <Check size={10} color={colors.white} strokeWidth={3.2} /> : null}
                      </View>
                    ) : item.ordered ? (
                      <AppText variant="mono" color={colors.textMuted} style={{ minWidth: Math.max(22 - item.level * 8, 14), lineHeight: 25 }}>
                        {ii + 1}.
                      </AppText>
                    ) : (
                      <View style={[styles.bullet, item.level > 0 ? styles.bulletSub : null]} />
                    )}
                    <AppText variant="body" style={styles.listText}>
                      {renderInline(item.text, `l${bi}-${ii}`, { onOpenLink })}
                    </AppText>
                  </View>
                ))}
              </View>
            );
          case 'paragraph':
          default:
            return (
              <AppText key={bi} variant="body" style={{ lineHeight: 25 }}>
                {renderInline(block.lines.join('\n'), `p${bi}`, { onOpenLink })}
              </AppText>
            );
        }
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  inlineCode: {
    backgroundColor: colors.surfaceRaised,
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 1,
    overflow: 'hidden',
  },
  code: {
    backgroundColor: colors.surface,
    borderRadius: radius.cardSmall,
    borderWidth: 1,
    borderColor: colors.stroke,
    overflow: 'hidden',
  },
  codeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.stroke,
  },
  copyBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4, paddingHorizontal: 6, borderRadius: 8 },
  quote: { borderLeftWidth: 2, borderLeftColor: colors.accent, paddingLeft: space.md },
  listItem: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  listText: { flex: 1, lineHeight: 25 },
  bullet: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: colors.accent, marginTop: 10, marginLeft: 4, marginRight: 5 },
  bulletSub: { width: 4, height: 4, borderRadius: 2, backgroundColor: colors.textFaint, marginTop: 11, marginLeft: 4.5, marginRight: 5.5 },
  checkbox: {
    width: 16,
    height: 16,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.strokeStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
    marginLeft: 2,
    marginRight: 4,
  },
  checkboxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  table: {
    backgroundColor: colors.surface,
    borderRadius: radius.cardSmall,
    borderWidth: 1,
    borderColor: colors.stroke,
    overflow: 'hidden',
  },
  tableHeader: {
    flexDirection: 'row',
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    gap: space.sm,
    backgroundColor: colors.surfaceRaised,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.stroke,
  },
  tableRow: { flexDirection: 'row', paddingHorizontal: space.md, paddingVertical: space.sm, gap: space.sm },
  tableRowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.stroke },
  tableCell: { minWidth: 0 },
  cardPending: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.stroke,
    borderStyle: 'dashed',
    padding: space.lg,
  },
  pendingIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.stroke,
  },
  pendingLine: { height: 8, borderRadius: 4, backgroundColor: colors.surfaceRaised },
});
