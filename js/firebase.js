import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { firebaseConfig, isConfigured } from "./config.js";

// Jendela Cek Keramaian memakai app bawaan (sama seperti sebelumnya).
const app = isConfigured ? initializeApp(firebaseConfig) : null;
export const db = app ? getFirestore(app) : null;
export const auth = app ? getAuth(app) : null;

// Jendela Kasir memakai app kedua bernama "kasir" supaya sesi login-nya terpisah:
// masuk/keluar di Kasir tidak memengaruhi Cek Keramaian, dan sebaliknya.
const kasirApp = isConfigured ? initializeApp(firebaseConfig, "kasir") : null;
export const kasirDb = kasirApp ? getFirestore(kasirApp) : null;
export const kasirAuth = kasirApp ? getAuth(kasirApp) : null;
