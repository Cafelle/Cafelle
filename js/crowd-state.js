export const CROWD = { sepi: "Sepi", sedang: "Sedang", ramai: "Ramai", penuh: "Penuh" };
export const CROWD_LEVELS = Object.keys(CROWD);
export const PEOPLE_PER_ORDER = 2;
export const ACTIVE_WINDOW = 4 * 3600000;
export const MANUAL_HOURS = 4;
export const STALE_AFTER = 3 * 60000;
export const REFRESH_MS = 30000;

export const HEARTBEAT_MS = 50000;

export function levelFor(active, capacity) {
  const r = (active * PEOPLE_PER_ORDER) / Math.max(1, capacity);
  return r < 0.4 ? "sepi" : r < 0.7 ? "sedang" : r < 0.9 ? "ramai" : "penuh";
}

export const countActive = (orders, now = Date.now()) =>
  orders.filter((o) => (o.status === "baru" || o.status === "diproses") && now - o.createdAt < ACTIVE_WINDOW).length;

export function crowdOf(c, now = Date.now()) {
  const x = c && c.crowd;
  if (!x || !x.at) return null;
  const manual = !!(x.manual && CROWD[x.manual] && x.until > now);
  const level = manual ? x.manual : x.level;
  if (!CROWD[level]) return null;
  return { level, manual, active: x.active || 0, at: x.at, until: x.until, stale: !manual && now - x.at > STALE_AFTER };
}

export const CAMERA_STALE = 3 * 60000;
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
