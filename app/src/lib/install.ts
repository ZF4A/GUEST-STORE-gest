import { useSyncExternalStore } from "react";

/** Chrome/Edge event that lets a button on the page open the install window. */
type InstallPromptEvent = Event & { prompt: () => Promise<unknown> };

let deferred: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

// The event can fire before React renders, so it is captured as soon as this file loads.
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferred = e as InstallPromptEvent;
  notify();
});
window.addEventListener("appinstalled", () => {
  deferred = null;
  installed = true;
  notify();
});

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export function useInstall() {
  const canPrompt = useSyncExternalStore(subscribe, () => deferred !== null);
  const justInstalled = useSyncExternalStore(subscribe, () => installed);
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  // iPadOS identifies itself as a Mac, but with a touch screen.
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  const prompt = async () => {
    const e = deferred;
    if (!e) return;
    deferred = null; // the browser accepts each event only once
    notify();
    await e.prompt();
  };
  return { canPrompt, isIOS, isInstalled: standalone || justInstalled, prompt };
}
