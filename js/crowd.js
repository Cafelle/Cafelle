// Fitur 4: deteksi keramaian otomatis dari pesanan aktif.
import { doc, collection, updateDoc, writeBatch, FieldPath } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { kasirDb } from "./firebase.js";
import { esc } from "./utils.js";

export { CROWD, CROWD_LEVELS, PEOPLE_PER_ORDER, ACTIVE_WINDOW, MANUAL_HOURS, STALE_AFTER, REFRESH_MS,
  levelFor, countActive, crowdOf, CAMERA_STALE, cameraOf, levelForPeople, HEARTBEAT_MS } from "./crowd-state.js";
import { CROWD, crowdOf } from "./crowd-state.js";

export function crowdHtml(c, { long = false } = {}) {
  const s = crowdOf(c);
  if (!s) return "";
  if (s.stale) return `<span class="crowd lama" title="Kasir belum memperbarui status lebih dari 15 menit">Keramaian: data lama</span>`;
  const how = s.manual ? "diatur pemilik" : `${s.active} pesanan aktif`;
  return `<span class="crowd ${s.level}" title="Dihitung otomatis dari pesanan aktif dibanding kapasitas kursi">${esc(CROWD[s.level])}${long ? ` <small>· ${esc(how)}</small>` : ""}</span>`;
}

// Ditulis oleh jendela Kasir (pemilik cafe).
export const saveCrowd = (cafeId, crowd) => updateDoc(doc(kasirDb, "cafes", cafeId), { crowd });

// Mode Kamera: tiap HP hanya menulis areanya sendiri (camera.<area>), jadi beberapa HP tidak saling menimpa.
// Sekaligus mengisi otomatis jumlah pengunjung (count & updatedAt) = total semua area kamera yang aktif,
// dan (bila history = true) mencatat riwayat per jam seperti tombol "Perbarui jumlah".
export function saveCamera(cafeId, area, people, { total, capacity, history } = {}) {
  const now = Date.now(), ref = doc(kasirDb, "cafes", cafeId), batch = writeBatch(kasirDb);
  if (Number.isInteger(total)) {
    const count = Math.max(0, Math.min(5000, total));
    batch.update(ref, new FieldPath("camera", area), { people, at: now }, "count", count, "updatedAt", now);
    if (history) batch.set(doc(collection(kasirDb, "cafes", cafeId, "history")), { count, capacity, ts: now });
  } else batch.update(ref, new FieldPath("camera", area), { people, at: now });
  return batch.commit();
}
