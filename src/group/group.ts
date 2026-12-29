import { scoreLabel } from "../score.ts";
import { circleRadii, validCircle, type SearchCircle, addScore, scoreAnswer, validAnswer, type Answer, type Score, type Point } from "../game/game.ts";
import { saveVisit } from "../atlas.ts";
import { groupMap } from "./group-map.ts";
import { remember, worldPicker, worldTitle } from "../game/world.ts";
import { worldAreas } from "../game/locations.ts";
import { startHints } from "../hints.ts";
import { renderMap, texel } from "../practice.ts";
import { chat, cleanMessage, nameLimit, playerColor, playerName } from "./chat.ts";
import { connections } from "./connections.ts";
import { rememberStart, hasStreet, prepareStreet, showStreet, StreetError } from "../panorama.ts";
import { locale, t, translatedText, translateMarkup } from "../i18n/i18n.ts";
import { HostRound, personalResults, type Delivery, type Entry, type Request, type Update } from "./host.ts";
import "./group.css";

type Mode = "practice" | "street";
type Round = { mode: Mode; coop: boolean; bullseye: boolean; index: number; count: number; scene: number; serial: number };
type Packet = Request | Update
  | { kind: "hello"; name: string; street: boolean }
  | { kind: "welcome"; id: number }
  | { kind: "players"; players: [number, string][] }
  | { kind: "chat"; text: string; author?: number }
  | { kind: "start"; round: Round }
  | { kind: "pano"; pano: string; scene: number };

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
  const followers = new Set<number>();
  let players = new Map<number, string>();
  let me = 1;
  let usage: ReturnType<typeof startHints>;
  let phase: "lobby" | "loading" | "play" | "done" = "lobby";
  let round: Round;
  let serial = 0;
  let session: HostRound | undefined;
  let submitted: Point | undefined;
  const circlesByPlayer = new Map<number, SearchCircle>();
  const probe = el("probe") as HTMLButtonElement;
  const radius = el("radius") as HTMLSelectElement;
  for (const km of circleRadii) radius.add(new Option(km + " km", String(km)));
  probe.onclick = () => {
    if (!pin || phase !== "play" || !round.bullseye || circlesByPlayer.has(me)) return;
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
  const host = () => me === 1;
  const messages = chat(el("chat"), text => request({ kind: "chat", text }));
  const link = connections(el("setup"), connected, disconnected);

  function deliver(packet: Packet, recipients: Iterable<number>) {
    const data = JSON.stringify({ serial: round?.serial, packet });
    for (const id of recipients) {
      const channel = peers.get(id);
      if (channel?.readyState === "open") channel.send(data);
    }
  }
  function send(id: number, packet: Packet) {
    deliver(packet, [id]);
  }
  function broadcast(packet: Packet) {
    deliver(packet, peers.keys());
    display(packet);
  }
  function dispatch(updates: Delivery[]) {
    for (const { packet, recipients } of updates) {
      if (!recipients) broadcast(packet);
      else {
        deliver(packet, recipients);
        if (recipients.includes(me)) display(packet);
      }
    }
  }
  function request(packet: Request | { kind: "chat"; text: string }) {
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
      messages.clear();
      players.clear();
      reset(() => t("De verbinding is beëindigd. Maak een nieuwe groep."));
      el("setup").hidden = el("start").hidden = el("chat").hidden = true;
      el("leave").hidden = false;
      el("players").replaceChildren();
      return;
    }
    players.delete(id);
    broadcast({ kind: "players", players: [...players] });
    if (session) dispatch(session.leave(id));
  }
  function refreshPlayers() {
    el("players").replaceChildren();
    for (const id of players.keys()) {
      const row = document.createElement("span");
      row.style.color = playerColor(id);
      const info = document.createTextNode("");
      translatedText(info, () => id + " · " + label(id) + (id === me ? " " + t("(jij)") : "")
        + (followers.has(id) ? " · " + t("Kijkt met je mee") : "") + (voted.has(id) ? " ✓" : ""));
      row.append(info);
      if (street && phase === "play" && round.coop && id !== me) {
        const watch = document.createElement("button");
        translatedText(watch, () => watching === id ? t("Stop meekijken") : t("Kijk mee"));
        watch.onclick = () => {
          watching = watching === id ? 0 : id;
          request({ kind: "watch", target: watching });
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
    session = submitted = undefined;
    followers.clear();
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
  el("again").onclick = () => broadcast({ kind: "lobby" });
  el("next").onclick = () => begin({ ...round, serial: ++serial, index: round.index + 1, scene: 0 });
  function close() {
    messages.clear();
    link.close();
    peers.clear();
    players.clear();
    window.clearInterval(viewTimer);
  }
  el("leave").onclick = () => { close(); location.reload(); };
  window.addEventListener("pagehide", close, { once: true });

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
    switch (p.kind) {
      case "ready": case "decline": case "failed": case "watch": case "view":
      case "probe": case "answer": case "select": case "confirm":
        if (session) dispatch(session.receive(id, p, prepared?.actual ?? texel));
    }
  }
  function display(p: Packet) {
    switch (p.kind) {
      case "welcome":
        if (me === 0 && Number.isSafeInteger(p.id) && p.id > 1) me = p.id;
        break;
      case "players":
        if (!Array.isArray(p.players) || !p.players.every(row => Array.isArray(row) && Number.isSafeInteger(row[0]) && row[0] > 0)) return;
        players = new Map(p.players.map(([id, title]) => [id, cleanMessage(title).slice(0, nameLimit)]));
        if (!players.has(watching)) watching = 0;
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
        const id = p.player;
        reset(() => id ? t("{name} kon niet starten. Kies een ander spel.", { name: label(id) }) : t("Kies een nieuw spel met dezelfde groep."));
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
      case "followers":
        if (phase !== "play" || !street || !round.coop || !Array.isArray(p.ids)
          || !p.ids.every(id => players.has(id) && id !== me)) return;
        followers.clear();
        for (const id of p.ids) followers.add(id);
        refreshPlayers();
        shareView();
        break;
      case "view":
        if ("author" in p && street && round.coop && watching && watching === p.author && p.view) street.follow(p.view);
        break;
      case "circle": {
        const c = p.circle;
        if (phase !== "play" || !round.bullseye || !players.has(p.player) || !c ||
          !validCircle(c.center, c.radius) || typeof c.hit !== "boolean" ||
          circlesByPlayer.has(p.player)) return;
        circlesByPlayer.set(p.player, c);
        const row = document.createElement("div");
        row.style.color = playerColor(p.player);
        translatedText(row, () => label(p.player) + " · " + c.radius + " km · " +
          t(c.hit ? "Binnen de cirkel" : "Buiten de cirkel"));
        el("circles").append(row);
        el("probe-controls").hidden = circlesByPlayer.has(me);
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
            && new Set(p.results.map(row => row[0])).size === players.size) {
          if (round.coop) reveal(p.results);
          else if (submitted) reveal(personalResults(p.results, me, submitted));
        }
        break;
    }
  }

  function start(next: Round) {
    street?.close();
    street = undefined;
    watching = 0;
    round = next;
    if (round.index === 1) totals.clear();
    session = host() ? new HostRound(players.keys(), round) : undefined;
    submitted = undefined;
    circlesByPlayer.clear();
    followers.clear();
    el("bullseye").hidden = !round.bullseye;
    el("circles").replaceChildren();
    el("probe-controls").hidden = false;
    probe.disabled = true;
    radius.selectedIndex = 2;
    voted.clear();
    proposals.clear();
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
      if (host()) deliver({ kind: "pano", pano: result.pano, scene: round.scene }, peers.keys());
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
      const current = round;
      street = showStreet(el("street"), prepared.pano, () => {
        if (phase === "play" && !submitted) usage.step();
      }, el("hints"), error => {
        if (current !== round || phase !== "play") return;
        request({ kind: "failed" });
        messages.notice(error.message);
      });
      el("hints").querySelector(".return-start")?.addEventListener("click", () => {
        if (watching) request({ kind: "watch", target: 0 });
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
    if (phase !== "play" || submitted) return;
    pin = point;
    redraw();
    guess.disabled = !valid(draft());
  }
  function marks(entries: Entry[]) {
    return entries.flatMap(([id, a]) => a.pin ? [{ ...a.pin, color: playerColor(id), number: id }] : []);
  }
  function circles() {
    return [...circlesByPlayer].map(([id, c]) => ({ ...c, color: playerColor(id) }));
  }
  function redraw() {
    const rings = circles();
    if (round.bullseye && pin && !circlesByPlayer.has(me)) {
      probe.disabled = false;
      rings.push({ center: pin, radius: Number(radius.value), hit: false, color: playerColor(me) });
    }
    if (prepared) map!.draw(pin, marks([...proposals]), undefined, rings);
    else renderMap(el("map"), place, pin, undefined, 0, marks([...proposals]), rings);
  }
  guess.onclick = () => {
    if (phase === "play" && pin && !submitted && valid(draft())) {
      if (!round.coop) submitted = { ...pin };
      guess.disabled = true;
      el("hints").hidden = !!submitted;
      request({ kind: "answer", answer: { pin: submitted ?? pin } });
    }
  };
  confirm.onclick = () => {
    confirm.disabled = true;
    request({ kind: "confirm", revision });
  };
  function updateProposals(selected?: number) {
    refreshPlayers();
    redraw();
    const locked = !!submitted;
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
  function shareView() {
    if (followers.size && phase === "play" && street) request({ kind: "view", view: street.view() });
  }
  const viewTimer = window.setInterval(shareView, 600);

  function reveal(results: Entry[]) {
    phase = "done";
    followers.clear();
    session = undefined;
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
    saveVisit({ ...help, world: target ? { place: target.title, country: target.country } : undefined,
      individual: !!prepared && !round.coop, title, actual: target ? { lat: target.lat, lng: target.lng } : actual,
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
