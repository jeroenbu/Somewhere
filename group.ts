import { distance, draw, type Point } from "./game.ts";
import { saveVisit } from "./atlas.ts";
import { archive, type Photo } from "./history/archive.ts";
import { image, source } from "./time.ts";
import { renderMap, texel } from "./practice.ts";
import "./group.css";

const protocol = "somewhere-group-v1";
type Peer = { pc: RTCPeerConnection; channel: RTCDataChannel };
type Vote = { id: number; pin: Point };

function isPoint(p: Point) {
  return p && Number.isFinite(p.lat) && Number.isFinite(p.lng)
    && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
}

// Wacht op alle kandidaatadressen zodat één uitwisseling per speler volstaat.
async function localCode(pc: RTCPeerConnection) {
  await pc.setLocalDescription();
  if (pc.iceGatheringState !== "complete") {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error()), 20000);
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === "complete") {
          clearTimeout(timer);
          resolve();
        }
      };
    });
  }
  return JSON.stringify({ protocol, description: pc.localDescription });
}

function remoteCode(raw: string, type: "answer" | "offer"): RTCSessionDescriptionInit {
  const code = JSON.parse(raw);
  if (code.protocol !== protocol || code.description?.type !== type ||
      typeof code.description.sdp !== "string") throw new Error();
  return { type, sdp: code.description.sdp };
}

export function openGroup(root: HTMLElement): void {
  root.classList.add("group-panel");
  root.innerHTML = `
    <h2>Samen spelen</h2>
    <p id="g-info">Raad samen waar een foto is gemaakt. Iedereen opent Somewhere op de eigen computer.</p>
    <div id="g-setup">
      <div class="g-row">
        <button id="g-invite" class="action"></button>
        <button id="g-join">Meedoen met een spel</button>
      </div>
      <p>Deel codes alleen privé. Ze kunnen je IP-adres bevatten. Standaard helpt Cloudflare bij het verbinden en ziet daarbij je IP-adres.</p>
      <details id="g-advanced">
        <summary>Geavanceerd</summary>
        <label>STUN-server<input id="g-stun" value="stun:stun.cloudflare.com:3478" placeholder="stun:server:poort" autocomplete="off"></label>
        <p>Laat het veld leeg om zonder STUN te verbinden, bijvoorbeeld op hetzelfde netwerk. Gebruik alleen een server die je vertrouwt.</p>
      </details>
      <div id="g-link" hidden>
        <div id="g-out" hidden>
          <label><span id="g-instruction"></span><textarea id="g-code" rows="2" readonly></textarea></label>
          <button id="g-copy">Code kopiëren</button>
        </div>
        <div id="g-in" hidden>
          <label><span id="g-label"></span><textarea id="g-input" autocomplete="off" spellcheck="false" maxlength="32768" rows="3"></textarea></label>
          <button id="g-connect" class="action">Verbinden</button>
        </div>
        <button id="g-cancel">Annuleren</button>
      </div>
      <div id="g-start" class="g-row" hidden>
        <button id="g-photos" class="action">Start de fotoreis</button>
        <button id="g-practice">Eerst oefenen</button>
      </div>
    </div>
    <p id="g-status" role="status"></p>
    <div id="g-round" hidden>
      <div id="g-scene" role="img" aria-label="Een rood-witte vuurtoren aan zee"></div>
      <div id="g-photo"></div>
      <div id="g-map"></div>
      <button id="g-guess" class="action" disabled>Bevestig mijn gok</button>
      <div id="g-result" aria-live="polite"></div>
      <button id="g-next" class="action" hidden>Volgende foto →</button>
    </div>
    <button id="g-leave" hidden>Groep verlaten</button>`;
  const el = (id: string) => root.querySelector<HTMLElement>("#g-" + id)!;
  const input = el("input") as HTMLTextAreaElement;
  const output = el("code") as HTMLTextAreaElement;
  const guess = el("guess") as HTMLButtonElement;
  const status = (message: string) => { el("status").textContent = message; };
  if (!window.RTCPeerConnection) {
    el("setup").hidden = true;
    status("Deze browser ondersteunt geen WebRTC.");
    return;
  }

  // De organisator is speler 1 en heeft één verbinding per gast.
  const peers = new Map<number, Peer>();
  const votes = new Map<number, Point>();
  let nextId = 2;
  let me = 1;
  let pending: RTCPeerConnection | undefined;
  let phase: "lobby" | "play" | "done" = "lobby";
  let pin: Point | undefined;
  let photo: Photo | undefined;
  let photoNumber = 0;
  const deck = draw(archive, archive.length);

  function lobby(message = "") {
    el("link").hidden = true;
    el("advanced").hidden = false;
    el("invite").textContent = peers.size ? "Nog iemand uitnodigen" : "Een spel organiseren";
    el("invite").hidden = false;
    el("join").hidden = peers.size > 0;
    el("start").hidden = !peers.size;
    el("leave").hidden = !peers.size;
    output.value = input.value = "";
    status(message || (peers.size ? (peers.size + 1) + " spelers verbonden. Nodig nog iemand uit of start de ronde." : ""));
  }

  function cancel(message = "") {
    const pc = pending;
    pending = undefined;
    pc?.close();
    lobby(message);
  }

  function start(scene?: Photo) {
    phase = "play";
    votes.clear();
    pin = undefined;
    photo = scene;
    guess.hidden = false;
    guess.disabled = true;
    el("setup").hidden = el("info").hidden = true;
    el("round").hidden = false;
    el("round").classList.remove("revealed");
    el("next").hidden = true;
    el("result").replaceChildren();
    el("scene").hidden = !!photo;
    el("photo").innerHTML = photo ? image(photo) : "";
    if (photo) photoNumber++;
    status(photo ? `Foto ${photoNumber} van ${archive.length} · Waar is deze foto gemaakt?` : "Waar is deze vuurtoren?");
    el("status").scrollIntoView();
    function place(point: Point) {
      if (phase !== "play" || votes.has(me)) return;
      pin = point;
      guess.disabled = false;
      renderMap(el("map"), place, pin);
    }
    renderMap(el("map"), place);
  }

  function reveal(results: Vote[]) {
    phase = "done";
    guess.hidden = true;
    const actual = photo?.actual ?? texel;
    const title = photo?.title ?? "Vuurtoren van Texel";
    el("round").classList.add("revealed");
    status(photo ? title + " · " + photo.year : title);
    renderMap(el("map"), () => {}, undefined, actual, undefined, results.map(v => v.pin));
    if (pin) saveVisit({ title, actual, guess: pin, km: distance(actual, pin), year: photo?.year });
    const list = document.createElement("ol");
    for (const [index, result] of results.entries()) {
      const row = document.createElement("li");
      const km = distance(actual, result.pin).toLocaleString("nl-NL", { maximumFractionDigits: 1 });
      row.textContent = (result.id === me ? "Jij" : "Speler " + (index + 1)) + " · " + km + " km ernaast";
      list.append(row);
    }
    el("result").replaceChildren(list);
    if (photo) el("result").insertAdjacentHTML("beforeend", `<p>${photo.note}</p>${source(photo)}`);
    if (photoNumber === archive.length) el("result").append("Einde van de fotoreis.");
    else if (me !== 1) el("result").append("De organisator kan de volgende foto starten.");
    el("next").hidden = me !== 1 || !deck.length || !peers.size;
    el("map").scrollIntoView({ block: "nearest" });
  }

  function finishIfReady() {
    if (me !== 1 || phase !== "play" || votes.size !== peers.size + 1) return;
    const results = [1, ...peers.keys()].map(id => ({ id, pin: votes.get(id)! }));
    for (const { channel } of peers.values()) channel.send(JSON.stringify({ results }));
    reveal(results);
  }

  function receive(id: number, raw: unknown) {
    if (typeof raw !== "string" || raw.length > 32768) return;
    let message;
    try { message = JSON.parse(raw); } catch { return; }
    if (!message) return;
    if (id === 1) {
      if (phase !== "play" && Number.isSafeInteger(message.start) && message.start > 1) {
        const scene = archive.find(p => p.id === message.photo);
        if (!scene && message.photo !== 0) {
          disconnect(id, peers.get(id)!.pc);
          status("Foto ontbreekt. Controleer of iedereen dezelfde spelversie gebruikt.");
          return;
        }
        me = message.start;
        start(scene);
      } else if (phase === "play" && votes.has(me) && Array.isArray(message.results)
        && message.results.every((v: Vote) => Number.isSafeInteger(v?.id) && isPoint(v.pin))) {
        reveal(message.results);
      }
    } else if (phase === "play" && message.photo === (photo?.id ?? 0)
      && !votes.has(id) && isPoint(message.pin)) {
      votes.set(id, { lat: message.pin.lat, lng: message.pin.lng });
      finishIfReady();
    }
  }

  function disconnect(id: number, pc: RTCPeerConnection) {
    if (pc === pending) return cancel("Verbinden mislukt. Controleer het netwerk en wissel nieuwe codes uit.");
    if (peers.get(id)?.pc !== pc) return;
    peers.delete(id);
    votes.delete(id);
    pc.close();
    if (phase === "done") {
      if (!peers.size) {
        el("next").hidden = true;
        el("result").append(" De verbinding is beëindigd.");
      }
      return;
    }
    if (peers.size === 0 && (phase === "play" || id === 1)) {
      phase = "done";
      guess.disabled = true;
      status("Verbinding verbroken. Verlaat de groep en wissel nieuwe codes uit.");
    } else if (phase === "lobby" && !pending) lobby("Een speler is vertrokken.");
    else if (phase === "play") {
      status("Een speler is vertrokken. De ronde gaat verder.");
      finishIfReady();
    }
  }

  function attach(id: number, pc: RTCPeerConnection, channel: RTCDataChannel) {
    if (channel.label !== protocol || pending !== pc) return channel.close();
    channel.onclose = () => disconnect(id, pc);
    channel.onopen = () => {
      if (pending !== pc) return pc.close();
      pending = undefined;
      peers.set(id, { pc, channel });
      channel.onmessage = event => {
        if (peers.get(id)?.channel === channel) receive(id, event.data);
      };
      lobby();
      if (id === 1) {
        el("setup").hidden = true;
        status("Verbonden. Wacht tot de organisator de ronde start.");
      }
    };
  }

  async function connect(host: boolean) {
    let pc: RTCPeerConnection | undefined;
    try {
      const urls = (el("stun") as HTMLInputElement).value.trim();
      if (urls && !/^stun:[a-z0-9.-]+(:\d+)?$/i.test(urls)) throw new Error();
      const connection = new RTCPeerConnection({ iceServers: urls ? [{ urls }] : [] });
      pending = pc = connection;
      connection.onconnectionstatechange = () => {
        if (connection.connectionState === "failed") disconnect(id, connection);
      };
      const id = host ? nextId++ : 1;
      if (host) attach(id, connection, connection.createDataChannel(protocol));
      else {
        connection.ondatachannel = e => attach(id, connection, e.channel);
        await connection.setRemoteDescription(remoteCode(input.value, "offer"));
      }
      const code = await localCode(connection);
      if (pending !== connection) return;
      output.value = code;
      el("out").hidden = false;
      el("in").hidden = !host;
      el("instruction").textContent = host ? "Stuur deze uitnodiging naar één speler." : "Stuur deze antwoordcode naar de organisator.";
      el("label").textContent = "Plak hier de antwoordcode.";
      status(host ? "" : "Wacht tot de organisator je antwoordcode gebruikt.");
    } catch {
      if (pending === pc) cancel("Controleer de verbindingscode en de optionele STUN-server. Probeer opnieuw.");
    }
  }

  function begin(host: boolean) {
    el("advanced").hidden = true;
    el("invite").hidden = el("join").hidden = el("start").hidden = true;
    el("link").hidden = false;
    el("out").hidden = true;
    el("in").hidden = host;
    el("label").textContent = "Plak hier de uitnodiging.";
    el("copy").textContent = "Code kopiëren";
    status(host ? "Uitnodiging maken…" : "");
    if (host) void connect(true);
  }
  el("invite").onclick = () => begin(true);
  el("join").onclick = () => begin(false);
  el("cancel").onclick = () => cancel();
  el("connect").onclick = async () => {
    el("in").hidden = true;
    status("Verbinden…");
    const pc = pending;
    if (!pc) return connect(false);
    try {
      await pc.setRemoteDescription(remoteCode(input.value, "answer"));
      if (pending === pc) el("out").hidden = true;
    } catch {
      if (pending === pc) cancel("Ongeldige antwoordcode. Maak een nieuwe uitnodiging.");
    }
  };
  el("copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(output.value);
      el("copy").textContent = "Gekopieerd";
    } catch {
      output.select();
      status("Kopieer de geselecteerde code handmatig.");
    }
  };
  function launch(scene?: Photo) {
    for (const [id, { channel }] of peers) {
      channel.send(JSON.stringify({ start: id, photo: scene?.id ?? 0 }));
    }
    start(scene);
  }
  el("practice").onclick = () => launch();
  el("photos").onclick = el("next").onclick = () => launch(deck.pop());
  guess.onclick = () => {
    if (!pin || votes.has(me) || phase !== "play") return;
    votes.set(me, pin);
    guess.disabled = true;
    status("Je gok is binnen. Wacht op de andere spelers.");
    if (me === 1) finishIfReady();
    else peers.get(1)!.channel.send(JSON.stringify({ pin, photo: photo?.id ?? 0 }));
  };
  function close() {
    pending?.close();
    for (const { pc } of peers.values()) pc.close();
  }
  window.addEventListener("pagehide", close, { once: true });
  el("leave").onclick = () => {
    close();
    location.reload();
  };
  lobby();
}
