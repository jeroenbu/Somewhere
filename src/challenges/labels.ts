import { language } from "../i18n/i18n.ts";

const labels = {
  title: ["Uitdaging maken", "Create a challenge", "Herausforderung erstellen", "Créer un défi"],
  intro: ["Kies één tot vijf plekken in speelvolgorde. Deel daarna de link.", "Choose one to five places in playing order, then share the link.", "Wähle ein bis fünf Orte in Spielreihenfolge und teile den Link.", "Choisissez un à cinq lieux dans l’ordre du jeu, puis partagez le lien."],
  search: ["Zoek een plaats of land", "Search for a place or country", "Ort oder Land suchen", "Rechercher un lieu ou un pays"],
  empty: ["Geen andere plekken gevonden.", "No other places found.", "Keine weiteren Orte gefunden.", "Aucun autre lieu trouvé."],
  remove: ["Verwijder", "Remove", "Entfernen", "Retirer"],
  link: ["Deellink", "Share link", "Link zum Teilen", "Lien à partager"],
  play: ["Speel zelf", "Play now", "Jetzt spielen", "Jouer"],
  enter: ["Uitdagingscode", "Challenge code", "Spielcode", "Code du défi"],
  start: ["Open uitdaging", "Open challenge", "Herausforderung öffnen", "Ouvrir le défi"],
  invalid: ["Ongeldige of verouderde code.", "Invalid or outdated code.", "Ungültiger oder veralteter Code.", "Code invalide ou obsolète."],
  compare: ["Resultaten vergelijken", "Compare results", "Ergebnisse vergleichen", "Comparer les résultats"],
  share: ["Bewaar of deel je resultaatcode. De kleinste totale afstand wint.", "Save or share your result code. The lowest total distance wins.", "Speichere oder teile deinen Ergebniscode. Die kleinste Gesamtentfernung gewinnt.", "Gardez ou partagez votre code de résultat. La plus petite distance totale gagne."],
  mine: ["Jouw resultaatcode", "Your result code", "Dein Ergebniscode", "Votre code de résultat"],
  other: ["Resultaatcode van de ander", "Other player’s result code", "Ergebniscode der anderen Person", "Code de résultat de l’autre joueur"],
  mismatch: ["Deze resultaten horen bij verschillende spellen.", "These results are for different games.", "Diese Ergebnisse gehören zu verschiedenen Spielen.", "Ces résultats proviennent de parties différentes."],
  you: ["Jij", "You", "Du", "Vous"],
  them: ["Ander", "Other player", "Gegenüber", "Adversaire"],
  total: ["Totaal", "Total", "Gesamt", "Total"],
  win: ["Je wint!", "You win!", "Du gewinnst!", "Vous gagnez !"],
  lose: ["De ander wint.", "The other player wins.", "Die andere Person gewinnt.", "L’autre joueur gagne."],
  tie: ["Gelijkspel.", "Draw.", "Unentschieden.", "Égalité."],
  copy: ["Kopieer", "Copy", "Kopieren", "Copier"],
  copied: ["Gekopieerd", "Copied", "Kopiert", "Copié"],
  manual: ["Kopieer handmatig", "Copy manually", "Manuell kopieren", "Copier manuellement"],
};

export function label(key: keyof typeof labels) {
  return labels[key][["nl", "en", "de", "fr"].indexOf(language)];
}
