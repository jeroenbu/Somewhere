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
  exact: ["Kies nu de exacte plek", "Now pin the exact spot", "Jetzt den genauen Ort markieren", "Indiquez le lieu exact"],
  next: ["Verder", "Next", "Weiter", "Suivant"],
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
export function label(key: Label) {
  return labels[key][{ nl: 0, en: 1, de: 2, fr: 3 }[language]];
}
