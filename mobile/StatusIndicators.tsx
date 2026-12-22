import { StyleSheet, View } from 'react-native';
import { Text } from './ReadableText';
import { theme } from './theme';

export function CheckIndicator({ checked, round = false, status }: { checked: boolean; round?: boolean; status?: 'viewed' | 'skipped' }) {
  return <View accessible={false} style={[styles.check, round && styles.round, checked && styles.checked,
    status === 'viewed' && styles.viewed, status === 'skipped' && styles.skipped]}>
    {checked ? round ? <View style={styles.dot} /> :
      <Text brand allowFontScaling={false} style={[styles.tick, status === 'viewed' && styles.viewedText,
        status === 'skipped' && styles.skippedText]}>{status === 'skipped' ? '−' : '✓'}</Text> : null}
  </View>;
}

export function CornerBadge({ count, label }: { count: number; label?: string }) {
  return count > 0 ? <Text accessible={!!label} accessibilityLabel={label} pointerEvents="none"
    style={styles.badge}>{count}</Text> : null;
}

const styles = StyleSheet.create({
  check: { width: 21, height: 21, borderRadius: 5.25, borderWidth: 1.5, borderColor: theme.goldDark,
    backgroundColor: theme.surface, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  round: { borderRadius: 10.5 },
  checked: { backgroundColor: theme.softGold },
  viewed: { borderColor: '#315b37', backgroundColor: '#e5eee4' },
  skipped: { borderColor: '#727272', backgroundColor: '#eeeeee' },
  viewedText: { color: '#315b37' },
  skippedText: { color: '#626262' },
  tick: { color: theme.goldDark, fontSize: 16.5, lineHeight: 18, fontWeight: '700' },
  dot: { width: 9, height: 9, borderRadius: 4.5, backgroundColor: theme.goldDark },
  badge: { position: 'absolute', top: -9, right: -9, minWidth: 22, height: 22, borderRadius: 11,
    borderWidth: 1, borderColor: theme.surface, paddingHorizontal: 5, backgroundColor: theme.error,
    color: '#ffffff', fontWeight: '700', fontSize: 12, lineHeight: 20, textAlign: 'center', overflow: 'hidden', zIndex: 10 },
});
