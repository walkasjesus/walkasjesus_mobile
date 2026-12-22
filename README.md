# walkasjesus_mobile
Smartphone App for discipelship groups to walk together in their grow to our God

## Development prototype

This is not a production-ready app. Development features include groups,
messages, calendar, former-member archives, encrypted offline reading,
bounded history grants, account deletion, selected-content moderation,
private-message blocking and isolated encrypted backup/restore.
Device, MariaDB and publication acceptance remain separate. The backend
uses a separate SQLite database and development-only Django settings; do not
expose it to the internet or use real account or group data. See
[VERVOLGSTAPPEN.md](VERVOLGSTAPPEN.md) for setup, testing and remaining work.

From `backend/`, with Python 3.12 or newer:

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python manage.py migrate
.venv/bin/python manage.py init_privacy_guard
.venv/bin/python manage.py create_demo_catalog
.venv/bin/python manage.py runserver 127.0.0.1:8001
```

`create_demo_catalog` refuses to replace an existing catalog. It creates only
fictional steps. The website now provides a public catalog export; see
[VERVOLGSTAPPEN.md](VERVOLGSTAPPEN.md) for importing it into the separate app
database. An invalid document does not replace the active catalog.

The privacy guard contains a recovery key and durable erasure journal.
Preserve both separately from database backups; never reset them to bypass
a recovery error. Existing databases must keep their matching guard.
Authenticated requests fail closed if recovery cannot be verified.
See [VERVOLGSTAPPEN.md](VERVOLGSTAPPEN.md) for privacy-job processing,
the `/account/delete/` development web route and isolated restore commands.

From `mobile/`, run `npm install`, set `EXPO_PUBLIC_API_URL` to the backend's
URL reachable by the device, and run `npm start`. `localhost` on a phone refers
to the phone, not the development Mac. For a physical device, explicitly bind
the development backend to a private interface and set `DJANGO_ALLOWED_HOSTS`
to include that address; do not make the development server public.

Run backend tests from `backend/` with `.venv/bin/python manage.py test core`.
Run the mobile tests and type check from `mobile/` with `npm test` and
`npx tsc --noEmit`. Device and MariaDB checks are still required.

Conversations use a compact avatar/title header, a back arrow and an options
menu for search, shared media and private blocking. Selected photos appear
inside the composer; sent captions appear below the photo. Long-press anywhere
on a message bubble for actions, including replying privately to its author.
Private replies open the private messages tab using existing recipient
permissions and do not automatically copy group content. Group steps have
separate new/proposed, active and completed tabs.

Photo uploads accept JPEG, PNG and WebP files up to 10 MB. The backend
validates and reduces them to at most 1600 pixels per side, removes metadata
and limits the stored copy to 1.5 MB. Existing animation and pixel-count
checks remain in place. Update the backend before using the updated client.

Offline reading uses account-separated encrypted device storage, with
SecureStore keys on native platforms and non-exportable WebCrypto keys in
IndexedDB on web. Web login sessions remain in memory. There is no offline
write queue. KJV, YouTube preview metadata and administration reports are
excluded. Synchronization invalidates saved copies after access changes or
erasure; an offline device cannot learn about changes until it reconnects.
OS cache eviction can remove saved copies.
