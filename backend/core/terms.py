from copy import deepcopy

from django.db import transaction
from rest_framework import serializers
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import TermsAcceptance


CURRENT_TERMS = '2026-12-23-draft-10'
# Published versions must remain immutable; keep their text when adding a new version.
TERMS = {
    '2026-12-21-draft-1': {
        'en': {
            'title': 'Draft terms of use',
            'notice': 'Development version: this proposal is not final legal advice or a finished privacy policy. Do not use sensitive or production data. Legal and privacy review is required before release.',
            'sections': [
                ('Account and purpose', 'Walk as Jesus supports personal preparation, study groups, messages and meeting planning. Use your own account, protect your login details and provide accurate account information. Email confirmation and password recovery use your email address.'),
                ('Respectful participation', 'Treat others respectfully. Do not share unlawful, threatening, discriminatory or abusive material, spam, or material that infringes another person’s rights. Group leaders manage membership, invitations, step proposals and group content within their available permissions.'),
                ('Photos, privacy and permission', 'Only upload or forward photos and other content you own or have permission to share. Respect the privacy of people shown or mentioned; obtain any necessary permission, including from a parent or guardian where applicable. Do not share sensitive information about others without a lawful basis. You allow the service to process and display your content only as needed for the app features and recipients you choose; this does not transfer ownership or authorize unrelated public publication.'),
                ('Recipients and history', 'Profile pictures and colored initials are visible to signed-in users. Group messages, questions, reactions and group media are available according to membership and history permissions; former members may retain access to their permitted historical versions. Private conversations are for their participants and can remain available after group departure. Personal preparation is private to its owner. Account erasure and required removal take priority over historical access.'),
                ('Copying and forwarding', 'Recipients can copy, forward or take screenshots of content. Check the destination before forwarding and respect confidentiality. The app does not offer end-to-end encryption; do not treat it as a place for secrets or confidential pastoral, medical or other sensitive information.'),
                ('External media and source rights', 'Bible texts, illustrations, music, commentary and other sources retain their own licenses, attribution and regional restrictions. A public link is not permission to redistribute. Group media are not automatically published on the website; a separate review proposal is required. External services apply their own terms and privacy policies. YouTube metadata are requested by the app server; loading a YouTube thumbnail can disclose your IP address and the public video identifier to YouTube/Google.'),
                ('Calendar and notifications', 'Check meeting dates, time zones, cancellations and poll results yourself. Export to your phone calendar is a one-time copy, not ongoing synchronization. Calendar access is optional and requires device permission. Notification settings control in-app badges; push notifications are not yet available.'),
                ('Development limitations and privacy', 'This is an unfinished development service, without a promise of uninterrupted availability or reliable backups. Account, membership, message, image, reaction, read-status and calendar data are processed to provide the corresponding features. Final operator/contact details, privacy grounds, retention periods, age rules, reporting/moderation procedures and account-deletion routes must still be completed and reviewed before production. Mandatory legal rights are not excluded by this proposal.'),
                ('Changes and acceptance', 'We record the version, language and time of your explicit acceptance. A photo agreement from an older app version does not count as acceptance of these terms. Relevant feature or policy changes require updating the terms and, where needed, a new version and renewed acceptance. You may sign out instead of accepting.'),
            ],
        },
        'nl': {
            'title': 'Conceptgebruiksvoorwaarden',
            'notice': 'Ontwikkelversie: dit voorstel is geen definitief juridisch advies of afgerond privacybeleid. Gebruik geen gevoelige of productiegegevens. Voor release is juridische en privacy-inhoudelijke beoordeling nodig.',
            'sections': [
                ('Account en doel', 'Wandel als Jezus ondersteunt persoonlijke voorbereiding, studiegroepen, berichten en het plannen van ontmoetingen. Gebruik je eigen account, bescherm je inloggegevens en geef juiste accountinformatie op. E-mailbevestiging en wachtwoordherstel gebruiken je e-mailadres.'),
                ('Respectvol deelnemen', 'Ga respectvol met anderen om. Deel geen onrechtmatige, bedreigende, discriminerende of beledigende inhoud, spam of materiaal dat rechten van anderen schendt. Groepsleiders beheren lidmaatschap, uitnodigingen, stapvoordrachten en groepsinhoud binnen hun beschikbare bevoegdheden.'),
                ('Foto’s, privacy en toestemming', 'Upload of stuur alleen foto’s en andere inhoud door waarvan je eigenaar bent of waarvoor je toestemming hebt. Houd rekening met de privacy van afgebeelde of genoemde personen; verkrijg noodzakelijke toestemming, waar van toepassing ook van een ouder of voogd. Deel geen gevoelige informatie over anderen zonder geldige grondslag. Je staat de dienst toe je inhoud uitsluitend te verwerken en te tonen voor de appfuncties en ontvangers die je kiest; dit draagt geen eigendom over en geeft geen toestemming voor andere openbare publicatie.'),
                ('Ontvangers en geschiedenis', 'Profielfoto’s en gekleurde voorletters zijn zichtbaar voor ingelogde gebruikers. Groepsberichten, vragen, reacties en groepsmedia zijn toegankelijk volgens lidmaatschaps- en historierechten; oud-leden kunnen hun toegestane historische versies blijven zien. Privégesprekken zijn voor de deelnemers en kunnen na vertrek uit een groep beschikbaar blijven. Persoonlijke voorbereiding is alleen voor de eigenaar. Accountwissen en verplichte verwijdering gaan voor op historierechten.'),
                ('Kopiëren en doorsturen', 'Ontvangers kunnen inhoud kopiëren, doorsturen of vastleggen met een schermafbeelding. Controleer de bestemming bij doorsturen en respecteer vertrouwelijkheid. De app biedt geen end-to-endversleuteling; gebruik haar niet voor geheimen of vertrouwelijke pastorale, medische of andere gevoelige informatie.'),
                ('Externe media en bronrechten', 'Bijbelteksten, illustraties, muziek, commentaar en andere bronnen houden hun eigen licenties, bronvermeldingen en regionale beperkingen. Een openbare link geeft geen toestemming voor herpublicatie. Groepsmedia worden niet automatisch op de website gepubliceerd; daarvoor is een apart beoordelingsvoorstel nodig. Externe diensten hanteren hun eigen voorwaarden en privacybeleid. De appserver vraagt YouTube-metadata op; bij het laden van een YouTube-afbeelding kunnen je IP-adres en de openbare video-ID met YouTube/Google worden gedeeld.'),
                ('Agenda en meldingen', 'Controleer zelf afspraakdatums, tijdzones, annuleringen en polluitslagen. Export naar je telefoonagenda is een eenmalige kopie, geen doorlopende synchronisatie. Agendatoegang is optioneel en vereist toesteltoestemming. Meldingsinstellingen regelen badges in de app; pushmeldingen zijn nog niet beschikbaar.'),
                ('Ontwikkelbeperkingen en privacy', 'Dit is een onafgeronde ontwikkeldienst, zonder belofte van ononderbroken beschikbaarheid of betrouwbare back-ups. Account-, lidmaatschaps-, bericht-, afbeeldings-, reactie-, leesstatus- en agendagegevens worden verwerkt voor de bijbehorende functies. Definitieve aanbieder/contactgegevens, privacygrondslagen, bewaartermijnen, leeftijdsregels, meld-/moderatieprocedures en routes voor accountverwijdering moeten voor productie nog worden uitgewerkt en beoordeeld. Dit voorstel sluit dwingende wettelijke rechten niet uit.'),
                ('Wijzigingen en akkoord', 'We bewaren de versie, taal en het tijdstip van je expliciete akkoord. Een fotoafspraak uit een oudere appversie geldt niet als akkoord op deze voorwaarden. Relevante functie- of beleidswijzigingen vragen om aangepaste voorwaarden en waar nodig een nieuwe versie en hernieuwd akkoord. In plaats van akkoord te gaan kun je uitloggen.'),
            ],
        },
    },
}


TERMS['2026-12-21-draft-2'] = deepcopy(TERMS['2026-12-21-draft-1'])
TERMS['2026-12-21-draft-2']['en']['sections'].append((
    'Contact details, private notes and group questions',
    'Your name, email address and optional phone number are visible to current members of your groups, not to the public or former members. You can change or clear your phone number in your account. Private notes can contain basic text formatting and remain accessible only to their owner. Sharing a question with your group makes it visible there immediately, with your profile name and avatar. Sharing with all groups also shares it with your own group when available, but wider publication still requires review; only the question, language, step number and profile name are sent for that review.',
))
TERMS['2026-12-21-draft-2']['nl']['sections'].append((
    'Contactgegevens, privénotities en groepsvragen',
    'Je naam, e-mailadres en optionele telefoonnummer zijn zichtbaar voor huidige leden van je groepen, niet voor het publiek of oud-leden. Je kunt je telefoonnummer wijzigen of leegmaken bij je account. Privénotities kunnen eenvoudige tekstopmaak bevatten en blijven uitsluitend toegankelijk voor de eigenaar. Een vraag delen met je groep maakt haar daar direct zichtbaar, met je profielnaam en avatar. Delen met alle groepen deelt haar ook met je eigen groep als die beschikbaar is, maar bredere publicatie vereist nog steeds beoordeling; alleen de vraag, taal, het stapnummer en de profielnaam worden daarvoor doorgestuurd.',
))

TERMS['2026-12-21-draft-3'] = deepcopy(TERMS['2026-12-21-draft-2'])
TERMS['2026-12-21-draft-3']['en']['sections'].extend([
    ('Offline copies and synchronization',
     'Previously loaded permitted content can be read offline. Saved app copies are encrypted and separated by account and app server; login secrets use secure device storage, while web sign-in remains in memory. Offline changes are not queued. Reconnecting checks current access and erasure state before reusing saved copies. Signing out clears local account copies. Offline devices and screenshots cannot be erased remotely. KJV passages, YouTube preview metadata and administrator report snapshots are not saved by this offline cache. Device storage can be cleared by the operating system; saved copies are not a backup.'),
    ('Reporting and blocking',
     'Reporting explicitly shares only the selected contribution, including any attached photo, the reason and optional explanation with the app administrator, not the entire conversation. An administrator may resolve the report or permanently erase that contribution and its historical versions. Blocking stops new private messages and their notifications in both directions. Existing private history and shared group contributions remain visible and can still be reported.'),
    ('Account deletion, closed groups and recovery',
     'You can delete your account in the app or through the development account-deletion website, choosing erasure of app contributions or retention without your account name. Retained text and photos may still identify you. Your profile, contact details, private notes and login access are removed either way. A last leader must appoint a successor or explicitly close the affected groups; closure stops new participation and writing while permitted history remains read-only. Website submitter-name cleanup is retried separately; already approved website publications require a separate removal review. Erasure and revoked history grants take priority over archives and database recovery. Fictional development data have no automatic expiry; production retention rules and responsible contacts remain subject to review.'),
])
TERMS['2026-12-21-draft-3']['nl']['sections'].extend([
    ('Offline kopieën en synchronisatie',
     'Eerder geladen toegestane inhoud kan offline worden gelezen. Opgeslagen appkopieën zijn versleuteld en gescheiden per account en appserver; inloggeheimen staan in beveiligde toestelopslag, terwijl webinlog alleen in het geheugen blijft. Offline wijzigingen worden niet in een wachtrij gezet. Opnieuw verbinden controleert actuele toegang en verwijderstatus vóór hergebruik van opgeslagen kopieën. Uitloggen wist lokale accountkopieën. Offline apparaten en schermafbeeldingen kunnen niet op afstand worden gewist. KJV-teksten, YouTube-previewmetadata en beheerderskopieën van meldingen worden niet in deze offlinecache opgeslagen. Het besturingssysteem kan toestelopslag opruimen; opgeslagen kopieën zijn geen back-up.'),
    ('Melden en blokkeren',
     'Melden deelt na expliciete bevestiging uitsluitend de geselecteerde bijdrage, met eventuele bijbehorende foto, reden en optionele toelichting met de appbeheerder, niet het hele gesprek. Een beheerder kan de melding afhandelen of die bijdrage met historische versies definitief wissen. Blokkeren stopt nieuwe privéberichten en bijbehorende meldingen in beide richtingen. Bestaande privégeschiedenis en gedeelde groepsbijdragen blijven zichtbaar en kunnen nog worden gemeld.'),
    ('Accountverwijdering, gesloten groepen en herstel',
     'Je kunt je account verwijderen in de app of via de ontwikkelwebsite voor accountverwijdering, met wissen van appbijdragen of behouden zonder accountnaam. Behouden tekst en foto’s kunnen je nog herkenbaar maken. Je profiel, contactgegevens, privénotities en inlogtoegang worden in beide gevallen verwijderd. Een laatste leider moet een opvolger aanwijzen of de betreffende groepen expliciet sluiten; sluiten stopt nieuwe deelname en schrijven, terwijl toegestane historie alleen-lezen blijft. Het wissen van indienersnamen op de website wordt afzonderlijk opnieuw geprobeerd; al goedgekeurde websitepublicaties vereisen een aparte verwijderbeoordeling. Wissen en ingetrokken historietoekenningen gaan vóór archieven en databaseherstel. Fictieve ontwikkelgegevens verlopen niet automatisch; productiebewaartermijnen en verantwoordelijke contactpersonen moeten nog worden beoordeeld.'),
])

TERMS['2026-12-22-draft-4'] = deepcopy(TERMS['2026-12-21-draft-3'])
TERMS['2026-12-22-draft-4']['en']['sections'].append((
    'Group discovery, maps and media credits',
    'Discoverable group information includes the current member count, optional maximum group size and a city-level map location explicitly selected by a leader. Hidden groups are not shown on the public map. Never enter a private meeting address for city search. Only an explicitly submitted city and optional country are sent by the server to OpenStreetMap/Nominatim; search results are temporarily cached. Opening the map contacts OpenStreetMap for map tiles and jsDelivr for the Leaflet library, disclosing your IP address and general map area, not group membership or account details. No offline map downloads are provided. YouTube previews for permitted group media use only the public video identifier; group names, member details and chats are not sent to Google. An uploaded group preview image takes priority. An optional source creator/author is visible with group media and is included when you explicitly submit that resource for website review; it is not the submitting account name. These development services have usage limits and no availability guarantee.',
))
TERMS['2026-12-22-draft-4']['nl']['sections'].append((
    'Groepen ontdekken, kaarten en media-auteurs',
    'Vindbare groepsinformatie omvat het huidige ledenaantal, een optionele maximale groepsgrootte en een door een leider expliciet gekozen kaartlocatie op plaatsniveau. Verborgen groepen staan niet op de openbare kaart. Vul bij plaatszoeken nooit een privé-ontmoetingsadres in. Alleen een bewust opgegeven plaats en optioneel land worden door de server naar OpenStreetMap/Nominatim gestuurd; zoekresultaten worden tijdelijk gecachet. De kaart openen maakt verbinding met OpenStreetMap voor kaarttegels en jsDelivr voor de Leaflet-bibliotheek, waarbij je IP-adres en het globale kaartgebied worden gedeeld, niet je groepslidmaatschap of accountgegevens. Er zijn geen offline kaartdownloads. YouTube-voorbeelden bij toegestane groepsmedia gebruiken alleen de openbare video-ID; groepsnamen, ledengegevens en chats gaan niet naar Google. Een geüploade groepsafbeelding heeft voorrang. Een optionele maker/auteur van de bron is zichtbaar bij groepsmedia en gaat mee als je die bron expliciet indient voor website-review; dit is niet de naam van het indienende account. Deze ontwikkeldiensten hebben gebruikslimieten en geen beschikbaarheidsgarantie.',
))

TERMS['2026-12-22-draft-5'] = deepcopy(TERMS['2026-12-22-draft-4'])
TERMS['2026-12-22-draft-5']['en']['sections'].append((
    'Optional Spotify players and website cards',
    'Spotify links show a local branded card first. Only choosing to load a preview contacts Spotify through its official embedded player, sharing your IP address and the public media identifier. Spotify may process cookies or account state under its own terms and privacy policy. The app does not send its account details, group information or the entered group title to Spotify. Closing the preview removes the player. These players are not saved for offline use. Other website links show only the entered title and domain with a website icon; no page content, descriptions or images are fetched. Opening an external link contacts that website under its own policies.',
))
TERMS['2026-12-22-draft-5']['nl']['sections'].append((
    'Optionele Spotify-players en websitekaarten',
    'Spotify-links tonen eerst een lokale kaart met het Spotify-logo. Pas als je een voorbeeld laadt, maakt de officiële ingesloten player verbinding met Spotify en deelt hij je IP-adres en de openbare media-ID. Spotify kan cookies of accountstatus verwerken volgens zijn eigen voorwaarden en privacybeleid. De app stuurt geen eigen accountgegevens, groepsinformatie of ingevoerde groepstitel naar Spotify. Het voorbeeld sluiten verwijdert de player. Deze players worden niet offline opgeslagen. Andere websitelinks tonen alleen de ingevoerde titel en het domein met een website-icoon; pagina-inhoud, beschrijvingen en afbeeldingen worden niet opgehaald. Een externe link openen maakt verbinding met die website volgens haar eigen beleid.',
))

TERMS['2026-12-22-draft-6'] = deepcopy(TERMS['2026-12-22-draft-4'])
TERMS['2026-12-22-draft-6']['en']['sections'].append((
    'Spotify players, song alternatives and shared playlists',
    'After you explicitly accept these terms, supported Spotify links load the official player automatically when shown online; a song with both services loads it only in the selected Spotify tab. Loading is not automatic playback. This contacts Spotify and shares your IP address and the public media identifier. Spotify may process cookies or account state under its own terms and privacy policy. The app does not send its account details, group information or entered private titles to Spotify. YouTube and Spotify alternatives share the same app discussion. Your preferred music service is saved in your app account across devices; an unavailable service does not change that preference. The server searches Spotify using only public catalog song titles and artists, not private group media or chats. Only unambiguous matches are linked. The administrator separately authorizes one central Spotify account to create shared public step playlists with English names and descriptions; app users do not need to connect their Spotify accounts. Playlist membership and availability can differ by region and Spotify account. Existing playlist entries are not automatically removed. Player content and Spotify matching results are not saved in the app offline cache. Other website cards show only the entered title and domain; no page content, descriptions or images are fetched. Opening an external link contacts that website under its own policies.',
))
TERMS['2026-12-22-draft-6']['nl']['sections'].append((
    'Spotify-players, alternatieve uitvoeringen en gedeelde playlists',
    'Nadat je deze voorwaarden expliciet accepteert, laden ondersteunde Spotify-links online automatisch de officiële player zodra ze worden getoond; bij een nummer met beide diensten alleen in het geselecteerde Spotify-tabje. Laden betekent niet automatisch afspelen. Dit maakt verbinding met Spotify en deelt je IP-adres en de openbare media-ID. Spotify kan cookies of accountstatus verwerken volgens zijn eigen voorwaarden en privacybeleid. De app stuurt geen eigen accountgegevens, groepsinformatie of ingevoerde privétitels naar Spotify. YouTube- en Spotify-uitvoeringen delen hetzelfde gesprek in de app. Je voorkeursdienst wordt bij je appaccount opgeslagen voor al je toestellen; een niet-beschikbare dienst verandert die voorkeur niet. De server zoekt op Spotify uitsluitend met openbare catalogustitels en artiesten, niet met privégroepsmedia of chats. Alleen eenduidige overeenkomsten worden gekoppeld. De beheerder autoriseert afzonderlijk één centraal Spotify-account om gedeelde openbare stapplaylists met Engelse namen en beschrijvingen aan te maken; appgebruikers hoeven hun Spotify-account niet te koppelen. Playlistinhoud en beschikbaarheid kunnen per regio en Spotify-account verschillen. Bestaande playlistnummers worden niet automatisch verwijderd. Players en Spotify-koppelresultaten worden niet in de offlinecache van de app opgeslagen. Andere websitekaarten tonen alleen de ingevoerde titel en het domein; pagina-inhoud, beschrijvingen en afbeeldingen worden niet opgehaald. Een externe link openen maakt verbinding met die website volgens haar eigen beleid.',
))

TERMS['2026-12-23-draft-7'] = deepcopy(TERMS['2026-12-22-draft-6'])
TERMS['2026-12-23-draft-7']['en']['sections'][-1] = (
    'Spotify players, song and podcast alternatives and shared playlists',
    'After you explicitly accept these terms, supported Spotify links load the official player automatically when shown online; songs and podcasts with both services load it only when Spotify is selected. Loading is not automatic playback. This contacts Spotify and shares your IP address and the public media identifier. Spotify may process cookies or account state under its own terms and privacy policy. The app does not send its account details, group information or entered private titles to Spotify. YouTube and Spotify alternatives share the same app discussion and progress. One preferred playback service applies to songs and podcasts and is saved in your app account across devices; an unavailable service does not change that preference. Guests instead grant separate, revocable device permission and save their preference on that device. The server searches Spotify using only public catalog titles and artist or podcast credits, not private group media or chats. Matching checks titles and credits and selects the first playable qualifying result, not a guaranteed identical recording. An episode title may include the exact credited podcast name and an episode number after the catalog title. The administrator separately authorizes one central Spotify account to create shared public step playlists containing songs and podcast episodes with English names and descriptions; app users do not need to connect their Spotify accounts. Playlist membership and availability can differ by region and Spotify account. Existing playlist entries are not automatically removed. Player content and Spotify matching results are not saved in the app offline cache. Other website cards show only the entered title and domain; no page content, descriptions or images are fetched. Opening an external link contacts that website under its own policies.',
)
TERMS['2026-12-23-draft-7']['nl']['sections'][-1] = (
    'Spotify-players, alternatieven voor liederen en podcasts en gedeelde playlists',
    'Nadat je deze voorwaarden expliciet accepteert, laden ondersteunde Spotify-links online automatisch de officiële player zodra ze worden getoond; bij liederen en podcasts met beide diensten alleen als Spotify is geselecteerd. Laden betekent niet automatisch afspelen. Dit maakt verbinding met Spotify en deelt je IP-adres en de openbare media-ID. Spotify kan cookies of accountstatus verwerken volgens zijn eigen voorwaarden en privacybeleid. De app stuurt geen eigen accountgegevens, groepsinformatie of ingevoerde privétitels naar Spotify. YouTube- en Spotify-uitvoeringen delen hetzelfde gesprek en dezelfde voortgang in de app. Eén voorkeursdienst geldt voor liederen en podcasts en wordt bij je appaccount opgeslagen voor al je toestellen; een niet-beschikbare dienst verandert die voorkeur niet. Gasten geven afzonderlijke, intrekbare apparaattoestemming en bewaren hun voorkeur op dat apparaat. De server zoekt op Spotify uitsluitend met openbare catalogustitels en artiest- of podcastvermeldingen, niet met privégroepsmedia of chats. Het koppelen controleert titels en makers en kiest het eerste afspeelbare passende resultaat, zonder garantie op dezelfde opname. Een afleveringstitel mag na de catalogustitel de exact vermelde podcastnaam en een afleveringsnummer bevatten. De beheerder autoriseert afzonderlijk één centraal Spotify-account om gedeelde openbare stapplaylists met liederen en podcastafleveringen en Engelse namen en beschrijvingen aan te maken; appgebruikers hoeven hun Spotify-account niet te koppelen. Playlistinhoud en beschikbaarheid kunnen per regio en Spotify-account verschillen. Bestaande playlistitems worden niet automatisch verwijderd. Players en Spotify-koppelresultaten worden niet in de offlinecache van de app opgeslagen. Andere websitekaarten tonen alleen de ingevoerde titel en het domein; pagina-inhoud, beschrijvingen en afbeeldingen worden niet opgehaald. Een externe link openen maakt verbinding met die website volgens haar eigen beleid.',
)


TERMS['2026-12-23-draft-8'] = deepcopy(TERMS['2026-12-23-draft-7'])
for language, previous, replacement in (
    ('en', 'Existing playlist entries are not automatically removed.',
     'Older mixed-language playlists are left untouched. New playlists are separate per interface language: English includes English catalog media, Dutch includes Dutch and English catalog media. Each variant has its own authorized Spotify app connection. These new playlists are managed automatically: entries, including manual additions, are removed when they are outside the current catalog selection.'),
    ('nl', 'Bestaande playlistitems worden niet automatisch verwijderd.',
     'Oudere gemengde playlists blijven ongewijzigd. Nieuwe playlists zijn gescheiden per schermtaal: Engels bevat Engelse catalogusmedia, Nederlands bevat Nederlandse en Engelse catalogusmedia. Iedere variant heeft een eigen geautoriseerde Spotify-appkoppeling. Deze nieuwe playlists worden automatisch beheerd: items, ook handmatige toevoegingen, worden verwijderd als ze buiten de actuele catalogusselectie vallen.'),
):
    title, body = TERMS['2026-12-23-draft-8'][language]['sections'][-1]
    TERMS['2026-12-23-draft-8'][language]['sections'][-1] = (title, body.replace(previous, replacement))

TERMS['2026-12-23-draft-9'] = deepcopy(TERMS['2026-12-23-draft-8'])
for language, previous, replacement in (
    ('en', 'with English names and descriptions', 'with names and descriptions in the corresponding interface language'),
    ('nl', 'Engelse namen en beschrijvingen', 'namen en beschrijvingen in de bijbehorende schermtaal'),
):
    title, body = TERMS['2026-12-23-draft-9'][language]['sections'][-1]
    TERMS['2026-12-23-draft-9'][language]['sections'][-1] = (title, body.replace(previous, replacement))

TERMS[CURRENT_TERMS] = deepcopy(TERMS['2026-12-23-draft-9'])
for language, body in (
    ('en', 'This service is intended for adults aged 18 or over. New registrations must be confirmed within one hour. A cleanup task must be scheduled to remove expired registrations; removal can be delayed by a task failure. Older registrations without a deadline are not automatically removed. A simple verification question helps deter automated registrations but is not a guarantee against abuse.'),
    ('nl', 'Deze dienst is bedoeld voor volwassenen vanaf 18 jaar. Nieuwe registraties moeten binnen één uur worden bevestigd. Een opruimtaak moet worden ingepland om verlopen registraties te verwijderen; bij een storing kan verwijdering later plaatsvinden. Oudere registraties zonder deadline worden niet automatisch verwijderd. Een eenvoudige controlevraag helpt automatische registraties te beperken, maar voorkomt misbruik niet volledig.'),
):
    title, previous = TERMS[CURRENT_TERMS][language]['sections'][0]
    TERMS[CURRENT_TERMS][language]['sections'][0] = (title, f'{previous} {body}')
TERMS[CURRENT_TERMS]['en']['sections'][11] = (
    'Blocking',
    'Blocking stops new private messages and their notifications in both directions. Existing private history and shared group contributions remain visible. Reporting contributions through the app is not available. Earlier reports are retained and remain subject to account-erasure rules.',
)
TERMS[CURRENT_TERMS]['nl']['sections'][11] = (
    'Blokkeren',
    'Blokkeren stopt nieuwe privéberichten en bijbehorende meldingen in beide richtingen. Bestaande privégeschiedenis en gedeelde groepsbijdragen blijven zichtbaar. Bijdragen melden via de app is niet beschikbaar. Eerdere meldingen blijven bewaard en vallen onder de regels voor accountverwijdering.',
)
for language, previous, replacement in (
    ('en', 'Fictional development data have no automatic expiry;', 'Other fictional development data have no automatic expiry;'),
    ('nl', 'Fictieve ontwikkelgegevens verlopen niet automatisch;', 'Andere fictieve ontwikkelgegevens verlopen niet automatisch;'),
):
    title, body = TERMS[CURRENT_TERMS][language]['sections'][12]
    TERMS[CURRENT_TERMS][language]['sections'][12] = (title, body.replace(previous, replacement))

TERMS['2026-12-25-draft-11'] = deepcopy(TERMS[CURRENT_TERMS])
CURRENT_TERMS = '2026-12-25-draft-11'
for language, previous, replacement in (
    ('en', 'Other website cards show only the entered title and domain; no page content, descriptions or images are fetched.',
     'Other website cards show only the entered title and domain until you choose to load a supported TikTok player. Loading it connects to TikTok and shares your IP address and the video identifier under TikTok’s policies. The app does not send group information or entered private titles.'),
    ('nl', 'Andere websitekaarten tonen alleen de ingevoerde titel en het domein; pagina-inhoud, beschrijvingen en afbeeldingen worden niet opgehaald.',
     'Andere websitekaarten tonen alleen de ingevoerde titel en het domein totdat je een ondersteunde TikTok-player laadt. Dan maakt de app verbinding met TikTok en deelt je IP-adres en de video-ID volgens het beleid van TikTok. De app verstuurt geen groepsinformatie of ingevoerde privétitels.'),
):
    title, body = TERMS[CURRENT_TERMS][language]['sections'][-1]
    TERMS[CURRENT_TERMS][language]['sections'][-1] = (title, body.replace(previous, replacement))


TERMS['2026-12-26-draft-12'] = deepcopy(TERMS[CURRENT_TERMS])
CURRENT_TERMS = '2026-12-26-draft-12'
for language, previous, replacement, section in (
    ('en',
     'Other website cards show only the entered title and domain until you choose to load a supported TikTok player. Loading it connects to TikTok and shares your IP address and the video identifier under TikTok’s policies. The app does not send group information or entered private titles.',
     'Unsupported website cards show only the entered title and domain.',
     ('Automatic TikTok and Instagram players',
      'After you explicitly accept this version, supported TikTok and Instagram players load automatically when displayed online, without automatic playback. Guests instead give separate device permission. You can disable these players in External video settings. Loading contacts the provider and shares your IP address and video identifier; providers may use cookies under their own privacy policies (https://www.tiktok.com/legal/page/eea/privacy-policy/en and https://privacycenter.instagram.com/policy/). Instagram rendering uses Meta oEmbed with only the public Reel URL. Private group media require app authorization; group names, membership, chats, entered titles and app credentials are not sent to providers or the public website. Embed content is not persisted or included in the offline cache. Private, restricted or non-embeddable videos may be unavailable.')),
    ('nl',
     'Andere websitekaarten tonen alleen de ingevoerde titel en het domein totdat je een ondersteunde TikTok-player laadt. Dan maakt de app verbinding met TikTok en deelt je IP-adres en de video-ID volgens het beleid van TikTok. De app verstuurt geen groepsinformatie of ingevoerde privétitels.',
     'Niet-ondersteunde websitekaarten tonen alleen de ingevoerde titel en het domein.',
     ('Automatische TikTok- en Instagram-players',
      'Nadat je deze versie expliciet accepteert, laden ondersteunde TikTok- en Instagram-players online automatisch zodra ze worden getoond, zonder automatisch afspelen. Gasten geven afzonderlijke apparaattoestemming. Je kunt deze players uitschakelen bij Instellingen voor externe video’s. Laden maakt verbinding met de aanbieder en deelt je IP-adres en video-ID; aanbieders kunnen cookies gebruiken volgens hun eigen privacybeleid (https://www.tiktok.com/legal/page/eea/privacy-policy/en en https://privacycenter.instagram.com/policy/). Instagram-weergave gebruikt Meta oEmbed met uitsluitend de openbare Reel-URL. Privégroepsmedia vereisen appautorisatie; groepsnamen, lidmaatschap, chats, ingevoerde titels en app-inloggegevens worden niet naar aanbieders of de openbare website verstuurd. Embedinhoud wordt niet blijvend opgeslagen of in de offlinecache opgenomen. Privévideo’s, beperkte video’s of video’s waarvoor insluiten niet is toegestaan, kunnen niet beschikbaar zijn.')),
):
    title, body = TERMS[CURRENT_TERMS][language]['sections'][-1]
    TERMS[CURRENT_TERMS][language]['sections'][-1] = (title, body.replace(previous, replacement))
    TERMS[CURRENT_TERMS][language]['sections'].append(section)


TERMS['2026-12-26-draft-13'] = deepcopy(TERMS[CURRENT_TERMS])
CURRENT_TERMS = '2026-12-26-draft-13'
for language, previous, replacement, setting_before, setting_after in (
    ('en', 'Embed content is not persisted or included in the offline cache.',
     'Only validated HTML used to render the Instagram player is cached on the server for up to one hour. Other oEmbed metadata and failed responses are not cached. Embed content is not included in the offline cache. Meta oEmbed for public Reels requires no Meta secrets.',
     'in External video settings.', 'in your account settings.'),
    ('nl', 'Embedinhoud wordt niet blijvend opgeslagen of in de offlinecache opgenomen.',
     'Alleen gevalideerde HTML voor weergave van de Instagram-player wordt maximaal één uur op de server gecachet. Andere oEmbed-metadata en mislukte antwoorden worden niet gecachet. Embedinhoud wordt niet in de offlinecache opgenomen. Meta oEmbed voor openbare Reels vereist geen Meta-geheimen.',
     'bij Instellingen voor externe video’s.', 'bij je accountinstellingen.'),
):
    title, body = TERMS[CURRENT_TERMS][language]['sections'][-1]
    TERMS[CURRENT_TERMS][language]['sections'][-1] = (
        title, body.replace(previous, replacement).replace(setting_before, setting_after),
    )

TERMS['2026-12-27-draft-14'] = deepcopy(TERMS[CURRENT_TERMS])
CURRENT_TERMS = '2026-12-27-draft-14'
TERMS[CURRENT_TERMS]['en']['sections'][11] = (
    'Reporting and blocking',
    'After your explicit confirmation, reporting shares only the selected contribution, its attached photo if any, your reason and optional explanation with the app administrator, not the whole conversation. The administrator can dismiss the report or permanently erase that contribution and its historical versions. Reports are subject to account-erasure rules. Blocking stops new private messages and their notifications in both directions; existing private history and shared group contributions remain visible.',
)
TERMS[CURRENT_TERMS]['nl']['sections'][11] = (
    'Melden en blokkeren',
    'Na je expliciete bevestiging deelt melden uitsluitend de geselecteerde bijdrage, eventuele bijbehorende foto, je reden en optionele toelichting met de appbeheerder, niet het hele gesprek. De beheerder kan de melding afhandelen of die bijdrage met historische versies definitief wissen. Meldingen vallen onder de regels voor accountverwijdering. Blokkeren stopt nieuwe privéberichten en bijbehorende meldingen in beide richtingen; bestaande privégeschiedenis en gedeelde groepsbijdragen blijven zichtbaar.',
)
TERMS[CURRENT_TERMS]['en']['sections'].append((
    'Inactivity',
    'The app records the last time you used it while signed in and in the foreground. An inactivity warning is emailed after 22 calendar months. After at least two years of inactivity and at least two months after the warning, the administrator may review the account individually and decide whether to erase it; deletion is not automatic. Using the signed-in app again resets the inactivity period. The warning depends on the scheduled task and working email delivery.',
))
TERMS[CURRENT_TERMS]['nl']['sections'].append((
    'Inactiviteit',
    'De app registreert wanneer je haar voor het laatst ingelogd op de voorgrond gebruikte. Na 22 kalendermaanden wordt een waarschuwing per e-mail verstuurd. Na minstens twee jaar inactiviteit en minstens twee maanden na de waarschuwing kan de beheerder het account afzonderlijk beoordelen en beslissen of het wordt gewist; verwijdering gebeurt niet automatisch. Opnieuw ingelogd gebruik onderbreekt de inactiviteit. De waarschuwing is afhankelijk van de ingeplande taak en werkende e-mailbezorging.',
))

TERMS['2026-12-27-draft-15'] = deepcopy(TERMS[CURRENT_TERMS])
CURRENT_TERMS = '2026-12-27-draft-15'
TERMS[CURRENT_TERMS]['en']['sections'].append((
    'Personal export',
    'You can request a copy of your currently accessible conversations, personal notes and treated steps before deleting your account. Deleted messages are excluded. TXT contains no images; PDF includes accessible photos. The app server prepares the file without adding it to the offline cache. On a device, sharing uses a temporary file that the app attempts to remove afterwards and at the next start. Copies you save or share and recipients’ copies cannot be deleted remotely. Exports may contain other people’s information: keep them secure and respect their privacy. Very large exports or text unsupported by PDF may require TXT or help from the administrator.',
))
TERMS[CURRENT_TERMS]['nl']['sections'].append((
    'Persoonlijke export',
    'Je kunt vóór accountverwijdering een kopie aanvragen van je nu toegankelijke gesprekken, persoonlijke notities en behandelde stappen. Verwijderde berichten zijn uitgesloten. TXT bevat geen afbeeldingen; PDF bevat toegankelijke foto’s. De appserver maakt het bestand zonder het aan de offlinecache toe te voegen. Op een toestel gebruikt delen een tijdelijk bestand dat de app daarna en bij de volgende start probeert te verwijderen. Kopieën die je opslaat of deelt en kopieën van ontvangers kunnen niet op afstand worden gewist. Exports kunnen gegevens van anderen bevatten: bewaar ze veilig en respecteer hun privacy. Zeer grote exports of tekst die PDF niet ondersteunt kunnen TXT of hulp van de beheerder vereisen.',
))

TERMS['2026-12-27-draft-16'] = deepcopy(TERMS[CURRENT_TERMS])
CURRENT_TERMS = '2026-12-27-draft-16'
TERMS[CURRENT_TERMS]['en']['sections'].append((
    'Date poll comments',
    'Your optional comment on a date is visible with your answer to current group members. You can change or clear it while the poll is open. Your answers and comments in current groups are included in your personal export and removed when your account is deleted. Do not include sensitive information.',
))
TERMS[CURRENT_TERMS]['nl']['sections'].append((
    'Opmerkingen bij datumpolls',
    'Je optionele opmerking bij een datum is samen met je antwoord zichtbaar voor huidige groepsleden. Je kunt haar wijzigen of wissen zolang de poll openstaat. Je antwoorden en opmerkingen in huidige groepen staan in je persoonlijke export en worden verwijderd bij accountverwijdering. Vermeld geen gevoelige informatie.',
))

TERMS['2026-12-27-draft-17'] = deepcopy(TERMS[CURRENT_TERMS])
CURRENT_TERMS = '2026-12-27-draft-17'
title, body = TERMS[CURRENT_TERMS]['nl']['sections'][6]
TERMS[CURRENT_TERMS]['nl']['sections'][6] = (title, body.replace('polluitslagen', 'uitkomsten van datumprikkers'))
TERMS[CURRENT_TERMS]['nl']['sections'][-1] = (
    'Opmerkingen bij datumprikkers',
    'Je optionele opmerking bij een datum is samen met je antwoord zichtbaar voor huidige groepsleden. Je kunt haar wijzigen of wissen zolang de datumprikker openstaat. Je antwoorden en opmerkingen in huidige groepen staan in je persoonlijke export en worden verwijderd bij accountverwijdering. Vermeld geen gevoelige informatie.',
)

TERMS['2026-12-27-draft-18'] = deepcopy(TERMS[CURRENT_TERMS])
CURRENT_TERMS = '2026-12-27-draft-18'
TERMS[CURRENT_TERMS]['en']['sections'].append((
    'YouTube Shorts in group media',
    'Supported YouTube Shorts in accessible group media load an embedded YouTube player when displayed online, without automatic playback. Loading the player contacts YouTube/Google and shares your IP address and the public video identifier; the provider may process device information or cookies under its own policies. The app does not send group names, member details, chats, entered titles or app credentials. An uploaded group preview image takes priority. Player content is not included in the app offline cache. Private, restricted or non-embeddable videos may be unavailable.',
))
TERMS[CURRENT_TERMS]['nl']['sections'].append((
    'YouTube Shorts bij groepsmedia',
    'Ondersteunde YouTube Shorts bij toegankelijke groepsmedia laden online een ingesloten YouTube-player zodra ze worden getoond, zonder automatisch afspelen. De player maakt verbinding met YouTube/Google en deelt je IP-adres en de openbare video-ID; de aanbieder kan apparaatgegevens of cookies verwerken volgens zijn eigen beleid. De app verstuurt geen groepsnamen, ledengegevens, chats, ingevoerde titels of app-inloggegevens. Een geüploade groepsafbeelding heeft voorrang. Playerinhoud staat niet in de offlinecache van de app. Privévideo’s, beperkte video’s of video’s waarvoor insluiten niet is toegestaan, kunnen niet beschikbaar zijn.',
))

TERMS['2026-12-27-draft-19'] = deepcopy(TERMS[CURRENT_TERMS])
CURRENT_TERMS = '2026-12-27-draft-19'
for language, previous, replacement in (
    ('en', 'your IP address and the public video identifier;', 'your IP address, the public video identifier and the installed app identifier (or web origin);'),
    ('nl', 'je IP-adres en de openbare video-ID;', 'je IP-adres, de openbare video-ID en de identificatie van de geïnstalleerde app (of de weboorsprong);'),
):
    title, body = TERMS[CURRENT_TERMS][language]['sections'][-1]
    TERMS[CURRENT_TERMS][language]['sections'][-1] = (title, body.replace(previous, replacement))


def terms_language(request):
    return 'nl' if request.headers.get('Accept-Language', '').lower().startswith('nl') else 'en'


class AcceptedTerms(IsAuthenticated):
    message = 'Accept the current terms of use before using this feature.'
    code = 'terms_required'

    def has_permission(self, request, view):
        return super().has_permission(request, view) and TermsAcceptance.objects.filter(
            user=request.user, version=CURRENT_TERMS,
        ).exists()


class TermsConsentSerializer(serializers.Serializer):
    terms_version = serializers.ChoiceField(choices=[CURRENT_TERMS])
    terms_accepted = serializers.BooleanField()

    def validate_terms_accepted(self, value):
        if not value:
            raise serializers.ValidationError('Explicit acceptance is required.')
        return value


class TermsView(APIView):
    def get_permissions(self):
        return [IsAuthenticated()] if self.request.method == 'POST' else [AllowAny()]

    def get(self, request):
        document = TERMS[CURRENT_TERMS][terms_language(request)]
        response = Response({
            **document, 'version': CURRENT_TERMS,
            'sections': [{'title': title, 'body': body} for title, body in document['sections']],
            'links': [
                {'title': 'YouTube-voorwaarden' if terms_language(request) == 'nl' else 'YouTube Terms of Service', 'url': 'https://www.youtube.com/t/terms'},
                {'title': 'Google Privacybeleid' if terms_language(request) == 'nl' else 'Google Privacy Policy', 'url': 'https://policies.google.com/privacy'},
                {'title': 'Spotify-gebruiksvoorwaarden' if terms_language(request) == 'nl' else 'Spotify Terms of Use', 'url': 'https://www.spotify.com/legal/end-user-agreement/'},
                {'title': 'Spotify-privacybeleid' if terms_language(request) == 'nl' else 'Spotify Privacy Policy', 'url': 'https://www.spotify.com/legal/privacy-policy/'},
                {'title': 'OpenStreetMap (ODbL)', 'url': 'https://www.openstreetmap.org/copyright'},
                {'title': 'OpenStreetMap Privacy Policy', 'url': 'https://osmfoundation.org/wiki/Privacy_Policy'},
                {'title': 'Nominatim Usage Policy', 'url': 'https://operations.osmfoundation.org/policies/nominatim/'},
                {'title': 'OpenStreetMap Tile Usage Policy', 'url': 'https://operations.osmfoundation.org/policies/tiles/'},
                {'title': 'Leaflet (BSD-2-Clause)', 'url': 'https://github.com/Leaflet/Leaflet/blob/v1.9.4/LICENSE'},
            ],
            'accepted': request.user.is_authenticated and TermsAcceptance.objects.filter(
                user=request.user, version=CURRENT_TERMS,
            ).exists(),
        })
        response['Cache-Control'] = 'private, no-store'
        return response

    @transaction.atomic
    def post(self, request):
        serializer = TermsConsentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        TermsAcceptance.objects.get_or_create(user=request.user, version=CURRENT_TERMS,
            defaults={'language': terms_language(request)})
        return Response(status=204)
