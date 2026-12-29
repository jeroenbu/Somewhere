import { localize, t } from "./i18n/i18n.ts";

// The local server compares this checkout with origin/main; the static build has no server to ask.
export async function showUpdates(menu: HTMLElement) {
  if (!import.meta.env.DEV || menu.querySelector(".update-notice")) return;
  let behind: unknown;
  try {
    const response = await fetch("/api/updates", { headers: { "X-Somewhere": "1" }, cache: "no-store" });
    if (response.status !== 200) return;
    ({ behind } = await response.json());
  } catch {
    return;
  }
  if (typeof behind !== "number" || !Number.isInteger(behind) || behind < 1) return;
  if (menu.querySelector(".update-notice")) return;
  const notice = document.createElement("p");
  notice.className = "update-notice";
  notice.setAttribute("role", "status");
  localize(notice, () => {
    const code = (text: string) => {
      const node = document.createElement("code");
      node.textContent = text;
      return node;
    };
    const commands: Record<string, () => Node> = { pull: () => code("git pull"), install: () => code("npm ci") };
    const steps = t("Stop de server, voer {pull} en {install} uit en start opnieuw.")
      .split(/(\{\w+\})/)
      .map(part => commands[part.slice(1, -1)]?.() ?? part);
    notice.replaceChildren(
      t(behind === 1 ? "Er staat nieuwere code op GitHub (1 commit)." : "Er staat nieuwere code op GitHub ({n} commits).", { n: behind as number }),
      " ", ...steps,
    );
  });
  menu.querySelector("h1")!.after(notice);
}
