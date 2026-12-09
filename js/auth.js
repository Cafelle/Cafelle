import { onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { auth, kasirAuth } from "./firebase.js";

export const authReady = !!auth;
export const watchUser = (cb) => { if (auth) onAuthStateChanged(auth, cb); };
export const login = (email, pass) => signInWithEmailAndPassword(auth, email, pass);
export const register = (email, pass) => createUserWithEmailAndPassword(auth, email, pass);
export const logout = () => signOut(auth);

export const kasirSession = {
  ready: !!kasirAuth,
  watchUser: (cb) => { if (kasirAuth) onAuthStateChanged(kasirAuth, cb); },
  login: (email, pass) => signInWithEmailAndPassword(kasirAuth, email, pass),
  register: (email, pass) => createUserWithEmailAndPassword(kasirAuth, email, pass),
  logout: () => signOut(kasirAuth)
};

const MESSAGES = {
  "auth/invalid-credential": "Email atau kata sandi salah.",
  "auth/email-already-in-use": "Email ini sudah terdaftar. Silakan masuk.",
  "auth/invalid-email": "Format email tidak valid.",
  "auth/weak-password": "Kata sandi minimal 6 karakter.",
  "auth/credential-already-in-use": "Email ini sudah terdaftar. Silakan pilih Masuk.",
  "auth/missing-password": "Isi kata sandi.",
  "auth/too-many-requests": "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi."
};
export const authError = (e) => MESSAGES[e.code] || "Gagal masuk. Periksa koneksi lalu coba lagi.";
