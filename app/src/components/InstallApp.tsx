import { useState } from "react";
import { createPortal } from "react-dom";
import { useLanguage } from "@/hooks/useLanguage";
import { useInstall } from "@/lib/install";
import { Download, X } from "lucide-react";

/** "Install the app": opens the phone's install window, or shows the steps when the browser has none. */
export default function InstallApp({ compact = false }: { compact?: boolean }) {
  const { t } = useLanguage();
  const { canPrompt, isIOS, isInstalled, prompt } = useInstall();
  const [help, setHelp] = useState(false);
  if (isInstalled) return null;

  const steps = isIOS
    ? ["Install iOS 1", "Install iOS 2", "Install iOS 3"]
    : ["Install Android 1", "Install Android 2", "Install Android 3"];

  return (
    <>
      <button type="button" onClick={() => (canPrompt ? prompt() : setHelp(true))} title={t("Install the app")}
        className={compact
          ? "w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-[#C8956C] hover:bg-[#C8956C]/10 transition-all"
          : "w-full flex items-center gap-3 p-3 rounded-xl border border-[#C8956C]/30 bg-[#C8956C]/10 text-left"}>
        {compact ? <Download className="w-[18px] h-[18px] flex-shrink-0" strokeWidth={1.5} /> : <img src="/icon-192.png" alt="" className="w-11 h-11" />}
        <span className="flex-1 min-w-0">
          <span className={compact ? "font-medium" : "block text-sm font-semibold text-white"}>{t("Install the app")}</span>
          {!compact && <span className="block text-xs text-white/50">{t("Install subtitle")}</span>}
        </span>
        {!compact && <Download className="w-5 h-5 text-[#C8956C]" />}
      </button>

      {/* In <body>: the sliding menu would otherwise trap this window inside itself. */}
      {help && createPortal(
        <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/70 p-3" onClick={() => setHelp(false)}>
          <div className="w-full max-w-sm bg-[#1A1A1A] border border-white/[0.10] rounded-2xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3 mb-4">
              <img src="/icon-192.png" alt="" className="w-12 h-12" />
              <h3 className="flex-1 text-base font-semibold text-white font-sans">{t("Install the app")}</h3>
              <button type="button" onClick={() => setHelp(false)} aria-label={t("Close")} className="w-8 h-8 rounded-full bg-white/[0.06] flex items-center justify-center text-white/60"><X className="w-4 h-4" /></button>
            </div>
            <ol className="space-y-3">
              {steps.map((s, i) => (
                <li key={s} className="flex gap-3 text-sm text-white/80">
                  <span className="w-6 h-6 rounded-full bg-[#C8956C] text-white text-xs font-semibold flex items-center justify-center shrink-0">{i + 1}</span>
                  <span className="pt-0.5">{t(s)}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
