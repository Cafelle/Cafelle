 // Mode Kamera: HP menghitung jumlah orang di area duduk dan hanya mengirim ANGKANYA.
// Gambar diolah di HP ini saja (TensorFlow.js + COCO-SSD) dan tidak pernah dikirim/disimpan.
import { $ } from "./utils.js";
import { saveCamera, cameraOf, HEARTBEAT_MS } from "./crowd.js";

const TF_URL = "https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js";
const SSD_URL = "https://cdn.jsdelivr.net/npm/@tensorflow-models/coco-ssd@2.2.3/dist/coco-ssd.min.js";
const MIN_SCORE = 0.45;       // keyakinan minimum sebuah kotak dianggap "orang"
const SHOTS = 3;              // tiap putaran dideteksi 3x berselang 0,6 detik, diambil yang terbanyak
const HISTORY_EVERY = 15 * 60000; // catat riwayat per jam (grafik "Riwayat") tiap 15 menit

let cafe = null, stream = null, model = null, modelBase = "", timer = null, running = false, busy = false;
let area = "Indoor", wake = null, last = { n: null, at: 0 }, lastHistory = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cleanArea = (t) => (t || "").replace(/[^\p{L}\p{N} _-]/gu, "").trim().slice(0, 20) || "Indoor";
const say = (t, ok) => { $("camMsg").textContent = t; $("camMsg").classList.toggle("ok", !!ok); };
const errText = (e) => (e && e.code === "permission-denied" ? "Anda bukan pemilik cafe ini." : "Gagal mengirim. Periksa koneksi.");

export function attachCamera(c) {
  if (cafe && c && cafe.id === c.id) { cafe = c; return; }
  if (running) stop("Kamera dihentikan karena cafe/akun berganti.");
  cafe = c; last = { n: null, at: 0 };
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[data-src="${src}"]`)) return resolve();
    const s = document.createElement("script");
    s.src = src; s.dataset.src = src; s.async = true;
    s.onload = resolve; s.onerror = () => reject(new Error("load"));
    document.head.appendChild(s);
  });
}
async function loadModel(base) {
  if (model && modelBase === base) return model;
  await loadScript(TF_URL); await loadScript(SSD_URL);
  model = await window.cocoSsd.load({ base }); modelBase = base;
  return model;
}

async function keepAwake() {
  try { if ("wakeLock" in navigator) wake = await navigator.wakeLock.request("screen"); } catch (_) {}
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && running) keepAwake();
  if (document.visibilityState === "hidden" && running) say("Halaman ini harus tetap terbuka di layar. Penghitungan berhenti sementara saat layar mati atau pindah aplikasi.");
});

async function start() {
  if (!cafe) return;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia)
    return say("Browser ini tidak bisa memakai kamera. Buka website lewat Chrome di HP (alamat https).");
  area = cleanArea($("camArea").value); $("camArea").value = area;
  $("camStart").disabled = true;
  try {
    say("Meminta izin kamera…", true);
    stream = await navigator.mediaDevices.getUserMedia({ audio: false,
      video: { facingMode: { ideal: $("camFacing").value }, width: { ideal: 1280 }, height: { ideal: 720 } } });
    $("camVideo").srcObject = stream; await $("camVideo").play();
    $("camView").hidden = false;
    say("Memuat pendeteksi orang (hanya sekali, perlu internet)…", true);
    await loadModel($("camModel").value);
  } catch (e) {
    stop();
    return say(e && e.name === "NotAllowedError" ? "Izin kamera ditolak. Izinkan kamera untuk situs ini di pengaturan browser, lalu coba lagi."
      : e && e.message === "load" ? "Pendeteksi gagal dimuat. Periksa koneksi internet lalu coba lagi."
      : "Kamera tidak bisa dibuka di perangkat/browser ini.");
  } finally { $("camStart").disabled = false; }
  running = true; keepAwake();
  $("camStart").hidden = true; $("camStop").hidden = false; $("camArea").disabled = true;
  say(`Kamera aktif untuk area "${area}". Biarkan HP tetap menyala dan halaman ini terbuka.`, true);
  cycle();
  timer = setInterval(cycle, (+$("camEvery").value || 30) * 1000);
}

function stop(msg) {
  running = false;
  if (timer) { clearInterval(timer); timer = null; }
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
  try { if (wake) wake.release(); } catch (_) {}
  wake = null;
  $("camVideo").srcObject = null; $("camView").hidden = true;
  $("camStart").hidden = false; $("camStop").hidden = true; $("camArea").disabled = false;
  const cv = $("camCanvas"); cv.getContext("2d").clearRect(0, 0, cv.width, cv.height);
  if (msg) say(msg);
}

async function cycle() {
  if (!running || busy || !model) return;
  const v = $("camVideo");
  if (v.readyState < 2) return;
  busy = true;
  try {
    let best = [];
    for (let i = 0; i < SHOTS && running; i++) {
      const found = (await model.detect(v, 50, MIN_SCORE)).filter((p) => p.class === "person");
      if (found.length >= best.length) best = found;
      if (i < SHOTS - 1) await sleep(600);
    }
    if (!running) return;
    draw(best);
    await send(best.length);
  } catch (_) {
    say("Deteksi gagal sekali, mencoba lagi di putaran berikutnya.");
  } finally { busy = false; }
}

function draw(boxes) {
  const v = $("camVideo"), cv = $("camCanvas"), ctx = cv.getContext("2d");
  cv.width = v.videoWidth; cv.height = v.videoHeight;
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.lineWidth = Math.max(2, cv.width / 320); ctx.strokeStyle = "#56AE6B"; ctx.fillStyle = "rgba(86,174,107,.18)";
  boxes.forEach((b) => { const [x, y, w, h] = b.bbox; ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h); });
  $("camCount").textContent = `${boxes.length} orang`;
}

// Total semua area kamera yang masih aktif (area ini memakai angka terbaru).
const totalWith = (a, n, now) => (cameraOf({ camera: { ...(cafe.camera || {}), [a]: { people: n, at: now } } }, now) || { people: n }).people;

async function send(n) {
  const now = Date.now();
  if (n === last.n && now - last.at < HEARTBEAT_MS) return;
  try {
    const history = now - lastHistory >= HISTORY_EVERY;
    await saveCamera(cafe.id, area, n, { total: totalWith(area, n, now), capacity: cafe.capacity, history });
    if (history) lastHistory = now;
    last = { n, at: now };
    say(`Terdeteksi ${n} orang di "${area}" · dikirim ${new Date(now).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}`, true);
  } catch (e) { say(errText(e)); }
}

$("camStart").onclick = start;
$("camStop").onclick = () => stop("Kamera dihentikan. Data area ini akan diabaikan setelah 5 menit.");
$("camHide").onchange = () => $("camView").classList.toggle("hidden-preview", $("camHide").checked);

// Uji tanpa kamera: kirim angka manual sebagai data kamera area ini.
$("camTestSend").onclick = async () => {
  if (!cafe) return;
  const n = Number($("camTestNum").value);
  if (!Number.isInteger(n) || n < 0 || n > 500) return say("Isi angka 0 sampai 500.");
  const a = cleanArea($("camArea").value);
  try { const now = Date.now(); await saveCamera(cafe.id, a, n, { total: totalWith(a, n, now), capacity: cafe.capacity, history: true }); say(`Uji: ${n} orang dikirim untuk area "${a}". Lihat label di kartu cafe.`, true); }
  catch (e) { say(errText(e)); }
};
