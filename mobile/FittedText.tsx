import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { StyleProp, TextStyle, ViewStyle } from 'react-native';
import { fitTextScale } from './fitText';
import { Text } from './ReadableText';

type Props = {
  text: string;
  style: StyleProp<TextStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  lines: number;
  brand?: boolean;
  heading?: boolean;
  widthLimit?: number;
  onHeightChange?: (height: number) => void;
  onNaturalSizeChange?: (width: number, height: number) => void;
};

export default function FittedText({ text, style, containerStyle, lines, brand, heading, widthLimit,
  onHeightChange, onNaturalSizeChange }: Props) {
  const [availableWidth, setAvailableWidth] = useState(0);
  const [naturalWidth, setNaturalWidth] = useState(0);
  const textStyle = StyleSheet.flatten(style);
  const scale = fitTextScale(availableWidth, naturalWidth);

  return (
    <View style={[styles.container, naturalWidth > 0 && { width: widthLimit ?? naturalWidth }, containerStyle]}
      onLayout={(event) => setAvailableWidth(event.nativeEvent.layout.width)}>
      <View style={styles.measure} pointerEvents="none" accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants" aria-hidden>
        <Text brand={brand} style={[style, styles.measureText]}
          onLayout={(event) => {
            const { width, height } = event.nativeEvent.layout;
            setNaturalWidth(width);
            onNaturalSizeChange?.(width, height);
          }}>{text}</Text>
      </View>
      <Text brand={brand} accessibilityRole={heading ? 'header' : undefined}
        numberOfLines={lines} style={[style, {
          fontSize: (textStyle?.fontSize ?? 14) * scale,
          ...(textStyle?.letterSpacing !== undefined ? { letterSpacing: textStyle.letterSpacing * scale } : {}),
        }]}
        onLayout={(event) => onHeightChange?.(event.nativeEvent.layout.height)}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexShrink: 1, maxWidth: '100%', overflow: 'hidden' },
  measure: { position: 'absolute', width: 10000, opacity: 0 },
  measureText: { alignSelf: 'flex-start' },
});
