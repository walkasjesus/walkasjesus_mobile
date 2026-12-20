# Copilot-instructies — Wandel als Jezus Mobile

## Werkgebied
- Werk aan één goedgekeurde taak uit BUILD_PLAN.md. Lees de betreffende taak
  en direct betrokken bestanden. Lees PROMPT.md alleen als een productbesluit
  niet in het bouwplan staat.
- Wijzig de bestaande website alleen voor een expliciet goedgekeurde wijziging
  aan de publieke inhoudsexport. Gebruik geen productiegegevens of secrets.
- Stop bij onbesliste productregels, nieuwe diensten, wijzigende API-contracten
  of destructieve datamigraties. Leg de keuze en gevolgen eerst voor.

## Architectuur en inhoud
- mobile/: Expo, React Native, TypeScript. backend/: Django, DRF en MariaDB.
  Aparte appaccounts en database; stabiele, versieerbare REST-API.
- Houd het bij één appserver. Voeg geen dependency, queueplatform, WebSocket-
  laag of betaald product toe zonder aantoonbare noodzaak en goedkeuring.
- Gebruik de publieke websitecatalogus voor stapinhoud. De bestaande lokale
  CSV/YAML-export is geen mobiele API. Geen scraper, eigen CSV-import in de
  client of ongetoetste kopieën van Bijbelteksten en media.
- Houd stap, stapversie, groepsbehandeling en stapgesprek gescheiden.
  Oude behandelingen houden hun vastgelegde versie.
- Voeg gebruikersstrings toe in NL en EN. Gebruik telefooninstellingen voor
  de taal. Neem schermlezerlabels, contrast en schaalbare tekst direct mee.
- Houd eigen/groepsmedia gescheiden van een expliciet publiek reviewvoorstel.
  Deel geen privéchatinhoud of groepsgegevens; houd voorstellen niet-publiek
  tot goedkeuring. Maak retries idempotent, toon overdrachts- en reviewstatus
  en wijzig goedgekeurde historische stapversies niet.
- Voor goedgekeurde wijzigingen aan de website lees ook
  `../.github/copilot-instructions.md`,
  `../.github/instructions/website.instructions.md` en
  `../docs/project-structure.md`. Controleer status en eigenaarschap van beide
  repositories; wijzig bestanden in hun eigen project en pas geen
  submoduleverwijzing aan zonder expliciete goedkeuring.

## Rechten en gegevens
- Controleer rechten op de server. Gebruik dezelfde regels voor chats,
  zoeken, reacties, media en downloads. Test toegestane én geweigerde toegang.
- Bewaar lidmaatschapsperiodes apart. Een oud-lid heeft uitsluitend
  leesrechten op toegestane historie. Accountwissen en verplichte verwijdering
  gaan vóór archiefrechten en moeten ook bij offline synchronisatie doorwerken.
- Historietoegang bij herintreding vereist een expliciete, afgebakende
  toekenning door de goedgekeurde beheerrol, apart van lidmaatschapsperiodes.
  Pas die toe op chats, zoeken, reacties, media en synchronisatie; geef geen
  toegang tot privégesprekken of notities en herstel nooit gewiste inhoud.
  Log actor, account, groep, periode en tijdstip, maar geen berichtinhoud.
- Privénotities zijn alleen voor de eigenaar. Foto's zijn niet publiek.
  Zet geen gevoelige inhoud in logs, testdata of pushmeldingen.
- Houd lokale privégegevens per account gescheiden. Verwijder ze bij uitloggen.
  Sla inloggeheimen alleen op in beveiligde toestelopslag.

## Leveren en valideren
- Volg bestaande patronen. Maak de kleinste wijziging die de acceptatiecriteria
  haalt. Geen ongevraagde refactors, tijdelijke oplossingen of dubbele logica.
- Voeg gerichte tests toe voor nieuw gedrag. Gebruik MariaDB-integratietests
  voor gelijktijdigheid en databasegedrag. Draai eerst de relevante tests en
  typechecks; gebruik een bredere suite bij gedeelde wijzigingen of releases.
- Geen stilzwijgende fouten of succesfallbacks. Meld wat faalde en waarom.
- Sluit af met: resultaat, uitgevoerde checks en eventuele blokkades.
  Werk BUILD_PLAN.md alleen bij voor de afgeronde taak of een goedgekeurde keuze.