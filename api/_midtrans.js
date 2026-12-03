// Fungsi bantu Midtrans (tanpa dependensi, bisa diuji tanpa internet).
import crypto from "node:crypto";

export const isProd = (env) => String(env.MIDTRANS_PRODUCTION || "").toLowerCase() === "true";
export const apiBase = (env) => (isProd(env) ? "https://api.midtrans.com" : "https://api.sandbox.midtrans.com");
export const authHeader = (serverKey) => "Basic " + Buffer.from(String(serverKey || "") + ":").toString("base64");

// ID Firestore aman dipakai di path & order_id Midtrans
export const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;

// order_id Midtrans = "<cafeId>~<orderId>~<percobaan>" (maks. 50 karakter, karakter ~ diizinkan Midtrans)
export const makeRef = (cafeId, orderId, n) => `${cafeId}~${orderId}~${n}`;
export function parseRef(ref) {
  const p = String(ref || "").split("~");
  return p.length === 3 && ID_RE.test(p[0]) && ID_RE.test(p[1]) ? { cafeId: p[0], orderId: p[1], n: Number(p[2]) || 1 } : null;
}

// Tanda tangan notifikasi: SHA512(order_id + status_code + gross_amount + kunci).
// Sejak 28 Okt 2026 Midtrans memakai "Signature Secret Key"; akun lama nilainya sama dengan Server Key.
// Diterima bila cocok dengan salah satu kunci yang diisi (aman saat rotasi kunci).
export function signatureOk(n, keys) {
  const got = String((n && n.signature_key) || "");
  return [].concat(keys).filter(Boolean).some((key) => {
    const expected = crypto.createHash("sha512")
      .update(String(n.order_id) + String(n.status_code) + String(n.gross_amount) + key).digest("hex");
    return got.length === expected.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected));
  });
}

// Hasil akhir sebuah transaksi Midtrans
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

// "2026-12-03 10:15:00" (WIB, GMT+7) -> milidetik
export function parseWib(t) {
  const ms = Date.parse(String(t || "").replace(" ", "T") + "+07:00");
  return Number.isFinite(ms) ? ms : 0;
}

// Jumlah per menu dalam pesanan (sama seperti js/orders.js)
export function qtyOf(o) {
  if (o.qty && typeof o.qty === "object") return { ...o.qty };
  const q = {};
  (o.items || []).forEach((i) => { if (i.menuId) q[i.menuId] = (q[i.menuId] || 0) + (i.qty || 0); });
  return q;
}
