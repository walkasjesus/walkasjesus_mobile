import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

export async function readSetting(key: string): Promise<string | null> {
  return Platform.OS === 'web' ? localStorage.getItem(key) : SecureStore.getItemAsync(key);
}

export async function writeSetting(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') localStorage.setItem(key, value);
  else await SecureStore.setItemAsync(key, value);
}
