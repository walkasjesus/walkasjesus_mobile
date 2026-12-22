import { Pressable, StyleSheet, View } from 'react-native';
import type { Progress } from './mediaInteractions';
import { interactionStyles } from './interactionStyles';
import { Text } from './ReadableText';
import { CheckIndicator } from './StatusIndicators';

type Props = {
  progress: Pick<Progress, 'can_write' | 'statuses'>;
  keys: string[];
  viewedLabel: string;
  skippedLabel: string;
  busy: boolean;
  stacked?: boolean;
  onChange: (keys: string[], status: 'viewed' | 'skipped' | 'pending') => void;
};

export default function CompletionControls({ progress, keys, viewedLabel, skippedLabel, busy, stacked = false, onChange }: Props) {
  const disabled = busy || !progress.can_write || !keys.length;
  return (
    <View style={[styles.row, stacked && styles.stacked]}>
      {(['viewed', 'skipped'] as const).map((status) => {
        const checked = keys.length > 0 && keys.every((key) => progress.statuses[key] === status);
        const label = status === 'viewed' ? viewedLabel : skippedLabel;
        return <Pressable key={status} accessibilityRole="checkbox" accessibilityLabel={label}
          accessibilityState={{ checked, disabled }} aria-checked={checked} disabled={disabled}
          onPress={() => onChange(keys, checked ? 'pending' : status)}
          style={[interactionStyles.bar, styles.choice, checked && (status === 'skipped' ? interactionStyles.skipped : interactionStyles.done),
            disabled && interactionStyles.disabled]}>
          <CheckIndicator checked={checked} status={status} />
          <Text style={[interactionStyles.barLabel, checked && (status === 'skipped' ? interactionStyles.skippedText : interactionStyles.doneText)]}>{label}</Text>
        </Pressable>;
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 6 },
  stacked: { flexDirection: 'column' },
  choice: { flex: 1, width: undefined, paddingHorizontal: 8, gap: 4 },
});
