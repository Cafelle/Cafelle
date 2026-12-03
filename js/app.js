import { $, validFilter, matchesFilter, mainState, STATE_ORDER } from "./utils.js";
import { chipsHtml, cardHtml } from "./views.js";
import { dbReady, subscribeCafes, loadHistory } from "./cafes.js";
import { loadRatings } from "./reviews.js";

// Jendela pengunjung tidak memakai login. Daftar cafe, ubah jumlah & hapus cafe ada di jendela Kasir.
let cafes = [], filter = "semua";
const openMaps = new Set(), openHist = new Set(), hist = {};
let ratings = {}, ratingKey = "";

function render() {
  filter = validFilter(cafes, filter);
  $("chips").innerHTML = chipsHtml(cafes, filter);
  const q = $("q").value.trim().toLowerCase();
  const list = cafes
    .filter((c) => matchesFilter(c, filter) && (!q || (c.name + " " + c.address).toLowerCase().includes(q)))
    .sort((a, b) => (STATE_ORDER[mainState(a).key] - STATE_ORDER[mainState(b).key]) || (a.count / a.capacity - b.count / b.capacity));
  $("grid").innerHTML = list.length
    ? list.map((c) => cardHtml(c, { owner: false, showMap: openMaps.has(c.id), showHist: openHist.has(c.id), rows: hist[c.id], rating: ratings[c.id] })).join("")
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
// Rating rata-rata tiap cafe (Fitur 5): dimuat saat daftar cafe berubah dan tiap 5 menit.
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
setInterval(render, 30000);   // cek ulang data basi & "x menit lalu" tiap 30 detik
