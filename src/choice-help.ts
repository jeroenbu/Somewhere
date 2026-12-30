import { t, translatedText } from "./i18n/i18n.ts";

const help = {
  region: "Speel overal ter wereld of kies een werelddeel, land, streek of thema. Hoe kleiner de kaart, hoe dichterbij je moet zitten voor dezelfde punten. Met de ster bewaar je favorieten.",
  theme: "Je speelt op plekken rond dit thema, verspreid over verschillende landen.",
  areas: "Kies een van je gebieden of stel een nieuw gebied samen.",
  mixed: "Je krijgt een mix van steden, dorpen en buitengebieden.",
  easy: "Je speelt in stedelijk gebied. Let op straatnamen en winkels. In een streek zonder steden begin je in een dorp of langs een weg.",
  hard: "Je speelt buiten de stad. Zoek aanwijzingen in het landschap en langs de weg. In een streek zonder afgelegen wegen begin je dichter bij de bebouwing.",
  rounds: "Elke ronde begint op een nieuwe plek. Kies hoeveel plekken je per spel wilt raden.",
  explore: "Loop rond om aanwijzingen te zoeken. Het land van de startplek telt.",
  walk: "Loop rond om aanwijzingen te zoeken. Elke stap kost één punt. Met de terugknop ga je gratis terug naar de startplek.",
  turn: "Je kunt draaien en zoomen, maar blijft op je startplek.",
  still: "Raad de plek met alleen het eerste beeld. Je kunt niet draaien, zoomen of lopen.",
  classic: "Zet je speld op de kaart. Je kunt die verplaatsen tot je je gok bevestigt.",
  temperature: "Na elke gok zie je hoe warm je zit en of je warmer of kouder wordt. Je hebt maximaal {attempts} pogingen. Alleen de laatste telt.",
  zoom: "Zet je speld eerst in het juiste werelddeel, dan in het juiste land en zo mogelijk in de juiste regio. Na elke stap zie je of het klopt en zoomt de kaart in. Tot slot wijs je de exacte plek aan.",
  timer: "Als de tijd om is, telt je laatste speld. Zonder speld krijg je nul punten.",
  budget: "Elke kilometer die je ernaast zit, gaat van je budget af. Zit je er {miss} naast, dan blijft van {budget} nog {left} over voor de volgende rondes. Ook als je eroverheen gaat, speel je verder.",
  large: "Open de kaart bij de start van een solospel in groot formaat. Je kunt tijdens het spelen wisselen met de kaartknop of de M-toets.",
  versus: "Iedereen kiest zelf een plek. Vergelijk na afloop wie het dichtstbij zat.",
  coop: "Bespreek jullie ideeën en bevestig samen één plek.",
  bullseye: "Iedereen mag één zoekcirkel testen. Gebruik de uitkomsten voor één gezamenlijke gok.",
  teams: "Elk team overlegt en kiest één plek. Na afloop zie je de gok van het andere team.",
  relay: "Kies of iedereen tegelijk rondkijkt of dat spelers om de beurt het beeld besturen.",
  guide: "Als gids kies je het startgebied voor de anderen. Je raadt zelf niet mee.",
  challenge: "Zoek een plaats en kies een resultaat. De volgorde van je lijst bepaalt de reis.",
  code: "Plak de reiscode van de maker om dezelfde plekken te spelen.",
  filter: "Bekijk alle rondes of alleen plekken die je hebt gemarkeerd.",
  practice: "Oefen vooral landen waar je het verst naast zat. Zonder eerdere rondes speel je wereldwijd.",
};

type Topic = keyof typeof help;
let sequence = 0;
export const movementHelp = (value: string) => value === "still" ? "still" : value === "turn" ? "turn" : "walk";

export function explainChoice(control: HTMLElement, topic: Topic | ((value: string) => Topic),
  values?: () => Record<string, string | number>) {
  const note = document.createElement("small");
  note.className = "choice-help";
  note.id = "choice-help-" + ++sequence;
  // Keep the description separate from the control's accessible name.
  note.setAttribute("aria-hidden", "true");
  control.setAttribute("aria-describedby", note.id);
  const anchor = control.matches('input[type="checkbox"]') ? control.closest("label") : control;
  (anchor ?? control).after(note);
  const describe = () => {
    const key = typeof topic === "string" ? topic : topic((control as HTMLSelectElement).value);
    return t(help[key], values?.());
  };
  translatedText(note, describe);
  control.addEventListener("change", () => { note.textContent = describe(); });
  // On wide start screens the note opens beside the form, level with its own field.
  const field = control.closest("label");
  const align = () => {
    const form = field?.closest("#settings");
    if (field && form) note.style.top = field.getBoundingClientRect().top - form.getBoundingClientRect().top + "px";
  };
  field?.addEventListener("mouseenter", align);
  field?.addEventListener("focusin", align);
}
