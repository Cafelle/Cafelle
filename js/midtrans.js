import crypto from "node:crypto";

export const isProd = (env) => String(env.MIDTRANS_PRODUCTION || "").toLowerCase() === "true";
export const apiBase = (env) => (isProd(env) ? "https://api.midtrans.com" : "https://api.sandbox.midtrans.com");
export const authHeader = (serverKey) => "Basic " + Buffer.from(String(serverKey || "") + ":").toString("base64");

export const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;

export const makeRef = (cafeId, orderId, n) => `${cafeId}~${orderId}~${n}`;
export function parseRef(ref) {
  const p = String(ref || "").split("~");
  return p.length === 3 && ID_RE.test(p[0]) && ID_RE.test(p[1]) ? { cafeId: p[0], orderId: p[1], n: Number(p[2]) || 1 } : null;
}

export function signatureOk(n, keys) {
  const got = String((n && n.signature_key) || "");
  return [].concat(keys).filter(Boolean).some((key) => {
    const expected = crypto.createHash("sha512")
      .update(String(n.order_id) + String(n.status_code) + String(n.gross_amount) + key).digest("hex");
    return got.length === expected.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected));
  });
}

export function outcome(tx) {
  const s = tx && tx.transaction_status, f = tx && tx.fraud_status;
  if (s === "settlement" || (s === "capture" && (!f || f === "accept"))) return "paid";
  if (["expire", "cancel", "deny", "failure"].includes(s)) return "failed";
  return "pending";
}

export function chargeBody(order, ref) {
  const items = (order.items || []).map((i) => ({
    id: String(i.menuId || "menu").slice(0, 50), price: i.price, quantity: i.qty, name: String(i.name || "Menu").slice(0, 50)
  }));
  const sum = items.reduce((t, i) => t + i.price * i.quantity, 0);
  return {
    payment_type: "qris",
    qris: { acquirer: "gopay" },
    transaction_details: { order_id: ref, gross_amount: order.total },
    ...(sum === order.total ? { item_details: items } : {}),
    customer_details: { first_name: String(order.customerName || "Pelanggan").slice(0, 40) }
  };
}

export const qrUrlOf = (r) => ((r && r.actions) || []).find((a) => a.name === "generate-qr-code")?.url || "";

export function parseWib(t) {
  const ms = Date.parse(String(t || "").replace(" ", "T") + "+07:00");
  return Number.isFinite(ms) ? ms : 0;
}

export function qtyOf(o) {
  if (o.qty && typeof o.qty === "object") return { ...o.qty };
  const q = {};
  (o.items || []).forEach((i) => { if (i.menuId) q[i.menuId] = (q[i.menuId] || 0) + (i.qty || 0); });
  return q;
}

// Harga menu setelah diskon. HARUS sama dengan priceOf() di js/menu.js.
export function priceOf(m) {
  const base = Math.max(0, Math.round(Number(m.price) || 0)), d = Math.max(0, Math.round(Number(m.discount) || 0));
  if (!d) return base;
  if (m.discountType === "pct") return Math.max(0, Math.round(base * (100 - Math.min(90, d)) / 100));
  if (m.discountType === "rp") return Math.max(0, base - d);
  return base;
}

// Cocokkan pesanan (ditulis browser pelanggan) dengan menu asli di database.
// menus = { [menuId]: dataMenu | undefined }. Mengembalikan { ok, total } atau { ok:false, reason }.
export function checkOrder(o, menus) {
  const items = Array.isArray(o.items) ? o.items : [], q = qtyOf(o), seen = new Set();
  if (!items.length) return { ok: false, reason: "kosong" };
  let total = 0;
  for (const i of items) {
    const id = i && i.menuId, m = id && menus[id];
    if (!m) return { ok: false, reason: "menu" };
    if (seen.has(id)) return { ok: false, reason: "ganda" };
    if (!Number.isInteger(i.qty) || i.qty < 1 || q[id] !== i.qty) return { ok: false, reason: "jumlah" };
    const p = priceOf(m);
    if (i.price !== p) return { ok: false, reason: "harga" };
    seen.add(id); total += p * i.qty;
  }
  if (Object.keys(q).length !== seen.size) return { ok: false, reason: "jumlah" };
  if (total !== o.total) return { ok: false, reason: "total" };
  return { ok: true, total };
}
