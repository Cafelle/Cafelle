// Fitur 5: rating & ulasan per cafe. ID ulasan = ID pesanan (1 transaksi = 1 ulasan).
import { collection, doc, getDoc, getDocs, setDoc, deleteDoc, query, orderBy, limit,
  getAggregateFromServer, average, count } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db, kasirDb } from "./firebase.js";
import { esc } from "./utils.js";

export async function ratingSummary(cafeId, useDb = db) {
  try {
    const s = await getAggregateFromServer(collection(useDb, "cafes", cafeId, "reviews"), { avg: average("rating"), n: count() });
    const { avg, n } = s.data();
    return { avg: n ? avg || 0 : 0, n: n || 0 };
  } catch (_) { return null; }
}

// Ringkasan rating untuk banyak cafe sekaligus (daftar cafe).
export async function loadRatings(ids) {
  const out = {};
  await Promise.all(ids.map(async (id) => { const r = await ratingSummary(id); if (r) out[id] = r; }));
  return out;
}

export async function latestReviews(cafeId, n = 20, useDb = db) {
  try {
    const s = await getDocs(query(collection(useDb, "cafes", cafeId, "reviews"), orderBy("ts", "desc"), limit(n)));
    return s.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (_) { return []; }
}

export async function getReview(cafeId, orderId) {
  try { const s = await getDoc(doc(db, "cafes", cafeId, "reviews", orderId)); return s.exists() ? s.data() : null; }
  catch (_) { return null; }
}

export const addReview = (cafeId, orderId, { rating, text, name }) =>
  setDoc(doc(db, "cafes", cafeId, "reviews", orderId), { rating, text, name, ts: Date.now() });

export const deleteReview = (cafeId, id) => deleteDoc(doc(kasirDb, "cafes", cafeId, "reviews", id));

export function starsHtml(v, cls = "stars") {
  const full = Math.round(v);
  return `<span class="${cls}" aria-label="${(Math.round(v * 10) / 10).toLocaleString("id-ID")} dari 5 bintang">${"★".repeat(full)}<i>${"★".repeat(5 - full)}</i></span>`;
}
export function ratingHtml(r) {
  if (!r) return "";
  if (!r.n) return `<span class="rating none">Belum ada ulasan</span>`;
  return `<span class="rating">${starsHtml(r.avg)} <b>${(Math.round(r.avg * 10) / 10).toLocaleString("id-ID", { minimumFractionDigits: 1 })}</b> <small>(${r.n} ulasan)</small></span>`;
}
export const reviewItemHtml = (x, extra = "") => `<div class="review">
  <div class="rtop">${starsHtml(x.rating)}<b>${esc(x.name)}</b><small>${new Date(x.ts).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}</small>${extra}</div>
  ${x.text ? `<p>${esc(x.text)}</p>` : ""}</div>`;
