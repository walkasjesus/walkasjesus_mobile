# Huidige ontwikkelstatus en vervolgstappen

## Status

Deze ontwikkelronde sluit af met een **ontwikkelprototype**, geen openbare
release. Stap 02 is **nog niet klaar**.

### Gebouwd

- De ontwikkelbackend bevat registratie, e-mailbevestiging, inloggen en
  wachtwoordherstel. De groeps-API ondersteunt onder meer aanvragen,
  uitnodigingen, leiders en het selecteren en afronden van stappen. De API is
  met fictieve gebruikers getest, inclusief uitnodiging en goedkeuring.
- De app heeft groepsschermen voor aanmaken, uitnodigen, goedkeuren,
  ledenbeheer en stapselectie en -afronding. Groepsleden kunnen de vastgelegde
  stapinhoud bekijken. In een geïsoleerde browserproef doorliepen twee fictieve
  accounts de uitnodiging, goedkeuring en afronding; de laatste leider kon
  niet vertrekken. Nederlandse en Engelse weergave zijn bekeken.
- Groepen kunnen kenmerken, doelgroep, aantal deelnemers, doel en een
  favoriete stap met illustratie instellen. Vindbare groepen zijn te filteren
  op frequentie, dag en dagdeel; een vrij ontmoetingsmoment is een alternatief
  en verschijnt niet in die filters. Deze gegevens zijn bij vindbare groepen
  zichtbaar voor ingelogde gebruikers. Leidersnamen tonen is uitgesteld;
  e-mailadressen blijven afgeschermd voor buitenstaanders.
- De website levert een versieerbare export van 77 stappen. De appserver
  importeert die handmatig na validatie; een ongeldige import vervangt de
  actieve catalogus niet. Bestaande groepsmomentopnamen blijven ongewijzigd.
- De app toont een op titel doorzoekbare stappenlijst en een apart stapscherm.
  Daar staat de titel boven de tekening zonder nummer op de tekening, gevolgd
  door Bijbelverwijzingen, vragen en beschikbare mediarubrieken. Liederen staan
  onderaan. De menubalk springt naar beschikbare rubrieken; het WAJ-logo gaat
  terug naar de lijst.
- De app bewaart taal-, lettertype- en Bijbelkeuze, toont bronvermeldingen en
  laat een vertaling ook op het stapscherm kiezen. De vier edities in de
  catalogus gebruiken directe versnummers zonder conversie; ontbrekende
  passages worden gemeld. KJV heeft een afzonderlijke voorwaardelijke route.
- YouTube-voorbeelden gebruiken de YouTube Data API via de appserver; de
  thumbnail komt rechtstreeks van YouTube en een tik opent de video extern.
  Andere leveranciers zijn gewone links. De app en website gebruiken Kalam
  Regular voor staptitels; OpenDyslexic blijft in de app kiesbaar.

### Nog nodig

- Doorloop de groepsroute met twee gebruikers ook op echte iOS- en
  Android-toestellen, inclusief openen en delen van uitnodigingslinks.
  Een oudere opgeslagen leidersessie zonder gebruikers-ID moet eerst opnieuw
  inloggen om leden te beheren.
- Controleer op echte iOS- en Android-toestellen de app, veilige opslag,
  schaalbare tekst, navigatie, accountlinks, externe links en mediavoorbeelden.
  Browsercontrole en JavaScriptbundels zijn geen geïnstalleerde toesteltests.
- Controleer MariaDB-configuratie, transacties en gelijktijdige wijzigingen;
  de huidige ontwikkelinstellingen gebruiken SQLite. Export en import worden
  nog niet automatisch ververst.
- Beoordeel vóór publicatie de exacte Bijbeledities, overige illustraties en
  citaten, vertalingen, YouTube-voorwaarden, privacy en toestelcaches. KJV
  vereist bovendien een actuele GeoIP-database en configuratie; op localhost
  en privé-IP's blijft de editie geblokkeerd. De KJV-route ondersteunt nog
  geen historische groepsmomentopnamen.
- Chat, historieherstel, agenda, offline gebruik en de overige onderdelen van
  taken 03–06 zijn toekomstig werk. Zie [BUILD_PLAN.md](BUILD_PLAN.md) voor de
  productregels en [CONTENT_REVIEW.md](CONTENT_REVIEW.md) voor bronnen en rechten.

## Lokaal uitproberen

Gebruik uitsluitend fictieve accounts en groepen. De instellingen en het
standaardgeheim zijn alleen voor ontwikkeling. Zet de backend niet publiek op
internet en gebruik geen echte wachtwoorden of persoonlijke gegevens.

1. Open in een terminal `walkasjesus_mobile/backend/`. Maak zo nodig een
   virtuele omgeving en installeer de bestaande dependencies:

   ```sh
   python3 -m venv .venv
   .venv/bin/python -m pip install -r requirements.txt
   ```

2. Controleer eerst of `db.sqlite3` uitsluitend ontwikkeldata bevat. De volgende
   migraties wijzigen die database. Bekijk het plan en voer ze alleen uit als
   dit de bedoelde ontwikkelomgeving is. De nieuwe groepsvelden vereisen de
   aanvullende migratie; bestaande vrije ontmoetingsmomenten blijven behouden:

   ```sh
   .venv/bin/python manage.py migrate --plan
   .venv/bin/python manage.py migrate
   ```

   In de huidige ontwikkelsessie is de lokale catalogus gevuld met echte
   publieke websitegegevens; een andere ontwikkelomgeving is niet automatisch
   gevuld. Voor een nieuwe lege database kun je óf de echte catalogus
   importeren zoals hieronder beschreven, óf
   `.venv/bin/python manage.py create_demo_catalog` gebruiken voor fictieve
   stappen. Dat laatste commando weigert een bestaande catalogus te vervangen.

3. Configureer desgewenst de YouTube Data API-sleutel als omgevingsvariabele in
   de backendterminal:

   ```sh
   printf 'YouTube Data API-sleutel: '
   read -rs YOUTUBE_DATA_API_KEY
   printf '\n'
   export YOUTUBE_DATA_API_KEY
   ```

   Gebruik een sleutel die beperkt is tot de YouTube Data API en waar mogelijk
   tot het server-IP. Plaats hem niet in bronbestanden, Git, Expo-variabelen of
   de chat. Zonder sleutel blijven videolinks bruikbaar maar zijn previews niet
   beschikbaar. Voor permanent beheer gebruik je een beveiligde
   serveromgeving of secrets-manager; de variabele blijft in deze terminal en
   wordt doorgegeven aan processen die daaruit worden gestart.

   Start daarna de backend, ook als je geen sleutel gebruikt:

   ```sh
   .venv/bin/python manage.py runserver 127.0.0.1:8001
   ```

   Bevestigings- en herstelmails verschijnen in deze terminal; er wordt geen
   echte mail verstuurd. De links bevatten geheime tokens: deel ze niet en
   plaats ze niet in een chat of issue.
4. Open een tweede terminal in `walkasjesus_mobile/mobile/` en voer uit:

   ```sh
   npm install
   EXPO_PUBLIC_API_URL=http://127.0.0.1:8001 npm start
   ```

   Op een telefoon betekent `127.0.0.1` de telefoon zelf. Voor een fysiek
   toestel zijn een bereikbaar privé-adres van de ontwikkelcomputer, een
   daarop gebonden ontwikkelserver en een passende `DJANGO_ALLOWED_HOSTS` nodig.
   Gebruik uitsluitend een vertrouwd, afgeschermd netwerk. De ontwikkelserver
   biedt geen productiebeveiliging of HTTPS.
5. Registreer een fictief account. De link uit de ontwikkelterminal kan in het
   scherm **Accountlink openen** worden geplakt; bevestig die vervolgens en log
   in. Voor wachtwoordherstel werkt dezelfde route met de herstellink.
   Automatisch openen via `walkasjesus://` vereist een geschikte geïnstalleerde
   ontwikkelbuild en is nog niet op toestellen geverifieerd. Expo Go registreert
   niet vanzelf de eigen linkconfiguratie van een zelfstandige app.

De ontwikkelbackend staat browserverzoeken van `http://localhost:8081` en
`http://127.0.0.1:8081` toe. Kiest Expo een andere poort, start de backend dan
opnieuw met `DEV_WEB_ORIGINS` ingesteld op de exacte browseroorsprong,
bijvoorbeeld `DEV_WEB_ORIGINS=http://localhost:8082`. Gebruik geen wildcard.
De browser blijft een beperkte preview: veilige toestelopslag werkt daar niet
als op iOS of Android en browsersessies worden niet permanent opgeslagen.

## Echte stappen verversen

De website moet lokaal draaien op `http://localhost:8000`. De export leest
alleen openbare stapgegevens en wijzigt de websitedatabase niet. Illustraties
gebruiken stabiele URL's; bij een afbeeldingsverzoek kan de website een kleine
thumbnail uit het origineel aanmaken in haar bestaande cache. Vanuit de
map `backend/`:

```sh
curl --fail http://localhost:8000/api/mobile/v1/catalog/ -o /tmp/walkasjesus-mobile-catalog.json
.venv/bin/python manage.py import_catalog /tmp/walkasjesus-mobile-catalog.json
```

Kies zo nodig een ander uitvoerbestand: `curl -o` overschrijft een bestaand
bestand met dezelfde naam. De import vervangt de actieve appcatalogus pas na
volledige validatie; bestaande vastgelegde groepsbehandelingen blijven
ongewijzigd. De websitegegevens worden niet automatisch opnieuw geïmporteerd.
De websiteadressen in de export verwijzen naar de gebruikte websitehost. Voor
een telefoon moet die host ook vanaf de telefoon bereikbaar zijn.

Het kleine YouTube-icoon komt ongewijzigd uit de officiële
[small-use-download](https://developers.google.com/youtube/terms/branding-guidelines)
voor de YouTube Data API. De appserver cachet previewmetadata maximaal één uur.

## Optioneel: KJV configureren

De backend heeft `geoip2` nodig uit `backend/requirements.txt`. Verkrijg een
GeoLite2 Country `.mmdb` via een eigen MaxMind-account, houd de database actueel
(maximaal 30 dagen oud) en controleer de gebruiksvoorwaarden. Configureer vóór
het starten van de backend:

```sh
export KJV_BIBLE_PATH=/absoluut/pad/naar/kjv.json
export KJV_GEOIP_DATABASE=/absoluut/pad/naar/GeoLite2-Country.mmdb
```

Zonder deze bestanden, bij verouderde database, bij een onbekend land of in
het VK wordt KJV niet aangeboden. Privé- en localhostadressen zijn niet
geolokaliseerd en worden eveneens geweigerd; lokaal testen van daadwerkelijke
KJV-weergave vereist dus een correct herkend publiek clientadres. Maak de
ontwikkelserver hiervoor niet publiek toegankelijk. Een productieproxy mag
alleen met expliciet vertrouwde exacte IP-adressen in `KJV_TRUSTED_PROXIES`
(komma-gescheiden) worden gebruikt als die de doorgestuurde client-IP-header
zelf betrouwbaar beheert. Verkeerde configuratie maakt de locatiecontrole
onbetrouwbaar. Bewaar sleutels en de landendatabase niet in Git of chat.
IP-locatie is geen sluitende rechtenbescherming. Laat de rechten en de werking
van de volledige proxyketen beoordelen vóór publicatie.

## Tests

Vanuit `backend/`:

```sh
.venv/bin/python manage.py test core
```

Vanuit `mobile/`:

```sh
npm test
npx tsc --noEmit
npx expo export --platform ios --output-dir /tmp/walkasjesus-mobile-export-ios
npx expo export --platform android --output-dir /tmp/walkasjesus-mobile-export-android
```

De Django-tests gebruiken een aparte tijdelijke testdatabase. Een Expo-export
controleert alleen het bundelen; test de uiteindelijke ontwikkelbuilds ook op
echte iOS- en Android-toestellen. Kies bij de export een eigen leeg
uitvoerpad: Expo kan bestaande inhoud van die uitvoermap vervangen. Tijdens
deze ontwikkelronde slaagden 14 mobiele tests, de TypeScript-controle en
12 gerichte backendtests voor accounts en groepen. iOS- en
Android-JavaScriptbundels zijn gemaakt en de groepsroute is in de browser
bekeken. Dit bewijst geen werking op fysieke toestellen.

## Voor verdere bouw en publicatie

Verifieer eerst de groepsroute op echte toestellen en met MariaDB. Controleer
daarnaast onder meer sessiebeheer en intrekking, snelheidslimieten
voor account- en mailverzoeken, veilige distributie van account- en
uitnodigingslinks met platformgebonden HTTPS-links, productie-instellingen,
HTTPS, e-mailaflevering en toegangscontrole. De huidige backend weigert
`DJANGO_DEBUG=0` omdat productieconfiguratie nog niet is uitgewerkt. Een
standaard DRF-token is in deze ontwikkelversie gedeeld tussen sessies en heeft
geen ingestelde vervaldatum; uitloggen of een wachtwoordwijziging trekt het
token voor alle toestellen in. Maak dit geschikt voor productie voordat
gebruikers worden toegelaten.

Toestemming is gegeven om Expo SecureStore te gebruiken; op iOS en Android
slaat de app daarmee het inlogtoken op. De feitelijke platformbeveiliging,
herstel na herinstallatie, verlopen sessies en uitloggen bij verbindingsverlies
moeten nog op echte toestellen en in de verdere implementatie worden getest.
Bij een eerdere `npm install` werden kwetsbaarheden gemeld. Controleer de
actuele melding met `npm audit` en beoordeel compatibele oplossingen voordat
je publiceert; een geforceerde upgrade of downgrade is niet uitgevoerd.
