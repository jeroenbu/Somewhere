import { localize, t } from "./i18n/i18n.ts";
import "./countdown.css";

const warning = 10;

// Two short impacts of a clock escapement. Excite the case with a noise burst,
// then let the wood and metal resonances die away independently.
function impact(context: AudioContext, tick: boolean) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.ceil(rate * 0.085), rate);
  const samples = buffer.getChannelData(0);
  const pitch = tick ? 1 : 0.73;
  for (let i = 0; i < samples.length; i++) {
    const time = i / rate;
    const phase = 2 * Math.PI * pitch * time;
    const click = (Math.random() * 2 - 1) * Math.exp(-time * 650);
    const caseSound = Math.sin(phase * 740) * Math.exp(-time * 115)
      + Math.sin(phase * 1930) * Math.exp(-time * 225)
      + Math.sin(phase * 3610) * Math.exp(-time * 380);
    samples[i] = 0.22 * (click + caseSound);
  }
  return buffer;
}

// A mechanical alarm hammer strikes a pair of bells in quick succession.
function alarm(context: AudioContext) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.ceil(rate * 1.15), rate);
  const samples = buffer.getChannelData(0);
  for (let strike = 0; strike < 6; strike++) {
    const start = Math.round(strike * 0.115 * rate);
    const frequency = strike % 2 ? 960 : 830;
    for (let i = start; i < samples.length; i++) {
      const t = (i - start) / rate;
      const phase = 2 * Math.PI * frequency * t;
      samples[i] += 0.18 * Math.min(1, t * 1200) * (Math.sin(phase) * Math.exp(-t * 10)
        + Math.sin(phase * 2.71) * Math.exp(-t * 18) + Math.sin(phase * 4.12) * Math.exp(-t * 32));
    }
  }
  return buffer;
}

export function countdown() {
  const root = document.createElement("div");
  root.className = "countdown";
  root.hidden = true;
  root.innerHTML = `<span role="timer"></span><button type="button">
    <svg viewBox="0 0 24 24" aria-hidden="true" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M3 9h4l5-4v14l-5-4H3Z"/>
      <path class="waves" d="M15 8q4 4 0 8M18 5q7 7 0 14"/>
      <path class="muted" d="M16 9l6 6m0-6-6 6"/>
    </svg></button>`;
  const display = root.querySelector("span")!;
  const button = root.querySelector("button")!;
  let context: AudioContext | undefined;
  let sounds: AudioBuffer[] = [];
  let enabled = true;
  let previous = 0;
  let wasAudible = false;
  let pulse: Animation | undefined;
  function label() {
    button.setAttribute("aria-label", t("Klokgeluid"));
    button.setAttribute("aria-pressed", String(enabled));
    button.title = t(enabled ? "Klokgeluid uitzetten" : "Klokgeluid aanzetten");
  }
  localize(button, label);

  // Called from the start/consent click, before asynchronous panorama loading.
  function prepare() {
    if (!enabled) return;
    try {
      if (!context) {
        context = new AudioContext();
        sounds = [impact(context, true), impact(context, false), alarm(context)];
      }
      if (context.state === "suspended") void context.resume().catch(() => {});
    } catch { button.disabled = true; }
  }
  button.onclick = () => {
    enabled = !enabled;
    prepare();
    label();
  };

  function update(seconds: number, audible = true) {
    if (previous && wasAudible && (seconds <= 0 || !audible)) play(2, 0.85);
    wasAudible = audible;
    if (seconds <= 0) return hide();
    if (root.hidden) label();
    root.hidden = false;
    button.hidden = !audible;
    if (seconds === previous) return;
    const counting = previous > seconds;
    previous = seconds;
    display.textContent = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
    pulse?.cancel();
    const level = Math.max(0, warning + 1 - seconds);
    root.style.setProperty("--urgency", (level * 100 / warning) + "%");
    if (level && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const strength = level / warning;
      pulse = root.animate([
        { boxShadow: "0 0 0 0 transparent" },
        { offset: 0.16, backgroundColor: `rgb(${145 + 65 * strength} 28 36)`,
          boxShadow: `0 0 ${10 + 20 * strength}px ${2 + 5 * strength}px rgb(255 42 28 / ${0.25 + 0.6 * strength})` },
        {},
      ], { duration: 540, easing: "ease-out" });
    }
    if (counting && audible) play(seconds % 2, 0.24 + 0.55 * level / warning);
  }

  function play(index: number, gain: number) {
    if (!enabled || context?.state !== "running" || document.hidden) return;
    const source = context.createBufferSource();
    source.buffer = sounds[index];
    const volume = context.createGain();
    volume.gain.value = gain;
    source.connect(volume).connect(context.destination);
    source.start();
  }

  function hide() {
    previous = 0;
    pulse?.cancel();
    root.hidden = true;
  }
  return { root, prepare, update, hide };
}
