import { localize, t } from "./i18n/i18n.ts";
import "./menu-guide.css";

const guides: Record<string, string[]> = {
  instellingen: [
    "Instellingen", "Kies je spelvoorkeuren. Bewaar een kopie van je gegevens of zet die terug.",
  ],
  uitdaging: [
    "Uitdagingen", "Kies plekken voor je vrienden of speel met een code. Vergelijk achteraf jullie afstanden.",
  ],
  intro: [
    "Zo speel je",
    "Kijk rond en let op details zoals verkeersborden, huizen en het landschap.",
    "Wijs je startplek aan op de kaart en bevestig je gok. Je ziet meteen hoe ver je ernaast zat.",
  ],
  waar: [
    "Waar ben ik?",
    "Kies een kaart, het niveau en het aantal rondes. Bepaal of je wilt rondlopen, alleen rondkijken of met één blik wilt raden.",
    "Zet je speld op de startplek. Vraag gerust een hint. Elke stap kost één punt, terugkeren met de terugknop is gratis.",
  ],
  reeks: [
    "Landenreeks",
    "Klik op het land op de kaart en bevestig je keuze. Je kunt ook de lijst gebruiken.",
    "Elk goed antwoord verlengt je reeks. Eén fout beëindigt het spel. Je record blijft in deze browser bewaard.",
  ],
  gebieden: [
    "Mijn gebieden",
    "Zoek een land, streek, plaats of buurt. Combineer er zoveel je wilt, geef het geheel een naam en sla het op.",
    "Kies bij ‘Waar ben ik?’ de kaart ‘Mijn gebieden’ en daarna je eigen gebied. Hier kun je je gebieden ook aanpassen of verwijderen.",
  ],
  metagids: [
    "Metagids", "Kies een land en leer het herkennen aan de rijrichting, het schrift en het landschap.",
  ],
  scores: [
    "Scorebord",
    "Zie wat je scoorde, wanneer en met welke instellingen. Open een spel om de plekken terug te zien, met een link naar Street View.",
  ],
  atlas: [
    "Mijn atlas",
    "Bekijk waar je bent geweest en vergelijk je gok met de startplek. Je ziet ook hoe je scores en hintgebruik veranderen.",
    "Markeer favorieten of bewaar plekken die je wilt bezoeken. Je atlas blijft in deze browser.",
  ],
  groep: [
    "Samen spelen",
    "Iedereen opent Somewhere op de eigen computer. Eén speler organiseert het spel en deelt een uitnodiging met de anderen.",
    "Speel tegen elkaar of overleg in de chat over één gezamenlijke gok. Bij Bullseye mag iedereen eerst één zoekcirkel testen.",
  ],
  vandaag: [
    "De plek van vandaag",
    "Iedereen krijgt vandaag dezelfde startplek. Kijk rond, zet je speld op de kaart en vergelijk je afstand met die van vrienden.",
    "Elke dag is er een nieuwe plek. Elke start telt mee voor je daglimiet.",
  ],
  oefenen: [
    "Oefenronde",
    "Probeer het spel met een illustratie van een vuurtoren. Je hebt geen Google-sleutel nodig.",
    "Kies een plek op de voorbeeldkaart en bevestig je gok. Je kunt ook eerst een hint vragen.",
  ],
};

export function menuGuide(menu: HTMLElement, hasStreet: boolean) {
  const options = menu.querySelector<HTMLElement>(".menu-options")!;
  const compact = matchMedia("(max-width: 900px), (hover: none)");
  const intro = createGuide("intro");
  options.prepend(intro);
  let current: HTMLElement | undefined;

  function createGuide(key: string) {
    const guide = document.createElement("aside");
    guide.className = "menu-guide";
    guide.id = "guide-" + key;
    const [title, ...steps] = guides[key];
    if (!hasStreet && ["waar", "vandaag", "reeks"].includes(key))
      steps.push("Voor Street View heb je een Google-sleutel nodig. Je kunt nu al de oefenronde spelen.");
    localize(guide, () => {
      const heading = document.createElement("h2");
      heading.textContent = t(title);
      guide.replaceChildren(heading, ...steps.map(text => {
        const p = document.createElement("p");
        p.textContent = t(text);
        return p;
      }));
    });
    return guide;
  }

  function show(row?: HTMLElement) {
    if (row === current) return;
    if (current) {
      current.classList.remove("active");
      current.querySelector("button")!.setAttribute("aria-expanded", "false");
      current.querySelector("aside")!.hidden = true;
    }
    current = row;
    intro.hidden = !!row && !compact.matches;
    if (row) {
      row.classList.add("active");
      row.querySelector("button")!.setAttribute("aria-expanded", "true");
      row.querySelector("aside")!.hidden = false;
    }
  }

  for (const link of options.querySelectorAll("a")) {
    const key = link.hash.slice(1);
    const row = document.createElement("div");
    row.className = "menu-option";
    const guide = createGuide(key);
    guide.hidden = true;
    link.setAttribute("aria-describedby", guide.id);
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "i";
    button.setAttribute("aria-controls", guide.id);
    button.setAttribute("aria-expanded", "false");
    localize(button, () => button.setAttribute("aria-label", t("Uitleg over {name}", { name: t(guides[key][0]) })));
    link.replaceWith(row);
    row.append(link, button, guide);
    const preview = () => { if (!compact.matches) show(row); };
    link.onmouseenter = link.onfocus = preview;
    button.onclick = () => show(current === row ? undefined : row);
  }
  // Guides open below learning and settings; the right-hand card grows to fit the open guide.
  const tools = options.querySelector<HTMLElement>(".menu-tools");
  const measure = new ResizeObserver(() => {
    if (tools) options.style.setProperty("--tools-height", tools.offsetHeight + "px");
    const open = options.querySelector<HTMLElement>(".menu-guide:not([hidden])");
    options.style.setProperty("--guide-height", (open?.offsetHeight ?? 0) + "px");
  });
  if (tools) measure.observe(tools);
  for (const guide of options.querySelectorAll(".menu-guide")) measure.observe(guide);
  compact.onchange = () => show();
  options.onmouseleave = () => {
    if (!compact.matches && !options.contains(document.activeElement)) show();
  };
  options.addEventListener("focusout", e => {
    if (!compact.matches && !options.contains(e.relatedTarget as Node | null)) show();
  });
  options.onkeydown = e => { if (e.key === "Escape") show(); };
}
