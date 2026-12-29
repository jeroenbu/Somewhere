import { locale, t, translateMarkup } from "./i18n.ts";
import { saveVisit } from "./atlas.ts";
import { chronological, dailyIndex, distance, draw, yearDifference, type Point } from "./game.ts";
import { archive, thenAndNow, type Photo } from "./history/archive.ts";
import { renderMap } from "./practice.ts";
import "./time.css";

export function image(photo: Photo) {
  const src = new URL(`./history/${photo.id}.jpg`, import.meta.url);
  return `<img src="${src}" data-print="${photo.id}" alt="${t(photo.alt)}">`;
}

export function source(photo: Photo) {
  return `<small>${t(photo.credit)} · <a href="${photo.source}" target="_blank"
    rel="noreferrer">Wikimedia Commons</a> · ${t(photo.rights)}</small>`;
}

export function openDaily(root: HTMLElement) {
  showPhoto(root, archive[dailyIndex(archive.length)], true, true);
}

export function openTime(root: HTMLElement, combined: boolean) {
  const deck = draw(archive, archive.length);
  function next() {
    showPhoto(root, deck.pop()!, combined, false, deck.length ? next : undefined);
  }
  next();
}

function showPhoto(
  root: HTMLElement, photo: Photo, combined: boolean, daily: boolean, next?: () => void,
) {
  const title = daily ? "De plek van vandaag" : combined ? "Waar én wanneer?" : "Wanneer ben ik?";
  root.innerHTML = `<section class="album">
    <div class="album-heading">
      <h1>${title}</h1>
      ${combined ? "" : '<button class="album-switch">Foto’s op volgorde →</button>'}
    </div>
    <div class="album-round">
      <button class="album-print" aria-label="Foto vergroten">${image(photo)}<span>Vergroot ↗</span></button>
      <dialog aria-label="Vergrote foto"><button>Sluiten ×</button>${image(photo)}</dialog>
      <div class="album-panel">
        <form>
          <p>${combined ? "Wijs de plek aan op de kaart en raad het jaar." : "Wanneer is deze foto gemaakt? Let op de kleding, het vervoer en de gebouwen."}</p>
          <label>Opnamejaar <input id="album-year" type="number" inputmode="numeric"
            min="1800" max="${new Date().getFullYear()}" placeholder="Jaar" required></label>
          <button class="action" ${combined ? "disabled" : ""}>Bevestig mijn gok</button>
        </form>
        <div class="album-answer" aria-live="polite"></div>
      </div>
    </div>
  </section>`;
  translateMarkup(root);
  const form = root.querySelector("form")!;
  const year = form.querySelector("input")!;
  const button = form.querySelector("button")!;
  const answer = root.querySelector<HTMLElement>(".album-answer")!;
  const dialog = root.querySelector("dialog")!;
  root.querySelector<HTMLButtonElement>(".album-print")!.onclick = () => dialog.showModal();
  dialog.querySelector("button")!.onclick = () => dialog.close();
  const mode = root.querySelector<HTMLButtonElement>(".album-switch");
  if (mode) mode.onclick = () => showTimeline(root);

  const map = document.createElement("div");
  let guess: Point | undefined;
  if (combined) {
    map.className = "album-map";
    form.before(map);
    function place(p: Point) {
      guess = p;
      renderMap(map, place, p);
      button.disabled = false;
    }
    renderMap(map, place);
  }

  form.onsubmit = (event) => {
    event.preventDefault();
    if (form.hidden || (combined && !guess)) return;
    form.hidden = true;
    root.querySelector(".album")!.classList.add("revealed");
    const guessedYear = year.valueAsNumber;
    const years = yearDifference(photo.year, guessedYear);
    const km = guess && distance(guess, photo.actual);
    if (guess) renderMap(map, () => {}, guess, photo.actual);
    answer.innerHTML = `<h2>${t(photo.title)} · ${photo.year}</h2>
      <strong>${years ? years === 1 ? t("1 jaar ernaast") : t("{n} jaar ernaast", { n: years }) : t("Jaar precies goed!")}
      ${km === undefined ? "" : " · " + t("{km} km ernaast", { km: km.toLocaleString(locale, { maximumFractionDigits: 1 }) })}</strong>
      <p>${t("Je koos {year}.", { year: guessedYear })}${guess ? " " + t("Groen is jouw gok, oranje de plek op de foto.") : ""}</p>
      <p>${t(photo.note)}</p>${source(photo)}
      ${next ? '<button class="action">Volgende foto →</button>' : '<a class="action" href="#">Terug naar het menu</a>'}`;
    translateMarkup(answer);
    if (next) answer.querySelector("button")!.onclick = () => {
      next();
      root.scrollIntoView();
    };
    saveVisit({ title: photo.title, actual: photo.actual, year: photo.year,
      note: photo.note, guess, guessedYear, km });
  };
}

function showTimeline(root: HTMLElement, pair = false) {
  const photos = pair ? draw(thenAndNow, thenAndNow.length) : draw(archive, 5);
  const chosen: Photo[] = [];
  root.innerHTML = `<section class="album">
    <div class="album-heading">
      <h1>Wat kwam eerst?</h1>
      <button class="album-switch">Jaar raden →</button>
    </div>
    <button class="album-pair">${pair ? "Vijf foto’s op volgorde" : "Vergelijk één plek op twee momenten"}</button>
    <p>Kies de beelden van oud naar nieuw. Tik opnieuw op een beeld om je keuze terug te draaien.</p>
    <div class="album-line">${photos.map(p =>
      `<button>${image(p)}<span></span></button>`).join("")}</div>
    <p role="status"></p><button class="action" disabled>Controleer volgorde</button>
  </section>`;
  root.querySelector<HTMLButtonElement>(".album-switch")!.onclick = () => openTime(root, false);
  root.querySelector<HTMLButtonElement>(".album-pair")!.onclick = () => showTimeline(root, !pair);
  translateMarkup(root);
  const line = root.querySelector<HTMLElement>(".album-line")!;
  const tiles = line.querySelectorAll("button");
  const submit = root.querySelector<HTMLButtonElement>(".action")!;
  const status = root.querySelector<HTMLElement>('[role="status"]')!;
  tiles.forEach((tile, i) => {
    tile.onclick = () => {
      const index = chosen.indexOf(photos[i]);
      if (index >= 0) chosen.splice(index, 1);
      else chosen.push(photos[i]);
      tiles.forEach((item, j) => {
        const rank = chosen.indexOf(photos[j]) + 1;
        item.querySelector("span")!.textContent = rank ? String(rank) : "";
        item.setAttribute("aria-pressed", String(rank > 0));
      });
      status.textContent = t("{n} van de {total} gekozen", { n: chosen.length, total: photos.length });
      submit.disabled = chosen.length !== photos.length;
    };
  });
  submit.onclick = () => {
    const sorted = chronological(photos);
    root.querySelector(".album")!.classList.add("revealed");
    line.innerHTML = sorted.map((p, i) => `<div>${image(p)}
      <b>${i + 1}. ${t(p.title)} · ${p.year}</b>
      <small>${t("Jouw plek")}: ${chosen.indexOf(p) + 1}</small>${source(p)}</div>`).join("");
    root.querySelector("p")!.textContent = pair
      ? sorted.map(p => t(p.note)).join(" ")
      : t("De foto’s van oud naar nieuw");
    status.textContent = sorted.every((p, i) => p === chosen[i])
      ? t("Alles staat op de juiste plek!") : t("Vergelijk je eigen volgorde met de jaartallen.");
    submit.textContent = t("Nog een reeks →");
    submit.onclick = () => showTimeline(root);
    root.scrollIntoView();
  };
}
