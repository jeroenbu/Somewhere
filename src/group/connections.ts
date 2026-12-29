import { t, translatedText, translateMarkup } from "../i18n/i18n.ts";
import { catalogueVersion } from "../game/version.ts";

// Version 4 adds roles, teams, the guide, the exploration relay and rejoining.
export const protocol = "somewhere-group-v4";
class IncompatibleVersion extends Error {}

function mismatch() {
  return t("Andere spelversie. Werk Somewhere op beide computers bij.");
}

// Gather all ICE candidates so each player only needs one exchange.
async function localCode(pc: RTCPeerConnection, game?: string) {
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
  // Invitations name the game so a guest only offers a rejoin secret to that host.
  return JSON.stringify({ protocol, catalogueVersion, ...(game && { game }), description: pc.localDescription });
}

function remoteCode(raw: string, type: "answer" | "offer"): RTCSessionDescriptionInit & { game?: string } {
  const code = JSON.parse(raw);
  if (typeof code?.protocol !== "string") throw new Error();
  if (code.protocol !== protocol || code.catalogueVersion !== catalogueVersion) throw new IncompatibleVersion();
  if (code.description?.type !== type ||
      typeof code.description.sdp !== "string") throw new Error();
  const game = type === "offer" && /^[0-9a-f]{32}$/.test(code.game) ? code.game as string : undefined;
  return { type, sdp: code.description.sdp, game };
}

function serviceUrl(value: string) {
  if (!value) return "";
  const url = new URL(value);
  if ((url.protocol !== "https:" && !(url.hostname === "127.0.0.1" && url.protocol === "http:")) ||
      url.username || url.password || url.search || url.hash) throw new Error();
  return url.href.replace(/\/$/, "");
}

type Invitation = { code: string; ticket: string };

async function send(service: string, action: string, payload: object, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(10000);
  const response = await fetch(service + "/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
    body: JSON.stringify(payload),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok) throw new Error();
  return await response.json();
}

export function connections(
  root: HTMLElement,
  onOpen: (id: number, channel: RTCDataChannel, game?: string) => void,
  onClose: (id: number) => void,
  game?: string,
) {
  if (!window.RTCPeerConnection) {
    translatedText(root, () => t("Deze browser ondersteunt geen WebRTC."));
    return { close() {}, cancel() {} };
  }
  root.innerHTML = `
      <div class="g-row">
        <button id="g-invite" class="action"></button>
        <button id="g-join">Meedoen met een spel</button>
      </div>
      <p>Deel codes alleen privé. Ze kunnen je IP-adres bevatten. Standaard helpt Cloudflare bij het verbinden en ziet daarbij je IP-adres.</p>
      <details id="g-advanced">
        <summary>Geavanceerd</summary>
        <label>STUN-server<input id="g-stun" value="stun:stun.cloudflare.com:3478" placeholder="stun:server:poort" autocomplete="off"></label>
        <p>Laat het veld leeg om zonder STUN te verbinden, bijvoorbeeld op hetzelfde netwerk. Gebruik alleen een server die je vertrouwt.</p>
        <label>Koppeldienst voor korte codes (optioneel)
          <input type="url" id="g-service" placeholder="https://…" autocomplete="off">
        </label>
        <p>Vul op beide computers dezelfde vertrouwde dienst in. Deze ontvangt de verbindingsgegevens. Laat leeg om de codes zelf uit te wisselen.</p>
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
      <p id="g-connect-status" role="status"></p>`;
  translateMarkup(root);
  const el = (id: string) => root.querySelector<HTMLElement>("#g-" + id)!;
  const input = el("input") as HTMLTextAreaElement;
  const output = el("code") as HTMLTextAreaElement;
  const serviceField = el("service") as HTMLInputElement;
  const status = (message: () => string) => translatedText(el("connect-status"), message);
  const peers = new Map<number, RTCPeerConnection>();
  let nextId = 2;
  let pending: RTCPeerConnection | undefined;
  let request: AbortController | undefined;
  let invitation: Invitation | undefined;
  let service = "";
  let invitedGame: string | undefined;

  function lobby(message?: () => string) {
    el("link").hidden = true;
    translatedText(el("invite"), () => peers.size ? t("Nog iemand uitnodigen") : t("Een spel organiseren"));
    el("advanced").hidden = el("invite").hidden = peers.has(1);
    el("join").hidden = peers.size > 0;
    output.value = input.value = "";
    status(message ?? (() => peers.has(1) ? t("Verbonden. Wacht tot de organisator de ronde start.") : ""));
  }

  function cancel(message?: () => string) {
    request?.abort();
    request = undefined;
    if (invitation) void send(service, "cancel", invitation).catch(() => {});
    invitation = undefined;
    const pc = pending;
    pending = undefined;
    pc?.close();
    lobby(message);
  }

  function disconnect(id: number, pc: RTCPeerConnection) {
    if (pc === pending) return cancel(() => t("Verbinden mislukt. Controleer het netwerk en wissel nieuwe codes uit."));
    if (peers.get(id) !== pc) return;
    peers.delete(id);
    pc.close();
    if (!pending) lobby();
    onClose(id);
  }

  function attach(id: number, pc: RTCPeerConnection, channel: RTCDataChannel) {
    if (channel.label !== protocol || pending !== pc) return channel.close();
    channel.onclose = () => disconnect(id, pc);
    function opened() {
      channel.onopen = null;
      if (pending !== pc) return pc.close();
      pending = undefined;
      request = undefined;
      peers.set(id, pc);
      lobby();
      onOpen(id, channel, id === 1 ? invitedGame : undefined);
    }
    if (channel.readyState === "open") opened();
    else channel.onopen = opened;
  }

  async function exchange(pc: RTCPeerConnection, offer: string, signal: AbortSignal) {
    const { code, ticket, expiresIn } = await send(service, "create", { description: offer }, signal);
    if (signal.aborted) return;
    if (!/^[A-Z2-9]{6}$/.test(code) || !ticket || !Number.isSafeInteger(expiresIn)) throw new Error();
    invitation = { code, ticket };
    output.value = code;
    el("out").hidden = false;
    translatedText(el("instruction"), () => t("Stuur deze eenmalige code naar één speler. Geldig voor {seconds} seconden.", { seconds: expiresIn }));
    status(() => t("Wacht op de andere speler…"));
    while (!signal.aborted) {
      await new Promise(resolve => setTimeout(resolve, 1200));
      if (signal.aborted) return;
      const answer = await send(service, "poll", { code, ticket }, signal);
      if (signal.aborted) return;
      if (answer.description) {
        invitation = undefined;
        el("out").hidden = true;
        status(() => t("Verbinden…"));
        await pc.setRemoteDescription(remoteCode(answer.description, "answer"));
        return;
      }
    }
  }

  async function connect(host: boolean) {
    const controller = new AbortController();
    request = controller;
    const { signal } = controller;
    try {
      const urls = (el("stun") as HTMLInputElement).value.trim();
      if (urls && !/^stun:[a-z0-9.-]+(:\d+)?$/i.test(urls)) throw new Error();
      const pc = new RTCPeerConnection({ iceServers: urls ? [{ urls }] : [] });
      pending = pc;
      const id = host ? nextId++ : 1;
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed") disconnect(id, pc);
      };
      const code = input.value.trim().toUpperCase();
      let ticket: string | undefined;
      if (host) attach(id, pc, pc.createDataChannel(protocol));
      else {
        pc.ondatachannel = e => attach(id, pc, e.channel);
        let offer = input.value;
        if (service) {
          if (!/^[A-Z2-9]{6}$/.test(code)) throw new Error();
          const response = await send(service, "claim", { code }, signal);
          ticket = response.ticket;
          offer = response.description;
        }
        const { game: invited, ...remote } = remoteCode(offer, "offer");
        invitedGame = invited;
        await pc.setRemoteDescription(remote);
      }
      const description = await localCode(pc, host ? game : undefined);
      if (pending !== pc) return;
      if (service) {
        if (host) await exchange(pc, description, signal);
        else await send(service, "answer", { code, ticket, description }, signal);
        return;
      }
      output.value = description;
      el("out").hidden = false;
      el("in").hidden = !host;
      translatedText(el("instruction"), () => host ? t("Stuur deze uitnodiging naar één speler.") : t("Stuur deze antwoordcode naar de organisator."));
      translatedText(el("label"), () => t("Plak hier de antwoordcode."));
      status(() => host ? "" : t("Wacht tot de organisator je antwoordcode gebruikt."));
    } catch (error) {
      if (request === controller) cancel(error instanceof IncompatibleVersion ? mismatch : () => service
        ? t("Controleer de koppeldienst en vraag een nieuwe code. De oude kan verlopen of gebruikt zijn.")
        : t("Controleer de verbindingscode en de optionele STUN-server. Probeer opnieuw."));
    }
  }

  function begin(host: boolean) {
    try {
      service = serviceUrl(serviceField.value.trim());
    } catch {
      status(() => t("Controleer het adres van de koppeldienst. Gebruik HTTPS of laat het veld leeg."));
      return;
    }
    el("advanced").hidden = el("invite").hidden = el("join").hidden = true;
    el("link").hidden = false;
    el("out").hidden = true;
    el("in").hidden = host;
    translatedText(el("label"), () => service ? t("Vul de zes tekens van je uitnodiging in.") : t("Plak hier de uitnodiging."));
    translatedText(el("copy"), () => t("Code kopiëren"));
    status(() => host ? t("Uitnodiging maken…") : "");
    if (host) void connect(true);
    else input.focus();
  }
  el("invite").onclick = () => begin(true);
  el("join").onclick = () => begin(false);
  el("cancel").onclick = () => cancel();
  el("connect").onclick = async () => {
    el("in").hidden = true;
    status(() => t("Verbinden…"));
    const pc = pending;
    if (!pc) return connect(false);
    try {
      await pc.setRemoteDescription(remoteCode(input.value, "answer"));
      if (pending === pc) el("out").hidden = true;
    } catch (error) {
      if (pending === pc) cancel(error instanceof IncompatibleVersion ? mismatch : () => t("Ongeldige antwoordcode. Maak een nieuwe uitnodiging."));
    }
  };
  el("copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(output.value);
      translatedText(el("copy"), () => t("Gekopieerd"));
    } catch {
      output.select();
      status(() => t("Kopieer de geselecteerde code handmatig."));
    }
  };
  function close() {
    cancel();
    for (const pc of peers.values()) pc.close();
    peers.clear();
  }
  lobby();
  return { close, cancel };
}
