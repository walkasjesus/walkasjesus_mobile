import { Pressable, StyleSheet, View } from 'react-native';
import { bibleIds } from './catalog';
import type { BibleId, Language } from './catalog';
import { Text } from './ReadableText';
import { theme } from './theme';
import { CheckIndicator } from './StatusIndicators';

export type BiblePreference = BibleId | 'kjv';
export const bibleChoices: readonly BiblePreference[] = [...bibleIds, 'kjv'];
export const bibleNames: Record<BiblePreference, string> = {
  openvertaling: 'OpenVertaling',
  'openvertaling-parafrase': 'OpenVertaling Parafrase',
  statenvertaling: 'Statenvertaling',
  asv: 'American Standard Version (ASV)',
  kjv: 'King James Version (KJV)',
};

const copy = {
  en: {
    loading: 'Checking KJV availability…',
    unavailable: 'KJV is unavailable in your location or on this server.',
  },
  nl: {
    loading: 'Beschikbaarheid van KJV controleren…',
    unavailable: 'KJV is niet beschikbaar op jouw locatie of op deze server.',
  },
};

type Props = {
  bible: BiblePreference;
  language: Language;
  settingsReady: boolean;
  kjvAvailable: boolean | null;
  onChoose: (id: BiblePreference) => void;
};

export default function BibleSelector({ bible, language, settingsReady, kjvAvailable, onChoose }: Props) {
  return (
    <View>
      {bibleChoices.map((id) => {
        const disabled = !settingsReady || (id === 'kjv' && !kjvAvailable);
        return (
          <Pressable key={id} onPress={() => onChoose(id)} accessibilityRole="radio"
            aria-checked={bible === id} accessibilityLabel={bibleNames[id]}
            disabled={disabled} accessibilityState={{ checked: bible === id, disabled }} style={styles.link}>
            <CheckIndicator checked={bible === id} round /><Text style={styles.linkText}>{bibleNames[id]}</Text>
          </Pressable>
        );
      })}
      {kjvAvailable === null || !kjvAvailable ? (
        <Text style={styles.bodyText}>{kjvAvailable === null ? copy[language].loading : copy[language].unavailable}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  link: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10 },
  linkText: { color: theme.goldDark, fontSize: 15, letterSpacing: 1, textDecorationLine: 'underline', flex: 1 },
  bodyText: { color: theme.ink, fontSize: 15, lineHeight: 23 },
});
