import { useState } from "react";
import { useLanguage } from "@/hooks/useLanguage";
import { trpc } from "@/providers/trpc";
import { useStores } from "@/hooks/useStores";
import { Plus, Search, UserPlus, Copy, Check, Pencil, KeyRound, UserX, UserCheck, X } from "lucide-react";

type Emp = {
  id: number; employeeId: string; name: string; email: string; phone: string | null;
  storeId: number | null; storeName: string | null; isActive: number; salesCount: number;
};

const inputCls = "w-full h-10 px-3 bg-[#0A0A0A] border border-white/[0.12] rounded-lg text-sm text-white focus:outline-none focus:border-[#C8956C]/50";
const EMPTY = { name: "", email: "", password: "", storeId: 0, phone: "" };

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 bg-black/70" onClick={onClose}>
      <div className="bg-[#1E1E1E] border border-white/[0.10] rounded-xl w-full max-w-md p-6 max-h-[90dvh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-medium text-white">{title}</h3>
          <button onClick={onClose} className="text-white/50 hover:text-white"><X className="w-5 h-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export default function Employees() {
  const { t } = useLanguage();
  const [search, setSearch] = useState("");
  const [showInactive, setShowInactive] = useState(false);
  const [mode, setMode] = useState<null | "create" | "edit" | "password">(null);
  const [target, setTarget] = useState<Emp | null>(null);
  const stores = useStores();
  const [form, setForm] = useState(EMPTY);
  const [newPassword, setNewPassword] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.employee.list.useQuery({ search: search || undefined, includeInactive: showInactive });
  const refresh = () => utils.employee.list.invalidate();
  const close = () => { setMode(null); setTarget(null); setForm(EMPTY); setNewPassword(""); };

  const createEmp = trpc.employee.create.useMutation({
    onSuccess: (e) => { close(); refresh(); setNotice(`${t("Employee created")}: ${e?.employeeId} — ${e?.email}`); },
  });
  const updateEmp = trpc.employee.update.useMutation({ onSuccess: () => { close(); refresh(); } });
  const resetPwd = trpc.employee.resetPassword.useMutation({
    onSuccess: () => { close(); setNotice(t("Password changed success")); },
  });

  const copy = (text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(text);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const openEdit = (e: Emp) => {
    setTarget(e);
    setForm({ name: e.name, email: e.email, password: "", storeId: e.storeId ?? 0, phone: e.phone ?? "" });
    setMode("edit");
  };

  const toggleActive = (e: Emp) => {
    const msg = e.isActive ? t("Deactivate confirm", { name: e.name }) : t("Reactivate confirm", { name: e.name });
    if (confirm(msg)) updateEmp.mutate({ id: e.id, isActive: e.isActive ? 0 : 1 });
  };

  const actionBtn = "w-8 h-8 flex items-center justify-center rounded-lg bg-white/[0.04] text-white/50 hover:text-white hover:bg-white/[0.10]";

  return (
    <div className="space-y-4">
      {notice && (
        <div className="flex items-center gap-3 px-4 py-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-sm text-emerald-400">
          <Check className="w-4 h-4 flex-shrink-0" /><span className="flex-1 break-all">{notice}</span>
          <button onClick={() => setNotice("")}><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
          <input type="search" placeholder={t("Search employees...")} value={search} onChange={(e) => setSearch(e.target.value)}
            className="w-full h-10 pl-10 pr-4 bg-[#141414] border border-white/[0.08] rounded-lg text-sm text-white placeholder:text-white/25 focus:outline-none focus:border-[#C8956C]/30" />
        </div>
        <label className="h-10 px-3 flex items-center gap-2 text-sm text-white/60 bg-[#141414] border border-white/[0.08] rounded-lg cursor-pointer">
          <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} className="accent-[#C8956C]" />
          {t("Show inactive")}
        </label>
        <button onClick={() => { setForm({ ...EMPTY, storeId: stores.shops[0]?.id ?? 0 }); setMode("create"); }}
          className="h-10 px-4 bg-[#C8956C] hover:bg-[#B8855C] text-white text-sm font-medium rounded-lg flex items-center justify-center gap-2">
          <Plus className="w-4 h-4" /> {t("Create Employee")}
        </button>
      </div>

      {isLoading ? (
        <div className="h-40 bg-[#141414] rounded-xl animate-pulse" />
      ) : !data || data.length === 0 ? (
        <div className="flex flex-col items-center py-16 text-white/30">
          <UserPlus className="w-12 h-12 mb-3" strokeWidth={1} />
          <p>{t("No employees yet")}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {(data as Emp[]).map((emp) => (
            <div key={emp.id} className={`bg-[#141414] border border-white/[0.06] rounded-xl p-4 ${emp.isActive ? "" : "opacity-50"}`}>
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-full bg-[#C8956C]/15 flex items-center justify-center text-[#C8956C] font-medium flex-shrink-0">
                  {emp.name.charAt(0).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm text-white font-medium truncate">{emp.name}</div>
                  <div className="text-xs text-white/40 truncate">{emp.email}</div>
                  {emp.phone && <div className="text-xs text-white/40">{emp.phone}</div>}
                </div>
                {!emp.isActive && <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-400/10 text-red-400">{t("Inactive")}</span>}
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-3">
                <button onClick={() => copy(emp.employeeId)}
                  className="inline-flex items-center gap-1.5 text-xs font-mono-id text-[#C8956C] bg-[#C8956C]/10 px-2 py-1 rounded hover:bg-[#C8956C]/20">
                  {emp.employeeId} {copiedId === emp.employeeId ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                </button>
                <span className="text-xs px-2 py-1 rounded-full bg-white/[0.06] text-white/60">{emp.storeName || "—"}</span>
                <span className="text-xs text-white/40">{emp.salesCount} {t("sales")}</span>
              </div>
              <div className="flex gap-2 mt-3 pt-3 border-t border-white/[0.06]">
                <button onClick={() => openEdit(emp)} className={actionBtn} title={t("Edit")}><Pencil className="w-4 h-4" /></button>
                <button onClick={() => { setTarget(emp); setMode("password"); }} className={actionBtn} title={t("Reset password")}><KeyRound className="w-4 h-4" /></button>
                <button onClick={() => toggleActive(emp)} className={`${actionBtn} ml-auto`} title={emp.isActive ? t("Deactivate") : t("Reactivate")}>
                  {emp.isActive ? <UserX className="w-4 h-4 text-red-400" /> : <UserCheck className="w-4 h-4 text-emerald-400" />}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {(mode === "create" || mode === "edit") && (
        <Modal title={mode === "create" ? t("Create Employee") : t("Edit")} onClose={close}>
          <div className="space-y-4">
            <div>
              <label className="block text-sm text-white/60 mb-1.5">{t("Name")} *</label>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="block text-sm text-white/60 mb-1.5">{t("Email")} *</label>
              <input type="email" autoCapitalize="none" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} />
            </div>
            {mode === "create" && (
              <div>
                <label className="block text-sm text-white/60 mb-1.5">{t("Password")} * ({t("Password too short")})</label>
                <input type="text" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className={inputCls} />
              </div>
            )}
            <div>
              <label className="block text-sm text-white/60 mb-1.5">{t("Store")} *</label>
              <select value={form.storeId} onChange={(e) => setForm({ ...form, storeId: Number(e.target.value) })} className={inputCls}>
                <option value={0} disabled>—</option>
                {stores.shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm text-white/60 mb-1.5">{t("Phone")}</label>
              <input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} />
            </div>
          </div>
          <div className="flex gap-3 mt-6">
            <button onClick={close} className="flex-1 h-10 border border-white/[0.12] text-white/60 rounded-lg text-sm hover:text-white">{t("Cancel")}</button>
            {mode === "create" ? (
              <button onClick={() => createEmp.mutate(form)}
                disabled={createEmp.isPending || !form.storeId || !form.name.trim() || !form.email.trim() || form.password.length < 8}
                className="flex-1 h-10 bg-[#C8956C] text-white rounded-lg text-sm font-medium hover:bg-[#B8855C] disabled:opacity-50">
                {createEmp.isPending ? t("Loading") : t("Create")}
              </button>
            ) : (
              <button onClick={() => target && updateEmp.mutate({ id: target.id, name: form.name, email: form.email, storeId: form.storeId, phone: form.phone })}
                disabled={updateEmp.isPending || !form.storeId || !form.name.trim() || !form.email.trim()}
                className="flex-1 h-10 bg-[#C8956C] text-white rounded-lg text-sm font-medium hover:bg-[#B8855C] disabled:opacity-50">
                {updateEmp.isPending ? t("Loading") : t("Save")}
              </button>
            )}
          </div>
          {(createEmp.error || updateEmp.error) && (
            <p className="mt-3 text-sm text-red-400">{createEmp.error?.message || updateEmp.error?.message}</p>
          )}
        </Modal>
      )}

      {mode === "password" && target && (
        <Modal title={`${t("Reset password")} — ${target.name}`} onClose={close}>
          <label className="block text-sm text-white/60 mb-1.5">{t("New Password")} ({t("Password too short")})</label>
          <input type="text" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={inputCls} />
          <div className="flex gap-3 mt-6">
            <button onClick={close} className="flex-1 h-10 border border-white/[0.12] text-white/60 rounded-lg text-sm hover:text-white">{t("Cancel")}</button>
            <button onClick={() => resetPwd.mutate({ id: target.id, newPassword })}
              disabled={resetPwd.isPending || newPassword.length < 8}
              className="flex-1 h-10 bg-[#C8956C] text-white rounded-lg text-sm font-medium hover:bg-[#B8855C] disabled:opacity-50">
              {resetPwd.isPending ? t("Loading") : t("Save")}
            </button>
          </div>
          {resetPwd.error && <p className="mt-3 text-sm text-red-400">{resetPwd.error.message}</p>}
        </Modal>
      )}

      {updateEmp.error && !mode && <p className="text-sm text-red-400">{updateEmp.error.message}</p>}
    </div>
  );
}
