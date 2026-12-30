import { language } from "../i18n/i18n.ts";

const labels = {
  mode: ["Spelvorm", "Game mode", "Spielmodus", "Mode de jeu"],
  classic: ["Eén gok", "One guess", "Ein Versuch", "Un essai"],
  temperature: ["Warmer of kouder", "Warmer or colder", "Wärmer oder kälter", "Plus chaud ou plus froid"],
  zoom: ["Inzoomen", "Zoom challenge", "Zoomspiel", "Défi zoom"],
  timer: ["Tijd per ronde", "Time per round", "Zeit pro Runde", "Temps par manche"],
  budget: ["Afstandsbudget per spel", "Distance budget per game", "Distanzbudget pro Spiel", "Budget de distance par partie"],
  off: ["Uit", "Off", "Aus", "Désactivé"],
  apply: ["Begin", "Start", "Starten", "Commencer"],
  first: ["De laatste gok telt", "The last guess counts", "Der letzte Tipp zählt", "Seul le dernier essai compte"],
  warmer: ["Warmer", "Warmer", "Wärmer", "Plus chaud"],
  colder: ["Kouder", "Colder", "Kälter", "Plus froid"],
  equal: ["Even ver", "Same distance", "Gleiche Entfernung", "Même distance"],
  continent: ["Werelddeel", "Continent", "Kontinent", "Continent"],
  country: ["Land", "Country", "Land", "Pays"],
  region: ["Regio of provincie", "Region or province", "Region oder Provinz", "Région ou province"],
  province: ["Provincie", "Province", "Provinz", "Province"],
  department: ["Departement", "Department", "Departement", "Département"],
  confirm: ["Bevestig {place}", "Confirm {place}", "{place} bestätigen", "Confirmer : {place}"],
  wrong: ["Helaas, niet {place}", "Sorry, not {place}", "Leider nicht {place}", "Dommage, pas {place}"],
  pinContinent: ["Zet je speld in het juiste werelddeel", "Place your pin on the right continent", "Setze die Markierung auf den richtigen Kontinent", "Place ton repère sur le bon continent"],
  pinCountry: ["Zet je speld in het juiste land", "Place your pin in the right country", "Setze die Markierung in das richtige Land", "Place ton repère dans le bon pays"],
  pinRegion: ["Zet je speld in de juiste streek", "Place your pin in the right region", "Setze die Markierung in die richtige Region", "Place ton repère dans la bonne région"],
  pinWithin: ["Zet je speld in {place}", "Place your pin in {place}", "Setze die Markierung in {place}", "Place ton repère ici : {place}"],
  exact: ["Kies nu de exacte plek", "Now pin the exact spot", "Jetzt den genauen Ort markieren", "Indiquez le lieu exact"],
  loading: ["Landen laden…", "Loading countries…", "Länder werden geladen…", "Chargement des pays…"],
  right: ["Goed!", "Correct!", "Richtig!", "Exact !"],
  remaining: ["Over", "Remaining", "Übrig", "Restant"],
  over: ["Boven budget", "Over budget", "Über Budget", "Budget dépassé"],
  failed: ["Afstandsbudget niet gehaald", "Distance budget failed", "Distanzbudget verfehlt", "Budget de distance non respecté"],
  missed: ["Geen gok", "No guess", "Kein Tipp", "Aucune réponse"],
  expired: ["Tijd om", "Time up", "Zeit abgelaufen", "Temps écoulé"],
  summary: ["Speloverzicht", "Game summary", "Spielübersicht", "Bilan de la partie"],
  points: ["punten", "points", "Punkte", "points"],
  attempts: ["Gok", "Guess", "Versuch", "Essai"],
};
export type Label = keyof typeof labels;
export function label(key: Label, place = "") {
  return labels[key][{ nl: 0, en: 1, de: 2, fr: 3 }[language]].replace("{place}", place);
}
