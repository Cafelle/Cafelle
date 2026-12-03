// Fitur 6: galeri foto cafe (diunggah pemilik) + foto sampul kecil untuk kartu cafe.
import { collection, doc, setDoc, deleteDoc, updateDoc, onSnapshot, query, orderBy }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db, kasirDb } from "./firebase.js";

export const PHOTO_KINDS = { suasana: "Suasana", "tempat duduk": "Tempat duduk", eksterior: "Eksterior" };
export const MAX_PHOTOS = 12;

export function subscribePhotos(cafeId, onData, useDb = db) {
  return onSnapshot(query(collection(useDb, "cafes", cafeId, "photos"), orderBy("ts", "desc")),
    (s) => onData(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => onData([]));
}

// data = foto galeri (besar), thumb = versi kecil untuk sampul
export async function addPhoto(cafeId, { data, kind, caption }, thumb, setAsCover) {
  const ref = doc(collection(kasirDb, "cafes", cafeId, "photos"));
  await setDoc(ref, { data, kind, caption, ts: Date.now() });
  if (setAsCover) await setCover(cafeId, ref.id, thumb);
  return ref.id;
}
export const deletePhoto = (cafeId, id) => deleteDoc(doc(kasirDb, "cafes", cafeId, "photos", id));
export const setCover = (cafeId, id, thumb) =>
  updateDoc(doc(kasirDb, "cafes", cafeId), { cover: id && thumb ? { id, data: thumb } : null });
