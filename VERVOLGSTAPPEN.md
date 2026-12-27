# Vervolg naar de eerste bèta

## Status

Volgens de beheerder zijn serverinrichting, back-up/herstel, registratie en
moderatie op ACC uitgevoerd. Deze zijn in deze werkronde niet op ACC
gecontroleerd; de lokale backend blijft development-only en weigert
`DEBUG=False`. De eerste bèta is nog niet vrijgegeven.

- Naam: **Wandel als Jezus**, met slogan **Learn it - Live it - Give it**.
  De bestaande app toont de slogan ook vertaald in het Nederlands.
- iOS-bundle-ID en Android-package: `nl.wandelalsjezus.app`.
- Apple- en Google-ontwikkelaarsaccounts bestaan nog niet.
- De voorwaarden in de app zijn nog concept. [Privacy en voorwaarden voor
  beoordeling](PRIVACY_EN_VOORWAARDEN_CONCEPT.md) zijn nog niet gepubliceerd.
- Meldingen, inactiviteitsprocedure en persoonlijke PDF/TXT-export zijn lokaal
  gebouwd, maar moeten nog op toestellen en ACC worden getest. PDF bevat
  toegankelijke foto's; TXT bevat geen afbeeldingen.
- Anonieme controle van de gebruikte ACC-appserver gaf HTTP 401 voor
  synchronisatie, maar HTTP 404 voor activiteit en export. Controleer de
  uitgerolde backend en routering; deze lokale wijzigingen staan daar niet
  aantoonbaar op.
- De migratiegeschiedenis bevat een initiële migratie voor een **nieuwe
  lege database** en een nieuwe additieve migratie voor inactiviteit. De
  beheerder bevestigde dat ACC dezelfde eerdere migratiebestanden gebruikt.
  Controleer vóór toepassing altijd de actuele status,
  een herstelbare back-up en de bijbehorende privacyguard; reset of vervang
  bestaande gegevens of de guard nooit om een fout te omzeilen.

## Nog vóór de bèta

1. Test export, meldvoorziening en inactiviteitsprocedure op toestellen en ACC,
   inclusief toegangsintrekking,
   wissen, herstel en MariaDB-gelijktijdigheid.
2. Laat voorwaarden, privacygrondslagen, aansprakelijkheid, categorieën
   bijzondere persoonsgegevens, verwerkers, contact en bewaartermijnen
   juridisch beoordelen. Publiceer vervolgens een nieuwe voorwaardenversie
   in NL en EN met behoud van eerdere teksten en acceptaties.
3. Rond de rechtencontrole af: exacte Bijbelbestanden, geografische KJV-regels,
   illustraties, media, fonts en zichtbare bronvermelding. De actuele bekende
   bronnen en resterende onzekerheden staan in [CONTENT_REVIEW.md](CONTENT_REVIEW.md).
   Controleer bij kaartdiensten ook attributie, caching, headers en quota;
   controleer Spotify-, YouTube-, TikTok- en Instagramvoorwaarden en privacy.
4. Controleer op ACC met fictieve gegevens de actuele server-, mail-, herstel-
   en moderatieconfiguratie en de scheiding van omgevingen. Apple vereist bij
   gebruikersinhoud onder meer filtering, melden, blokkeren en contact; Google
   vereist een in-app meldvoorziening. Beoordeel ook hoe meldingen tijdig
   worden behandeld. Een privé gedeelde installatielink sluit registratie niet
   automatisch af.
5. Test ondertekende builds op iOS, iPad en Android: registratie en links,
   groepen en berichten, toetsenbord en scrollen, agenda, externe spelers,
   toegankelijkheid, offline en intrekking, verwijderen en herstel, inclusief
   slechte verbindingen. Test MariaDB-gelijktijdigheid op een geïsoleerde
   testdatabase. Push blijft vooralsnog uitgesteld.
6. Los de bekende falende backendtests op en herhaal de volledige lokale
   controles. De laatste volledige test draaide 181 tests: 178 geslaagd,
   één overgeslagen en twee eerder bekende fouten. De migratietest verwijst
   naar oude migraties en een instellingentest overschrijft zijn eigen
   voorbeeldbestand.

## Inactiviteit en meldingen

De export staat bij accountinstellingen en accountverwijdering. Hij gebruikt
de actuele toegangs- en historierechten, sluit verwijderde berichten uit en
slaat geen export in de offlinecache op. PDF heeft een maximum van 250.000
tekens; beide formaten zijn begrensd tot 32 MB. Sommige complexe tekens of
emoji kunnen niet veilig in PDF worden weergegeven: gebruik dan TXT. Deel-
en opslagbestanden kunnen privégegevens van anderen bevatten en zijn niet op
afstand te wissen. De app probeert tijdelijke deelbestanden na gebruik en bij
een volgende start te verwijderen.

De app registreert online ingelogd gebruik op de voorgrond; gebruik zonder
verbinding kan de server niet registreren. Bestaande accounts beginnen bij
toepassing van de nieuwe migratie met een nieuwe termijn, niet met een
onbetrouwbare oude inlogdatum. Plan op ACC dagelijks
`python manage.py warn_inactive_accounts` in met de juiste omgeving en
mailconfiguratie; dit verstuurt na 22 kalendermaanden een waarschuwing maar
verwijdert niets. Controleer taakresultaten en bezorging: bij ontbrekend
e-mailadres of een mailfout stopt de taak met een fout en is herstel nodig.

Na twee jaar inactiviteit én minimaal twee maanden na de waarschuwing verschijnt
een account bij de appbeheerder voor individuele beoordeling. De beheerder
kiest en bevestigt afzonderlijk wissen of behouden zonder accountnaam; behouden
bijdragen kunnen de persoon nog herkenbaar maken. Hernieuwd gebruik
maakt de kandidaat ongeldig; een laatste groepsleider wordt niet gewist. De
procedure en het verwijderjournal moeten vóór gebruik op ACC met fictieve
gegevens worden getest. Er is geen automatische accountverwijdering.

Een melding deelt na bevestiging uitsluitend de geselecteerde bijdrage met
eventuele foto en toelichting met de appbeheerder. Beoordeel meldingen tijdig;
vastleggen wie dat operationeel doet en passende filtering blijven open.

## Distributie

De appconfiguratie en `mobile/eas.json` bereiden builds voor; er is nog geen
storeaccount aangemaakt, build ondertekend, geüpload of uitgebracht.

1. Maak een Apple Developer-account en een Google Play Console-account aan.
   Registreer de app met de gekozen identifiers en bewaar
   ondertekeningssleutels en accounttoegang veilig.
2. Kies een publiek bereikbaar **HTTPS**-adres voor de appbackend en stel
   `EXPO_PUBLIC_API_URL` voor de build in. Deze waarde komt in de app terecht
   en is geen geheim. Houd ACC en productie duidelijk gescheiden.
3. EAS is een mogelijke buildroute. `preview` maakt een interne build; Android
   levert daarbij een APK. `production` maakt een storebuild; Android levert
   een AAB. Voor TestFlight gebruik je een voor de store ondertekende
   iOS-build. Configureer eerst het Expo-project en de juiste credentials.
   iOS-interne distributie buiten TestFlight vereist registratie van toestellen.
4. EAS-cloudbuilds sturen projectbestanden en buildconfiguratie naar Expo. Doe
   dit pas na expliciete toestemming en controle van de bestanden en secrets.
   Bepaal ook wie store- en ondertekeningsaccounts beheert. Een lokale
   buildroute is een alternatief.
5. Vul in de stores de actuele privacy- en veiligheidsverklaringen,
   leeftijdsclassificatie, reviewtoegang, screenshots en links in. Upload de
   iOS-build naar TestFlight en gebruik voor Android een Play-testtrack.
   Volg de op dat moment geldende voorwaarden voor accounts en testers.

Bronnen: [Expo Build](https://docs.expo.dev/build/introduction/),
[EAS-profielen](https://docs.expo.dev/build/eas-json/),
[TestFlight](https://developer.apple.com/testflight/),
[Google Play interne tests](https://support.google.com/googleplay/android-developer/answer/9845334),
[Apple gebruikersinhoud](https://developer.apple.com/app-store/review/guidelines/#user-generated-content)
en [Google Play gebruikersinhoud](https://support.google.com/googleplay/android-developer/answer/9876937).

## Lokale ontwikkeling

Gebruik alleen fictieve accounts en groepen en stel de ontwikkelbackend niet
publiek beschikbaar. De volledige installatieprocedure staat in
[README.md](README.md). Maak alleen bij een nieuwe lege installatie een nieuwe
database en privacyguard. De guard bevat een afzonderlijke sleutel en
verwijderjournalen: bewaar deze veilig en apart van back-ups.

De website en app hebben afzonderlijke databases. Een catalogusimport wijzigt
de actieve appcatalogus pas na validatie en verandert bestaande
groepsmomentopnamen niet. Controleer media-ID's en rechten vóór een import;
voer geen import, migratie of herstel uit op waardevolle data zonder plan en
toestemming. Zie [projectstructuur](../docs/project-structure.md).

Veilige ontwikkelcontroles:

```sh
# backend/
.venv/bin/python manage.py test core

# mobile/
npm test
npx tsc --noEmit
```

De oude uitgebreide ontwikkelnotities zijn terug te vinden in de Git-historie;
oude migratienummers en testresultaten daarin zijn geen actueel uitroladvies.
