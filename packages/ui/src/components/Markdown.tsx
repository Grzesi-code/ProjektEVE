import { Fragment, useMemo, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Check, Copy } from 'lucide-react-native';
import { useState } from 'react';
import { colors, fonts, radius, space } from '../tokens';
import { haptic } from '../haptics';
import { AppText } from './AppText';
import { useEveTheme } from '../theme';

type Block =
  | { kind: 'code'; lang: string; code: string }
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'paragraph'; lines: string[] }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'quote'; lines: string[] }
  | { kind: 'divider' };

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
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i]!)) {
        code.push(lines[i]!);
        i += 1;
      }
      i += 1; // skip closing fence
      blocks.push({ kind: 'code', lang, code: code.join('\n') });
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
    const bullet = /^\s*[-*+•]\s+(.*)$/;
    const numbered = /^\s*(\d+)[.)]\s+(.*)$/;
    if (bullet.test(line) || numbered.test(line)) {
      const ordered = numbered.test(line);
      const items: string[] = [];
      while (i < lines.length) {
        const l = lines[i]!;
        const b = l.match(bullet);
        const n = l.match(numbered);
        if (ordered && n) {
          items.push(n[2]!);
          i += 1;
        } else if (!ordered && b) {
          items.push(b[1]!);
          i += 1;
        } else if (l.trim() === '' && i + 1 < lines.length && (ordered ? numbered.test(lines[i + 1]!) : bullet.test(lines[i + 1]!))) {
          i += 1; // loose list
        } else break;
      }
      blocks.push({ kind: 'list', ordered, items });
      continue;
    }
    if (line.trim() === '') {
      i += 1;
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i]!.trim() !== '' && !/^\s*```/.test(lines[i]!) && !/^\s*#{1,6}\s+/.test(lines[i]!) && !bullet.test(lines[i]!) && !numbered.test(lines[i]!) && !/^\s*>\s?/.test(lines[i]!)) {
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
          case 'list':
            return (
              <View key={bi} style={{ gap: space.sm }}>
                {block.items.map((item, ii) => (
                  <View key={ii} style={styles.listItem}>
                    {block.ordered ? (
                      <AppText variant="mono" color={colors.textMuted} style={{ minWidth: 22, lineHeight: 25 }}>
                        {ii + 1}.
                      </AppText>
                    ) : (
                      <View style={styles.bullet} />
                    )}
                    <AppText variant="body" style={styles.listText}>
                      {renderInline(item, `l${bi}-${ii}`, { onOpenLink })}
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
});
