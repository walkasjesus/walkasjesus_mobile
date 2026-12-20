# walkasjesus_mobile
Smartphone App for discipelship groups to walk together in their grow to our God

## Development foundation (in progress)

This is not a production-ready app. The backend has development account and
group APIs, while the app has an initial account screen and step details.
Group screens are not implemented yet, so task 02 is incomplete. The backend
uses a separate SQLite database and development-only Django settings; do not
expose it to the internet or use real account or group data. See
[VERVOLGSTAPPEN.md](VERVOLGSTAPPEN.md) for setup, testing and remaining work.

From `backend/`, with Python 3.12 or newer:

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python manage.py migrate
.venv/bin/python manage.py create_demo_catalog
.venv/bin/python manage.py runserver 127.0.0.1:8001
```

`create_demo_catalog` refuses to replace an existing catalog. It creates only
fictional steps. The website now provides a public catalog export; see
[VERVOLGSTAPPEN.md](VERVOLGSTAPPEN.md) for importing it into the separate app
database. An invalid document does not replace the active catalog.

From `mobile/`, run `npm install`, set `EXPO_PUBLIC_API_URL` to the backend's
URL reachable by the device, and run `npm start`. `localhost` on a phone refers
to the phone, not the development Mac. For a physical device, explicitly bind
the development backend to a private interface and set `DJANGO_ALLOWED_HOSTS`
to include that address; do not make the development server public.

Run backend tests from `backend/` with `.venv/bin/python manage.py test core`.
Run the mobile tests and type check from `mobile/` with `npm test` and
`npx tsc --noEmit`. Group workflows are not yet available in the app.
