# walkasjesus_mobile
Smartphone App for discipelship groups to walk together in their grow to our God

## Development prototype

This is not a production-ready app. Development features include groups,
messages, calendar, former-member archives, encrypted offline reading,
bounded history grants, account deletion, private-message blocking and
isolated encrypted backup/restore. In-app reporting still needs to be restored.
Device, MariaDB and publication acceptance remain separate. The backend
uses a separate SQLite database and development-only Django settings; do not
expose it to the internet or use real account or group data. See
[VERVOLGSTAPPEN.md](VERVOLGSTAPPEN.md) for setup, testing and remaining work.

Date polls appear above the calendar while any date still needs your answer,
including polls in your other groups. One button opens all open polls, with
answered and unanswered polls distinguished by text and color. The selected
group also has one button for its open polls. Answers save immediately;
optional comments save when leaving the field and are visible to current group
members. Failed comments can be retried or discarded before closing the dialog.
Your own answers and comments in current groups are included in personal exports.
The calendar tab indicates unanswered polls for members and all open polls
for leaders when calendar notifications are enabled. The overview shows each
current group member's answers and distinguishes complete, partial and missing
responses. Update both
the mobile client and backend for this overview; old clients retain their
single-date voting route. Poll confirmation still creates the meeting in place,
and attendance is confirmed separately.

Group leaders can edit ordinary channel names and icons, replace channel images,
and pin or unpin channels and step conversations for all current members.
Use a long press or the channel's options button. Former members keep the
channel metadata visible at departure and do not see later pin changes.
The updated client needs the updated backend for these management actions.

New group media are marked viewed for their contributor in the treatment where
they were added; existing media and other members' progress are unchanged.
YouTube Shorts without a group image use the embedded player after the current
terms are accepted. An older backend retains the previous thumbnail behavior.
For the group YouTube player, the native app supplies the installed application
ID as the referrer; on web, the page origin is shared. The updated backend
signals that its current terms cover this identification; older backends keep
the thumbnail in the updated app. Other players keep their existing referrer
settings. The add-media form warns about recognizable YouTube
link/type mismatches; it cannot establish the video's contents or availability.
After confirmation, a supported YouTube video link selected as a Short is saved
as a Shorts link to the same video.

Native calendar export opens a one-time event form; it does not synchronize
later changes. If a development build reports an unknown Metro module, restart
Metro and reload the app. Verify saving and cancellation on a physical device;
the module-loading change alone does not establish the cause of that error.

The app prepares its step-navigation icons for offline use when online. Expo Go
must first load those assets while connected; if an icon cannot be loaded,
its navigation button shows a text label instead. External media itself still
requires a connection.

The mobile migration history has been replaced by a single initial migration
for **new, empty databases only**. Do not apply it to an existing installation:
preserve its database and matching privacy guard until a separate data
migration or explicitly authorized reset has been planned. References to
numbered mobile migrations below describe historical releases, not upgrade
instructions for this initial migration. The additive `0003_calendarvote_comment`
and `0004_groupconversation_management` are prepared for the new migration
history; deployment to an existing installation requires an independently
approved migration plan. Neither has been applied to ACC.
Terms version `2026-12-27-draft-19` describes YouTube player identification and
requires renewed acceptance; previous terms and acceptances are retained.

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

The first language selection uses the existing local country GeoIP database:
an IP in the Netherlands defaults to Dutch. A saved language always wins;
unknown countries or unavailable GeoIP use the phone language. Configure
`KJV_GEOIP_DATABASE` and only the actual reverse proxies in
`KJV_TRUSTED_PROXIES`; no external geolocation service is called.

Account confirmation emails contain a clickable browser link with the
verification token in its URL fragment, not the server request URL. Opening
the page submits the existing single-use confirmation request. It does not
automatically log in; open the app and sign in after verification. Ensure the
backend's public HTTPS host and trusted reverse-proxy HTTPS configuration are
correct so emails contain the reachable origin.

Shorts & Reels keep the existing `shorts` catalog type and horizontal strip.
Supported canonical TikTok videos and Instagram Reels show only their player,
automatically after permission, without autoplay. App accounts accept the new
terms; guests can enable them in the header settings without an extra popup.
Signed-in users can change the choice in account settings; guests can do so in
the header settings. A separate external link appears only on failure.
TikTok short links remain link cards because they do not contain a video ID.
Existing group snapshots remain unchanged.

Instagram uses Meta's tokenless oEmbed endpoint:
`https://graph.facebook.com/v27.0/instagram_oembed?url=INSTAGRAM_URL`.
No access token, Instagram login or App Review is required for public content.
`INSTAGRAM_GRAPH_VERSION` defaults to `v27.0`. Restart both backends after updating.
Public, active, unrestricted accounts must allow embedding.
Only validated, isolated render HTML is cached server-side for one hour; failed
responses and provider metadata are not cached. Nothing is cached offline.
The shared cache limits external calls to 16 per minute (below 1,000 per rolling
hour). Configure a shared cache across workers and services sharing a provider
quota; process-local caches do not coordinate multiple workers.
The private-group endpoint checks app access and sends only the canonical
public Reel URL to Meta, never group information or private URLs to the website.
Unavailable/private content, provider failures and quota exhaustion keep the
external link available; this is not an image-only or direct-iframe substitute.

Media diagnostics are logged by the mobile backend, not the client build.
For YouTube, set its `YOUTUBE_API_KEY`, enable YouTube Data API v3 and check
quota and server-IP restrictions (a server key must not require browser
referrers). For Spotify links, `MOBILE_REVIEW_WEBSITE_URL` must be the final
HTTPS website origin without a path or redirect; verify the public endpoint
`/api/mobile/v1/steps/1/songs/?language=nl` from the backend server.
Spotify OAuth and playlist synchronization stay on the website.
Logs now distinguish upstream HTTP status from network/invalid-response
failures without exposing API keys or token-bearing URLs.

`create_demo_catalog` refuses to replace an existing catalog. It creates only
fictional steps. The website now provides a public catalog export; see
[VERVOLGSTAPPEN.md](VERVOLGSTAPPEN.md) for importing it into the separate app
database. An invalid document does not replace the active catalog.

To update the mobile catalog from the running local website, run
`./IMPORT.sh` from `backend/`. Pass a website base URL as an optional
argument for another environment. The script validates the download before
activation; existing group snapshots remain unchanged. Reload the app afterward.
The website URL must also be reachable by the phone for catalog links to work.
Set `NO_COLOR=1` to disable the script's terminal colors.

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

The header settings button is available on Steps, Groups, Messages, Calendar
and Account. It opens the same device settings and source-information panels
without navigating away from the current page.

The app uses `react-native-safe-area-context` for screen insets. After updating
native dependencies, rebuild custom development or standalone apps; restarting
Metro alone does not update their native modules. Expo Go includes the module
supported by the project's Expo SDK.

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
terms (`2026-12-23-draft-10`) before using the client; existing accounts must
explicitly accept the new version. Spotify's terms/privacy and native-device
behavior still require release review.

New registrations use a simple arithmetic question; it is deliberately not a
robust CAPTCHA and needs independent server-side abuse controls before exposure.
Confirmation expires after one hour. Schedule `manage.py purge_unconfirmed_accounts`
every minute and monitor failures: it deletes expired unconfirmed registrations
and challenges, without touching older accounts without a deadline. An outage
can delay deletion; existing confirmed accounts remain unchanged. The command
has not been scheduled or run against the development database automatically.
In-app content reporting has been removed; historical report records remain
stored and inaccessible through the removed reporting API. Account erasure
still redacts applicable historical records.

### Song/podcast services and central Spotify playlists

Songs and podcasts each have one YouTube/Spotify switch for the section when both
services are available, not per-song tabs or side-by-side players, following
Spotify's separate-service presentation guidelines. Discussion and completion
still use the original catalog resource. Both sections share one preference and
one Spotify permission: switching either changes both. A podcast-only step also
loads the same public service; no additional request per section is needed.
For signed-in users, selecting a tab saves `song_provider` through the authenticated
`accounts/media-preferences/` endpoint; the same choice is editable under
**Account > Preferred music service** and applies across devices.
Guests can also choose a service and open public playlist links without an
account. Their device-only Spotify permission is requested once below the
playlist link; the withdrawal button is at the bottom of the songs or podcasts
section and immediately unmounts Spotify players. Loading and
storage errors remain visible, with retry.
A song without the preferred service falls back without changing that choice.
Only the selected preview is mounted. At 320 px the Spotify player has 300 px
of actual width. Public step songs and group Spotify links use the same player.

Playlists belong to explicitly authorized administrator Spotify app connections,
not each app user. English and Dutch use separate developer apps; the same
administrator Spotify account can authorize both. The setup targets the documented **Personal**
API, not an assurance of public-distribution eligibility. Verify the app's
actual scopes, endpoint access, quota and current Spotify terms before release.
No Client Secret is used: the website uses Authorization Code with PKCE.
The website owns matching, encrypted tokens and playlists for both clients;
the mobile backend owns only account preferences and proxies prepared public links.

The app loads its public catalog on startup/reload, not on a timer. Website
catalog changes require a validated backend catalog import followed by an app
reload; existing group-treatment snapshots stay unchanged. Spotify results are
fetched separately when a step opens, its language changes or connectivity is
restored, not periodically while the step remains open. After `sync_spotify`,
leave and reopen the step to fetch its updated Spotify results.

1. Use a fresh mobile database with the initial migration as described above.
   Apply website migration `0048` for central Spotify storage and `0049` for language variants.
   Migration `0049` preserves existing tokens and mixed playlist records,
   but requires reauthorization and creates separate EN/NL playlists.
   It is forward-only: reverting to one playlist per step would lose variants.
   Do not initialize a new privacy guard
   over an existing installation.
2. Set these values in the **website's** existing private
   `walkasjesus_website/walkasjesus_website/settings.py`, not the mobile backend:

   ```python
   SPOTIFY_CLIENT_ID = 'your-registered-client-id'
   SPOTIFY_TOKEN_KEY = 'your-separate-persistent-Fernet-key'
   SPOTIFY_REDIRECT_URI = 'http://127.0.0.1:8000/admin_portal/spotify/callback/'
   SPOTIFY_MARKET = 'NL'  # Use the central account's actual market.
   SPOTIFY_PROFILES = {
       'en': {'client_id': SPOTIFY_CLIENT_ID,
              'name': 'Walk as Jesus', 'languages': ('en',)},
       'nl': {'client_id': 'your-dutch-spotify-app-client-id',
              'name': 'Wandel als Jezus', 'languages': ('nl', 'en')},
   }
   ```

   The interface language chooses the playlist, not geolocation or group
   language. Only the configured language labels are selected; `any` and
   `unknown` are not implicitly included. Additional language variants can be
   configured in the same mapping. Each profile may override `market` and
   `redirect_uri`; otherwise the existing global values are used. The market
   must reflect the authorized account and controls availability, not language.
   For English only, the existing `SPOTIFY_CLIENT_ID` remains a compatibility
   fallback; the Dutch app must have its own explicit client ID.

   `SPOTIFY_TOKEN_KEY` is **not** a Spotify Client Secret. Generate it once
   locally from the website directory with `venv/bin/python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`
   and copy the result into the private settings; never share it in chat or
   commit it. Keep this key unchanged across restarts and preserve it separately
   from database backups. OAuth access/refresh tokens are encrypted in the
   website database using this key; no access/refresh tokens go to the app or logs.
   The mobile backend uses its existing `MOBILE_REVIEW_WEBSITE_URL` origin to
   read public song links; it does not send its service key or app-user credentials.
3. Add that exact website redirect URI in **both** Spotify developer apps. The native
   `walkasjesus://spotify-callback` URI can remain registered, but is not used
   by this central-account flow. Restart the website and mobile backend.
   Permit `127.0.0.1` in the website's development `ALLOWED_HOSTS`. Sign into Django admin
   as a superuser at `http://127.0.0.1:8000/admin_portal/`, then open
   `http://127.0.0.1:8000/admin_portal/spotify/connect/?language=en` and then
   `http://127.0.0.1:8000/admin_portal/spotify/connect/?language=nl`, authorizing
   the intended playlist-owner account for each. Existing tokens remain in the
   database, but are not used until authorization binds the expected app ID.
   Requested scopes are `playlist-modify-public` and
   `playlist-read-private` (used to reconcile the owner's playlist list).
   The developer-app owner must have Spotify Premium for Personal API access.
   Adding a Premium account under User Management does not remove a free app
   owner's subscription block. Other authorized accounts must be allowlisted;
   the app owner is automatically allowed. See Spotify's
   [app requirements](https://developer.spotify.com/personal/documentation/web-api/concepts/apps)
   and [User Management](https://developer.spotify.com/personal/documentation/web-api/concepts/user-management).

   If consent succeeds but the callback fails with Spotify HTTP 403, check
   **User Management in the new developer app**, not only the English app.
   Spotify checks the allowlist on API calls, not on the consent screen.
   The signed-in Spotify account must own that app or be explicitly allowlisted
   with its exact Spotify-account email. The developer-app owner's Premium
   requirement still applies. The server log identifies the failing method,
   endpoint path, profile language and a safe reason classification:
   `/api/token` is token exchange and `/v1/me` is the account lookup.
   Recognized Spotify 403 messages distinguish allowlist, Premium and scope
   failures with specific translated advice; unrecognized responses remain
   explicitly unclassified. Raw response bodies, query strings, tokens and
   request bodies are not logged. Never share authorization codes or tokens.
   A failed Spotify callback leaves the previously saved connection intact;
   the existing-playlist owner-change guard is a separate, later check.

4. Update the website's public catalog export and import the new catalog
   using the existing documented workflow: it now includes the existing public
   `author` field. Old catalogs remain valid, but songs without artists cannot
   be automatically matched by the website. Historical group snapshots are not
   overwritten. Display-only enrichment requires exact original URL and title.
   A known artist must match exactly; when an old snapshot has no artist, exactly
   one public candidate must match its URL/title. Ambiguous candidates are
   refused. A catalog import cannot repair an already frozen group snapshot.
5. From `walkasjesus_website/`, run `venv/bin/python manage.py sync_spotify --step 43 --language en`
   and then the same command with `--language nl` for the first check.
   This explicitly searches public song titles/artists and creates or updates
   a separate **public**, automatically managed playlist for that step/variant.
   Omit `--step` to process all steps, and omit `--language` to process all
   configured profiles. Names use each configured brand with step titles and
   descriptions translated through the existing website catalogs for the
   profile language. The English canonical title remains unchanged for
   identities and revisions; media languages and reconciliation markers are
   unchanged. Missing title translations use the website's English fallback.
   Every named source artist must match; multiple artists can be separated by
   commas, semicolons, `&` or `and`, and extra Spotify credits are allowed.
   Exact normalized titles take priority, using the first playable result in
   Spotify order. An unqualified source title can fall back to a trailing
   `- Live`, `(Live)` or `[Live]` only after a complete search without a playable
   exact match. Other version qualifiers are not removed.
   This does not guarantee the same recording as YouTube. If a truncated page
   contains no playable exact match, the result remains ambiguous; missing
   artists are not guessed.
   A temporary API error stops the sync instead of becoming “not available”.

Podcasts are matched as Spotify episodes, not tracks. Full titles and show or
publisher credits are checked. The exact catalog credit and an episode number
may be appended to the episode title; unrelated extra title words are refused.
The first playable qualifying result is used. Song and episode cache identities
remain separate. `sync_spotify` adds both kinds to the same step playlist using
typed `spotify:track:` and `spotify:episode:` URIs, including both types when
checking existing items so repeated runs do not add duplicates.

`sync_spotify` runs only on the website. Opening a step only reads prepared
results through the public website `api/mobile/v1/steps/<id>/songs/` endpoint;
the app's existing `api/v1/steps/<id>/songs/` proxy is now also public. Account
music settings still require authentication and current terms.
Neither read endpoint searches Spotify or changes playlists. The app supplies
`?language=en` or `?language=nl`, refetches when its interface language changes
and immediately discards the previous language's response. The proxy forwards
only the selected language, not app credentials or cookies.
The existing response adds a `podcasts` array containing only episode URLs;
`songs` continues to contain track URLs. Older servers without `podcasts`
remain readable, but a present malformed array or wrong resource kind is
rejected explicitly. The response also identifies `language`; a missing or
mismatched language is rejected, so a pre-profile website/backend must be
upgraded before this client can safely display playlists. The existing
`/songs/` URLs are intentionally unchanged.
Matching results are periodically rechecked after 30 days, but existing results
remain usable while waiting. They are excluded from the app's offline cache,
including language-query URLs. Apply website migration
`0051_spotify_playlist_content_hash` before running this command version.
Old mixed playlists remain untouched. New language-specific playlists mirror
the current catalog selection: stale or manual entries outside it are removed.
An existing playlist is emptied if its last selected resource disappears.
IDs are stored per step and interface language;
before creating, the sync reconciles its public description marker to prevent
duplicates, including after an uncertain creation response. Concurrent syncs
use a renewable database lease per app connection. Tokens, market-specific
matches, quota errors and reconciliation markers are isolated per profile.
A quota or Retry-After blocks the selected multi-profile run, including on
subsequent invocations until resolved. Other profile failures are reported
collectively. If `creation_pending` remains set and Spotify
has no matching playlist, verify the owner account manually before repairing
that row; never clear it merely to force a retry.

After confirming a real first sync, use the role's daily 04:15 job with
`--limit 10`. The budget is shared across languages and counts steps or standalone
public audio matches, not API calls. Missing playlists require explicit
`--create-missing`; the normal cron only updates existing playlists and matches.
Unchanged playlists make no calls until the periodic check is due. Metadata is
written only when changed, and a fingerprint includes the desired item order.
`--changed-only` skips periodic checks; `--recheck` forces selected checks.
Manual runs are unlimited unless `--limit` is supplied.
Keep command failures visible in the scheduler. HTTP 429 stops immediately and
respects `Retry-After`. A `QUOTA_EXCEEDED` response blocks subsequent syncs:
disable the schedule, wait until `Retry-After` has elapsed and explicitly
reconnect before testing again; there is no automatic retry loop.
An account change is refused while existing managed playlists belong to the
previous owner.

#### Spotify opnieuw verbinden op ACC

1. Laat de Spotify-cron uit en wacht tot `retry_at` is verstreken.
2. Log op de acceptatiewebsite in als beheerder.
3. Open [Nederlands verbinden](https://acc.walkasjesus.org/admin_portal/spotify/connect/?language=nl).
   Log in met het Spotify-account dat de playlists bezit en geef toestemming.
4. Herhaal dit via [Engels verbinden](https://acc.walkasjesus.org/admin_portal/spotify/connect/?language=en),
   met hetzelfde Spotify-account.
5. Controleer als `www-data` in de websitemap:

   ```bash
   ./venv/bin/python manage.py shell -c "from django.utils import timezone; from walkasjesus_app.models.spotify import SpotifyConnection; print('Nu:', timezone.now()); print(list(SpotifyConnection.objects.values('language', 'last_error', 'retry_at')))"
   ```

   Bij succes zijn `last_error` en `retry_at` leeg. Opnieuw verbinden wist de
   lokale blokkade, maar herstelt niet noodzakelijk de Spotify-quota.

Offline reading, browser layout and tests do not prove live Personal API
permissions, real playlist creation, physical-device playback or production
privacy/legal approval. Complete those checks with the authorized account.

Website step and Law of Messiah songs/podcasts use the same prepared matches and
a pair of provider buttons beside each heading. Their controls have unique
IDs but share one choice and permission. The consent block follows
the playlist link and its allow button uses the inverted study-action style.
Their provider preference and separate first-use Spotify permission are
stored in browser local storage, not a website account. Permission can be
withdrawn in the songs section; this immediately removes Spotify players.
Only the selected service is mounted, lazily near the viewport. Storage failures
are reported; the current choice still works for the open page.
Lessons retain their existing presentation. Existing interface-language media
filters also remain: this Dutch podcast appears in the Dutch UI, not the
English-only media view. Spotify's unmodified official
full logo is reused with the same branding/provenance noted above.

Discovery includes spoken language, audience, city, current member count and
optional group capacity filters. The lazy map uses Leaflet 1.9.4 from jsDelivr
and attributed OpenStreetMap tiles. Nearby pins are clustered according to zoom,
with counts representing groups; selecting a cluster zooms in or expands its
locations. Groups at the same location remain individually selectable.
Clustering uses [Leaflet.markercluster 1.5.3](https://github.com/Leaflet/Leaflet.markercluster/tree/v1.5.3)
from jsDelivr, copyright 2012 David Leaver, under its
[MIT license](https://github.com/Leaflet/Leaflet.markercluster/blob/v1.5.3/MIT-LICENCE.txt).
Leaders explicitly search for and confirm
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
