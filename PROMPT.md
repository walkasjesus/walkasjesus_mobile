# Vraag & antwoord

Prompt: plan voor de Wandel als Jezus-app
Onderzoek de bestaande Wandel als Jezus-website en maak een uitvoerbaar plan voor een nieuwe app voor Apple App Store en Google Play Store. Begin met een analyse en stel aanvullende vragen waar keuzes nog niet duidelijk zijn. Bouw nog niets.
Bespreek het plan en de technische keuzes voordat je begint met bouwen

Doel
De app helpt groepen gelovigen om samen meer op de Here Jezus te gaan lijken. Ze behandelen de 77 stappen, bereiden die persoonlijk voor en delen vragen, gedachten en media. Tijdens en tussen bijeenkomsten spiegelen en bevragen ze elkaar.

Eerste versie
Accounts en groepen

Registreren met e-mail en wachtwoord, e-mailbevestiging en wachtwoordherstel.
De app is bedoeld voor volwassenen. Iedereen kan een groep starten en bij meerdere groepen horen.
Een groepsleider kiest of een groep vindbaar of verborgen is. Mensen kunnen via een uitnodigingslink toetreden of toegang aanvragen; de leider beheert de toelating.
Een vindbare groep toont naam, plaats, taal, beschrijving, gebruikelijk ontmoetingsmoment, oprichtingsdatum en of zij openstaat voor nieuwe leden.
Een groep kan meerdere leiders hebben. De laatste leider wijst een opvolger aan voordat die vertrekt.

Stappen en voorbereiding
Toon alle 77 stappen, minimaal met titel, teksten, Bijbeltekst verwijzingen en links naar media van de website.
De leider kiest vrij welke stap de groep behandelt en vinkt die na de bijeenkomst voor de groep af. Leden kunnen hun eigen voorbereiding privé afvinken en privénotities maken.
Leg de stapinhoud bij selectie vast: tekst en links, niet noodzakelijk externe media zelf. Een later gewijzigde website mag historische versies niet aanpassen.
Als een groep een stap opnieuw kiest, ziet zij de nieuwste inhoud naast eerdere vastgelegde versies. Het bestaande stapgesprek wordt hergebruikt.
Leden kunnen groepsvragen toevoegen. Later kunnen zij vragen anoniem voor publieke plaatsing voorstellen; een beheerder beoordeelt die eerst.

Communicatie
Een afzonderlijk gesprek per stap, plus extra kanalen die leiders aanmaken, zoals ‘Lief & leed’, ‘Inspirerend’ en ‘Praktisch’.

Privéberichten tussen leden.
Tekst, links en foto’s delen; reageren op berichten, emoji-reacties plaatsen en eigen berichten bewerken of verwijderen.
Zoeken in gesprekken en een automatisch overzicht van gedeelde links en foto’s die iemand mag zien.
Gesprekken zijn alleen voor groepsleden. De leider bepaalt of nieuwe leden eerdere geschiedenis zien.
Oud-leden behouden alleen-lezen toegang tot gesprekken uit hun lidmaatschapsperiode, ook offline. Bij gewone berichtverwijdering mogen zij hun eerdere kopie behouden; informeer gebruikers hierover. Als iemand bij accountverwijdering kiest voor verwijdering van bijdragen, moeten die ook uit de geschiedenis van oud-leden verdwijnen zodra die synchroniseert. Onderzoek de technische en juridische grenzen hiervan.
Gebruikers kiezen bij accountverwijdering of hun bijdragen worden verwijderd of zonder accountnaam behouden.

Agenda
Alle leden kunnen afspraken maken en aanwezigheid aangeven. Een afspraak bevat datum, tijd, locatie en stapnummer, titel en link.
Leden kunnen een beschikbaarheidspoll starten en de definitieve afspraak vastleggen.
Afspraken kunnen aan de telefoonagenda worden toegevoegd.

Gebruik en privacy

Persoonlijk instelbare pushmeldingen voor berichten, vermeldingen, uitnodigingen, nieuwe stappen en afspraken.
Eerder geladen informatie is offline leesbaar.
Nederlands en Engels; de app volgt de telefoontaal. Berichten worden niet automatisch vertaald.
End-to-end-versleuteling is wenselijk voor later. Beperk technische beheerderstoegang in de eerste versie en wees eerlijk dat deze zonder zulke versleuteling niet volledig onmogelijk is.
Toegankelijkheidsverbeteringen en een meldfunctie voor ongewenste inhoud mogen later worden uitgewerkt.

Kaders
Gratis voor gebruikers; hosting en opslag regelen we zelf. 
Houd overige kosten zo laag mogelijk.
Ontwikkeling en beheer door mijzelf of een klein team. Er zijn nog geen Apple- of Google-ontwikkelaarsaccounts en geen deadline.
Een webvariant is wenselijk, maar mag later als die de eerste versie te complex maakt.
Eigen appaccounts zijn prima; onderzoek of gedeelde websiteaccounts eenvoudiger zijn.
Gevraagd resultaat
Beschrijf gebruikersrollen, belangrijkste gebruiksscenario’s en acceptatiecriteria.

Onderzoek wat van de bestaande website en stapinhoud herbruikbaar is, inclusief beschikbare vertalingen en eventuele beperkingen rond Bijbelteksten en media. Ik denk dat een snel en makkelijk gebruik is voor alle stappen, titel, bijbelteksten, vragen:
walkasjesus_website/data/biblereferences/commandments.csv
Verder, voor alle media resources:
walkasjesus_website/data/media/media.csv

Vergelijk geschikte technische aanpakken voor iOS, Android en eventueel web. Adviseer een eenvoudige oplossing die past bij zelfbeheer en lage kosten.
Ontwerp op hoofdlijnen de gegevensstructuur, toegangsregels, synchronisatie, offlinegebruik en versiegeschiedenis.
Benoem privacy-, beveiligings-, back-up-, verwijderings- en moderatierisico’s, inclusief beperkingen van offline kopieën.
Geef een gefaseerde roadmap, indicatie van benodigde inspanning en terugkerende kosten, waaronder publicatiekosten. Maak aannames expliciet.
Sluit af met open beslissingen en vragen. Doe geen aannames alsof ze al besloten zijn.

Bouw de app in deze locatie: walkasjesus_app

# Bouwplan

Bouwplan voor de Wandel als Jezus-app
Mijn advies: bouw één mobiele app met Expo/React Native en TypeScript, met een aparte Django-backend en MariaDB voor accounts en groepsgegevens. Laat de bestaande website een versieerbare catalogus van de 77 stappen leveren. Zo beheer je de inhoud op één plek, zonder dat de website toegang nodig heeft tot privégesprekken, foto’s of notities.

De mobiele app komt later in walkasjesus_app. Die map bevat al een eigen Git-repository en je PROMPT.md. Ik zou de mobiele app en de aparte app-backend daar samen beheren. Alleen de publicatie van stapinhoud hoort in het websiteproject. Ik heb niets gebouwd of gewijzigd.

1. Wat we van de website kunnen hergebruiken
Onderdeel	Wat ik in de code heb gevonden	Advies voor de app
Stappen, vragen en Bijbelverwijzingen	commandments.csv bevat meerdere regels per stap. De bestaande CommandmentImporter groepeert die op stapnummer en onderscheidt bijvoorbeeld primaire verwijzingen en studieverwijzingen.	Hergebruik de bestaande verwerking. Maak van stapnummer 1–77 een stabiel ID; bouw geen tweede CSV-parser in de app.
Nederlandse en Engelse inhoud	De CSV heeft Engelse titelvelden. De website vertaalt onder meer titels, citaten en vragen via translation.py en django.po. Ik heb Nederlandse titels voor stap 1 bevestigd, niet de volledigheid van alle 77 stappen.	Exporteer beide talen en rapporteer ontbrekende vertalingen vóór publicatie. Toon Engels als afgesproken terugval, niet als stille vervanging van ontbrekend Nederlands.
Begeleidende staptekst	De huidige stappagina combineert verschillende bronnen. De CSV heeft wel titels, vragen en citaten, maar geen algemeen veld voor een volledige begeleidende uitleg.	Vergelijk in fase 0 drie representatieve stappagina’s met hun bronnen. Leg vast welke uitleg je in de app wilt overnemen en waar die thuishoort. Scrape niet de hele webpagina.
Media	media.csv bevat ook lesmateriaal en heeft velden voor taal, doelgroep en publicatiestatus. De detailweergave verzamelt bovendien gedeelde media.	Exporteer alleen publieke, bij de stap passende media. Publiceer links en toegestane metadata, niet de bestanden zelf. Zet relatieve links om naar volledige website-URL’s.
Om door de stappen te scrollen in de app en het mooi te maken, mag je wel de 'drawings' gebruiken van Jenske Visser. soortgelijk als de website.
Accounts	De website-accountroutes bieden onder andere inloggen, profiel en wachtwoord wijzigen. Registratie met activatie is daar niet als werkende route aangetoond; de activatietests zijn overgeslagen.	Aparte appaccounts, zoals gekozen. Hergebruik Django’s wachtwoordbeheer, maar voeg registratie, bevestiging, herstel en verwijdering voor de app toe.
Maak de website de bron, niet de CSV’s op de telefoon. Begin met een openbare JSON-export vanuit Django; bij 77 stappen is daar geen aparte CMS-dienst voor nodig. Een gecontroleerde publicatiestap valideert de 77 nummers, teksten, talen en links. De app-backend neemt een nieuwe versie pas over als die validatie slaagt. Bij een mislukte update blijft de laatst geldige catalogus beschikbaar en krijgt de beheerder een melding.

Voor de eerste versie zou ik alleen Bijbelverwijzingen exporteren, met een link om de tekst op de website te openen. De website heeft al licentiegebonden verslimieten. Neem niet aan dat toestemming voor webweergave ook offline opslag of verspreiding via een app toestaat. Controleer ook de rechten op citaten, begeleidende tekst en media; publiek zichtbaar is niet hetzelfde als vrij herpubliceerbaar.

2. Technische keuze
Aanpak	Voordeel	Afweging
Expo/React Native + Django	Eén iOS- en Android-codebasis. React Native past bij meldingen, foto’s en telefoonagenda; Django sluit aan bij je bestaande kennis en zelfhosting.	Native builds, push en uitnodigingslinks moeten op echte toestellen worden getest. Een toekomstige webapp kan dezelfde API gebruiken, maar is niet automatisch klaar.
Flutter + Django	Ook één mobiele codebasis, met veel controle over de vormgeving.	Je voegt Dart en een ander ecosysteem toe, zonder voor deze app een doorslaggevend voordeel.
Webapp/PWA of webwrapper	Snel om een browserprototype te maken.	Ik zou dit niet kiezen als hoofdroute voor twee stores: de combinatie van offline privégeschiedenis, push, agenda en toestelgedrag moet alsnog per platform kloppen.
Losse Swift- en Kotlin-apps	Maximale controle per platform.	Twee clients onderhouden is voor één ontwikkelaar en circa 20 startgebruikers niet de eenvoudigste route.
Houd de backend klein. Eén Django-dienst met een versieerbare REST-API, MariaDB, private foto-opslag en een achtergrondproces voor e-mail en meldingen. Begin met berichten ophalen via een cursor terwijl het gesprek open is, en gebruik push op de achtergrond. Voeg pas WebSockets toe als een test met echte gebruikers laat zien dat het gesprek te traag aanvoelt. Gebruik dezelfde rechtencontrole voor chat, zoeken, foto’s, verwijzingen in reacties en het overzicht van gedeelde media.

3. Rollen en acceptatiecriteria
Rol / scenario	Wanneer werkt het goed?
Bezoeker en aanvrager	Een volwassene kan registreren, het e-mailadres bevestigen en het wachtwoord herstellen. Een vindbare groep toont alleen de afgesproken velden: naam, plaats, taal, beschrijving, gebruikelijk ontmoetingsmoment, oprichtingsdatum en open/gesloten voor aanmeldingen. Een verborgen groep verschijnt niet in zoekresultaten. Zonder toelating is geen groepsinhoud toegankelijk.
Groepsleider	Kan uitnodigingslinks beheren, aanvragen behandelen, leden en leiders beheren en kanalen aanmaken. De laatste leider kan niet vertrekken zonder opvolger. De leider kiest vrij een stap en rondt die voor de groep af.
Lid: voorbereiding	Ziet alle 77 stappen en de gekozen stap van de groep. Kan voorbereiding afvinken en privénotities maken die ook de groepsleider niet kan lezen. Kan aanvullende vragen aan de eigen groep stellen. Publieke vraagsuggesties zijn een latere fase.
Lid: gesprekken	Kan tekst, links en foto’s delen in stapgesprekken, extra kanalen en privégesprekken. Kan antwoorden, reageren met emoji en eigen berichten bewerken of verwijderen. Zoeken en het link-/foto-overzicht tonen nooit meer dan het gesprek zelf.
Lid: agenda	Kan een afspraak maken, aanwezigheid doorgeven en via een datumpoll een definitieve afspraak vastleggen. De afspraak toont datum, tijd, locatie en stapnummer, titel en link. Toevoegen aan de telefoonagenda werkt op beide platforms.
Oud-lid	Kan toegestane groepsgeschiedenis ook op een nieuwe telefoon opnieuw lezen, maar niets meer plaatsen of wijzigen. Nieuwe berichten, nieuwe afspraken en foto’s buiten de toegestane periode zijn ook niet bereikbaar via zoekresultaten, oude links of push.
App-beheerder	Kan meldingen afhandelen zonder standaard groepsgesprekken te kunnen doorbladeren. Alleen het expliciet gemelde bericht of de foto en eventueel door de melder geselecteerde context worden beschikbaar voor beoordeling. Leg uitzonderlijke technische toegang vast en controleer die.
4. Historie, offline en verwijdering
De belangrijkste scheiding in het datamodel is die tussen een stap, een behandeling van die stap en het gesprek over die stap.

Stap en Stapversie: één stabiel stapnummer met gepubliceerde, onveranderlijke versies. Bewaar bij selectie de Nederlandse en Engelse tekst, vragen, verwijzingen en medialinks van die versie.
Stapbehandeling en Stapgesprek: een groep kan dezelfde stap vaker behandelen. Iedere selectie krijgt een nieuwe behandeling met een verwijzing naar de dan actuele versie; het gesprek blijft hetzelfde. Bij een websitewijziging blijft een oude behandeling onveranderd.
Lidmaatschapsperiode: bewaar begin, einde, rol en toegestane geschiedenis per toetreding. Zo kan iemand vertrekken en later terugkomen zonder automatisch toegang te krijgen tot de tussenliggende periode. Leg vast hoe de leiderkeuze over voorgeschiedenis daarop inwerkt.
Bericht, Berichtversie en Bijlage: voor het gekozen online archief moet de server kunnen reconstrueren wat het lid bij vertrek mocht zien. Bewaar daarvoor berichtversies en verwijdermomenten, in plaats van voor elk oud-lid het hele gesprek te kopiëren. Een latere gewone verwijdering kan dan uit de actieve chat verdwijnen zonder het toegestane archief te wijzigen.
Afspraak, Aanwezigheid, Poll en Stem: een definitieve afspraak kan naar de relevante stapbehandeling verwijzen. Borg dat twee leden niet tegelijk dezelfde poll omzetten naar twee afspraken.
Gewoon verwijderen en accountverwijdering zijn verschillende acties. Bij gewoon verwijderen geef je vooraf aan dat oud-leden hun bewaarde versie mogelijk houden. Kiest iemand bij accountverwijdering voor het wissen van bijdragen, dan gaat die actie vóór op alle archiefrechten. Verwijder dan ook bijlagen, zoekresultaten en verwijzingen die nog inhoud tonen. Een oud-lid mag het gewiste bericht vervolgens niet meer ophalen, ook niet via een ander toestel. Voor de optie behouden zonder naam geldt dat de inhoud zelf nog herkenbare gegevens kan bevatten; presenteer die optie daarom niet als gegarandeerde anonimisering.

Voor offline lezen bewaart de app eerder opgehaalde gegevens lokaal per account, met toestelbeveiliging en passend beveiligde opslag. Bij synchronisatie krijgt de app ook verwijdermarkeringen en werkt zij chats, zoekresultaten en bijlagen bij. Een apparaat dat offline blijft, een screenshot of een bestand dat iemand al heeft geëxporteerd, kun je niet op afstand wissen. Gebruik korte geldigheidsduur voor privé-medialinks, log geen berichtinhoud en toon standaard geen gevoelige berichttekst in pushmeldingen. Test bovendien dat het terugzetten van een back-up verwijderde bijdragen niet opnieuw zichtbaar maakt.

5. Privacy en voorwaarden voor publicatie
Melden en blokkeren horen in de eerste openbare storeversie. Dit wijkt af van de prompt. Apple, richtlijn 1.2 vraagt onder meer filtering, melden, blokkeren en bereikbare contactinformatie. Google Play stelt ook eisen aan besloten gebruikersinhoud en privéberichten. Begin met eenvoudige maatregelen en een echte opvolgprocedure. Dit staat los van de latere functie voor publieke reflectievragen.
Verwijderen moet in de app kunnen worden gestart. Voor Google Play hoort daar ook een webroute bij. Zo’n pagina is nodig zonder dat je meteen een volledige webvariant hoeft te bouwen. Zie ook Apple’s richtlijn voor accountverwijdering.
Behandel groepsdeelname en inhoud als gevoelig. Die kunnen iemands geloofsovertuiging onthullen. Laat vóór publicatie de AVG-grondslag, bewaartermijnen, toegang bij meldingen en rechten van betrokkenen toetsen. Leg minimale toegang, versleutelde back-ups en een herstelproef vast. Zonder end-to-end-versleuteling kun je technische toegang beperken, maar niet absoluut uitsluiten.
Laat geavanceerde toegankelijkheidsverbeteringen eventueel volgen, maar ontwerp nu al met leesbare tekst, schermlezerlabels en voldoende contrast. Dat voorkomt onnodig herstelwerk.
6. Roadmap, inspanning en kosten
Fase	Op te leveren	Indicatie
0. Inhoud en ontwerp	Drie stappagina’s nalopen in NL en EN, inhoudscontract vastleggen, rechten- en verwijderingsregels concretiseren en appschermen schetsen.	3–5 werkdagen
1. Eerste werkende route	Eén gebruiker registreert, start een groep, selecteert een echte stap en nodigt een tweede gebruiker uit. Die ziet de vastgelegde stap op iOS én Android.	10–15 werkdagen
2. Voorbereiding, chat en agenda	Privénotities, vragen, stapgesprekken, kanalen, privéberichten, foto’s, zoekfunctie, media-overzicht, datumpoll, agenda-export en meldingen.	20–30 werkdagen
3. Archief, veiligheid en publicatie	Oud-lidarchief op een nieuw toestel, offline synchronisatie, verwijdering, moderatie, back-upherstel, toesteltests en store-indiening.	15–25 werkdagen
Ruwe inschatting: 48–75 werkdagen voor één ontwikkelaar die de afgesproken openbare versie bouwt en test, exclusief wachttijd en juridische of inhoudelijke afstemming. Copilot kan helpen met code en tests, maar vooral rechten, archief, synchronisatie en store-eisen vragen handmatige controle. De openbare storeversie blijft het doel; besloten distributie gebruik je alleen als teststap. Bij een nieuw persoonlijk Google Play-account vereist Google momenteel minimaal 12 testers die 14 dagen onafgebroken deelnemen voordat je productietoegang kunt aanvragen. Plan die testers vroeg in.

Apple: US$99 per jaar, met mogelijke regionale verschillen en eventueel vrijstelling als de organisatie daarvoor in aanmerking komt.
Google Play: eenmalig US$25.
Overig: met eigen hosting, opslag en lokale builds hoef je niet vooraf een betaalde chatdienst of buildservice af te nemen. Houd wel rekening met mailbezorging, offsite back-ups, opslaggroei en tijd voor onderhoud en moderatie. Stel voor de eerste release een limiet aan fotoformaat en -grootte.
Nog te beslissen vóór de bouw
Welke begeleidende tekst in de app komt. Gebruik drie echte stappagina’s om af te spreken wat onderdeel van de stapversie is en wat een websitelink blijft.
Toetreding en privéberichten. Leg vast of een uitnodigingslink direct lid maakt of alsnog goedkeuring vraagt, en of privéberichten na vertrek uit een gedeelde groep actief blijven.
Bewaartermijnen en uitzonderingen. Het online archief voor oud-leden is besloten; de bewaartermijn, gevolgen van groepsopheffing, omgang met bewerkte berichten en verwerking van een melding zijn dat nog niet.
Wie de app uitgeeft en meldingen opvolgt. Regel voordat je storeaccounts opent of je als persoon of organisatie publiceert, en wie aanspreekpunt is voor privacy en moderatie.
Mijn voorstel voor de volgende afspraak: keur eerst alleen fase 0 goed. Gebruik die om drie stappen inhoudelijk naast de website te leggen en de toegangs- en verwijderingsregels in een testmatrix vast te leggen. Dat zijn de twee onderdelen waar een verkeerde aanname later het meeste werk kost.

