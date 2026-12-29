import { scoreLabel } from "../score.ts";
import { Bullseye, circleRadii, validCircle, type SearchCircle, Ballot, addScore, scoreAnswer, validAnswer, type Answer, type Score, type Point } from "../game/game.ts";
import { saveVisit } from "../atlas.ts";
import { groupMap } from "./group-map.ts";
import { remember, worldPicker, worldTitle } from "../game/world.ts";
import { worldAreas } from "../game/locations.ts";
import { startHints } from "../hints.ts";
import { renderMap, texel } from "../practice.ts";
import { chat, cleanMessage, nameLimit, playerColor, playerName } from "./chat.ts";
import { connections } from "./connections.ts";
import { rememberStart, hasStreet, prepareStreet, showStreet, StreetError, type StreetView } from "../panorama.ts";
import { locale, t, translatedText, translateMarkup } from "../i18n/i18n.ts";
import "./group.css";

type Mode = "practice" | "street";
type Round = { mode: Mode; coop: boolean; bullseye: boolean; index: number; count: number; scene: number; serial: number };
type Entry = [number, Answer];
type Packet =
  | { kind: "hello"; name: string; street: boolean }
  | { kind: "welcome"; id: number }
  | { kind: "players"; players: [number, string][] }
  | { kind: "chat"; text: string; author?: number }
  | { kind: "start"; round: Round }
  | { kind: "lobby"; reason: string }
  | { kind: "pano"; pano: string; scene: number }
  | { kind: "ready" | "decline" | "show" }
  | { kind: "watch"; target: number }
  | { kind: "view"; view: StreetView; author?: number }
  | { kind: "probe"; center: Point; radius: number }
  | { kind: "circle"; player: number; circle: SearchCircle }
  | { kind: "answer"; answer: Answer }
  | { kind: "select"; id: number }
  | { kind: "confirm"; revision: number }
  | { kind: "progress"; done: number[]; proposals: Entry[]; selected?: number; revision: number }
  | { kind: "results"; results: Entry[] };

function format(score: Score) {
  return score.km.toLocaleString(locale, { maximumFractionDigits: 1 }) + " km";
}

export function openGroup(root: HTMLElement) {
  root.classList.add("group-panel");
  root.innerHTML = `
    <h2>Samen spelen</h2>
    <div id="g-profile">
      <p>Iedereen opent Somewhere op de eigen computer. Kies een naam voor deze groep.</p>
      <label>Schermnaam<input id="g-name" maxlength="${nameLimit}" placeholder="Optioneel" autocomplete="off"></label>
    </div>
    <div id="g-players"></div>
    <div id="g-chat" hidden></div>
    <div id="g-setup"></div>
    <div id="g-start" hidden>
      <div class="g-row">
        <label>Spelvorm<select id="g-style">
          <option value="versus">Tegen elkaar</option><option value="coop">Samen ontdekken</option>
          <option value="bullseye">Bullseye · Samen zoeken</option>
        </select></label>
        <label id="g-difficulty" hidden></label>
        <label id="g-round-count">Rondes<select id="g-count"><option>1</option><option selected>3</option><option>5</option></select></label>
      </div>
      <p id="g-cost" hidden>Iedere speler gebruikt een eigen sleutel en dagteller. Ook een afgebroken start telt mee.</p>
      <small id="g-missing" hidden>Voor Street View heeft iedereen een eigen sleutel en de normale ontwikkelserver nodig.</small>
      <div class="g-row">
        <button id="g-play" class="action">Start het spel</button>
        <button id="g-practice">Eerst oefenen</button>
      </div>
    </div>
    <p id="g-status" role="status"></p>
    <div id="g-consent" hidden>
      <p>Dit gebruikt één ronde van je lokale dagteller en kan Google-kosten geven.</p>
      <button id="g-accept" class="action">Street View starten</button>
      <button id="g-decline">Overslaan voor de groep</button>
    </div>
    <div id="g-round" hidden>
      <div id="g-scene" role="img" aria-label="Een rood-witte vuurtoren aan zee"></div>
      <div id="g-street"></div>
      <div id="g-map"></div>
      <div id="g-google" hidden></div>
      <div id="g-bullseye" hidden>
        <p>Iedereen mag één cirkel testen. Kies daarna samen de definitieve plek.</p>
        <div class="g-row" id="g-probe-controls">
          <label>Zoekstraal<select id="g-radius"></select></label>
          <button id="g-probe" disabled>Test mijn cirkel</button>
        </div>
        <div id="g-circles" aria-live="polite"></div>
      </div>
      <div class="hints" id="g-hints"></div>
      <button id="g-guess" class="action" disabled>Bevestig mijn gok</button>
      <div id="g-proposals"></div>
      <button id="g-confirm" class="action" hidden>Akkoord met dit voorstel</button>
      <div id="g-result" aria-live="polite"></div>
      <button id="g-next" class="action" hidden>Volgende ronde →</button>
    </div>
    <div class="g-row">
      <button id="g-again" hidden>Nieuw potje</button>
      <button id="g-leave" hidden>Groep verlaten</button>
    </div>`;
  translateMarkup(root);
  const el = (id: string) => root.querySelector<HTMLElement>("#g-" + id)!;
  const name = el("name") as HTMLInputElement;
  const guess = el("guess") as HTMLButtonElement;
  const confirm = el("confirm") as HTMLButtonElement;
  const pick = worldPicker(el("difficulty"));
  const peers = new Map<number, RTCDataChannel>();
  const capable = new Set<number>();
  const totals = new Map<number, Score>();
  const ready = new Set<number>();
  let players = new Map<number, string>();
  let me = 1;
  let usage: ReturnType<typeof startHints>;
  let phase: "lobby" | "loading" | "play" | "done" = "lobby";
  let round: Round;
  let serial = 0;
  let ballot = new Ballot();
  let bullseye = new Bullseye();
  const probe = el("probe") as HTMLButtonElement;
  const radius = el("radius") as HTMLSelectElement;
  for (const km of circleRadii) radius.add(new Option(km + " km", String(km)));
  probe.onclick = () => {
    if (!pin || phase !== "play" || !round.bullseye || bullseye.circles.has(me)) return;
    probe.disabled = true;
    request({ kind: "probe", center: pin, radius: Number(radius.value) });
  };
  radius.onchange = () => redraw();
  let proposals = new Map<number, Answer>();
  let revision = 0;
  let voted = new Set<number>();
  let pin: Point | undefined;
  let street: ReturnType<typeof showStreet> | undefined;
  let prepared: Awaited<ReturnType<typeof prepareStreet>> | undefined;
  let watching = 0;
  const status = (text: () => string) => translatedText(el("status"), text);
  const valid = (a: Answer) => validAnswer(a);
  const label = (id: number) => playerName(id, players.get(id));
  // Keep the Dutch v2 wire format independent of the host's UI language.
  const newGame = "Kies een nieuw spel met dezelfde groep.";
  const declined = " kon niet starten. Kies een ander spel.";
  const wireName = (id: number) => players.get(id) || "Speler " + id;
  const host = () => me === 1;
  const messages = chat(el("chat"), text => request({ kind: "chat", text }));
  const link = connections(el("setup"), connected, disconnected);

  function send(id: number, packet: Packet) {
    const channel = peers.get(id);
    if (channel?.readyState === "open")
      channel.send(JSON.stringify({ serial: round?.serial, packet }));
  }
  function broadcast(packet: Packet) {
    for (const id of peers.keys()) send(id, packet);
    display(packet);
  }
  function request(packet: Packet) {
    if (host()) receive(me, packet);
    else send(1, packet);
  }
  function connected(id: number, channel: RTCDataChannel) {
    peers.set(id, channel);
    el("start").hidden = true;
    el("profile").hidden = true;
    name.disabled = true;
    if (id === 1) me = 0;
    else players.set(1, cleanMessage(name.value).slice(0, nameLimit));
    channel.onmessage = ({ data }) => {
      if (typeof data !== "string" || data.length > 32768 || peers.get(id) !== channel) return;
      let envelope;
      try { envelope = JSON.parse(data); } catch { return; }
      const packet: Packet = envelope?.packet;
      if (!packet || typeof packet.kind !== "string") return;
      if (!["hello","welcome","players","chat","start","lobby"].includes(packet.kind)
          && envelope.serial !== round?.serial) return;
      if (id === 1) display(packet);
      else receive(id, packet);
    };
    if (id === 1) send(1, { kind: "hello", name: name.value, street: hasStreet });
  }
  function disconnected(id: number) {
    peers.delete(id);
    capable.delete(id);
    if (id === 1 || !peers.size) {
      link.cancel();
      reset(() => t("De verbinding is beëindigd. Maak een nieuwe groep."));
      el("setup").hidden = el("start").hidden = el("chat").hidden = true;
      el("leave").hidden = false;
      el("players").replaceChildren();
      return;
    }
    players.delete(id);
    ballot.leave(id);
    ready.delete(id);
    broadcast({ kind: "players", players: [...players] });
    if (phase === "play") progress();
    if (phase === "loading") checkReady();
  }
  function refreshPlayers() {
    el("players").replaceChildren();
    for (const id of players.keys()) {
      const row = document.createElement("span");
      row.style.color = playerColor(id);
      const info = document.createTextNode("");
      translatedText(info, () => id + " · " + label(id) + (id === me ? " " + t("(jij)") : "") + (voted.has(id) ? " ✓" : ""));
      row.append(info);
      if (street && phase === "play" && round.coop && id !== me) {
        const watch = document.createElement("button");
        translatedText(watch, () => watching === id ? t("Stop meekijken") : t("Kijk mee"));
        watch.onclick = () => {
          watching = watching === id ? 0 : id;
          if (watching) request({ kind: "watch", target: watching });
          refreshPlayers();
        };
        row.append(watch);
      }
      el("players").append(row);
    }
  }
  function reset(reason: () => string) {
    phase = "lobby";
    street?.close();
    street = undefined;
    watching = 0;
    voted.clear();
    el("round").hidden = el("again").hidden = el("consent").hidden = true;
    el("setup").hidden = !host();
    el("start").hidden = !host() || !peers.size;
    status(reason);
    refreshPlayers();
  }
  function settings() {
    const available = hasStreet && [...peers.keys()].every(id => capable.has(id));
    el("missing").hidden = available;
    el("difficulty").hidden = el("cost").hidden = el("round-count").hidden = el("play").hidden = !available;
  }
  function launch(type: Mode) {
    link.cancel();
    const count = type === "practice" ? 1 : Number((el("count") as HTMLSelectElement).value);
    const style = (el("style") as HTMLSelectElement).value;
    begin({ mode: type, count, index: 1, scene: 0, serial: ++serial,
      coop: style !== "versus", bullseye: style === "bullseye" });
  }
  function begin(next: Round) {
    broadcast({ kind: "start", round: next });
  }
  el("play").onclick = () => launch("street");
  el("practice").onclick = () => launch("practice");
  el("again").onclick = () => broadcast({ kind: "lobby", reason: newGame });
  el("next").onclick = () => begin({ ...round, serial: ++serial, index: round.index + 1, scene: 0 });
  el("leave").onclick = () => { link.close(); location.reload(); };
  window.addEventListener("pagehide", link.close, { once: true });

  // Only the host processes submissions and decides when the round ends.
  function receive(id: number, p: Packet) {
    if (p.kind === "hello" && phase === "lobby" && !players.has(id)) {
      players.set(id, cleanMessage(p.name).slice(0, nameLimit));
      if (p.street === true) capable.add(id);
      send(id, { kind: "welcome", id });
      broadcast({ kind: "players", players: [...players] });
      return;
    }
    if (!players.has(id)) return;
    if (p.kind === "chat") {
      const text = cleanMessage(p.text);
      if (text) broadcast({ kind: "chat", text, author: id });
      return;
    }
    if (phase === "loading") {
      if (p.kind === "decline") broadcast({ kind: "lobby", reason: wireName(id) + declined });
      if (p.kind === "ready") {
        ready.add(id);
        checkReady();
      }
      return;
    }
    if (phase !== "play") return;
    if (round.coop && street) {
      if (p.kind === "watch" && players.has(p.target)) {
        if (p.target === 1) display(p);
        else send(p.target, p);
        return;
      }
      if (p.kind === "view" && p.view) {
        broadcast({ kind: "view", view: p.view, author: id });
        return;
      }
    }
    if (p.kind === "probe" && round.bullseye) {
      const circle = bullseye.probe(id, p.center, p.radius, prepared?.actual ?? texel);
      if (circle) broadcast({ kind: "circle", player: id, circle });
      return;
    }
    if (p.kind === "answer" && valid(p.answer)) {
      const { pin } = p.answer;
      const answer = { pin: pin && { lat: pin.lat, lng: pin.lng } };
      if (round.coop) ballot.propose(id, answer);
      else if (!ballot.votes.has(id)) ballot.votes.set(id, answer);
    } else if (p.kind === "select" && round.coop) ballot.select(p.id);
    else if (p.kind === "confirm" && round.coop) ballot.confirm(id, p.revision);
    else return;
    progress();
  }
  function progress() {
    if (ballot.votes.size === players.size) {
      broadcast({ kind: "results", results: [...ballot.votes] });
      return;
    }
    broadcast({ kind: "progress", done: [...ballot.votes.keys()],
      proposals: [...ballot.proposals], selected: ballot.selected, revision: ballot.revision });
  }
  function checkReady() {
    if (ready.size === players.size) broadcast({ kind: "show" });
  }
  function display(p: Packet) {
    switch (p.kind) {
      case "welcome":
        if (me === 0 && Number.isSafeInteger(p.id) && p.id > 1) me = p.id;
        break;
      case "players":
        if (!Array.isArray(p.players) || !p.players.every(row => Array.isArray(row) && Number.isSafeInteger(row[0]) && row[0] > 0)) return;
        players = new Map(p.players.map(([id, title]) => [id, cleanMessage(title).slice(0, nameLimit)]));
        el("profile").hidden = true;
        el("chat").hidden = el("leave").hidden = false;
        el("start").hidden = !host() || phase !== "lobby" || players.size !== peers.size + 1;
        if (!host()) el("setup").hidden = true;
        if (phase === "lobby") status(() => host() ? t("Kies een spel of nodig nog iemand uit.") : t("Wacht op de organisator."));
        settings();
        refreshPlayers();
        break;
      case "chat":
        if (p.author && players.has(p.author)) messages.message(p.author, label(p.author), cleanMessage(p.text));
        break;
      case "lobby": {
        const id = [...players.keys()].find(id => wireName(id) + declined === p.reason);
        reset(() => id ? t("{name} kon niet starten. Kies een ander spel.", { name: label(id) }) : t(newGame));
        break;
      }
      case "start": {
        const r = p.round;
        if (!r || !["practice","street"].includes(r.mode)
          || !Number.isSafeInteger(r.scene) || !Number.isSafeInteger(r.serial)
          || ![1,3,5].includes(r.count) || !Number.isInteger(r.index) || r.index < 1 || r.index > r.count) return;
        start(r);
        break;
      }
      case "pano":
        if (phase !== "loading" || host() || typeof p.pano !== "string" || !p.pano || p.pano.length > 512 || prepared) return;
        el("consent").hidden = false;
        if (round.mode !== "street" || !Number.isInteger(p.scene) || !worldAreas[p.scene]) return;
        round.scene = p.scene;
        el("accept").onclick = () => void loadStreet(p.pano);
        break;
      case "show":
        if (phase === "loading" && prepared) play();
        break;
      case "watch":
        if (street && round.coop && p.target === me) request({ kind: "view", view: street.view() });
        break;
      case "view":
        if (street && round.coop && watching && watching === p.author && p.view) street.follow(p.view);
        break;
      case "circle": {
        const c = p.circle;
        if (phase !== "play" || !round.bullseye || !players.has(p.player) || !c ||
          !validCircle(c.center, c.radius) || typeof c.hit !== "boolean" ||
          (!host() && bullseye.circles.has(p.player))) return;
        bullseye.circles.set(p.player, c);
        const row = document.createElement("div");
        row.style.color = playerColor(p.player);
        translatedText(row, () => label(p.player) + " · " + c.radius + " km · " +
          t(c.hit ? "Binnen de cirkel" : "Buiten de cirkel"));
        el("circles").append(row);
        el("probe-controls").hidden = bullseye.circles.has(me);
        redraw();
        break;
      }
      case "progress":
        if (phase !== "play" || !Array.isArray(p.done) || !Array.isArray(p.proposals)
          || !p.proposals.every(row => Array.isArray(row) && players.has(row[0]) && valid(row[1]))) return;
        voted = new Set(p.done);
        proposals = new Map(p.proposals);
        revision = p.revision;
        updateProposals(p.selected);
        break;
      case "results":
        if (phase === "play" && Array.isArray(p.results) && p.results.length === players.size
            && p.results.every(row => Array.isArray(row) && players.has(row[0]) && valid(row[1]))
            && new Set(p.results.map(row => row[0])).size === players.size) reveal(p.results);
        break;
    }
  }

  function start(next: Round) {
    street?.close();
    street = undefined;
    watching = 0;
    round = next;
    if (round.index === 1) totals.clear();
    ballot = new Ballot();
    bullseye = new Bullseye();
    el("bullseye").hidden = !round.bullseye;
    el("circles").replaceChildren();
    el("probe-controls").hidden = false;
    probe.disabled = true;
    radius.selectedIndex = 2;
    voted.clear();
    proposals.clear();
    ready.clear();
    pin = prepared = undefined;
    el("setup").hidden = el("start").hidden = el("next").hidden = true;
    el("again").hidden = !host();
    translatedText(el("again"), () => t("Potje afbreken"));
    el("result").replaceChildren();
    el("round").hidden = el("consent").hidden = true;
    refreshPlayers();
    if (round.mode === "practice") return play();
    phase = "loading";
    status(() => t("Street View · wachten op de startplek…"));
    if (host()) void loadStreet(pick);
  }
  el("decline").onclick = () => request({ kind: "decline" });
  async function loadStreet(target: typeof pick | string) {
    const current = round;
    el("consent").hidden = true;
    try {
      const result = await prepareStreet(target, true);
      if (current !== round || phase !== "loading") return;
      if (result.area) round.scene = result.area.id;
      prepared = result;
      status(() => t("Wachten tot iedereen Street View heeft geladen…"));
      if (host()) for (const id of peers.keys()) send(id, { kind: "pano", pano: result.pano, scene: round.scene });
      request({ kind: "ready" });
    } catch (error) {
      if (current !== round || phase !== "loading") return;
      request({ kind: "decline" });
      messages.notice(error instanceof StreetError ? error.message : t("Street View kon niet laden."));
    }
  }
  let map: ReturnType<typeof groupMap> | undefined;
  function play() {
    phase = "play";
    el("round").hidden = false;
    usage = startHints(el("hints"), prepared ? worldAreas[round.scene] : undefined);
    el("scene").hidden = round.mode !== "practice";
    el("map").hidden = !!prepared;
    el("google").hidden = !prepared;
    if (prepared) {
      map ??= groupMap(el("google"), place);
      map.reset();
      street = showStreet(el("street"), prepared.pano, () => {
        if (phase === "play" && (round.coop || !voted.has(me))) usage.step();
      }, el("hints"));
      el("hints").querySelector(".return-start")?.addEventListener("click", () => {
        watching = 0;
        refreshPlayers();
      });
      rememberStart(prepared.actual);
      remember(worldAreas[round.scene]);
    }
    guess.hidden = false;
    translatedText(guess, () => round.coop ? t("Doe een voorstel") : t("Bevestig mijn gok"));
    updateProposals();
    el("status").scrollIntoView({ block: "nearest" });
  }
  function draft() {
    return { pin };
  }
  function place(point: Point) {
    if (phase !== "play" || (!round.coop && voted.has(me))) return;
    pin = point;
    redraw();
    guess.disabled = !valid(draft());
  }
  function marks(entries: Entry[]) {
    return entries.flatMap(([id, a]) => a.pin ? [{ ...a.pin, color: playerColor(id), number: id }] : []);
  }
  function circles() {
    return [...bullseye.circles].map(([id, c]) => ({ ...c, color: playerColor(id) }));
  }
  function redraw() {
    const rings = circles();
    if (round.bullseye && pin && !bullseye.circles.has(me)) {
      probe.disabled = false;
      rings.push({ center: pin, radius: Number(radius.value), hit: false, color: playerColor(me) });
    }
    if (prepared) map!.draw(pin, marks([...proposals]), undefined, rings);
    else renderMap(el("map"), place, pin, undefined, 0, marks([...proposals]), rings);
  }
  guess.onclick = () => {
    if (valid(draft())) {
      guess.disabled = true;
      request({ kind: "answer", answer: draft() });
    }
  };
  confirm.onclick = () => {
    confirm.disabled = true;
    request({ kind: "confirm", revision });
  };
  function updateProposals(selected?: number) {
    refreshPlayers();
    redraw();
    const locked = !round.coop && voted.has(me);
    el("hints").hidden = locked;
    guess.disabled = locked || !valid(draft());
    confirm.hidden = !selected;
    confirm.disabled = voted.has(me);
    const list = el("proposals");
    list.replaceChildren();
    for (const id of proposals.keys()) {
      const option = document.createElement("button");
      translatedText(option, () => id + " · " + label(id)
        + (selected === id ? " ✓" : ""));
      option.style.color = playerColor(id);
      option.disabled = selected === id;
      option.onclick = () => request({ kind: "select", id });
      list.append(option);
    }
    const turn = () => t("Waar?") + " " + t("Ronde {index} van {count}", { index: round.index, count: round.count }) + " · ";
    const counts = { votes: voted.size, count: players.size };
    status(() => turn() + (round.coop
      ? selected ? t("Voorstel van {name} · {votes} van {count} akkoord", { name: label(selected), ...counts })
        : t("Doe een voorstel. Iedereen bevestigt dezelfde keuze.")
      : t("Tegen elkaar · {votes} van {count} klaar", counts)));
  }
  window.setInterval(() => {
    if (watching && phase === "play" && street && players.has(watching))
      request({ kind: "watch", target: watching });
  }, 600);

  function reveal(results: Entry[]) {
    phase = "done";
    watching = 0;
    street?.close();
    street = undefined;
    refreshPlayers();
    el("hints").hidden = true;
    el("proposals").replaceChildren();
    const target = prepared ? worldAreas[round.scene] : undefined;
    const actual = prepared?.actual ?? texel;
    const title = target ? worldTitle(target) : "Vuurtoren van Texel";
    status(() => (target ? worldTitle(target) : t(title)) + (round.index === round.count ? " · " + t("Eindstand") : ""));
    const mine = results.find(([id]) => id === me)![1];
    const score = scoreAnswer(mine, actual);
    const help = usage();
    saveVisit({ ...help, individual: !!prepared && !round.coop, title, actual: target ? { lat: target.lat, lng: target.lng } : actual,
      guess: mine.pin, km: score.km });
    results.sort(([a], [b]) => a - b);
    const shared = round.coop ? mine.pin : undefined;
    const pins = round.coop ? [] : marks(results);
    el("probe-controls").hidden = true;
    if (prepared) map!.draw(shared, pins, actual, circles());
    else renderMap(el("map"), () => {}, shared, actual, 0, pins, circles());
    const list = document.createElement("ul");
    for (const [id, answer] of round.coop ? results.slice(0, 1) : results) {
      const row = document.createElement("li");
      const key = round.coop ? 0 : id;
      const delta = scoreAnswer(answer, actual);
      const total = addScore(totals.get(key) ?? { km: 0 }, delta);
      totals.set(key, total);
      row.style.color = round.coop ? playerColor(1) : playerColor(id);
      translatedText(row, () => (round.coop ? t("Samen") : id + " · " + (id === me ? t("Jij") : label(id)))
        + " · " + t("{score} ernaast", { score: format(delta) })
        + (round.count > 1 ? " · " + t("Totaal {score}", { score: format(total) }) : ""));
      list.append(row);
    }
    const result = el("result");
    const personal = document.createElement("p");
    translatedText(personal, () => t("Jouw score") + " · " + scoreLabel(score.km, help.hints, help.meta, help.steps));
    result.replaceChildren(list, personal);
    if (target) {
      const clue = document.createElement("span");
      translatedText(clue, () => t(target.clue) + ".");
      result.append(clue);
    }
    el("next").hidden = !host() || round.index === round.count;
    translatedText(el("again"), () => t("Nieuw potje"));
    result.scrollIntoView({ block: "nearest" });
  }
}
