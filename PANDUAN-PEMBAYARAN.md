# Panduan Pembayaran QRIS Otomatis CAFELLE (Midtrans)

Dengan fitur ini pelanggan cukup scan QRIS dan membayar. Website langsung tahu pembayaran masuk, jadi **barista tidak perlu menekan "Tandai lunas"**.

---

## Cara kerjanya (singkat)

```
Pelanggan pilih "QRIS otomatis" → pesanan dibuat (stok langsung dipotong)
        ↓
Server CAFELLE (Vercel) minta QRIS ke Midtrans, nominal diambil dari database
        ↓
QR muncul di HP pelanggan (berlaku 15 menit, ada hitung mundur)
        ↓
Pelanggan bayar dari aplikasi bank/e-wallet apa pun
        ↓
Midtrans mengabari server → server cek ulang ke Midtrans → pesanan jadi "Pembayaran: Berhasil"
        ↓
Layar pelanggan otomatis berubah ke "Pembayaran berhasil", kartu di Kasir juga berubah sendiri
```

- QRIS kedaluwarsa dan tidak dibayar → pesanan **dibatalkan otomatis** dan **stok dikembalikan**.
- Nominal dibayar tidak cocok → **tidak** ditandai lunas (kasir mengecek manual).
- **Fitur lama tetap ada:** QRIS cafe (konfirmasi kasir) dan WhatsApp tetap bisa dipilih.
- Selama `PAYMENT_API` di `js/payment-config.js` masih kosong, pilihan "QRIS otomatis" **tidak muncul** dan website berjalan persis seperti sekarang.

### Perubahan database (data lama aman)

| Bagian | Perubahan |
|---|---|
| `cafes/{id}/orders/{id}` | `method` boleh bernilai baru `"midtrans"`. Ada field baru `pg` (dibuat **hanya oleh server**): `provider`, `ref`, `qrUrl`, `expiresAt`, `status`, `sandbox`, `paidAt`. |
| Pesanan lama | Tidak diubah sama sekali. |
| `firestore.rules` | Hanya menambah `'midtrans'` ke daftar metode. **Publish ulang** aturan ini. |

---

## Isi tambahan di zip

```
Cafelle/
├── package.json            BARU: daftar pustaka server (firebase-admin)
├── api/                    BARU: server kecil untuk Vercel
│   ├── qris.js             → alamat /api/qris (membuat QRIS)
│   ├── midtrans-notify.js  → alamat /api/midtrans-notify (dikabari Midtrans)
│   ├── _handlers.js, _midtrans.js, _firebase.js  (isi logika, bukan alamat)
└── js/
    ├── payment-config.js   BARU: isi alamat server di sini
    └── payment.js          BARU
```

File-file ini **tidak berisi kunci rahasia apa pun**, jadi aman berada di GitHub.

---

## ⚠️ Aturan kunci rahasia (baca dulu)

Anda akan memegang 3 rahasia: **Server Key Midtrans**, **Signature Secret Key Midtrans**, dan **file JSON service account Firebase**.

- **Hanya** ditempel di pengaturan **Environment Variables Vercel**.
- **Jangan** diunggah ke GitHub, **jangan** ditulis di file website, **jangan** dikirim lewat chat (termasuk ke saya).
- Kalau terlanjur bocor: buat kunci baru di Midtrans/Firebase lalu hapus yang lama.

---

## Langkah 1: Akun Midtrans (Sandbox, gratis)

1. Daftar di **https://dashboard.midtrans.com**. Lingkungan **Sandbox** (uji coba, tanpa uang sungguhan) dibuat otomatis.
2. Di kiri atas, pastikan lingkungan **Sandbox** yang dipilih.
3. Buka **Settings → Access Keys**.
4. Catat **Signature Secret Key**.
5. Catat **Server Key**. Server Key hanya tampil sekali saat dibuat. Kalau tidak bisa dilihat lagi, buat Server Key baru dengan izin **Core API: Write** (dan Read bila terpisah), lalu salin saat itu juga.

> Midtrans memakai **Signature Secret Key** untuk tanda tangan notifikasi sejak 28 Oktober 2026. Server CAFELLE menerima keduanya, jadi isi **dua-duanya** di Vercel.

## Langkah 2: Kunci service account Firebase

1. Buka **Firebase Console** → proyek **mau-ngecafe-cek-keramaian-dulu**.
2. Klik ⚙ **Project settings → Service accounts**.
3. Klik **Generate new private key → Generate key**. Sebuah file `.json` terunduh.
4. Simpan file ini di tempat aman (bukan di folder repo). Isinya nanti ditempel ke Vercel.

Kunci ini memberi server izin menulis status "Berhasil" ke pesanan (pelanggan biasa tidak bisa menulisnya).

## Langkah 3: Upload file baru ke GitHub

Sama seperti sebelumnya lewat **vscode.dev**: upload `package.json`, folder `api/`, `js/payment-config.js`, `js/payment.js`, serta `index.html`, `css/style.css`, `js/order-ui.js`, `js/orders.js`, `js/kasir-orders.js` dan `firestore.rules` yang baru. Commit.

Lalu **Publish ulang `firestore.rules`** di Firebase Console → Firestore → Rules.

## Langkah 4: Pasang server di Vercel

1. Daftar/masuk di **https://vercel.com** dengan akun GitHub.
2. **Add New… → Project** → pilih repo **Cafelle/Cafelle** → **Import**.
3. **Framework Preset:** `Other`. Pengaturan build lain biarkan bawaan.
4. Buka bagian **Environment Variables** lalu tambahkan:

| Name | Value |
|---|---|
| `MIDTRANS_SERVER_KEY` | Server Key Sandbox dari Langkah 1 |
| `MIDTRANS_SIGNATURE_KEY` | Signature Secret Key dari Langkah 1 |
| `MIDTRANS_PRODUCTION` | `false` |
| `FIREBASE_SERVICE_ACCOUNT` | **Seluruh isi** file `.json` dari Langkah 2 (buka dengan Notepad, salin semua dari `{` sampai `}`) |
| `ALLOWED_ORIGIN` | `https://cafelle.github.io` |

5. Klik **Deploy**. Setelah selesai, catat alamatnya, misalnya `https://cafelle-xxxx.vercel.app`.
6. **Cek pemasangan:** buka `https://cafelle-xxxx.vercel.app/api/qris` di browser. Harus tampil `"siap": true` dan `"mode": "sandbox (uji coba)"`. Bagian `cek` hanya berisi ya/tidak, nilai kunci tidak pernah ditampilkan.

> Mengubah Environment Variables nanti? Setelah menyimpan, buka **Deployments → ⋯ → Redeploy** agar dipakai.

## Langkah 5: Sambungkan website ke server

Di GitHub (vscode.dev), buka `js/payment-config.js` dan isi alamat Vercel **tanpa garis miring di akhir**:

```js
export const PAYMENT_API = "https://cafelle-xxxx.vercel.app";
```

Commit, tunggu GitHub Pages ±1–2 menit, lalu muat ulang website.

## Langkah 6: Uji coba (Sandbox, tanpa uang sungguhan)

1. Buka website → **Pesan menu** di salah satu cafe → isi keranjang → **Lanjut**.
2. Metode pembayaran **QRIS otomatis** sudah terpilih → **Buat pesanan**.
3. QR muncul dengan hitung mundur 15:00 dan kotak biru "Mode uji (Sandbox Midtrans)". Tekan **Salin** link QR.
4. Buka **QRIS Simulator**: https://simulator.sandbox.midtrans.com/v2/qris/index → tempel link → scan → **Pay**.
5. Dalam beberapa detik layar pelanggan berubah ke **"Pembayaran berhasil"** tanpa ada yang menekan apa pun.
6. Di jendela **Kasir**, kartu pesanan berubah sendiri menjadi **Bayar: Berhasil**. Tombol "Tandai lunas" memang tidak ada untuk pesanan QRIS otomatis.
7. Uji kedaluwarsa (opsional): buat pesanan lalu jangan dibayar. Sekitar 15 menit kemudian pesanan otomatis **Dibatalkan** dan stok kembali.

## Langkah 7 (nanti): Pakai uang sungguhan (Production)

Lakukan setelah uji Sandbox lancar:

1. Lengkapi data usaha di Midtrans dan ajukan aktivasi **Production** serta metode **QRIS**. Tunggu disetujui Midtrans.
2. Ganti dashboard ke **Production** → **Settings → Access Keys**, ambil Server Key & Signature Secret Key **Production** (berbeda dari Sandbox).
3. Di Vercel, ganti `MIDTRANS_SERVER_KEY` dan `MIDTRANS_SIGNATURE_KEY` dengan kunci Production, ubah `MIDTRANS_PRODUCTION` menjadi `true`, lalu **Redeploy**.
4. Cek `…/api/qris` harus menunjukkan `"mode": "production (uang sungguhan)"`.

Hal yang perlu diketahui sebelum Production:
- **Uang masuk ke akun Midtrans** lalu dicairkan ke rekening bank usaha, **bukan** ke QRIS GoPay pribadi Anda. Ada biaya per transaksi QRIS; cek tarif terbaru di Midtrans.
- **Vercel paket gratis (Hobby) hanya untuk pemakaian pribadi non-komersial.** Untuk uji coba Sandbox tidak masalah, tetapi untuk cafe yang menerima uang sungguhan sebaiknya memakai paket **Pro**. Cek ketentuan terbaru Vercel.

---

## Masalah umum

| Gejala | Penyebab & solusi |
|---|---|
| Pilihan "QRIS otomatis" tidak muncul | `PAYMENT_API` masih kosong atau GitHub Pages belum selesai. Muat ulang dengan Ctrl+F5. |
| "QRIS otomatis gagal dibuat" | Buka `…/api/qris`. Jika `siap: false`, ada Environment Variable yang kosong. Isi lalu **Redeploy**. |
| Gagal terus walau `siap: true` | Lihat **Vercel → project → Logs**. "Access denied"/401 = Server Key salah atau dari lingkungan lain (Sandbox vs Production). 403 = izin Server Key kurang (butuh Core API Write). Pesan soal kanal pembayaran = QRIS/GoPay belum aktif di pengaturan metode pembayaran Midtrans; aktifkan di dashboard atau hubungi dukungan Midtrans. |
| Error `FIREBASE_SERVICE_ACCOUNT` / JSON | Isi JSON tidak lengkap. Salin ulang **seluruh** isi file, termasuk `{` dan `}`. |
| Sudah bayar di simulator tapi tidak berubah | Cek **Vercel → Logs** untuk `/api/midtrans-notify`. 403 "signature" = Signature Secret Key salah atau belum diisi. |
| Error CORS di konsol browser | `ALLOWED_ORIGIN` harus persis `https://cafelle.github.io` (tanpa `/Cafelle/` dan tanpa garis miring di akhir). |
| Pesanan dibatalkan sendiri | Wajar: QRIS tidak dibayar dalam 15 menit. Stok sudah dikembalikan otomatis. |

## Keamanan yang sudah dipasang

- Total yang ditagih **diambil server dari database**, bukan dari browser, jadi pelanggan tidak bisa mengubah harga.
- Notifikasi Midtrans dicek **tanda tangannya** lalu **dicek ulang langsung ke Midtrans** sebelum pesanan ditandai lunas.
- Nominal yang dibayar harus sama persis dengan total pesanan.
- Hanya website `cafelle.github.io` yang boleh meminta QRIS (CORS).
- Status "Berhasil" hanya bisa ditulis server; aturan Firestore tetap melarang pelanggan menulisnya.
