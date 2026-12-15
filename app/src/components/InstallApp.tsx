import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useLanguage } from "@/hooks/useLanguage";
import { useInstall } from "@/lib/install";
import { Download, X } from "lucide-react";

const LATER_KEY = "gs_install_later";
const ASK_AGAIN_MS = 24 * 60 * 60 * 1000;

/** One tap when the browser can install directly, otherwise the steps for this phone. */
function InstallWindow({ onClose, closeLabel }: { onClose: () => void; closeLabel: string }) {
  const { t } = useLanguage();
  const { canPrompt, isIOS, prompt } = useInstall();
  const steps = isIOS
    ? ["Install iOS 1", "Install iOS 2", "Install iOS 3"]
    : ["Install Android 1", "Install Android 2", "Install Android 3"];

  // In <body>: the sliding menu would otherwise trap this window inside itself.
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/70 p-3" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={t("Install the app")} onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm bg-[#1A1A1A] border border-white/[0.10] rounded-2xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-3 mb-4">
          <img src="/icon-192.png" alt="" className="w-14 h-14" />
          <div className="flex-1 min-w-0">
            <h3 className="text-base font-semibold text-white font-sans">{t("Install the app")}</h3>
            <p className="text-xs text-white/50">{t("Install subtitle")}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={t("Close")} className="w-8 h-8 rounded-full bg-white/[0.06] flex items-center justify-center text-white/60 shrink-0"><X className="w-4 h-4" /></button>
        </div>
        {canPrompt ? (
          <button type="button" onClick={async () => { await prompt(); onClose(); }}
            className="w-full h-12 bg-[#C8956C] hover:bg-[#B8855C] text-white rounded-lg text-sm font-semibold flex items-center justify-center gap-2">
            <Download className="w-4 h-4" />{t("Install now")}
          </button>
        ) : (
          <ol className="space-y-3">
            {steps.map((s, i) => (
              <li key={s} className="flex gap-3 text-sm text-white/80">
                <span className="w-6 h-6 rounded-full bg-[#C8956C] text-white text-xs font-semibold flex items-center justify-center shrink-0">{i + 1}</span>
                <span className="pt-0.5">{t(s)}</span>
              </li>
            ))}
          </ol>
        )}
        <button type="button" onClick={onClose} className="w-full h-10 mt-3 text-sm text-white/50">{closeLabel}</button>
      </div>
    </div>,
    document.body,
  );
}

/** Asks by itself when the site is opened on a phone or tablet; "Later" hides it for a day. */
export function InstallPopup() {
  const { t } = useLanguage();
  const { isInstalled } = useInstall();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!window.matchMedia("(pointer: coarse)").matches) return;
    if (Date.now() - Number(localStorage.getItem(LATER_KEY) ?? 0) < ASK_AGAIN_MS) return;
    const timer = setTimeout(() => setOpen(true), 1500);
    return () => clearTimeout(timer);
  }, []);

  if (!open || isInstalled) return null;
  const close = () => {
    localStorage.setItem(LATER_KEY, String(Date.now()));
    setOpen(false);
  };
  return <InstallWindow onClose={close} closeLabel={t("Later")} />;
}

/** "Install the app" button for the login page and the menu. */
export default function InstallApp({ compact = false }: { compact?: boolean }) {
  const { t } = useLanguage();
  const { canPrompt, isInstalled, prompt } = useInstall();
  const [help, setHelp] = useState(false);
  if (isInstalled) return null;

  return (
    <>
      <button type="button" onClick={() => (canPrompt ? prompt() : setHelp(true))} title={t("Install the app")}
        className={compact
          ? "w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-[#C8956C] hover:bg-[#C8956C]/10 transition-all"
          : "w-full flex items-center gap-3 p-3 rounded-xl border border-[#C8956C]/30 bg-[#C8956C]/10 text-left"}>
        {compact ? <Download className="w-[18px] h-[18px] flex-shrink-0" strokeWidth={1.5} /> : <img src="/icon-192.png" alt="" className="w-11 h-11" />}
        <span className="flex-1 min-w-0 text-left">
          <span className={compact ? "font-medium" : "block text-sm font-semibold text-white"}>{t("Install the app")}</span>
          {!compact && <span className="block text-xs text-white/50">{t("Install subtitle")}</span>}
        </span>
        {!compact && <Download className="w-5 h-5 text-[#C8956C]" />}
      </button>
      {help && <InstallWindow onClose={() => setHelp(false)} closeLabel={t("Close")} />}
    </>
  );
}
