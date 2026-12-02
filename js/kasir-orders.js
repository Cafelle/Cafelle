// Fitur 2 (sisi kasir): tab Pesanan, Riwayat, dan Pengaturan (nomor WhatsApp & QRIS).
import { $, esc } from "./utils.js";
import { rupiah } from "./menu.js";
import { compressImage, safeImg, sizeKb } from "./image.js";
import { ORDER_STATUS, PAY_STATUS, METHOD, HISTORY_DAYS, orderCode, normalizePhone, computeBest, weekStart, stockMessage,
  subscribeOrders, setOrderStatus, setPayment, setPhone, subscribeQris, saveQris, deleteQris, saveStats } from "./orders.js";

let cafe = null, orders = [], loaded = false, unsub = null, qrUnsub = null, qris = null;
let tab = "orders", oFilter = "aktif", range = "hari", armed = null, lastNew = null;
let best = null, lastSaved = "";

// Statistik terlaris otomatis untuk menu kasir (dibaca kasir.js lewat event "cafelle:best").
export const currentBest = () => best;

const fmtTime = (t) => new Date(t).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
const fmtDate = (t) => new Date(t).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
const startOfDay = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
const errText = (e) => (e && e.code === "stock-short" ? stockMessage(e) + " Tambah stok di tab Menu, atau batalkan pesanan."
  : e && e.code === "permission-denied" ? "Anda bukan pemilik cafe ini." : "Gagal menyimpan. Periksa koneksi lalu coba lagi.");
const say = (id, text, ok) => { $(id).textContent = text; $(id).classList.toggle("ok", !!ok); };
const chip = (kind, v) => `<span class="ochip ${kind}-${esc(v)}">${kind === "pay" ? "Bayar: " : ""}${esc((kind === "pay" ? PAY_STATUS : ORDER_STATUS)[v] || v)}</span>`;

/* ---------- Tab ---------- */
const TABS = { orders: "tabOrders", menu: "tabMenu", history: "tabHistory", settings: "tabSettings" };
function showTab(t) {
  tab = t;
  Object.entries(TABS).forEach(([k, id]) => { $(id).hidden = k !== t; });
  document.querySelectorAll("#kTabs [data-tab]").forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === t));
  render();
}
$("kTabs").addEventListener("click", (e) => { const b = e.target.closest("[data-tab]"); if (b) showTab(b.dataset.tab); });

/* ---------- Pasang ke cafe yang dipilih ---------- */
export function attachOrders(c) {
  const id = c ? c.id : null;
  if (cafe && cafe.id === id) { cafe = c; renderSettings(); return; }
  if (unsub) { unsub(); unsub = null; }
  if (qrUnsub) { qrUnsub(); qrUnsub = null; }
  cafe = c; orders = []; loaded = false; qris = null; armed = null; lastNew = null; best = null; lastSaved = "";
  if (!c) { updateBadges(); return; }
  unsub = subscribeOrders(id, (d) => { orders = d; loaded = true; notifyNew(); updateBest(); render(); },
    () => { loaded = true; $("orderList").innerHTML = `<div class="empty"><p>Pesanan tidak bisa dimuat. Pastikan aturan Firestore terbaru sudah di-Publish.</p></div>`; });
  qrUnsub = subscribeQris(id, (q) => { qris = q; renderSettings(); });
  $("setPhone").value = c.phone ? "0" + c.phone.slice(2) : "";
  $("setMsg").textContent = ""; $("qrMsg").textContent = "";
  showTab(tab);
}

// Hitung ulang terlaris; simpan ke assets/stats hanya jika hasilnya berubah.
function updateBest() {
  if (!cafe) return;
  best = computeBest(orders);
  window.dispatchEvent(new CustomEvent("cafelle:best"));
  const key = JSON.stringify(best);
  if (key === lastSaved) return;
  lastSaved = key;
  saveStats(cafe.id, best).catch(() => { lastSaved = ""; });
}
// Ganti hari/minggu saat kasir tetap terbuka: hitung ulang tiap 5 menit.
setInterval(() => { if (cafe && loaded) updateBest(); }, 5 * 60000);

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
  for (const id of ["newBadge", "navBadge"]) { const el = $(id); if (el) { el.textContent = n; el.hidden = !n; } }
}

function render() {
  if (!cafe) return;
  if (tab === "orders") renderOrders();
  if (tab === "history") renderHistory();
  if (tab === "settings") renderSettings();
}

/* ---------- Pesanan masuk ---------- */
function orderCard(o) {
  const act = [];
  if (o.status === "baru" || o.status === "diproses")
    act.push(`<button class="btn danger sm${armed === o.id ? " armed" : ""}" data-cancel="${esc(o.id)}">${armed === o.id ? "Yakin batalkan?" : "Batalkan"}</button>`);
  if (o.status === "baru") act.push(`<button class="btn sm" data-status="diproses" data-id="${esc(o.id)}">Terima & proses</button>`);
  if (o.status === "diproses") act.push(`<button class="btn sm" data-status="selesai" data-id="${esc(o.id)}">Selesai</button>`);
  const pay = o.status === "dibatalkan" ? "" : o.payment === "berhasil" ? "" :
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

/* ---------- Riwayat transaksi ---------- */
const RANGES = { hari: ["Hari ini", () => startOfDay()], minggu: ["Minggu ini", () => weekStart()], bulan: [HISTORY_DAYS + " hari", () => Date.now() - HISTORY_DAYS * 86400000] };
function renderHistory() {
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

/* ---------- Pengaturan pembayaran ---------- */
function renderSettings() {
  if (!cafe) return;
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
