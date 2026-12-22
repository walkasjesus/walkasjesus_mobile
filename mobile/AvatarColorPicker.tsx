import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { GestureResponderEvent } from 'react-native';
import type { Language } from './catalog';
import { avatarColorHex, avatarColorValues } from './avatarColors';
import type { AvatarColor } from './avatarColors';
import { Text } from './ReadableText';
import { theme } from './theme';

const copy = {
  en: { h: 'Hue', s: 'Color intensity', v: 'Light / dark', less: 'Decrease {label}', more: 'Increase {label}',
    colors: ['Gold', 'Green', 'Blue', 'Purple', 'Red', 'Orange', 'Black', 'White'] },
  nl: { h: 'Kleurtint', s: 'Kleurintensiteit', v: 'Licht / donker', less: '{label} verlagen', more: '{label} verhogen',
    colors: ['Goud', 'Groen', 'Blauw', 'Paars', 'Rood', 'Oranje', 'Zwart', 'Wit'] },
};
const presets = ['#705938', '#24713c', '#285c94', '#754787', '#a82f2f', '#a35900', '#222222', '#ffffff'];

function ColorSlider({ label, value, max, colors, disabled, onChange, language }: {
  label: string; value: number; max: number; colors: string[]; disabled: boolean; language: Language;
  onChange: (value: number) => void;
}) {
  const [width, setWidth] = useState(1);
  const t = copy[language];
  const change = (amount: number) => onChange(Math.min(max, Math.max(0, value + amount)));
  const touch = (event: GestureResponderEvent) => onChange(Math.min(1, Math.max(0, event.nativeEvent.locationX / width)) * max);
  return <View style={styles.field}>
    <Text style={styles.label}>{label}</Text>
    <View style={styles.row}>
      <Pressable accessibilityRole="button" accessibilityLabel={t.less.replace('{label}', label)} disabled={disabled}
        onPress={() => change(-max / 20)} style={styles.adjust}><Text style={styles.label}>−</Text></Pressable>
      <View accessible accessibilityRole="adjustable" accessibilityLabel={label}
        accessibilityState={{ disabled }} accessibilityValue={{ min: 0, max, now: Math.round(value) }}
        aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.round(value)} aria-disabled={disabled}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(event) => {
          if (!disabled) change(event.nativeEvent.actionName === 'increment' ? max / 20 : -max / 20);
        }} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => !disabled} onResponderGrant={touch} onResponderMove={touch}
        style={styles.track}>
        <View pointerEvents="none" style={styles.gradient}>{colors.map((color, index) =>
          <View key={index} style={{ flex: 1, backgroundColor: color }} />)}</View>
        <View pointerEvents="none" style={[styles.thumb, { left: Math.max(0, Math.min(width - 22, value / max * width - 11)) }]} />
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={t.more.replace('{label}', label)} disabled={disabled}
        onPress={() => change(max / 20)} style={styles.adjust}><Text style={styles.label}>+</Text></Pressable>
    </View>
  </View>;
}

export default function AvatarColorPicker({ value, onChange, language, disabled }: {
  value: string; onChange: (color: string) => void; language: Language; disabled: boolean;
}) {
  const [color, setColor] = useState(() => avatarColorValues(value));
  useEffect(() => { setColor((current) => avatarColorHex(current) === value.toLowerCase() ? current : avatarColorValues(value)); }, [value]);
  function choose(next: AvatarColor) { setColor(next); onChange(avatarColorHex(next)); }
  return <View style={styles.field}>
    <View style={styles.presets}>{presets.map((hex, index) => <Pressable key={hex} accessibilityRole="radio"
      accessibilityLabel={copy[language].colors[index]} accessibilityState={{ checked: value.toLowerCase() === hex, disabled }}
      aria-checked={value.toLowerCase() === hex} disabled={disabled} onPress={() => choose(avatarColorValues(hex))}
      style={[styles.swatch, { backgroundColor: hex }, value.toLowerCase() === hex && styles.selected]} />)}</View>
    {(['h', 's', 'v'] as const).map((axis) => <ColorSlider key={axis} language={language} label={copy[language][axis]}
      value={color[axis]} max={axis === 'h' ? 360 : 100} disabled={disabled}
      onChange={(amount) => choose({ ...color, [axis]: amount })}
      colors={Array.from({ length: 32 }, (_, index) => avatarColorHex({
        ...(axis === 'h' ? { h: color.h, s: 100, v: 100 } : color), [axis]: index / 31 * (axis === 'h' ? 360 : 100),
      }))} />)}
  </View>;
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { color: theme.heading, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  adjust: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: theme.goldDark, alignItems: 'center', justifyContent: 'center' },
  track: { flex: 1, height: 44, justifyContent: 'center' },
  gradient: { flexDirection: 'row', height: 20, borderRadius: 10, overflow: 'hidden' },
  thumb: { position: 'absolute', top: 10, width: 22, height: 24, borderRadius: 12, borderWidth: 3, borderColor: theme.heading, backgroundColor: 'transparent' },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  swatch: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: theme.line },
  selected: { borderWidth: 4, borderColor: theme.goldDark },
});
