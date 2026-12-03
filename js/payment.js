// Pembayaran QRIS otomatis lewat server CAFELLE (Vercel + Midtrans).
import { PAYMENT_API } from "./payment-config.js";

export const autoPayEnabled = () => !!PAYMENT_API;

// Minta QRIS khusus untuk pesanan ini. Server mengambil total dari database.
export async function requestQris(cafeId, orderId) {
  const r = await fetch(PAYMENT_API.replace(/\/+$/, "") + "/api/qris", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cafeId, orderId })
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.message || d.error || "gagal"), { code: d.error || "http" });
  return d;   // { qrUrl, expiresAt, sandbox } atau { paid: true }
}
