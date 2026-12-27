import assert from 'node:assert/strict';
import test from 'node:test';
import { GroupRequestError, NetworkUnavailableError, OfflineClient, StaleDataError } from './offline.ts';

const base = 'https://fictional.example.invalid';
const token = 'fictional-account-one';
function fixture() {
  const entries = new Map();
  const storage = {
    async get(scope, key) { return entries.get(scope)?.get(key) ?? null; },
    async set(scope, key, value) {
      if (!entries.has(scope)) entries.set(scope, new Map());
      entries.get(scope).set(key, value);
    },
    async clear(scope) { entries.delete(scope); },
  };
  const server = { offline: false, resourceOffline: false, generation: 'instance:1', admin: false,
    status: 200, malformed: false, body: { text: 'Fictional saved notes' }, requests: [] };
  const fetcher = async (url, options) => {
    server.requests.push({ url, options });
    if (server.offline) throw new TypeError('Fictional network failure');
    if (url.endsWith('/sync/')) return Response.json({ generation: server.generation, app_admin: server.admin });
    if (server.resourceOffline) throw new TypeError('Fictional resource network failure');
    return server.malformed ? new Response('{', { status: 200 }) : Response.json(server.body, { status: server.status });
  };
  const client = new OfflineClient(storage, fetcher);
  client.activate(base, token);
  return { entries, storage, server, fetcher, client };
}
const path = 'groups/1/treatments/1/preparation/';

test('public song metadata sends no account credentials and is never reused offline', async () => {
  const { client, server } = fixture();
  const paths = ['steps/1/songs/', 'steps/1/songs/?language=en', 'steps/1/songs/?language=nl'];
  for (const path of paths) {
    await client.request(base, null, path);
    assert.equal(server.requests.at(-1).options.headers.Authorization, undefined);
  }
  server.offline = true;
  for (const path of paths) await assert.rejects(client.request(base, null, path), NetworkUnavailableError);
});

test('the browser fetch receives its required global receiver', async () => {
  const { storage } = fixture();
  const client = new OfflineClient(storage, function () {
    assert.equal(this, globalThis);
    return Promise.resolve(Response.json({ fictional: true }));
  });
  assert.deepEqual(await client.request(base, null, 'catalog/'), { fictional: true });
});

test('only actual network failure uses a previously loaded copy, including after restart', async () => {
  const { client, storage, server, fetcher } = fixture();
  const original = await client.request(base, token, path);
  assert.equal(client.isOfflineCopy(original), false);
  server.offline = true;
  const saved = await client.request(base, token, path);
  assert.deepEqual(saved, original);
  assert.equal(client.isOfflineCopy(saved), true);
  assert.equal(client.getState().offline, true);
  assert.ok(client.getState().lastSync);
  const restarted = new OfflineClient(storage, fetcher);
  assert.deepEqual(await restarted.request(base, token, path), original);
  server.offline = false;
  assert.equal(client.isOfflineCopy(await client.request(base, token, path)), false);
  server.offline = true;
  await assert.rejects(restarted.request(base, 'fictional-account-two', path), NetworkUnavailableError);
  await assert.rejects(restarted.request('https://another.example.invalid', token, path), NetworkUnavailableError);
  await client.clear(base, token);
  await assert.rejects(client.request(base, token, path), StaleDataError);
  await assert.rejects(new OfflineClient(storage, fetcher).request(base, token, path), NetworkUnavailableError);
});

test('HTTP errors and malformed JSON never become success-shaped cached responses', async () => {
  for (const status of [401, 403, 404, 500, 503]) {
    const { client, server, storage, fetcher } = fixture();
    await client.request(base, token, path);
    server.status = status;
    await assert.rejects(client.request(base, token, path), (error) => error instanceof GroupRequestError && error.status === status);
    if ([401, 403, 404].includes(status)) {
      server.offline = true;
      await assert.rejects(new OfflineClient(storage, fetcher).request(base, token, path), NetworkUnavailableError);
    }
    if (status === 401) assert.equal(client.getState().expiredToken, token);
  }
  const { client, server } = fixture();
  await client.request(base, token, path);
  server.malformed = true;
  await assert.rejects(client.request(base, token, path), SyntaxError);
});

test('a missing account capability does not cancel unrelated reads or clear saved history', async () => {
  const { storage, fetcher, entries } = fixture();
  let started, release;
  const waiting = new Promise((resolve) => { started = resolve; });
  const client = new OfflineClient(storage, async (url, options) => {
    if (url.endsWith('/accounts/activity/')) return Response.json({}, { status: 404 });
    if (url.endsWith('/accounts/export/')) return Response.json({}, { status: 404 });
    if (url.endsWith('/groups/2/')) {
      started();
      return new Promise((resolve, reject) => {
        release = () => resolve(Response.json({ ok: true }));
        options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
      });
    }
    return fetcher(url, options);
  });
  client.activate(base, token);
  await client.request(base, token, path);
  const pending = client.request(base, token, 'groups/2/');
  await waiting;
  for (const endpoint of ['accounts/activity/', 'accounts/export/']) {
    await assert.rejects(client.request(base, token, endpoint, 'POST'), (error) => error instanceof GroupRequestError && error.status === 404);
  }
  release();
  assert.deepEqual(await pending, { ok: true });
  assert.ok([...entries.values()].some((scope) => [...scope.keys()].some((key) => key.startsWith(path))));
});

test('revocation discovered during a fallback discards old data and resets private consumers', async () => {
  const { client, server } = fixture();
  await client.request(base, token, path);
  const revision = client.getState().dataRevision;
  server.generation = 'instance:2';
  server.resourceOffline = true;
  await assert.rejects(client.request(base, token, path), NetworkUnavailableError);
  assert.ok(client.getState().dataRevision > revision);
});

test('a concurrent generation change retries reads against the current access state', async () => {
  const { storage, server, fetcher } = fixture();
  let release, started;
  const waiting = new Promise((resolve) => { started = resolve; });
  let reads = 0;
  const client = new OfflineClient(storage, async (url, options) => {
    if (url.endsWith('/sync/')) return fetcher(url, options);
    if (++reads === 1) {
      started();
      return new Promise((resolve, reject) => {
        release = () => resolve(Response.json({ text: 'Stale response' }));
        options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
      });
    }
    return fetcher(url, options);
  });
  client.activate(base, token);
  const pending = client.request(base, token, path);
  await waiting;
  server.generation = 'instance:2';
  await client.synchronize(base, token, true);
  release();
  assert.deepEqual(await pending, server.body);
  assert.equal(reads, 2);
});

test('a retried read cannot recover private data after access is revoked', async () => {
  const { storage, server, fetcher } = fixture();
  let started;
  const waiting = new Promise((resolve) => { started = resolve; });
  let reads = 0;
  const client = new OfflineClient(storage, async (url, options) => {
    if (url.endsWith('/sync/')) return fetcher(url, options);
    if (++reads === 1) {
      started();
      return new Promise((_resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
      });
    }
    return new Response(null, { status: 403 });
  });
  client.activate(base, token);
  const pending = client.request(base, token, path);
  await waiting;
  server.generation = 'instance:2';
  await client.synchronize(base, token, true);
  await assert.rejects(pending, (error) => error instanceof GroupRequestError && error.status === 403);
  assert.equal(reads, 2);
});

test('an explicitly cancelled read is not retried', async () => {
  const { storage, fetcher } = fixture();
  let started;
  const waiting = new Promise((resolve) => { started = resolve; });
  let reads = 0;
  const client = new OfflineClient(storage, async (url, options) => {
    if (url.endsWith('/sync/')) return fetcher(url, options);
    reads++;
    started();
    return new Promise((_resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    });
  });
  const controller = new AbortController();
  const pending = client.request(base, token, path, 'GET', undefined, { signal: controller.signal });
  await waiting;
  controller.abort();
  await assert.rejects(pending, StaleDataError);
  assert.equal(reads, 1);
});

test('logout rejects late reads and cannot repopulate cleared storage', async () => {
  const { storage, fetcher, entries } = fixture();
  let release;
  let started;
  const waiting = new Promise((resolve) => { started = resolve; });
  const client = new OfflineClient(storage, async (url, options) => {
    if (url.endsWith('/sync/')) return fetcher(url, options);
    started();
    return new Promise((resolve) => { release = resolve; });
  });
  const pending = client.request(base, token, path);
  await waiting;
  await client.clear(base, token);
  release(Response.json({ text: 'Late private response' }));
  await assert.rejects(pending, StaleDataError);
  assert.equal(entries.size, 0);
});

test('private export is cancelled on logout or access revision and cannot finish with stale data', async () => {
  for (const change of ['logout', 'revision']) {
    const { client, server } = fixture();
    let started, release;
    const waiting = new Promise((resolve) => { started = resolve; });
    const pending = client.withPrivateSession(base, token, async (signal, checkCurrent) => {
      started(signal);
      await new Promise((resolve) => { release = resolve; });
      checkCurrent();
      return 'private export';
    });
    const signal = await waiting;
    if (change === 'logout') await client.clear(base, token);
    else {
      server.generation = 'instance:2';
      await client.synchronize(base, token, true);
    }
    assert.equal(signal.aborted, true);
    release();
    await assert.rejects(pending, StaleDataError);
  }
});

test('writes are not queued and restricted content is never persisted', async () => {
  const { client, server, entries } = fixture();
  for (const excluded of ['bible/kjv/', 'media/youtube/preview/', 'steps/1/songs/', 'admin/reports/',
    'groups/1/treatments/2/group-media/3/youtube/', 'groups/1/treatments/2/group-media/3/review/']) {
    await client.request(base, token, excluded);
    assert.ok([...entries.values()].every((scope) => [...scope.keys()].every((key) => !key.startsWith(excluded))));
    server.offline = true;
    await assert.rejects(client.request(base, token, excluded), NetworkUnavailableError);
    server.offline = false;
  }
  server.offline = true;
  await assert.rejects(client.request(base, token, path, 'PATCH', { notes: 'Not queued' }), NetworkUnavailableError);
  const writes = () => server.requests.filter(({ options }) => options.method === 'PATCH').length;
  const before = writes();
  server.offline = false;
  await client.request(base, token, path);
  assert.equal(writes(), before);
});

test('storage failure remains explicit without discarding live server data', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const { storage, fetcher } = fixture();
  storage.set = async () => { throw new Error('Fictional disk full'); };
  const client = new OfflineClient(storage, fetcher);
  assert.deepEqual(await client.request(base, token, path), { text: 'Fictional saved notes' });
  assert.equal(client.getState().storageError, true);
});

test('schema-invalid responses preserve the previously validated offline copy', async () => {
  const { client, server } = fixture();
  const validate = (value) => { if (typeof value.text !== 'string') throw new Error('Invalid fictional content'); };
  const original = await client.request(base, token, path, 'GET', undefined, { validate });
  server.body = { invalid: true };
  await assert.rejects(client.request(base, token, path, 'GET', undefined, { validate }), /Invalid fictional content/);
  server.offline = true;
  assert.deepEqual(await client.request(base, token, path, 'GET', undefined, { validate }), original);
});

test('only explicit full-response writes update the readable cached version', async () => {
  const { client, server } = fixture();
  await client.request(base, token, path);
  server.body = { notes: 'Newest fictional notes' };
  await client.request(base, token, path, 'PUT', { notes: server.body.notes }, { cacheResponse: true });
  server.body = { patchShape: 'Not a full GET response' };
  await client.request(base, token, path, 'PATCH', {});
  server.offline = true;
  assert.deepEqual(await client.request(base, token, path), { notes: 'Newest fictional notes' });
});

test('logout is ordered after an already-running cache write and removes its result', async () => {
  const { storage, fetcher, entries } = fixture();
  const original = storage.set;
  let release, started;
  const writing = new Promise((resolve) => { started = resolve; });
  storage.set = async (...args) => {
    if (args[1].startsWith(path)) {
      started();
      await new Promise((resolve) => { release = resolve; });
    }
    return original(...args);
  };
  const client = new OfflineClient(storage, fetcher);
  const pending = client.request(base, token, path);
  const rejected = assert.rejects(pending, StaleDataError);
  await writing;
  const logout = client.clear(base, token);
  release();
  await Promise.all([logout, rejected]);
  assert.equal(entries.size, 0);
});

test('an expired old account cannot remove the new account’s administrator state', async () => {
  const { client, server } = fixture();
  await client.request(base, token, path);
  const next = 'fictional-account-two';
  server.admin = true;
  client.activate(base, next);
  await client.request(base, next, path);
  assert.equal(client.getState().appAdmin, true);
  server.status = 401;
  await assert.rejects(client.request(base, token, path), GroupRequestError);
  assert.equal(client.getState().appAdmin, true);
  assert.equal(client.getState().expiredToken, token);
});
