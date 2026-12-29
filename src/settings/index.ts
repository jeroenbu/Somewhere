import { explainChoice, movementHelp } from "../choice-help.ts";
import { languageKey, localize, preferredLanguage, setLanguage } from "../i18n/i18n.ts";
import { HandoverError, handoverWait, withHandover } from "./handover.ts";
import { recoveryKey, settingsKey } from "./keys.ts";
import { label } from "./labels.ts";
import { choices, ConflictError, defaults, exportData, previewImport, recoverImport, RecoverySpaceError,
  RollbackError, validPreferences, type Preferences } from "./storage.ts";
import "./settings.css";

// Check the file size before allocating a large string or parsing JSON.
const maxImportBytes = 16 * 1024 * 1024;

// Keep the final snapshot check, journal and replacement in one critical
// section. Never hold a lock while waiting for a file or user consent.
// A task that may change storage passes `writes` so the next holder waits for it.
function withBackupLock<T>(task: () => T | Promise<T>, writes = false): Promise<T> {
  return withHandover(() => task(), { writes });
}

function readPreferences(): Preferences {
  const raw = localStorage.getItem(settingsKey);
  if (raw === null) return defaults;
  const data = JSON.parse(raw);
  if (!validPreferences(data)) throw Error("Invalid settings");
  return data;
}

export function preferences(): Preferences {
  try { return readPreferences(); } catch { return defaults; }
}

function applyPreferences() {
  const settings = preferences();
  applyTheme();
  for (const id of ["rounds", "movement"] as const) {
    const control = document.querySelector<HTMLSelectElement>("#" + id);
    if (control) control.value = String(settings[id]);
  }
}

// Without a current shared counter (IndexedDB unavailable, a tab still running
// an older version, or a writer that has gone), give a finished writer's
// journal removal time to arrive before rolling the journal back.
function journalRemoved() {
  return new Promise<void>(resolve => {
    function done() {
      clearTimeout(timer);
      window.removeEventListener("storage", changed);
      resolve();
    }
    function changed(event: StorageEvent) {
      if (event.storageArea === localStorage && (event.key === recoveryKey || event.key === null)
        && event.newValue === null) done();
    }
    const timer = setTimeout(done, handoverWait);
    window.addEventListener("storage", changed);
  });
}

// Under the lock, once the previous writer's changes have arrived or it has
// gone, a remaining journal belongs to an interrupted transfer.
async function recoverAtStartup() {
  await withHandover(async handover => {
    if (handover !== "current" && localStorage.getItem(recoveryKey) !== null) await journalRemoved();
    recoverImport(localStorage);
  }, { writes: true, late: true });
}

async function resumeImport(refreshHistory: () => void) {
  try {
    if (localStorage.getItem(recoveryKey) === null) return;
    await recoverAtStartup();
  } catch {
    // Keep solo play available when browser storage is disabled.
    let pending = false;
    try { pending = localStorage.getItem(recoveryKey) !== null; } catch { /* Storage blocked. */ }
    if (pending) {
      const warning = document.createElement("p");
      warning.className = "log-warning";
      warning.setAttribute("role", "alert");
      localize(warning, () => { warning.textContent = label("rollback"); });
      document.body.append(warning);
    }
    return;
  }
  // The writer may have committed while we waited. Refresh the two values
  // read at module evaluation before opening the route, without a second navigation.
  const picker = document.querySelector<HTMLSelectElement>("#language")!;
  picker.value = preferredLanguage();
  setLanguage(picker.value);
  refreshHistory();
}

export async function initSettings(refreshHistory: () => void) {
  await resumeImport(refreshHistory);
  initThemes();
  applyPreferences();
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (preferences().theme === "system") applyTheme();
  });
}

function savePreferences(updated: Preferences) {
  if (localStorage.getItem(recoveryKey) !== null) throw new RollbackError();
  localStorage.setItem(settingsKey, JSON.stringify(updated));
}

function initThemes() {
  const group = document.getElementById("themes")!;
  const warning = document.getElementById("theme-warning")!;
  localize(warning, () => { warning.textContent = label("storage"); });
  localize(group, () => group.setAttribute("aria-label", label("theme")));
  const icons = {
    system: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 17v3m-4 0h8"/>',
    light: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
    dark: '<path d="M20.7 14A9 9 0 0 1 10 3.3 9 9 0 1 0 20.7 14Z"/>',
  };
  for (const theme of choices.theme) {
    const button = document.createElement("button");
    button.type = "button";
    button.value = theme;
    button.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[theme]}</svg>`;
    localize(button, () => button.setAttribute("aria-label", label("theme") + " · " + label(theme)));
    button.onclick = () => {
      try {
        savePreferences({ ...readPreferences(), theme });
        applyTheme();
        warning.hidden = true;
      } catch { warning.hidden = false; }
    };
    group.append(button);
  }
}

function applyTheme() {
  const { theme } = preferences();
  for (const button of document.querySelectorAll<HTMLButtonElement>("#themes button")) {
    button.setAttribute("aria-pressed", String(button.value === theme));
  }
  document.documentElement.dataset.theme = theme === "system"
    ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : theme;
}

export function openSettings(root: HTMLElement): void {
  const picker = document.querySelector<HTMLSelectElement>("#language")!;
  localize(root, () => {
    const settings = preferences();
    const options = (values: readonly Preferences["movement"][]) =>
      values.map(value => `<option value="${value}">${label(value)}</option>`).join("");
    root.innerHTML = `<section class="preferences">
      <h1>${label("title")}</h1>
      <div class="choices">
        <label>${label("rounds")}<select id="pref-rounds"></select></label>
        <label>${label("movement")}<select id="pref-movement">${options(choices.movement)}</select></label>
      </div>
      <label class="tick"><input id="pref-large" type="checkbox">${label("large")}</label>
      <p role="alert"></p>
      <h2>${label("backup")}</h2>
      <p>${label("privacy")}</p>
      <button id="backup-download">${label("download")}</button>
      <label>${label("upload")}<input type="file" id="backup-file" accept=".json,application/json"></label>
      <p role="status"></p>
      <div class="preview" hidden>
        <strong>${label("compare")}</strong><ul></ul>
        <label class="tick"><input type="checkbox"><span></span></label>
        <button id="backup-apply" class="action" disabled>${label("apply")}</button>
        <button id="backup-cancel">${label("cancel")}</button>
      </div>
    </section>`;
    const get = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
    const select = (name: string) => get<HTMLSelectElement>("#pref-" + name);
    const warning = get('[role="alert"]');
    try { readPreferences(); } catch { warning.textContent = label("storage"); }
    try {
      const pending = localStorage.getItem(recoveryKey);
      if (pending !== null) {
        const discard = document.createElement("button");
        discard.textContent = label("discard");
        discard.onclick = async () => {
          if (!window.confirm(label("discardWarning"))) return;
          try {
            await withBackupLock(() => {
              if (!discard.isConnected || localStorage.getItem(recoveryKey) !== pending) throw new ConflictError();
              localStorage.removeItem(recoveryKey);
            }, true);
            location.reload();
          } catch (error) { warning.textContent = label(error instanceof HandoverError ? "busy" : "rollback"); }
        };
        warning.after(discard);
        warning.textContent = label("rollback");
      }
    } catch { warning.textContent = label("storage"); }
    for (const n of choices.rounds) select("rounds").add(new Option(String(n), String(n)));
    for (const key of ["rounds", "movement"] as const) select(key).value = String(settings[key]);
    explainChoice(select("rounds"), "rounds");
    explainChoice(select("movement"), movementHelp);
    const large = get<HTMLInputElement>("#pref-large");
    explainChoice(large, "large");
    large.checked = settings.largeMap;
    function save() {
      const updated = { theme: preferences().theme, movement: select("movement").value,
        rounds: Number(select("rounds").value), largeMap: large.checked };
      if (!validPreferences(updated)) return;
      try {
        savePreferences(updated);
        applyPreferences();
        warning.textContent = "";
      } catch { warning.textContent = label("storage"); }
    }
    for (const key of ["rounds", "movement"]) select(key).onchange = save;
    large.onchange = save;

    const status = get('[role="status"]');
    const input = get<HTMLInputElement>("#backup-file");
    const preview = get(".preview");
    const consent = get<HTMLInputElement>(".preview input");
    const confirm = get<HTMLButtonElement>("#backup-apply");
    consent.onchange = () => { confirm.disabled = !consent.checked; };
    get("#backup-download").onclick = async () => {
      try {
        let skipped = 0;
        const json = await withBackupLock(() => exportData(localStorage, count => {
          skipped = count;
          return true;
        }));
        if (skipped && !window.confirm(label("partial").replace("{n}", String(skipped)))) return;
        const file = new Blob([json], { type: "application/json" });
        const link = document.createElement("a");
        link.href = URL.createObjectURL(file);
        link.download = skipped ? "somewhere-partial.json" : "somewhere.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        status.textContent = "";
      } catch (error) { status.textContent = label(error instanceof HandoverError ? "busy" : "storage"); }
    };
    function reset() {
      preview.hidden = confirm.disabled = true;
      consent.checked = false;
      confirm.onclick = null;
      status.textContent = "";
    }
    get("#backup-cancel").onclick = () => { reset(); input.value = ""; input.focus(); };
    input.onchange = async () => {
      reset();
      const file = input.files?.[0];
      if (!file) return;
      if (file.size > maxImportBytes) {
        input.value = "";
        status.textContent = label("tooLarge");
        return;
      }
      try {
        const raw = await file.text();
        if (input.files?.[0] !== file || !input.isConnected) return;
        const { atlasOnly, before, after, apply } = await withBackupLock(() => previewImport(localStorage, raw));
        if (input.files?.[0] !== file || !input.isConnected) return;
        const list = get(".preview ul");
        list.replaceChildren();
        function row(key: Parameters<typeof label>[0], from: string | number, to: string | number) {
          const li = document.createElement("li");
          li.textContent = `${label(key)} · ${from} → ${to}`;
          list.append(li);
        }
        row("visits", before.visits, after.visits);
        if (before.unreadable) row("unreadable", before.unreadable, after.unreadable);
        if (!atlasOnly) {
          for (const key of ["journal", "quiz", "lists", "favourites", "best", "history", "language"] as const) row(key, before[key], after[key]);
          for (const key of ["theme", "movement"] as const) row(key, label(before.settings[key]), label(after.settings[key]));
          row("rounds", before.settings.rounds, after.settings.rounds);
          row("large", before.settings.largeMap ? "✓" : "–", after.settings.largeMap ? "✓" : "–");
        }
        get(".preview span").textContent = label(atlasOnly ? "migrate" : "replace");
        preview.hidden = false;
        confirm.onclick = async () => {
          if (!consent.checked) return;
          reset();
          input.value = "";
          input.disabled = true;
          try {
            await withBackupLock(() => {
              if (!input.isConnected) throw new ConflictError();
              apply();
            }, true);
          } catch (error) {
            status.textContent = label(error instanceof HandoverError ? "busyImport" : error instanceof RollbackError ? "rollback" : error instanceof ConflictError ? "conflict"
              : error instanceof RecoverySpaceError ? "space" : "failed");
            return;
          } finally { input.disabled = false; }
          if (!atlasOnly) {
            applyPreferences();
            const url = new URL(location.href);
            url.searchParams.delete("lang");
            history.replaceState(null, "", url);
            picker.value = localStorage.getItem(languageKey) ?? "nl";
            setLanguage(picker.value);
          }
          get('[role="status"]').textContent = label("done");
        };
      } catch (error) {
        if (input.files?.[0] !== file) return;
        input.value = "";
        status.textContent = label(error instanceof HandoverError ? "busy" : error instanceof RollbackError ? "rollback"
          : error instanceof DOMException ? "storage" : "invalid");
      }
    };
  });
}
