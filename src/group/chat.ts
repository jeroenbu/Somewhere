import "./chat.css";
import { t, translatedText, translateMarkup } from "../i18n/i18n.ts";

export const nameLimit = 24;
const messageLimit = 500;
const historyLimit = 150;
const colors = ["#12625b", "#9d3e26", "#384f87", "#824971", "#695117", "#436532"];

export function playerColor(id: number) {
  return colors[(id - 1) % colors.length];
}

const teamColors = ["#a14a0b", "#4b3f99"];
export function teamColor(team: number) {
  return teamColors[(team - 1) % teamColors.length];
}

function clean(value: unknown, limit: number) {
  if (typeof value !== "string") return "";
  return value.slice(0, limit)
    .replace(/[\p{Cc}\p{Cs}\u200b\u202a-\u202e\u2066-\u2069]/gu, " ")
    .replace(/\s+/g, " ").trim();
}

export function playerName(id: number, name: unknown) {
  return clean(name, nameLimit) || t("Speler {id}", { id });
}

export function cleanMessage(text: unknown) {
  return clean(text, messageLimit);
}

export function chat(root: HTMLElement, send: (text: string, team: boolean) => void) {
  root.innerHTML = `
    <details class="chat-box">
      <summary>Groepschat <span class="chat-unread" role="status"></span></summary>
      <div role="log" aria-label="Groepsberichten" tabindex="0"></div>
      <form autocomplete="off">
        <input aria-label="Bericht aan de groep" placeholder="Typ een bericht"
          enterkeyhint="send" maxlength="${messageLimit}">
        <button class="action" disabled>Stuur</button>
        <label class="chat-team" hidden><input type="checkbox"> Alleen aan mijn team</label>
      </form>
      <small>Alleen zichtbaar tijdens deze sessie.</small>
    </details>`;
  translateMarkup(root);
  const box = root.querySelector("details")!;
  const badge = root.querySelector<HTMLElement>(".chat-unread")!;
  const log = root.querySelector<HTMLElement>('[role="log"]')!;
  const input = root.querySelector("input")!;
  const button = root.querySelector("button")!;
  const teamOption = root.querySelector<HTMLElement>(".chat-team")!;
  const teamOnly = teamOption.querySelector("input")!;
  let unread = 0;
  const unreadLabel = () => unread ? t("{count} nieuw", { count: unread }) : "";
  translatedText(badge, unreadLabel);

  box.ontoggle = () => {
    if (!box.open) return;
    unread = 0;
    badge.textContent = "";
    log.scrollTop = log.scrollHeight;
  };
  input.oninput = () => { button.disabled = !cleanMessage(input.value); };
  root.querySelector("form")!.onsubmit = (event) => {
    event.preventDefault();
    const text = cleanMessage(input.value);
    if (!text) return;
    send(text, !teamOption.hidden && teamOnly.checked);
    input.value = "";
    button.disabled = true;
    input.focus();
  };

  function append(text: string, author?: HTMLElement) {
    if (!text) return;
    const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 8;
    const row = document.createElement("div");
    if (author) row.append(author, " ");
    else row.className = "chat-notice";
    row.append(text);
    log.append(row);
    if (log.childElementCount > historyLimit) log.firstElementChild!.remove();
    if (box.open && atBottom) log.scrollTop = log.scrollHeight;
    if (!box.open && author) {
      unread++;
      badge.textContent = unreadLabel();
    }
  }

  return {
    clear() {
      box.open = false;
      unread = 0;
      badge.textContent = "";
      input.value = "";
      button.disabled = true;
      log.replaceChildren();
      this.team(false);
    },
    // Team messages reach only the author's team through the host.
    team(enabled: boolean) {
      // A private draft must never become a group message.
      if (!enabled && teamOnly.checked) {
        input.value = "";
        button.disabled = true;
      }
      teamOption.hidden = !enabled;
      if (!enabled) teamOnly.checked = false;
    },
    message(id: number, name: string, text: string, team = false) {
      const author = document.createElement("strong");
      author.textContent = playerName(id, name) + (team ? " · " + t("team") : "");
      author.style.color = playerColor(id);
      append(cleanMessage(text), author);
    },
    notice(text: string) { append(cleanMessage(text)); },
  };
}
