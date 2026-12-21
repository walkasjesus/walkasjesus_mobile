# Huidige ontwikkelstatus en vervolgstappen

## Status

Deze ontwikkelronde sluit af met een **ontwikkelprototype**, geen openbare
release. Stap 02 is **nog niet klaar**.

### Gebouwd

- De ontwikkelbackend bevat registratie, e-mailbevestiging, inloggen en
  wachtwoordherstel. De groeps-API ondersteunt onder meer aanvragen,
  uitnodigingen, leiders en het selecteren en afronden van stappen. De API is
  met fictieve gebruikers getest, inclusief uitnodiging en goedkeuring.
  Een naam is verplicht bij nieuwe registraties. In het accountscherm zijn
  naam en e-mailadres zichtbaar; bestaande gebruikers kunnen hun naam
  toevoegen en alle gebruikers kunnen die wijzigen.
- De app heeft groepsschermen voor aanmaken, uitnodigen, goedkeuren,
  ledenbeheer en stapselectie en -afronding. Groepsleden kunnen de vastgelegde
  stapinhoud bekijken. In een geïsoleerde browserproef doorliepen twee fictieve
  accounts de uitnodiging, goedkeuring en afronding; de laatste leider kon
  niet vertrekken. Nederlandse en Engelse weergave zijn bekeken.
- Groepen kunnen kenmerken, doelgroep, aantal deelnemers, doel en een
  favoriete stap met illustratie instellen. Vindbare groepen zijn te filteren
  op frequentie, dag en dagdeel; een vrij ontmoetingsmoment is een alternatief
  en verschijnt niet in die filters. Deze gegevens zijn bij vindbare groepen
  ook zonder account zichtbaar. Leidersnamen tonen is uitgesteld;
  e-mailadressen blijven afgeschermd voor buitenstaanders.
- De navigatie bevat een vaste onderbalk, een afzonderlijk accountscherm en
  een scheiding tussen groepsactiviteiten en leidersfuncties. De appserver
  onthoudt per account de laatst geopende groep en toont leiders het aantal
  openstaande aanvragen. Een geopende groep of stap toont waar beschikbaar
  zijn illustratie in de onderbalk. Berichten en agenda zijn nog niet beschikbaar.
- Actieve groepsleden kunnen per groepsbehandeling privénotities opslaan.
  Een eerder opgeslagen voorbereidingsstatus blijft bewaard, maar is niet meer
  zichtbaar of aanpasbaar. Alleen de eigenaar krijgt die gegevens via de
  API; de voorbereiding kan ook vanaf de vastgelegde groepsstap worden geopend.
  Vanuit privévoorbereiding kunnen alle media en Bijbelverwijzingen van de
  momentopname tegelijk als bekeken of overgeslagen worden gemarkeerd.
  Inzage na vertrek is nog niet gebouwd. Deze eerste deelstap van taak 03
  is met twee fictieve accounts in een geïsoleerde omgeving getest.
- Groepsleden kunnen per behandeling Bijbelverwijzingen als één taak en media
  afzonderlijk of per rubriek als bekeken/geluisterd of overgeslagen markeren.
  Beide keuzes nemen de persoonlijke openstaande melding weg; opnieuw kiezen
  maakt de keuze ongedaan. Eerder afgevinkte items gelden als bekeken.
  Aantallen zijn persoonlijk; emoji's,
  reacties, vragen en antwoorden horen bij het media-item binnen de groep en
  blijven bij herhaling van de stap beschikbaar. Publieke stappen hebben geen
  interacties. Oud-leden kunnen toegestane reacties en voortgang alleen lezen
  via **Voormalige groepen**, niet wijzigen. Nieuwe leden zien geen oudere
  reacties en bij herintreding blijft de tussenperiode verborgen. Afvinken
  gebeurt via een brede balk; reacties en vragen hebben ieder een eigen
  uitklapbaar paneel. Emoji's staan bij het media-item; extra emoji's zijn via
  de pijl beschikbaar. Een persoonlijke teller toont ongelezen berichten en
  wordt ververst zolang de stap open is. Berichten worden per geopend paneel
  als gelezen gemarkeerd. Gesprekken worden pas geladen wanneer een paneel
  wordt geopend. De auteur kan eigen berichten bewerken; eerdere versies
  blijven behouden om de afscherming tussen lidmaatschapsperioden te bewaken.
  Groepsleden kunnen ook eigen vragen bij de algemene stapvragen toevoegen.
- Bij het openen van een catalogusstap na Home wordt voor ingelogde leden de
  behandeling van hun laatst geopende groep gebruikt. Is die stap daar niet
  gekozen, dan verschijnt de openbare stap met uitleg en een knop naar groepen.
  Een laadfout kan opnieuw worden geprobeerd. De app gebruikt de vastgelegde
  groepsmomentopname voor persoonlijke voortgang en groepsreacties.
- De website kent blijvende media-ID's. Een oude groepsmomentopname wordt niet
  gewijzigd: oude items worden alleen bij een unieke overeenkomst gekoppeld;
  anders blijven interacties voor dat item niet beschikbaar. De vereiste
  migraties zijn op de lokale website- en appdatabase uitgevoerd en de
  appcatalogus is lokaal ververst met media-ID's.
- De website levert een versieerbare export van 77 stappen. De appserver
  importeert die handmatig na validatie; een ongeldige import vervangt de
  actieve catalogus niet. Bestaande groepsmomentopnamen blijven ongewijzigd.
- De app toont een op titel doorzoekbare stappenlijst en een apart stapscherm.
  Daar staat de titel boven de tekening zonder nummer op de tekening, gevolgd
  door Bijbelverwijzingen, vragen en beschikbare mediarubrieken. Liederen staan
  onderaan. Primaire Bijbelteksten zijn vet, directe verwijzingen zijn standaard
  open en de overige categorieën ingeklapt. De menubalk springt naar beschikbare rubrieken; het WAJ-logo gaat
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
- Groepsvragen en hun publieke review, algemene chat, historieherstel, agenda,
  meldingen, offline gebruik en de overige onderdelen van
  taken 03–06 zijn toekomstig werk. Zie [BUILD_PLAN.md](BUILD_PLAN.md) voor de
  productregels en [CONTENT_REVIEW.md](CONTENT_REVIEW.md) voor bronnen en rechten.
- Mediaberichten zijn nog niet individueel te verwijderen.
  Accountverwijdering verwijdert de bijdragen. Keuze voor oudere geschiedenis,
  een volledig archief en de overige gespreksfuncties zijn nog niet gebouwd.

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
   aanvullende migraties; bestaande vrije ontmoetingsmomenten blijven behouden.
   migraties 0005 (privévoorbereiding), 0006 (laatst geopende groep) en 0007
   (media-interacties) zijn op de lokale ontwikkeldata toegepast. Migraties
   0008 en 0009 zijn daar eveneens toegepast en voegen status, leesregistratie
   en bewerkgeschiedenis toe; controleer voor andere installaties welke
   migraties ontbreken:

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

**Eerst de media-ID's veilig uitrollen.** De lokale website- en appmigraties
zijn uitgevoerd. De lokale websitedatabase bevat 1523 media met unieke ID's;
de ververste appcatalogus bevat 476 media, allemaal met ID. De twee bestaande
groepsmomentopnamen zijn ongewijzigd; hun 16 oudere media zijn uniek te
koppelen. De beheerde media-CSV is niet gewijzigd: bij vergelijking met de
database-export kwamen 99 bronrijen en 106 exportrijen niet overeen. Onderzoek
de verschillen voordat deze bron wordt aangepast. De overige stappen hieronder wijzigen
bestaande gegevens. Maak vooraf back-ups, kies één gezaghebbende websitedatabase
en stem publicatie van de media-CSV in de afzonderlijke datasubmodule af. Voer
ze pas uit met toestemming en controleer de uitkomst op een kopie:

1. Bekijk het migratieplan van de website en pas zo nodig migratie
   `0041_media_public_id` op de gezaghebbende database toe. Deze kent bestaande media willekeurige,
   blijvende UUID's toe. Onafhankelijke migraties van andere databases kennen
   andere UUID's toe; behandel ze daarom niet als dezelfde bron.
2. Exporteer met `export_media` eerst naar een **nieuw tijdelijk CSV-bestand**,
   vergelijk alle records en ID's met de bron en los eventuele dubbele records
   bewust op. Neem pas na controle de nieuwe `media_id`-kolom over in de
   beheerde media-CSV. Import en export weigeren conflicten of dubbele records
   in plaats van ID's stilzwijgend te vervangen.
3. Richt andere omgevingen in met de gezaghebbende database of importeer de
   gecontroleerde CSV in een lege database. Een al onafhankelijk gemigreerde
   database vereist vooraf afzonderlijke reconciliatie; verander geen bestaande
   ID's als er al appvoortgang of reacties aan gekoppeld kunnen zijn. Zonder
   die afstemming kan import terecht op een ID-conflict stoppen.
4. Pas na controle zo nodig de appmigratie 0007 toe en importeer de websitecatalogus
   opnieuw zoals hieronder. Oude snapshots blijven onveranderd; alleen
   eenduidig overeenkomende oude media worden aan de nieuwe ID gekoppeld.
   Een oudere catalogus zonder ID's levert voor die media geen interacties op.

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
deze ontwikkelronde slaagden 18 mobiele tests, de TypeScript-controle,
24 gerichte mobiele backendtests en 13 websitetests. iOS- en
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
