import { collection, doc, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot, query, where, orderBy, limit, runTransaction }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db, kasirDb } from "./firebase.js";
import { priceOf } from "./menu.js";

// Error stok kurang: e.code === "stock-short", e.short = [{ name, left, need }]
const stockError = (short) => Object.assign(new Error("stok kurang"), { code: "stock-short", short });
export const stockMessage = (e) => e.short.map((x) => x.left > 0
  ? `Stok ${x.name} tinggal ${x.left} (dipesan ${x.need}).` : `${x.name} sudah habis.`).join(" ");
// Jumlah per menu dalam pesanan (pesanan lama tanpa field qty dihitung dari items).
export function qtyOf(o) {
  if (o.qty && typeof o.qty === "object") return { ...o.qty };
  const q = {}; (o.items || []).forEach((i) => { if (i.menuId) q[i.menuId] = (q[i.menuId] || 0) + (i.qty || 0); }); return q;
}

// Status pesanan dan pembayaran (Fitur 2)
export const ORDER_STATUS = { baru: "Baru", diproses: "Diproses", selesai: "Selesai", dibatalkan: "Dibatalkan" };
export const PAY_STATUS = { menunggu: "Menunggu", berhasil: "Berhasil", gagal: "Gagal" };
export const METHOD = { qris: "QRIS", wa: "WhatsApp", midtrans: "QRIS otomatis" };
export const orderCode = (id) => "#" + String(id).slice(-6).toUpperCase();

// Nomor WhatsApp: 0812… / +62 812… / 812… → 62812…
export function normalizePhone(s) {
  let d = String(s || "").replace(/\D/g, "");
  if (d.startsWith("0")) d = "62" + d.slice(1);
  else if (d.startsWith("8")) d = "62" + d;
  return /^62\d{8,13}$/.test(d) ? d : "";
}

/* ---------- Sisi pelanggan (sesi Cek Keramaian / tanpa login) ---------- */
export function subscribePublicMenu(cafeId, onData, onError) {
  return onSnapshot(collection(db, "cafes", cafeId, "menu"),
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), onError);
}

export async function getQris(cafeId) {
  try { const s = await getDoc(doc(db, "cafes", cafeId, "assets", "qris")); return s.exists() ? s.data().data : null; }
  catch (_) { return null; }
}

// Fitur 3: pesanan dibuat dan stok setiap menu dipotong dalam SATU transaksi.
// Harga & stok dibaca ulang dari database supaya selalu yang terbaru.
// lines: [{ menuId, qty }]
export async function createOrder(cafeId, { customerName, note, lines, method }) {
  const ref = doc(collection(db, "cafes", cafeId, "orders"));
  const qty = {}; lines.forEach((l) => { qty[l.menuId] = (qty[l.menuId] || 0) + l.qty; });
  let saved = null;
  await runTransaction(db, async (tx) => {
    const ids = Object.keys(qty);
    const snaps = await Promise.all(ids.map((id) => tx.get(doc(db, "cafes", cafeId, "menu", id))));
    const short = [], items = [];
    snaps.forEach((s, i) => {
      const m = s.exists() ? s.data() : null, need = qty[ids[i]];
      const left = m && m.available ? Math.max(0, m.stock || 0) : 0;
      if (!m || left < need) short.push({ name: m ? m.name : "Menu", left, need });
      else items.push({ menuId: ids[i], name: m.name, price: priceOf(m), basePrice: m.price, qty: need });
    });
    if (short.length) throw stockError(short);
    const now = Date.now(), total = items.reduce((t, i) => t + i.price * i.qty, 0);
    saved = { customerName, note, items, qty, total, method, status: "baru", payment: "menunggu",
      stockTaken: true, createdAt: now, updatedAt: now };
    tx.set(ref, saved);
    snaps.forEach((s, i) => tx.update(s.ref, { stock: s.data().stock - qty[ids[i]], lastOrder: ref.id }));
  });
  return { id: ref.id, ...saved };
}

export function watchOrder(cafeId, orderId, onData, onError) {
  return onSnapshot(doc(db, "cafes", cafeId, "orders", orderId),
    (s) => onData(s.exists() ? { id: s.id, ...s.data() } : null), onError || (() => onData(null)));
}

/* ---------- Terlaris otomatis (hari ini & minggu ini) ---------- */
const pad = (n) => String(n).padStart(2, "0");
export const dayKey = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export function weekStart(t = Date.now()) {          // Senin 00.00 waktu setempat
  const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime();
}
export const weekKey = (t = Date.now()) => dayKey(weekStart(t));
export const TOP_N = 3;

// Hitung dari pesanan yang sudah diterima kasir (diproses / selesai).
export function computeBest(orders, now = Date.now()) {
  const d0 = new Date(now); d0.setHours(0, 0, 0, 0);
  const tally = (since) => {
    const q = {};
    orders.filter((o) => o.createdAt >= since && (o.status === "diproses" || o.status === "selesai"))
      .forEach((o) => (o.items || []).forEach((i) => { if (i.menuId) q[i.menuId] = (q[i.menuId] || 0) + (i.qty || 0); }));
    return Object.entries(q).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, TOP_N)
      .map(([menuId, qty]) => ({ menuId, qty }));
  };
  return { day: dayKey(now), today: tally(d0.getTime()), weekKey: weekKey(now), week: tally(weekStart(now)) };
}
// Label otomatis yang masih berlaku untuk tanggal sekarang: { menuId: ["today","week"] }
export function bestBadges(stats, now = Date.now()) {
  const out = {};
  if (!stats) return out;
  if (stats.day === dayKey(now)) (stats.today || []).forEach((x) => (out[x.menuId] ||= []).push("today"));
  if (stats.weekKey === weekKey(now)) (stats.week || []).forEach((x) => (out[x.menuId] ||= []).push("week"));
  return out;
}
export function subscribePublicStats(cafeId, onData) {
  return onSnapshot(doc(db, "cafes", cafeId, "assets", "stats"), (s) => onData(s.exists() ? s.data() : null), () => onData(null));
}

/* ---------- Sisi kasir (sesi Kasir) ---------- */
export const HISTORY_DAYS = 30;

export function subscribeOrders(cafeId, onData, onError) {
  const since = Date.now() - HISTORY_DAYS * 86400000;
  return onSnapshot(query(collection(kasirDb, "cafes", cafeId, "orders"),
    where("createdAt", ">=", since), orderBy("createdAt", "desc"), limit(500)),
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), onError);
}

// Ubah pesanan oleh kasir dalam transaksi, sekaligus mengatur stok:
// - diterima (diproses/selesai) atau lunas, padahal stok belum dipotong -> potong stok (pesanan lama)
// - dibatalkan dan stok sudah dipotong -> kembalikan stok
export async function updateOrder(cafeId, orderId, change) {
  const oRef = doc(kasirDb, "cafes", cafeId, "orders", orderId);
  await runTransaction(kasirDb, async (tx) => {
    const os = await tx.get(oRef);
    if (!os.exists()) throw new Error("pesanan tidak ada");
    const o = os.data(), q = qtyOf(o), ids = Object.keys(q);
    const status = change.status || o.status, payment = change.payment || o.payment;
    const cancel = status === "dibatalkan";
    const take = !cancel && !o.stockTaken && (status === "diproses" || status === "selesai" || payment === "berhasil");
    const give = cancel && o.stockTaken;
    const snaps = take || give ? await Promise.all(ids.map((id) => tx.get(doc(kasirDb, "cafes", cafeId, "menu", id)))) : [];
    if (take) {
      const short = [];
      snaps.forEach((s, i) => {
        const m = s.exists() ? s.data() : null, left = m ? Math.max(0, m.stock || 0) : 0;
        if (!m || left < q[ids[i]]) short.push({ name: m ? m.name : (o.items.find((x) => x.menuId === ids[i]) || {}).name || "Menu", left, need: q[ids[i]] });
      });
      if (short.length) throw stockError(short);
      snaps.forEach((s, i) => tx.update(s.ref, { stock: s.data().stock - q[ids[i]], updatedAt: Date.now() }));
    }
    if (give) snaps.forEach((s, i) => { if (s.exists()) tx.update(s.ref, { stock: Math.min(100000, (s.data().stock || 0) + q[ids[i]]), updatedAt: Date.now() }); });
    tx.update(oRef, { status, payment, stockTaken: take ? true : give ? false : !!o.stockTaken, updatedAt: Date.now() });
  });
}
export const setOrderStatus = (cafeId, orderId, status) => updateOrder(cafeId, orderId, { status });
export const setPayment = (cafeId, orderId, payment) => updateOrder(cafeId, orderId, { payment });

export const setPhone = (cafeId, phone) => updateDoc(doc(kasirDb, "cafes", cafeId), { phone });

export function subscribeQris(cafeId, onData) {
  return onSnapshot(doc(kasirDb, "cafes", cafeId, "assets", "qris"),
    (s) => onData(s.exists() ? s.data().data : null), () => onData(null));
}
export const saveQris = (cafeId, data) => setDoc(doc(kasirDb, "cafes", cafeId, "assets", "qris"), { data, updatedAt: Date.now() });
export const saveStats = (cafeId, st) => setDoc(doc(kasirDb, "cafes", cafeId, "assets", "stats"), { ...st, updatedAt: Date.now() });
export const deleteQris = (cafeId) => deleteDoc(doc(kasirDb, "cafes", cafeId, "assets", "qris"));
