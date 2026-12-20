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
  bewijs voor `stv.json`.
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
  thumbnails laden rechtstreeks vanaf YouTube en video's openen extern. Andere
  media zijn gewone links. Toets voorwaarden, privacy, merkgebruik en cache
  vóór release.
- Great Vibes en Kalam Regular komen uit respectievelijk
  [Google Fonts: Great Vibes](https://github.com/google/fonts/tree/main/ofl/greatvibes)
  en [Google Fonts: Kalam](https://github.com/google/fonts/tree/main/ofl/kalam).
  OpenDyslexic komt uit de [bron van de maker](https://forge.hackers.town/antijingoist/opendyslexic/src/commit/48218028cc8bd9f4f244cd4ce4049e6c879d4d1a).
  De app bevat de oorspronkelijke SIL OFL 1.1-licenties en vermeldingen; de
  gebruiker kan de volledige teksten uitklappen. Website en app gebruiken
  Kalam Regular voor staptitels.

## Beoogde rechtenmatrix

Dit is het productdoel, geen beschrijving van reeds werkende gesprekken of
archieven. De ontwikkelbackend vereist momenteel authenticatie voor de
groepslijst; de groeps- en historiefuncties zijn nog niet volledig in de app
gebouwd of voor productie geschikt.

| Actor | Groepsinfo | Stap kiezen/afronden | Lidmaatschap beheren | Groepsgesprekken |
|---|---|---|---|---|
| Bezoeker | Alleen openbare velden van vindbare groepen | Nee | Toegang aanvragen na accountregistratie | Nee |
| Aanvrager | Alleen openbare velden; eigen aanvraagstatus | Nee | Eigen aanvraag | Nee |
| Actief lid | Groepsgegevens | Lezen | Eigen vertrek | Alleen toegekende historie; eigen berichten bewerken/verwijderen |
| Leider | Als actief lid | Ja | Uitnodigingen, aanvragen, leden en leiders; niet de laatste leider zonder opvolger verwijderen | Als actief lid; niet automatisch privénotities of privégesprekken |
| Oud-lid | Geen nieuwe groepsinhoud | Nee | Nee | Alleen eerder toegestane geschiedenis, ook op nieuw toestel; niet schrijven |

Na herintreding blijft de tussenperiode verborgen tot een bevoegde beheerder
voor die persoon en periode expliciet toegang verleent. De beheerrol moet vóór
taak 03 worden gekozen. Gewoon verwijderen kan de eerder toegestane versie in
het oud-lidarchief laten staan; accountwissen en verplichte verwijdering gaan
voor. Herstel van toegang brengt nooit gewiste inhoud terug. Rechten gelden ook
voor zoeken, reacties, bijlagen en synchronisatie.

Open vóór release: exacte bevoegdheid voor historietoekenning en intrekking,
bewaartermijnen en privacygrondslag, gevolgen van groepsopheffing, toegestane
beeld- en citaatrechten voor overige bronnen en vereiste naamsvermelding.
De uitnodigingskeuze is gemaakt: een uitnodiging leidt tot een aanvraag die de
groepsleider goedkeurt; gesloten groepen accepteren geen aanvragen.
