export type OfflineStorage = {
  get: (scope: string, key: string) => Promise<string | null>;
  set: (scope: string, key: string, value: string) => Promise<void>;
  clear: (scope: string) => Promise<void>;
};

export type OfflineState = {
  offline: boolean; storageError: boolean; lastSync: number | null;
  appAdmin: boolean; dataRevision: number; expiredToken: string | null;
};
type Metadata = { generation: string; syncedAt: number; appAdmin: boolean };
type Scope = {
  id: string; base: string; token: string | null; metadata: Metadata | null;
  ready: Promise<void>; queue: Promise<void>; syncing: Promise<void> | null;
  checkedAt: number; epoch: number; closed: boolean; readable: boolean;
  controllers: Set<AbortController>; syncController: AbortController | null;
};
export type RequestOptions = { language?: string; signal?: AbortSignal; cacheResponse?: boolean; validate?: (value: unknown) => void };

export class GroupRequestError extends Error {
  readonly status: number;
  constructor(status: number) { super(`API request failed: ${status}`); this.status = status; }
}
export class NetworkUnavailableError extends Error {
  constructor() { super('The app server could not be reached.'); }
}
export class StaleDataError extends Error {
  constructor() { super('Account data changed; request the current version again.'); }
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function metadata(value: unknown): value is Metadata {
  return object(value) && typeof value.generation === 'string' && value.generation.length > 0 &&
    typeof value.syncedAt === 'number' && Number.isFinite(value.syncedAt) && typeof value.appAdmin === 'boolean';
}
function cacheable(path: string, token: string | null) {
  if (/^accounts\/export\/(?:\?|$)/.test(path)) return false;
  if (/^steps\/\d+\/songs\/(?:\?|$)/.test(path)) return false;
  if (/^(?:bible\/|media\/youtube\/|admin\/)/.test(path)) return false;
  if (/^groups\/\d+\/treatments\/\d+\/group-media\/\d+\/youtube\/(?:\?|$)/.test(path)) return false;
  if (/^groups\/\d+\/treatments\/\d+\/group-media\/\d+\/review\/(?:\?|$)/.test(path)) return false;
  return path === 'catalog/' || path.startsWith('groups/') ||
    (!!token && /^(?:accounts\/|private-conversations\/|calendar\/)/.test(path));
}

export class OfflineClient {
  private storage: OfflineStorage;
  private fetcher: typeof fetch;
  private scopes = new Map<string, Scope>();
  private active: string | null = null;
  private listeners = new Set<() => void>();
  private failedScopes = new Set<string>();
  private offlineCopies = new WeakSet<object>();
  private state: OfflineState = {
    offline: false, storageError: false, lastSync: null, appAdmin: false, dataRevision: 0, expiredToken: null,
  };

  constructor(storage: OfflineStorage, fetcher: typeof fetch = fetch) { this.storage = storage; this.fetcher = fetcher; }

  getState = () => this.state;
  isOfflineCopy = (value: unknown) => value !== null && typeof value === 'object' && this.offlineCopies.has(value);
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private publish(change: Partial<OfflineState>) {
    const next = { ...this.state, ...change };
    if ((['offline', 'storageError', 'lastSync', 'appAdmin', 'dataRevision', 'expiredToken'] as const)
      .every((key) => Object.is(next[key], this.state[key]))) return;
    this.state = next;
    for (const listener of this.listeners) listener();
  }
  private storageFailure(scope: Scope) {
    this.failedScopes.add(scope.id);
    console.warn('Offline storage is unavailable; saved copies could not be updated or removed.');
    this.publish({ storageError: true });
  }
  private serialized<T>(scope: Scope, operation: () => Promise<T>): Promise<T> {
    const result = scope.queue.then(operation);
    scope.queue = result.then(() => undefined, () => undefined);
    return result;
  }
  private scope(base: string, token: string | null) {
    base = base.replace(/\/$/, '');
    const id = `${base}\n${token ?? 'public'}`;
    let scope = this.scopes.get(id);
    if (!scope) {
      scope = {
        id, base, token, metadata: null, ready: Promise.resolve(), queue: Promise.resolve(), syncing: null,
        checkedAt: 0, epoch: 0, closed: false, readable: true, controllers: new Set(), syncController: null,
      };
      this.scopes.set(id, scope);
      scope.ready = this.loadMetadata(scope);
    }
    return scope;
  }
  private async loadMetadata(scope: Scope) {
    try {
      const saved = await this.serialized(scope, () => this.storage.get(scope.id, '@sync'));
      if (saved !== null) {
        const parsed: unknown = JSON.parse(saved);
        if (!metadata(parsed)) throw new Error('Invalid offline synchronization metadata');
        scope.metadata = parsed;
      }
    } catch {
      scope.readable = false;
      this.storageFailure(scope);
    }
  }
  activate(base: string, token: string | null) {
    this.active = token ? this.scope(base, token).id : null;
    const saved = token ? this.scope(base, token).metadata : null;
    this.publish({ appAdmin: saved?.appAdmin ?? false, lastSync: saved?.syncedAt ?? null });
  }
  beginVerifiedSession(base: string, token: string) {
    const old = this.scopes.get(`${base.replace(/\/$/, '')}\n${token}`);
    if (old?.closed) this.scopes.delete(old.id);
    this.publish({ expiredToken: null });
  }
  private current(scope: Scope, epoch: number) {
    if (scope.closed || scope.epoch !== epoch) throw new StaleDataError();
  }
  private invalidate(scope: Scope, notify = true) {
    scope.epoch += 1;
    for (const controller of scope.controllers) controller.abort();
    scope.controllers.clear();
    if (notify && scope.id === this.active) this.publish({ dataRevision: this.state.dataRevision + 1 });
  }
  async clear(base: string, token: string, expired = false) {
    const scope = this.scope(base, token);
    scope.closed = true;
    scope.readable = false;
    scope.syncController?.abort();
    this.invalidate(scope);
    try {
      await this.serialized(scope, () => this.storage.clear(scope.id));
      this.failedScopes.delete(scope.id);
      this.publish({ storageError: this.failedScopes.size > 0 });
    } catch (error) {
      this.storageFailure(scope);
      throw error;
    } finally {
      if (expired) this.publish({ expiredToken: token, ...(scope.id === this.active ? { appAdmin: false } : {}) });
    }
  }
  async resetStorage(base: string, token: string | null) {
    const scope = this.scope(base, token);
    await scope.ready;
    scope.syncController?.abort();
    this.invalidate(scope);
    scope.metadata = null; scope.checkedAt = 0; scope.readable = false;
    try {
      await this.serialized(scope, () => this.storage.clear(scope.id));
      scope.readable = true;
      this.failedScopes.delete(scope.id);
      this.publish({ storageError: this.failedScopes.size > 0 });
    } catch (error) { this.storageFailure(scope); throw error; }
  }
  private async network(url: string, options: RequestInit) {
    try {
      return await this.fetcher.call(globalThis, url, { credentials: 'omit', cache: 'no-store', ...options });
    } catch (error) {
      if (options.signal?.aborted) throw new StaleDataError();
      if (!(error instanceof TypeError)) throw error;
      this.publish({ offline: true });
      throw new NetworkUnavailableError();
    }
  }
  private async checkResponse(response: Response, scope: Scope, syncResponse = false, missingEndpoint = false) {
    if (!response.ok) {
      if (scope.token && (response.status === 401 || response.status === 403 || (response.status === 404 && !missingEndpoint))) {
        if (response.status === 401) {
          await this.clear(scope.base, scope.token, true);
        } else {
          this.invalidate(scope, false);
          scope.readable = false;
          try { await this.serialized(scope, () => this.storage.clear(scope.id)); }
          catch { this.storageFailure(scope); }
          if (!syncResponse) {
            try { await this.synchronize(scope.base, scope.token, true); }
            catch (error) { if (!(error instanceof NetworkUnavailableError)) throw error; }
          }
        }
      }
      throw new GroupRequestError(response.status);
    }
  }
  async synchronize(base: string, token: string, force = false): Promise<void> {
    const scope = this.scope(base, token);
    await scope.ready;
    if (scope.closed) throw new StaleDataError();
    if (scope.syncing) return scope.syncing;
    if (!force && scope.readable && scope.metadata && Date.now() - scope.checkedAt < 15000) return;
    scope.syncing = (async () => {
      const epoch = scope.epoch;
      const controller = new AbortController();
      scope.syncController = controller;
      const response = await this.network(`${scope.base}/api/v1/sync/`, {
        headers: { Authorization: `Token ${token}` }, signal: controller.signal,
      });
      await this.checkResponse(response, scope, true);
      const value: unknown = await response.json();
      if (!object(value) || typeof value.generation !== 'string' || !value.generation || typeof value.app_admin !== 'boolean') {
        throw new Error('Invalid synchronization response');
      }
      this.current(scope, epoch);
      const changed = scope.metadata !== null && scope.metadata.generation !== value.generation;
      if (changed || !scope.metadata || !scope.readable || this.failedScopes.has(scope.id)) {
        this.invalidate(scope, changed);
        scope.readable = false;
        try {
          await this.serialized(scope, () => this.storage.clear(scope.id));
          scope.readable = true;
        } catch { this.storageFailure(scope); }
      }
      if (scope.closed) throw new StaleDataError();
      scope.metadata = { generation: value.generation, syncedAt: Date.now(), appAdmin: value.app_admin };
      scope.checkedAt = Date.now();
      if (scope.readable) {
        try {
          await this.serialized(scope, () => this.storage.set(scope.id, '@sync', JSON.stringify(scope.metadata)));
          this.failedScopes.delete(scope.id);
          this.publish({ storageError: this.failedScopes.size > 0 });
        } catch { scope.readable = false; this.storageFailure(scope); }
      }
      this.publish({ offline: false, ...(scope.id === this.active
        ? { appAdmin: value.app_admin, lastSync: scope.metadata.syncedAt } : {}) });
    })();
    try { await scope.syncing; }
    finally { scope.syncing = null; scope.syncController = null; }
  }
  async withPrivateSession<T>(base: string, token: string,
    action: (signal: AbortSignal, checkCurrent: () => void) => Promise<T>): Promise<T> {
    const scope = this.scope(base, token);
    await scope.ready;
    await this.synchronize(base, token, true);
    const epoch = scope.epoch;
    const controller = new AbortController();
    scope.controllers.add(controller);
    const checkCurrent = () => {
      if (controller.signal.aborted) throw new StaleDataError();
      this.current(scope, epoch);
    };
    try {
      checkCurrent();
      const result = await action(controller.signal, checkCurrent);
      checkCurrent();
      return result;
    } finally {
      scope.controllers.delete(controller);
    }
  }
  private async saved(scope: Scope, key: string, validate?: (value: unknown) => void): Promise<unknown> {
    if (!scope.readable || scope.closed) throw new NetworkUnavailableError();
    const epoch = scope.epoch;
    let raw: string | null;
    try { raw = await this.serialized(scope, () => this.storage.get(scope.id, key)); }
    catch (error) { this.storageFailure(scope); throw error; }
    this.current(scope, epoch);
    if (raw === null) throw new NetworkUnavailableError();
    const saved: unknown = JSON.parse(raw);
    if (!object(saved) || typeof saved.savedAt !== 'number' || !('body' in saved) ||
        saved.generation !== (scope.token ? scope.metadata?.generation : 'public')) {
      throw new Error('Invalid or revoked offline copy');
    }
    validate?.(saved.body);
    if (saved.body !== null && typeof saved.body === 'object') this.offlineCopies.add(saved.body);
    this.publish({ offline: true, lastSync: scope.metadata?.syncedAt ?? saved.savedAt });
    return saved.body;
  }
  async request(base: string, token: string | null, path: string, method = 'GET', data?: object,
    options: RequestOptions = {}): Promise<unknown> {
    try {
      return await this.requestOnce(base, token, path, method, data, options);
    } catch (error) {
      if (!(error instanceof StaleDataError) || method !== 'GET' || options.signal?.aborted ||
          this.scope(base, token).closed) throw error;
      return this.requestOnce(base, token, path, method, data, options);
    }
  }
  private async requestOnce(base: string, token: string | null, path: string, method: string, data: object | undefined,
    options: RequestOptions): Promise<unknown> {
    const scope = this.scope(base, token);
    await scope.ready;
    if (scope.closed) throw new StaleDataError();
    const mayCache = cacheable(path, token);
    const key = `${path}\nlanguage:${options.language ?? ''}`;
    if (token) {
      try { await this.synchronize(base, token); }
      catch (error) {
        if (method === 'GET' && mayCache && error instanceof NetworkUnavailableError) return this.saved(scope, key, options.validate);
        throw error;
      }
    }
    const epoch = scope.epoch;
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (options.signal?.aborted) throw new StaleDataError();
    options.signal?.addEventListener('abort', abort);
    if (method === 'GET') scope.controllers.add(controller);
    try {
      let response: Response;
      try {
        response = await this.network(`${scope.base}/api/v1/${path}`, {
          method, signal: controller.signal,
          headers: { ...(token ? { Authorization: `Token ${token}` } : {}),
            ...(options.language ? { 'Accept-Language': options.language } : {}),
            ...(data ? { 'Content-Type': 'application/json' } : {}) },
          ...(data ? { body: JSON.stringify(data) } : {}),
        });
      } catch (error) {
        if (!(error instanceof NetworkUnavailableError) || method !== 'GET' || !mayCache) throw error;
        if (token) {
          try { await this.synchronize(base, token, true); }
          catch (cause) { if (!(cause instanceof NetworkUnavailableError)) throw cause; }
        }
        this.current(scope, epoch);
        return this.saved(scope, key, options.validate);
      }
      await this.checkResponse(response, scope, false, path === 'accounts/activity/' || path === 'accounts/export/');
      const body: unknown = response.status === 204 ? null : await response.json();
      this.current(scope, epoch);
      if (body !== null) options.validate?.(body);
      this.publish({ offline: false });
      if (mayCache && (method === 'GET' || options.cacheResponse) && body !== null && scope.readable) {
        const entry = JSON.stringify({ generation: token ? scope.metadata?.generation : 'public', savedAt: Date.now(), body });
        try {
          await this.serialized(scope, async () => {
            this.current(scope, epoch);
            await this.storage.set(scope.id, key, entry);
          });
        } catch (error) {
          if (error instanceof StaleDataError) throw error;
          this.storageFailure(scope);
        }
      }
      this.current(scope, epoch);
      return body;
    } finally {
      options.signal?.removeEventListener('abort', abort);
      scope.controllers.delete(controller);
    }
  }
}

let client: OfflineClient | null = null;
export function configureOfflineStorage(storage: OfflineStorage) { client = new OfflineClient(storage); }
export function offlineClient() {
  if (!client) throw new Error('Offline storage has not been configured.');
  return client;
}
export function apiBase() {
  const base = process.env.EXPO_PUBLIC_API_URL;
  if (!base) throw new Error('API URL missing');
  return base.replace(/\/$/, '');
}
export function apiRequest(token: string | null, path: string, method = 'GET', data?: object, options?: RequestOptions) {
  return offlineClient().request(apiBase(), token, path, method, data, options);
}
