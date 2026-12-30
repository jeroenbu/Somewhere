import { countdown } from "../countdown.ts";
import { explainChoice } from "../choice-help.ts";
import { scoreLabel } from "../score.ts";
import { circleRadii, validCircle, type SearchCircle, addScore, scoreAnswer, validAnswer, type Answer, type Difficulty, type Score, type Point } from "../game/game.ts";
import { saveVisit } from "../atlas.ts";
import { groupMap } from "./group-map.ts";
import { areaName, remember, worldPicker, worldTitle } from "../game/world.ts";
import { worldAreas } from "../game/locations.ts";
import { startHints } from "../hints.ts";
import { renderMap, texel } from "../practice.ts";
import { chat, cleanMessage, nameLimit, playerColor, playerName, teamColor } from "./chat.ts";
import { connections } from "./connections.ts";
import { rememberStart, hasStreet, prepareStreet, showStreet, StreetError } from "../panorama.ts";
import { distanceText, locale, localize, t, translatedText, translateMarkup } from "../i18n/i18n.ts";
import { HostRound, personalResults, relayTurns, type Delivery, type Entry, type Request, type Team, type Update } from "./host.ts";
import { Roster, randomToken, validToken, type Role, type RosterRow } from "./roster.ts";
import "./group.css";

type Mode = "practice" | "street";
// `players` is the line-up at the start. Players in `away` left and watch after returning.
// Everyone else present watches.
type Round = {
  mode: Mode; coop: boolean; bullseye: boolean; teams: boolean; guide: boolean; relay: number;
  players: number[]; away: number[]; lineup: [number, Team][]; index: number; count: number; scene: number; serial: number;
  // For the scoreboard. Absent for a place chosen by the guide and from older versions.
  level?: Difficulty;
};
type Seat = { name: string; role: Role; team: Team; away: boolean };
type Packet = Request | Update
  | { kind: "hello"; name: string; street: boolean; watch: boolean; rejoin?: { id: number; token: string } }
  | { kind: "welcome"; id: number; token: string }
  | { kind: "players"; players: RosterRow[] }
  | { kind: "chat"; text: string; author?: number; team?: boolean }
  | { kind: "start"; round: Round }
  | { kind: "pano"; pano: string; scene: number }
  | { kind: "standings"; totals: [key: number, km: number, rounds: number][] };
type Target = Parameters<typeof prepareStreet>[0];

// The rejoin secret lives only in this tab and only reaches the host whose
// invitation names the same game.
const rejoinKey = "somewhere.group.rejoin.v1";
type Credentials = { game: string; id: number; token: string };
function savedCredentials(): Credentials | undefined {
  try {
    const value = JSON.parse(sessionStorage.getItem(rejoinKey) ?? "null");
    if (validToken(value?.game) && validToken(value?.token) && Number.isSafeInteger(value?.id) && value.id > 1)
      return { game: value.game, id: value.id, token: value.token };
  } catch { /* Session storage may be disabled. */ }
}
function storeCredentials(value?: Credentials) {
  try {
    if (value) sessionStorage.setItem(rejoinKey, JSON.stringify(value));
    else sessionStorage.removeItem(rejoinKey);
  } catch { /* Rejoining then works only until the tab reloads. */ }
}

function format(score: Score) {
  return distanceText(score.km);
}

function validRow(row: unknown): row is RosterRow {
  return Array.isArray(row) && Number.isSafeInteger(row[0]) && row[0] > 0 && typeof row[1] === "string"
    && (row[2] === "player" || row[2] === "spectator") && (row[3] === 1 || row[3] === 2) && typeof row[4] === "boolean";
}

function validRound(r: Round) {
  return !!r && ["practice", "street"].includes(r.mode)
    && [r.coop, r.bullseye, r.teams, r.guide].every(flag => typeof flag === "boolean")
    && relayTurns.includes(r.relay) && (r.mode === "street" || r.relay === 0)
    && Array.isArray(r.players) && r.players.length > 0 && r.players.every(id => Number.isSafeInteger(id) && id > 0)
    && Array.isArray(r.away) && r.away.every(id => r.players.includes(id))
    && Array.isArray(r.lineup) && r.lineup.every(row => Array.isArray(row) && r.players.includes(row[0]) && (row[1] === 1 || row[1] === 2))
    && Number.isSafeInteger(r.scene) && Number.isSafeInteger(r.serial)
    && [undefined, "mixed", "easy", "hard"].includes(r.level)
    && [1, 3, 5].includes(r.count) && Number.isInteger(r.index) && r.index >= 1 && r.index <= r.count;
}

export function openGroup(root: HTMLElement) {
  root.classList.add("group-panel");
  root.innerHTML = `
    <h2>Samen spelen</h2>
    <div id="g-profile">
      <p>Iedereen opent Somewhere op de eigen computer. Kies een naam voor deze groep.</p>
      <label>Schermnaam<input id="g-name" maxlength="${nameLimit}" placeholder="Optioneel" autocomplete="off"></label>
      <label class="g-check"><input type="checkbox" id="g-watch"> Alleen toekijken</label>
    </div>
    <p id="g-rejoin" hidden>Je kunt terugkeren in je vorige spel. Vraag de organisator om een nieuwe uitnodiging.</p>
    <div id="g-players"></div>
    <div id="g-standings" hidden></div>
    <div id="g-chat" hidden></div>
    <div id="g-start" hidden>
      <div class="g-row">
        <label>Spelvorm<select id="g-style">
          <option value="versus">Tegen elkaar</option><option value="coop">Samen ontdekken</option>
          <option value="bullseye">Bullseye · Samen zoeken</option><option value="teams">Twee teams</option>
        </select></label>
        <label id="g-difficulty" hidden></label>
        <label id="g-round-count">Rondes<select id="g-count"><option>1</option><option selected>3</option><option>5</option></select></label>
      </div>
      <div class="g-row" id="g-street-options" hidden>
        <label>Verkenning om de beurt<select id="g-relay">
          <option value="0">Iedereen tegelijk</option><option value="20">20 seconden per speler</option>
          <option value="40">40 seconden per speler</option><option value="60">60 seconden per speler</option>
        </select></label>
      </div>
      <label class="g-check"><input type="checkbox" id="g-guide"> Ik ben de gids en speel niet mee</label>
      <small id="g-team-help" hidden>Verdeel de spelers over twee teams. Elk team kiest samen één plek.</small>
      <p id="g-cost" hidden>Iedere speler gebruikt een eigen sleutel en dagteller. Ook een afgebroken start telt mee.</p>
      <small id="g-missing" hidden>Voor Street View heeft iedereen een eigen sleutel en de normale ontwikkelserver nodig.</small>
    </div>
    <div id="g-place" class="g-row" hidden>
      <label>Land<select id="g-country"><option value="">Willekeurige plek</option></select></label>
      <label id="g-area-label" hidden>Plek<select id="g-area"></select></label>
    </div>
    <div class="g-row" id="g-launch" hidden>
      <button id="g-play" class="action">Start het spel</button>
      <button id="g-practice">Eerst oefenen</button>
    </div>
    <p id="g-status" role="status"></p>
    <div id="g-consent" hidden>
      <p id="g-consent-text">Dit gebruikt één ronde van je lokale dagteller en kan Google-kosten geven.</p>
      <button id="g-accept" class="action">Street View starten</button>
      <button id="g-decline"></button>
    </div>
    <div id="g-round" hidden>
      <p id="g-relay-status" role="timer" hidden></p>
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
    <div id="g-setup"></div>
    <div class="g-row">
      <button id="g-again" hidden>Nieuw potje</button>
      <button id="g-leave" hidden>Groep verlaten</button>
    </div>`;
  translateMarkup(root);
  const el = (id: string) => root.querySelector<HTMLElement>("#g-" + id)!;
  const clock = countdown();
  el("relay-status").before(clock.root);
  const name = el("name") as HTMLInputElement;
  const watchOnly = el("watch") as HTMLInputElement;
  const guideBox = el("guide") as HTMLInputElement;
  const styleSelect = el("style") as HTMLSelectElement;
  const relaySelect = el("relay") as HTMLSelectElement;
  const country = el("country") as HTMLSelectElement;
  const areaSelect = el("area") as HTMLSelectElement;
  const guess = el("guess") as HTMLButtonElement;
  const confirm = el("confirm") as HTMLButtonElement;
  const pick = worldPicker(el("difficulty"));
  explainChoice(styleSelect, value => value as "versus" | "teams" | "coop" | "bullseye");
  explainChoice(relaySelect, "relay");
  explainChoice(el("count"), "rounds");
  explainChoice(country, "guide");
  explainChoice(areaSelect, "guide");
  const game = randomToken();
  const roster = new Roster();
  const peers = new Map<number, RTCDataChannel>(); // seat → channel
  const links = new Map<number, RTCDataChannel>(); // connection → channel
  const seatOf = new Map<number, number>(); // host: connection → seat
  const capable = new Set<number>();
  // Totals per player, team (-1, -2) or group (0) with the number of rounds counted.
  const totals = new Map<number, Score & { rounds: number }>();
  const followers = new Set<number>();
  let seats = new Map<number, Seat>();
  let lineup = new Map<number, Team>();
  let me = 1;
  let hostGame: string | undefined;
  let credentials = savedCredentials();
  let started = false;
  let playing = false;
  let usage: ReturnType<typeof startHints>;
  let phase: "lobby" | "loading" | "play" | "done" = "lobby";
  let round: Round;
  // Names the host's page, so a guest who returns continues the same scoreboard entry.
  let source: string = game;
  let serial = 0;
  let session: HostRound | undefined;
  let submitted: Point | undefined;
  let skipped = false;
  let relay: { explorer: number; deadline: number; turn: number; turns: number } | undefined;
  let finished: Team[] = [];
  const circlesByPlayer = new Map<number, SearchCircle>();
  const probe = el("probe") as HTMLButtonElement;
  const radius = el("radius") as HTMLSelectElement;
  for (const km of circleRadii) radius.add(new Option(km + " km", String(km)));
  probe.onclick = () => {
    if (!pin || phase !== "play" || !playing || !round.bullseye || circlesByPlayer.has(me)) return;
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
  el("rejoin").hidden = !credentials;
  const status = (text: () => string) => translatedText(el("status"), text);
  const valid = (a: Answer) => validAnswer(a);
  const label = (id: number) => playerName(id, seats.get(id)?.name);
  const host = () => me === 1;
  const present = (id: number) => seats.get(id)?.away === false;
  const guiding = () => !!round?.guide && host() && phase !== "lobby";
  const teamLabel = (team: number) => t("Team {team}", { team });
  const messages = chat(el("chat"), (text, team) => request({ kind: "chat", text, team }));
  const link = connections(el("setup"), connected, disconnected, game);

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
  function dispatch(updates: (Delivery | { packet: Packet; recipients: number[] })[]) {
    for (const update of updates) {
      const { recipients } = update;
      // Everyone measures from the same start. Map-only spectators need it to show the answer.
      const packet = update.packet.kind === "results" ? { ...update.packet, actual: prepared?.actual ?? texel } : update.packet;
      if (!recipients) broadcast(packet);
      else {
        deliver(packet, recipients.filter(id => id !== me));
        if (recipients.includes(me)) display(packet);
      }
    }
  }
  function request(packet: Request | { kind: "chat"; text: string; team?: boolean }) {
    if (host()) receive(me, packet);
    else send(1, packet);
  }
  function publish() {
    broadcast({ kind: "players", players: roster.rows() });
  }
  function connected(conn: number, channel: RTCDataChannel, invited?: string) {
    links.set(conn, channel);
    el("profile").hidden = el("rejoin").hidden = el("start").hidden = el("launch").hidden = true;
    name.disabled = watchOnly.disabled = true;
    if (conn === 1) {
      me = 0;
      hostGame = invited;
      source = invited ?? randomToken();
      peers.set(1, channel);
    } else if (!roster.has(1)) roster.add(1, cleanMessage(name.value).slice(0, nameLimit));
    channel.onmessage = ({ data }) => {
      if (typeof data !== "string" || data.length > 32768 || links.get(conn) !== channel) return;
      let envelope;
      try { envelope = JSON.parse(data); } catch { return; }
      const packet: Packet = envelope?.packet;
      if (!packet || typeof packet.kind !== "string") return;
      if (!["hello","welcome","players","chat","start","lobby","standings"].includes(packet.kind)
          && envelope.serial !== round?.serial) return;
      if (conn === 1) return display(packet);
      const seat = seatOf.get(conn);
      if (seat) receive(seat, packet);
      else if (packet.kind === "hello") hello(conn, channel, packet);
    };
    if (conn === 1) {
      const rejoin = credentials && credentials.game === invited ? { id: credentials.id, token: credentials.token } : undefined;
      send(1, { kind: "hello", name: name.value, street: hasStreet, watch: watchOnly.checked, ...(rejoin && { rejoin }) });
    }
  }
  // A valid rejoin restores the seat, name, team and scores. Anyone else joins as a new seat.
  function hello(conn: number, channel: RTCDataChannel, p: Extract<Packet, { kind: "hello" }>) {
    const rejoin = p.rejoin && typeof p.rejoin === "object" ? p.rejoin : undefined;
    const renewed = rejoin && roster.rejoin(rejoin.id, rejoin.token);
    const seat = renewed && rejoin ? rejoin.id : conn;
    const token = renewed || roster.add(conn, cleanMessage(p.name).slice(0, nameLimit), p.watch === true ? "spectator" : "player");
    seatOf.set(conn, seat);
    peers.set(seat, channel);
    if (p.street === true) capable.add(seat);
    else capable.delete(seat);
    send(seat, { kind: "welcome", id: seat, token });
    if (renewed) messages.notice(t("{name} is terug.", { name: label(seat) }));
    publish();
    if (started) send(seat, { kind: "standings", totals: [...totals].map(([key, { km, rounds }]) => [key, km, rounds]) });
    // Players who arrive during a round watch until the next round starts.
    if (session) {
      session.join(seat);
      const current = session.current();
      send(seat, { kind: "start", round: { ...round, away: round.players.filter(id => !current.includes(id)) } });
      if (prepared) send(seat, { kind: "pano", pano: prepared.pano, scene: round.scene });
    }
  }
  function disconnected(conn: number) {
    links.delete(conn);
    if (conn === 1) {
      peers.delete(1);
      return end();
    }
    const seat = seatOf.get(conn);
    seatOf.delete(conn);
    if (!seat) return;
    peers.delete(seat);
    capable.delete(seat);
    roster.leave(seat, started);
    if (!peers.size && !started) return end();
    if (started) messages.notice(t("{name} is weg. Maak een nieuwe uitnodiging om terug te keren.", { name: label(seat) }));
    publish();
    if (session) dispatch(session.leave(seat));
    refreshSetup();
  }
  function end() {
    link.cancel();
    messages.clear();
    seats.clear();
    const rejoin = !host() && !!credentials;
    me = 1;
    hostGame = undefined;
    source = game;
    reset(() => rejoin ? t("De verbinding is verbroken. Vraag de organisator om een nieuwe uitnodiging om terug te keren.")
      : t("De verbinding is beëindigd. Maak een nieuwe groep."));
    el("start").hidden = el("launch").hidden = el("chat").hidden = true;
    el("setup").hidden = !rejoin;
    el("leave").hidden = false;
    el("players").replaceChildren();
  }
  function style() {
    return phase === "lobby" ? styleSelect.value : round?.teams ? "teams" : "";
  }
  function canFollow(id: number) {
    if (!street || phase !== "play" || round.relay || id === me || !round.players.includes(id) || !present(id)) return false;
    if (round.teams) return playing && lineup.get(me) === lineup.get(id);
    return round.coop;
  }
  function refreshPlayers() {
    el("players").replaceChildren();
    for (const [id, seat] of seats) {
      const row = document.createElement("span");
      row.style.color = playerColor(id);
      const info = document.createTextNode("");
      const team = phase === "lobby" ? seat.team : lineup.get(id);
      translatedText(info, () => id + " · " + label(id) + (id === me ? " " + t("(jij)") : "")
        + (seat.role === "spectator" ? " · " + t("toeschouwer") : "")
        + (style() === "teams" && team && seat.role === "player" ? " · " + teamLabel(team) : "")
        + (seat.away ? " · " + t("afwezig") : "")
        + (followers.has(id) ? " · " + t("Kijkt met je mee") : "") + (voted.has(id) ? " ✓" : ""));
      row.append(info);
      if (canFollow(id)) {
        const watch = document.createElement("button");
        translatedText(watch, () => watching === id ? t("Stop meekijken") : t("Kijk mee"));
        watch.onclick = () => {
          watching = watching === id ? 0 : id;
          updateRelay();
          request({ kind: "watch", target: watching });
          refreshPlayers();
        };
        row.append(watch);
      }
      if (host() && phase === "lobby" && !seat.away) {
        if (id !== 1) {
          const role = document.createElement("button");
          role.className = "g-role";
          translatedText(role, () => seat.role === "player" ? t("Laat toekijken") : t("Laat meespelen"));
          role.onclick = () => {
            roster.setRole(id, seat.role === "player" ? "spectator" : "player");
            publish();
          };
          row.append(role);
        }
        if (styleSelect.value === "teams" && seat.role === "player") {
          const other: Team = seat.team === 1 ? 2 : 1;
          const move = document.createElement("button");
          move.className = "g-team";
          translatedText(move, () => t("Naar team {team}", { team: other }));
          move.onclick = () => {
            roster.setTeam(id, other);
            publish();
          };
          row.append(move);
        }
      }
      el("players").append(row);
    }
  }
  function refreshSetup() {
    if (!host()) return;
    el("setup").hidden = !(phase === "lobby" || phase === "done" || roster.hasAway());
  }
  function reset(reason: () => string) {
    clock.hide();
    phase = "lobby";
    street?.close();
    street = undefined;
    watching = 0;
    session = submitted = relay = undefined;
    playing = false;
    lineup = new Map();
    followers.clear();
    voted.clear();
    el("round").hidden = el("again").hidden = el("consent").hidden = true;
    el("start").hidden = el("launch").hidden = !host() || !peers.size;
    if (host()) {
      started = false;
      roster.forgetAway();
    }
    messages.team(false);
    el("standings").hidden = true;
    status(reason);
    refreshSetup();
    settings();
    refreshPlayers();
  }
  function settings() {
    const needed = [...peers.keys()].filter(id => seats.get(id)?.role === "player");
    const available = hasStreet && needed.every(id => capable.has(id));
    el("missing").hidden = available;
    el("difficulty").hidden = el("cost").hidden = el("round-count").hidden = el("play").hidden
      = el("street-options").hidden = !available;
    el("team-help").hidden = styleSelect.value !== "teams";
    el("place").hidden = !(host() && guideBox.checked && available && peers.size > 0
      && (phase === "lobby" || phase === "done"));
  }
  styleSelect.onchange = () => { settings(); refreshPlayers(); };
  guideBox.onchange = () => settings();
  // The guide picks any World area. Countries appear in the current language.
  const countries = [...new Set(worldAreas.map(area => area.country))]
    .map(code => [code, areaName(code)]).sort((a, b) => a[1].localeCompare(b[1], locale));
  for (const [code] of countries) {
    const option = new Option("", code);
    translatedText(option, () => areaName(code));
    country.add(option);
  }
  country.onchange = () => {
    areaSelect.replaceChildren();
    el("area-label").hidden = !country.value;
    const areas = worldAreas.filter(area => area.country === country.value)
      .sort((a, b) => a.title.localeCompare(b.title, locale));
    for (const area of areas) {
      const option = new Option(area.title, String(area.id));
      translatedText(option, () => area.title + " · " + t(area.clue));
      areaSelect.add(option);
    }
  };
  function chosenArea() {
    const area = country.value ? worldAreas[Number(areaSelect.value)] : undefined;
    return area?.country === country.value ? area : undefined;
  }
  function cast(guide: boolean) {
    const players = roster.players().filter(id => !(guide && id === 1));
    return { players, lineup: roster.teams().filter(([id]) => players.includes(id)) };
  }
  // Returns the line-up, or undefined after explaining why the round cannot start.
  function seat(guide: boolean, teams: boolean) {
    const seated = cast(guide);
    if (!seated.players.length) status(() => t("Er speelt nog niemand mee. Laat iemand meespelen."));
    else if (teams && new Set(seated.lineup.map(([, team]) => team)).size < 2) status(() => t("Verdeel de spelers over twee teams."));
    else return seated;
  }
  // A place chosen by the guide has no level. The guide can switch between rounds.
  const level = (guide: boolean) => guide && chosenArea() ? undefined
    : el("difficulty").querySelector("select")!.value as Difficulty;
  function launch(type: Mode) {
    const guide = guideBox.checked;
    const teams = styleSelect.value === "teams";
    const seated = seat(guide, teams);
    if (!seated) return;
    link.cancel();
    started = true;
    const count = type === "practice" ? 1 : Number((el("count") as HTMLSelectElement).value);
    begin({ mode: type, count, index: 1, scene: 0, serial: ++serial, away: [], coop: styleSelect.value !== "versus",
      bullseye: styleSelect.value === "bullseye", teams, guide, ...seated,
      relay: type === "street" ? Number(relaySelect.value) : 0,
      level: type === "street" ? level(guide) : undefined });
  }
  function begin(next: Round) {
    broadcast({ kind: "start", round: next });
  }
  el("play").onclick = () => launch("street");
  el("practice").onclick = () => launch("practice");
  el("again").onclick = () => broadcast({ kind: "lobby" });
  el("next").onclick = () => {
    const seated = seat(round.guide, round.teams);
    if (!seated) return;
    begin({ ...round, ...seated, away: [], serial: ++serial, index: round.index + 1, scene: 0,
      level: round.mode === "street" ? level(round.guide) : undefined });
  };
  function close() {
    messages.clear();
    link.close();
    peers.clear();
    links.clear();
    seats.clear();
    window.clearInterval(viewTimer);
    window.clearInterval(clockTimer);
  }
  el("leave").onclick = () => {
    storeCredentials();
    close();
    location.reload();
  };
  window.addEventListener("pagehide", close, { once: true });

  // Only the host processes submissions and decides when the round ends.
  function receive(id: number, p: Packet) {
    if (!roster.present(id)) return;
    if (p.kind === "chat") {
      const text = cleanMessage(p.text);
      if (!text) return;
      if (p.team !== true) return broadcast({ kind: "chat", text, author: id });
      // Team messages stay within the team until the game ends, also after a reveal.
      const team = started && round?.teams ? lineup.get(id) : undefined;
      if (!team) return;
      const recipients = round.players.filter(other => lineup.get(other) === team && roster.present(other));
      return dispatch([{ recipients, packet: { kind: "chat", text, author: id, team: true } }]);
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
        if (me === 0 && Number.isSafeInteger(p.id) && p.id > 1 && validToken(p.token)) {
          me = p.id;
          credentials = hostGame ? { game: hostGame, id: me, token: p.token } : undefined;
          storeCredentials(credentials);
        }
        break;
      case "players":
        if (!Array.isArray(p.players) || !p.players.every(validRow)) return;
        seats = new Map(p.players.map(([id, title, role, team, away]) => [id, { name: cleanMessage(title).slice(0, nameLimit), role, team, away }]));
        if (!present(watching)) { watching = 0; updateRelay(); }
        el("profile").hidden = true;
        el("chat").hidden = el("leave").hidden = false;
        if (phase === "lobby") {
          const ready = [...seats.values()].filter(seat => !seat.away).length === peers.size + 1;
          el("start").hidden = el("launch").hidden = !host() || !ready;
          status(() => host() ? t("Kies een spel of nodig nog iemand uit.") : t("Wacht op de organisator."));
        }
        if (!host()) el("setup").hidden = true;
        settings();
        refreshPlayers();
        break;
      case "standings":
        if (host() || !Array.isArray(p.totals) || !p.totals.every(row => Array.isArray(row)
          && Number.isSafeInteger(row[0]) && Number.isFinite(row[1]) && row[1] >= 0 && Number.isSafeInteger(row[2]) && row[2] >= 0)) return;
        totals.clear();
        for (const [key, km, rounds] of p.totals) totals.set(key, { km, rounds });
        if (phase === "lobby") standings();
        break;
      case "chat":
        if (p.author && seats.has(p.author)) messages.message(p.author, label(p.author), cleanMessage(p.text), p.team === true);
        break;
      case "lobby": {
        const id = p.player;
        // Away seats only last for the game. Without guests the group ends.
        if (host()) {
          roster.forgetAway();
          if (!peers.size) return end();
          publish();
        }
        reset(() => id ? t("{name} kon niet starten. Kies een ander spel.", { name: label(id) }) : t("Kies een nieuw spel met dezelfde groep."));
        break;
      }
      case "start":
        if (validRound(p.round)) start(p.round);
        break;
      case "pano":
        if (phase !== "loading" || host() || typeof p.pano !== "string" || !p.pano || p.pano.length > 512 || prepared || skipped) return;
        if (round.mode !== "street" || !Number.isInteger(p.scene) || !worldAreas[p.scene]) return;
        round.scene = p.scene;
        el("consent").hidden = false;
        translatedText(el("decline"), () => playing ? t("Overslaan voor de groep") : t("Alleen de kaart volgen"));
        el("accept").onclick = () => void loadStreet(p.pano);
        break;
      case "show":
        if (phase === "loading" && (prepared || skipped)) play();
        break;
      case "relay":
        if (phase !== "play" || !round.relay || ![p.explorer, p.turn, p.turns].every(Number.isSafeInteger)
          || !Number.isFinite(p.remaining) || p.remaining < 0 || p.remaining > round.relay * 1000) return;
        relay = { explorer: p.explorer, deadline: performance.now() + p.remaining, turn: p.turn, turns: p.turns };
        updateRelay();
        break;
      case "followers":
        if (phase !== "play" || !street || !Array.isArray(p.ids)
          || !p.ids.every(id => seats.has(id) && id !== me)) return;
        followers.clear();
        for (const id of p.ids) followers.add(id);
        refreshPlayers();
        shareView();
        break;
      case "view": {
        if (!("author" in p) || !street || !p.view || p.author === me) return;
        const leader = round.relay ? relay?.explorer : watching;
        if (leader && leader === p.author) street.follow(p.view);
        break;
      }
      case "circle": {
        const c = p.circle;
        if (phase !== "play" || !round.bullseye || !round.players.includes(p.player) || !c ||
          !validCircle(c.center, c.radius) || typeof c.hit !== "boolean" ||
          circlesByPlayer.has(p.player)) return;
        circlesByPlayer.set(p.player, c);
        const row = document.createElement("div");
        row.style.color = playerColor(p.player);
        translatedText(row, () => label(p.player) + " · " + c.radius + " km · " +
          t(c.hit ? "Binnen de cirkel" : "Buiten de cirkel"));
        el("circles").append(row);
        el("probe-controls").hidden = !playing || circlesByPlayer.has(me);
        redraw();
        break;
      }
      case "progress":
        if (phase !== "play" || !Array.isArray(p.done) || !Array.isArray(p.proposals) || !Number.isSafeInteger(p.revision)
          || !p.proposals.every(row => Array.isArray(row) && round.players.includes(row[0]) && valid(row[1]))
          || (p.finished !== undefined && !(Array.isArray(p.finished) && p.finished.every(team => team === 1 || team === 2)))) return;
        voted = new Set(p.done);
        proposals = new Map(p.proposals);
        revision = p.revision;
        finished = p.finished ?? [];
        updateProposals(p.selected);
        break;
      case "results": {
        const rows = p.results;
        // Spectators who are still loading Street View still receive the answer.
        const waiting = phase === "loading" && !playing;
        if ((phase !== "play" && !waiting) || !Array.isArray(rows) || !rows.length
            || !rows.every(row => Array.isArray(row) && round.players.includes(row[0]) && valid(row[1]))
            || new Set(rows.map(row => row[0])).size !== rows.length
            || (playing && !rows.some(([id]) => id === me))) return;
        const reported = p.actual && validAnswer({ pin: p.actual }) ? { lat: p.actual.lat, lng: p.actual.lng } : undefined;
        if (round.coop || !playing) reveal(rows, reported);
        else if (submitted) reveal(personalResults(rows, me, submitted), reported);
        break;
      }
    }
  }

  function start(next: Round) {
    clock.hide();
    street?.close();
    street = undefined;
    watching = 0;
    round = next;
    if (round.index === 1) totals.clear();
    lineup = new Map(round.lineup);
    playing = round.players.includes(me) && !round.away.includes(me);
    el("standings").hidden = true;
    const watchers = [...seats].filter(([id, seat]) => !seat.away && !round.players.includes(id)).map(([id]) => id);
    session = host() ? new HostRound(round.players, round, { teams: round.lineup, watchers }) : undefined;
    submitted = relay = undefined;
    skipped = false;
    finished = [];
    circlesByPlayer.clear();
    followers.clear();
    el("bullseye").hidden = !round.bullseye;
    el("circles").replaceChildren();
    el("probe-controls").hidden = !playing;
    probe.disabled = true;
    radius.selectedIndex = 2;
    voted.clear();
    proposals.clear();
    pin = prepared = undefined;
    el("start").hidden = el("launch").hidden = el("next").hidden = el("place").hidden = true;
    el("again").hidden = !host();
    translatedText(el("again"), () => t("Potje afbreken"));
    el("result").replaceChildren();
    el("round").hidden = el("consent").hidden = true;
    messages.team(round.teams && playing);
    refreshSetup();
    refreshPlayers();
    if (round.mode === "practice") return play();
    phase = "loading";
    status(() => t("Street View · wachten op de startplek…"));
    if (host()) {
      const area = round.guide ? chosenArea() : undefined;
      // A chosen place must load even if this computer visited it recently.
      void (area ? loadStreet(() => area, true) : loadStreet(pick));
    }
  }
  el("decline").onclick = () => {
    if (playing) return request({ kind: "decline" });
    el("consent").hidden = true;
    skipped = true;
    status(() => t("Wachten tot iedereen Street View heeft geladen…"));
    request({ kind: "ready" });
  };
  async function loadStreet(target: Target, fixed = false) {
    const current = round;
    if (round.relay && playing) clock.prepare();
    el("consent").hidden = true;
    try {
      const result = await prepareStreet(target, true, Math.random, fixed);
      if (current !== round || phase !== "loading") return;
      if (result.area) round.scene = result.area.id;
      prepared = result;
      status(() => t("Wachten tot iedereen Street View heeft geladen…"));
      if (host()) deliver({ kind: "pano", pano: result.pano, scene: round.scene }, peers.keys());
      request({ kind: "ready" });
    } catch (error) {
      if (current !== round || phase !== "loading") return;
      messages.notice(error instanceof StreetError ? error.message : t("Street View kon niet laden."));
      if (playing) request({ kind: "decline" });
      // Without the guide's panorama nobody can play. Spectators continue with the map.
      else if (host()) broadcast({ kind: "lobby", player: me });
      else {
        skipped = true;
        request({ kind: "ready" });
      }
    }
  }
  let map: ReturnType<typeof groupMap> | undefined;
  function play() {
    phase = "play";
    el("round").hidden = false;
    const area = round.mode === "street" ? worldAreas[round.scene] : undefined;
    if (playing) usage = startHints(el("hints"), prepared ? area : undefined);
    else el("hints").replaceChildren();
    el("scene").hidden = round.mode !== "practice";
    el("map").hidden = !!prepared;
    el("google").hidden = !prepared;
    if (prepared) {
      map ??= groupMap(el("google"), place);
      map.reset();
      if (guiding()) map.focus(prepared.actual);
      const current = round;
      street = showStreet(el("street"), prepared.pano, cost => {
        if (playing && phase === "play" && !submitted) usage.step(cost);
      }, el("hints"), error => {
        if (current !== round || phase !== "play") return;
        if (playing) request({ kind: "failed" });
        messages.notice(error.message);
      });
      el("hints").querySelector(".return-start")?.addEventListener("click", () => {
        if (watching) request({ kind: "watch", target: 0 });
        watching = 0;
        updateRelay();
        refreshPlayers();
      });
      if (area) {
        rememberStart({ near: prepared.near ?? area, pano: prepared.pano, actual: prepared.actual });
        remember(area);
      }
    }
    el("hints").hidden = !playing && !prepared;
    guess.hidden = !playing;
    translatedText(guess, () => round.coop ? t("Doe een voorstel") : t("Bevestig mijn gok"));
    updateRelay();
    updateProposals();
    // Watchers ask for the current state. In Street View rounds they did so after loading.
    if (!playing && round.mode === "practice") request({ kind: "ready" });
    el("status").scrollIntoView({ block: "nearest" });
  }
  function updateRelay() {
    const box = el("relay-status");
    const active = phase === "play" && !!round?.relay && !!street;
    box.hidden = !active || !relay;
    const locked = active && relay?.explorer !== me;
    el("street").inert = locked;
    const back = el("hints").querySelector<HTMLButtonElement>(".return-start");
    if (back) back.disabled = locked;
    const jump = el("street").querySelector<HTMLElement>(".jump");
    if (jump) jump.hidden = !playing || locked || !!watching || !!submitted;
    if (!active || !relay) return clock.hide();
    const { explorer, deadline, turn, turns } = relay;
    const seconds = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
    clock.update(explorer ? seconds : 0, explorer === me);
    translatedText(box, () => !explorer ? t("De verkenning is voorbij. Kies op de kaart.")
      : (explorer === me ? t("Jij verkent nu · nog {seconds} s", { seconds })
        : t("{name} verkent · nog {seconds} s", { name: label(explorer), seconds }))
        + " · " + t("Beurt {turn} van {turns}", { turn: turn + 1, turns }));
  }
  function draft() {
    return { pin };
  }
  function place(point: Point) {
    if (phase !== "play" || submitted || !playing) return;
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
    if (round.bullseye && playing && pin && !circlesByPlayer.has(me)) {
      probe.disabled = false;
      rings.push({ center: pin, radius: Number(radius.value), hit: false, color: playerColor(me) });
    }
    // Only the guide sees the answer before the reveal.
    const answer = guiding() ? prepared?.actual ?? (round.mode === "practice" ? texel : undefined) : undefined;
    if (prepared) map!.draw(pin, marks([...proposals]), answer, rings, false);
    else renderMap(el("map"), place, pin, answer, marks([...proposals]), rings);
  }
  guess.onclick = () => {
    if (phase === "play" && playing && pin && !submitted && valid(draft())) {
      if (!round.coop) { submitted = { ...pin }; updateRelay(); }
      guess.disabled = true;
      el("hints").hidden = !!submitted;
      request({ kind: "answer", answer: { pin: submitted ?? pin } });
    }
  };
  confirm.onclick = () => {
    confirm.disabled = true;
    request({ kind: "confirm", revision });
  };
  function roleNote() {
    if (guiding()) return " · " + t("Jij bent de gids");
    return playing ? "" : " · " + t("Je kijkt toe");
  }
  function updateProposals(selected?: number) {
    refreshPlayers();
    redraw();
    if (playing) el("hints").hidden = !!submitted;
    guess.disabled = !playing || !!submitted || !valid(draft());
    confirm.hidden = !selected || !playing;
    confirm.disabled = voted.has(me);
    const list = el("proposals");
    list.replaceChildren();
    for (const id of proposals.keys()) {
      const option = document.createElement("button");
      translatedText(option, () => id + " · " + label(id)
        + (selected === id ? " ✓" : ""));
      option.style.color = playerColor(id);
      option.disabled = selected === id || !playing;
      option.onclick = () => request({ kind: "select", id });
      list.append(option);
    }
    const turn = () => t("Waar?") + " " + t("Ronde {index} van {count}", { index: round.index, count: round.count }) + " · ";
    const team = lineup.get(me);
    const members = round.players.filter(id => present(id) && (!round.teams || !playing || lineup.get(id) === team));
    const counts = { votes: voted.size, count: members.length };
    const teams = new Set(round.players.filter(present).map(id => lineup.get(id))).size;
    const agreed = finished.length ? " · " + t("{done} van {count} teams akkoord", { done: finished.length, count: teams }) : "";
    status(() => turn() + (round.teams && !playing ? t("Twee teams") + agreed
      : (round.teams ? teamLabel(team!) + " · " : "") + (round.coop
        ? (selected ? t("Voorstel van {name} · {votes} van {count} akkoord", { name: label(selected), ...counts })
          : t("Doe een voorstel. Iedereen bevestigt dezelfde keuze.")) + agreed
        : t("Tegen elkaar · {votes} van {count} klaar", counts))) + roleNote());
  }
  function shareView() {
    const leading = !!round?.relay && relay?.explorer === me;
    if ((followers.size || leading) && phase === "play" && street) request({ kind: "view", view: street.view() });
  }
  const viewTimer = window.setInterval(shareView, 600);
  const clockTimer = window.setInterval(() => {
    if (session) dispatch(session.tick());
    if (relay) updateRelay();
  }, 250);

  function rowName(key: number) {
    return key === 0 ? t("Samen") : key < 0 ? teamLabel(-key) : key + " · " + (key === me ? t("Jij") : label(key));
  }
  function totalText(key: number, total: Score & { rounds: number }, rounds: number) {
    // Players who missed rounds show their average so totals are not compared directly.
    return t("Totaal {score}", { score: format(total) }) + (total.rounds < rounds
      ? " · " + t("{rounds} van {count} rondes · gemiddeld {score}",
        { rounds: total.rounds, count: rounds, score: format({ km: total.km / total.rounds }) }) : "");
  }
  // Guests who return between rounds see the scores so far.
  function standings() {
    const box = el("standings");
    const rounds = Math.max(0, ...[...totals.values()].map(total => total.rounds));
    box.hidden = !totals.size;
    const list = document.createElement("ul");
    for (const [key, total] of [...totals].sort(([a], [b]) => a - b)) {
      const row = document.createElement("li");
      row.style.color = key < 0 ? teamColor(-key) : playerColor(Math.max(1, key));
      translatedText(row, () => rowName(key) + " · " + totalText(key, total, rounds));
      list.append(row);
    }
    const title = document.createElement("strong");
    translatedText(title, () => t("Stand"));
    box.replaceChildren(title, list);
  }

  function reveal(results: Entry[], reported?: Point) {
    phase = "done";
    followers.clear();
    session = relay = undefined;
    watching = 0;
    street?.close();
    street = undefined;
    updateRelay();
    refreshPlayers();
    el("hints").hidden = true;
    el("proposals").replaceChildren();
    confirm.hidden = el("consent").hidden = true;
    el("round").hidden = false;
    el("scene").hidden = round.mode !== "practice";
    el("map").hidden = !!prepared;
    el("google").hidden = !prepared;
    guess.hidden = !playing;
    const target = round.mode === "street" ? worldAreas[round.scene] : undefined;
    const actual = prepared?.actual ?? reported ?? (target ? { lat: target.lat, lng: target.lng } : texel);
    const title = target ? worldTitle(target) : "Vuurtoren van Texel";
    status(() => (target ? worldTitle(target) : t(title)) + (round.index === round.count ? " · " + t("Eindstand") : ""));
    const mine = playing ? results.find(([id]) => id === me)?.[1] : undefined;
    const score = mine && scoreAnswer(mine, actual);
    const help = mine && usage();
    if (mine && score && help) saveVisit({ ...help, world: target ? { place: target.title, country: target.country } : undefined,
      individual: !!prepared && !round.coop, title, near: prepared?.near ?? (target ? { lat: target.lat, lng: target.lng } : texel), guess: mine.pin, km: score.km,
      // Serial and index rise together within a game, so their difference tells the host's games apart.
      // Part of the host's token is enough here and keeps connection details out of backups.
      ...prepared && { pano: prepared.pano, clue: target?.clue, province: target?.province, regionNames: target?.regionNames,
        game: { id: [source.slice(0, 12), round.serial - round.index, me].join("-"), kind: "group", round: round.index, rounds: round.count, level: round.level,
          style: round.teams ? "teams" : round.bullseye ? "bullseye" : round.coop ? "coop" : "versus", relay: round.relay || undefined } } });
    results.sort(([a], [b]) => a - b);
    // One row per team or for the whole group in cooperative styles.
    const sides = round.teams ? [...new Map(results.map(([id, answer]) => [lineup.get(id)!, answer]))].sort(([a], [b]) => a - b) : [];
    const shared = round.coop && !round.teams ? (mine ?? results[0][1]).pin : undefined;
    const pins = round.teams ? sides.map(([team, answer]) => ({ ...answer.pin!, color: teamColor(team), number: team, team: true }))
      : round.coop ? [] : marks(results);
    el("probe-controls").hidden = true;
    if (prepared) map!.draw(shared, pins, actual, circles());
    else renderMap(el("map"), () => {}, shared, actual, pins, circles());
    const rows: [key: number, color: string, name: () => string, answer: Answer][] = round.teams
      ? sides.map(([team, answer]) => [-team, teamColor(team),
        () => teamLabel(team) + (playing && lineup.get(me) === team ? " " + t("(jij)") : ""), answer])
      : round.coop ? [[0, playerColor(1), () => t("Samen"), results[0][1]]]
      : results.map(([id, answer]) => [id, playerColor(id), () => id + " · " + (id === me ? t("Jij") : label(id)), answer]);
    const list = document.createElement("ul");
    for (const [key, color, name, answer] of rows) {
      const row = document.createElement("li");
      const delta = scoreAnswer(answer, actual);
      const previous = totals.get(key) ?? { km: 0, rounds: 0 };
      const total = { ...addScore(previous, delta), rounds: previous.rounds + 1 };
      totals.set(key, total);
      row.style.color = color;
      translatedText(row, () => name() + " · " + t("{score} ernaast", { score: format(delta) })
        + (round.count > 1 ? " · " + totalText(key, total, round.index) : ""));
      list.append(row);
    }
    const result = el("result");
    result.replaceChildren(list);
    if (score && help) {
      const personal = document.createElement("p");
      translatedText(personal, () => t("Jouw score") + " · " + scoreLabel(score.km, help.hints, false, help.steps, help.jumpCost));
      result.append(personal);
    }
    if (target) {
      const clue = document.createElement("span");
      localize(clue, () => { clue.textContent = t(target.clue) + "."; });
      result.append(clue);
    }
    el("next").hidden = !host() || round.index === round.count;
    translatedText(el("again"), () => t("Nieuw potje"));
    refreshSetup();
    settings();
    result.scrollIntoView({ block: "nearest" });
  }
}
