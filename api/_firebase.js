// Firebase Admin untuk server (memakai kunci service account dari pengaturan Vercel).
let db = null;
export async function getDb() {
  if (db) return db;
  const { initializeApp, cert, getApps } = await import("firebase-admin/app");
  const { getFirestore } = await import("firebase-admin/firestore");
  const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || "{}");
  if (!getApps().length) initializeApp({ credential: cert(sa) });
  db = getFirestore();
  return db;
}
