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
test -e config/settings.py || (umask 077; cp config/settings.py.example config/settings.py)
.venv/bin/python manage.py migrate
.venv/bin/python manage.py init_privacy_guard
.venv/bin/python manage.py create_demo_catalog
./run_server.sh
```

The mobile backend runs independently of the website's `run_server.sh`.
Its script listens on `127.0.0.1:8001` by default, uses the backend's own
virtual environment, and accepts Django `runserver` arguments, for example
`./run_server.sh 127.0.0.1:8002`. It does not run migrations or initialize data.
Copy the example only when creating a new installation; do not overwrite an
existing `backend/config/settings.py`. This Git-ignored file imports the shared
`base_settings.py` and can hold private keys and machine-specific settings.
Restrict its permissions to the server user. Its assignments override
environment-backed defaults.
See [VERVOLGSTAPPEN.md](VERVOLGSTAPPEN.md) for review and KJV configuration.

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
Active group members can select and start proposed steps; completed steps are
omitted from the new-step search. The old free-text participant count remains
in the API for compatibility but is no longer shown or edited in the app.
New accounts receive a persistent one-time introduction after signing in.
Apply backend migration `0038` before starting the updated backend.

Group media accept an optional source creator/author, also transferred during
explicit website review. Update the website review endpoint before the app
backend when using that field. YouTube group previews use the existing
`YOUTUBE_API_KEY` and verify membership/history before reading metadata.
Existing uploaded previews remain visible, but the app no longer offers image
upload or reporting for group media. A group leader or the contributor can
permanently remove an item and its group discussion without changing a website
submission. Review feedback and any changed public step are visible only to the
submitter and group leaders. Preview metadata and review feedback are not cached
offline. Apply website migration `0047`, then update the website review API,
mobile backend and app in that order.

Group questions show a red delete cross for users with the existing server-side
delete permission (the author or an active group leader), with confirmation.
Permitted former-member history is unchanged.

Non-YouTube media use local link cards with the entered title and hostname.
Spotify links include the unmodified official black full logo from
[Spotify's brand assets](https://developer.spotify.com/images/guidelines/design/2024-spotify-full-logo.zip),
used according to the [branding guidelines](https://developer.spotify.com/documentation/design);
Spotify's logo and trademarks are not covered by the project's software license.
Supported `open.spotify.com` track, album, artist, playlist, episode and show
links can load the [official embedded player](https://developer.spotify.com/documentation/embeds)
automatically once current terms and fresh account media settings have been accepted/loaded.
Loading is not autoplay. Guests can enable the player after separate,
one-time device permission, which can be withdrawn. Before permission they see
an external link instead. Guest preferences and permission use browser local
storage on web and the existing SecureStore helper on native devices;
they are separate from account preferences.
Tracking parameters and fragments are not sent;
no app account, group details or entered title are passed to Spotify.
Switching away from Spotify unmounts its player, and offline mode does not load it.
Spotify short links remain branded external links.
Other websites are not scraped: cards do not fetch descriptions or images.
The original link remains available when a player cannot display the resource.
Browsers do not reliably report cross-origin iframe failures; the card always
provides a direct Spotify link, while native player errors also show an alert.
Apply the updated backend
terms (`2026-12-22-draft-6`) before using the client; existing accounts must
explicitly accept the new version. Spotify's terms/privacy and native-device
behavior still require release review.

### Song services and central Spotify playlists

Songs use one shared YouTube/Spotify switch for the whole section when both
services are available, not per-song tabs or side-by-side players, following
Spotify's separate-service presentation guidelines. Discussion and completion
still use the original catalog resource.
For signed-in users, selecting a tab saves `song_provider` through the authenticated
`accounts/media-preferences/` endpoint; the same choice is editable under
**Account > Preferred music service** and applies across devices.
Guests can also choose a service and open public playlist links without an
account. Their device-only Spotify permission is requested once below the
playlist link; withdrawal immediately unmounts Spotify players. Loading and
storage errors remain visible, with retry.
A song without the preferred service falls back without changing that choice.
Only the selected preview is mounted. At 320 px the Spotify player has 300 px
of actual width. Public step songs and group Spotify links use the same player.

Playlists belong to one explicitly authorized administrator Spotify account,
not each app user. The setup currently targets the documented **Personal**
API, not an assurance of public-distribution eligibility. Verify the app's
actual scopes, endpoint access, quota and current Spotify terms before release.
No Client Secret is used: the website uses Authorization Code with PKCE.
The website owns matching, encrypted tokens and playlists for both clients;
the mobile backend owns only account preferences and proxies prepared public links.

1. Apply mobile migration `0039` (`.venv/bin/python manage.py migrate`) from
   `backend/`. This creates the account preference table. Apply website migration
   `0048` for central Spotify storage. Both migrations are additive. Do not initialize a new privacy guard
   over an existing installation.
2. Set these values in the **website's** existing private
   `walkasjesus_website/walkasjesus_website/settings.py`, not the mobile backend:

   ```python
   SPOTIFY_CLIENT_ID = 'your-registered-client-id'
   SPOTIFY_TOKEN_KEY = 'your-separate-persistent-Fernet-key'
   SPOTIFY_REDIRECT_URI = 'http://127.0.0.1:8000/admin_portal/spotify/callback/'
   SPOTIFY_MARKET = 'NL'  # Use the central account's actual market.
   ```

   `SPOTIFY_TOKEN_KEY` is **not** a Spotify Client Secret. Generate it once
   locally from the website directory with `venv/bin/python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`
   and copy the result into the private settings; never share it in chat or
   commit it. Keep this key unchanged across restarts and preserve it separately
   from database backups. OAuth access/refresh tokens are encrypted in the
   website database using this key; no access/refresh tokens go to the app or logs.
   The mobile backend uses its existing `MOBILE_REVIEW_WEBSITE_URL` origin to
   read public song links; it does not send its service key or app-user credentials.
3. Add that exact website redirect URI in the Spotify dashboard. The native
   `walkasjesus://spotify-callback` URI can remain registered, but is not used
   by this central-account flow. Restart the website and mobile backend.
   Permit `127.0.0.1` in the website's development `ALLOWED_HOSTS`. Sign into Django admin
   as a superuser at `http://127.0.0.1:8000/admin_portal/`, then open
   `http://127.0.0.1:8000/admin_portal/spotify/connect/` and authorize the intended
   playlist-owner account. Requested scopes are `playlist-modify-public` and
   `playlist-read-private` (used to reconcile the owner's playlist list).
   The developer-app owner must have Spotify Premium for Personal API access.
   Adding a Premium account under User Management does not remove a free app
   owner's subscription block. Other authorized accounts must be allowlisted;
   the app owner is automatically allowed. See Spotify's
   [app requirements](https://developer.spotify.com/personal/documentation/web-api/concepts/apps)
   and [User Management](https://developer.spotify.com/personal/documentation/web-api/concepts/user-management).
4. Update the website's public catalog export and import the new catalog
   using the existing documented workflow: it now includes the existing public
   `author` field. Old catalogs remain valid, but songs without artists cannot
   be automatically matched by the website. Historical group snapshots are not
   overwritten. Display-only enrichment requires exact original URL and title.
   A known artist must match exactly; when an old snapshot has no artist, exactly
   one public candidate must match its URL/title. Ambiguous candidates are
   refused. A catalog import cannot repair an already frozen group snapshot.
5. From `walkasjesus_website/`, run `venv/bin/python manage.py sync_spotify --step 1` for the first check.
   This explicitly searches public song titles/artists and creates or updates
   a **public** playlist for that step. Omit `--step` to process all steps.
   Names/descriptions are English; song languages are unchanged. Only exact
   normalized title/artist matches are accepted, retaining version qualifiers.
   If several tracks match, the first playable result in Spotify order is used.
   This does not guarantee the same recording as YouTube. If a truncated page
   contains no playable exact match, the result remains ambiguous; missing
   artists are not guessed.
   A temporary API error stops the sync instead of becoming “not available”.

`sync_spotify` runs only on the website. Opening a step only reads prepared
results through the public website `api/mobile/v1/steps/<id>/songs/` endpoint;
the app's existing `api/v1/steps/<id>/songs/` proxy is now also public. Account
music settings still require authentication and current terms.
Neither read endpoint searches Spotify or changes playlists.
Matching results expire after 24 hours
and are excluded from the app's offline cache. Existing playlist entries,
including manual additions, are not removed. IDs are stored per step;
before creating, the sync reconciles its public description marker to prevent
duplicates, including after an uncertain creation response. Concurrent syncs
use a renewable database lease. If `creation_pending` remains set and Spotify
has no matching playlist, verify the owner account manually before repairing
that row; never clear it merely to force a retry.

After confirming a real first sync, a twice-daily job is sufficient for
development, for example `0 */12 * * * cd /path/to/walkasjesus_website && venv/bin/python manage.py sync_spotify`.
Keep command failures visible in the scheduler. HTTP 429 stops immediately and
respects `Retry-After`. A `QUOTA_EXCEEDED` response blocks subsequent syncs:
disable the schedule, resolve quota/access in the dashboard and explicitly
reconnect before resuming; there is no automatic retry loop.
An account change is refused while existing managed playlists belong to the
previous owner.

Offline reading, browser layout and tests do not prove live Personal API
permissions, real playlist creation, physical-device playback or production
privacy/legal approval. Complete those checks with the authorized account.

Website step and Law of Messiah songs use the same prepared matches and a single
pair of provider buttons beside the songs heading. The consent block follows
the playlist link and its allow button uses the inverted study-action style.
Their provider preference and separate first-use Spotify permission are
stored in browser local storage, not a website account. Permission can be
withdrawn in the songs section; this immediately removes Spotify players.
Only the selected service is mounted, lazily near the viewport. Storage failures
are reported; the current choice still works for the open page.
Lessons retain their existing song presentation. Spotify's unmodified official
full logo is reused with the same branding/provenance noted above.

Discovery includes spoken language, audience, city, current member count and
optional group capacity filters. The lazy map uses Leaflet 1.9.4 from jsDelivr
and attributed OpenStreetMap tiles. Leaders explicitly search for and confirm
a city location; existing groups are not geocoded automatically and hidden
groups never appear on the map. Nominatim searches are button-triggered,
server-rate-limited across processes and temporarily cached. No offline map
downloads or autocomplete are provided. See the [tile policy](https://operations.osmfoundation.org/policies/tiles/)
and [search policy](https://operations.osmfoundation.org/policies/nominatim/);
these shared services are approved only for low-volume development, not release.
`GROUP_PLACE_SEARCH_URL` and `GROUP_MAP_TILE_URL` allow server-side provider
changes; replacement providers still need their own rights/privacy review.
The map uses the configured `DEV_WEB_ORIGINS` for browser embedding permissions.
Apply migration `0037` before starting the updated backend. Draft terms version
`2026-12-22-draft-4` requires explicit renewed acceptance, preserving old texts.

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
