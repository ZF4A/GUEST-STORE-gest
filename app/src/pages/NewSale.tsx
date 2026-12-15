import { useState, useMemo } from "react";
import { useNavigate } from "react-router";
import { useLanguage } from "@/hooks/useLanguage";
import { useAuth } from "@/hooks/useAuth";
import { trpc } from "@/providers/trpc";
import { formatFCFA, LIVE_REFRESH_MS } from "@/lib/format";
import { qtyAt, variantName, invoiceNo, PAYMENT_LABEL, type Product, type Variant } from "@/lib/catalog";
import { printInvoice } from "@/components/Invoice";
import {
  Search, ShoppingCart, Plus, Minus, Trash2, Check, Package, X, ChevronLeft, ChevronRight, Palette, Receipt, Truck,
} from "lucide-react";

interface CartItem {
  key: string;
  productId: number;
  variantId: number;
  name: string;
  colorName: string | null;
  colorHex: string | null;
  price: number;
  quantity: number;
  maxStock: number;
}

type ReceiptData = {
  saleId: number;
  totalAmount: number;
  storeName: string | null;
  createdAt: string;
  employeeName?: string | null;
  paymentMethod?: string;
  customerName?: string | null;
  items: { productName: string; colorName: string | null; quantity: number; unitPrice: number; subtotal: number }[];
};

const PAGE_SIZE = 40;

export default function NewSale() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState<number | undefined>();
  const [page, setPage] = useState(1);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [colorPicker, setColorPicker] = useState<Product | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [payment, setPayment] = useState<"CASH" | "MOBILE_MONEY" | "CARD">("CASH");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [showCustomer, setShowCustomer] = useState(false);

  const { data: categories } = trpc.category.list.useQuery();
  const { data: products, isLoading } = trpc.product.list.useQuery(
    { page, limit: PAGE_SIZE, search: search || undefined, categoryId, inStockAt: user?.storeId ?? undefined },
    { refetchInterval: LIVE_REFRESH_MS, placeholderData: (prev) => prev },
  );
  const utils = trpc.useUtils();

  // Goods sent to this shop that nobody has confirmed yet: they cannot be sold until then.
  const { data: incoming } = trpc.logistics.transfers.useQuery(
    { page: 1, limit: 20, status: "IN_TRANSIT" },
    { refetchInterval: LIVE_REFRESH_MS * 2 },
  );
  const toConfirm = incoming?.items.filter((x) => x.canReceive).length ?? 0;

  const createSale = trpc.sales.create.useMutation({
    onSuccess: (data) => {
      setCart([]);
      setCartOpen(false);
      setReceipt(data as ReceiptData);
      setPayment("CASH"); setCustomerName(""); setCustomerPhone(""); setShowCustomer(false);
      utils.product.list.invalidate();
      utils.inventory.list.invalidate();
      utils.sales.mySales.invalidate();
    },
    onError: () => {
      // Stock may have changed on another device: refresh what we show.
      utils.product.list.invalidate();
    },
  });

  const usedCategories = (categories ?? []).filter((c) => c.productCount > 0);

  const storeQty = (item: { stock: Record<number, number> }) => qtyAt(item, user?.storeId);
  const sellable = (p: Product) => p.variants.filter((v) => v.isActive);

  const inCartQty = (variantId: number) => cart.find((c) => c.variantId === variantId)?.quantity ?? 0;

  const addToCart = (product: Product, variant: Variant) => {
    const max = storeQty(variant);
    const key = `${product.id}-${variant.id}`;
    createSale.reset();
    setCart((prev) => {
      const existing = prev.find((c) => c.key === key);
      if (existing) {
        if (existing.quantity >= max) return prev;
        return prev.map((c) => (c.key === key ? { ...c, quantity: c.quantity + 1, maxStock: max } : c));
      }
      if (max <= 0) return prev;
      return [
        ...prev,
        {
          key,
          productId: product.id,
          variantId: variant.id,
          name: product.name,
          colorName: variant.label,
          colorHex: variant.colorHex,
          price: variant.price,
          quantity: 1,
          maxStock: max,
        },
      ];
    });
  };

  const onProductClick = (product: Product) => {
    const vs = sellable(product);
    if (vs.length === 1) addToCart(product, vs[0]);
    else if (vs.length > 1) setColorPicker(product);
  };

  // A barcode scanner types the code then Enter, faster than the list refreshes:
  // look the code up directly so the wrong article can never be added.
  const onSearchEnter = async () => {
    const code = search.trim();
    if (!code || !user?.storeId) return;
    const found = await utils.product.list
      .fetch({ page: 1, limit: PAGE_SIZE, search: code, inStockAt: user.storeId }, { staleTime: 0 })
      .catch(() => null);
    if (!found) return;
    const same = (x: string | null) => (x ?? "").toUpperCase() === code.toUpperCase();
    for (const p of found.items) {
      const v = sellable(p).find((x) => same(x.sku) || same(x.barcode));
      if (v) { addToCart(p, v); setSearch(""); return; }
    }
    if (found.items.length === 1) onProductClick(found.items[0]);
  };

  const updateQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev.map((c) => (c.key === key ? { ...c, quantity: Math.max(1, Math.min(c.maxStock, c.quantity + delta)) } : c)),
    );
  };

  const removeFromCart = (key: string) => setCart((prev) => prev.filter((c) => c.key !== key));

  const total = useMemo(() => cart.reduce((sum, c) => sum + c.price * c.quantity, 0), [cart]);
  const itemCount = cart.reduce((s, c) => s + c.quantity, 0);

  const handleSell = () => {
    if (cart.length === 0 || createSale.isPending) return;
    createSale.mutate({
      items: cart.map((c) => ({ productId: c.productId, variantId: c.variantId, quantity: c.quantity })),
      paymentMethod: payment,
      customerName: customerName.trim() || undefined,
      customerPhone: customerPhone.trim() || undefined,
    });
  };

  if (!user?.storeId) {
    return (
      <div className="flex flex-col items-center py-24 text-white/40 text-center">
        <ShoppingCart className="w-12 h-12 mb-3" strokeWidth={1} />
        <p>{t("No store assigned")}</p>
      </div>
    );
  }

  // ── Cart panel (shared by desktop column and mobile sheet) ─────────────────
  const cartPanel = (
    <div className="bg-[#141414] border border-white/[0.06] rounded-xl p-4 sm:p-5">
      <div className="flex items-center gap-2 mb-4">
        <ShoppingCart className="w-5 h-5 text-[#C8956C]" strokeWidth={1.5} />
        <h3 className="text-sm font-medium text-white">{t("Cart")}</h3>
        <span className="ml-auto text-xs text-white/40">{itemCount} {t("items")}</span>
        <button onClick={() => setCartOpen(false)} className="md:hidden ml-2 p-1 text-white/50" aria-label={t("Close")}>
          <X className="w-5 h-5" />
        </button>
      </div>

      {cart.length === 0 ? (
        <div className="text-center py-8 text-white/30 text-sm">{t("Tap a product to add it")}</div>
      ) : (
        <div className="space-y-3">
          <div className="max-h-[45vh] lg:max-h-[50vh] overflow-y-auto scrollbar-thin -mx-1 px-1">
            {cart.map((item) => (
              <div key={item.key} className="flex items-center gap-3 py-2.5 border-b border-white/[0.04] last:border-0">
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-white truncate">{item.name}</p>
                  <p className="text-xs text-white/40 flex items-center gap-1.5">
                    {item.colorHex && <span className="w-2.5 h-2.5 rounded-full ring-1 ring-white/20" style={{ backgroundColor: item.colorHex }} />}
                    {item.colorName && <span>{item.colorName} ·</span>}
                    {formatFCFA(item.price)}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button onClick={() => updateQty(item.key, -1)} className="w-10 h-10 flex items-center justify-center rounded-lg bg-white/[0.06] text-white/70 active:bg-white/[0.12]">
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-sm text-white w-6 text-center tabular-nums">{item.quantity}</span>
                  <button onClick={() => updateQty(item.key, 1)} disabled={item.quantity >= item.maxStock}
                    className="w-10 h-10 flex items-center justify-center rounded-lg bg-white/[0.06] text-white/70 active:bg-white/[0.12] disabled:opacity-30">
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
                <button onClick={() => removeFromCart(item.key)} className="p-1.5 text-white/30 hover:text-red-400" aria-label={t("Remove")}>
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-white/[0.08]">
            <div className="flex items-center justify-between mb-1">
              <span className="text-sm text-white/60">{t("Total")}</span>
              <span className="text-xl font-semibold text-white tabular-nums">{formatFCFA(total)}</span>
            </div>
            <p className="text-xs text-white/30 mb-3">{t("Store")}: {user.storeName}</p>
            <div className="grid grid-cols-3 gap-1.5 mb-2">
              {(["CASH", "MOBILE_MONEY", "CARD"] as const).map((pm) => (
                <button key={pm} type="button" onClick={() => setPayment(pm)}
                  className={`h-12 rounded-lg text-xs font-medium border ${payment === pm ? "bg-[#C8956C]/20 border-[#C8956C] text-white" : "border-white/[0.10] text-white/50"}`}>
                  {t(PAYMENT_LABEL[pm])}
                </button>
              ))}
            </div>
            {showCustomer ? (
              <div className="grid grid-cols-2 gap-1.5 mb-3">
                <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder={t("Customer")}
                  className="h-9 px-2.5 bg-[#0D0D0D] border border-white/[0.10] rounded-lg text-xs text-white placeholder:text-white/25" />
                <input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder={t("Phone")} inputMode="tel"
                  className="h-9 px-2.5 bg-[#0D0D0D] border border-white/[0.10] rounded-lg text-xs text-white placeholder:text-white/25" />
              </div>
            ) : (
              <button type="button" onClick={() => setShowCustomer(true)} className="text-[11px] text-white/40 hover:text-white/70 mb-3">+ {t("Customer (optional)")}</button>
            )}
            <button
              onClick={handleSell}
              disabled={createSale.isPending || cart.length === 0}
              className="w-full h-16 bg-emerald-600 hover:bg-emerald-500 text-white text-lg font-bold rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {createSale.isPending ? (
                <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <><Check className="w-6 h-6" /> {t("Validate sale")}</>
              )}
            </button>
            {createSale.error && (
              <p className="mt-2 text-sm text-red-400 text-center">{createSale.error.message}</p>
            )}
            <button onClick={() => setCart([])} className="w-full mt-2 text-xs text-white/30 hover:text-white/60 py-1">
              {t("Clear cart")}
            </button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_360px] gap-4 lg:gap-6">
      {/* ── Catalogue ─────────────────────────────────────────────────────── */}
      <div className="space-y-3 min-w-0">
        {toConfirm > 0 && (
          <button onClick={() => navigate("/transfers")}
            className="w-full flex items-center gap-3 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-left">
            <Truck className="w-6 h-6 text-amber-400 shrink-0" />
            <span className="flex-1 text-sm text-white">{toConfirm} {t("deliveries to confirm")}</span>
            <span className="text-sm font-semibold text-amber-400">{t("Confirm")} →</span>
          </button>
        )}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
          <input
            type="search"
            placeholder={t("Search or scan a barcode")}
            onKeyDown={(e) => { if (e.key === "Enter") onSearchEnter(); }}
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="w-full h-12 pl-10 pr-4 bg-[#141414] border border-white/[0.08] rounded-lg text-sm text-white placeholder:text-white/25 focus:outline-none focus:border-[#C8956C]/30"
          />
        </div>

        {/* Category tabs */}
        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin -mx-1 px-1">
          <button
            onClick={() => { setCategoryId(undefined); setPage(1); }}
            className={`h-11 px-5 rounded-full text-sm font-medium whitespace-nowrap border transition-colors ${!categoryId ? "bg-[#C8956C] border-[#C8956C] text-white" : "bg-[#141414] border-white/[0.08] text-white/60"}`}
          >
            {t("All")}
          </button>
          {usedCategories.map((c) => (
            <button
              key={c.id}
              onClick={() => { setCategoryId(categoryId === c.id ? undefined : c.id); setPage(1); }}
              className={`h-11 px-5 rounded-full text-sm font-medium whitespace-nowrap border transition-colors ${categoryId === c.id ? "bg-[#C8956C] border-[#C8956C] text-white" : "bg-[#141414] border-white/[0.08] text-white/60"}`}
            >
              {t(c.name)}
            </button>
          ))}
        </div>

        {/* Product grid */}
        {isLoading ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] xl:grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="bg-[#141414] border border-white/[0.06] rounded-xl overflow-hidden animate-pulse">
                <div className="aspect-square bg-white/[0.04]" />
                <div className="p-3 space-y-2"><div className="h-3 bg-white/[0.06] rounded w-3/4" /><div className="h-3 bg-white/[0.04] rounded w-1/2" /></div>
              </div>
            ))}
          </div>
        ) : !products || products.items.length === 0 ? (
          <div className="flex flex-col items-center py-16 text-white/30">
            <Package className="w-12 h-12 mb-3" strokeWidth={1} />
            {search || categoryId ? <p className="text-sm">{t("No products found")}</p> : (
              <div className="text-center max-w-xs space-y-1">
                <p className="text-base text-white/70">{t("Your shop has no stock yet")}</p>
                <p className="text-sm">{t("No stock help")}</p>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] xl:grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3">
            {products.items.map((product) => {
              const qty = storeQty(product);
              const inCart = cart.filter((c) => c.productId === product.id).reduce((s, c) => s + c.quantity, 0);
              const out = qty <= 0;
              return (
                <button
                  key={product.id}
                  onClick={() => !out && onProductClick(product)}
                  disabled={out}
                  className={`relative text-left rounded-xl overflow-hidden border transition-all active:scale-[0.98] ${
                    inCart ? "bg-[#C8956C]/10 border-[#C8956C] ring-1 ring-[#C8956C]" : "bg-[#141414] border-white/[0.06] hover:border-white/[0.15]"
                  } ${out ? "opacity-40 cursor-not-allowed" : ""}`}
                >
                  <div className="aspect-square bg-[#0D0D0D] flex items-center justify-center overflow-hidden">
                    {product.imageUrl ? (
                      <img src={product.imageUrl} alt={product.name} loading="lazy" className="w-full h-full object-cover" />
                    ) : (
                      <Package className="w-10 h-10 text-white/10" strokeWidth={1} />
                    )}
                  </div>
                  {inCart > 0 && (
                    <span className="absolute top-2 right-2 min-w-[32px] h-8 px-2 rounded-full bg-[#C8956C] text-white text-base font-bold shadow-lg flex items-center justify-center">
                      {inCart}
                    </span>
                  )}
                  {sellable(product).length > 1 && (
                    <span className="absolute top-2 left-2 flex items-center gap-1 px-2 py-0.5 bg-black/70 rounded-full text-[10px] text-white/80">
                      <Palette className="w-3 h-3" /> {sellable(product).length}
                    </span>
                  )}
                  <div className="p-2.5 sm:p-3">
                    <h4 className="text-sm text-white leading-snug line-clamp-2 min-h-[2.5rem]">{product.name}</h4>
                    <div className="flex items-center justify-between mt-1 gap-1">
                      <span className="text-base text-[#C8956C] font-bold">{(() => { const ps = sellable(product).map((v) => v.price); const lo = Math.min(...ps); return ps.length && ps.some((p) => p !== ps[0]) ? `${t("from")} ${formatFCFA(lo)}` : formatFCFA(ps[0] ?? product.price); })()}</span>
                      <span className={`text-[11px] whitespace-nowrap ${out ? "text-red-400" : qty <= 5 ? "text-amber-400" : "text-white/40"}`}>
                        {out ? t("Out of Stock") : `${qty} ${t("left")}`}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {products && products.totalPages > 1 && (
          <div className="flex items-center justify-center gap-3 pt-2">
            <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}
              className="w-10 h-10 flex items-center justify-center rounded-lg bg-[#141414] border border-white/[0.08] text-white/60 disabled:opacity-30">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-sm text-white/40">{page} / {products.totalPages}</span>
            <button onClick={() => setPage((p) => Math.min(products.totalPages, p + 1))} disabled={page === products.totalPages}
              className="w-10 h-10 flex items-center justify-center rounded-lg bg-[#141414] border border-white/[0.08] text-white/60 disabled:opacity-30">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* ── Cart: desktop column ─────────────────────────────────────────── */}
      <div className="hidden md:block">
        <div className="sticky top-0">{cartPanel}</div>
      </div>

      {/* ── Cart: mobile floating bar + sheet ────────────────────────────── */}
      {cart.length > 0 && !cartOpen && (
        <button
          onClick={() => setCartOpen(true)}
          className="md:hidden fixed left-3 right-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 h-14 rounded-xl bg-[#C8956C] text-white shadow-xl shadow-black/50 flex items-center px-4 gap-3"
        >
          <ShoppingCart className="w-5 h-5" />
          <span className="text-sm font-medium">{itemCount} {t("items")}</span>
          <span className="ml-auto text-base font-bold tabular-nums">{formatFCFA(total)}</span>
          <span className="text-sm font-bold">{t("Validate")} →</span>
        </button>
      )}
      {cartOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex flex-col justify-end bg-black/60" onClick={() => setCartOpen(false)}>
          <div className="p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] max-h-[95dvh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            {cartPanel}
          </div>
        </div>
      )}

      {/* ── Colour picker ────────────────────────────────────────────────── */}
      {colorPicker && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-3" onClick={() => setColorPicker(null)}>
          <div className="w-full max-w-md bg-[#1A1A1A] border border-white/[0.10] rounded-2xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start gap-3 mb-4">
              {colorPicker.imageUrl && <img src={colorPicker.imageUrl} alt="" className="w-14 h-14 rounded-lg object-cover" />}
              <div className="flex-1 min-w-0">
                <h3 className="text-base text-white font-medium leading-snug">{colorPicker.name}</h3>
                <p className="text-[11px] font-mono-id text-white/40">{colorPicker.reference}</p>
              </div>
              <button onClick={() => setColorPicker(null)} className="text-white/50" aria-label={t("Close")}><X className="w-5 h-5" /></button>
            </div>
            <p className="text-xs text-white/40 mb-2">{t("Choose a variant")}</p>
            <div className="grid grid-cols-2 gap-2 max-h-[50vh] overflow-y-auto">
              {sellable(colorPicker).map((v) => {
                const q = storeQty(v);
                const used = inCartQty(v.id);
                const disabled = q <= 0 || used >= q;
                return (
                  <button
                    key={v.id}
                    disabled={disabled}
                    onClick={() => { addToCart(colorPicker, v); setColorPicker(null); }}
                    className="flex items-center gap-2.5 p-3 min-h-[72px] rounded-xl border border-white/[0.08] bg-[#0D0D0D] text-left disabled:opacity-35 active:scale-[0.98] hover:border-[#C8956C]/40"
                  >
                    {v.colorHex ? <span className="w-6 h-6 rounded-full ring-1 ring-white/20 flex-shrink-0" style={{ backgroundColor: v.colorHex }} /> : <span className="w-6 h-6 rounded-full bg-white/[0.06] flex-shrink-0" />}
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm text-white truncate">{variantName(v, t("Standard"))}</span>
                      <span className="block text-[11px] text-[#C8956C]">{formatFCFA(v.price)}</span>
                      <span className={`block text-[11px] ${q <= 0 ? "text-red-400" : "text-white/40"}`}>
                        {q <= 0 ? t("Out of Stock") : `${q - used} ${t("left")}`}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ── Receipt after a sale ─────────────────────────────────────────── */}
      {receipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm bg-[#1A1A1A] border border-white/[0.10] rounded-2xl p-6">
            <div className="flex flex-col items-center text-center mb-4">
              <div className="w-12 h-12 rounded-full bg-emerald-400/15 flex items-center justify-center mb-2">
                <Check className="w-6 h-6 text-emerald-400" />
              </div>
              <h3 className="text-lg text-white font-medium">{t("Sale completed")}</h3>
              <p className="text-xs text-white/40 mt-1 flex items-center gap-1">
                <Receipt className="w-3.5 h-3.5" /> {invoiceNo(receipt.saleId)} · {receipt.storeName} · {new Date(receipt.createdAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
              </p>
            </div>
            <div className="space-y-2 mb-4 max-h-[40vh] overflow-y-auto">
              {receipt.items.map((l, i) => (
                <div key={i} className="flex justify-between gap-3 text-sm">
                  <span className="text-white/80 min-w-0">
                    {l.quantity}× {l.productName}
                    {l.colorName && <span className="text-white/40"> ({l.colorName})</span>}
                  </span>
                  <span className="text-white tabular-nums whitespace-nowrap">{formatFCFA(l.subtotal)}</span>
                </div>
              ))}
            </div>
            <div className="flex justify-between items-center border-t border-white/[0.08] pt-3 mb-5">
              <span className="text-sm text-white/60">{t("Total")}</span>
              <span className="text-xl font-semibold text-[#C8956C] tabular-nums">{formatFCFA(receipt.totalAmount)}</span>
            </div>
            <button onClick={() => printInvoice({
              id: receipt.saleId, createdAt: receipt.createdAt, storeName: receipt.storeName, employeeName: receipt.employeeName ?? user.name,
              paymentMethod: receipt.paymentMethod, customerName: receipt.customerName, totalAmount: receipt.totalAmount, lines: receipt.items,
            }, t)} className="w-full h-11 mb-2 border border-white/[0.12] text-white/80 rounded-lg text-sm">
              {t("Print invoice")}
            </button>
            <button onClick={() => setReceipt(null)} className="w-full h-11 bg-[#C8956C] hover:bg-[#B8855C] text-white font-medium rounded-lg">
              {t("New Sale")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
