import { importLibrary, setOptions } from "@googlemaps/js-api-loader";
import type { Point } from "./game.ts";
import { locale, t } from "./i18n.ts";

const key = import.meta.env.VITE_GOOGLE_MAPS_KEY?.trim();
export const hasStreet = Boolean(key);
export class StreetError extends Error {}

export async function checkQuota(reserve: boolean) {
  const unavailable = new StreetError(
    t("De dagteller is niet bereikbaar. Street View blijft uit. Probeer het later opnieuw."),
  );
  try {
    const response = await fetch("/api/quota", {
      method: reserve ? "POST" : "GET",
      headers: { "X-Somewhere": "1" },
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (response.status === 429)
      throw new StreetError(
        t("De daglimiet is bereikt. Probeer het na middernacht in Californië opnieuw."),
      );
    if (!response.ok) throw unavailable;
    const usage = await response.json();
    if (usage.allowed !== true || !Number.isInteger(usage.remaining))
      throw unavailable;
    return t("Vandaag nog {remaining} van {limit} rondes", { remaining: usage.remaining, limit: usage.limit });
  } catch (error) {
    throw error instanceof StreetError ? error : unavailable;
  }
}

let configured = false;

async function lookup(target: Point | string, withMap: boolean) {
  if (!configured) {
    setOptions({ key, language: locale.split("-")[0] });
    configured = true;
  }
  await Promise.all([
    importLibrary("streetView"),
    ...(withMap ? [importLibrary("maps"), importLibrary("marker")] : []),
  ]);
  const service = new google.maps.StreetViewService();
  const { data } = await service.getPanorama(typeof target === "string"
    ? { pano: target }
    : {
        location: { lat: target.lat, lng: target.lng },
        radius: 800,
        sources: [google.maps.StreetViewSource.OUTDOOR],
      });
  const pano = data.location?.pano;
  const actual = data.location?.latLng?.toJSON();
  if (!pano || !actual || (typeof target === "string" && target !== pano))
    throw new StreetError(t("Het startpanorama is niet beschikbaar."));
  return { pano, actual, captured: data.imageDate };
}

// Each player must reserve locally, even when looking up a shared panorama ID.
export async function prepareStreet(target: Point | string, withMap = false) {
  if (!hasStreet) throw new StreetError(t("Deze speler heeft geen lokale Street View-sleutel."));
  await checkQuota(true);
  let timer: number | undefined;
  try {
    const failure = new Promise<never>((_, reject) => {
      const gm_authFailure = () => reject(new StreetError(t("Controleer je Maps-sleutel en facturering.")));
      Object.assign(window, { gm_authFailure });
      timer = window.setTimeout(
        () => reject(new StreetError(t("Street View reageert niet. Probeer het later opnieuw."))), 20000,
      );
    });
    return await Promise.race([lookup(target, withMap), failure]);
  } catch (error) {
    if (error instanceof StreetError) throw error;
    throw new StreetError(t("Street View kon het startbeeld niet laden. Controleer je verbinding en Maps-sleutel."));
  } finally {
    clearTimeout(timer);
  }
}

export const streetOptions: google.maps.StreetViewPanoramaOptions = {
  motionTracking: false,
  motionTrackingControl: false,
  imageDateControl: false,
  addressControl: false,
  showRoadLabels: false,
  enableCloseButton: false,
  fullscreenControl: false,
};

export type StreetView = { pano: string; heading: number; pitch: number; zoom: number };

export function showStreet(root: HTMLElement, pano: string) {
  const container = document.createElement("div");
  container.style.height = "clamp(240px, 42svh, 540px)";
  container.style.isolation = "isolate";
  root.replaceChildren(container);
  const street = new google.maps.StreetViewPanorama(container, {
    ...streetOptions, pano, pov: { heading: 0, pitch: 0 }, zoom: 1, visible: true,
  });
  return {
    view(): StreetView {
      const { heading, pitch } = street.getPov();
      return { pano: street.getPano(), heading, pitch, zoom: street.getZoom() };
    },
    follow({ pano, heading, pitch, zoom }: StreetView) {
      if (typeof pano !== "string" || !pano || pano.length > 512 ||
          ![heading, pitch, zoom].every(Number.isFinite) ||
          Math.abs(pitch) > 90 || zoom < 0 || zoom > 10) return;
      if (pano !== street.getPano()) street.setPano(pano);
      street.setPov({ heading, pitch });
      street.setZoom(zoom);
    },
    close() {
      street.setVisible(false);
      container.remove();
    },
  };
}
