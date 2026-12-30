// Texts for the learning views. The Dutch source is the key, followed by English, German and French.
// Texts the shared dictionaries already hold (such as "Land" and "Rondes") are looked up there instead.
export const learningStrings: Record<string, [string, string, string]> = {
  // Tabs and atlas integration
  "Landenkaart": ["Country map", "Länderkarte", "Carte des pays"],
  "Dagboek": ["Journal", "Tagebuch", "Journal"],
  "Quiz": ["Quiz", "Quiz", "Quiz"],
  "Open in dagboek": ["Open in journal", "Im Tagebuch öffnen", "Ouvrir dans le journal"],
  "Dit onderdeel kon niet laden. Probeer het opnieuw.": ["This section could not load. Try again.", "Dieser Bereich konnte nicht geladen werden. Versuche es erneut.", "Cette section n’a pas pu se charger. Réessaie."],

  // Map
  "Elke kleur laat zien hoe je in dat land scoorde. Kies een land voor de details en aanwijzingen. Alleen individuele Street View-rondes tellen mee. Alle scores staan hier op de schaal van de wereldkaart, ook van een kleinere kaart.": [
    "Each colour shows how you scored in that country. Choose a country for details and clues. Only individual Street View rounds count. All scores here use the scale of the World map, even those from a smaller map.",
    "Jede Farbe zeigt, wie du in diesem Land abgeschnitten hast. Wähle ein Land für Details und Hinweise. Nur einzelne Street-View-Runden zählen. Alle Punkte gelten hier im Maßstab der Weltkarte, auch die von einer kleineren Karte.",
    "Chaque couleur montre ton résultat dans ce pays. Choisis un pays pour voir les détails et les indices. Seules les manches individuelles Street View comptent. Tous les scores suivent ici l’échelle de la carte du monde, même ceux d’une carte plus petite."],
  "Speel Street View-rondes en deze kaart kleurt in per land. Je kunt nu al een land kiezen om de aanwijzingen te lezen.": [
    "Play Street View rounds and this map fills in per country. You can already choose a country to read its clues.",
    "Spiele Street-View-Runden, und diese Karte füllt sich Land für Land. Du kannst schon jetzt ein Land wählen und seine Hinweise lesen.",
    "Joue des manches Street View et cette carte se colorera pays par pays. Tu peux déjà choisir un pays pour lire ses indices."],
  "Kleur op basis van": ["Colour by", "Farbe nach", "Couleur selon"],
  "Gemiddelde score": ["Average score", "Durchschnittliche Punktzahl", "Score moyen"],
  "Pin in het juiste land": ["Pin in the right country", "Pin im richtigen Land", "Repère dans le bon pays"],
  "Kies een land": ["Choose a country", "Land wählen", "Choisir un pays"],
  "Wereldkaart gekleurd naar je prestaties per land": [
    "World map coloured by your results per country", "Weltkarte, nach deinen Ergebnissen je Land eingefärbt", "Carte du monde colorée selon tes résultats par pays"],
  "Lagere score": ["Lower score", "Niedrigere Punktzahl", "Score plus bas"],
  "Hogere score": ["Higher score", "Höhere Punktzahl", "Score plus élevé"],
  "Zelden juist": ["Rarely right", "Selten richtig", "Rarement juste"],
  "Vaak juist": ["Often right", "Oft richtig", "Souvent juste"],
  "Nog niet gespeeld": ["Not played yet", "Noch nicht gespielt", "Pas encore joué"],
  "Lichter: minder dan 3 rondes": ["Paler: fewer than 3 rounds", "Blasser: weniger als 3 Runden", "Plus pâle : moins de 3 manches"],
  "{points} punten": ["{points} points", "{points} Punkte", "{points} points"],
  "{share}% juiste land": ["{share}% right country", "{share} % richtiges Land", "{share} % bon pays"],
  "weinig rondes": ["few rounds", "wenige Runden", "peu de manches"],
  "Je landen, zwakste eerst": ["Your countries, weakest first", "Deine Länder, die schwächsten zuerst", "Tes pays, les plus faibles d’abord"],
  "Nog geen rondes om te tonen.": ["No rounds to show yet.", "Noch keine Runden zum Anzeigen.", "Aucune manche à afficher pour l’instant."],
  "Vaak door elkaar gehaald": ["Often mixed up", "Oft verwechselt", "Souvent confondus"],
  "Nog geen land dat je herhaaldelijk met een ander verwisselde. Dit verschijnt na minstens twee keer.": [
    "No country you have repeatedly mixed up with another yet. This appears after at least two times.",
    "Noch kein Land, das du wiederholt mit einem anderen verwechselt hast. Das erscheint nach mindestens zwei Malen.",
    "Aucun pays que tu as confondu plusieurs fois avec un autre. Cela apparaît après au moins deux fois."],
  "{n}× pin in {guess} bij een plek in {actual}": [
    "{n}× pin in {guess} for a place in {actual}", "{n}× Pin in {guess} bei einem Ort in {actual}", "{n}× repère en {guess} pour un lieu en {actual}"],
  "Kies een land op de kaart, in de lijst of in het keuzemenu.": [
    "Choose a country on the map, in the list or in the menu.", "Wähle ein Land auf der Karte, in der Liste oder im Menü.", "Choisis un pays sur la carte, dans la liste ou dans le menu."],
  "Waar let je op?": ["What to look for", "Worauf du achten kannst", "À quoi faire attention"],
  "Vaak verward met": ["Often confused with", "Oft verwechselt mit", "Souvent confondu avec"],
  "Waar herken je {country}?": ["How to recognise {country}", "Woran du {country} erkennst", "Comment reconnaître {country}"],
  "Je verwisselt dit land vaker met {other} ({n}×).": [
    "You often mix this country up with {other} ({n}×).", "Du verwechselst dieses Land öfter mit {other} ({n}×).", "Tu confonds souvent ce pays avec {other} ({n}×)."],
  "Vergelijk met {other}": ["Compare with {other}", "Mit {other} vergleichen", "Comparer avec {other}"],

  // Statistics
  "Nog geen rondes in dit land.": ["No rounds in this country yet.", "Noch keine Runden in diesem Land.", "Pas encore de manche dans ce pays."],
  "gemiddeld {points} punten": ["average {points} points", "durchschnittlich {points} Punkte", "moyenne de {points} points"],
  "gemiddeld {km} km ernaast": ["average {km} km off", "durchschnittlich {km} km daneben", "en moyenne à {km} km"],
  "In {share}% van je rondes stond je pin in het juiste land.": [
    "In {share}% of your rounds your pin was in the right country.", "In {share} % deiner Runden lag dein Pin im richtigen Land.", "Dans {share} % de tes manches, ton repère était dans le bon pays."],
  "Dit zijn weinig rondes. Lees het als een eerste indruk, niet als een oordeel.": [
    "These are few rounds. Read it as a first impression, not a verdict.", "Das sind wenige Runden. Sieh es als ersten Eindruck, nicht als Urteil.", "Ce sont peu de manches. Prends cela comme une première impression, pas comme un jugement."],

  // Clues
  "Rijrichting": ["Driving side", "Fahrtrichtung", "Sens de circulation"],
  "Talen op borden": ["Languages on signs", "Sprachen auf Schildern", "Langues sur les panneaux"],
  "Letters op borden": ["Letters on signs", "Buchstaben auf Schildern", "Lettres sur les panneaux"],
  "Schrift op borden": ["Script on signs", "Schrift auf Schildern", "Écriture sur les panneaux"],
  "Middagzon, buiten de tropen": ["Midday sun, outside the tropics", "Mittagssonne, außerhalb der Tropen", "Soleil de midi, hors des tropiques"],
  "Links verkeer": ["Drives on the left", "Linksverkehr", "Circulation à gauche"],
  "Rechts verkeer": ["Drives on the right", "Rechtsverkehr", "Circulation à droite"],
  "Meestal in het noorden": ["Usually in the north", "Meist im Norden", "Généralement au nord"],
  "Meestal in het zuiden": ["Usually in the south", "Meist im Süden", "Généralement au sud"],
  "Voor dit land hebben we nog geen aanwijzingen.": ["We have no clues for this country yet.", "Für dieses Land haben wir noch keine Hinweise.", "Nous n’avons pas encore d’indices pour ce pays."],
  "Zie dit als richtlijn. Eén aanwijzing bewijst nog geen land, en er zijn regionale uitzonderingen.": [
    "Treat this as a guideline. One clue does not prove a country, and regional exceptions exist.",
    "Verstehe das als Richtlinie. Ein Hinweis beweist noch kein Land, und es gibt regionale Ausnahmen.",
    "Prends cela comme une indication. Un seul indice ne prouve pas un pays et il existe des exceptions régionales."],
  "Gele middenlijnen komen veel voor, maar andere landen gebruiken ze ook.": [
    "Yellow centre lines are common, but other countries use them too.", "Gelbe Mittellinien sind verbreitet, aber auch andere Länder nutzen sie.", "Les lignes centrales jaunes sont courantes, mais d’autres pays en utilisent aussi."],
  "Borden tonen vaak Iers en Engels naast elkaar.": [
    "Signs often show Irish and English side by side.", "Schilder zeigen oft Irisch und Englisch nebeneinander.", "Les panneaux montrent souvent l’irlandais et l’anglais côte à côte."],
  "In Wales en delen van Schotland staat op borden soms ook Welsh of Gaelisch.": [
    "In Wales and parts of Scotland, signs sometimes also show Welsh or Gaelic.", "In Wales und Teilen Schottlands stehen auf Schildern manchmal auch Walisisch oder Gälisch.", "Au pays de Galles et dans certaines régions d’Écosse, les panneaux montrent parfois aussi le gallois ou le gaélique."],
  "In Friesland staan plaatsnamen vaak ook in het Fries.": [
    "In Friesland, place names often also appear in Frisian.", "In Friesland stehen Ortsnamen oft auch auf Friesisch.", "En Frise, les noms de lieux figurent souvent aussi en frison."],
  "De taal van borden hangt af van het gewest: Nederlands in Vlaanderen, Frans in Wallonië, een klein Duitstalig gebied in het oosten en beide in Brussel.": [
    "The language of signs depends on the region: Dutch in Flanders, French in Wallonia, a small German-speaking area in the east and both in Brussels.",
    "Die Sprache der Schilder hängt von der Region ab: Niederländisch in Flandern, Französisch in Wallonien, ein kleines deutschsprachiges Gebiet im Osten und beides in Brüssel.",
    "La langue des panneaux dépend de la région : néerlandais en Flandre, français en Wallonie, une petite zone germanophone à l’est et les deux à Bruxelles."],
  "De taal van borden hangt af van het kanton: Duits, Frans, Italiaans of in een klein gebied Reto-Romaans.": [
    "The language of signs depends on the canton: German, French, Italian or, in a small area, Romansh.",
    "Die Sprache der Schilder hängt vom Kanton ab: Deutsch, Französisch, Italienisch oder in einem kleinen Gebiet Rätoromanisch.",
    "La langue des panneaux dépend du canton : allemand, français, italien ou, dans une petite zone, romanche."],
  "In sommige regio's staan ook Catalaanse, Baskische of Galicische plaatsnamen op borden.": [
    "In some regions, signs also show Catalan, Basque or Galician place names.", "In manchen Regionen stehen auf Schildern auch katalanische, baskische oder galicische Ortsnamen.", "Dans certaines régions, les panneaux montrent aussi des noms de lieux en catalan, en basque ou en galicien."],
  "Aan de kust en in Zweedstalige streken staan borden vaak in het Fins en het Zweeds.": [
    "On the coast and in Swedish-speaking areas, signs are often in Finnish and Swedish.", "An der Küste und in schwedischsprachigen Gebieten stehen Schilder oft auf Finnisch und Schwedisch.", "Sur la côte et dans les zones suédophones, les panneaux sont souvent en finnois et en suédois."],
  "In Québec staan borden in het Frans.": ["In Québec, signs are in French.", "In Québec sind die Schilder auf Französisch.", "Au Québec, les panneaux sont en français."],
  "Borden combineren vaak Engels met Hindi of het schrift van de deelstaat.": [
    "Signs often combine English with Hindi or the script of the state.", "Schilder kombinieren oft Englisch mit Hindi oder der Schrift des Bundesstaats.", "Les panneaux associent souvent l’anglais au hindi ou à l’écriture de l’État."],
  "Op borden komen zowel Cyrillisch als Latijns schrift voor.": [
    "Both Cyrillic and Latin script appear on signs.", "Auf Schildern kommen sowohl kyrillische als auch lateinische Schrift vor.", "Les caractères cyrilliques et latins figurent sur les panneaux."],

  // Comparison
  "Voor dit paar hebben we nog niet genoeg aanwijzingen om te vergelijken.": [
    "We do not have enough clues for this pair to compare yet.", "Für dieses Paar haben wir noch nicht genug Hinweise zum Vergleichen.", "Nous n’avons pas encore assez d’indices pour comparer cette paire."],
  "Verschilt": ["Differs", "Unterscheidet sich", "Diffère"],
  "Gelijk": ["Same", "Gleich", "Identique"],
  "Let eerst op: {clues}.": ["Look first at: {clues}.", "Achte zuerst auf: {clues}.", "Regarde d’abord : {clues}."],
  "Op deze aanwijzingen verschillen ze niet. Kijk naar het landschap en andere details.": [
    "They do not differ on these clues. Look at the landscape and other details.", "Bei diesen Hinweisen unterscheiden sie sich nicht. Achte auf die Landschaft und andere Details.", "Ces indices ne les distinguent pas. Observe le paysage et d’autres détails."],

  // Journal
  "Toon plekken": ["Show places", "Orte anzeigen", "Afficher les lieux"],
  "Alle plekken": ["All places", "Alle Orte", "Tous les lieux"],
  "Om terug te keren": ["To revisit", "Zum Wiederbesuchen", "À revisiter"],
  "Met notitie": ["With a note", "Mit Notiz", "Avec une note"],
  "Terugkeren": ["Revisit", "Wiederbesuchen", "Revisiter"],
  "Notitie": ["Note", "Notiz", "Note"],
  "Vorige keer ver ernaast": ["Far off last time", "Letztes Mal weit daneben", "Loin la dernière fois"],
  "Alleen een notitie": ["Note only", "Nur eine Notiz", "Note seule"],
  "1 bezoek": ["1 visit", "1 Besuch", "1 visite"],
  "{n} bezoeken": ["{n} visits", "{n} Besuche", "{n} visites"],
  "Geen plekken in deze selectie.": ["No places in this selection.", "Keine Orte in dieser Auswahl.", "Aucun lieu dans cette sélection."],
  "Je dagboek vult zich na je eerste Street View-ronde. Je kunt per plek een notitie bewaren.": [
    "Your journal fills up after your first Street View round. You can keep a note for each place.",
    "Dein Tagebuch füllt sich nach deiner ersten Street-View-Runde. Du kannst zu jedem Ort eine Notiz speichern.",
    "Ton journal se remplit après ta première manche Street View. Tu peux garder une note pour chaque lieu."],
  "Bewaar per plek wat je wilt onthouden en markeer plekken om opnieuw te bezoeken. Je notities blijven op dit apparaat, ook als je rondes wist.": [
    "Keep what you want to remember for each place and mark places to revisit. Your notes stay on this device, even if you delete rounds.",
    "Speichere zu jedem Ort, was du dir merken willst, und markiere Orte zum Wiederbesuchen. Deine Notizen bleiben auf diesem Gerät, auch wenn du Runden löschst.",
    "Garde pour chaque lieu ce que tu veux retenir et marque les lieux à revisiter. Tes notes restent sur cet appareil, même si tu supprimes des manches."],
  "Kies een plek om je notitie te lezen of te schrijven.": [
    "Choose a place to read or write your note.", "Wähle einen Ort, um deine Notiz zu lesen oder zu schreiben.", "Choisis un lieu pour lire ou écrire ta note."],
  "Mijn notitie": ["My note", "Meine Notiz", "Ma note"],
  "Wordt bewaard op dit apparaat. Maximaal {n} tekens.": [
    "Saved on this device. Up to {n} characters.", "Wird auf diesem Gerät gespeichert. Höchstens {n} Zeichen.", "Enregistré sur cet appareil. {n} caractères au maximum."],
  "Bewaard op dit apparaat.": ["Saved on this device.", "Auf diesem Gerät gespeichert.", "Enregistré sur cet appareil."],
  "Niet bewaard. Controleer je browseropslag.": ["Not saved. Check your browser storage.", "Nicht gespeichert. Prüfe den Browserspeicher.", "Non enregistré. Vérifie le stockage de ton navigateur."],
  "Hier wil ik terugkomen": ["I want to come back here", "Hierher möchte ich zurückkehren", "Je veux revenir ici"],
  "van {from} tot {to}": ["from {from} to {to}", "von {from} bis {to}", "du {from} au {to}"],
  "Beste: {best} km ernaast · laatste: {latest} km ernaast": [
    "Best: {best} km off · latest: {latest} km off", "Beste: {best} km daneben · letzte: {latest} km daneben", "Meilleure : à {best} km · dernière : à {latest} km"],
  "Je pin lag de laatste keer {km} km dichter bij dan de eerste keer.": [
    "Your pin was {km} km closer last time than the first time.", "Dein Pin lag beim letzten Mal {km} km näher als beim ersten Mal.", "La dernière fois, ton repère était {km} km plus proche que la première fois."],
  "Je pin lag de laatste keer {km} km verder weg dan de eerste keer.": [
    "Your pin was {km} km further away last time than the first time.", "Dein Pin lag beim letzten Mal {km} km weiter weg als beim ersten Mal.", "La dernière fois, ton repère était {km} km plus loin que la première fois."],
  "Vorige keer zat je {km} km ernaast ({points} punten). Dit is een mooie plek om terug te komen.": [
    "Last time you were {km} km off ({points} points). This is a good place to come back to.",
    "Letztes Mal lagst du {km} km daneben ({points} Punkte). Hierher lohnt es sich zurückzukehren.",
    "La dernière fois, tu étais à {km} km ({points} points). C’est un bon lieu où revenir."],
  "Bezoeken": ["Visits", "Besuche", "Visites"],
  "Datum": ["Date", "Datum", "Date"],
  "Afstand": ["Distance", "Entfernung", "Distance"],
  "Hints": ["Hints", "Hinweise", "Indices"],
  "Wat je zag": ["What you noticed", "Was dir aufgefallen ist", "Ce que tu as remarqué"],
  "Je rondes voor deze plek zijn gewist. Je notitie is bewaard.": [
    "Your rounds for this place were deleted. Your note was kept.", "Deine Runden für diesen Ort wurden gelöscht. Deine Notiz blieb erhalten.", "Tes manches pour ce lieu ont été supprimées. Ta note a été conservée."],
  "Aanwijzingen voor {country}": ["Clues for {country}", "Hinweise für {country}", "Indices pour {country}"],
  "Wis alle dagboeknotities": ["Delete all journal notes", "Alle Tagebuchnotizen löschen", "Supprimer toutes les notes du journal"],
  "Alle notities en terugkeermarkeringen uit je dagboek definitief wissen? Je rondes blijven bewaard.": [
    "Permanently delete all notes and revisit marks from your journal? Your rounds stay.",
    "Alle Notizen und Wiederbesuchsmarkierungen aus deinem Tagebuch endgültig löschen? Deine Runden bleiben erhalten.",
    "Supprimer définitivement toutes les notes et marques de retour de ton journal ? Tes manches sont conservées."],
  "Niet gewist. Controleer je browseropslag.": ["Not deleted. Check your browser storage.", "Nicht gelöscht. Prüfe den Browserspeicher.", "Non supprimé. Vérifie le stockage de ton navigateur."],

  // Quiz
  "Herken landen aan hun vorm, ligging of aanwijzingen op straat. Landen die je vaker mist, komen vaker terug. Je resultaten blijven op dit apparaat.": [
    "Recognise countries by shape, location or clues on the street. Countries you miss more often come back more often. Your results stay on this device.",
    "Erkenne Länder an Form, Lage oder Hinweisen auf der Straße. Länder, die du öfter verfehlst, kommen öfter wieder. Deine Ergebnisse bleiben auf diesem Gerät.",
    "Reconnais les pays à leur forme, à leur position ou aux indices dans la rue. Les pays que tu rates le plus souvent reviennent plus souvent. Tes résultats restent sur cet appareil."],
  "Bij welk land passen deze aanwijzingen?": ["Which country matches these clues?", "Zu welchem Land passen diese Hinweise?", "À quel pays correspondent ces indices ?"],
  "De quiz kan niet starten zonder landenkaart.": ["The quiz cannot start without the country map.", "Das Quiz kann ohne Länderkarte nicht starten.", "Le quiz ne peut pas démarrer sans la carte des pays."],
  "Welk land is dit?": ["Which country is this?", "Welches Land ist das?", "De quel pays s’agit-il ?"],
  "Welk land heeft deze omtrek?": ["Which country has this outline?", "Welches Land hat diesen Umriss?", "Quel pays a ce contour ?"],
  "Welk land is gemarkeerd?": ["Which country is highlighted?", "Welches Land ist markiert?", "Quel pays est mis en évidence ?"],
  "Omtrek van een land": ["Outline of a country", "Umriss eines Landes", "Contour d’un pays"],
  "Kaart met één gemarkeerd land": ["Map with one highlighted country", "Karte mit einem markierten Land", "Carte avec un pays mis en évidence"],
  "Antwoorden": ["Answers", "Antworten", "Réponses"],
  "Goed! Dat is {country}.": ["Correct! That is {country}.", "Richtig! Das ist {country}.", "Bravo ! C’est {country}."],
  "Het was {country}, niet {guess}.": ["It was {country}, not {guess}.", "Es war {country}, nicht {guess}.", "C’était {country}, pas {guess}."],
  "Resultaat niet bewaard. Controleer je browseropslag.": [
    "Result not saved. Check your browser storage.", "Ergebnis nicht gespeichert. Prüfe den Browserspeicher.", "Résultat non enregistré. Vérifie le stockage de ton navigateur."],
  "Volgende vraag": ["Next question", "Nächste Frage", "Question suivante"],
  "Deze sessie: {right} van {asked} goed": ["This session: {right} of {asked} right", "Diese Sitzung: {right} von {asked} richtig", "Cette session : {right} sur {asked} justes"],
  "Wis quizresultaten": ["Delete quiz results", "Quizergebnisse löschen", "Supprimer les résultats du quiz"],
  "Alle quizresultaten op dit apparaat wissen? Je rondes en notities blijven bewaard.": [
    "Delete all quiz results on this device? Your rounds and notes stay.", "Alle Quizergebnisse auf diesem Gerät löschen? Deine Runden und Notizen bleiben erhalten.", "Supprimer tous les résultats du quiz sur cet appareil ? Tes manches et notes sont conservées."],
};
