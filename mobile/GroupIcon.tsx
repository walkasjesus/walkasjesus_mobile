import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Text } from './ReadableText';

type Props = { url: string | null };

export default function GroupIcon({ url }: Props) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  return (
    <View style={styles.icon} accessible={false}>
      {url && url !== failedUrl ? <Image source={{ uri: url }} style={styles.image} resizeMode="cover"
        onError={() => { console.warn('Group illustration could not be loaded'); setFailedUrl(url); }} /> :
        <Text brand style={styles.fallback} allowFontScaling={false}>👥</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  icon: { width: 32, height: 32, borderWidth: 2, borderColor: '#111', borderRadius: 16,
    overflow: 'hidden', backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  fallback: { fontSize: 18, textAlign: 'center' },
});
