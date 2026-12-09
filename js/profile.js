import { doc, getDoc, setDoc, updateDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { db, auth } from "./firebase.js";

export const ROLES = ["tamu", "pembeli"];

const GO_KEY = "cafelle:pesan-tanpa-login";
const readGO = () => { try { return localStorage.getItem(GO_KEY) === "1"; } catch (_) { return false; } };
let state = { user: null, role: null, ready: !auth, guestOrder: readGO() };
let pendingRole = null;
const subs = new Set();
const emit = () => subs.forEach((cb) => cb(state));

export const setPendingRole = (r) => { pendingRole = ROLES.includes(r) ? r : null; };
function writeGO(on) { try { on ? localStorage.setItem(GO_KEY, "1") : localStorage.removeItem(GO_KEY); } catch (_) {} }
export function setGuestOrder(on) { writeGO(on); state = { ...state, guestOrder: !!on && !state.user }; emit(); }

export const canOrderNow = (s = state) => s.role === "pembeli" || (!s.user && s.guestOrder);

async function loadRole(u) {
  const ref = doc(db, "users", u.uid);
  try {
    const s = await getDoc(ref);
    if (s.exists() && ROLES.includes(s.data().role)) return s.data().role;
    const role = pendingRole || "tamu";
    await setDoc(ref, { role, email: u.email || "", createdAt: Date.now() });
    return role;
  } catch (_) { return null; }
}

if (auth) onAuthStateChanged(auth, async (u) => {
  if (u && u.isAnonymous) { try { await signOut(auth); } catch (_) {} return; }
  if (!u) { state = { user: null, role: null, ready: true, guestOrder: readGO() }; return emit(); }
  const role = await loadRole(u);
  if (auth.currentUser !== u) return;
  writeGO(false);
  state = { user: u, role, ready: true, guestOrder: false }; pendingRole = null; emit();
});

export function watchRole(cb) { subs.add(cb); if (state.ready) cb(state); return () => subs.delete(cb); }
export const roleState = () => state;
export function waitRole() {
  if (state.ready) return Promise.resolve(state);
  return new Promise((res) => { const f = (s) => { if (s.ready) { subs.delete(f); res(s); } }; subs.add(f); });
}
export async function upgradeToBuyer() {
  const u = auth && auth.currentUser; if (!u) throw Object.assign(new Error("need-login"), { code: "need-login" });
  await updateDoc(doc(db, "users", u.uid), { role: "pembeli" });
  state = { ...state, role: "pembeli" }; emit();
}
