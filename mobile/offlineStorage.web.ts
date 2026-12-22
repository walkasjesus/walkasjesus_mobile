import type { OfflineStorage } from './offline';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const keys = new Map<string, Promise<CryptoKey>>();
let database: Promise<IDBDatabase> | null = null;

function open() {
  if (!database) {
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open('waj-offline-v1', 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('keys');
        request.result.createObjectStore('entries', { keyPath: 'id' }).createIndex('scope', 'scope');
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    void database.catch(() => { database = null; });
  }
  return database;
}
async function operation<T>(store: string, mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, mode);
    const request = action(transaction.objectStore(store));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = transaction.onabort = () => reject(transaction.error ?? request.error ?? new Error('Offline transaction failed.'));
  });
}
async function digest(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
function encryptionKey(namespace: string, create: boolean): Promise<CryptoKey> {
  const existing = keys.get(namespace);
  if (existing) return existing;
  const pending = (async () => {
    const saved: unknown = await operation('keys', 'readonly', (store) => store.get(namespace));
    if (saved instanceof CryptoKey) return saved;
    if (saved !== undefined || !create) throw new Error('The saved-copy key is unavailable.');
    const generated = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    await operation('keys', 'readwrite', (store) => store.put(generated, namespace));
    return generated;
  })();
  keys.set(namespace, pending);
  void pending.catch(() => { if (keys.get(namespace) === pending) keys.delete(namespace); });
  return pending;
}

export const offlineStorage: OfflineStorage = {
  async get(scope, key) {
    const namespace = await digest(scope);
    const id = `${namespace}.${await digest(key)}`;
    const saved: unknown = await operation('entries', 'readonly', (store) => store.get(id));
    if (saved === undefined) return null;
    if (saved === null || typeof saved !== 'object' ||
        !('iv' in saved) || !(saved.iv instanceof Uint8Array) ||
        !('data' in saved) || !(saved.data instanceof ArrayBuffer) ||
        !('scope' in saved) || saved.scope !== namespace) throw new Error('Invalid encrypted offline copy.');
    const plaintext = await crypto.subtle.decrypt({
      name: 'AES-GCM', iv: new Uint8Array(saved.iv), additionalData: encoder.encode(`${scope}\n${key}`),
    }, await encryptionKey(namespace, false), saved.data);
    return decoder.decode(plaintext);
  },
  async set(scope, key, value) {
    const namespace = await digest(scope);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encrypted = await crypto.subtle.encrypt({
      name: 'AES-GCM', iv, additionalData: encoder.encode(`${scope}\n${key}`),
    }, await encryptionKey(namespace, true), encoder.encode(value));
    const id = `${namespace}.${await digest(key)}`;
    await operation('entries', 'readwrite', (store) => store.put({
      id, scope: namespace, iv, data: encrypted,
    }));
  },
  async clear(scope) {
    const namespace = await digest(scope);
    keys.delete(namespace);
    const db = await open();
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(['keys', 'entries'], 'readwrite');
      transaction.objectStore('keys').delete(namespace);
      const entries = transaction.objectStore('entries');
      const cursor = entries.index('scope').openKeyCursor(IDBKeyRange.only(namespace));
      cursor.onsuccess = () => {
        if (cursor.result) { entries.delete(cursor.result.primaryKey); cursor.result.continue(); }
      };
      transaction.oncomplete = () => resolve();
      transaction.onerror = transaction.onabort = () => reject(transaction.error ?? new Error('Offline cleanup failed.'));
    });
  },
};
