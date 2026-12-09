import { $, validFilter, matchesFilter, mainState, STATE_ORDER, esc } from "./utils.js";
import { chipsHtml, cardHtml } from "./views.js";
import { dbReady, subscribeCafes, loadHistory } from "./cafes.js";
import { login, register, logout, authError } from "./auth.js";
import { loadRatings } from "./reviews.js";
import { watchRole, setPendingRole, upgradeToBuyer, setGuestOrder, canOrderNow } from "./profile.js";

let cafes = [], filter = "semua", user = null, role = null, guestOrder = false, accRole = "pembeli", accMode = "login", wantBuyer = false;
const canOrder = () => canOrderNow({ user, role, guestOrder });
let ratings = {}, ratingKey = "";
const openMaps = new Set(), openHist = new Set(), hist = {};

function render() {
  filter = validFilter(cafes, filter);
  $("chips").innerHTML = chipsHtml(cafes, filter);
  const q = $("q").value.trim().toLowerCase();
  const list = cafes
    .filter((c) => matchesFilter(c, filter) && (!q || (c.name + " " + c.address).toLowerCase().includes(q)))
    .sort((a, b) => (STATE_ORDER[mainState(a).key] - STATE_ORDER[mainState(b).key]) || (a.count / a.capacity - b.count / b.capacity));
  $("grid").innerHTML = list.length
    ? list.map((c) => cardHtml(c, { owner: false, showMap: openMaps.has(c.id), showHist: openHist.has(c.id), rows: hist[c.id], rating: ratings[c.id], canOrder: canOrder() })).join("")
    : `<div class="empty"><img src="img/empty.svg" alt="" width="190" height="143"><p>${cafes.length ? "Tidak ada cafe yang cocok. Coba ubah pencarian atau filter." : "Belum ada cafe. Pemilik cafe bisa mendaftarkan cafe lewat menu Kasir."}</p></div>`;
}
async function showHistory(id) {
  hist[id] = await loadHistory(id);
  render();
}

$("chips").addEventListener("click", (e) => { const b = e.target.closest("[data-f]"); if (b) { filter = b.dataset.f; render(); } });
$("q").addEventListener("input", render);

$("grid").addEventListener("click", async (e) => {
  const t = (a) => e.target.closest("[" + a + "]");
  let b;
  if ((b = t("data-map"))) { const id = b.dataset.map; openMaps.has(id) ? openMaps.delete(id) : openMaps.add(id); render(); }
  else if ((b = t("data-hist"))) {
    const id = b.dataset.hist;
    if (openHist.has(id)) { openHist.delete(id); render(); } else { openHist.add(id); render(); if (!hist[id]) showHistory(id); }
  }
  else if ((b = t("data-share"))) share(cafes.find((x) => x.id === b.dataset.share));
});

async function share(c) {
  if (!c) return;
  const st = mainState(c);
  const text = st.key === "lama" ? `Cek kondisi ${c.name} di CAFELLE:`
    : `${c.name} lagi ${st.label.toLowerCase()} (${st.from === "kamera" ? st.camera.people + " orang terdeteksi" : st.crowd ? (st.from === "pemilik" ? "info dari pemilik" : st.crowd.active + " pesanan aktif") : c.count + " dari " + c.capacity + " kursi"}). Lihat di CAFELLE:`;
  const url = location.origin + location.pathname;
  if (navigator.share) { try { await navigator.share({ title: "CAFELLE", text, url }); } catch (_) {} }
  else window.open("https://wa.me/?text=" + encodeURIComponent(text + " " + url), "_blank", "noopener");
}

if (!dbReady) $("setup").hidden = false;

async function refreshRatings(force) {
  const key = cafes.map((c) => c.id).sort().join(",");
  if (!force && key === ratingKey) return;
  ratingKey = key;
  ratings = await loadRatings(cafes.map((c) => c.id));
  render();
}
setInterval(() => refreshRatings(true), 5 * 60000);
window.addEventListener("cafelle:review", () => refreshRatings(true));

subscribeCafes(
  (data) => { cafes = data; render(); refreshRatings(false); },
  () => { $("grid").innerHTML = `<div class="empty">Data tidak bisa dimuat. Periksa konfigurasi dan aturan Firestore.</div>`; }
);
render();
setInterval(render, 30000);

function renderAuthBar() {
  const who = user ? esc(user.email || "") : "";
  $("authBar").innerHTML = !user && guestOrder ? `<span class="who">🛒 Pesan tanpa login</span><button class="btn ghost sm" type="button" id="roleOpen">Masuk</button><button class="btn ghost sm" type="button" id="buyerOut">Keluar</button>`
    : !user ? `<button class="btn ghost sm" type="button" id="roleOpen">Masuk</button>`
    : role === "pembeli" ? `<span class="who">🧾 Pembeli: <b>${who}</b></span><button class="btn ghost sm" type="button" id="buyerOut">Keluar</button>`
    : `<span class="who">👋 Tamu: <b>${who}</b></span><button class="btn ghost sm" type="button" id="upOpen">Jadikan Pembeli</button><button class="btn ghost sm" type="button" id="buyerOut">Keluar</button>`;
}
function showRole(which) {
  $("roleBox").hidden = which !== "pilih"; $("roleClose").hidden = which !== "pilih";
  $("buyerBox").hidden = which !== "akun"; $("upBox").hidden = which !== "naik"; $("buyBox").hidden = which !== "beli";
  $("roleDlg").querySelector("h3").hidden = which !== "pilih";
  if (which === "naik") $("upHint").textContent = "Akun Tamu Anda akan menjadi akun Pembeli, sehingga bisa memesan menu dan membayar. Ulasan Anda tetap ada. Perubahan ini tidak bisa dibatalkan.";
  $("roleMsg").textContent = "";
}
const ROLE_NAME = { tamu: "Tamu", pembeli: "Pembeli" };
function setAccMode(m) {
  accMode = m;
  const n = ROLE_NAME[accRole];
  $("accTitle").textContent = (m === "login" ? "Masuk akun " : "Daftar akun ") + n;
  $("bSave").textContent = m === "login" ? "Masuk" : "Daftar";
  $("buyerHint").textContent = accRole === "tamu"
    ? (m === "login" ? "Masuk ke akun Tamu Anda." : "Akun Tamu hanya bisa memberi rating & ulasan cafe. Untuk memesan, daftar sebagai Pembeli.")
    : (m === "login" ? "Masuk ke akun Pembeli Anda." : "Akun Pembeli bisa memesan menu, membayar, dan memberi ulasan.");
  $("bToggle").textContent = m === "login" ? "Daftar" : "Masuk";
  $("bToggle").parentElement.firstChild.textContent = m === "login" ? "Belum punya akun? " : "Sudah punya akun? ";
  $("bPass").autocomplete = m === "login" ? "current-password" : "new-password";
  $("bMsg").textContent = "";
}
function openDlg(which) { showRole(which); if (!$("roleDlg").open) $("roleDlg").showModal(); }
function openAccount(r) {
  accRole = r; setAccMode("login"); $("bEmail").value = ""; $("bPass").value = ""; openDlg("akun"); $("bEmail").focus();
}
$("authBar").addEventListener("click", async (e) => {
  if (e.target.closest("#roleOpen")) openDlg("pilih");
  else if (e.target.closest("#upOpen")) openDlg("naik");
  else if (e.target.closest("#buyerOut")) {
    if (!user) setGuestOrder(false); else { try { await logout(); } catch (_) {} }
    window.scrollTo(0, 0);
  }
});

window.addEventListener("cafelle:masuk", (e) => {
  if (e.detail && e.detail.role === "pembeli") return user && role === "tamu" ? openDlg("naik") : openAccount("pembeli");
  openDlg("pilih");
});
function chooseRole(r, from) {
  if (r === "tamu" || r === "pembeli") {
    if (user && (r === role || (r === "tamu" && role === "pembeli"))) { if ($("roleDlg").open) $("roleDlg").close(); return; }
    if (user && r === "pembeli" && role === "tamu") return openDlg("naik");
    if (r === "pembeli") return openDlg("beli");
    openAccount(r);
  } else if (r === "kasir" && from === "dlg") $("roleDlg").close();
}
$("roleDlg").addEventListener("click", (e) => { const r = e.target.closest("[data-role]"); if (r) chooseRole(r.dataset.role, "dlg"); });
$("landing").addEventListener("click", (e) => {
  if (e.target.closest("[data-toroles]")) return $("landRoles").scrollIntoView({ behavior: "smooth", block: "start" });
  const r = e.target.closest("[data-role]"); if (r) chooseRole(r.dataset.role, "landing");
});
$("buyBox").addEventListener("click", (e) => {
  const b = e.target.closest("[data-buy]"); if (!b) return;
  if (b.dataset.buy === "tanpa") { setGuestOrder(true); $("roleDlg").close(); }
  else openAccount("pembeli");
});
$("buyBack").onclick = () => showRole("pilih");
$("roleCancel").onclick = () => $("roleDlg").close();
$("bBack").onclick = () => showRole(accRole === "pembeli" ? "beli" : "pilih");
$("bToggle").onclick = () => setAccMode(accMode === "login" ? "daftar" : "login");
$("bSave").onclick = async () => {
  const email = $("bEmail").value.trim(), pass = $("bPass").value;
  if (!email || !pass) { $("bMsg").textContent = "Isi email dan kata sandi."; return; }
  $("bSave").disabled = true;
  try {
    setPendingRole(accRole); wantBuyer = accRole === "pembeli";
    await (accMode === "login" ? login(email, pass) : register(email, pass));
    $("roleDlg").close();
  } catch (err) { wantBuyer = false; $("bMsg").textContent = authError(err); }
  finally { $("bSave").disabled = false; }
};
$("upCancel").onclick = () => $("roleDlg").close();
$("upSave").onclick = async () => {
  $("upSave").disabled = true;
  try { await upgradeToBuyer(); $("roleDlg").close(); }
  catch (_) { $("roleMsg").textContent = "Gagal mengubah akun. Periksa koneksi lalu coba lagi."; }
  finally { $("upSave").disabled = false; }
};

const ROLE_HINT = "cafelle:sudah-masuk";
const hint = { get: (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } },
  set: (k, v) => { try { v ? localStorage.setItem(k, "1") : localStorage.removeItem(k); } catch (_) {} } };
let landingOn = false;
function setLanding(on) {
  landingOn = on;
  $("landing").hidden = !on;
  document.body.classList.toggle("onlanding", on && location.hash !== "#kasir");
  if (on) $("landMsg").textContent = "";
}
window.addEventListener("hashchange", () => document.body.classList.toggle("onlanding", landingOn && location.hash !== "#kasir"));

setLanding(!hint.get(ROLE_HINT));

watchRole((st) => {
  const could = canOrder();
  user = st.user; role = st.role; guestOrder = !!st.guestOrder;
  renderAuthBar();
  if (could !== canOrder()) render();
  hint.set(ROLE_HINT, !!user || guestOrder);
  setLanding(!user && !guestOrder);

  if (user && wantBuyer && role === "tamu") { wantBuyer = false; openDlg("naik"); $("upHint").textContent = "Akun ini terdaftar sebagai Tamu. Jadikan akun Pembeli agar bisa memesan menu dan membayar? Ulasan Anda tetap ada. Perubahan ini tidak bisa dibatalkan."; }
  else if (user) wantBuyer = false;
});
renderAuthBar();
