# Huidige ontwikkelstatus en vervolgstappen

## Status

Deze ontwikkelronde sluit af met een **ontwikkelprototype**, geen openbare
release. Stap 02 is **nog niet klaar**.

**Migratiegeschiedenis:** de mobiele migraties zijn samengevoegd tot één
initiële migratie voor een **nieuwe, lege database**. De onderstaande oudere
statusmeldingen en migratienummers zijn historisch; volg ze niet als upgradepad
voor bestaande databases. Behoud bestaande appdata en de bijbehorende
privacyguard tot een afzonderlijke datamigratie of expliciet toegestane reset
is geregeld. Zie ook de actuele media-ID-instructie verderop.

### Voorbereiding acceptatie (23 december 2026)

- Nieuwe registraties krijgen een eenvoudige, eenmalige rekensom en een
  bevestigingsdeadline van één uur. De vraag biedt beperkte bescherming en
  vervangt geen rate-limiting of misbruikbewaking. Migraties `0040` en `0041`
  zijn nog niet automatisch op bestaande databases toegepast. Plan en bewaak
  `purge_unconfirmed_accounts` elke minuut; bij uitval kan wissen later zijn.
  Bestaande accounts zonder deadline worden niet automatisch verwijderd.
- Melden van media, berichten en reacties en de bijbehorende beheer-API zijn
  verwijderd. Historische meldingen blijven bewaard en zijn niet via deze API
  toegankelijk. Bestaande verwijder- en anonimiseerregels blijven van toepassing.
- Conceptvoorwaarden `2026-12-23-draft-10` beschrijven deze wijzigingen in
  NL/EN; eerdere teksten en acceptaties blijven ongewijzigd. De gebruiker wil
  definitieve voorwaarden, maar de privacygegevens, verantwoordelijke grondslag
  en technische uitvoerbaarheid moeten nog worden uitgewerkt en beoordeeld.
  Deze versie is niet als definitief of juridisch goedgekeurd gepubliceerd.
- De appserver blokkeert `DEBUG=False` bewust en is nog niet geschikt voor
  echte gebruikersgegevens op internet. Het gewenste beleid van maximaal één
  jaar voor back-ups en logs is nog niet technisch ingericht of geverifieerd.
  Zie het acceptatieplan in de frameworkdocumentatie voordat iemand met echte
  gegevens gaat testen.

### Gelokaliseerde playlistmetadata

- Playlistnamen en beschrijvingen volgen nu de profieltaal. Nederlandse
  staptitels komen uit dezelfde bestaande PO-catalogus als de website;
  canonieke Engelse titels, revisies en reconciliatiemarkers blijven behouden.
  Een ontbrekende staptitelvertaling gebruikt de bestaande Engelse terugval.
- De Nederlandse playlist van stap 1 is live bijgewerkt naar
  `Wandel als Jezus - Stap 1: Bekeer u en geloof het evangelie`, met Nederlandse
  beschrijving. Teruglezen bij Spotify bevestigt dat de drie nummers en de
  Engelse playlistmetadata niet zijn veranderd.
- Voorwaardenversie `2026-12-23-draft-9` beschrijft gelokaliseerde metadata
  in NL/EN. De gebruiker keurde hernieuwde acceptatie goed. Versie 8 en oudere
  teksten blijven behouden. Beide lopende API-taalvarianten zijn gecontroleerd.
- Controle: 21 Spotify-websitetests en 2 account-/voorwaardentests, inclusief
  aanmaken/bijwerken in beide talen en het opnieuw-accepteren na versie 8.
  De Nederlandse catalogus is met formaatcontrole gecompileerd.

### Taalgebonden Spotify-playlists

- De gekozen schermtaal bepaalt de playlist op website en app. Standaard krijgt
  EN alleen media met taal `en`; NL krijgt `nl` plus `en`. `SPOTIFY_PROFILES`
  configureert dit per variant, met eigen merknaam, developer-app-client-ID en
  optioneel een eigen accountmarkt/callback. Een markt is geen taalfilter.
  Onbekende en neutrale taallabels worden niet stilzwijgend toegevoegd.
- Iedere variant heeft eigen versleutelde tokens, app-ID-controle, quota,
  synchronisatielease en playlistmarkers. OAuth bindt de gekozen taal en
  instellingen aan de sessie; de callback kan geen andere variant kiezen.
  Fouten van de ene variant verhinderen niet dat de andere wordt verwerkt.
- De goedgekeurde website-migratie `0049` is lokaal toegepast. Vooraf is op
  een tijdelijke database met bestaande gegevens gecontroleerd dat tokens,
  playlist-ID's, onzekere aanmaakstatus en revisies bewaard blijven.
  Oude gemengde playlists blijven als `legacy` geregistreerd en worden niet
  aangepast of als nieuwe EN/NL-playlist getoond. Terugdraaien naar één
  playlist per stap is bewust niet automatisch mogelijk zonder gegevensverlies.
- Nieuwe playlists worden op verzoek volledig automatisch beheerd: alleen
  actuele toegestane catalogusmedia blijven staan, ook als dat verwijdering van
  handmatige toevoegingen of leegmaken van de playlist betekent.
  Dit vervangt het eerdere alleen-toevoegen-beleid voor nieuwe playlists.
  Voorwaardenversie `2026-12-23-draft-8` legt dit in NL/EN uit; versie 7 blijft
  ongewijzigd bewaard.
- De app geeft zijn schermtaal expliciet door, laadt opnieuw bij taalwisseling
  en toont nooit de vorige taalrespons tijdens die wissel. Proxy en client
  weigeren ontbrekende of afwijkende taalidentificatie; nieuwe en oude
  servers moeten daarom samen worden bijgewerkt. Ook taalgebonden URL's
  blijven buiten de offlinecache. Een API-verzoek zonder taal kiest EN.
- Gerichte controles: 19 websitetests, 4 backendtests, 21 clienttests en
  TypeScript geslaagd. Nederlandse meldingen zijn vertaald en gecompileerd.
  Beide echte lokale API's leveren voor stap 43 EN: 3 liederen, 0 podcasts;
  NL: 4 liederen, 1 podcast. De oude gemengde playlistlink blijft verborgen.
  Dit is ook in de browser gecontroleerd: app op 320/1280 pixels in beide
  talen, plus stappen en Wet van de Messias op beide breedtes/talen.
  De tijdelijke apppreview is gestopt en de taalinstellingen zijn hersteld.
  Er zijn in deze ronde geen Spotify-mutaties uitgevoerd: vul de twee client-ID's
  in en autoriseer beide apps opnieuw voordat de nieuwe playlists worden
  gesynchroniseerd. Fysieke toestellen en live afspelen zijn niet getest.

### Spotify-tabjes en centrale playlists voor liederen en podcasts (vorige ronde)

- De podcastuitbreiding hergebruikt de liederencomponenten op stappen en Wet van
  de Messias en in de app; lessen blijven zoals expliciet gekozen ongewijzigd.
  Beide rubrieken delen dezelfde YouTube-/Spotify-voorkeur en toestemming,
  zonder dubbele DOM-ID's op de website. Podcast-only stappen laden ook de
  openbare metadata. De bestaande taalfilters blijven behouden: de Nederlandse
  podcast van stap 43 is niet zichtbaar in de Engelse mediaweergave.
- Spotify-afleveringen krijgen een eigen, van liederen gescheiden matchidentiteit.
  Matching controleert volledige titels en podcast-/uitgeversvermeldingen.
  Exact toegevoegde podcastnamen en afleveringsnummers zijn toegestaan;
  losse titelvoorvoegsels niet. De eerste afspeelbare passende aflevering wordt
  gebruikt. Bestaande read-only routes voegen achterwaarts compatibel
  `podcasts` toe; de proxy en client controleren track- en aflevering-URL's apart.
- Met expliciete bevestiging is de podcast van stap 43 gekoppeld aan
  `7JFcvhqGsESDYrreoO8lZS`. De live playlist is teruggelezen: twee liederen en
  precies eenmaal deze aflevering, met openbare zichtbaarheid en Engelse naam.
  Beide echte lokale API's leveren dezelfde koppeling en playlistlink.
  Andere stappen zijn in deze ronde niet live gesynchroniseerd.
- Voorwaardenversie `2026-12-23-draft-7` beschrijft de uitbreiding in NL/EN;
  de gebruiker heeft hernieuwd akkoord voor bestaande accounts goedgekeurd.
  Versie 6 en oudere teksten blijven behouden. De websiteprivacytekst benoemt
  ook podcasts; de nieuwe Nederlandse teksten zijn handmatig vertaald.
- Voor podcasts slaagden 14 websitetests, 4 backendtests en 20 clienttests, TypeScript,
  Python-syntax- en signatuurcontroles. De openbare proxy is met aflevering-
  URL's, foutieve typen en oude responses gecontroleerd. De browser toont
  gekoppelde rubrieken, gasttoegang, toestaan/intrekken en behoud na herladen.
  De Nederlandse website is op beide detailtypen gecontroleerd op 320 en 1280
  pixels; de app eveneens. De player is respectievelijk 292 en 300 pixels breed
  op 320 pixels. Engelse bediening en behoud van het bestaande taalfilter
  zijn apart gecontroleerd. Externe players zijn in interactietests nagebootst;
  live afspelen en fysieke toestellen zijn daarmee niet bewezen.
  De backendtests controleren ook hernieuwd akkoord na versie 6 en registratie
  met de huidige versie. Nederlandse catalogi zijn opnieuw gevalideerd en
  gecompileerd; de nieuwe voorwaardentekst heeft geen Python-syntaxfouten.

- Liederen krijgen een gezamenlijke YouTube-/Spotify-keuze voor de hele sectie
  wanneer beide diensten beschikbaar zijn. Reacties, conceptreacties en voortgang blijven gedeeld.
  Een tab kiezen bewaart de voorkeur bij het account; die is ook instelbaar via
  **Account > Voorkeursdienst voor muziek**. Ontbreekt een dienst, dan wordt de
  beschikbare getoond zonder de opgeslagen voorkeur te veranderen. Gasten
  bewaren hun keuze alleen op het apparaat en kunnen de openbare playlistlink
  zonder account openen.
- Na expliciet akkoord op voorwaardenversie `2026-12-23-draft-7` en online
  accountcontrole laden Spotify-players direct wanneer ze worden getoond,
  zonder autoplay of herhaalde privacytekst. Dit geldt ook voor groepslinks.
  Gasten kunnen na afzonderlijke eenmalige apparaattoestemming ook de player
  laden en die toestemming intrekken. Voor akkoord en offline wordt geen player
  geladen. Gastinstellingen en accountvoorkeuren blijven gescheiden.
- Publieke auteurmetadata worden achterwaarts compatibel meegeexporteerd.
  `sync_spotify` koppelt alleen exacte titel/artiest-overeenkomsten en kiest
  met productgoedkeuring het eerste afspeelbare resultaat in Spotify-volgorde.
  Dezelfde opname als op YouTube is niet gegarandeerd. De command onderhoudt
  openbare playlists op een centraal beheeraccount. Playlistnamen
  en beschrijvingen zijn Engels; de taal van de nummers blijft ongewijzigd.
  Expliciet anders benoemde versies worden niet gekoppeld, tijdelijke fouten
  niet opgeslagen als afwezigheid en bestaande playlistnummers niet verwijderd.
  Een matchingbeleidsversie in de interne cachesleutel voorkomt hergebruik van
  beslissingen uit het eerdere beleid dat meerdere uitvoeringen weigerde.
- Installatie en autorisatie staan in README. De ontbrekende mobiele
  voorkeurentabel veroorzaakte de laad-/opslagfout; migratie 0039 is met toestemming
  op de lokale database uitgevoerd. Website-migraties 0047 en 0048 zijn ook
  uitgevoerd. De website beheert nu PKCE, tokens, matching en playlists;
  de mobiele backend alleen de accountvoorkeur en publieke leesproxy.
  Spotify-configuratie is lokaal naar de private website-instellingen verplaatst.
  De website gebruikt PKCE, geen Spotify Client Secret. De afzonderlijke
  `SPOTIFY_TOKEN_KEY` is gevalideerd en behouden; de ingestelde markt is `NL`.
  De lokale website-callback is geregistreerd en de beheerautorisatie is
  geslaagd. Voor Personal API-toegang moet de eigenaar van de developer-app
  Premium hebben; alleen een toegestane Premium-gebruiker toevoegen volstaat niet.
- De actieve mobiele catalogus is met toestemming vanuit de openbare
  website-export vernieuwd: alle 204 liederen hebben nu artiestmetadata.
  Bestaande groepsmomentopnamen, gesprekken en privegegevens zijn niet gewijzigd.
- Getest met fictieve gegevens: backendmatching, tokenrotatie, quota-afhandeling,
  idempotente playlists, voorwaarden, accountisolatie en accountwissen; aparte
  exporttests controleren het auteurveld. Browserchecks op 320 en 1280 pixels
  controleren automatische previews, gedeelde reacties en voorkeur na opnieuw
  inloggen. Spotify heeft op 320 pixels 300 pixels werkelijke breedte, zonder
  pagina-overloop. Externe diensten zijn hierbij grotendeels nagebootst; het
  officiele embedvoorbeeld is ook live bekeken. Een geldige embed-HTTP-status
  bewijst geen beschikbaar nummer: Spotify kan een foutpagina binnen het iframe
  tonen, daarom blijft de directe link aanwezig.
- In de vorige ronde slaagden 77 backendtests, 14 website-exporttests, 70
  clienttests, TypeScript en web-/iOS-/Android-exports. In deze ronde slaagden
  23 gerichte mobiele backendtests, 24 website-/exporttests en 70 clienttests,
  plus TypeScript, syntaxchecks, Django-checks en migratieconsistentie.
  Dit controleert ook voorkeurbehoud, publieke toegang en de leesproxy zonder
  doorsturen van accountgeheimen. Platformexports zijn niet opnieuw uitgevoerd.
- Website-stappen en Wet van de Messias gebruiken tabjes met een
  apparaatvoorkeur en eenmalige, intrekbare Spotify-toestemming; lessen niet.
  Browserchecks in NL en EN op 320 en 1280 pixels controleren beide pagina's,
  voorkeurbehoud na herladen, toetsenbordbediening, toestemming/intrekken en
  een zichtbare opslagfout. De websiteplayer is op 320 pixels 292 pixels breed,
  zonder horizontale overloop of pagina-JavaScriptfouten. Externe players zijn
  nagebootst; dit bevestigt geen live Spotify-beschikbaarheid.
- In de eerdere matchingronde zijn 11 gerichte websitetests en beide Python-syntaxchecks geslaagd
  voor het nieuwe matchingbeleid. Met expliciete toestemming is stap 1 live
  gesynchroniseerd: drie matches en een openbare playlist met Engelse naam.
  De playlist is bij Spotify teruggelezen en bevat de drie geselecteerde
  nummers; de draaiende website-API levert de drie matches en playlistlink
  zonder pending- of syncfout. In die matchingronde is geen UI-code gewijzigd;
  browser- en platformcontroles zijn toen niet opnieuw uitgevoerd.
- De nieuwste UI-ronde plaatst op stappen en Wet van de Messias precies twee
  knoppen rechts naast Liederen, in de bestaande studieknopstijl. De toestemming
  staat onder de playlistlink met een opvallende inverted knop.
  De mobiele songroute is nu openbaar; accountvoorkeuren blijven afgeschermd.
  De actieve catalogus was al actueel: ontbrekende knoppen kwamen ook door
  oude groepsversies zonder artiest. Met expliciete productgoedkeuring mag
  alleen een unieke exacte URL/titel-match die weergave verrijken; een bekende
  afwijkende artiest blijft geweigerd. Geen nieuwe import of wijziging van
  momentopnamen, reacties of voortgang is nodig.
- Voor deze UI-wijzigingen slaagden 11 gerichte websitetests, twee mobiele
  backendtests, 19 clienttests, TypeScript en de JavaScript-syntaxcheck.
  Browserchecks in NL en EN op 320 en 1280 pixels controleren de gezamenlijke
  keuze en toestemming. Op beide websitepagina's staan de knoppen ook op
  320 pixels naast de kop; de players zijn 292 pixels breed zonder overloop.
  In de app zijn de gastplaylist, keuze, toestemming, intrekken, behoud na
  herladen en zichtbare opslagfout gecontroleerd; de player is 300 pixels breed.
  De lokale API's zijn echt gebruikt, externe players nagebootst. Dit bewijst
  geen fysieke iOS-/Android-weergave of live afspelen. Platformexports zijn
  deze UI-ronde niet opnieuw uitgevoerd.
- De volledige catalogussynchronisatie en quota-acceptatie zijn nog niet
  uitgevoerd. Fysieke toestellen, MariaDB-concurrentie en
  juridische/publicatieacceptatie blijven open.

### Eigen groepsvragen en linkkaarten

- Eigen groepsvragen hebben rechts een rood verwijderkruisje met bevestiging.
  Bestaande leidersrechten, servercontrole en toegestane archiefversies blijven
  behouden; offline worden geen verwijderacties aangeboden.
- Spotify-links tonen het officiele volledige logo en gebruiken nu de
  automatische player volgens de voorwaarden hierboven.
  De oorspronkelijke link blijft ook bij ontbrekende previews beschikbaar.
  Website-/bloglinks tonen zoals gekozen alleen een lokale kaart met icoon,
  ingevoerde titel en domeinnaam; er worden geen afbeeldingen of teksten opgehaald.
- De vorige previewronde introduceerde voorwaardenversie `2026-12-22-draft-5`, in NL en EN. Bestaande
  accounts moeten opnieuw akkoord gaan; oude teksten en akkoordbewijzen blijven
  behouden. Zie README voor bronrechten en beperkingen.
- In die vorige previewronde gecontroleerd: 52 gerichte backendtests, vier previewtests, TypeScript en
  web-/iOS-/Android-bundels. Met fictieve gegevens zijn verwijderen/annuleren,
  linkkaarten en de live Spotify-player in de browser gecontroleerd op 320 en
  1280 pixels, in NL en EN. Spotify wordt niet vooraf geladen, de gedeelde URL
  bevat geen trackingparameters en sluiten verwijdert het iframe.
  Fysieke iOS-/Android-toestellen en MariaDB zijn niet getest.

### Accountwelkom en groepsstappen

- Na registratie vermeldt de popup het opgegeven e-mailadres en opent daarna
  het scherm voor de bevestigingslink. De formulering blijft voor bestaande
  accounts bewust algemeen. Nieuwe accounts zien na hun eerste aanmelding een
  welkom over groepen aanmaken en erbij aansluiten. Bevestiging wordt per
  account bewaard; bestaande accounts krijgen deze melding niet alsnog.
- Actieve groepsleden kunnen voordrachten selecteren en starten. De lijst
  toont stapillustraties en sluit afgeronde stappen uit bij het zoeken.
  Het oude vrije veld voor aantal deelnemers verdwijnt uit de app; bestaande
  gegevens en het API-veld blijven behouden voor compatibiliteit.
- Backendmigratie 0038 voegt een standaard uitgeschakelde welkomststatus toe
  en is toegepast op de lokale ontwikkelomgeving.
- Gecontroleerd: 44 gerichte backendtests, 65 clienttests, TypeScript en
  web-/Android-/iOS-exports. De account- en groepsschermen zijn met fictieve
  gegevens in de browser bekeken op 320 en 1280 pixels; fysieke toestellen
  zijn niet gecontroleerd.

### Groepsmedia en groepen ontdekken

- Bij groepsmedia kan de maker van de bron worden ingevuld; deze wordt ook
  meegestuurd bij een voorstel voor websitebeoordeling. YouTube-links bij
  groepsmedia en Shorts kunnen een voorbeeld tonen via de bestaande dienst.
  Een eigen groepsafbeelding heeft voorrang.
- Groepsinformatie toont de gesproken taal. Ontdekken ondersteunt filters
  voor taal, doelgroep, plaats, huidig ledenaantal en ingestelde maximale
  groepsgrootte. De kaart toont alleen vindbare groepen met een bevestigde
  plaatslocatie. Een leider kiest deze locatie expliciet in de
  groepsinstellingen; bestaande groepen krijgen niet automatisch een pin.
  De numerieke groepscapaciteit wordt afzonderlijk ingesteld en is geen
  automatische toelatingsregel.
- Plaatszoeken gebruikt OpenStreetMap/Nominatim en de kaart gebruikt
  OpenStreetMap-tegels en Leaflet. Zie README en bouwplan voor privacy,
  bronvermelding, caching en de beperkingen voor ontwikkelgebruik. De
  conceptvoorwaarden zijn bijgewerkt naar draft 4. Backendmigratie 0037 is
  op de lokale ontwikkelomgeving toegepast.
- Gecontroleerd: 79 gerichte backendtests, zeven websitetests, 64 clienttests,
  TypeScript en web-/iOS-/Android-exports. De browserproeven gebruikten
  fictieve gegevens op 320 en 1280 pixels; externe afbeeldingen, tegels en
  plaatszoekresultaten zijn daarbij nagebootst. Fysieke toestellen en de
  live externe integraties zijn niet getest. Dit is geen productieacceptatie.

### Compacte berichten en groepsstappen

- Kanalen en privégesprekken hebben een gedeelde compacte kop met rond
  pictogram, een op één regel afgekorte titel, terugpijl en driepuntjesmenu.
  Zoeken, foto's/links en waar van toepassing kanaalafbeelding wijzigen of
  privéblokkeren blijven via dat menu bereikbaar. De bovenliggende
  Kanalen/Privé-tabjes verdwijnen alleen zolang een gesprek openstaat.
- De fotokeuze verschijnt als verwijderbaar voorbeeld in het berichtveld,
  ook bij mediareacties. Bijschriften staan onder de verzonden foto.
  Het volledige berichtvak ondersteunt lang indrukken en toetsenbordactivatie.
  **Antwoord** vervangt **Beantwoorden**. **Antwoord privé** bij andermans
  bericht opent het privégesprek via de bestaande serverrechten. Er wordt
  geen groepsbericht of groepsfoto automatisch gekopieerd. In een bestaand
  privégesprek blijft antwoorden binnen dat gesprek.
- Groepsstappen zijn gescheiden in **Nieuwe Stap** (voordrachten en kiezen),
  **Actieve Stappen** en **Afgeronde stappen**. Actieve en afgeronde stappen
  zijn compacte rijen met rond stapicoon, stapnummer, titel en openingspijl.
  Bestaande leidersacties blijven beschikbaar. De tweede pollknop heet
  **Bevestigen**.
- Gecontroleerd met fictieve gegevens: NL op 320 px en EN op 1280 px,
  stapfilters, afgekorte gesprekskop, terugnavigatie, toetsenbord en lang
  indrukken op de berichtpadding, fotovoorbeeld en upload in privéberichten
  en mediareacties, bijschriftvolgorde, zoeken, gedeelde media,
  blokkeren/deblokkeren en pollbevestiging. Privé antwoorden is vanuit een
  kanaal én mediareactie getest; een geweigerde ontvanger werd afzonderlijk
  nagebootst in de browser.
- TypeScript, 61 clienttests en web-/iOS-/Android-exports geslaagd.
  De gerichte backendregressie omvat 65 geslaagde tests en één bewuste
  MariaDB-skip. Geen API-contract, migratie of dependency gewijzigd.
  Fysieke toestelacceptatie blijft open; deze appfuncties hebben geen
  overeenkomstige groepschat op de publieke website.

### Verbeteringen groepsmedia en gesprekken

- Bovenaan groepsmedia staat een opvallende knop **Media toevoegen**, met
  het invoerformulier direct eronder. **Alles bekeken** en **Alles geskipt**
  werken voor alle zichtbare groepsmedia, persoonlijk per behandeling.
  De collectie-API accepteert `PUT` met `ids` en `status`; maximaal 500
  IDs worden per atomair gecontroleerd verzoek verwerkt. Grotere selecties
  worden zonder extra gebruikershandeling in opeenvolgende batches verwerkt.
- **Deel met alle groepen** opent direct de bestaande reviewroute, met
  twee type-afhankelijke reflectievragen en compacte rechtenuitleg onder
  afzonderlijke kopjes. Delen blijft expliciet en publicatie vereist
  websitegoedkeuring. De oude appactie om een ingediende link terug te trekken
  is verwijderd; privacy- en moderatiewissen blijven beschikbaar.
- Berichten en mediareacties delen de compactere composer, met behoud van
  44-pixel-aanraakknoppen. Mediareacties hebben dezelfde lokale datumlabels
  als kanalen en privégesprekken.
- Alle fotokiezers en uploadserializers accepteren maximaal 10 MB.
  De server verkleint tot maximaal 1600 pixels per zijde en 1,5 MB, verwijdert
  metadata en behoudt de bestaande controles op formaat, animatie en pixels.
  Werk eerst de backend bij; er is geen nieuwe migratie of dependency nodig.
- De datumpoll houdt binnen zijn scrollvenster ruimte vrij voor het
  notificatiebolletje. Bevestiging opnieuw sturen en een bevestigingslink
  invoeren staan bij **Nieuw account**, niet standaard bij inloggen.
  Handmatig invoeren van een herstel-link blijft ook via wachtwoordherstel
  bereikbaar.
- Gecontroleerd: 63 gerichte backendtests, 61 clienttests, TypeScript en
  web-/iOS-/Android-exports. Browserproeven gebruikten uitsluitend fictieve
  gegevens: NL op 320 px en EN op desktop, bulkvoortgang, reviewbevestiging,
  datumlabels, accountknoppen en volledig zichtbare pollmeldingen.
  Een synthetische foto van 6.744.902 bytes is via de app geüpload en
  teruggebracht tot circa 1.409.690 bytes. De externe reviewdienst werd in
  deze geïsoleerde UI-proef nagebootst; overdracht heeft bestaande API-tests.
  Native toestelacceptatie is hiermee niet uitgevoerd.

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
- Groepen kunnen kenmerken, doelgroep, maximale groepsgrootte, doel en een
  favoriete stap met illustratie instellen. Vindbare groepen zijn te filteren
  op frequentie, dag en dagdeel; een vrij ontmoetingsmoment is een alternatief
  en verschijnt niet in die filters. Deze gegevens zijn bij vindbare groepen
  ook zonder account zichtbaar. Leidersnamen tonen is uitgesteld;
  e-mailadressen blijven afgeschermd voor buitenstaanders.
- De navigatie bevat een vaste onderbalk, een afzonderlijk accountscherm en
  een scheiding tussen groepsactiviteiten en leidersfuncties. De appserver
  onthoudt per account de laatst geopende groep en toont leiders het aantal
  openstaande aanvragen. Een geopende groep of stap toont waar beschikbaar
  zijn illustratie in de onderbalk. Berichten en agenda zijn beschikbaar na inloggen.
- De groepsagenda ondersteunt afspraken, aanwezigheid (ja/misschien/nee),
  datumpolls met 1–20 opties, bevestigen, wijzigen en annuleren door alle
  actieve leden. Na vertrek is er geen toegang meer tot deze groepsagenda.
  Pollbevestiging verandert hetzelfde record in een afspraak en is herhaalbaar
  voor dezelfde optie; een andere gelijktijdige keuze geeft een conflict.
  Stemmen worden niet stilzwijgend als aanwezigheid overgenomen.
  Bij een gewijzigde afspraaktijd vervalt de eerdere aanwezigheid.
  Een optionele stap is doorzoekbaar op nummer of titel en wordt ook via het
  bestaande voorstelmechanisme aan de leiders voorgedragen. Een gekozen
  stapnummer, gelokaliseerde staptitel en link blijven als momentopname bewaard.
- De agenda begint met een maandoverzicht en overlappende groen/oranje/rode
  aantallen voor ja/misschien/nee. Details openen na aanklikken. Een aangeklikte
  dag start een afspraak of poll met die datum; dagdeel en weekritme worden
  vanuit de groep voorgesteld. Reeksen maken 1–52 zelfstandige bijeenkomsten,
  standaard 10. Elke poll krijgt eigen stemmen en wordt apart bevestigd;
  wijzigen en annuleren blijven per bijeenkomst. Een request_key maakt retries
  idempotent; ongeldige reeksen slaan helemaal niets op.
- De toesteltijdzone wordt automatisch gebruikt. De gebruiker kiest datums
  met een kalender en vult gewone lokale tijden in. Herhaling behoudt de
  lokale kloktijd over zomertijdwissels. Onmogelijke tijden geven een fout;
  bij dubbelzinnigheid wordt automatisch de eerste instantie gekozen.
- Afspraken worden eenmalig via het systeemformulier naar de telefoonagenda
  geëxporteerd; op web wordt een RFC 5545-bestand gemaakt. Wijzigingen en
  annuleringen worden niet automatisch gesynchroniseerd. De Expo Calendar
  `legacy`-ingang biedt dit formulier zonder kalender-leesrechten op Android
  en iOS 17+. Op oudere iOS-versies vraagt de module agendatoegang.
  Bouw na de nieuwe native dependency opnieuw een ontwikkelbuild.
- Aanmaken, wijzigen, bevestigen en annuleren geven andere huidige leden
  een in-appmelding. De categorie Agenda is standaard aan en kan bij Account
  worden uitgezet. Meldingen hebben een persoonlijke leesgrens; een later
  toegevoegde update wordt daardoor niet onbedoeld gelezen. Ook ongelezen
  annuleringen zijn bereikbaar via de compacte lijst met nieuwe updates,
  ook als ze buiten de getoonde maand vallen.
  Buiten het agendascherm wordt alleen het aantal opgevraagd; volledige
  agenda-inhoud wordt pas bij openen geladen. Verversen gebeurt bij openen,
  terugkeer naar de app en iedere 30 seconden in de voorgrond.
- Actieve groepsleden kunnen per groepsbehandeling privénotities opslaan.
  Een eerder opgeslagen voorbereidingsstatus blijft bewaard, maar is niet meer
  zichtbaar of aanpasbaar. Alleen de eigenaar krijgt die gegevens via de
  API; de voorbereiding kan ook vanaf de vastgelegde groepsstap worden geopend.
  Vanuit Privé notities kunnen alle media en Bijbelverwijzingen van de
  momentopname tegelijk als bekeken of overgeslagen worden gemarkeerd.
  Toegestane eigen notities zijn na vertrek alleen-lezen beschikbaar. Deze eerste deelstap van taak 03
  is met twee fictieve accounts in een geïsoleerde omgeving getest.
- Groepsleden kunnen per behandeling Bijbelverwijzingen als één taak en media
  afzonderlijk of per rubriek als bekeken/geluisterd of overgeslagen markeren.
  Beide keuzes nemen de persoonlijke openstaande melding weg; opnieuw kiezen
  maakt de keuze ongedaan. Eerder afgevinkte items gelden als bekeken.
  Aantallen zijn persoonlijk; emoji's,
  reacties, vragen en antwoorden horen bij het media-item binnen de groep en
  blijven bij herhaling van de stap beschikbaar. Publieke stappen hebben geen
  interacties. Oud-leden kunnen toegestane reacties en voortgang alleen lezen
  via **Voormalige groepen**, niet wijzigen. Nieuwe leden zien oudere reacties
  alleen als de leider dat bij toelating toestaat; bij herintreding blijft de
  tussenperiode verborgen. Afvinken
  gebeurt via een brede balk; reacties en vragen hebben ieder een eigen
  uitklapbaar paneel. Bij berichten staan alleen gebruikte emoji's zichtbaar;
  via berichtacties verschijnen de voorgestelde en overige emoji's.
  Bij media opent een afzonderlijke actie de emoji-keuze.
  Een persoonlijke teller toont ongelezen berichten en
  wordt ververst zolang de stap open is. Berichten worden per geopend paneel
  als gelezen gemarkeerd. Gesprekken worden pas geladen wanneer een paneel
  wordt geopend. De auteur kan eigen berichten bewerken; eerdere versies
  blijven behouden om de afscherming tussen lidmaatschapsperioden te bewaken.
  Groepsleden kunnen ook eigen vragen bij de algemene stapvragen toevoegen.
  Een persoonlijke ongelezenteller staat bij de groepsvragen en in het
  stapmenu. Bij openen worden zichtbare vragen als gelezen gemarkeerd; een
  open paneel ververst bij nieuwe vragen. Actieve leden zien namen van andere
  actieve leden; anders verschijnt het lidnummer. Werk de backend vóór de app
  bij voor de nieuwe leesstatus en namen.
  De auteur kan eigen berichten verwijderen; leiders kunnen ook groepsvragen
  van anderen verwijderen. Oud-leden behouden de eerder toegestane versie
  wanneer verwijdering buiten hun lidmaatschapsperioden plaatsvindt. Bij de
  eerste toelating kiest de leider of eerdere groepsgeschiedenis zichtbaar is.
  Zonder die keuze zijn ook eerder toegevoegde groepsmedialinks niet zichtbaar.
  Bij herintreding blijft de tussenliggende periode verborgen.
- Via **Berichten > Kanalen** en **Groepen > Samen > Berichten** kunnen leiders kanalen maken en leden
  tekstberichten en antwoorden plaatsen, bewerken, verwijderen en met emoji
  reageren. Een stapgesprek wordt per groep en stap hergebruikt bij herhaling.
  Berichten worden met cursors opgehaald; bij vertrek blijven toegestane
  berichten, versies en reacties alleen-lezen beschikbaar via het groepsarchief.
  Gewoon verwijderen kan voor oud-leden een eerdere versie zichtbaar laten.
  Binnen een gesprek kan worden gezocht in de voor het lid zichtbare versie
  van berichten, ook in het oud-lidarchief. De zoekterm gaat in een POST-body,
  niet in de URL; configureer serverlogs zonder verzoekinhoud. Werk de backend
  vóór de app bij. Leiders kiezen bij een nieuw kanaal een pictogram of een
  eigen afbeelding met rechtenbevestiging. De afbeelding wordt privé bewaard,
  op dezelfde wijze gevalideerd en ontdaan van metadata als bij groepsmedia,
  en is alleen zichtbaar binnen toegestane lidmaatschapsperioden. Vervangen
  verwijdert de oude afbeelding, ook als die buiten de zichtbare historie valt.
- **Berichten > Privé** toont bestaande privégesprekken en laat gebruikers een
  gesprek starten met een actief groepslid of via een exact e-mailadres.
  Buiten gedeelde groepen moet de ontvanger nieuwe gesprekken eerst toestaan
  in de accountinstellingen. Bestaande gesprekken blijven beschikbaar na
  vertrek uit een groep. Tekst, antwoorden, zoeken, bewerken, verwijderen en
  emoji zijn ondersteund; eigen berichten tonen één vinkje voor verstuurd en
  twee half overlappende vinkjes voor gelezen door de ontvanger. Kanaal- en privéberichten tonen
  persoonlijke ongelezentellers en proberen te scrollen naar het eerste
  ongelezen bericht. Leesstatus wordt bijgewerkt voor zichtbaar gemaakte
  berichten; toestelgedrag, toetsenbord en overlays vereisen nog controle op
  echte iOS- en Android-toestellen. Foto's en link- en foto-overzichten zijn
  toegevoegd aan groeps- en privégesprekken en aan vragen en reacties.
  Eigen berichten staan rechts, andere links in dezelfde 85%-berichtballonnen
  als groepsvragen en reacties. Ingedrukt houden opent emoji's en compacte,
  verticale berichtacties; bewerken/verwijderen staan niet meer in de kop.
  Oudere chatberichten laden automatisch bij omhoog scrollen en behouden de
  zichtbare positie. Foto's verschijnen direct in de berichtballon en openen
  na aantikken volledig scherm. Afbeeldingen worden gevalideerd en ontdaan van
  metadata; ophalen gebeurt nabij de zichtbare berichten via
  een afgeschermd endpoint zonder cache of downloadlink. Berichten kunnen
  expliciet worden doorgestuurd naar een bestaand privégesprek of een kanaal
  van een eigen groep. Ook een afbeelding kan worden meegestuurd.
- Een profielafbeelding of gekleurde voorletter is zichtbaar voor ingelogde
  gebruikers, onder meer bij reacties en in de accountnavigatie. De server
  verkleint profielfoto's, verwijdert metadata en geeft ze uitsluitend aan
  ingelogde gebruikers. De fotoafspraak staat nu in de versiegebonden
  conceptgebruiksvoorwaarden, niet meer in afzonderlijke fotopopups.
- De profielafbeelding staat links naast de naam; de kleurkiezer in de popup
  toont direct een rond kleurvoorbeeld en vereist geen RGB-/hexinvoer. Gedeelde
  goudkleurige selectie-indicatoren zijn 21px (25% kleiner); de bedieningsruimte
  blijft minimaal 44px. Bovenhoekbadges gelden voor alle mobiele schermen.
  Antwoordvoorbeelden gebruiken een subkader met auteursnaam en maximaal twee
  regels tekst. De berichten-API levert daarvoor `reply` (of `null`), ook bij
  paginering en zoeken, met de toegankelijke versie en zonder verwijderde of
  verborgen inhoud. Werk de backend bij voordat deze client wordt uitgerold;
  hiervoor is geen nieuwe databasemigratie nodig.
- Voor conceptvoorwaarden gebruikt de registratie nu `terms_version` en
  `terms_accepted: true`. `GET /api/v1/accounts/terms/` levert de actuele
  taalversie en persoonlijke akkoordstatus; een ingelogde gebruiker bevestigt
  via POST met dezelfde velden. Migratie `0031_terms_acceptance` voegt uitsluitend
  akkoordregistraties toe. Voer deze uit en rol de backend uit vóór de client.
  Bestaande accounts krijgen geen automatisch akkoord. Beschermde appfuncties
  vereisen de actuele versie; profielbeheer en uitloggen blijven bereikbaar.
  Oude `photo_agreed`-velden blijven voor compatibiliteit bestaan, maar verlenen
  geen voorwaardenakkoord en worden niet meer via fotopopups gevraagd.
  De tekst blijft via de accountinstellingen leesbaar. Het concept moet vóór
  productie juridisch/privacy-inhoudelijk worden beoordeeld. Beoordeel bij
  relevante uitbreidingen ook de voorwaarden en het privacybeleid volgens
  de onderhoudsregel in [het bouwplan](BUILD_PLAN.md).
- De goedgekeurde uitbreiding van taak 03 gebruikt migratie
  `0032_notes_and_contact`: alleen een optioneel `notes_document`-JSON-veld
  en een afzonderlijk accountcontact met optioneel telefoonnummer.
  Deze migratie is lokaal toegepast; bestaande notities worden niet gewist of
  herschreven. Voorbereiding blijft per eigenaar afgeschermd. Een opmaakdocument
  bevat `blocks` met `heading` en `runs` met `text`, `bold`, `italic` en
  `underline`; de server valideert het schema en leidt de bestaande platte
  `notes` daaruit af. Een legacy-update zonder document wist alleen oude opmaak.
  De tekstlimiet blijft 20000 tekens, inclusief alineascheiding.
  Profiel-GET/PATCH gebruikt daarnaast `phone`; een leeg nummer verwijdert de
  waarde. Groepsleden bevatten nu `name`, `email` en `phone`, uitsluitend voor
  actieve groepsleden, met `private, no-store`. Rol de backend en migratie uit
  voordat de nieuwe client deze velden verwacht.
- De notitie-editor gebruikt eigen offline-HTML, een gesandboxte iframe op web
  en `react-native-webview` 14.0.1 op native, gelijk aan de Expo-bundelversie.
  Alleen tekstplakken en de vaste opmaak zijn beschikbaar; geen externe editor,
  CDN, HTML-opslag of nieuwe dienst. WebView en de toegevoegde transitieve
  `escape-string-regexp` 4.0.0 zijn MIT; hun notices staan gebundeld en leesbaar
  bij Licenties en bronvermeldingen. Installeer de gewijzigde lockfile vóór
  bouwen. De installatie meldde 13 dependencykwetsbaarheden (2 moderate,
  11 high); er is geen audit of brede dependency-upgrade uitgevoerd, noch
  vastgesteld welke meldingen nieuw zijn. Native toetsenbord, selectie,
  opmaak en WebView-navigatie moeten nog op echte iOS/Android-toestellen worden
  gecontroleerd.
- Groepsvragen gebruiken de nieuwe idempotente POST-route
  `/api/v1/groups/{group}/treatments/{treatment}/questions/share/` met `text`
  (maximaal 256 tekens). Het bestaande vragenarchief blijft bewaard, maar de
  lijst toont geen replies of chatcomposer; replies tellen niet meer als
  ongelezen groepsvragen. Mediavragen en hun replies blijven onder Reacties
  beschikbaar. De twee deelknoppen houden lokale plaatsing gescheiden van
  website-review, ook bij gedeeltelijke fouten.
- De nieuwe onveranderlijke voorwaardenversie `2026-12-21-draft-2` voegt in
  NL/EN de contactzichtbaarheid, privé-opmaaknotities en lokale/publieke
  vraagdeling toe. Draft-1 blijft ongewijzigd beschikbaar; bestaande accounts
  moeten opnieuw expliciet akkoord geven. Dit blijft een juridisch en
  privacy-inhoudelijk te beoordelen ontwikkelconcept.
- Controles van deze uitbreiding: 113 backendtests uitgevoerd, waarvan 112
  geslaagd en één MariaDB-specifieke test overgeslagen; 45 clienttests,
  TypeScriptcontrole en web/iOS/Android-exports geslaagd. Browsercontroles met
  een geïsoleerde fictieve database op desktop en 320px: opmaak
  opslaan/heropenen/annuleren, koppen en platte-tekstplakken, opslaan bij een
  gesimuleerde netwerkfout, contactgegevens en verversen na accountwijziging,
  direct lokaal delen, behoud bij een gesimuleerde reviewfout, vraagbewerking
  via lang indrukken en toetsenbord, mediakaders, emoji-plus op dezelfde rij,
  groene bekekenstatus en grijze skippedstatus. Chattijden, overlappende
  leesvinkjes en drie lokale dagverdelers gecontroleerd; 55 naar 65 berichten
  bij omhoog bladeren behield dezelfde ankerpositie (0px verschuiving).
  Fysieke toestellen en MariaDB blijven afzonderlijke acceptatiecontroles.
- Bij ja/misschien/nee in de agenda wordt de meegestuurde persoonlijke
  meldingsgrens (`through`) als gelezen geregistreerd. Latere updates en
  meldingen van andere leden blijven onaangeroerd. De losse knop voor gelezen
  markeren is verwijderd; een geopende annulering wordt automatisch gelezen.
- Accountinstellingen bewaren meldingsvoorkeuren serverbreed voor groeps- en
  privéberichten, groepsmedia, vragen, reacties, lidmaatschapsaanvragen en
  groepsstappen en actieve uitnodigingen. Een actieve groepsgenoot ontvangt een groepsstapmelding als
  een ander een stap voordraagt, kiest of afrondt. Het openen van de betrokken
  stap of het bekijken van het stappenoverzicht wist zichtbare meldingen; later
  binnengekomen meldingen blijven bewaard. Meldingen tijdens een onderbreking
  van het lidmaatschap worden niet aangemaakt.
  Uitgeschakelde categorieën verbergen aantallen, niet de inhoud of leesstatus.
  Leiders zien aantallen open aanvragen en actieve uitnodigingslinks per groep
  en onderdeel. Goedgekeurde leden krijgen een persoonlijk welkomstbericht;
  hun eerste groep wordt automatisch geopend. Pushmeldingen zijn nog niet gebouwd. De nieuwe app
  verwacht de uitgebreide API: voer migraties tot en met `0032` eerst op de
  appserver uit en werk daarna de app bij. Test migraties en gelijktijdige
  lees- en aanmaakacties nog op MariaDB voordat dit publiek wordt ingezet.
- Actieve groepsleden kunnen bij een stap links met titel, type en taal delen.
  Deze groepsmedia zijn niet publiek en worden niet automatisch voorgesteld.
  Ze tonen het type en de ingevoerde titel, en ondersteunen persoonlijke
  voortgang en dezelfde emoji, reacties, vragen en ongelezentellers als
  catalogusmedia. Discussies blijven bij herhaling van de stap beschikbaar;
  voortgang geldt per behandeling. Bestaande voorbeeldafbeeldingen blijven
  zichtbaar binnen de toegestane historie; de app biedt geen knoppen meer om
  ze toe te voegen, wijzigen of verwijderen. YouTube-voorbeelden gebruiken
  de bestaande previewdienst; een link openen gaat naar de externe aanbieder.
  Afbeeldingen gaan niet mee naar website-review.
  De groepsleider en degene die een item toevoegde kunnen het na bevestiging
  definitief wissen, inclusief groepsreacties en afbeeldingen. Het wisjournaal
  voorkomt herstel uit een oude database; een websitevoorstel of publieke
  resource blijft bestaan. De app biedt geen melding voor groepsmedia meer.
  Werk voor deze functies eerst de backend en daarna de app bij.
  De rubriek staat aanvankelijk open en is ook vanuit het stapmenu bereikbaar;
  beide tonen de groepsafbeelding, of een algemeen groepsicoon als terugval.
  Een persoonlijke teller bij de rubriek en het menu toont hoeveel zichtbare
  groepsmedia nog niet als bekeken of geskipt zijn gemarkeerd; ook ingeklapt
  wordt die iedere 30 seconden ververst. Openstaande items hebben ook zelf een
  melding; de menuknop opent het nieuwste openstaande item, ook bij Shorts.
  Een lid kan ze afzonderlijk en met een rechtenverklaring voorstellen voor
  website-review; alleen stapnummer, titel, auteur, URL, type en taal worden
  gedeeld. De app toont de reviewstatus en een eventuele algemene afwijsreden.
  De beoordelaar kan een andere publieke stap kiezen en een aparte toelichting
  meegeven. Alleen de indiener en groepsleiders zien de toelichting en gewijzigde
  publieke stap; interne reviewnotities blijven privé. Een
  goedgekeurde link wordt pas publiek na goedkeuring door de websitebeheerder.
  Shorts hebben een eigen horizontale reeks; bestaande WAJ-video's blijven
  zichtbaar, maar zijn geen keuze meer voor nieuwe groepslinks. Shorts-links
  worden lokaal op vorm gecontroleerd: YouTube `/shorts/`, Instagram `/reel/`,
  TikTok `/@naam/video/` of `vm`/`vt`-deellinks en Facebook `/reel/` of
  `/share/r/`. Dit controleert niet of de video bestaat of beschikbaar is.
  Bij emoji zijn
  namen van actieve groepsleden op te vragen; voor oud-leden en bij inzage door
  oud-leden wordt hun lidnummer gebruikt om latere naamswijzigingen af te schermen.
- Ongelezen mediareacties en -vragen hebben afzonderlijke aantallen. De API
  behoudt ook het oude totaalaantal; werk de backend bij vóór de app, omdat de
  nieuwe app de afzonderlijke aantallen verwacht.
- Bij het openen van een catalogusstap na Home wordt voor ingelogde leden de
  behandeling van hun laatst geopende groep gebruikt. Is die stap daar niet
  gekozen, dan verschijnt de openbare stap met uitleg en een knop naar groepen.
  Een laadfout kan opnieuw worden geprobeerd. De app gebruikt de vastgelegde
  groepsmomentopname voor persoonlijke voortgang en groepsreacties.
- Het stappenoverzicht toont voor de laatst geopende groep afgeronde stappen
  in grijstinten met een groen vinkje en markeert stappen in behandeling.
  Een lopende herhaling heeft voorrang boven een eerdere afronding. De status
  wordt bij terugkeer naar het overzicht en zolang dat open is ververst;
  laadfouten zijn zichtbaar en opnieuw te proberen.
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

### Technische afronding 04, 05, 05a en 06

- Het oud-lidarchief bevat toegestane vastgelegde groepsstappen, eigen
  notities, gesprekken, groepsvragen, reacties en groepsmedia. Nieuwe
  groepsinhoud en de agenda blijven afgeschermd. Een gesloten groep is
  alleen-lezen; nieuwe deelname is niet mogelijk.
- De app bewaart toegestane opgehaalde antwoorden versleuteld per account
  en server. Native: AES-GCM met een sleutel in SecureStore en bestanden in
  de OS-cache. Web: AES-GCM met een niet-exporteerbare IndexedDB-sleutel.
  Tokens worden niet in IndexedDB of localStorage geschreven; de websessie
  leeft uitsluitend in RAM. OS-cacheverlies is mogelijk. Er is geen offline
  verzendwachtrij. Zoeken vereist verbinding. KJV, YouTube-previewmetadata
  en beheerreports vallen buiten deze cache.
- Een zichtbare offlinebalk toont de laatste synchronisatie en een
  verbindingsretry. Opslagfouten hebben een expliciete melding en een
  bevestigde lokale wisactie. HTTP-/schemafouten worden niet als offline
  succes voorgesteld. Generatiewijzigingen wissen oude private snapshots,
  annuleren achterhaalde requests en wissen de accountcache.
- Accountwissen is beschikbaar vanuit Account en via de NL/EN-webroute
  `/account/delete/?language=nl` op de appbackend. De gebruiker kiest wissen
  of behouden zonder accountnaam; herkenbare tekst wordt niet automatisch
  geanonimiseerd. Een laatste leider moet de betreffende groepen expliciet
  sluiten. Eventuele nog lopende websiteopschoning wordt gemeld.
- Lang indrukken van een bijdrage biedt Melden. Alleen de geselecteerde
  bijdrage met eventuele foto, reden en toelichting wordt na toestemming
  gedeeld. Privéblokkeren/deblokkeren staat bij een privégesprek en Account;
  blokkeren stopt nieuwe privéberichten en meldingen in beide richtingen,
  niet de bestaande geschiedenis of groepsbijdragen.
- Appbeheer verschijnt alleen bij een actieve app-superuser. De server
  controleert die bevoegdheid opnieuw. Beheer toont geselecteerde meldingen,
  afhandelen/wissen, begrensde historietoekenning voor één teruggekeerd lid,
  intrekking en websiteopschoningsjobs. De developmentvelden gebruiken
  technische account-/groep-ID's en expliciete tijdsintervallen. Er is
  geen algemene beheerinzage in privé- of groepsgesprekken.
  Dit is een afzonderlijk appaccount, niet het websitebeheeraccount.
  Geef alleen een bewust gekozen, reeds geregistreerd en bevestigd fictief
  appaccount deze rol in de developmentbackend en log daarna opnieuw in.
- Conceptvoorwaarden `2026-12-21-draft-3` zijn in NL en EN toegevoegd;
  eerdere versies blijven onveranderd en gebruikers moeten opnieuw instemmen.
  Breid de voorwaarden opnieuw uit zodra nieuwe functionaliteit hun
  toepassingsgebied wijzigt; juridische review blijft een publicatievoorwaarde.

### Privacyadministratie en developmentherstel

Voer alleen uit in een gecontroleerde omgeving met fictieve data. De
standaardbackend gebruikt SQLite. Migraties t/m 0036 en websitemigratie 0046
zijn lokaal toegepast; controleer voor andere installaties eerst het plan.
Na `migrate` initialiseert een nieuwe installatie eenmalig:

```sh
.venv/bin/python manage.py init_privacy_guard
.venv/bin/python manage.py compilemessages -l nl --ignore .venv
```

`MOBILE_PRIVACY_GUARD_DIR` wijst standaard naar `backend/.privacy`. Deze
afzonderlijke opslag bevat de recovery-sleutel en het versleutelde
verwijderjournaal. Bewaar beide duurzaam en afzonderlijk van databaseback-ups.
Lees, deel of vervang de sleutel niet; initialiseer nooit een nieuw journaal
om een bestaande herstel- of koppelingsfout te omzeilen. Zonder geldige
koppeling wordt authenticatie geblokkeerd. Ook groepsvertrek, intrekking en
sluiting worden voor veilig herstel geregistreerd.

Website-indienersnamen worden met idempotente jobs en website-tombstones
opgeschoond. Hiervoor zijn de bestaande review-serviceconfiguratie en een
afzonderlijk gestarte developmentworker nodig:

```sh
.venv/bin/python manage.py process_privacy_jobs --limit 100
# Alleen tijdens een bewuste lokale werksessie:
.venv/bin/python manage.py process_privacy_jobs --watch 30
```

Er is in deze ronde geen blijvende worker tegen de bestaande service gestart.
Zonder configuratie of bereikbare website blijven jobs zichtbaar in
behandeling en geeft de eenmalige opdracht een fout, geen onterecht succes.

Voor een versleutelde back-up en herstel naar een **nieuw, geïsoleerd** bestand:

```sh
.venv/bin/python manage.py backup_development /beveiligde/locatie/dev.wajbackup
.venv/bin/python manage.py restore_development /beveiligde/locatie/dev.wajbackup /nieuwe/locatie/restored.sqlite3 --confirmed
```

Dit ondersteunt uitsluitend DEBUG/SQLite-development, maximaal 128 MiB
database-inhoud. Bestaande bestanden en de actieve database worden niet
overschreven. De procedure migreert de herstelde database, past het actuele
verwijderjournaal toe en maakt oude sessies ongeldig voordat herstel slaagt.
Houd de herstelde omgeving geïsoleerd totdat ook websitejobs gecontroleerd
zijn. Een websiteherstel uit een oudere back-up vereist, vóór opnieuw
aanbieden, opnieuw verwerken vanuit de bijbehorende appadministratie:

```sh
.venv/bin/python manage.py process_privacy_jobs --recheck-completed --limit 100
```

Controleer bij meer dan 100 jobs de ingestelde limiet en alle resterende jobs.
Dit is geen productieback-up-, retentie- of rampscenario-certificering.

### Uitgevoerde developmentchecks

- Backend: 132 tests, geslaagd met één bewuste MariaDB-concurrentieskip;
  geen ontbrekende migraties of modelwijzigingen.
- Client: 60 tests en TypeScript geslaagd; web-, iOS- en Android-bundels
  opnieuw geëxporteerd. Bundels zijn geen geïnstalleerde native builds.
- Website: vijf gerichte vraagreview-/indienerswistests geslaagd op een
  geïsoleerde SQLite-testdatabase; de betrokken modellen hebben geen
  ontbrekende migratie.
- Geïsoleerde browserproeven gebruiken uitsluitend fictieve accounts en
  afbeeldingen. De offline-heropenfout bij eerder ongelezen berichten is
  gereproduceerd, opgelost en met regressietests afgedekt.
- Bekeken op desktop en 320 px: offline berichten/foto's, alleen-lezen
  notities en verse notities na reconnect, blokkeren met behoud van historie,
  melden en gericht wissen, historietoekenning/intrekking, uitloggen zonder
  verbinding en accountwissen in de app. IndexedDB bevatte ciphertext en
  niet-exporteerbare sleutels; uitloggen verwijderde de private scope.
  Beheerteksten zijn ook in het Engels bekeken.
- De NL/EN-webwisroute is visueel bekeken. De ingebouwde browser verstuurt
  formulieren met `Origin: null`, die terecht wordt geweigerd. De volledige
  preview-/wisroute is daarom aanvullend met ingeschakelde CSRF-controle
  getest: een geldige eigen origin werkt, een null-origin niet. Een
  end-to-endformulierproef in een gewone externe browser blijft acceptatie.
- De eerder gemelde 13 npm-dependencymeldingen (2 moderate, 11 high) zijn
  in deze ronde niet opgelost of als nieuwe kwetsbaarheden vastgesteld.
  Dependency-opvolging blijft vóór publicatie nodig.

### Nog nodig

- Doorloop de groepsroute met twee gebruikers ook op echte iOS- en
  Android-toestellen, inclusief openen en delen van uitnodigingslinks.
  Een oudere opgeslagen leidersessie zonder gebruikers-ID moet eerst opnieuw
  inloggen om leden te beheren.
- Controleer op echte iOS- en Android-toestellen de app, veilige opslag,
  schaalbare tekst, navigatie, accountlinks, externe links en mediavoorbeelden.
  Browsercontrole en JavaScriptbundels zijn geen geïnstalleerde toesteltests.
- Controleer de nieuwe telefoonagenda-export ook op fysieke iOS- en
  Android-toestellen, inclusief annuleren van het systeemformulier en
  geweigerde toestemming op oudere iOS-versies. De webexport, agenda-acties,
  meldingskeuze en NL/EN-weergave zijn met fictieve accounts gecontroleerd.
- Controleer MariaDB-configuratie, transacties en gelijktijdige wijzigingen;
  de huidige ontwikkelinstellingen gebruiken SQLite. Export en import worden
  nog niet automatisch ververst.
- Beoordeel vóór publicatie de exacte Bijbeledities, overige illustraties en
  citaten, vertalingen, YouTube-voorwaarden, privacy en toestelcaches. KJV
  vereist bovendien een actuele GeoIP-database en configuratie; op localhost
  en privé-IP's blijft de editie geblokkeerd. De KJV-route ondersteunt nog
  geen historische groepsmomentopnamen.
- Pushmeldingen blijven uitgesteld. Taken 04, 05 en 05a en de technische
  developmentonderdelen van 06 zijn gebouwd, niet voor publicatie vrijgegeven;
  toestelacceptatie en MariaDB-concurrentie blijven open. Zie [BUILD_PLAN.md](BUILD_PLAN.md) voor de
  productregels en [CONTENT_REVIEW.md](CONTENT_REVIEW.md) voor bronnen en rechten.
- Voor een vraagvoorstel is een account nodig, maar geen groepslidmaatschap.
  De websitebeoordelaar ziet de naam en voert voor elke ingeschakelde taal
  een beoordeelde vraag in. De gepubliceerde vraag toont de naam niet.
  Een mislukte indiening blijft bewaard en kan opnieuw worden verzonden;
  de status kan op het stapscherm worden ververst. De appcatalogus wordt
  niet automatisch na goedkeuring vernieuwd.
- Juridische/privacyreview, productiebewaartermijnen, moderatiebeleid,
  contact- en opvolgingsverantwoordelijkheid en storecontroles blijven open.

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

   Kopieer bij een nieuwe installatie `config/settings.py.example` naar
   `config/settings.py`. Overschrijf een bestaand bestand niet. De gedeelde
   instellingen staan in `config/base_settings.py`; het Git-genegeerde
   `settings.py` importeert die en bevat lokale afwijkingen en sleutels.
   Beperk de bestandsrechten tot de servergebruiker, bijvoorbeeld met
   `chmod 600 config/settings.py`.

2. Gebruik voor de volgende commando's een nieuwe, lege mobiele database en
   een nieuwe, bij die database behorende privacyguard. Voer ze niet uit op
   bestaande mobiele gegevens. Controleer het migratieplan van de website
   afzonderlijk:

   ```sh
   .venv/bin/python manage.py migrate --plan
   .venv/bin/python manage.py migrate
   .venv/bin/python manage.py init_privacy_guard
   ```

   In de huidige ontwikkelsessie is de lokale catalogus gevuld met echte
   publieke websitegegevens; een andere ontwikkelomgeving is niet automatisch
   gevuld. Voor een nieuwe lege database kun je óf de echte catalogus
   importeren zoals hieronder beschreven, óf
   `.venv/bin/python manage.py create_demo_catalog` gebruiken voor fictieve
   stappen. Dat laatste commando weigert een bestaande catalogus te vervangen.

3. Configureer voor website-review dezelfde afzonderlijke, willekeurige
   `MOBILE_REVIEW_SERVICE_KEY` bij de website en in het Git-genegeerde
   `backend/config/settings.py`. Stel daar ook `MOBILE_REVIEW_WEBSITE_URL` in;
   lokaal is dit `http://localhost:8000`.
   Gebruik HTTPS; alleen voor een lokale loopback-preview met DEBUG is HTTP
   toegestaan. Zonder deze instellingen melden reviewaanvragen een fout en
   kunnen ze opnieuw worden geprobeerd. Plaats sleutels niet in gevolgde
   bestanden, Git of de chat. Controleer vóór gebruik het migratieplan van beide
   databases.

   Op deze ontwikkelmachine staat de lokale sleutel in
   `~/.config/walkasjesus/mobile-review-service-key` met bestandsrechten 600.
   Omgevingsvariabelen blijven beschikbaar als alternatief; expliciete waarden
   in `settings.py` hebben voorrang. Gebruik deze lokale configuratie niet voor
   productie.

   Na het beoordelen van vragen kunnen gepubliceerde databasevertalingen
   afzonderlijk worden geëxporteerd en in een andere website-installatie
   geïmporteerd, naast de bestaande CSV. Gebruik hiervoor een gecontroleerd
   bestand en beheer het onder versiebeheer; de export bevat geen afzonderlijke
   indienersgegevens (de vraagtekst zelf kan wel persoonlijke gegevens bevatten):

   ```sh
   venv/bin/python manage.py export_reviewed_questions > reviewed-questions.json
   venv/bin/python manage.py import_reviewed_questions reviewed-questions.json
   ```

   Voer deze commando's uit vanuit `walkasjesus_website/`. De import is
   transactioneel en weigert conflicterende bestaande vertalingen. Na expliciete
   controle kan `--update-existing` die vertalingen vervangen, bijvoorbeeld bij
   een correctie of toevoeging van een nieuwe taal. Vernieuw
   daarna de mobiele catalogus volgens de procedure hieronder; de reviewstatus
   alleen ververst die catalogus niet. Opschoning van eerder verzonden
   indienersgegevens gebruikt de privacyjobs en tombstones hierboven.

   Configureer desgewenst de YouTube Data API-sleutel in het Git-genegeerde
   `config/settings.py` of als omgevingsvariabele in de backendterminal:

   ```sh
   printf 'YouTube Data API-sleutel: '
   read -rs YOUTUBE_API_KEY
   printf '\n'
   export YOUTUBE_API_KEY
   ```

   Gebruik een sleutel die beperkt is tot de YouTube Data API en waar mogelijk
   tot het server-IP. Plaats hem niet in gevolgde bestanden, Git,
   Expo-variabelen of de chat. Zonder sleutel blijven videolinks bruikbaar maar
   zijn previews niet beschikbaar. Een omgevingsvariabele blijft in deze
   terminal en wordt doorgegeven aan processen die daaruit worden gestart.

   Start daarna de backend, ook als je geen sleutel gebruikt:

   ```sh
   ./run_server.sh
   ```

   Dit script start alleen de mobiele backend op `127.0.0.1:8001`, los van
   het website-startscript. Een ander adres kun je meegeven, bijvoorbeeld
   `./run_server.sh 127.0.0.1:8002`. Migraties en initialisatie worden niet
   automatisch uitgevoerd.

   Bevestigings- en herstelmails verschijnen in deze terminal; er wordt geen
   echte mail verstuurd. De links bevatten geheime tokens: deel ze niet en
   plaats ze niet in een chat of issue.
4. Open een tweede terminal in `walkasjesus_mobile/mobile/` en voer uit:

   ```sh
   npm install
   EXPO_PUBLIC_API_URL=http://127.0.0.1:8001 npm start
   ```

   De afbeeldingskiezer bevat native code: bouw bestaande eigen iOS- en
   Android-ontwikkelbuilds opnieuw. Camera en microfoon zijn voor deze kiezer
   uitgeschakeld; beoordeel die instellingen opnieuw bij een camerafunctie.

   Op een telefoon betekent `127.0.0.1` de telefoon zelf. Voor een fysiek
   toestel zijn een bereikbaar privé-adres van de ontwikkelcomputer, een
   daarop gebonden ontwikkelserver en een passende `DJANGO_ALLOWED_HOSTS` nodig.
   Gebruik uitsluitend een vertrouwd, afgeschermd netwerk. De ontwikkelserver
   biedt geen productiebeveiliging of HTTPS.
5. Registreer een fictief account. De link uit de ontwikkelterminal kan in het
   scherm **Bevestigingslink invoeren** worden geplakt; bevestig die vervolgens en log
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

**Eerst de media-ID's veilig uitrollen.** Websitemigratie `0050` vervangt
oude UUID's door willekeurige, unieke ID's van tien kleine letters/cijfers.
Daardoor herkennen bestaande appmomentopnamen en interacties hun media niet
meer automatisch. Deze migratie kan niet worden teruggedraaid. Maak een
back-up en bepaal vooraf hoe bestaande appdata worden gemigreerd of met
toestemming worden opgeschoond.

1. Kies één gezaghebbende websitedatabase en pas daarop de websitemigratie toe.
   Onafhankelijke migraties genereren andere ID's.
2. Controleer de uitvoer van `EXPORT.sh` en publiceer daarna de media-CSV en
   YAML in hun afzonderlijke submodule. De eerste ID-wijziging veroorzaakt een
   eenmalige grote diff. Afgekeurde en wachtende niet-openbare mobiele
   inzendingen en reviewhistorie zijn geen onderdeel van deze export.
3. Gebruik de gezaghebbende database of importeer de gecontroleerde CSV in een
   lege andere omgeving. Een onafhankelijk gemigreerde database vereist
   afzonderlijke reconciliatie; import weigert conflicterende ID's.
4. Gebruik een nieuwe mobiele database of een apart uitgewerkt migratiepad
   voor bestaande appdata. Importeer daarna de websitecatalogus zoals hieronder.
   Export en import wissen geen mobiele gegevens en verversen de appcatalogus
   niet automatisch.

De website moet lokaal draaien op `http://localhost:8000`. De export leest
alleen openbare stapgegevens en wijzigt de websitedatabase niet. Illustraties
gebruiken stabiele URL's; bij een afbeeldingsverzoek kan de website een kleine
thumbnail uit het origineel aanmaken in haar bestaande cache. Vanuit de
map `backend/`:

```sh
./IMPORT.sh
# Of gebruik een andere website:
./IMPORT.sh https://example.org
```

Het script verwijdert zijn tijdelijke download ook bij fouten. De import vervangt de actieve appcatalogus pas na
volledige validatie; bestaande vastgelegde groepsbehandelingen blijven
ongewijzigd. De websitegegevens worden niet automatisch opnieuw geïmporteerd.
Herlaad de app na de import. De websiteadressen in de export verwijzen naar de
gebruikte websitehost. Voor een telefoon moet die host ook vanaf de telefoon
bereikbaar zijn.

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

Of configureer beide waarden in het Git-genegeerde
`backend/config/settings.py`:

```python
KJV_BIBLE_PATH = '/absoluut/pad/naar/kjv.json'
KJV_GEOIP_DATABASE = '/absoluut/pad/naar/GeoLite2-Country.mmdb'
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
deze ontwikkelronde slaagden 34 mobiele tests, de TypeScript-controle,
90 mobiele backendtests en 21 gerichte websitetests. iOS- en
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

## Groepen, taal en mediakoppelingen

- Instellingen en broninformatie delen op home één goudkleurige schuifknop;
  broninformatie staat onderaan met een eigen kopje.
- Groepskaarten gebruiken de favoriete illustratie als achtergrond, met
  doorschijnende informatievakken. De favoriete-stapkeuze toont illustratie,
  nummer en titel en is doorzoekbaar. Identieke plaatsnamen worden ontdubbeld,
  ook bij eerder gecachte zoekresultaten.
- Gelijktijdige leesverzoeken die door een nieuwe synchronisatiegeneratie
  ongeldig worden, worden eenmaal opnieuw gecontroleerd en geladen.
  Schrijfverzoeken worden nooit automatisch herhaald; ingetrokken toegang en
  uitloggen blijven bestaande privégegevens wissen. Stapvoortgang wordt ook
  opnieuw geladen als de synchronisatiegeneratie verandert.
- Eerste taalkeuze: NL voor een Nederlands IP via de bestaande lokale GeoIP;
  opgeslagen taal gaat voor. Configureer de database en expliciet vertrouwde
  proxies in de appbackend. Een lokaal IP heeft geen land en gebruikt de
  telefoontaal.
- Bevestigingsmail: welkom en doel, klikbare browserlink, token in het fragment,
  eenmalige bevestiging, daarna zelf inloggen. De pagina geeft geen sessietoken
  uit en laadt geen externe bronnen.
- Instagram Reels en TikTok-video's zijn gewone links onder **Shorts & Reels**,
  zonder scraping of embeds. Het catalogustype blijft `shorts`; nieuwe openbare
  websitegegevens verschijnen na een gewone catalogusimport, bestaande
  groepssnapshots veranderen niet.
- YouTube/Spotify op acceptatie: herstart na deploy de appbackend en bouw of
  herlaad de client. Controleer de backendconfiguratie volgens de README.
  HTTP-status en foutsoort worden nu veilig gelogd. De eerdere algemene
  503-meldingen bewijzen niet dat de API-key of website-origin goed of fout is;
  werkelijke providerbeschikbaarheid moet op acceptatie opnieuw worden getest.
  Deze wijzigingen verwijderen niet de bestaande development-only
  deploybeperking; voer geen reset of migratie van bestaande appdata uit.
- Gecontroleerd: 99 gerichte backendtests, 37 websitetests, 77 clienttests,
  TypeScript en Nederlandse vertaalcatalogus. Browsercontroles met fictieve
  data op 320, 375 en 1280 pixels: kaarten, tabs, favoriete-stapkeuze,
  groep aanmaken, stap openen en kaartselectie met scroll. De gedeelde
  website-linkkaarten en de bevestigingspagina zijn ook gecontroleerd.
  Native iOS/Android en live providers op acceptatie zijn niet gecontroleerd.
