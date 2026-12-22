import { StyleSheet } from 'react-native';
import { theme } from './theme';

export const interactionStyles = StyleSheet.create({
  bar: {
    width: '100%', minHeight: 48, paddingHorizontal: 14, paddingVertical: 10,
    flexDirection: 'row', alignItems: 'center', gap: 10,
    borderWidth: 1, borderColor: theme.line, borderRadius: 9, backgroundColor: '#faf8f2',
  },
  barLabel: { flex: 1, color: theme.heading, fontSize: 13, letterSpacing: 1, textTransform: 'uppercase' },
  barIcon: { color: theme.goldDark, fontSize: 19, textAlign: 'center', width: 24 },
  done: { backgroundColor: '#e5eee4', borderColor: '#abc6aa' },
  doneText: { color: '#315b37' },
  skipped: { backgroundColor: '#eeeeee', borderColor: '#a0a0a0' },
  skippedText: { color: '#626262' },
  disabled: { opacity: 0.65 },
});
