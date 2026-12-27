# Inhoud en toegang — beoordeling en huidige status

## Bronnen en drie voorbeelden

De oorspronkelijke vergelijking voor taak 00 is uitgevoerd op lokale
bronbestanden, zonder toen gegevens te importeren of de volledigheid van een
live database te veronderstellen. Deze tellingen zijn een momentopname en
moeten bij inhoudelijke wijzigingen opnieuw worden gecontroleerd. De CSV bevatte 77 unieke
stapnummers. De Nederlandse catalogus bevat voor alle 77 brontitels een
vertaling, maar dit controleert niet alle andere velden of menselijke review.

| Stap | Bronregels | Verwijzingen | Vragen | Publieke mediaregels | Afwijking |
|---|---:|---:|---:|---:|---|
| 1 — veel media | 60 | 56 | 3 | 18 | Titel, citaat en drie vragen hebben Nederlandse vertalingen. |
| 2 — gewone stap | 20 | 17 | 2 | 7 | Titel en twee vragen hebben Nederlandse vertalingen; geen broncitaat. |
| 77 — afwijkende stap | 18 | 17 | 0 | 12 | Titel en citaat hebben Nederlandse vertalingen; geen vragen. |

De tellingen komen uit de CSV's en zijn geen garantie dat elk media-item voor
volwassenen of beide talen geschikt is. De website filtert op publicatiestatus,
doelgroep en taal, en combineert gedeelde media uit de database. Voor alle drie
is een Jenske Visser-tekening in de CSV opgenomen; het genoemde bestand bestaat
lokaal onder `walkasjesus_website/media/images`.

- Titels, citaten, vragen en verwijzingen: `data/biblereferences/commandments.csv`,
  de bestaande importer en de modellen `Commandment`, `Question` en
  `AbstractBibleReference`. De detailpagina voegt de gedeelten samen; er is
  geen algemeen CSV-veld voor begeleidende uitleg.
- NL: `translations/locale/nl/LC_MESSAGES/django.po` en website-registraties
  in `walkasjesus_app/translation.py`. De gecontroleerde vertalingen van
  titel, aanwezig citaat en vragen van deze drie stappen zijn niet fuzzy.
  Een vertaling is hiermee niet als menselijk beoordeeld bewezen.
- Media: `data/media/media.csv`, het gedeelde mediamodel en de bestaande
  filtering in `views/detail_view.py`. Voorbeelden zijn links, geen toestemming
  om de gekoppelde media te downloaden, embedden of preview-afbeeldingen te
  kopiëren.
- URL's en labels: de export gebruikt de bestaande benoemde website-URL en
  actieve taalmechanismen. De huidige export bevat naast de verwijzingen ook
  passages uit de hieronder beschreven lokale Bijbelbestanden.

De gebruiker bevestigde gebruik van eigen stapteksten, vragen, citaten en
verwijzingen. Voor tekeningen van Jenske Visser bevestigde de gebruiker
appgebruik en tijdelijke toestelcache met zichtbare naamsvermelding als
illustrator. Andere illustraties zijn daarmee niet automatisch toegestaan.
YouTube-previews volgen de afzonderlijke YouTube-voorwaarden; voor andere
aanbieders is nog geen previewrecht vastgesteld. Bij een ontbrekende Nederlandse
vertaling is zichtbare, als Engels gemarkeerde terugval toegestaan. De export
geeft per veld een terugvalstatus mee; deze markering is geen bewijs van
menselijke review of een afzonderlijk volledigheidsrapport.

De website biedt nu `/api/mobile/v1/catalog/` aan. De export gebruikt de
websitegegevens en bestaande vertalingen, neemt alleen publieke media voor
volwassenen of alle leeftijden op als links en exporteert een optionele stabiele
URL en auteur voor toegestane publieke tekeningen, plus passages uit de vier
lokale Bijbeledities. De website controleert de tekening bij de mobiele
tekenroute en genereert zo nodig een thumbnail vanuit het origineel.
De catalogus bevat geen citaten of algemene begeleidende tekst: een deel heeft een
derde als auteur of komt uit films en de rechten voor appgebruik zijn nog
niet afzonderlijk vastgesteld. De appserver importeert een volledige
gevalideerde momentopname; verversen is nog handmatig.
Een eerder gecontroleerde lokale momentopname bevatte 77 stappen, 112 vragen, 1.789 verwijzingen en
476 openbare medialinks. Voor Nederlandse titels, vragen en verwijzingen zijn
toen geen ontbrekende vertalingen gemarkeerd; dit bewijst geen menselijke review
en is geen garantie voor een volgende export.

## Huidig cataloguscontract

Een catalogus is een versieerbaar JSON-object met `schema_version`, `revision`
en `steps`. Elke stap heeft een uniek stabiel numeriek `id`, gelokaliseerde
waarden met expliciete taal en terugvalstatus, gestructureerde verwijzingen,
vragen, toegestane medialinks en een website-URL per taal. Vragen en andere
lijsten mogen leeg zijn; de tekening en de uitbreiding met passagegegevens zijn
optioneel voor oudere catalogi. Een citaatveld wordt niet geëxporteerd.
Ontbrekende verplichte velden of dubbele nummers veroorzaken een fout. De
server vereist exact de stappen 1–77 en valideert het hele document voordat
de actieve versie atomair verandert. Gegevens voor een groepsbehandeling worden
apart vastgelegd en niet door een nieuwe import overschreven.

## Bijbelteksten, mediavoorbeelden en fonts

- De website-export leest `openvertaling/open-vertaling-bijbel.json`,
  `openvertaling/openvertaling-parafrase-bijbel.json`,
  `statenvertaling/stv.json` en `asv/asv.json` uit `data/local_bibles/`.
  De OpenVertaling-bron vermeldt CC0 1.0; de metadata van de gebruikte SV-
  en ASV-bestanden vermelden publiek domein. Controleer vóór publicatie de
  herkomst en rechten van juist deze edities en hun afgeleide bestanden;
  de website-README voor de andere Statenvertaling-adapter is niet op zichzelf
  bewijs voor `stv.json`. De metadata van `asv.json` noemen Bible Analyzer
  als importbron; die van `stv.json` noemen The Unbound Bible en een eerdere
  elektronische editie van coas.nl. Deze vermeldingen bewijzen op zichzelf
  niet de herkomst en rechten van alle bewerkingen van de huidige bestanden.
- Verwijzingen worden met de nummers uit de bron direct in iedere editie
  opgezocht, zonder versnummerconversie. Bij ontbrekende of onvolledige
  passages toont de app een melding. Bij de eerdere lokale export ontbraken
  respectievelijk 3, 3, 16 en 17 van 1.789 passages voor deze edities; dit zijn
  momentopnamen, geen actuele volledigheidsgarantie.
- KJV zit niet in de algemene catalogus: een afzonderlijke serverroute biedt
  passages alleen bij geslaagde landcontrole. Het lokale KJV-bestand vermeldt
  Crown-rechten in het VK. Controleer de exacte editie, geografische beperking,
  proxyconfiguratie en rechten vóór publicatie; zie [VERVOLGSTAPPEN.md](VERVOLGSTAPPEN.md).
- YouTube-previewmetadata komt via de YouTube Data API van de appserver;
  thumbnails laden rechtstreeks vanaf YouTube. Spotify, TikTok en Instagram
  gebruiken ook ingesloten spelers na de toepasselijke toestemming; zie de
  actuele implementatie en README. Toets voorwaarden, privacy, merkgebruik,
  toestemming en cache vóór release.
- Kaarten gebruiken standaard de openbare OSM-tegelserver; de URL is op de
  server instelbaar en de kaart toont bronvermelding. De actuele
  [tegelvoorwaarden](https://operations.osmfoundation.org/policies/tiles/)
  vereisen onder meer geschikte identificatie en caching. Of native WebViews
  en browsers de vereiste headers en cache daadwerkelijk gebruiken is nog
  niet vastgesteld. De plaatszoekfunctie gebruikt standaard Nominatim, met
  serverinstelbare URL, resultaatcache en een gedeelde databasepoort tussen
  aanvragen. De [Nominatimvoorwaarden](https://operations.osmfoundation.org/policies/nominatim/)
  beperken het totaal voor de hele app tot maximaal één aanvraag per seconde,
  verbieden autocomplete en vereisen een bewuste keuze van de ontwikkelaar;
  controleer ook gedeelde limieten bij meerdere omgevingen, identificatie,
  attributie en toestemming vóór release.
- Great Vibes en Kalam Regular komen uit respectievelijk
  [Google Fonts: Great Vibes](https://github.com/google/fonts/tree/main/ofl/greatvibes)
  en [Google Fonts: Kalam](https://github.com/google/fonts/tree/main/ofl/kalam).
  OpenDyslexic komt uit de [bron van de maker](https://forge.hackers.town/antijingoist/opendyslexic/src/commit/48218028cc8bd9f4f244cd4ce4049e6c879d4d1a).
  De app bevat de oorspronkelijke SIL OFL 1.1-licenties en vermeldingen; de
  gebruiker kan de volledige teksten uitklappen. Website en app gebruiken
  Kalam Regular voor staptitels.

## Beoogde rechtenmatrix

Deze matrix is technisch geïmplementeerd voor development, niet gecertificeerd
voor productie. Vindbare groepen hebben een beperkte openbare weergave;
privé-inhoud vereist authenticatie en expliciete servercontrole.

| Actor | Groepsinfo | Stap kiezen/afronden | Lidmaatschap beheren | Groepsgesprekken |
|---|---|---|---|---|
| Bezoeker | Alleen openbare velden van vindbare groepen | Nee | Toegang aanvragen na accountregistratie | Nee |
| Aanvrager | Alleen openbare velden; eigen aanvraagstatus | Nee | Eigen aanvraag | Nee |
| Actief lid | Groepsgegevens | Lezen | Eigen vertrek | Alleen toegekende historie; eigen berichten bewerken/verwijderen |
| Leider | Als actief lid | Ja | Uitnodigingen, aanvragen, leden en leiders; niet de laatste leider zonder opvolger verwijderen | Als actief lid; niet automatisch privénotities of privégesprekken |
| Oud-lid | Geen nieuwe groepsinhoud | Nee | Nee | Alleen eerder toegestane geschiedenis, ook op nieuw toestel; niet schrijven |

De actuele ledenlijst met naam, e-mailadres en optioneel telefoonnummer is
uitsluitend voor actieve groepsleden, niet voor bezoekers, aanvragers of
oud-leden. Het telefoonnummer is optioneel en door de eigenaar te wijzigen of
leeg te maken. Avatars volgen de bestaande ingelogde profielzichtbaarheid.
Privénotities, inclusief tekstopmaak, blijven uitsluitend voor de eigenaar.

Na herintreding blijft de tussenperiode verborgen tot een bevoegde beheerder
voor die persoon en periode expliciet toegang verleent. Uitsluitend de
appbeheerder kan die begrensde toekenning doen of intrekken, zonder daarmee
zelf gesprekstoegang te krijgen. Gewoon verwijderen kan de eerder toegestane versie in
het oud-lidarchief laten staan; accountwissen en verplichte verwijdering gaan
voor. Herstel van toegang brengt nooit gewiste inhoud terug. Rechten gelden ook
voor zoeken, reacties, bijlagen en synchronisatie.

Groepssluiting stopt schrijven en deelname, maar behoudt toegestane historie.
Blokkeren geldt uitsluitend voor nieuwe privéberichten en bijbehorende
meldingen, in beide richtingen; groepsbijdragen en oude privéberichten blijven
leesbaar. Een vernieuwde in-app meldvoorziening deelt na bevestiging alleen de
geselecteerde bijdrage met eventuele foto en toelichting met de appbeheerder.
Toestel-, ACC- en gelijktijdigheidstests en de operationele opvolging staan nog open.
Wissen gaat ook vóór archieftoegang en geïsoleerd back-upherstel.

De offlinecache bevat alleen eerder opgevraagde toegestane inhoud, versleuteld
en gescheiden per account. KJV, YouTube-previewmetadata en beheerreports zijn
uitgesloten. Native sleutels staan in SecureStore; web gebruikt niet-exporteerbare
WebCrypto-sleutels in IndexedDB. Dit is geen end-to-end-versleuteling en
beschermt niet tegen een gecompromitteerde app of browserorigin.
Uitloggen wist lokale accountkopieën. Op een offline toestel kan een serverwijziging
pas bij opnieuw verbinden doorwerken; screenshots zijn niet op afstand wisbaar.
De huidige appvoorwaarden zijn `2026-12-27-draft-15` in NL en EN en vereisen
expliciet akkoord. Dit is geen juridisch beoordeeld privacybeleid; een
afzonderlijk [concept voor beoordeling](PRIVACY_EN_VOORWAARDEN_CONCEPT.md)
is nog niet gepubliceerd.

Nieuwe opensource-opslagdependencies:
- `expo-crypto` en `expo-file-system`: MIT, oorspronkelijke notices zichtbaar
  in de app via `mobile/assets/offline-licenses.json`.
- Backend `cryptography`: Apache-2.0 OF BSD-3-Clause; transitief `cffi`: MIT-0
  en `pycparser`: BSD-3-Clause. De originele licenties zijn in de geïnstalleerde
  package-distributies gecontroleerd. Behoud die notices bij herdistributie;
  neem geen virtuele omgeving of recovery-sleutels op in bronbeheer.

Persoonlijke PDF-export gebruikt backendfonts Kalam Regular (dezelfde bron en
licentie als hierboven) en Noto Emoji 3.002 uit [Google Fonts op commit
`b979dba422e445492b0eb9951ac52ee0b4d648c3`](https://github.com/google/fonts/tree/b979dba422e445492b0eb9951ac52ee0b4d648c3/ofl/notoemoji),
beide SIL OFL 1.1. De originele copyright- en licentieteksten staan naast de
fonts in `backend/core/export_fonts/`; de PDF vermeldt de makers en licentie.
ReportLab is BSD-gelicentieerd; `expo-sharing` is MIT-gelicentieerd. Controleer
bij distributie ook de licenties van transitieve afhankelijkheden.

Open vóór release: bewaartermijnen en privacygrondslag, toegestane
beeld- en citaatrechten voor overige bronnen en vereiste naamsvermelding.
De uitnodigingskeuze is gemaakt: een uitnodiging leidt tot een aanvraag die de
groepsleider goedkeurt; gesloten groepen accepteren geen aanvragen.
