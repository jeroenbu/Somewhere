export { prepareAtlas } from "./detail.ts";
import { loadRounds } from "./history.ts";
import { journalPanel } from "./journal-panel.ts";
import { mapPanel } from "./map-panel.ts";
import { quizPanel } from "./quiz-panel.ts";
import "./learning.css";

export type Tab = "map" | "journal" | "quiz";

// Fills `host` with one of the learning views, built from the rounds saved right now.
// `focus` selects a country (map) or a place key (journal).
export function openLearning(host: HTMLElement, tab: Tab, focus?: string): void {
  const rounds = loadRounds();
  host.classList.add("learn");
  if (tab === "map") mapPanel(host, rounds, focus);
  else if (tab === "journal") journalPanel(host, rounds, focus);
  else quizPanel(host, rounds);
}
