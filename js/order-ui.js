// Fitur 2 (sisi pelanggan): lihat menu, keranjang, checkout QRIS / WhatsApp, dan "Pesanan saya".
import { $, esc } from "./utils.js";
import { dbReady, subscribeCafes } from "./cafes.js";
import { categoryGroups, catOf, rupiah, menuStatus, priceOf, priceHtml, badgeHtml } from "./menu.js";
import { safeImg } from "./image.js";
import { mainState, sourceText } from "./utils.js";
import { ratingSummary, latestReviews, getReview, addReview, ratingHtml, reviewItemHtml, starsHtml } from "./reviews.js";
import { subscribePhotos, PHOTO_KINDS } from "./gallery.js";
import { autoPayEnabled, requestQris } from "./payment.js";
import { ORDER_STATUS, PAY_STATUS, METHOD, orderCode, subscribePublicMenu, getQris, createOrder, watchOrder,
  subscribePublicStats, bestBadges, stockMessage } from "./orders.js";

const MINE_KEY = "cafelle:pesanan-saya", CART_KEY = "cafelle:keranjang", NAME_KEY = "cafelle:nama";
const ls = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} }
};
const ss = {
  get(k, d) { try { return JSON.parse(sessionStorage.getItem(k)) ?? d; } catch (_) { return d; } },
  set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (_) {} }
};

let cafes = [], cafe = null, menu = [], menuLoaded = false, menuUnsub = null, qris = null, stats = null, statsUnsub = null;
const BEST = "Best Seller", MAX_LINES = 15;
// Halaman cafe: galeri foto (Fitur 6) & ulasan (Fitur 5)
let photos = [], photosUnsub = null, rating = null, reviews = [], showReviews = false, pvIndex = 0;
const reviewed = {}, REVIEWED_KEY = "cafelle:sudah-ulas";
let rvStars = 0, rvText = "", rvSending = false;
const isReviewed = (id) => ls.get(REVIEWED_KEY, []).includes(id);
const autoOf = (m) => bestBadges(stats)[m.id] || [];
const isBest = (m) => !!m.bestSeller || autoOf(m).length > 0;
let step = "menu", cat = "Semua", method = null, sending = false;
let carts = ss.get(CART_KEY, {});          // { cafeId: { menuId: qty } }
let doneOrder = null, doneUnsub = null;     // pesanan yang sedang ditampilkan statusnya
const myWatch = new Map(), myData = new Map();

const cart = () => (cafe ? (carts[cafe.id] ||= {}) : {});
const saveCart = () => ss.set(CART_KEY, carts);
const cartLines = () => Object.entries(cart())
  .map(([id, qty]) => ({ m: menu.find((x) => x.id === id), qty }))
  .filter((l) => l.m && l.qty > 0 && menuStatus(l.m) === "ok");
const cartCount = () => cartLines().reduce((s, l) => s + l.qty, 0);
const cartTotal = () => cartLines().reduce((s, l) => s + l.qty * priceOf(l.m), 0);
const maxQty = (m) => Math.max(0, Math.min(99, m.stock || 0));

// Stok berubah (dipesan orang lain / diubah kasir): sesuaikan isi keranjang secara otomatis.
function clampCart() {
  let changed = [];
  for (const [id, q] of Object.entries(cart())) {
    const m = menu.find((x) => x.id === id), max = m && menuStatus(m) === "ok" ? maxQty(m) : 0;
    if (q > max) { if (max) cart()[id] = max; else delete cart()[id]; if (m) changed.push(max ? `${m.name} tinggal ${max}` : `${m.name} habis`); }
  }
  if (changed.length) {
    saveCart();
    const t = "Stok berubah: " + changed.join(", ") + ". Keranjang sudah disesuaikan.";
    $("oMenuMsg").textContent = t; if (step === "cart") $("oMsg").textContent = t;
  }
}

/* ---------- Buka / tutup ---------- */
function openOrder(cafeId) {
  cafe = cafes.find((c) => c.id === cafeId) || null;
  if (!cafe) return;
  step = "menu"; cat = "Semua"; method = null; menu = []; menuLoaded = false; qris = null; stopDone();
  $("oCafe").textContent = cafe.name; $("oMsg").textContent = "";
  $("oName").value = ls.get(NAME_KEY, ""); $("oNote").value = "";
  if (menuUnsub) menuUnsub();
  menuUnsub = subscribePublicMenu(cafe.id, (d) => { menu = d; menuLoaded = true; clampCart(); render(); },
    () => { menuLoaded = true; menu = []; render(); });
  getQris(cafe.id).then((q) => { qris = q; if (step === "cart") render(); });
  if (statsUnsub) statsUnsub();
  stats = null; statsUnsub = subscribePublicStats(cafe.id, (d) => { stats = d; if (step === "menu") render(); });
  loadCafeInfo(cafe.id);
  render();
  $("orderDlg").showModal();
}
function loadCafeInfo(id) {
  if (photosUnsub) photosUnsub();
  photos = []; rating = null; reviews = []; showReviews = false;
  photosUnsub = subscribePhotos(id, (d) => { photos = d; if (step === "menu") renderInfo(); });
  ratingSummary(id).then((r) => { rating = r; if (step === "menu") renderInfo(); });
  latestReviews(id, 20).then((r) => { reviews = r; if (step === "menu") renderInfo(); });
}
function stopPhotos() { if (photosUnsub) { photosUnsub(); photosUnsub = null; } }

// Info cafe di atas menu: keramaian, rating, galeri, ulasan
function renderInfo() {
  if (!cafe) return;
  const r = rating && rating.n ? ratingHtml(rating) : `<span class="rating none">Belum ada ulasan</span>`;
  const st = mainState(cafe);
  const how = sourceText(st, cafe);
  $("oInfo").innerHTML = `<span class="crowd ${st.key}">${esc(st.label)}${how ? ` <small>· ${esc(how)}</small>` : ""}</span>${r}${reviews.length
    ? `<button class="link sm" type="button" id="oRevToggle">${showReviews ? "Tutup ulasan" : "Lihat ulasan"}</button>` : ""}`;
  $("oGallery").hidden = !photos.length;
  $("oGallery").innerHTML = photos.map((p, i) => safeImg(p.data)
    ? `<button class="gthumb" type="button" data-photo="${i}"><img src="${p.data}" alt="${esc(p.caption || PHOTO_KINDS[p.kind] || "Foto cafe")}" loading="lazy"><span>${esc(PHOTO_KINDS[p.kind] || "")}</span></button>` : "").join("");
  $("oReviews").hidden = !showReviews;
  $("oReviews").innerHTML = showReviews ? reviews.map((x) => reviewItemHtml(x)).join("") : "";
}
function closeOrder() {
  if (menuUnsub) { menuUnsub(); menuUnsub = null; }
  stopStats(); stopDone(); stopPhotos();
  if ($("orderDlg").open) $("orderDlg").close();
}
function stopStats() { if (statsUnsub) { statsUnsub(); statsUnsub = null; } }
function stopDone() { if (doneUnsub) { doneUnsub(); doneUnsub = null; } doneOrder = null; }
$("oClose").onclick = closeOrder;
$("orderDlg").addEventListener("close", () => { if (menuUnsub) { menuUnsub(); menuUnsub = null; } stopStats(); stopDone(); stopPhotos(); });

/* ---------- Render ---------- */
let shownStep = null;
function render() {
  if (step !== shownStep) { shownStep = step; $("orderDlg").scrollTop = 0; }
  $("oStepMenu").hidden = step !== "menu";
  $("oStepCart").hidden = step !== "cart";
  $("oStepDone").hidden = step !== "done";
  if (step === "menu") { renderInfo(); renderMenu(); }
  if (step === "cart") renderCart();
  if (step === "done") renderDone();
  renderBar();
}

function thumb(m, cls = "mthumb") {
  return `<div class="${cls}">${safeImg(m.photo) ? `<img src="${m.photo}" alt="" loading="lazy">`
    : `<span>${esc((m.name || "?").charAt(0).toUpperCase())}</span>`}</div>`;
}
function qtyCtl(m, qty) {
  const st = menuStatus(m);
  if (st !== "ok") return `<button class="btn sm" disabled>${st === "habis" ? "Habis" : "Tidak tersedia"}</button>`;
  if (!qty) return `<button class="btn sm" data-inc="${esc(m.id)}">+ Tambah</button>`;
  return `<div class="qty"><button data-dec="${esc(m.id)}" aria-label="Kurangi ${esc(m.name)}">−</button><b>${qty}</b>
    <button data-inc="${esc(m.id)}" aria-label="Tambah ${esc(m.name)}"${qty >= maxQty(m) ? " disabled" : ""}>+</button></div>`;
}

function renderMenu() {
  if (!menuLoaded) { $("oMenu").innerHTML = `<div class="empty"><p>Memuat menu…</p></div>`; $("oCats").innerHTML = ""; return; }
  if (!menu.length) { $("oMenu").innerHTML = `<div class="empty"><p>Cafe ini belum mengisi menu.</p></div>`; $("oCats").innerHTML = ""; return; }
  const groups = categoryGroups(cafe, menu.map(catOf))
    .map((g) => ({ name: g.name, cats: g.cats.filter((c) => menu.some((m) => catOf(m) === c)) }))
    .filter((g) => g.cats.length);
  const chipList = groups.flatMap((g) => [{ key: g.name, cats: g.cats, group: true },
    ...g.cats.filter((c) => c !== g.name).map((c) => ({ key: c, cats: [c] }))]);
  if (cat !== "Semua" && cat !== BEST && !chipList.some((x) => x.key === cat)) cat = "Semua";
  const bestItems = menu.filter(isBest);
  if (cat === BEST && !bestItems.length) cat = "Semua";
  const sel = cat === BEST ? { key: BEST, cats: [...new Set(bestItems.map(catOf))], best: true } : chipList.find((x) => x.key === cat);
  $("oCats").innerHTML = `<button class="chip" data-ocat="Semua" aria-pressed="${cat === "Semua"}">Semua</button>`
    + (bestItems.length ? `<button class="chip bchip" data-ocat="${BEST}" aria-pressed="${cat === BEST}">${BEST}</button>` : "")
    + chipList.map((x) => `<button class="chip${x.group ? " gchip" : ""}" data-ocat="${esc(x.key)}" aria-pressed="${cat === x.key}">${esc(x.key)}</button>`).join("");
  const rank = { ok: 0, habis: 1, off: 2 };
  const itemsHtml = (c) => menu.filter((m) => catOf(m) === c && (!sel || !sel.best || isBest(m)))
    .sort((a, b) => rank[menuStatus(a)] - rank[menuStatus(b)] || isBest(b) - isBest(a) || a.name.localeCompare(b.name, "id"))
    .map((m) => {
      const st = menuStatus(m);
      return `<article class="mitem cust ${st}">${thumb(m)}
        <div class="minfo">${badgeHtml(m, autoOf(m))}<h3>${esc(m.name)}</h3><p class="mprice">${priceHtml(m)}</p>
        ${m.desc ? `<p class="mdesc">${esc(m.desc)}</p>` : ""}</div>
        <div class="mside">${st === "habis" ? `<span class="tag habis">HABIS</span>` : st === "off" ? `<span class="tag off">Tidak tersedia</span>` : `<span class="mstock">Sisa ${m.stock}</span>`}
        ${qtyCtl(m, cart()[m.id] || 0)}</div></article>`;
    }).join("");
  $("oMenu").innerHTML = groups.map((g) => {
    const cats = g.cats.filter((c) => !sel || sel.cats.includes(c));
    if (!cats.length) return "";
    return `<h4 class="mgroup">${esc(g.name)}</h4>` + cats.map((c) =>
      (c === g.name ? "" : `<h5 class="msub">${esc(c)}</h5>`) + `<div class="mlist">${itemsHtml(c)}</div>`).join("");
  }).join("");
}

function renderCart() {
  const lines = cartLines();
  if (!lines.length) { step = "menu"; return render(); }
  $("oCart").innerHTML = lines.map(({ m, qty }) => `<div class="cline">${thumb(m, "cthumb")}
      <div class="cinfo"><b>${esc(m.name)}</b><span>${priceHtml(m)} × ${qty}</span></div>
      <div class="cright"><b>${rupiah(priceOf(m) * qty)}</b>${qtyCtl(m, qty)}</div></div>`).join("")
    + `<div class="ctotal"><span>Total</span><b>${rupiah(cartTotal())}</b></div>`;
  const hasQris = !!qris, hasWa = !!cafe.phone, hasAuto = autoPayEnabled();
  if (method === "qris" && !hasQris) method = null;
  if (method === "wa" && !hasWa) method = null;
  if (method === "midtrans" && !hasAuto) method = null;
  if (!method) method = hasAuto ? "midtrans" : hasQris ? "qris" : hasWa ? "wa" : null;
  $("oPay").innerHTML = [
    ...(hasAuto ? [["midtrans", "QRIS otomatis", "Scan & bayar dari aplikasi apa pun. Lunas terdeteksi otomatis, tanpa menunggu kasir.", true]] : []),
    ["qris", hasAuto ? "QRIS cafe (dikonfirmasi kasir)" : "QRIS", hasQris ? "Scan QR dari cafe, lalu kasir mengonfirmasi pembayaran." : "Cafe ini belum menyediakan QRIS.", hasQris],
    ["wa", "Pesan via WhatsApp", hasWa ? "Kirim pesanan ke WhatsApp cafe, bayar di kasir." : "Cafe ini belum mengisi nomor WhatsApp.", hasWa]
  ].map(([k, t, d, ok]) => `<button type="button" class="payopt" data-pay="${k}" aria-pressed="${method === k}"${ok ? "" : " disabled"}>
      <b>${t}</b><span>${d}</span></button>`).join("");
  if (!hasQris && !hasWa && !hasAuto) $("oMsg").textContent = "Cafe ini belum mengatur metode pembayaran. Silakan pesan langsung di kasir.";
}

function chip(kind, val) {
  const label = kind === "pay" ? PAY_STATUS[val] : ORDER_STATUS[val];
  return `<span class="ochip ${kind}-${esc(val)}">${kind === "pay" ? "Pembayaran: " : ""}${esc(label || val)}</span>`;
}

function waLink(o) {
  const lines = o.items.map((i) => `- ${i.qty}x ${i.name} (${rupiah(i.price * i.qty)})`).join("\n");
  const text = `Halo ${cafe.name}, saya mau pesan:\n\nNama: ${o.customerName}\nPesanan:\n${lines}\nTotal: ${rupiah(o.total)}\n`
    + `Catatan/Meja: ${o.note || "-"}\nKode pesanan: ${orderCode(o.id)}`;
  return "https://wa.me/" + cafe.phone + "?text=" + encodeURIComponent(text);
}

function renderDone() {
  const o = doneOrder;
  if (!o) { $("oDone").innerHTML = `<div class="empty"><p>Pesanan tidak ditemukan.</p></div>`; return; }
  const paid = o.payment === "berhasil" && o.status !== "dibatalkan";
  const head = (paid ? `<div class="paid" role="status"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>
      <b>Pembayaran berhasil</b><span>${rupiah(o.total)} · ${esc(orderCode(o.id))}</span></div>` : "")
    + `<div class="dhead"><p class="eyebrow">Pesanan ${esc(orderCode(o.id))}</p>
    <h4>${o.status === "dibatalkan" ? "Pesanan dibatalkan" : o.status === "selesai" ? "Pesanan selesai" : paid ? "Pesanan sedang disiapkan" : o.method === "qris" || o.method === "midtrans" ? "Menunggu pembayaran" : "Pesanan terkirim"}</h4>
    <div class="ochips">${chip("st", o.status)}${chip("pay", o.payment)}</div></div>`;
  const items = `<ul class="oitems">${o.items.map((i) => `<li><span>${i.qty}× ${esc(i.name)}</span><b>${rupiah(i.price * i.qty)}</b></li>`).join("")}
    <li class="sum"><span>Total</span><b>${rupiah(o.total)}</b></li></ul>`;
  let body = "";
  if (o.status === "dibatalkan") body = `<p class="dnote bad">Pesanan ini dibatalkan oleh kasir. Silakan hubungi kasir jika ada pertanyaan.</p>`;
  else if (o.status === "selesai") body = `<p class="dnote good">Pesanan sudah selesai. Terima kasih sudah berkunjung!</p>`;
  else if (o.method === "midtrans") body = autoPayBody(o);
  else if (o.method === "qris") {
    if (o.payment === "berhasil") body = `<p class="dnote good">Terima kasih! Pembayaran sudah dikonfirmasi kasir. Status pesanan diperbarui otomatis di sini.</p>`;
    else body = `${safeImg(qris) ? `<img class="qris" src="${qris}" alt="Kode QRIS ${esc(cafe.name)}">` : `<p class="dnote">Memuat QRIS…</p>`}
      <p class="dnote">Scan QRIS di atas dengan aplikasi bank atau e-wallet, lalu <b>masukkan nominal ${rupiah(o.total)}</b>. Kasir akan mengonfirmasi pembayaran dan statusnya berubah otomatis di sini.</p>
      ${o.payment === "gagal" ? `<p class="dnote bad">Pembayaran ditandai gagal. Silakan coba lagi atau hubungi kasir.</p>` : ""}`;
  } else body = `<a class="btn wide wa" href="${waLink(o)}" target="_blank" rel="noopener">Kirim pesanan lewat WhatsApp</a>
      <p class="dnote">Pesanan sudah tercatat di kasir. Tekan tombol di atas untuk mengirim rinciannya ke WhatsApp cafe. Pembayaran dilakukan di kasir.</p>`;
  $("oDone").innerHTML = head + body + reviewBox(o) + items + (o.note ? `<p class="dnote">Catatan: ${esc(o.note)}</p>` : "");
}

/* ---------- QRIS otomatis (Midtrans) ---------- */
const autoQr = {};          // orderId -> { qrUrl, expiresAt, sandbox, demo } | { error } | { loading: true }
const okQrUrl = (u) => typeof u === "string" && (/^https:\/\/api(\.sandbox)?\.midtrans\.com\/[A-Za-z0-9/_~.-]+$/.test(u) || safeImg(u));
async function fetchAutoQr(cafeId, orderId) {
  autoQr[orderId] = { loading: true }; if (doneOrder && doneOrder.id === orderId) renderDone();
  try { autoQr[orderId] = await requestQris(cafeId, orderId); }
  catch (e) { autoQr[orderId] = { error: e.code === "status" ? "Pesanan ini sudah tidak menunggu pembayaran." : "QRIS otomatis gagal dibuat. Periksa koneksi lalu tekan Coba lagi." }; }
  if (doneOrder && doneOrder.id === orderId) renderDone();
}
function autoPayBody(o) {
  if (o.payment === "berhasil") return `<p class="dnote good">Terima kasih! Pembayaran terdeteksi otomatis. Status pesanan diperbarui otomatis di sini.</p>`;
  if (o.payment === "gagal") return `<p class="dnote bad">Pembayaran gagal atau QRIS kedaluwarsa.</p>`;
  const pg = o.pg || {}, a = autoQr[o.id] || {};
  const qrUrl = pg.qrUrl || a.qrUrl, expiresAt = pg.expiresAt || a.expiresAt, sandbox = pg.sandbox ?? a.sandbox, demo = pg.demo || a.demo;
  if (a.error && !qrUrl) return `<p class="dnote bad">${esc(a.error)}</p><button class="btn wide" type="button" data-retryqr="${esc(o.id)}">Coba lagi</button>`;
  if (!okQrUrl(qrUrl)) return `<p class="dnote">Menyiapkan QRIS pembayaran…</p>`;
  const expired = expiresAt && expiresAt < Date.now();
  if (expired) return `<p class="dnote bad">QRIS sudah kedaluwarsa. Tekan tombol di bawah untuk membuat QRIS baru.</p><button class="btn wide" type="button" data-retryqr="${esc(o.id)}">Buat QRIS baru</button>`;
  return `<img class="qris" src="${esc(qrUrl)}" alt="QRIS pembayaran pesanan ${esc(orderCode(o.id))}">
    <p class="dnote">Scan dengan aplikasi bank atau e-wallet apa pun. Nominal <b>${rupiah(o.total)}</b> sudah terisi otomatis.
      Berlaku <b id="qrLeft">${leftText(expiresAt)}</b> lagi. Layar ini berubah sendiri begitu pembayaran masuk.</p>
    ${demo ? `<p class="dnote sandbox">Mode demo: pembayaran disimulasikan otomatis dalam beberapa detik.</p>`
      : sandbox ? `<div class="dnote sandbox"><b>Mode uji (Sandbox Midtrans):</b> belum memakai uang sungguhan. Untuk mensimulasikan pembayaran, salin link QR di bawah lalu tempel di <a href="https://simulator.sandbox.midtrans.com/v2/qris/index" target="_blank" rel="noopener">QRIS Simulator Midtrans</a>.
          <div class="addrow"><input readonly value="${esc(qrUrl)}" aria-label="Link QR"><button class="btn ghost sm" type="button" data-copyqr="${esc(qrUrl)}">Salin</button></div></div>` : ""}`;
}
const leftText = (t) => { const s = Math.max(0, Math.round(((t || 0) - Date.now()) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
setInterval(() => {   // hitung mundur masa berlaku QRIS
  const el = document.getElementById("qrLeft"); if (!el || !doneOrder) return;
  const t = (doneOrder.pg && doneOrder.pg.expiresAt) || (autoQr[doneOrder.id] || {}).expiresAt;
  if (t && t < Date.now()) renderDone(); else el.textContent = leftText(t);
}, 1000);

// Fitur 5: ulasan setelah transaksi selesai (1 pesanan = 1 ulasan)
function reviewBox(o) {
  if (o.status !== "selesai") return "";
  if (!(o.id in reviewed)) {
    reviewed[o.id] = undefined;
    getReview(doneCafeId, o.id).then((r) => { reviewed[o.id] = r || null; if (doneOrder && doneOrder.id === o.id) renderDone(); });
    return `<div class="revbox"><p class="meta">Memuat ulasan…</p></div>`;
  }
  const r = reviewed[o.id];
  if (r === undefined) return `<div class="revbox"><p class="meta">Memuat ulasan…</p></div>`;
  if (r) return `<div class="revbox done"><p><b>Terima kasih atas ulasan Anda!</b></p>${reviewItemHtml(r)}</div>`;
  return `<div class="revbox"><h5>Bagaimana pengalaman Anda di ${esc(cafe ? cafe.name : "cafe ini")}?</h5>
    <div class="starpick" role="radiogroup" aria-label="Beri bintang">${[1, 2, 3, 4, 5].map((n) =>
      `<button type="button" data-star="${n}" aria-label="${n} bintang" aria-pressed="${rvStars >= n}">★</button>`).join("")}</div>
    <textarea id="rvText" maxlength="300" rows="3" placeholder="Ceritakan rasa menu, pelayanan, atau suasananya (opsional)">${esc(rvText)}</textarea>
    <button class="btn wide" type="button" id="rvSend"${rvSending ? " disabled" : ""}>${rvSending ? "Mengirim…" : "Kirim ulasan"}</button>
    <p class="msg" id="rvMsg"></p></div>`;
}
let doneCafeId = null;

function renderBar() {
  const n = cartCount();
  const b = $("oNext");
  $("oBar").hidden = (step === "menu" && !n);
  if (step === "menu") { b.textContent = `Lihat keranjang · ${n} item · ${rupiah(cartTotal())}`; b.disabled = false; }
  else if (step === "cart") { b.textContent = sending ? "Mengirim pesanan…" : `Buat pesanan · ${rupiah(cartTotal())}`; b.disabled = sending || !method; }
  else { b.textContent = "Selesai"; b.disabled = false; }
}

/* ---------- Interaksi ---------- */
$("orderDlg").addEventListener("click", (e) => {
  const t = (a) => e.target.closest("[" + a + "]");
  let b;
  if ((b = t("data-ocat"))) { cat = b.dataset.ocat; renderMenu(); }
  else if ((b = t("data-inc"))) {
    const m = menu.find((x) => x.id === b.dataset.inc); if (!m) return;
    if (!cart()[m.id] && Object.values(cart()).filter((q) => q > 0).length >= MAX_LINES) {
      $("oMenuMsg").textContent = `Satu pesanan maksimal ${MAX_LINES} jenis menu.`; return;
    }
    $("oMenuMsg").textContent = "";
    cart()[m.id] = Math.min(maxQty(m), (cart()[m.id] || 0) + 1); saveCart(); render();
  } else if ((b = t("data-dec"))) {
    const id = b.dataset.dec; cart()[id] = Math.max(0, (cart()[id] || 0) - 1);
    if (!cart()[id]) delete cart()[id]; saveCart(); render();
  } else if ((b = t("data-pay"))) { method = b.dataset.pay; $("oMsg").textContent = ""; render(); }
  else if ((b = t("data-star"))) { rvText = ($("rvText") || {}).value || rvText; rvStars = +b.dataset.star; renderDone(); }
  else if ((b = t("data-photo"))) openPhoto(+b.dataset.photo);
  else if (e.target.closest("#oRevToggle")) { showReviews = !showReviews; renderInfo(); }
  else if (e.target.closest("#rvSend")) sendReview();
  else if ((b = t("data-retryqr"))) { if (doneOrder) fetchAutoQr(doneCafeId, doneOrder.id); }
  else if ((b = t("data-copyqr"))) { navigator.clipboard && navigator.clipboard.writeText(b.dataset.copyqr).then(() => { b.textContent = "Tersalin"; }).catch(() => {}); }
});
$("orderDlg").addEventListener("input", (e) => { if (e.target.id === "rvText") rvText = e.target.value; });

async function sendReview() {
  const o = doneOrder; if (!o || rvSending) return;
  rvText = ($("rvText") || {}).value || rvText;
  if (!rvStars) { $("rvMsg").textContent = "Pilih 1 sampai 5 bintang dulu."; return; }
  rvSending = true; renderDone();
  try {
    const data = { rating: rvStars, text: rvText.trim().slice(0, 300), name: o.customerName };
    await addReview(doneCafeId, o.id, data);
    reviewed[o.id] = { ...data, ts: Date.now() };
    ls.set(REVIEWED_KEY, [...ls.get(REVIEWED_KEY, []), o.id].slice(-50));
    window.dispatchEvent(new CustomEvent("cafelle:review"));
    renderMine();
  } catch (e) {
    rvSending = false; renderDone();
    $("rvMsg").textContent = e && e.code === "permission-denied"
      ? "Ulasan tidak bisa dikirim. Pesanan harus berstatus Selesai dan belum pernah diulas."
      : "Gagal mengirim ulasan. Periksa koneksi lalu coba lagi.";
    return;
  }
  rvSending = false; renderDone();
}

// Penampil foto galeri
function openPhoto(i) {
  if (!photos.length) return;
  pvIndex = (i + photos.length) % photos.length;
  const p = photos[pvIndex];
  if (!safeImg(p.data)) return;
  $("pvImg").src = p.data; $("pvImg").alt = p.caption || "Foto cafe";
  $("pvCap").textContent = [PHOTO_KINDS[p.kind], p.caption].filter(Boolean).join(" · ") + `  (${pvIndex + 1}/${photos.length})`;
  if (!$("photoDlg").open) $("photoDlg").showModal();
}
$("pvPrev").onclick = () => openPhoto(pvIndex - 1);
$("pvNext").onclick = () => openPhoto(pvIndex + 1);
$("pvClose").onclick = () => $("photoDlg").close();
$("photoDlg").addEventListener("keydown", (e) => { if (e.key === "ArrowLeft") openPhoto(pvIndex - 1); if (e.key === "ArrowRight") openPhoto(pvIndex + 1); });
$("oBack").onclick = () => { step = "menu"; render(); };

$("oNext").onclick = async () => {
  if (step === "menu") { step = "cart"; $("oMsg").textContent = ""; return render(); }
  if (step === "done") return closeOrder();
  const name = $("oName").value.trim(), note = $("oNote").value.trim(), lines = cartLines();
  if (!name) { $("oMsg").textContent = "Isi nama pemesan."; $("oName").focus(); return; }
  if (!method) { $("oMsg").textContent = "Pilih metode pembayaran."; return; }
  if (!lines.length) { step = "menu"; return render(); }
  const over = lines.find((l) => l.qty > maxQty(l.m));
  if (over) { $("oMsg").textContent = `Stok ${over.m.name} tinggal ${maxQty(over.m)}.`; return; }
  sending = true; renderBar();
  try {
    const o = await createOrder(cafe.id, { customerName: name, note, method,
      lines: lines.map(({ m, qty }) => ({ menuId: m.id, qty })) });
    ls.set(NAME_KEY, name);
    carts[cafe.id] = {}; saveCart();
    remember(cafe, o);
    showDone(cafe.id, o);
    if (o.method === "midtrans") fetchAutoQr(cafe.id, o.id);
  } catch (e) {
    $("oMsg").textContent = e.code === "stock-short" ? stockMessage(e) + " Jumlah di keranjang sudah disesuaikan."
      : "Pesanan gagal dikirim. Periksa koneksi lalu coba lagi.";
    if (e.code === "stock-short") { lines.forEach(({ m }) => { const q = cart()[m.id]; if (q > maxQty(m)) cart()[m.id] = maxQty(m); if (!cart()[m.id]) delete cart()[m.id]; }); saveCart(); render(); }
  }
  finally { sending = false; renderBar(); }
};

function showDone(cafeId, o) {
  stopDone(); doneOrder = o; step = "done"; doneCafeId = cafeId; rvStars = 0; rvText = "";
  doneUnsub = watchOrder(cafeId, o.id, (d) => { if (d) { doneOrder = d; if (step === "done") render(); } });
  if (o.method === "midtrans" && o.status === "baru" && o.payment === "menunggu" && !(o.pg && o.pg.qrUrl) && !autoQr[o.id]) fetchAutoQr(cafeId, o.id);
  if (o.method === "qris" && !qris) getQris(cafeId).then((q) => { qris = q; if (step === "done") render(); });
  render();
}

/* ---------- Pesanan saya (disimpan di HP pelanggan) ---------- */
function remember(c, o) {
  const list = ls.get(MINE_KEY, []).filter((x) => x.orderId !== o.id);
  list.unshift({ cafeId: c.id, orderId: o.id, createdAt: o.createdAt });
  ls.set(MINE_KEY, list.slice(0, 10)); watchMine();
}
function watchMine() {
  const keep = ls.get(MINE_KEY, []).filter((x) => Date.now() - x.createdAt < 3 * 24 * 3600000).slice(0, 5);
  const ids = new Set(keep.map((x) => x.orderId));
  for (const [id, un] of myWatch) if (!ids.has(id)) { un(); myWatch.delete(id); myData.delete(id); }
  keep.forEach((x) => {
    if (myWatch.has(x.orderId)) return;
    myWatch.set(x.orderId, watchOrder(x.cafeId, x.orderId, (d) => {
      if (d) myData.set(x.orderId, { ...d, cafeId: x.cafeId }); else myData.delete(x.orderId);
      renderMine();
    }));
  });
  renderMine();
}
function renderMine() {
  const list = [...myData.values()].sort((a, b) => b.createdAt - a.createdAt);
  $("myOrders").hidden = !list.length;
  $("myOrderList").innerHTML = list.map((o) => {
    const c = cafes.find((x) => x.id === o.cafeId);
    return `<button class="myorder" type="button" data-myorder="${esc(o.cafeId)}|${esc(o.id)}">
      <div><b>${esc(c ? c.name : "Cafe")}</b><span>${esc(orderCode(o.id))} · ${METHOD[o.method] || ""} · ${rupiah(o.total)}</span></div>
      <div class="ochips">${chip("st", o.status)}${o.status === "selesai" && !isReviewed(o.id) ? `<span class="ochip rate">★ Beri ulasan</span>` : chip("pay", o.payment)}</div></button>`;
  }).join("");
}
$("myOrderList").addEventListener("click", (e) => {
  const b = e.target.closest("[data-myorder]"); if (!b) return;
  const [cafeId, orderId] = b.dataset.myorder.split("|");
  const o = myData.get(orderId); cafe = cafes.find((c) => c.id === cafeId);
  if (!o || !cafe) return;
  $("oCafe").textContent = cafe.name; qris = null; menu = []; menuLoaded = true;
  showDone(cafeId, o); $("orderDlg").showModal();
});

// Tombol "Pesan" di kartu cafe
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-order]");
  if (b) openOrder(b.dataset.order);
});

if (dbReady) {
  subscribeCafes((d) => {
    cafes = d; renderMine();
    if (cafe) { const n = cafes.find((c) => c.id === cafe.id); if (n) cafe = n; }
  }, () => {});
  watchMine();
}
