import { StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import { replyExcerpt } from './conversations';
import { Text } from './ReadableText';
import { theme } from './theme';

export default function ReplyQuote({ name, text, hasImage, language }: {
  name: string; text: string; hasImage: boolean; language: Language;
}) {
  const excerpt = replyExcerpt(text) || (hasImage ? language === 'nl' ? 'Foto' : 'Photo' : '');
  return <View style={styles.quote}>
    <Text numberOfLines={1} style={styles.author}>{name}</Text>
    <Text numberOfLines={2} ellipsizeMode="tail" style={styles.excerpt}>{excerpt}</Text>
  </View>;
}

const styles = StyleSheet.create({
  quote: { borderWidth: 1, borderLeftWidth: 4, borderColor: theme.line, borderLeftColor: theme.goldDark,
    borderRadius: 6, backgroundColor: '#faf8f2', paddingHorizontal: 9, paddingVertical: 6, gap: 3 },
  author: { color: theme.goldDark, fontSize: 12, fontWeight: '700' },
  excerpt: { color: theme.ink, fontSize: 13, lineHeight: 19 },
});
