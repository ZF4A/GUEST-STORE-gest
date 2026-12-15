import { useState, useRef, useMemo, useEffect } from "react";
import { useLanguage } from "@/hooks/useLanguage";
import { useStores } from "@/hooks/useStores";
import { trpc } from "@/providers/trpc";
import { formatFCFA, authHeaders } from "@/lib/format";
import {
  PRESET_COLORS, SIZE_PRESETS, SIZE_TYPE_LABEL, ARTICLE_KINDS, nearestColorName, stockBadge, variantName,
  type Product, type SizeType, type Variant,
} from "@/lib/catalog";
import Pager from "@/components/Pager";
import {
  Plus, Search, Package, X, Upload, ImageOff, Archive, ArchiveRestore, Trash2, Pencil, Check, Palette, Ruler, Camera, Pipette,
} from "lucide-react";

const inputCls = "w-full h-10 px-3 bg-[#0D0D0D] border border-white/[0.10] rounded-lg text-sm text-white placeholder:text-white/20 focus:outline-none focus:border-[#C8956C]/50";
const labelCls = "block text-xs font-medium text-white/60 mb-1.5";

const toStored = (s: string) => (s.trim() === "" ? null : Math.round(parseFloat(s) * 100));
const fromStored = (n: number | null | undefined) => (n == null ? "" : String(n / 100));

// ═════════════════════════════════════════════════════════════════════════════
// Image upload
// ═════════════════════════════════════════════════════════════════════════════
/** Phone photos are big: shrink to max 1600 px JPEG before upload (fast on mobile data). */
async function shrinkImage(file: File): Promise<File> {
  if (file.size < 600 * 1024 || file.type === "image/gif") return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob: Blob | null = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch { return file; }
}

function ImageField({ value, onChange, onLocal }: { value: string; onChange: (url: string) => void; onLocal?: (objectUrl: string | null) => void }) {
  const { t } = useLanguage();
  const ref = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function upload(original: File) {
    if (!original.type.startsWith("image/")) return;
    onLocal?.(URL.createObjectURL(original));
    const file = await shrinkImage(original);
    if (file.size > 5 * 1024 * 1024) { setErr(t("Image too large")); return; }
    setBusy(true); setErr("");
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await fetch("/api/upload", { method: "POST", body: fd, headers: authHeaders() });
      const json = await res.json().catch(() => ({}));
      if (json.url) onChange(json.url); else setErr(json.error || t("Error"));
    } catch { setErr(t("Error")); } finally { setBusy(false); }
  }

  return (
    <div>
      <div
        onClick={() => !busy && ref.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) upload(f); }}
        className="relative aspect-square w-full max-w-[220px] rounded-xl border-2 border-dashed border-white/[0.12] hover:border-[#C8956C]/40 bg-[#0D0D0D] cursor-pointer overflow-hidden"
      >
        {value ? (
          <>
            <img src={value} alt="" className="w-full h-full object-cover" />
            <button type="button" onClick={(e) => { e.stopPropagation(); onChange(""); onLocal?.(null); }}
              className="absolute top-2 right-2 w-7 h-7 bg-black/70 hover:bg-red-500 rounded-full flex items-center justify-center text-white">
              <X className="w-3.5 h-3.5" />
            </button>
            <div className="absolute bottom-2 left-2 px-2 py-1 bg-black/70 rounded text-[11px] text-white flex items-center gap-1"><Upload className="w-3 h-3" />{t("Change image")}</div>
          </>
        ) : busy ? (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-8 h-8 border-2 border-[#C8956C]/30 border-t-[#C8956C] rounded-full animate-spin" />
          </div>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/30 text-center p-3">
            <ImageOff className="w-7 h-7" strokeWidth={1.5} />
            <span className="text-xs">{t("Drag drop image")}<br />{t("Or click to browse")}</span>
          </div>
        )}
      </div>
      <input ref={ref} type="file" accept="image/*" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
      <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
      <button type="button" onClick={() => camRef.current?.click()} disabled={busy}
        className="mt-2 w-full max-w-[220px] h-10 rounded-lg bg-[#C8956C]/15 border border-[#C8956C]/40 text-[#C8956C] text-sm font-medium flex items-center justify-center gap-2 disabled:opacity-40">
        <Camera className="w-4 h-4" />{t("Take a photo")}
      </button>
      {err && <p className="mt-1.5 text-xs text-red-400">{err}</p>}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// Article info fields (shared by create and edit)
// ═════════════════════════════════════════════════════════════════════════════
type Info = {
  name: string; reference: string; categoryId: number; brand: string; description: string;
  price: string; costPrice: string; imageUrl: string; sizeType: SizeType;
};

function InfoFields({ info, setInfo, isEdit, onLocal }: { info: Info; setInfo: (f: (i: Info) => Info) => void; isEdit: boolean; onLocal?: (u: string | null) => void }) {
  const { t } = useLanguage();
  const { data: categories } = trpc.category.list.useQuery();
  const price = toStored(info.price);
  const cost = toStored(info.costPrice);
  const margin = price && cost !== null ? Math.round(((price - cost) / price) * 100) : null;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-[220px_1fr] gap-5">
      <ImageField value={info.imageUrl} onChange={(url) => setInfo((i) => ({ ...i, imageUrl: url }))} onLocal={onLocal} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2">
          <label className={labelCls}>{t("Name")} *</label>
          <input className={inputCls} value={info.name} onChange={(e) => setInfo((i) => ({ ...i, name: e.target.value }))} placeholder={t("Product name placeholder")} />
        </div>
        <div>
          <label className={labelCls}>{t("Reference")}</label>
          <input className={`${inputCls} font-mono-id uppercase`} value={info.reference}
            onChange={(e) => setInfo((i) => ({ ...i, reference: e.target.value }))}
            placeholder={isEdit ? "" : t("Automatic (GS-00001)")} />
        </div>
        <div>
          <label className={labelCls}>{t("Category")} *</label>
          <select className={`${inputCls} [color-scheme:dark]`} value={info.categoryId || ""} onChange={(e) => setInfo((i) => ({ ...i, categoryId: Number(e.target.value) }))}>
            <option value="">—</option>
            {categories?.map((c) => <option key={c.id} value={c.id}>{t(c.name)}</option>)}
          </select>
        </div>
        <div>
          <label className={labelCls}>{t("Brand")}</label>
          <input className={inputCls} value={info.brand} onChange={(e) => setInfo((i) => ({ ...i, brand: e.target.value }))} />
        </div>
        <div>
          <label className={labelCls}>{t("Sizes")}</label>
          <select className={`${inputCls} [color-scheme:dark]`} value={info.sizeType} onChange={(e) => setInfo((i) => ({ ...i, sizeType: e.target.value as SizeType }))}>
            {(Object.keys(SIZE_TYPE_LABEL) as SizeType[]).map((k) => <option key={k} value={k}>{t(SIZE_TYPE_LABEL[k])}</option>)}
          </select>
        </div>
        <div>
          <label className={labelCls}>{t("Selling price")} (FCFA) *</label>
          <input type="number" inputMode="decimal" min={0} className={inputCls} value={info.price} onChange={(e) => setInfo((i) => ({ ...i, price: e.target.value }))} />
        </div>
        <div>
          <label className={labelCls}>{t("Purchase price")} (FCFA)</label>
          <input type="number" inputMode="decimal" min={0} className={inputCls} value={info.costPrice} onChange={(e) => setInfo((i) => ({ ...i, costPrice: e.target.value }))} />
          {margin !== null && <p className={`text-[11px] mt-1 ${margin >= 0 ? "text-emerald-400" : "text-red-400"}`}>{t("Margin")}: {margin}% ({formatFCFA((price ?? 0) - (cost ?? 0))})</p>}
        </div>
        <div className="sm:col-span-2">
          <label className={labelCls}>{t("Description")}</label>
          <textarea rows={2} className={`${inputCls} h-auto py-2`} value={info.description} onChange={(e) => setInfo((i) => ({ ...i, description: e.target.value }))} />
        </div>
      </div>
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// Create: colour × size matrix
// ═════════════════════════════════════════════════════════════════════════════
// Tap the photo to add the colour under your finger
// ═════════════════════════════════════════════════════════════════════════════
function ColourFromPhoto({ src, onPick }: { src: string; onPick: (c: { name: string; hex: string }) => void }) {
  const { t } = useLanguage();
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [last, setLast] = useState<{ name: string; hex: string } | null>(null);

  const load = (img: HTMLImageElement) => {
    try {
      const c = document.createElement("canvas");
      const scale = Math.min(1, 600 / Math.max(img.naturalWidth, img.naturalHeight));
      c.width = Math.max(1, Math.round(img.naturalWidth * scale));
      c.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = c.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0, c.width, c.height);
      ctx.getImageData(0, 0, 1, 1); // throws if the image cannot be read
      canvas.current = c;
      setFailed(false);
    } catch { setFailed(true); }
  };

  const pick = (e: React.MouseEvent<HTMLImageElement>) => {
    const c = canvas.current;
    if (!c) return;
    const box = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - box.left) / box.width) * c.width);
    const y = Math.round(((e.clientY - box.top) / box.height) * c.height);
    const r = 3;
    const d = c.getContext("2d")!.getImageData(Math.max(0, x - r), Math.max(0, y - r), r * 2 + 1, r * 2 + 1).data;
    let R = 0, G = 0, B = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { R += d[i]; G += d[i + 1]; B += d[i + 2]; n++; }
    const hex = "#" + [R, G, B].map((v) => Math.round(v / n).toString(16).padStart(2, "0")).join("");
    const picked = { name: nearestColorName(hex), hex };
    setLast(picked);
    onPick(picked);
  };

  if (failed) return null;
  return (
    <div className="mb-3 flex gap-3 items-start">
      <img src={src} alt="" crossOrigin="anonymous" onLoad={(e) => load(e.currentTarget)} onError={() => setFailed(true)} onClick={pick}
        className="w-40 sm:w-48 rounded-xl border border-white/[0.10] cursor-crosshair touch-manipulation" />
      <div className="text-xs text-white/50 space-y-2 pt-1">
        <p className="flex items-center gap-1.5 text-white/70"><Pipette className="w-3.5 h-3.5 text-[#C8956C]" />{t("Tap the photo on each colour")}</p>
        {last && (
          <p className="flex items-center gap-1.5">
            <span className="w-4 h-4 rounded-full ring-1 ring-white/30" style={{ backgroundColor: last.hex }} />
            {t("Added")}: <span className="text-white">{last.name}</span>
          </p>
        )}
        <p className="text-white/30">{t("Wrong name? Untick it and type the right one below.")}</p>
      </div>
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
type Row = { key: string; colorName: string | null; colorHex: string | null; size: string | null; sku: string; barcode: string; price: string; quantity: string };

function CreateArticle({ onClose }: { onClose: () => void }) {
  const { t } = useLanguage();
  const stores = useStores();
  const utils = trpc.useUtils();
  const [info, setInfo] = useState<Info>({ name: "", reference: "", categoryId: 0, brand: "", description: "", price: "", costPrice: "", imageUrl: "", sizeType: "NONE" });
  const [colors, setColors] = useState<{ name: string; hex: string }[]>([]);
  const [sizes, setSizes] = useState<string[]>([]);
  const [customColor, setCustomColor] = useState({ name: "", hex: "#C8956C" });
  const [customSize, setCustomSize] = useState("");
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [receiveAt, setReceiveAt] = useState<number | "">("");
  const [supplier, setSupplier] = useState("");
  const [kind, setKind] = useState<string | null>(null);
  const [localPhoto, setLocalPhoto] = useState<string | null>(null);
  const [fillQty, setFillQty] = useState("");

  const create = trpc.product.create.useMutation({
    onSuccess: () => { utils.product.invalidate(); utils.category.list.invalidate(); onClose(); },
  });

  // Matrix = colours × sizes (either may be empty).
  const matrix: Row[] = useMemo(() => {
    const cs = colors.length ? colors : [null];
    const ss = sizes.length && info.sizeType !== "NONE" ? sizes : [null];
    const out: Row[] = [];
    for (const c of cs) for (const s of ss) {
      const key = `${c?.name ?? ""}|${s ?? ""}`;
      out.push(rows[key] ?? { key, colorName: c?.name ?? null, colorHex: c?.hex ?? null, size: s, sku: "", barcode: "", price: "", quantity: "" });
    }
    return out;
  }, [colors, sizes, rows, info.sizeType]);

  const setRow = (r: Row, patch: Partial<Row>) => setRows((all) => ({ ...all, [r.key]: { ...r, ...patch } }));
  const toggleColor = (c: { name: string; hex: string }) =>
    setColors((cur) => (cur.some((x) => x.name === c.name) ? cur.filter((x) => x.name !== c.name) : [...cur, c]));
  // Picking from the photo only adds (never removes) and keeps one entry per colour name.
  const addColor = (c: { name: string; hex: string }) =>
    setColors((cur) => (cur.some((x) => x.name === c.name) ? cur : [...cur, c]));
  const chooseKind = (k: (typeof ARTICLE_KINDS)[number]) => {
    setKind(k.key);
    setInfo((i) => ({ ...i, sizeType: k.sizeType }));
    setSizes([]);
  };
  const fillAll = () => {
    const q = fillQty.trim();
    if (!q) return;
    setRows((all) => { const next = { ...all }; for (const r of matrix) next[r.key] = { ...r, quantity: q }; return next; });
  };
  const toggleSize = (s: string) => setSizes((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]));

  const valid = !!info.name.trim() && !!info.categoryId && toStored(info.price) !== null;
  const totalQty = matrix.reduce((s, r) => s + (parseInt(r.quantity) || 0), 0);

  const submit = () => {
    if (!valid) return;
    create.mutate({
      name: info.name.trim(),
      reference: info.reference.trim() || null,
      categoryId: info.categoryId,
      brand: info.brand.trim() || null,
      description: info.description.trim() || null,
      price: toStored(info.price) ?? 0,
      costPrice: toStored(info.costPrice),
      imageUrl: info.imageUrl || null,
      sizeType: info.sizeType,
      variants: matrix.map((r) => ({
        colorName: r.colorName, colorHex: r.colorHex, size: r.size,
        sku: r.sku.trim() || null, barcode: r.barcode.trim() || null,
        price: toStored(r.price), quantity: parseInt(r.quantity) || 0,
      })),
      receiveAtStoreId: receiveAt === "" ? undefined : receiveAt,
      supplier: supplier.trim() || undefined,
    });
  };

  const presetSizes = SIZE_PRESETS[info.sizeType];

  return (
    <Sheet title={t("New article")} onClose={onClose}
      footer={
        <>
          <button onClick={onClose} className="flex-1 h-11 border border-white/[0.12] text-white/60 rounded-lg text-sm">{t("Cancel")}</button>
          <button onClick={submit} disabled={!valid || create.isPending}
            className="flex-[2] h-11 px-2 bg-[#C8956C] hover:bg-[#B8855C] text-white rounded-lg text-sm font-semibold disabled:opacity-40">
            {create.isPending ? t("Loading") : `${t("Register article")} · ${matrix.length} ${t("variants")} · ${totalQty} ${t("units")}`}
          </button>
        </>
      }>
      <Section title={t("What are you registering?")}>
        <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
          {ARTICLE_KINDS.map((k) => (
            <button key={k.key} type="button" onClick={() => chooseKind(k)}
              className={`flex flex-col items-center justify-center gap-1 h-20 rounded-xl border text-[11px] leading-tight text-center px-1 ${kind === k.key ? "bg-[#C8956C]/20 border-[#C8956C] text-white" : "border-white/[0.10] text-white/60 hover:border-white/25"}`}>
              <span className="text-2xl">{k.emoji}</span>{t(k.label)}
            </button>
          ))}
        </div>
      </Section>

      <Section title={t("Article information")}>
        <InfoFields info={info} setInfo={setInfo} isEdit={false} onLocal={setLocalPhoto} />
      </Section>

      <Section title={t("Colours")} icon={<Palette className="w-4 h-4" />}>
        {(localPhoto || info.imageUrl) && <ColourFromPhoto key={localPhoto ?? info.imageUrl} src={localPhoto ?? info.imageUrl} onPick={addColor} />}
        <div className="flex flex-wrap gap-1.5 mb-2">
          {[...PRESET_COLORS, ...colors.filter((c) => !PRESET_COLORS.some((p) => p.name === c.name))].map((c) => {
            const on = colors.some((x) => x.name === c.name);
            return (
              <button key={c.name} type="button" onClick={() => toggleColor(c)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs border ${on ? "bg-[#C8956C]/20 border-[#C8956C] text-white" : "border-white/[0.10] text-white/60"}`}>
                <span className="w-3 h-3 rounded-full ring-1 ring-white/20" style={{ backgroundColor: c.hex }} />{c.name}
                {on && <Check className="w-3 h-3" />}
              </button>
            );
          })}
        </div>
        <div className="flex gap-2">
          <input type="color" value={customColor.hex} onChange={(e) => setCustomColor((c) => ({ ...c, hex: e.target.value }))} className="w-10 h-10 rounded bg-transparent" />
          <input className={inputCls} placeholder={t("Other colour (name)")} value={customColor.name} onChange={(e) => setCustomColor((c) => ({ ...c, name: e.target.value }))} />
          <button type="button" disabled={!customColor.name.trim()}
            onClick={() => { toggleColor({ name: customColor.name.trim(), hex: customColor.hex }); setCustomColor({ name: "", hex: "#C8956C" }); }}
            className="h-10 px-3 rounded-lg bg-white/[0.06] text-white/70 disabled:opacity-30"><Plus className="w-4 h-4" /></button>
        </div>
        <p className="text-[11px] text-white/30 mt-1.5">{t("No colour selected = single colour article")}</p>
      </Section>

      {info.sizeType !== "NONE" && (
        <Section title={t("Sizes")} icon={<Ruler className="w-4 h-4" />}>
          <div className="flex flex-wrap gap-1.5 mb-2">
            {[...presetSizes, ...sizes.filter((s) => !presetSizes.includes(s))].map((s) => (
              <button key={s} type="button" onClick={() => toggleSize(s)}
                className={`min-w-[44px] h-9 px-2.5 rounded-lg text-sm border ${sizes.includes(s) ? "bg-[#C8956C] border-[#C8956C] text-white" : "border-white/[0.10] text-white/60"}`}>
                {s}
              </button>
            ))}
            {presetSizes.length > 0 && (
              <button type="button" onClick={() => setSizes(presetSizes.every((s) => sizes.includes(s)) ? [] : [...new Set([...sizes, ...presetSizes])])} className="h-9 px-3 text-xs text-[#C8956C]">
                {presetSizes.every((s) => sizes.includes(s)) ? t("None") : t("All")}
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <input className={inputCls} placeholder={t("Other size")} value={customSize} onChange={(e) => setCustomSize(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && customSize.trim()) { toggleSize(customSize.trim()); setCustomSize(""); } }} />
            <button type="button" disabled={!customSize.trim()} onClick={() => { toggleSize(customSize.trim()); setCustomSize(""); }}
              className="h-10 px-3 rounded-lg bg-white/[0.06] text-white/70 disabled:opacity-30"><Plus className="w-4 h-4" /></button>
          </div>
        </Section>
      )}

      <Section title={`${t("Variants and initial stock")} (${matrix.length})`}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <div>
            <label className={labelCls}>{t("Receive the stock at")}</label>
            <select className={`${inputCls} [color-scheme:dark]`} value={receiveAt} onChange={(e) => setReceiveAt(e.target.value ? Number(e.target.value) : "")}>
              <option value="">{stores.warehouse?.name ?? t("Warehouse")}</option>
              {stores.all.filter((s) => s.id !== stores.warehouse?.id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>{t("Supplier")}</label>
            <input className={inputCls} value={supplier} onChange={(e) => setSupplier(e.target.value)} />
          </div>
        </div>
        {matrix.length > 1 && (
          <div className="flex items-center gap-2 mb-2">
            <span className="text-xs text-white/50">{t("Same quantity for every variant")}</span>
            <input type="number" min={0} inputMode="numeric" value={fillQty} onChange={(e) => setFillQty(e.target.value)}
              className="w-20 h-9 px-2 bg-[#0D0D0D] border border-white/[0.10] rounded-lg text-sm text-white" />
            <button type="button" onClick={fillAll} disabled={!fillQty.trim()} className="h-9 px-3 rounded-lg bg-white/[0.06] text-xs text-white/80 disabled:opacity-30">{t("Apply")}</button>
          </div>
        )}
        <div className="border border-white/[0.08] rounded-xl overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-[11px] uppercase tracking-wider text-white/35 border-b border-white/[0.06]">
                <th className="text-left px-3 py-2 font-medium">{t("Variant")}</th>
                <th className="text-left px-3 py-2 font-medium">SKU</th>
                <th className="text-left px-3 py-2 font-medium">{t("Barcode")}</th>
                <th className="text-left px-3 py-2 font-medium">{t("Specific price")}</th>
                <th className="text-left px-3 py-2 font-medium">{t("Qty received")}</th>
              </tr>
            </thead>
            <tbody>
              {matrix.map((r) => (
                <tr key={r.key} className="border-b border-white/[0.04] last:border-0">
                  <td className="px-3 py-2 text-white whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5">
                      {r.colorHex && <span className="w-3 h-3 rounded-full ring-1 ring-white/20" style={{ backgroundColor: r.colorHex }} />}
                      {[r.colorName, r.size].filter(Boolean).join(" / ") || t("Standard")}
                    </span>
                  </td>
                  <td className="px-2 py-1.5"><input className={`${inputCls} h-9 font-mono-id uppercase`} placeholder={t("Auto")} value={r.sku} onChange={(e) => setRow(r, { sku: e.target.value })} /></td>
                  <td className="px-2 py-1.5"><input className={`${inputCls} h-9 font-mono-id`} inputMode="numeric" value={r.barcode} onChange={(e) => setRow(r, { barcode: e.target.value })} /></td>
                  <td className="px-2 py-1.5"><input type="number" min={0} className={`${inputCls} h-9`} placeholder={info.price || "—"} value={r.price} onChange={(e) => setRow(r, { price: e.target.value })} /></td>
                  <td className="px-2 py-1.5"><input type="number" min={0} inputMode="numeric" className={`${inputCls} h-9 w-24`} placeholder="0" value={r.quantity} onChange={(e) => setRow(r, { quantity: e.target.value })} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {create.error && <div className="text-sm text-red-400 bg-red-400/10 border border-red-400/20 px-3 py-2 rounded-lg">{create.error.message}</div>}
    </Sheet>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// Edit an existing article
// ═════════════════════════════════════════════════════════════════════════════
type VForm = { colorName: string; colorHex: string; size: string; sku: string; barcode: string; price: string };

function VariantFields({ f, setF, skuPlaceholder, pricePlaceholder }: { f: VForm; setF: (f: VForm) => void; skuPlaceholder: string; pricePlaceholder: string }) {
  const { t } = useLanguage();
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
      <div className="flex gap-1.5">
        <input type="color" value={f.colorHex} onChange={(e) => setF({ ...f, colorHex: e.target.value })} className="w-10 h-10 bg-transparent shrink-0" />
        <input className={inputCls} placeholder={t("Colour")} value={f.colorName} onChange={(e) => setF({ ...f, colorName: e.target.value })} />
      </div>
      <input className={inputCls} placeholder={t("Size")} value={f.size} onChange={(e) => setF({ ...f, size: e.target.value })} />
      <input className={`${inputCls} font-mono-id uppercase`} placeholder={skuPlaceholder} value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} />
      <input className={`${inputCls} font-mono-id`} placeholder={t("Barcode")} value={f.barcode} onChange={(e) => setF({ ...f, barcode: e.target.value })} />
      <input type="number" min={0} className={inputCls} placeholder={pricePlaceholder} value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} />
    </div>
  );
}

function VariantEditor({ v, productPrice, onDone }: { v: Variant; productPrice: number; onDone: () => void }) {
  const { t } = useLanguage();
  const utils = trpc.useUtils();
  const [f, setF] = useState<VForm>({
    colorName: v.colorName ?? "", colorHex: v.colorHex ?? "#888888", size: v.size ?? "",
    sku: v.sku, barcode: v.barcode ?? "", price: fromStored(v.priceOverride),
  });
  const update = trpc.variant.update.useMutation({ onSuccess: () => { utils.product.invalidate(); onDone(); } });

  return (
    <div className="p-3 border border-[#C8956C]/30 rounded-xl bg-[#0D0D0D] space-y-2 mb-3">
      <VariantFields f={f} setF={setF} skuPlaceholder="SKU" pricePlaceholder={`${t("Specific price")} (${productPrice / 100})`} />
      {update.error && <p className="text-xs text-red-400">{update.error.message}</p>}
      <div className="flex gap-2">
        <button onClick={() => update.mutate({
          id: v.id, colorName: f.colorName.trim() || null, colorHex: f.colorName.trim() ? f.colorHex : null,
          size: f.size.trim() || null, sku: f.sku.trim() || undefined, barcode: f.barcode.trim() || null, price: toStored(f.price),
        })} disabled={update.isPending} className="h-9 px-4 bg-[#C8956C] text-white text-sm rounded-lg disabled:opacity-40">{t("Save")}</button>
        <button onClick={onDone} className="h-9 px-3 text-sm text-white/50">{t("Cancel")}</button>
      </div>
    </div>
  );
}

function AddVariant({ productId, onDone }: { productId: number; onDone: () => void }) {
  const { t } = useLanguage();
  const utils = trpc.useUtils();
  const [f, setF] = useState<VForm>({ colorName: "", colorHex: "#C8956C", size: "", sku: "", barcode: "", price: "" });
  const add = trpc.variant.add.useMutation({ onSuccess: () => { utils.product.invalidate(); onDone(); } });
  return (
    <div className="p-3 border border-[#C8956C]/30 rounded-xl bg-[#0D0D0D] space-y-2">
      <VariantFields f={f} setF={setF} skuPlaceholder={`SKU (${t("Auto")})`} pricePlaceholder={t("Specific price")} />
      <p className="text-[11px] text-white/30">{t("New variant starts at 0. Add stock with an Arrival.")}</p>
      {add.error && <p className="text-xs text-red-400">{add.error.message}</p>}
      <div className="flex gap-2">
        <button disabled={add.isPending || (!f.colorName.trim() && !f.size.trim())} onClick={() => add.mutate({
          productId, colorName: f.colorName.trim() || null, colorHex: f.colorName.trim() ? f.colorHex : null,
          size: f.size.trim() || null, sku: f.sku.trim() || null, barcode: f.barcode.trim() || null, price: toStored(f.price),
        })} className="h-9 px-4 bg-[#C8956C] text-white text-sm rounded-lg disabled:opacity-40">{t("Add")}</button>
        <button onClick={onDone} className="h-9 px-3 text-sm text-white/50">{t("Cancel")}</button>
      </div>
    </div>
  );
}

function EditArticle({ id, onClose }: { id: number; onClose: () => void }) {
  const { t } = useLanguage();
  const stores = useStores();
  const utils = trpc.useUtils();
  const { data: p } = trpc.product.getById.useQuery({ id });
  const [info, setInfo] = useState<Info | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    if (p && !info) {
      setInfo({
        name: p.name, reference: p.reference, categoryId: p.categoryId, brand: p.brand ?? "", description: p.description ?? "",
        price: fromStored(p.price), costPrice: fromStored(p.costPrice), imageUrl: p.imageUrl ?? "", sizeType: p.sizeType as SizeType,
      });
    }
  }, [p, info]);

  const done = () => { utils.product.invalidate(); utils.category.list.invalidate(); };
  const update = trpc.product.update.useMutation({ onSuccess: () => { done(); onClose(); } });
  const setActive = trpc.product.setActive.useMutation({ onSuccess: () => { done(); onClose(); } });
  const del = trpc.product.delete.useMutation({ onSuccess: () => { done(); onClose(); } });
  const vActive = trpc.variant.setActive.useMutation({ onSuccess: done });
  const vDel = trpc.variant.delete.useMutation({ onSuccess: done });

  const err = update.error || setActive.error || del.error || vActive.error || vDel.error;
  const editingVariant = p?.variants.find((v) => v.id === editing) ?? null;

  return (
    <Sheet title={p ? `${p.reference} — ${p.name}` : t("Loading")} onClose={onClose}
      footer={p && info ? (
        <>
          <button onClick={() => setActive.mutate({ id, isActive: !p.isActive })}
            className="h-11 px-3 border border-white/[0.12] text-white/60 rounded-lg text-sm flex items-center gap-1.5" title={p.isActive ? t("Archive") : t("Restore")}>
            {p.isActive ? <Archive className="w-4 h-4" /> : <ArchiveRestore className="w-4 h-4" />}
            <span className="hidden sm:inline">{p.isActive ? t("Archive") : t("Restore")}</span>
          </button>
          <button onClick={() => { if (confirm(t("Delete product confirm", { name: p.name }))) del.mutate({ id }); }}
            className="h-11 w-11 flex items-center justify-center border border-red-500/30 text-red-400 rounded-lg" title={t("Delete")}>
            <Trash2 className="w-4 h-4" />
          </button>
          <button disabled={update.isPending || !info.name.trim() || !info.categoryId || toStored(info.price) === null}
            onClick={() => update.mutate({
              id, name: info.name.trim(), reference: info.reference.trim() || undefined, categoryId: info.categoryId,
              brand: info.brand.trim() || null, description: info.description.trim() || null,
              price: toStored(info.price) ?? 0, costPrice: toStored(info.costPrice), imageUrl: info.imageUrl || null, sizeType: info.sizeType,
            })}
            className="flex-1 h-11 bg-[#C8956C] hover:bg-[#B8855C] text-white rounded-lg text-sm font-semibold disabled:opacity-40">
            {update.isPending ? t("Loading") : t("Save")}
          </button>
        </>
      ) : null}>
      {!p || !info ? (
        <div className="h-40 bg-white/[0.03] rounded-xl animate-pulse" />
      ) : (
        <>
          {!p.isActive && <div className="text-sm text-amber-400 bg-amber-400/10 border border-amber-400/20 px-3 py-2 rounded-lg">{t("Archived article")}</div>}
          <Section title={t("Article information")}>
            <InfoFields info={info} setInfo={(f) => setInfo((i) => (i ? f(i) : i))} isEdit />
          </Section>

          <Section title={`${t("Variants")} (${p.variants.length}) · ${t("Total")}: ${p.total}`}>
            <div className="border border-white/[0.08] rounded-xl overflow-x-auto mb-3">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="text-[11px] uppercase tracking-wider text-white/35 border-b border-white/[0.06]">
                    <th className="text-left px-3 py-2 font-medium">{t("Variant")}</th>
                    <th className="text-left px-3 py-2 font-medium">SKU</th>
                    <th className="text-right px-3 py-2 font-medium">{t("Price")}</th>
                    {stores.all.map((s) => <th key={s.id} className="text-center px-2 py-2 font-medium">{s.name}</th>)}
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {p.variants.map((v) => (
                    <tr key={v.id} className={`border-b border-white/[0.04] last:border-0 ${v.isActive ? "" : "opacity-40"}`}>
                      <td className="px-3 py-2 text-white whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          {v.colorHex && <span className="w-3 h-3 rounded-full ring-1 ring-white/20" style={{ backgroundColor: v.colorHex }} />}
                          {variantName(v, t("Standard"))}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-white/60 font-mono-id text-xs">{v.sku}{v.barcode && <div className="text-white/30">{v.barcode}</div>}</td>
                      <td className="px-3 py-2 text-right text-white/80 whitespace-nowrap">{formatFCFA(v.price)}</td>
                      {stores.all.map((s) => (
                        <td key={s.id} className="px-2 py-2 text-center">
                          <span className={`text-[11px] px-1.5 py-0.5 rounded border ${stockBadge(v.stock[s.id] ?? 0)}`}>{v.stock[s.id] ?? 0}</span>
                        </td>
                      ))}
                      <td className="px-2 py-2 whitespace-nowrap text-right">
                        <button onClick={() => { setAdding(false); setEditing(v.id); }} className="p-1.5 text-white/40 hover:text-[#C8956C]" title={t("Edit")}><Pencil className="w-3.5 h-3.5" /></button>
                        <button onClick={() => vActive.mutate({ id: v.id, isActive: !v.isActive })} className="p-1.5 text-white/40 hover:text-white" title={v.isActive ? t("Archive") : t("Restore")}>
                          {v.isActive ? <Archive className="w-3.5 h-3.5" /> : <ArchiveRestore className="w-3.5 h-3.5" />}
                        </button>
                        <button onClick={() => { if (confirm(t("Delete color confirm", { name: variantName(v, t("Standard")) }))) vDel.mutate({ id: v.id }); }} className="p-1.5 text-white/40 hover:text-red-400" title={t("Delete")}>
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {editingVariant && <VariantEditor key={editingVariant.id} v={editingVariant} productPrice={p.price} onDone={() => setEditing(null)} />}
            {adding ? <AddVariant productId={p.id} onDone={() => setAdding(false)} /> : (
              <button onClick={() => { setEditing(null); setAdding(true); }} className="flex items-center gap-1 text-sm text-[#C8956C]"><Plus className="w-4 h-4" />{t("Add a variant")}</button>
            )}
            <p className="text-[11px] text-white/30 mt-3">{t("Stock changes: use Arrivals, Transfers or a correction in Stock.")}</p>
          </Section>

          {err && <div className="text-sm text-red-400 bg-red-400/10 border border-red-400/20 px-3 py-2 rounded-lg">{err.message}</div>}
        </>
      )}
    </Sheet>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// Layout helpers
// ═════════════════════════════════════════════════════════════════════════════
function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: React.ReactNode; footer: React.ReactNode }) {
  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="fixed inset-0 sm:inset-y-0 sm:left-auto sm:right-0 z-50 w-full sm:max-w-3xl bg-[#141414] sm:border-l border-white/[0.08] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <h2 className="text-base font-semibold text-white truncate pr-3">{title}</h2>
          <button onClick={onClose} className="w-8 h-8 rounded-full bg-white/[0.06] flex items-center justify-center text-white/60 shrink-0"><X className="w-4 h-4" /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">{children}</div>
        {footer && <div className="px-5 py-4 border-t border-white/[0.08] flex gap-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </>
  );
}

function Section({ title, icon, children }: { title: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="flex items-center gap-2 text-sm font-semibold text-white mb-3 font-sans">{icon && <span className="text-[#C8956C]">{icon}</span>}{title}</h3>
      {children}
    </section>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// Page
// ═════════════════════════════════════════════════════════════════════════════
export default function Products() {
  const { t } = useLanguage();
  const stores = useStores();
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState<number | undefined>();
  const [archived, setArchived] = useState(false);
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);

  const { data: categories } = trpc.category.list.useQuery();
  const { data, isLoading } = trpc.product.list.useQuery(
    { page, limit: 24, search: search || undefined, categoryId, includeArchived: archived },
    { placeholderData: (p) => p },
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
          <input type="search" placeholder={t("Search name, reference, SKU or barcode")} value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="w-full h-10 pl-10 pr-4 bg-[#141414] border border-white/[0.08] rounded-lg text-sm text-white placeholder:text-white/25 focus:outline-none focus:border-[#C8956C]/30" />
        </div>
        <select value={categoryId ?? ""} onChange={(e) => { setCategoryId(e.target.value ? Number(e.target.value) : undefined); setPage(1); }}
          className="h-10 px-3 bg-[#141414] border border-white/[0.08] rounded-lg text-sm text-white [color-scheme:dark]">
          <option value="">{t("All categories")}</option>
          {categories?.map((c) => <option key={c.id} value={c.id}>{t(c.name)} ({c.productCount})</option>)}
        </select>
        <label className="h-10 px-3 flex items-center gap-2 text-sm text-white/60 bg-[#141414] border border-white/[0.08] rounded-lg cursor-pointer whitespace-nowrap">
          <input type="checkbox" checked={archived} onChange={(e) => { setArchived(e.target.checked); setPage(1); }} className="accent-[#C8956C]" />
          {t("Show archived")}
        </label>
        <button onClick={() => setCreating(true)} className="h-10 px-5 bg-[#C8956C] hover:bg-[#B8855C] text-white text-sm font-semibold rounded-lg flex items-center justify-center gap-2 shrink-0">
          <Plus className="w-4 h-4" />{t("New article")}
        </button>
      </div>

      {data && <p className="text-xs text-white/40">{data.total} {t("articles")}</p>}

      {isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
          {Array.from({ length: 12 }).map((_, i) => <div key={i} className="aspect-[3/4] bg-[#141414] rounded-xl animate-pulse" />)}
        </div>
      ) : data?.items.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 text-white/30">
          <Package className="w-14 h-14 mb-4" strokeWidth={1} />
          <p>{t("No products yet")}</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
          {data?.items.map((p: Product) => (
            <button key={p.id} onClick={() => setEditId(p.id)}
              className={`text-left bg-[#141414] border border-white/[0.06] rounded-xl overflow-hidden hover:border-[#C8956C]/40 transition-colors ${p.isActive ? "" : "opacity-50"}`}>
              <div className="relative aspect-square bg-[#0D0D0D] flex items-center justify-center">
                {p.imageUrl ? <img src={p.imageUrl} alt="" loading="lazy" className="w-full h-full object-cover" /> : <Package className="w-10 h-10 text-white/10" strokeWidth={1} />}
                {p.variants.length > 1 && (
                  <span className="absolute top-2 left-2 px-2 py-0.5 bg-black/70 rounded-full text-[10px] text-white/80">{p.variants.length} {t("variants")}</span>
                )}
                {!p.isActive && <span className="absolute top-2 right-2 px-2 py-0.5 bg-amber-500/80 rounded-full text-[10px] text-black">{t("Archived")}</span>}
              </div>
              <div className="p-3 space-y-1.5">
                <div className="text-[10px] font-mono-id text-[#C8956C]">{p.reference}</div>
                <h3 className="text-sm text-white leading-snug line-clamp-2 font-sans">{p.name}</h3>
                <div className="text-[11px] text-white/40 truncate">{t(p.categoryName ?? "")}{p.brand ? ` · ${p.brand}` : ""}</div>
                <div className="text-sm font-semibold text-white">{formatFCFA(p.price)}</div>
                <div className="flex flex-wrap gap-1">
                  {stores.all.map((s) => (
                    <span key={s.id} title={s.name} className={`text-[10px] px-1.5 py-0.5 rounded border ${stockBadge(p.stock[s.id] ?? 0)}`}>
                      {s.name.slice(0, 3)}·{p.stock[s.id] ?? 0}
                    </span>
                  ))}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {data && <Pager page={data.page} totalPages={data.totalPages} onChange={setPage} />}

      {creating && <CreateArticle onClose={() => setCreating(false)} />}
      {editId !== null && <EditArticle key={editId} id={editId} onClose={() => setEditId(null)} />}
    </div>
  );
}
