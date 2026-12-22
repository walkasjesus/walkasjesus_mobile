import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync, CryptoDigestAlgorithm, digestStringAsync, randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import type { OfflineStorage } from './offline';

const keys = new Map<string, Promise<AESEncryptionKey>>();
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const digest = (value: string) => digestStringAsync(CryptoDigestAlgorithm.SHA256, value);

function directory(namespace: string) { return new Directory(Paths.cache, 'waj-offline-v1', namespace); }
function encryptionKey(namespace: string, create: boolean): Promise<AESEncryptionKey> {
  const existing = keys.get(namespace);
  if (existing) return existing;
  const pending = (async () => {
    const name = `waj_offline_${namespace}`;
    const saved = await SecureStore.getItemAsync(name);
    if (saved) return AESEncryptionKey.import(saved, 'hex');
    const folder = directory(namespace);
    if (!create || (folder.exists && folder.list().length)) throw new Error('The saved-copy key is unavailable.');
    const generated = await AESEncryptionKey.generate();
    await SecureStore.setItemAsync(name, await generated.encoded('hex'), {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    return generated;
  })();
  keys.set(namespace, pending);
  void pending.catch(() => { if (keys.get(namespace) === pending) keys.delete(namespace); });
  return pending;
}

export const offlineStorage: OfflineStorage = {
  async get(scope, key) {
    const namespace = await digest(scope);
    const file = new File(directory(namespace), `${await digest(key)}.cache`);
    if (!file.exists) return null;
    const secret = await encryptionKey(namespace, false);
    const plaintext = await aesDecryptAsync(AESSealedData.fromCombined(await file.bytes()), secret, {
      additionalData: encoder.encode(`${scope}\n${key}`),
    });
    return decoder.decode(plaintext);
  },
  async set(scope, key, value) {
    const namespace = await digest(scope);
    const secret = await encryptionKey(namespace, true);
    const folder = directory(namespace);
    folder.create({ intermediates: true, idempotent: true });
    const encrypted = await aesEncryptAsync(encoder.encode(value), secret, {
      additionalData: encoder.encode(`${scope}\n${key}`),
    });
    const temporary = new File(folder, `${randomUUID()}.tmp`);
    let moved = false;
    try {
      temporary.create();
      await temporary.write(await encrypted.combined());
      await temporary.move(new File(folder, `${await digest(key)}.cache`), { overwrite: true });
      moved = true;
    } finally {
      if (!moved && temporary.exists) temporary.delete();
    }
  },
  async clear(scope) {
    const namespace = await digest(scope);
    keys.delete(namespace);
    await SecureStore.deleteItemAsync(`waj_offline_${namespace}`);
    const folder = directory(namespace);
    if (folder.exists) folder.delete();
  },
};
