import { collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, onSnapshot, query, where, orderBy, limit, runTransaction }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db, kasirDb } from "./firebase.js";
import { waitRole, canOrderNow } from "./profile.js";
import { priceOf } from "./menu.js";

const stockError = (short) => Object.assign(new Error("stok kurang"), { code: "stock-short", short });
export const stockMessage = (e) => e.short.map((x) => x.left > 0
  ? `Stok ${x.name} tinggal ${x.left} (dipesan ${x.need}).` : `${x.name} sudah habis.`).join(" ");

export function qtyOf(o) {
  if (o.qty && typeof o.qty === "object") return { ...o.qty };
  const q = {}; (o.items || []).forEach((i) => { if (i.menuId) q[i.menuId] = (q[i.menuId] || 0) + (i.qty || 0); }); return q;
}

export const ORDER_STATUS = { baru: "Baru", diproses: "Diproses", selesai: "Selesai", dibatalkan: "Dibatalkan" };
export const PAY_STATUS = { menunggu: "Menunggu", berhasil: "Berhasil", gagal: "Gagal" };
export const METHOD = { qris: "QRIS", wa: "WhatsApp", midtrans: "QRIS otomatis" };
export const orderCode = (id) => "#" + String(id).slice(-6).toUpperCase();

export function normalizePhone(s) {
  let d = String(s || "").replace(/\D/g, "");
  if (d.startsWith("0")) d = "62" + d.slice(1);
  else if (d.startsWith("8")) d = "62" + d;
  return /^62\d{8,13}$/.test(d) ? d : "";
}

export function subscribePublicMenu(cafeId, onData, onError) {
  return onSnapshot(collection(db, "cafes", cafeId, "menu"),
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), onError);
}

export async function getQris(cafeId) {
  try { const s = await getDoc(doc(db, "cafes", cafeId, "assets", "qris")); return s.exists() ? s.data().data : null; }
  catch (_) { return null; }
}

export async function createOrder(cafeId, { customerName, note, lines, method }) {
  const ref = doc(collection(db, "cafes", cafeId, "orders"));

  const st = await waitRole();
  if (!canOrderNow(st)) throw Object.assign(new Error("need-buyer"), { code: "need-buyer" });
  const buyerUid = st.role === "pembeli" && st.user ? st.user.uid : null;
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
    if (buyerUid) saved.buyerUid = buyerUid;
    tx.set(ref, saved);
    snaps.forEach((s, i) => tx.update(s.ref, { stock: s.data().stock - qty[ids[i]], lastOrder: ref.id }));
  });
  return { id: ref.id, ...saved };
}

export async function accountOrders(uid, cafeIds, sinceMs) {
  const res = await Promise.all(cafeIds.map((cid) =>
    getDocs(query(collection(db, "cafes", cid, "orders"), where("buyerUid", "==", uid), limit(20)))
      .then((snap) => snap.docs.filter((d) => d.data().buyerUid === uid)
        .map((d) => ({ cafeId: cid, orderId: d.id, createdAt: d.data().createdAt || 0 })))
      .catch(() => [])));
  return res.flat().filter((x) => x.createdAt >= sinceMs);
}

export function watchOrder(cafeId, orderId, onData, onError) {
  return onSnapshot(doc(db, "cafes", cafeId, "orders", orderId),
    (s) => onData(s.exists() ? { id: s.id, ...s.data() } : null), onError || (() => onData(null)));
}

const pad = (n) => String(n).padStart(2, "0");
export const dayKey = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export function weekStart(t = Date.now()) {
  const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime();
}
export const weekKey = (t = Date.now()) => dayKey(weekStart(t));
export const TOP_N = 3;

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

export const HISTORY_DAYS = 30;

export function subscribeOrders(cafeId, onData, onError) {
  const since = Date.now() - HISTORY_DAYS * 86400000;
  return onSnapshot(query(collection(kasirDb, "cafes", cafeId, "orders"),
    where("createdAt", ">=", since), orderBy("createdAt", "desc"), limit(500)),
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), onError);
}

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
