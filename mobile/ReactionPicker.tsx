import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import { emoji, visibleReactionEmoji } from './mediaInteractions';
import { Text } from './ReadableText';
import { theme } from './theme';
import Avatar from './Avatar';
import type { AvatarData } from './Avatar';

type Props = {
  language: Language;
  reactions: Record<string, number>;
  ownReaction: string;
  canWrite: boolean;
  disabled: boolean;
  expanded: boolean;
  onExpand: () => void;
  onReact: (reaction: string) => void;
  onFocusReaction?: (reaction: string) => void;
  onBlurReaction?: (reaction: string) => void;
  showReadonlyPicker?: boolean;
  onlyUsed?: boolean;
  reactors?: { user_id: number; name: string | null; emoji: string }[];
  avatars?: Record<number, AvatarData>;
};

const copy = {
  en: { react: 'React with {emoji}', count: '{emoji}: {count} reactions', one: '{emoji}: 1 reaction',
    more: 'Show more emoji', fewer: 'Show fewer emoji' },
  nl: { react: 'Reageer met {emoji}', count: '{emoji}: {count} reacties', one: '{emoji}: 1 reactie',
    more: 'Toon meer emoji', fewer: 'Toon minder emoji' },
} as const;

export default function ReactionPicker({ language, reactions, ownReaction, canWrite, disabled, expanded,
  onExpand, onReact, onFocusReaction, onBlurReaction, showReadonlyPicker = false, onlyUsed = false, reactors = [], avatars = {} }: Props) {
  const t = copy[language];
  const [availableWidth, setAvailableWidth] = useState<number | null>(null);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const primary = visibleReactionEmoji(reactions, ownReaction, onlyUsed ? false : canWrite, availableWidth ?? Infinity, widths);

  function button(item: string) {
    const count = reactions[item] ?? 0;
    const selected = ownReaction === item;
    return <Pressable key={item} accessibilityRole="button" disabled={!canWrite || disabled}
      accessibilityLabel={`${t.react.replace('{emoji}', item)}. ${(count === 1 ? t.one : t.count)
        .replace('{emoji}', item).replace('{count}', String(count))}`}
      accessibilityState={{ selected, disabled: !canWrite || disabled }} aria-pressed={selected}
      onHoverIn={() => { if (count) onFocusReaction?.(item); }}
      onHoverOut={() => onBlurReaction?.(item)}
      onFocus={() => { if (count) onFocusReaction?.(item); }}
      onBlur={() => onBlurReaction?.(item)}
      onPress={() => onReact(item)}
      onLayout={(event) => {
        const width = event.nativeEvent.layout.width;
        setWidths((current) => current[item] === width ? current : { ...current, [item]: width });
      }}
      style={[styles.emoji, selected && styles.selected]}>
      <Text style={styles.emojiText}>{item}{count ? ` ${count}` : ''}</Text>
      {onlyUsed && count ? <View style={styles.avatars}>
        {reactors.filter((person) => person.emoji === item).slice(0, 3).map((person, index) =>
          <View key={person.user_id} style={index ? styles.overlap : undefined}>
            <Avatar name={person.name} data={avatars[person.user_id]} size={20} />
          </View>)}
      </View> : null}
    </Pressable>;
  }

  return <>
    <View style={styles.row}>
      <ScrollView horizontal showsHorizontalScrollIndicator style={styles.scroll} contentContainerStyle={styles.items}
        onLayout={(event) => setAvailableWidth(event.nativeEvent.layout.width)}>
        {primary.map(button)}
      </ScrollView>
      {!onlyUsed && (canWrite || showReadonlyPicker) ? <Pressable accessibilityRole="button"
        accessibilityLabel={expanded ? t.fewer : t.more} accessibilityState={{ expanded }} aria-expanded={expanded}
        onPress={onExpand} style={styles.emoji}>
        <Text style={styles.action}>{expanded ? '▲' : '▼'}</Text>
      </Pressable> : null}
    </View>
    {!onlyUsed && expanded ? <View style={styles.grid}>
      {emoji.filter((item) => !primary.includes(item)).map(button)}
    </View> : null}
  </>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minWidth: 0 },
  scroll: { flex: 1, flexShrink: 1, minWidth: 0, overflow: 'hidden' },
  items: { flexDirection: 'row', gap: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  emoji: { minWidth: 40, minHeight: 44, flexShrink: 0, flexDirection: 'row', justifyContent: 'center', alignItems: 'center',
    borderRadius: 8, padding: 3 },
  avatars: { flexDirection: 'row', alignItems: 'center', marginLeft: 4 },
  overlap: { marginLeft: -6, borderWidth: 1, borderColor: theme.surface, borderRadius: 11 },
  emojiText: { fontSize: 15, color: theme.ink },
  selected: { backgroundColor: '#eee8d6' },
  action: { color: theme.goldDark },
});
