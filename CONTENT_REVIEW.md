# Taak 00: inhoud en toegang

## Bronnen en drie voorbeelden

Controle uitgevoerd op de lokale bronbestanden; geen gegevens geïmporteerd en
geen volledigheid van de live database verondersteld. De CSV bevat 77 unieke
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
- URL's en labels: gebruik de bestaande benoemde website-URL en actieve
  taalmechanismen. Bijbelverwijzingen bevatten geen gekopieerde Bijbeltekst.

De gebruiker bevestigde gebruik van eigen stapteksten, vragen, citaten en
verwijzingen en de illustraties voor de app. Toon externe media als links.
Een preview van materiaal van derden vereist afzonderlijke rechten en wordt
niet automatisch opgehaald of gedistribueerd. Bij een ontbrekende Nederlandse
vertaling is zichtbare, als Engels gemarkeerde terugval toegestaan en wordt de
ontbrekende vertaling gemeld. Naamsvermelding en cachevoorwaarden voor tekeningen
en overige illustraties moeten vóór publicatie worden vastgesteld.

## Cataloguscontract voor uitvoering

Een catalogus is een versieerbaar JSON-object met `schema_version`, `revision`
en `steps`. Elke stap heeft een uniek stabiel numeriek `id`, gelokaliseerde
waarden met expliciete taal en terugvalstatus, gestructureerde verwijzingen,
vragen, toegestane medialinks en een canonieke URL per taal. Optionele velden
zoals een citaat of vraaglijst mogen ontbreken of leeg zijn; ontbrekende
verplichte velden of dubbele nummers veroorzaken een fout. Een volledige
productiecatalogus bevat exact de stappen 1–77. De server valideert het hele
document voordat de actieve versie atomair verandert. De exacte publiceerroute,
bron van aanvullende uitleg en eventuele ontbrekende vertalingen worden bij
implementatie vastgesteld en expliciet gerapporteerd.

## Rechtenmatrix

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
beeld- en citaatrechten en vereiste naamsvermelding. De uitnodigingskeuze is
gemaakt: een uitnodiging leidt tot een aanvraag die de groepsleider goedkeurt.
