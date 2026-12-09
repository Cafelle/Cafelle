import { $, esc } from "./utils.js";
import { rupiah } from "./menu.js";
import { compressImage, compressDataUrl, safeImg, sizeKb } from "./image.js";
import { CROWD, levelFor, countActive, crowdOf, saveCrowd, REFRESH_MS, HEARTBEAT_MS, MANUAL_HOURS, PEOPLE_PER_ORDER, cameraOf, levelForPeople } from "./crowd.js";
import { attachCamera } from "./camera.js";
import { PHOTO_KINDS, MAX_PHOTOS, subscribePhotos, addPhoto, deletePhoto, setCover } from "./gallery.js";
import { ratingSummary, latestReviews, deleteReview, ratingHtml, reviewItemHtml } from "./reviews.js";
import { kasirDb } from "./firebase.js";
import { ORDER_STATUS, PAY_STATUS, METHOD, HISTORY_DAYS, orderCode, normalizePhone, computeBest, weekStart, stockMessage,
  subscribeOrders, setOrderStatus, setPayment, setPhone, subscribeQris, saveQris, deleteQris, saveStats } from "./orders.js";

let cafe = null, orders = [], loaded = false, unsub = null, qrUnsub = null, qris = null;
let tab = "orders", oFilter = "aktif", range = "hari", armed = null, lastNew = null;
let best = null, lastSaved = "";
let crowdSaved = "", photos = [], photoUnsub = null, galArmed = null, revs = [], revSum = null, revArmed = null;

export const currentBest = () => best;

const fmtTime = (t) => new Date(t).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
const fmtDate = (t) => new Date(t).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
const startOfDay = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
const errText = (e) => (e && e.code === "stock-short" ? stockMessage(e) + " Tambah stok di Admin → Menu, atau batalkan pesanan."
  : e && e.code === "permission-denied" ? "Anda bukan pemilik cafe ini." : "Gagal menyimpan. Periksa koneksi lalu coba lagi.");
const say = (id, text, ok) => { $(id).textContent = text; $(id).classList.toggle("ok", !!ok); };
const chip = (kind, v) => `<span class="ochip ${kind}-${esc(v)}">${kind === "pay" ? "Bayar: " : ""}${esc((kind === "pay" ? PAY_STATUS : ORDER_STATUS)[v] || v)}</span>`;

const TABS = { orders: "tabOrders", menu: "tabMenu", history: "tabHistory", settings: "tabSettings" };
// <mode> Cafe punya dua bagian: Kasir (pesanan) dan Admin (menu, riwayat, pengaturan). Alamat: #kasir atau #admin.
const MODES = { kasir: ["orders"], admin: ["menu", "history", "settings"] };
const hashMode = () => (location.hash === "#admin" ? "admin" : "kasir");
let mode = hashMode();
function showTab(t) {
  if (!MODES[mode].includes(t)) t = MODES[mode][0];
  tab = t;
  $("kTabs").hidden = MODES[mode].length < 2;
  Object.entries(TABS).forEach(([k, id]) => { $(id).hidden = k !== t; });
  document.querySelectorAll("#kTabs [data-tab]").forEach((b) => { b.hidden = !MODES[mode].includes(b.dataset.tab); b.setAttribute("aria-selected", b.dataset.tab === t); });
  document.querySelectorAll("#kMode [data-mode]").forEach((b) => b.setAttribute("aria-selected", b.dataset.mode === mode));
  render();
}
function setMode(m) {
  if (!MODES[m]) return;
  mode = m; showTab(tab);
  if (tab === "history") loadReviews();
}
$("kMode").addEventListener("click", (e) => { const b = e.target.closest("[data-mode]"); if (b) location.hash = "#" + b.dataset.mode; });
window.addEventListener("hashchange", () => { if (/^#(kasir|admin)$/.test(location.hash) && hashMode() !== mode) setMode(hashMode()); });
// </mode>
$("kTabs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-tab]"); if (!b) return;
  showTab(b.dataset.tab);
  if (b.dataset.tab === "history") loadReviews();
});

export function attachOrders(c) {
  attachCamera(c);
  const id = c ? c.id : null;
  if (cafe && cafe.id === id) { cafe = c; renderSettings(); return; }
  if (unsub) { unsub(); unsub = null; }
  if (qrUnsub) { qrUnsub(); qrUnsub = null; }
  if (photoUnsub) { photoUnsub(); photoUnsub = null; }
  crowdSaved = ""; photos = []; galArmed = null; revs = []; revSum = null; revArmed = null;
  cafe = c; orders = []; loaded = false; qris = null; armed = null; lastNew = null; best = null; lastSaved = "";
  if (!c) { updateBadges(); return; }
  unsub = subscribeOrders(id, (d) => { orders = d; loaded = true; notifyNew(); updateBest(); updateCrowd(); render(); },
    () => { loaded = true; $("orderList").innerHTML = `<div class="empty"><p>Pesanan tidak bisa dimuat. Pastikan aturan Firestore terbaru sudah di-Publish.</p></div>`; });
  qrUnsub = subscribeQris(id, (q) => { qris = q; renderSettings(); });
  photoUnsub = subscribePhotos(id, (d) => { photos = d; renderGallery(); }, kasirDb);
  loadReviews();
  $("setPhone").value = c.phone ? "0" + c.phone.slice(2) : "";
  $("setMsg").textContent = ""; $("qrMsg").textContent = "";
  showTab(tab);
}

function updateBest() {
  if (!cafe) return;
  best = computeBest(orders);
  window.dispatchEvent(new CustomEvent("cafelle:best"));
  const key = JSON.stringify(best);
  if (key === lastSaved) return;
  lastSaved = key;
  saveStats(cafe.id, best).catch(() => { lastSaved = ""; });
}

setInterval(() => { if (cafe && loaded) updateBest(); }, 5 * 60000);

function crowdNext(manual, until) {
  const now = Date.now(), active = countActive(orders, now);
  return { level: levelFor(active, cafe.capacity), active, manual: manual || null, until: manual ? until : null, at: now };
}

function updateCrowd(force) {
  if (!cafe || !loaded) return;
  const cur = cafe.crowd || {}, now = Date.now();
  const manualOn = cur.manual && cur.until > now;
  const next = crowdNext(manualOn ? cur.manual : null, manualOn ? cur.until : null);
  const key = [next.level, next.active, next.manual, next.until].join("|");
  if (!force && key === crowdSaved && cur.at && now - cur.at < HEARTBEAT_MS) return;
  crowdSaved = key;
  saveCrowd(cafe.id, next).catch(() => { crowdSaved = ""; });
}
setInterval(() => updateCrowd(), REFRESH_MS);

function renderCrowd() {
  if (!cafe) return;
  const s = crowdOf(cafe), active = loaded ? countActive(orders) : 0, auto = levelFor(active, cafe.capacity);
  const mode = s && s.manual ? s.level : "auto";
  document.querySelectorAll("#crowdPick [data-crowd]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.crowd === mode));
  const est = `${active} pesanan aktif ≈ ${active * PEOPLE_PER_ORDER} orang dari ${cafe.capacity} kursi`;
  const cam = cameraOf(cafe);
  const camLine = cam ? `<br>Kamera (${cam.areas.map(esc).join(", ")}): <b>${cam.people} orang</b> → <span class="crowd ${levelForPeople(cam.people, cafe.capacity)}">${CROWD[levelForPeople(cam.people, cafe.capacity)]}</span>${s && s.manual ? " (tertutup status manual)" : " · dipakai sebagai label utama"}.` : "";
  $("crowdState").innerHTML = s && s.manual
    ? `Sekarang: <span class="crowd ${s.level}">${CROWD[s.level]}</span> diatur pemilik sampai ${new Date(s.until).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}. Hitungan otomatis: ${CROWD[auto]} (${est}).`
    : `Dari pesanan: <span class="crowd ${auto}">${CROWD[auto]}</span> · ${est}.`;
  $("crowdState").innerHTML += camLine;
}
$("crowdPick").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-crowd]"); if (!b || !cafe || !loaded) return;
  const v = b.dataset.crowd, manual = v === "auto" ? null : v;
  try {
    const next = crowdNext(manual, manual ? Date.now() + MANUAL_HOURS * 3600000 : null);
    crowdSaved = [next.level, next.active, next.manual, next.until].join("|");
    await saveCrowd(cafe.id, next);
    say("crowdMsg", manual ? `Status diatur ${CROWD[manual]} selama ${MANUAL_HOURS} jam.` : "Status kembali dihitung otomatis.", true);
  } catch (err) { say("crowdMsg", errText(err)); }
});

function renderGallery() {
  if (!cafe) return;
  const coverId = cafe.cover && cafe.cover.id;
  $("galState").textContent = `${photos.length}/${MAX_PHOTOS} foto. Foto bertanda "Sampul" tampil di kartu daftar cafe.`;
  $("galGrid").innerHTML = photos.map((p) => `<div class="galitem${p.id === coverId ? " is-cover" : ""}">
      ${safeImg(p.data) ? `<img src="${p.data}" alt="" loading="lazy">` : ""}
      <span class="gk">${esc(PHOTO_KINDS[p.kind] || p.kind)}${p.id === coverId ? " · Sampul" : ""}</span>
      ${p.caption ? `<small>${esc(p.caption)}</small>` : ""}
      <div class="gact">${p.id === coverId ? "" : `<button class="btn ghost sm" data-gcover="${esc(p.id)}">Jadikan sampul</button>`}
        <button class="btn danger sm${galArmed === p.id ? " armed" : ""}" data-gdel="${esc(p.id)}">${galArmed === p.id ? "Yakin?" : "Hapus"}</button></div></div>`).join("")
    || `<p class="meta">Belum ada foto. Upload foto suasana, tempat duduk, atau bagian luar cafe.</p>`;
}
$("galFile").onchange = async (e) => {
  const files = [...(e.target.files || [])]; $("galFile").value = "";
  if (!files.length || !cafe) return;
  const room = MAX_PHOTOS - photos.length;
  if (room <= 0) return say("galMsg", `Maksimal ${MAX_PHOTOS} foto. Hapus foto lama dulu.`);
  let done = 0;
  for (const f of files.slice(0, room)) {
    say("galMsg", `Mengompres & mengunggah foto ${done + 1} dari ${Math.min(files.length, room)}…`, true);
    try {
      const data = await compressImage(f, { maxSide: 1280, maxBytes: 250000 });
      const needCover = !(cafe.cover && cafe.cover.id) && done === 0;
      const thumb = needCover ? await compressImage(f, { maxSide: 480, maxBytes: 38000 }) : null;
      await addPhoto(cafe.id, { data, kind: $("galKind").value, caption: $("galCap").value.trim().slice(0, 80) }, thumb, needCover);
      done++;
    } catch (err) { return say("galMsg", err && err.code ? errText(err) : "Foto tidak bisa dibaca. Coba foto berformat JPG atau PNG."); }
  }
  $("galCap").value = "";
  say("galMsg", `${done} foto tersimpan${files.length > room ? ` (sisanya tidak diunggah, batas ${MAX_PHOTOS} foto)` : ""}.`, true);
};
$("galGrid").addEventListener("click", async (e) => {
  const c = e.target.closest("[data-gcover]"), d = e.target.closest("[data-gdel]");
  try {
    if (c) {
      const p = photos.find((x) => x.id === c.dataset.gcover); if (!p) return;
      c.disabled = true; await setCover(cafe.id, p.id, await compressDataUrl(p.data, { maxSide: 480, maxBytes: 38000 }));
      say("galMsg", "Sampul diganti.", true);
    } else if (d) {
      const id = d.dataset.gdel;
      if (galArmed !== id) { galArmed = id; return renderGallery(); }
      galArmed = null; d.disabled = true;
      await deletePhoto(cafe.id, id);
      if (cafe.cover && cafe.cover.id === id) {
        const next = photos.find((x) => x.id !== id);
        await setCover(cafe.id, next ? next.id : null, next ? await compressDataUrl(next.data, { maxSide: 480, maxBytes: 38000 }) : null);
      }
      say("galMsg", "Foto dihapus.", true);
    }
  } catch (err) { say("galMsg", errText(err)); renderGallery(); }
});

async function loadReviews() {
  if (!cafe) return;
  const id = cafe.id;
  const [sum, list] = await Promise.all([ratingSummary(id, kasirDb), latestReviews(id, 30, kasirDb)]);
  if (!cafe || cafe.id !== id) return;
  revSum = sum; revs = list; renderReviews();
}
function renderReviews() {
  $("hReviews").innerHTML = `<h3 class="msub">Rating & ulasan <button class="link sm" type="button" id="revReload">Muat ulang</button></h3>
    ${revSum && revSum.n ? `<p>${ratingHtml(revSum)}</p>` : `<p class="meta">Belum ada rating.</p>`}
    <p class="meta">Ulasan tampil untuk semua pengunjung. Yang boleh menulis: pemesan atau pengunjung yang masuk sebagai Tamu/Pembeli. Hanya penulisnya yang bisa mengubah; Anda bisa menghapus ulasan yang tidak pantas.</p>
    ${revs.map((r) => reviewItemHtml(r, `<button class="btn danger sm${revArmed === r.id ? " armed" : ""}" data-rdel="${esc(r.id)}">${revArmed === r.id ? "Yakin hapus?" : "Hapus"}</button>`)).join("")}`;
}
$("hReviews").addEventListener("click", async (e) => {
  if (e.target.closest("#revReload")) return loadReviews();
  const b = e.target.closest("[data-rdel]"); if (!b) return;
  if (revArmed !== b.dataset.rdel) { revArmed = b.dataset.rdel; return renderReviews(); }
  revArmed = null; b.disabled = true;
  try { await deleteReview(cafe.id, b.dataset.rdel); await loadReviews(); window.dispatchEvent(new CustomEvent("cafelle:review")); }
  catch (err) { b.disabled = false; }
});

function notifyNew() {
  const ids = orders.filter((o) => o.status === "baru").map((o) => o.id);
  if (lastNew && ids.some((id) => !lastNew.has(id))) beep();
  lastNew = new Set(ids);
  updateBadges();
}
function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)(), o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 880; g.gain.setValueAtTime(0.15, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.4);
  } catch (_) {}
}
function updateBadges() {
  const n = cafe ? orders.filter((o) => o.status === "baru").length : 0;
  for (const id of ["newBadge", "navBadge", "modeBadge"]) { const el = $(id); if (el) { el.textContent = n; el.hidden = !n; } }
}

function render() {
  if (!cafe) return;
  if (tab === "orders") renderOrders();
  if (tab === "history") renderHistory();
  if (tab === "settings") renderSettings();
}

function orderCard(o) {
  const act = [];
  if (o.status === "baru" || o.status === "diproses")
    act.push(`<button class="btn danger sm${armed === o.id ? " armed" : ""}" data-cancel="${esc(o.id)}">${armed === o.id ? "Yakin batalkan?" : "Batalkan"}</button>`);
  if (o.status === "baru") act.push(`<button class="btn sm" data-status="diproses" data-id="${esc(o.id)}">Terima & proses</button>`);
  if (o.status === "diproses") act.push(`<button class="btn sm" data-status="selesai" data-id="${esc(o.id)}">Selesai</button>`);
  const pay = o.status === "dibatalkan" ? "" : o.payment === "berhasil" ? "" :
    o.method === "midtrans" && o.payment === "menunggu" ? `<p class="ometa autopay">Menunggu pembayaran QRIS otomatis. Status lunas akan berubah sendiri.</p>` :
    `<div class="opay">${o.payment === "menunggu" ? `<button class="btn ghost sm" data-pay="gagal" data-id="${esc(o.id)}">Gagal</button>` : ""}
      <button class="btn ghost sm" data-pay="berhasil" data-id="${esc(o.id)}">Tandai lunas</button></div>`;
  return `<article class="ocard st-${esc(o.status)}">
    <div class="otop"><div><b>${esc(orderCode(o.id))}</b> · ${esc(o.customerName)}</div><div class="ochips">${chip("st", o.status)}${chip("pay", o.payment)}</div></div>
    <p class="ometa">${fmtTime(o.createdAt)} · ${METHOD[o.method] || esc(o.method)}${o.note ? " · " + esc(o.note) : ""}
      · <span class="${o.stockTaken ? "stk ok" : "stk"}">${o.stockTaken ? "Stok sudah dipotong" : "Stok belum dipotong"}</span></p>
    <ul class="oitems">${(o.items || []).map((i) => `<li><span>${i.qty}× ${esc(i.name)}${i.basePrice > i.price ? ` <em class="disc">diskon</em>` : ""}</span><b>${rupiah(i.price * i.qty)}</b></li>`).join("")}
      <li class="sum"><span>Total</span><b>${rupiah(o.total)}</b></li></ul>
    ${pay}<div class="oact">${act.join("")}</div></article>`;
}

function renderOrders() {
  const active = orders.filter((o) => o.status === "baru" || o.status === "diproses");
  const n = { aktif: active.length, baru: active.filter((o) => o.status === "baru").length, diproses: active.filter((o) => o.status === "diproses").length };
  $("oFilter").innerHTML = [["aktif", "Semua aktif"], ["baru", "Baru"], ["diproses", "Diproses"]]
    .map(([k, t]) => `<button class="chip" data-ofilter="${k}" aria-pressed="${oFilter === k}">${t} <small>${n[k]}</small></button>`).join("");
  if (!loaded) { $("orderList").innerHTML = `<div class="empty"><p>Memuat pesanan…</p></div>`; return; }
  const list = active.filter((o) => oFilter === "aktif" || o.status === oFilter).sort((a, b) => a.createdAt - b.createdAt);
  $("orderList").innerHTML = list.length ? `<div class="olist">${list.map(orderCard).join("")}</div>`
    : `<div class="empty"><p>Belum ada pesanan ${oFilter === "aktif" ? "aktif" : oFilter}. Pesanan baru dari pelanggan muncul di sini secara otomatis.</p></div>`;
}

$("oFilter").addEventListener("click", (e) => { const b = e.target.closest("[data-ofilter]"); if (b) { oFilter = b.dataset.ofilter; renderOrders(); } });

$("viewKasir").addEventListener("click", async (e) => {
  const t = (a) => e.target.closest("[" + a + "]");
  let b;
  try {
    if ((b = t("data-cancel"))) {
      const id = b.dataset.cancel;
      if (armed !== id) { armed = id; return render(); }
      armed = null; b.disabled = true; await setOrderStatus(cafe.id, id, "dibatalkan");
    } else if ((b = t("data-status"))) {
      b.disabled = true; armed = null; await setOrderStatus(cafe.id, b.dataset.id, b.dataset.status);
    } else if ((b = t("data-pay"))) {
      b.disabled = true; await setPayment(cafe.id, b.dataset.id, b.dataset.pay);
    }
  } catch (err) { alertIn(b, errText(err)); }
});
function alertIn(b, text) {
  const card = b && b.closest(".ocard");
  if (card) { let m = card.querySelector(".msg"); if (!m) { m = document.createElement("p"); m.className = "msg"; card.appendChild(m); } m.textContent = text; }
  if (b) b.disabled = false;
}

const RANGES = { hari: ["Hari ini", () => startOfDay()], minggu: ["Minggu ini", () => weekStart()], bulan: [HISTORY_DAYS + " hari", () => Date.now() - HISTORY_DAYS * 86400000] };
function renderHistory() {
  renderReviews();
  $("hRange").innerHTML = Object.entries(RANGES).map(([k, [t]]) => `<button class="chip" data-range="${k}" aria-pressed="${range === k}">${t}</button>`).join("");
  if (!loaded) { $("hList").innerHTML = `<div class="empty"><p>Memuat riwayat…</p></div>`; $("hStats").innerHTML = ""; return; }
  const since = RANGES[range][1]();
  const list = orders.filter((o) => o.createdAt >= since);
  const done = list.filter((o) => o.status === "selesai"), cancel = list.filter((o) => o.status === "dibatalkan");
  const omzet = done.reduce((s, o) => s + o.total, 0);
  $("hStats").innerHTML = [["Transaksi selesai", done.length], ["Pendapatan", rupiah(omzet)], ["Dibatalkan", cancel.length]]
    .map(([l, v]) => `<div class="stat"><span>${l}</span><b>${v}</b></div>`).join("");
  const sold = {};
  list.filter((o) => o.status === "diproses" || o.status === "selesai").forEach((o) => (o.items || []).forEach((i) => {
    const k = i.menuId || i.name; (sold[k] ||= { name: i.name, qty: 0, rp: 0 }); sold[k].qty += i.qty; sold[k].rp += i.price * i.qty;
  }));
  const top = Object.values(sold).sort((a, b) => b.qty - a.qty).slice(0, 5);
  $("hTop").innerHTML = top.length ? `<h3 class="msub">Menu terlaris · ${esc(RANGES[range][0].toLowerCase())}</h3><ol class="toplist">${top.map((t) =>
    `<li><span>${esc(t.name)}</span><b>${t.qty} terjual</b><small>${rupiah(t.rp)}</small></li>`).join("")}</ol>` : "";
  $("hList").innerHTML = list.length ? `<div class="hlist">${list.map((o) => `<div class="hrow st-${esc(o.status)}">
      <div class="hmain"><b>${esc(orderCode(o.id))} · ${esc(o.customerName)}</b>
        <span>${fmtDate(o.createdAt)} ${fmtTime(o.createdAt)} · ${METHOD[o.method] || ""} · ${(o.items || []).map((i) => i.qty + "× " + esc(i.name)).join(", ")}</span></div>
      <div class="hside"><b>${rupiah(o.total)}</b><div class="ochips">${chip("st", o.status)}${chip("pay", o.payment)}</div></div></div>`).join("")}</div>`
    : `<div class="empty"><p>Belum ada transaksi pada periode ini.</p></div>`;
}
$("hRange").addEventListener("click", (e) => { const b = e.target.closest("[data-range]"); if (b) { range = b.dataset.range; renderHistory(); } });

function renderSettings() {
  if (!cafe) return;
  renderCrowd(); renderGallery();
  const ok = safeImg(qris);
  $("qrPrev").hidden = !ok; if (ok) $("qrPrev").src = qris; else $("qrPrev").removeAttribute("src");
  $("qrDel").hidden = !ok;
  $("qrState").textContent = ok ? "QRIS aktif. Pelanggan bisa memilih pembayaran QRIS." : "Belum ada QRIS. Pilihan QRIS tidak muncul untuk pelanggan.";
  $("waState").textContent = cafe.phone ? "Aktif: wa.me/" + cafe.phone : "Belum diisi. Tombol pesan via WhatsApp tidak muncul untuk pelanggan.";
}
$("setSave").onclick = async () => {
  const raw = $("setPhone").value.trim(), phone = raw ? normalizePhone(raw) : "";
  if (raw && !phone) { say("setMsg", "Nomor tidak valid. Contoh: 081234567890."); return; }
  $("setSave").disabled = true;
  try { await setPhone(cafe.id, phone); say("setMsg", phone ? "Nomor WhatsApp tersimpan." : "Nomor WhatsApp dihapus.", true); }
  catch (e) { say("setMsg", errText(e)); }
  finally { $("setSave").disabled = false; }
};
$("qrFile").onchange = async (e) => {
  const f = e.target.files && e.target.files[0]; if (!f) return;
  say("qrMsg", "Mengompres gambar QRIS…", true);
  try {
    const data = await compressImage(f, { maxSide: 1100, maxBytes: 280000 });
    await saveQris(cafe.id, data);
    say("qrMsg", `QRIS tersimpan (${sizeKb(data)} KB). Coba scan dari HP untuk memastikan masih terbaca.`, true);
  } catch (err) {
    say("qrMsg", err && err.code ? errText(err) : "Gambar tidak bisa dibaca. Coba foto/screenshot QRIS berformat JPG atau PNG.");
  } finally { $("qrFile").value = ""; }
};
$("qrDel").onclick = async () => {
  try { await deleteQris(cafe.id); say("qrMsg", "QRIS dihapus.", true); } catch (e) { say("qrMsg", errText(e)); }
};