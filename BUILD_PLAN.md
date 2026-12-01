# Wandel als Jezus Mobile — bouwplan v1

## Doel en afbakening

Bouw één Nederlandstalige en Engelstalige app voor iOS en Android waarin volwassenen de 77 stappen samen voorbereiden, bespreken en afronden. De eerste technische mijlpaal is één werkende groepsroute met twee gebruikers op echte toestellen. De eerste openbare storeversie omvat de volledige kern hieronder. Reken op circa 20 startgebruikers. De app is gratis; we beheren hosting en opslag zelf.

Dit bestand stuurt de uitvoering. [PROMPT.md](PROMPT.md) is achtergrond. Begin alleen aan de eerstvolgende goedgekeurde taak.

**Buiten v1:** volledige webapp, publieke reflectievragen, end-to-end-versleuteling en offline versturen. De webroute voor accountverwijdering hoort wel bij v1.

## Architectuur

| Onderdeel | Besluit |
|---|---|
| Project | `walkasjesus_mobile` is het appproject. Gebruik bij de bouw `mobile/` voor de client en `backend/` voor de server. Wijzig de website alleen voor een goedgekeurde inhoudsexport. |
| Client | Expo, React Native en TypeScript. Eén codebasis. Test ontwikkelbuilds, uitnodigingslinks, push en telefoonagenda vroeg op iOS én Android. |
| Appserver | Eén Django-dienst met Django REST Framework, een versieerbare API onder `/api/v1/`, eigen accounts en een eigen database: MariaDB in productie; tijdens development mag SQLite worden gebruikt, zoals bij de website. Geen directe toegang tot de website-database. Een toekomstige webapp gebruikt dezelfde API. |
| Catalogus | De website publiceert versieerbare JSON. De appserver valideert en importeert een nieuwe versie. Bij fouten blijft de vorige versie actief en wordt de fout gemeld. De telefoon verwerkt geen website-HTML, CSV of gettext-bestanden. |
| Chat en foto's | Haal berichten met een cursor op zolang het gesprek open is. Voeg pas WebSockets toe als een meting laat zien dat dit nodig is. Bewaar foto's privé; controleer rechten op de server voordat je een kort geldige downloadlink uitgeeft. |
| Achtergrondwerk | Begin met één worker voor mail en meldingen. Maak de verwerking herhaalbaar zonder dubbele taken bij retries. Push bevat standaard geen privéberichttekst. |
| Offline | Eerder geladen inhoud is leesbaar. Scheid lokale opslag per account, beveilig privégegevens met toestelvoorzieningen, wis ze bij uitloggen en bewaar inloggeheimen in beveiligde toestelopslag. |
| Beheer | Eigen hosting, gescheiden test en productie, versleutelde back-ups met een geteste herstelprocedure. Geen betaalde chatdienst of extra infrastructuur zonder aangetoonde noodzaak. |

## Stapinhoud en vertalingen

- **De website blijft de inhoudsbron.** Hergebruik [commandments.csv](../walkasjesus_website/data/biblereferences/commandments.csv) en de [bestaande import](../import_tool/import_tool/commandment_importer.py) voor stabiele stapnummers, Engelstalige bronvelden, vragen en gestructureerde Bijbelverwijzingen.
- **Gebruik de bestaande [websitevertalingen](../walkasjesus_website/translations/) voor Nederlandstalige stapinhoud.** [settings.py](../walkasjesus_website/walkasjesus_website/settings.py#L68) configureert deze map; [translation.py](../walkasjesus_website/walkasjesus_app/translation.py#L4) registreert onder meer titels, citaten en vragen. De Nederlandse [django.po](../walkasjesus_website/translations/locale/nl/LC_MESSAGES/django.po#L5516) bevat de titel van stap 1. Dit bewijst niet dat alle stappen volledig vertaald zijn. Lokaliseer de export aan Django-zijde en rapporteer ontbrekende en *fuzzy* vertalingen volgens het [websiteproces](../walkasjesus_website/translations/README.md). Gebruik gemarkeerde Engelse terugval alleen na goedkeuring. Engels komt uit de bestaande broninhoud, niet uit de Nederlandse catalogus.
- **Houd de app-interface apart.** Gebruik eigen NL/EN-strings voor knoppen, foutmeldingen en navigatie. Volg de telefoontaal, val voor andere talen terug op Engels en vertaal gebruikersberichten niet. Begin direct met schaalbare tekst, schermlezerlabels en voldoende contrast.
- **Valideer exact de stapnummers 1–77.** De catalogus bevat per stap de titel, begeleidende tekst, vragen, Bijbelverwijzingen, medialinks en canonieke websitelink volgens het afgesproken contract. De CSV heeft geen algemeen veld voor de volledige begeleidende tekst: controleer drie [stappagina's](../walkasjesus_website/walkasjesus_app/templates/commandments/detail.html) in NL en EN om de bron per veld te bepalen. Exporteer goedgekeurde inhoud, niet de hele pagina.
- **Media en rechten.** Combineer [media.csv](../walkasjesus_website/data/media/media.csv) met de bestaande websitekoppelingen. Exporteer alleen publieke links en toegestane metadata die passen bij stap, taal en doelgroep. Maak relatieve links absoluut. Gebruik illustraties van Jenske Visser op stapkaarten nadat appgebruik, naamsvermelding en eventuele lokale caching zijn bevestigd; gebruik anders een neutrale terugvalafbeelding. Toon Bijbelverwijzingen met links, geen lokale kopieën van Bijbelvertalingen. Controleer herpublicatie- en cacherechten voor citaten, uitleg en illustraties.

## Productregels

- **Accounts en groepen:** registratie met e-mail en wachtwoord, bevestiging en herstel. Gebruikers kunnen meerdere groepen starten of eraan deelnemen. Leiders beheren leden, rollen, uitnodigingen, toelating en kanalen. Een groep kan meerdere leiders hebben; de laatste kan niet vertrekken zonder opvolger. Verborgen groepen zijn niet vindbaar. Vindbare groepen tonen alleen naam, plaats, taal, beschrijving, gebruikelijk ontmoetingsmoment, oprichtingsdatum en of ze openstaan voor nieuwe leden.
- **Stappen:** scheid stap, onveranderlijke stapversie, groepsbehandeling en stapgesprek. De leider kiest vrij een stap en rondt die af. Bij selectie wordt de actuele NL/EN-versie gekoppeld; latere wijzigingen veranderen eerdere behandelingen niet. Herhaling opent een nieuwe behandeling met de nieuwste versie, maar hergebruikt het gesprek. Groepsvragen zijn alleen voor de eigen groep. Alleen de eigenaar ziet privénotities en persoonlijke voorbereidingsstatus.
- **Gesprekken:** stapgesprekken, extra kanalen en privéberichten ondersteunen tekst, links, foto's, antwoorden en emoji-reacties. Gebruikers kunnen eigen berichten bewerken of verwijderen. Zoeken en het automatische link- en foto-overzicht tonen nooit meer dan iemand in het gesprek kan zien.
- **Historie:** leg per lidmaatschap begin, einde en toegestane voorgeschiedenis vast. De leider bepaalt of nieuwe leden oudere geschiedenis zien. Oud-leden kunnen alleen toegestane berichten uit hun lidmaatschapsperiode lezen, ook op een nieuw toestel. Leg vanaf het eerste bericht versies en verwijdermomenten vast om het archief te reconstrueren. Geef bij herintreding niet stilzwijgend toegang tot de tussenliggende periode. Pas dezelfde serverrechten toe op chats, zoeken, reacties, media en downloads.
- **Agenda:** alle actieve leden kunnen afspraken maken, aanwezigheid aangeven, datumpolls starten en een uitkomst omzetten in een afspraak. Een afspraak bevat datum, tijd, locatie en het stapnummer, de titel en link. Ondersteun export naar de telefoonagenda. Gebruik expliciete tijdzones; voorkom dat gelijktijdige bevestigingen van één poll meerdere afspraken opleveren.
- **Meldingen:** gebruikers stellen meldingen voor berichten, vermeldingen, uitnodigingen, nieuwe stappen en afspraken persoonlijk in. Controleer ook bij verzending of de ontvanger nog toegang heeft.

### Verwijdering, privacy en moderatie

- Gewoon verwijderen haalt een bericht uit de actieve chat. Een oud-lid kan zijn eerder toegestane archiefversie behouden; meld dit bij verwijderen. **Wissen bij accountverwijdering gaat vóór archieftoegang**, ook voor berichtversies, bijlagen, zoekresultaten en antwoordvoorbeelden. De app verwijdert lokale kopieën bij synchronisatie. Offline toestellen en screenshots kun je niet op afstand wissen. Test dat back-upherstel gewiste bijdragen niet opnieuw beschikbaar maakt.
- Bied bij accountverwijdering de keuze tussen wissen en behouden zonder accountnaam, voor zover privacy- en storevoorwaarden dit toelaten. Leg uit dat herkenbare informatie in een berichttekst kan blijven staan. Maak accountverwijdering in de app mogelijk en bied voor Google Play ook een webroute. Zie [Apple](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion) en [Google Play](https://support.google.com/googleplay/android-developer/answer/13327111).
- Groepsdeelname en inhoud kunnen geloofsovertuiging onthullen. Laat de AVG-grondslag, bewaartermijnen en verwerking van verwijderverzoeken toetsen. Gebruik geen echte gesprekken in tests of AI-prompts. Log geen inhoud, beperk technische toegang en beloof zonder end-to-end-versleuteling geen absolute onleesbaarheid.
- Neem **melden, blokkeren, filtering, contactinformatie en opvolging** op vóór de openbare release. Een beheerder kan meldingen afhandelen zonder algemene toegang tot gesprekken via de beheerinterface. Leg uitzonderlijke toegang vast. Zie [Apple richtlijn 1.2](https://developer.apple.com/app-store/review/guidelines/#user-generated-content) en [Google Play: gebruikersinhoud](https://support.google.com/googleplay/android-developer/answer/9876937).

## Bouwvolgorde en oplevercriteria

| Taak | Oplevering | Klaar wanneer |
|---|---|---|
| **00 — Inhoud en rechten** | Vergelijk drie representatieve stappen in NL en EN. Leg bronvelden, gebruiksrechten, vertaalgaten en het cataloguscontract vast. Maak een toegangs- en verwijdermatrix. Nog geen scaffolding. | Iedere bron is aangetoond of als open punt gemarkeerd. De matrix bevat buitenstaander, aanvrager, lid, leider en oud-lid, geweigerde toegang, herintreding, bewerken en beide verwijderroutes. |
| **01 — Werkende basis** | Richt client en backend in, met SQLite of MariaDB voor development en MariaDB voor productie. Toon drie teststappen vanuit de catalogus. | Een nieuwe ontwikkelaar kan lokaal starten. De testinhoud werkt in een iOS- en Android-build. Een ongeldige catalogus vervangt de geldige versie niet. |
| **02 — Eerste groepsroute** | Aparte accounts, rollen, vindbaarheid, toelating, uitnodigingen, volledige catalogus, stapselectie en afronding. | Twee testgebruikers doorlopen de route van uitnodiging tot afgeronde stap. Alle 77 stappen zijn beschikbaar; een buitenstaander kan geen groepsinhoud ophalen en de laatste leider kan niet zonder opvolger vertrekken. |
| **03 — Voorbereiding en gesprekken** | Privénotities, voorbereiding en groepsvragen. Bouw daarna tekstgesprekken, kanalen en privéberichten, gevolgd door foto's, antwoorden, reacties, bewerken, verwijderen, zoeken en gedeelde media. Leg berichtversies en lidmaatschapsperioden vanaf het eerste bericht vast. | Notities blijven privé, herhaling gebruikt hetzelfde gesprek en zoeken, media en antwoordvoorbeelden respecteren dezelfde toegangsgrenzen. |
| **04 — Agenda en meldingen** | Afspraken, aanwezigheid, datumpolls, telefoonagenda en persoonlijk instelbare push. | Een poll levert ook bij gelijktijdige bevestiging hoogstens één afspraak op. Tijdzones, agenda-export, links en pushinstellingen werken op beide platforms. |
| **05 — Archief, offline en veiligheid** | Oud-lidarchief, offline lezen en synchronisatie, accountverwijdering, melden en blokkeren, back-upherstel. | Een oud-lid kan op een nieuw toestel toegestane inhoud lezen maar niet schrijven of nieuwe inhoud ophalen. Gewiste bijdragen verdwijnen uit serverweergaven en na synchronisatie van de client. Herstel maakt ze niet opnieuw beschikbaar. |
| **06 — Openbare release** | Beveiligingscontrole, privacydocumenten, gebruiksregels, webroute voor accountverwijdering, toesteltests en store-indiening. | De hoofdroutes werken in beide releasebuilds. Moderatie en herstel hebben een eigenaar; actuele store-eisen zijn nagegaan. |

Gebruik gerichte API- en clienttests voor nieuw gedrag, MariaDB-integratietests voor transacties en gelijktijdigheid, en toesteltests voor platformgedrag. Test voor gegevensrechten altijd zowel toegestane als geweigerde toegang. Besloten builds zijn een teststap, geen vervanging voor de openbare release.

**Indicatie:** circa 50–75 werkdagen voor één ontwikkelaar, exclusief wachttijd en juridische of inhoudelijke afstemming. Reken op [Apple: US$99 per jaar](https://developer.apple.com/programs/enroll/) en [Google Play: eenmalig US$25](https://support.google.com/googleplay/android-developer/answer/6112435), plus eventuele kosten voor mail, offsite back-ups en beheer. Plan voor nieuwe persoonlijke Google Play-accounts een [besloten test met minimaal 12 testers gedurende 14 aaneengesloten dagen](https://support.google.com/googleplay/android-developer/answer/14151465). Controleer bedragen en eisen vóór publicatie opnieuw.

## Besluiten vóór afhankelijke taken

| Vóór | Te bevestigen |
|---|---|
| **01** | Welke begeleidende tekst en illustraties mogen worden gepubliceerd en lokaal bewaard? Wanneer is gemarkeerde Engelse terugval toegestaan? |
| **02** | Geeft een geldige, intrekbare uitnodigingslink na e-mailbevestiging direct toegang of is nog goedkeuring nodig? Een gewone aanvraag vereist goedkeuring. |
| **03** | Kunnen leden zonder gedeelde actieve groep nieuwe privéberichten sturen? Hoe werken voorgeschiedenis bij herintreding en zichtbaarheid van bewerkte berichten? Leg archief- en verwijderregels vast vóór het berichtmodel. |
| **05** | Hoe lang blijven oude gesprekken, foto's, meldingen en back-ups bestaan? Wat gebeurt er bij groepsopheffing? Welke inhoud wordt bij een melding gedeeld, en hoe werkt verplichte verwijdering voor het archief? |
| **06** | Publicatie als persoon of organisatie; verantwoordelijke voor moderatie, privacy en herstel. |

## Zuinig werken met Copilot

1. Start per afgebakende taak een nieuwe sessie in `walkasjesus_mobile`. Geef het taaknummer, de direct betrokken bestanden en de oplevercriteria mee. Voeg alleen de websitebestanden toe die de taak nodig heeft.
2. Gebruik **Auto** voor normaal werk. Kies een sterker model gericht voor rechten, archief, verwijdering en releasecontrole. Kijk naar werkelijk gebruik voordat je een duurder abonnement overweegt.
3. Splits grote mijlpalen in kleine wijzigingen met eigen acceptatietest. Laat Copilot stoppen bij een open productkeuze of na de afgesproken oplevering. Vraag om resultaat, uitgevoerde checks en blokkades; herhaal niet de hele prompt.

**Eerste opdracht:** voer alleen taak 00 uit. Vergelijk een gewone stap, een stap met veel media en een stap met ontbrekende of afwijkende inhoud, telkens in NL en EN. Lever per veld de concrete bron en een compacte rechtenmatrix op. Noteer onbevestigde punten apart. Installeer niets, scaffold niets en wijzig de website niet.