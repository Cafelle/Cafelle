import { crowdOf, cameraOf, levelForPeople, CROWD } from "./crowd-state.js";
export const $ = (id) => document.getElementById(id);
export const LABEL = { sepi: "Sepi", sedang: "Lumayan ramai", ramai: "Ramai" };
export const STALE_MS = 2 * 60 * 60 * 1000;

export const esc = (s) => { const d = document.createElement("div"); d.textContent = s ?? ""; return d.innerHTML; };
export const mapQuery = (c) => encodeURIComponent(c.name + " " + c.address);

export function status(c) {
  const r = c.count / Math.max(1, c.capacity);
  return r < 0.4 ? "sepi" : r < 0.75 ? "sedang" : "ramai";
}
export const isStale = (c) => !c.updatedAt || Date.now() - c.updatedAt > STALE_MS;

export function ago(t) {
  if (!t) return "belum pernah diperbarui";
  const m = Math.floor((Date.now() - t) / 60000);
  if (m < 1) return "baru saja";
  if (m < 60) return m + " menit lalu";
  const h = Math.floor(m / 60);
  return h < 24 ? h + " jam lalu" : Math.floor(h / 24) + " hari lalu";
}

// Status utama kartu cafe (lihat urutan di bawah); keterangan sumbernya ada di sourceText().
// Urutan: status manual pemilik > kamera > pesanan aktif > angka barista.
export function mainState(c) {
  const k = crowdOf(c);
  if (k && k.manual) return { key: k.level, label: CROWD[k.level], from: "pemilik", crowd: k };
  const cam = cameraOf(c);
  if (cam) { const key = levelForPeople(cam.people, c.capacity); return { key, label: CROWD[key], from: "kamera", camera: cam }; }
  if (k && !k.stale) return { key: k.level, label: CROWD[k.level], from: "otomatis", crowd: k };
  if (isStale(c)) return { key: "lama", label: "Data lama", from: "barista" };
  const key = c.count >= c.capacity ? "penuh" : status(c);
  return { key, label: CROWD[key], from: "barista" };
}
export const STATE_ORDER = { sepi: 0, sedang: 1, ramai: 2, penuh: 3, lama: 4 };

export function countByState(cafes) {
  const n = { sepi: 0, sedang: 0, ramai: 0, penuh: 0, lama: 0 };
  cafes.forEach((c) => n[mainState(c).key]++);
  return n;
}
export function validFilter(cafes, filter) {
  return filter === "semua" || countByState(cafes)[filter] ? filter : "semua";
}
export function matchesFilter(c, filter) {
  return filter === "semua" || mainState(c).key === filter;
}

// Keterangan sumber status utama, mis. "kamera · 14 orang terdeteksi".
export function sourceText(st, c) {
  if (st.from === "pemilik") return "diatur pemilik";
  if (st.from === "kamera") return `kamera · ${st.camera.people} orang terdeteksi`;
  if (st.from === "otomatis") return `otomatis · ${st.crowd.active} pesanan aktif`;
  return st.key === "lama" ? "" : `${c.count} dari ${c.capacity} kursi · diisi barista`;
}
