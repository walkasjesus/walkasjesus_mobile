# walkasjesus_mobile
Smartphone App for discipelship groups to walk together in their grow to our God

## Development foundation (in progress)

This is not a production-ready app. Accounts, groups and the website catalog
export are not yet implemented. The backend uses a separate SQLite database and
development-only Django settings; do not expose it to the internet or use real
account or group data. The example catalog below is entirely fictional.

From `backend/`, with Python 3.12 or newer:

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python manage.py migrate
.venv/bin/python manage.py create_demo_catalog
.venv/bin/python manage.py runserver 127.0.0.1:8001
```

`create_demo_catalog` refuses to replace an existing catalog. To import a
catalog document instead, run `.venv/bin/python manage.py import_catalog PATH`.
An invalid document does not replace the active catalog. This command is not
yet connected to the website and must not be pointed at valuable data.

From `mobile/`, run `npm install`, set `EXPO_PUBLIC_API_URL` to the backend's
URL reachable by the device, and run `npm start`. `localhost` on a phone refers
to the phone, not the development Mac. For a physical device, explicitly bind
the development backend to a private interface and set `DJANGO_ALLOWED_HOSTS`
to include that address; do not make the development server public.

Run backend tests with `backend/.venv/bin/python backend/manage.py test core`.
Run the mobile type check from `mobile/` with `npx tsc --noEmit`. The current
screen only lists titles from the configured backend. It does not yet show
details or implement the group workflow.
