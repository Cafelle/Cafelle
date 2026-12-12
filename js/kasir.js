import { $, esc, ago } from "./utils.js";
import { kasirSession, authError } from "./auth.js";
import { dbReady, subscribeCafes, addCafe, updateCount, removeCafe, MAX_CAFES } from "./cafes.js";
import { kasirDb } from "./firebase.js";
import { MAX_CUSTOM_CATEGORIES, GROUP_NAMES, CATEGORY_GROUPS, catOf, customEntries, customRaw, categoryGroups, rupiah, menuStatus, priceOf, priceHtml, badgeHtml,
  subscribeMenu, saveMenu, deleteMenu, addCategory, removeCategory } from "./menu.js";
import { compressImage, safeImg, sizeKb } from "./image.js";
import { attachOrders, currentBest } from "./kasir-orders.js";
import { bestBadges } from "./orders.js";

const VIEWS = { keramaian: "viewKeramaian", kasir: "viewKasir" };
function showView() {
  const v = /^#(kasir|admin)$/.test(location.hash) ? "kasir" : "keramaian";
  Object.entries(VIEWS).forEach(([k, id]) => { $(id).hidden = k !== v; });
  document.querySelectorAll(".appnav [data-view]").forEach((a) => {
    if (a.dataset.view === v) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  document.title = v === "kasir" ? (cafe ? cafe.name + " · " + (location.hash === "#admin" ? "Admin" : "Kasir") : "Cafe") + " – CAFELLE" : "CAFELLE – Your Space, Your Moment";
}
const roleName = () => (location.hash === "#admin" ? "Admin" : "Kasir");
let lastRole = location.hash === "#admin" ? "admin" : "kasir";
const navCafe = document.querySelector('.appnav [data-view="kasir"]');
if (navCafe) navCafe.addEventListener("click", (e) => { if (lastRole === "admin") { e.preventDefault(); location.hash = "#admin"; } });
window.addEventListener("hashchange", () => {
  if (/^#(kasir|admin)$/.test(location.hash)) lastRole = location.hash.slice(1);
  showView(); window.scrollTo(0, 0);
  if (cafe && !$("kApp").hidden) $("kEyebrow").textContent = roleName();
});

const LAST_KEY = "cafelle:kasir-terakhir";
const store = { get: (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} } };
let user = null, allCafes = [], selectedId = store.get(LAST_KEY), picking = false;
let cafe = null, menu = [], catFilter = "Semua";
let userKnown = false, cafesKnown = false, menuLoaded = false, menuUnsub = null, menuFor = null, loadError = false;
let editing = null, photo = null, delArmed = false, authMode = "login", pendingCafe = null, loginRole = null;

const NEW_CAT = "__baru__";
const TAG = { ok: "Tersedia", off: "Nonaktif", habis: "HABIS" };
const saveError = (e) => (e && e.code === "permission-denied"
  ? "Anda bukan pemilik cafe ini." : "Gagal menyimpan. Periksa koneksi lalu coba lagi.");

const SECTIONS = ["kGate", "cafeRoleBox", "loginBox", "pickBox", "kApp"];
function show(id) { SECTIONS.forEach((s) => { $(s).hidden = s !== id; }); }
function gate(html) { $("kGate").innerHTML = html; show("kGate"); }
function setHead(eyebrow, title, sub) {
  $("kEyebrow").textContent = eyebrow; $("kName").textContent = title; $("kAddr").textContent = sub || "";
  showView();
}
const myCafes = () => (user ? allCafes.filter((c) => c.ownerUid === user.uid) : []);

function selectCafe(id) {
  selectedId = id; picking = false; store.set(LAST_KEY, id);
  if (menuFor !== id) {
    if (menuUnsub) menuUnsub();
    menu = []; menuLoaded = false; catFilter = "Semua"; $("mq").value = ""; menuFor = id;
    menuUnsub = subscribeMenu(id, (d) => {
      menu = d; menuLoaded = true; renderMenu();
      if ($("catDlg").open) renderCats();
    }, () => { loadError = true; update(); });
  }
  update();
}

function update() { updateView(); attachOrders(cafe); }

function updateView() {
  $("kAuth").innerHTML = user
    ? `<span>Masuk sebagai ${esc(user.email)}</span><button class="btn ghost sm" id="kLogout">Keluar</button>` : "";
  $("switchCafe").hidden = true;
  cafe = null;
  if (!dbReady) return gate("<p>Firebase belum dikonfigurasi.</p>");
  if (loadError) return gate("<p>Data tidak bisa dimuat. Periksa koneksi dan aturan Firestore.</p>");
  if (!userKnown) return gate("<p>Memuat…</p>");
  if (!user) {
    setHead("CAFELLE", "Cafe", loginRole ? "" : "Pilih cara masuk.");
    if (!loginRole) return show("cafeRoleBox");
    setMode(authMode); return show("loginBox");
  }
  if (!cafesKnown) return gate("<p>Memuat…</p>");

  const mine = myCafes();
  if (!mine.length) {
    setHead("CAFELLE", "Cafe", "");
    return gate(`<p>Akun ini belum punya cafe. Daftarkan cafe Anda dulu.</p><p><button class="btn sm" type="button" data-addcafe>+ Daftarkan cafe</button></p>`);
  }
  if (pendingCafe && !mine.some((c) => c.id === pendingCafe)) return gate("<p>Menyiapkan cafe baru…</p>");
  pendingCafe = null;
  const chosen = mine.find((c) => c.id === selectedId);
  if (!chosen || picking) {
    if (!picking && mine.length === 1) return selectCafe(mine[0].id);
    setHead("CAFELLE", "Cafe", "Pilih cafe yang ingin Anda kelola.");
    $("pickN").textContent = mine.length + " cafe";
    $("pickList").innerHTML = mine.map((c) => `<button class="pick" type="button" data-pick="${esc(c.id)}">
        <div><h3>${esc(c.name)}</h3><p>${esc(c.address)}</p></div><span class="btn sm">Buka kasir</span></button>`).join("");
    return show("pickBox");
  }
  if (menuFor !== chosen.id) return selectCafe(chosen.id);

  cafe = chosen;
  setHead(roleName(), cafe.name, cafe.address);
  $("switchCafe").hidden = mine.length < 2;
  show("kApp");
  renderMenu();
  renderCafeInfo();
}

$("pickList").addEventListener("click", (e) => { const b = e.target.closest("[data-pick]"); if (b) selectCafe(b.dataset.pick); });
$("switchCafe").addEventListener("click", () => { picking = true; update(); });

document.addEventListener("click", (e) => {
  const a = e.target.closest("[data-kasir]");
  if (a) { selectedId = a.dataset.kasir; picking = false; store.set(LAST_KEY, selectedId); update(); }
});

function renderCafeInfo() {
  if (!cafe) return;
  $("cafeInfo").innerHTML = `Saat ini <b>${cafe.count}</b> dari ${cafe.capacity} kursi` + (cafe.updatedAt ? ` · diperbarui ${esc(ago(cafe.updatedAt))}` : "");
}
document.addEventListener("click", (e) => { if (e.target.closest("[data-addcafe]")) openAdd(); });
function openAdd() {
  if (!user) return;
  ["aName", "aAddr"].forEach((i) => ($(i).value = "")); $("aCap").value = 30;
  const owned = myCafes().length;
  $("addMsg").textContent = owned >= MAX_CAFES ? "Akun ini sudah punya " + owned + " cafe. Satu akun maksimal " + MAX_CAFES + " cafe." : "";
  $("addSave").disabled = owned >= MAX_CAFES;
  $("addDlg").showModal();
}
$("addCancel").onclick = () => $("addDlg").close();
$("addSave").onclick = async () => {
  const name = $("aName").value.trim(), address = $("aAddr").value.trim(), capacity = parseInt($("aCap").value, 10);
  if (!dbReady || !user) return;
  if (!name || !address) { $("addMsg").textContent = "Isi nama dan alamat cafe."; return; }
  if (!(capacity > 0 && capacity <= 1000)) { $("addMsg").textContent = "Kapasitas harus antara 1 dan 1000."; return; }
  $("addSave").disabled = true;
  try {
    const id = await addCafe({ name, address, capacity }, user.uid, myCafes().length, kasirDb);
    $("addDlg").close();
    pendingCafe = id; selectedId = id; picking = false; store.set(LAST_KEY, id); update();
  } catch (err) { $("addMsg").textContent = err.code === "cafe-limit" ? "Satu akun maksimal punya " + MAX_CAFES + " cafe." : saveError(err); }
  finally { $("addSave").disabled = myCafes().length >= MAX_CAFES; }
};

let updArmed = false, updCafe = null;
const updNum = () => { const v = parseInt($("updNum").value, 10); return isNaN(v) || v < 0 ? 0 : v; };
function resetUpdDelete() { updArmed = false; $("updDelete").textContent = "Hapus cafe"; $("updDelete").classList.remove("armed"); }
$("cafeUpd").onclick = () => {
  if (!cafe) return;
  updCafe = cafe;
  $("updName").textContent = cafe.name; $("updCap").textContent = "Kapasitas " + cafe.capacity + " kursi";
  $("updNum").value = cafe.count; $("updMsg").textContent = ""; resetUpdDelete(); $("updDlg").showModal();
};
$("minus").onclick = () => { $("updNum").value = Math.max(0, updNum() - 1); };
$("plus").onclick = () => { $("updNum").value = updNum() + 1; };
$("updCancel").onclick = () => $("updDlg").close();
$("updSave").onclick = async () => {
  if (!updCafe || !dbReady) return;
  $("updSave").disabled = true;
  try { await updateCount(updCafe, updNum(), kasirDb); $("updDlg").close(); }
  catch (err) { $("updMsg").textContent = saveError(err); }
  finally { $("updSave").disabled = false; }
};
$("updDelete").onclick = async function () {
  if (!updCafe || !dbReady) return;
  if (!updArmed) { updArmed = true; this.textContent = "Yakin hapus? Klik lagi"; this.classList.add("armed"); return; }
  try {
    await removeCafe(updCafe.id, user && user.uid, kasirDb);
    $("updDlg").close();
    if (selectedId === updCafe.id) { selectedId = null; picking = true; }
    update();
  } catch (err) { $("updMsg").textContent = saveError(err); resetUpdDelete(); }
};

// Pilihan Kasir / Admin disimpan di loginRole dan menentukan bagian yang terbuka setelah masuk (#kasir / #admin).
function setMode(m) {
  if (loginRole !== "admin") m = "login";
  authMode = m;
  const who = loginRole === "admin" ? "Admin" : "Kasir";
  $("lHint").textContent = loginRole === "admin"
    ? "Khusus pemilik cafe untuk mengelola menu, riwayat, dan pengaturan."
    : "Masuk dengan email dan kata sandi akun cafe ini untuk memproses pesanan.";
  $("lToggle").hidden = loginRole !== "admin";
  $("lTitle").textContent = m === "login" ? "Login " + who : "Daftar akun pemilik cafe";
  $("lSave").textContent = m === "login" ? "Masuk" : "Daftar";
  $("lToggle").textContent = m === "login" ? "Belum punya akun? Daftar" : "Sudah punya akun? Masuk";
  $("lMsg").textContent = "";
}
$("lToggle").onclick = () => setMode(authMode === "login" ? "register" : "login");
async function doLogin() {
  if (!kasirSession.ready) { $("lMsg").textContent = "Firebase belum dikonfigurasi."; return; }
  const email = $("lEmail").value.trim(), pass = $("lPass").value;
  if (!email || pass.length < 6) { $("lMsg").textContent = "Isi email dan kata sandi minimal 6 karakter."; return; }
  $("lSave").disabled = true;
  try { await (authMode === "login" ? kasirSession.login : kasirSession.register)(email, pass); $("lPass").value = ""; $("lMsg").textContent = ""; }
  catch (e) { $("lMsg").textContent = authError(e); }
  finally { $("lSave").disabled = false; }
}
$("lSave").onclick = doLogin;
$("lPass").addEventListener("keydown", (e) => { if (e.key === "Enter") doLogin(); });
$("kAuth").addEventListener("click", (e) => { if (e.target.id === "kLogout") { loginRole = null; kasirSession.logout(); } });
$("cafeRoleBox").addEventListener("click", (e) => {
  const b = e.target.closest("[data-login]"); if (!b) return;
  loginRole = b.dataset.login; location.hash = "#" + loginRole; update();
});
$("lBack").onclick = () => { loginRole = null; $("lMsg").textContent = ""; update(); };

const groupsNow = (also = []) => categoryGroups(cafe, [...menu.map(catOf), ...also]);
const countIn = (c) => menu.filter((m) => catOf(m) === c).length;
const cleanCat = (t) => t.replace(/\|/g, " ").replace(/\s+/g, " ").trim().slice(0, 30);

function renderMenu() {
  const groups = groupsNow();

  const chipList = groups.flatMap((g) => [{ key: g.name, label: g.name, cats: g.cats, group: true },
    ...g.cats.filter((c) => c !== g.name).map((c) => ({ key: c, label: c, cats: [c] }))]);
  if (catFilter !== "Semua" && !chipList.some((x) => x.key === catFilter)) catFilter = "Semua";
  const sel = chipList.find((x) => x.key === catFilter);
  $("cats").innerHTML = `<button class="chip" data-cat="Semua" aria-pressed="${catFilter === "Semua"}">Semua</button>`
    + chipList.map((x) => `<button class="chip${x.group ? " gchip" : ""}" data-cat="${esc(x.key)}" aria-pressed="${catFilter === x.key}">${esc(x.label)} <small>${x.cats.reduce((n, c) => n + countIn(c), 0)}</small></button>`).join("")
    + `<button class="chip ghost-chip" id="manageCats">Kelola kategori</button>`;

  const q = $("mq").value.trim().toLowerCase();
  const shown = menu.filter((m) => (!sel || sel.cats.includes(catOf(m)))
    && (!q || (m.name + " " + (m.desc || "")).toLowerCase().includes(q)));

  renderBest();
  if (!menuLoaded) { $("menuList").innerHTML = `<div class="empty"><p>Memuat menu…</p></div>`; return; }
  if (!menu.length) {
    $("menuList").innerHTML = `<div class="empty"><p>Belum ada menu. Klik “+ Tambah menu” untuk mulai mengisi.</p></div>`;
    return;
  }
  if (!shown.length) {
    $("menuList").innerHTML = `<div class="empty"><p>Tidak ada menu yang cocok. Coba ubah pencarian atau kategori.</p></div>`;
    return;
  }
  $("menuList").innerHTML = groups.map((g) => {
    let total = 0;
    const parts = g.cats.map((c) => {
      const items = shown.filter((m) => catOf(m) === c).sort((a, b) => a.name.localeCompare(b.name, "id"));
      if (!items.length) return "";
      total += items.length;
      return (c === g.name ? "" : `<h3 class="msub">${esc(c)} <span>${items.length}</span></h3>`)
        + `<div class="mlist">${items.map(itemHtml).join("")}</div>`;
    }).join("");
    return parts ? `<h2 class="mgroup">${esc(g.name)} <span>${total} menu</span></h2>${parts}` : "";
  }).join("");
}

const autoBadges = () => bestBadges(currentBest());

function renderBest() {
  const b = currentBest(), name = (id) => (menu.find((m) => m.id === id) || {}).name || "Menu dihapus";
  const col = (title, list) => `<div><p class="catgroup">${title}</p>${list && list.length
    ? `<ol class="toplist">${list.map((x) => `<li><span>${esc(name(x.menuId))}</span><b>${x.qty} terjual</b></li>`).join("")}</ol>`
    : `<p class="meta">Belum ada penjualan.</p>`}</div>`;
  $("bestPanel").innerHTML = `<h3 class="msub">Terlaris otomatis</h3><div class="bestcols">${col("Hari ini", b && b.today)}${col("Minggu ini", b && b.week)}</div>
    <p class="meta">Dihitung dari pesanan yang diproses/selesai. Label ini otomatis tampil di menu pelanggan.</p>`;
}
window.addEventListener("cafelle:best", () => { if (cafe && !$("kApp").hidden) { renderBest(); renderMenu(); } });

function itemHtml(m) {
  const st = menuStatus(m);
  const thumb = safeImg(m.photo) ? `<img src="${m.photo}" alt="" loading="lazy">` : `<span>${esc((m.name || "?").charAt(0).toUpperCase())}</span>`;
  return `<article class="mitem ${st}">
    <div class="mthumb">${thumb}</div>
    <div class="minfo">
      <h3>${esc(m.name)}</h3>
      ${badgeHtml(m, autoBadges()[m.id])}
      <p class="mprice">${priceHtml(m)}</p>
      ${m.desc ? `<p class="mdesc">${esc(m.desc)}</p>` : ""}
    </div>
    <div class="mside">
      <span class="tag ${st}">${TAG[st]}</span>
      <span class="mstock">Stok ${m.stock || 0}</span>
      ${st === "habis" ? `<button class="btn sm" data-restock="${esc(m.id)}">Isi stok</button>` : ""}
      <button class="btn ghost sm" data-edit="${esc(m.id)}">Ubah</button>
    </div>
  </article>`;
}

$("mq").addEventListener("input", renderMenu);
$("cats").addEventListener("click", (e) => {
  if (e.target.closest("#manageCats")) return openCats();
  const b = e.target.closest("[data-cat]");
  if (b) { catFilter = b.dataset.cat; renderMenu(); }
});
$("menuList").addEventListener("click", (e) => {
  const b = e.target.closest("[data-edit]");
  if (b) return openForm(menu.find((m) => m.id === b.dataset.edit));
  const r = e.target.closest("[data-restock]");
  if (r) {
    openForm(menu.find((m) => m.id === r.dataset.restock));
    $("mAvail").checked = true; $("mStock").focus(); $("mStock").select();
    $("mMsg").textContent = "Isi jumlah stok baru, lalu simpan. Menu langsung bisa dipesan lagi.";
    $("mMsg").classList.add("ok");
  }
});
$("addMenu").onclick = () => openForm(null);

function fillCategorySelect(selected) {
  $("mCat").innerHTML = groupsNow([selected]).map((g) => `<optgroup label="${esc(g.name)}">${g.cats.map((c) =>
      `<option value="${esc(c)}"${c === selected ? " selected" : ""}>${esc(c === g.name ? g.name + " (umum)" : c)}</option>`).join("")}</optgroup>`).join("")
    + `<option value="${NEW_CAT}">+ Kategori baru…</option>`;
  $("newCatWrap").hidden = true; $("mNewCat").value = ""; $("mNewGroup").value = GROUP_NAMES[0];
}

function showPhoto() {
  const ok = safeImg(photo);
  $("mPreview").hidden = !ok;
  if (ok) $("mPreview").src = photo; else $("mPreview").removeAttribute("src");
  $("mPhotoDel").hidden = !ok;
}

function armDelete(on) {
  delArmed = on;
  $("mDelete").textContent = on ? "Yakin hapus? Klik lagi" : "Hapus menu";
  $("mDelete").classList.toggle("armed", on);
}

function openForm(m) {
  editing = m || null;
  photo = m && safeImg(m.photo) ? m.photo : null;
  $("mTitle").textContent = m ? "Ubah menu" : "Tambah menu";
  $("mName").value = m ? m.name : "";
  fillCategorySelect(m ? catOf(m) : (catFilter !== "Semua" && !GROUP_NAMES.includes(catFilter) ? catFilter : CATEGORY_GROUPS[0].cats[1]));
  $("mPrice").value = m ? m.price : "";
  $("mDesc").value = m ? m.desc || "" : "";
  $("mStock").value = m ? m.stock || 0 : 10;
  $("mAvail").checked = m ? !!m.available : true;
  $("mBest").checked = !!(m && m.bestSeller);
  $("mDiscType").value = m && m.discount > 0 && (m.discountType === "pct" || m.discountType === "rp") ? m.discountType : "";
  $("mDisc").value = $("mDiscType").value ? m.discount : "";
  $("mFile").value = "";
  $("mPhotoMsg").textContent = "Foto otomatis dikompres supaya website tetap ringan.";
  $("mMsg").textContent = ""; $("mMsg").classList.remove("ok");
  $("mDelete").hidden = !m; armDelete(false);
  updateHints(); showPhoto();
  $("menuDlg").showModal();
}

function updateHints() {
  $("mDescN").textContent = $("mDesc").value.length;
  const p = parseInt($("mPrice").value, 10), t = $("mDiscType").value, d = parseInt($("mDisc").value, 10);
  $("mPriceHint").textContent = p > 0 ? "Tampil sebagai " + rupiah(p) : "";
  $("mDisc").hidden = !t;
  $("mDisc").placeholder = t === "pct" ? "Contoh: 10 (maks. 90)" : "Contoh: 5000";
  $("mDiscHint").textContent = !t ? "" : !(p > 0 && d > 0) ? "Isi harga dan besar diskon."
    : "Harga jadi " + rupiah(priceOf({ price: p, discount: d, discountType: t })) + " (dari " + rupiah(p) + ").";
}
$("mDiscType").addEventListener("change", () => { updateHints(); if ($("mDiscType").value) $("mDisc").focus(); });
$("mDisc").addEventListener("input", updateHints);
$("mDesc").addEventListener("input", updateHints);
$("mPrice").addEventListener("input", updateHints);

$("mCat").onchange = () => {
  const isNew = $("mCat").value === NEW_CAT;
  $("newCatWrap").hidden = !isNew;
  if (isNew) $("mNewCat").focus();
};

const stockVal = () => { const v = parseInt($("mStock").value, 10); return isNaN(v) || v < 0 ? 0 : v; };
$("sMinus").onclick = () => { $("mStock").value = Math.max(0, stockVal() - 1); };
$("sPlus").onclick = () => { $("mStock").value = Math.min(100000, stockVal() + 1); };

$("mFile").onchange = async (e) => {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  $("mPhotoMsg").textContent = "Mengompres foto…";
  $("mSave").disabled = true;
  try {
    photo = await compressImage(f, { maxSide: 800, maxBytes: 150000 });
    $("mPhotoMsg").textContent = `Foto dikompres dari ${Math.round(f.size / 1024)} KB menjadi ${sizeKb(photo)} KB.`;
  } catch (err) {
    $("mPhotoMsg").textContent = "Foto tidak bisa dibaca. Coba foto berformat JPG atau PNG.";
  } finally {
    $("mSave").disabled = false; $("mFile").value = ""; showPhoto();
  }
};
$("mPhotoDel").onclick = () => { photo = null; $("mPhotoMsg").textContent = "Foto akan dihapus saat menu disimpan."; showPhoto(); };
$("mCancel").onclick = () => $("menuDlg").close();

function findCategory(name) {
  return groupsNow().flatMap((g) => g.cats).find((c) => c.toLowerCase() === name.toLowerCase());
}
async function ensureCategory(name, group) {
  const existing = findCategory(name);
  if (existing) return existing;
  if (customEntries(cafe).length >= MAX_CUSTOM_CATEGORIES) throw Object.assign(new Error("limit"), { code: "cat-limit" });
  await addCategory(cafe.id, customRaw(group, name));
  return name;
}

$("mSave").onclick = async () => {
  const msg = (t) => { $("mMsg").textContent = t; $("mMsg").classList.remove("ok"); };
  const name = $("mName").value.trim(), desc = $("mDesc").value.trim();
  const isNew = $("mCat").value === NEW_CAT;
  let category = isNew ? cleanCat($("mNewCat").value) : $("mCat").value;
  const price = Number($("mPrice").value), stock = Number($("mStock").value);

  if (!name) return msg("Isi nama menu.");
  if (!category) return msg("Pilih kategori atau tulis nama kategori baru.");
  if (!Number.isInteger(price) || price < 1 || price > 100000000) return msg("Isi harga dengan angka bulat, minimal Rp 1.");
  if (!Number.isInteger(stock) || stock < 0 || stock > 100000) return msg("Isi jumlah stok dengan angka bulat 0 sampai 100.000.");
  const discountType = $("mDiscType").value, discount = discountType ? Number($("mDisc").value) : 0;
  if (discountType === "pct" && !(Number.isInteger(discount) && discount >= 1 && discount <= 90)) return msg("Diskon persen harus angka bulat 1 sampai 90.");
  if (discountType === "rp" && !(Number.isInteger(discount) && discount >= 1 && discount < price)) return msg("Potongan harga harus lebih kecil dari harga menu.");

  $("mSave").disabled = true;
  try {
    category = await ensureCategory(category, isNew ? $("mNewGroup").value : (groupsNow([category]).find((g) => g.cats.includes(category)) || {}).name);
    await saveMenu(cafe.id, editing && editing.id, {
      name, category, price, desc, photo: photo || null, stock, available: $("mAvail").checked,
      bestSeller: $("mBest").checked, discountType: discountType || "pct", discount
    });
    $("menuDlg").close();
  } catch (e) { msg(e.code === "cat-limit" ? "Maksimal 20 kategori tambahan." : saveError(e)); }
  finally { $("mSave").disabled = false; }
};

$("mDelete").onclick = async () => {
  if (!editing) return;
  if (!delArmed) return armDelete(true);
  try { await deleteMenu(cafe.id, editing.id); $("menuDlg").close(); }
  catch (e) { $("mMsg").textContent = saveError(e); armDelete(false); }
};

function renderCats() {
  const custom = customEntries(cafe);
  $("catList").innerHTML = groupsNow().map((g) => `<p class="catgroup">${esc(g.name)}</p>` + g.cats.map((c) => {
    const n = countIn(c), e = custom.find((x) => x.name === c), isDefault = CATEGORY_GROUPS.some((x) => x.cats.includes(c));
    const label = c === g.name ? g.name + " (umum)" : c;
    if (isDefault) return `<div class="catrow"><span>${esc(label)}</span><small>Bawaan · ${n} menu</small></div>`;
    return `<div class="catrow"><span>${esc(label)}</span>${n ? `<small>${n} menu</small>`
      : e ? `<button class="btn ghost sm" data-delcat="${esc(e.raw)}">Hapus</button>` : `<small>0 menu</small>`}</div>`;
  }).join("")).join("");
}
function openCats() { $("catNew").value = ""; $("catGroup").value = GROUP_NAMES[0]; $("catMsg").textContent = ""; renderCats(); $("catDlg").showModal(); }
$("catClose").onclick = () => $("catDlg").close();

$("catAdd").onclick = async () => {
  const name = cleanCat($("catNew").value);
  if (!name) { $("catMsg").textContent = "Tulis nama kategori."; return; }
  if (findCategory(name)) { $("catMsg").textContent = "Kategori ini sudah ada."; return; }
  $("catAdd").disabled = true;
  try { await ensureCategory(name, $("catGroup").value); $("catNew").value = ""; $("catMsg").textContent = ""; }
  catch (e) { $("catMsg").textContent = e.code === "cat-limit" ? "Maksimal 20 kategori tambahan." : saveError(e); }
  finally { $("catAdd").disabled = false; }
};

$("catList").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-delcat]");
  if (!b) return;
  const entry = customEntries(cafe).find((x) => x.raw === b.dataset.delcat);
  if (!entry || countIn(entry.name)) return;
  b.disabled = true;
  try { await removeCategory(cafe.id, entry.raw); }
  catch (err) { $("catMsg").textContent = saveError(err); b.disabled = false; }
});

showView();
if (dbReady) {
  kasirSession.watchUser((u) => { user = u; userKnown = true; update(); });
  subscribeCafes((data) => {
    allCafes = data; cafesKnown = true; update();
    if ($("catDlg").open) renderCats();
  }, () => { loadError = true; update(); });
}
update();