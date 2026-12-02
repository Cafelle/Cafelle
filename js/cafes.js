import { collection, doc, getDoc, updateDoc, writeBatch, onSnapshot, getDocs, query, orderBy, limit }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db } from "./firebase.js";

export const dbReady = !!db;

export function subscribeCafes(onData, onError) {
  if (!db) return;
  onSnapshot(collection(db, "cafes"),
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((c) => !c.deleted)),
    onError);
}

export const MAX_CAFES = 3;

// Cafe baru + penghitung owners/{uid} disimpan bersamaan (batas 3 cafe per akun).
// ownedNow = jumlah cafe aktif akun ini, dipakai untuk akun lama yang belum punya penghitung.
export async function addCafe({ name, address, capacity }, ownerUid, ownedNow = 0) {
  const ref = doc(collection(db, "cafes")), oRef = doc(db, "owners", ownerUid);
  const o = await getDoc(oRef);
  const next = (o.exists() ? o.data().cafes : ownedNow) + 1;
  if (next > MAX_CAFES) throw Object.assign(new Error("batas cafe"), { code: "cafe-limit" });
  const batch = writeBatch(db);
  batch.set(ref, { name, address, capacity, count: 0, updatedAt: null, deleted: false, ownerUid });
  batch.set(oRef, { cafes: next, lastCafe: ref.id });
  return batch.commit();
}

export function updateCount(cafe, count) {
  const now = Date.now(), batch = writeBatch(db);
  batch.update(doc(db, "cafes", cafe.id), { count, updatedAt: now });
  batch.set(doc(collection(db, "cafes", cafe.id, "history")), { count, capacity: cafe.capacity, ts: now });
  return batch.commit();
}

// Hapus (soft delete) seperti sebelumnya; jika akun punya penghitung, slotnya dikembalikan.
export async function removeCafe(id, ownerUid) {
  const ref = doc(db, "cafes", id), data = { deleted: true, updatedAt: Date.now() };
  const o = ownerUid ? await getDoc(doc(db, "owners", ownerUid)).catch(() => null) : null;
  if (!o || !o.exists() || !(o.data().cafes > 0)) return updateDoc(ref, data);
  const batch = writeBatch(db);
  batch.update(ref, data);
  batch.set(o.ref, { cafes: o.data().cafes - 1, lastCafe: id });
  return batch.commit();
}

export async function loadHistory(id) {
  try {
    const snap = await getDocs(query(collection(db, "cafes", id, "history"), orderBy("ts", "desc"), limit(300)));
    return snap.docs.map((d) => d.data());
  } catch (e) { return []; }
}

export const saveError = (e) =>
  e.code === "cafe-limit" ? "Satu akun maksimal punya " + MAX_CAFES + " cafe."
  : e.code === "permission-denied" ? "Anda bukan pemilik cafe ini." : "Gagal menyimpan. Periksa koneksi lalu coba lagi.";
