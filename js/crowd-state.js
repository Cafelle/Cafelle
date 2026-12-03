// Fitur 4: perhitungan status keramaian (tanpa Firebase, dipakai tampilan & kasir).
export const CROWD = { sepi: "Sepi", sedang: "Sedang", ramai: "Ramai", penuh: "Penuh" };
export const CROWD_LEVELS = Object.keys(CROWD);
export const PEOPLE_PER_ORDER = 2;          // perkiraan: 1 pesanan aktif = 1 meja ± 2 orang
export const ACTIVE_WINDOW = 4 * 3600000;   // pesanan aktif lebih lama dari 4 jam dianggap terlupa
export const MANUAL_HOURS = 4;              // status manual otomatis berakhir setelah 4 jam
export const STALE_AFTER = 3 * 60000;       // kasir tidak memperbarui > 3 menit = data lama
export const REFRESH_MS = 30000;            // kasir mengecek & menghitung ulang tiap 30 detik
// Kirim ulang bila data terakhir sudah berumur >= 50 detik, sehingga data di database
// tidak pernah lebih tua dari ±1 menit (pengecekan berjalan tiap 15-30 detik).
export const HEARTBEAT_MS = 50000;

export function levelFor(active, capacity) {
  const r = (active * PEOPLE_PER_ORDER) / Math.max(1, capacity);
  return r < 0.4 ? "sepi" : r < 0.7 ? "sedang" : r < 0.9 ? "ramai" : "penuh";
}

// Pesanan aktif = status Baru / Diproses yang dibuat dalam 4 jam terakhir.
export const countActive = (orders, now = Date.now()) =>
  orders.filter((o) => (o.status === "baru" || o.status === "diproses") && now - o.createdAt < ACTIVE_WINDOW).length;

// Status yang berlaku: manual (bila masih berlaku) atau otomatis.
export function crowdOf(c, now = Date.now()) {
  const x = c && c.crowd;
  if (!x || !x.at) return null;
  const manual = !!(x.manual && CROWD[x.manual] && x.until > now);
  const level = manual ? x.manual : x.level;
  if (!CROWD[level]) return null;
  return { level, manual, active: x.active || 0, at: x.at, until: x.until, stale: !manual && now - x.at > STALE_AFTER };
}

// Mode Kamera: jumlah orang per area dari HP kamera (cafe.camera = { area: { people, at } }).
export const CAMERA_STALE = 3 * 60000;      // HP kamera tidak mengirim > 3 menit = diabaikan
export function levelForPeople(people, capacity) {
  const r = people / Math.max(1, capacity);
  return r < 0.4 ? "sepi" : r < 0.7 ? "sedang" : r < 0.9 ? "ramai" : "penuh";
}
export function cameraOf(c, now = Date.now()) {
  const cam = c && c.camera;
  if (!cam || typeof cam !== "object") return null;
  const live = Object.entries(cam).filter(([, v]) => v && Number.isInteger(v.people) && v.at && now - v.at <= CAMERA_STALE);
  if (!live.length) return null;
  return { people: live.reduce((t, [, v]) => t + v.people, 0), areas: live.map(([k]) => k), at: Math.max(...live.map(([, v]) => v.at)) };
}
