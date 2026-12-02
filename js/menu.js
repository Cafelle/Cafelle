import { collection, doc, setDoc, updateDoc, deleteDoc, onSnapshot, arrayUnion, arrayRemove }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { kasirDb as db } from "./firebase.js"; // ditulis dengan sesi login Kasir

// Kategori bawaan (bahasa Inggris), dikelompokkan dalam induk Drink dan Food.
// "Drink" sendiri = minuman umum (tempat menu lama "Minuman").
export const CATEGORY_GROUPS = [
  { name: "Drink", cats: ["Drink", "Coffee", "Non Coffee", "Fresh"] },
  { name: "Food", cats: ["Main Course", "Snack"] }
];
export const GROUP_NAMES = CATEGORY_GROUPS.map((g) => g.name);
export const OTHER_GROUP = "Other";
export const DEFAULT_CATEGORIES = CATEGORY_GROUPS.flatMap((g) => g.cats);
export const MAX_CUSTOM_CATEGORIES = 20;

// Menu lama yang masih memakai nama kategori lama tetap tampil di kategori barunya.
// Data di database tidak diubah; nama baru tersimpan saat menu itu diedit.
export const LEGACY_CATEGORIES = { "Minuman": "Drink", "Makanan Berat": "Main Course", "Cemilan": "Snack" };
export const catOf = (m) => LEGACY_CATEGORIES[m.category] || m.category;

// Kategori tambahan disimpan di cafe.categories sebagai "Induk|Nama", mis. "Food|Dessert".
// Isian lama tanpa "|" dianggap kelompok Other.
export function customEntries(cafe) {
  const raw = cafe && Array.isArray(cafe.categories) ? cafe.categories : [];
  return raw.filter((r) => typeof r === "string" && r).map((r) => {
    const i = r.indexOf("|");
    return i > 0 ? { raw: r, group: r.slice(0, i), name: r.slice(i + 1) } : { raw: r, group: OTHER_GROUP, name: r };
  }).filter((e) => e.name);
}
export const customCategories = (cafe) => customEntries(cafe).map((e) => e.name);
export const customRaw = (group, name) => group + "|" + name;

// Susunan lengkap: [{ name, cats }]. extra = kategori yang dipakai menu tapi tidak terdaftar.
export function categoryGroups(cafe, extra = []) {
  const groups = CATEGORY_GROUPS.map((g) => ({ name: g.name, cats: [...g.cats] }));
  const other = { name: OTHER_GROUP, cats: [] };
  const known = new Set(DEFAULT_CATEGORIES);
  customEntries(cafe).forEach((e) => {
    if (known.has(e.name)) return;
    known.add(e.name);
    (groups.find((g) => g.name === e.group) || other).cats.push(e.name);
  });
  extra.forEach((c) => { if (c && !known.has(c)) { known.add(c); other.cats.push(c); } });
  return other.cats.length ? [...groups, other] : groups;
}
export const allCategories = (cafe, extra) => categoryGroups(cafe, extra).flatMap((g) => g.cats);
export const groupOf = (cafe, cat) => (categoryGroups(cafe, [cat]).find((g) => g.cats.includes(cat)) || {}).name;

export const rupiah = (n) => "Rp " + Math.round(Number(n) || 0).toLocaleString("id-ID");

// Diskon per menu: discountType "pct" (persen) atau "rp" (potongan rupiah).
export function priceOf(m) {
  const base = Math.max(0, Math.round(Number(m.price) || 0)), d = Math.max(0, Math.round(Number(m.discount) || 0));
  if (!d) return base;
  if (m.discountType === "pct") return Math.max(0, Math.round(base * (100 - Math.min(90, d)) / 100));
  if (m.discountType === "rp") return Math.max(0, base - d);
  return base;
}
export const hasDiscount = (m) => priceOf(m) < (Number(m.price) || 0);
export const discountLabel = (m) => (!hasDiscount(m) ? "" : m.discountType === "pct" ? "-" + m.discount + "%" : "-" + rupiah(m.discount));
export const priceHtml = (m) => (hasDiscount(m)
  ? `<s>${rupiah(m.price)}</s> ${rupiah(priceOf(m))} <em class="disc">${discountLabel(m)}</em>` : rupiah(m.price));

// Label: Best Seller (pilihan pemilik) + terlaris otomatis ("today" / "week").
export function badgeHtml(m, auto = []) {
  const b = [];
  if (m.bestSeller) b.push(`<span class="bs">Best Seller</span>`);
  if (auto.includes("today")) b.push(`<span class="bs auto">Terlaris hari ini</span>`);
  if (auto.includes("week")) b.push(`<span class="bs auto">Terlaris minggu ini</span>`);
  return b.length ? `<div class="badges">${b.join("")}</div>` : "";
}

// ok = bisa dipesan, habis = stok 0, off = dinonaktifkan pemilik
export const menuStatus = (m) => (!m.available ? "off" : (m.stock || 0) <= 0 ? "habis" : "ok");

export function subscribeMenu(cafeId, onData, onError) {
  return onSnapshot(collection(db, "cafes", cafeId, "menu"),
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), onError);
}

// data: { name, category, price, desc, photo, stock, available }
export function saveMenu(cafeId, menuId, data) {
  const now = Date.now();
  if (menuId) return updateDoc(doc(db, "cafes", cafeId, "menu", menuId), { ...data, updatedAt: now });
  return setDoc(doc(collection(db, "cafes", cafeId, "menu")), { ...data, createdAt: now, updatedAt: now });
}

export const deleteMenu = (cafeId, menuId) => deleteDoc(doc(db, "cafes", cafeId, "menu", menuId));

// raw = "Induk|Nama" (lihat customEntries)
export const addCategory = (cafeId, raw) => updateDoc(doc(db, "cafes", cafeId), { categories: arrayUnion(raw) });
export const removeCategory = (cafeId, raw) => updateDoc(doc(db, "cafes", cafeId), { categories: arrayRemove(raw) });
