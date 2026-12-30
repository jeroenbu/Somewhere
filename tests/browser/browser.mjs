import { chromium } from "playwright-core";

// Headless Edge still creates a window per page, and Windows can list its tabs in Alt+Tab.
// The headless shell has no windows at all. Edge remains the fallback, so a fresh clone and CI need no download.
async function withoutWindows(start) {
  try {
    return await start({ headless: true });
  } catch (error) {
    if (!error.message.includes("Executable doesn't exist")) throw error;
    console.warn("Using Edge. Avoid its windows with: npx playwright-core install chromium-headless-shell");
    return start({ headless: true, channel: "msedge" });
  }
}
export const launch = () => withoutWindows(options => chromium.launch(options));
export const launchPersistent = profile => withoutWindows(options => chromium.launchPersistentContext(profile, options));
