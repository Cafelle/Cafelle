# Panduan Update CAFELLE

Panduan ini menjelaskan cara memasang versi baru CAFELLE: kasir, menu, transaksi, stok otomatis, best seller, dan diskon.

---

## 1. Isi zip

```
Cafelle/
├── index.html          ← satu alamat, dua jendela (Cek Keramaian & Kasir)
├── firestore.rules     ← aturan keamanan database (WAJIB di-Publish ulang)
├── PANDUAN-UPDATE.md   ← file ini
├── css/style.css
└── js/
    ├── app.js          (Cek Keramaian, sudah ada sebelumnya)
    ├── auth.js         (login, sekarang dengan sesi Kasir terpisah)
    ├── cafes.js        (data cafe + batas 3 cafe per akun)
    ├── config.js       (konfigurasi Firebase Anda, tidak diubah)
    ├── firebase.js
    ├── utils.js        (tidak diubah)
    ├── views.js
    ├── image.js        BARU: kompres foto
    ├── menu.js         BARU: menu, kategori, diskon, best seller
    ├── kasir.js        BARU: jendela Kasir
    ├── kasir-orders.js BARU: pesanan, riwayat, pengaturan
    ├── orders.js       BARU: transaksi & stok
    └── order-ui.js     BARU: pemesanan oleh pelanggan
```

**Tidak ada di zip (dan tidak perlu diubah):** folder `img/` (hero.svg, ground.svg, empty.svg) dan `README.md`.
Keduanya tetap seperti sekarang di repo GitHub. **Jangan hapus folder `img/`.**

---

## 2. Cadangkan dulu (5 menit)

1. Buka repo GitHub Anda, klik **Code → Download ZIP**. Simpan sebagai cadangan.
2. Buka **Firebase Console → Firestore Database → Rules**. Salin semua isinya ke Notepad dan simpan.

Data di Firestore **tidak akan hilang**. Update ini hanya menambah field dan koleksi baru, tanpa mengubah atau menghapus data lama.

---

## 3. Upload ke GitHub

1. Ekstrak zip ini.
2. Buka repo `Cafelle` di github.com, lalu klik **Add file → Upload files**.
3. Buka folder hasil ekstrak, **pilih semua isinya** (`index.html`, `firestore.rules`, `PANDUAN-UPDATE.md`, folder `css`, folder `js`), lalu seret ke halaman upload GitHub.
   - Seret **isi** foldernya, bukan folder `Cafelle` itu sendiri, supaya `index.html` tetap berada di tingkat paling atas repo.
4. Tulis pesan commit, misalnya `Update kasir, transaksi, stok`, lalu klik **Commit changes**.
5. Jika dulu Anda sempat mengupload **`kasir.html`**, hapus file itu: buka file tersebut, klik ikon tempat sampah, lalu commit. File ini sudah tidak dipakai.

Cek hasilnya. Di repo harus ada `index.html`, `css/style.css`, 13 file di folder `js/`, dan folder `img/` yang lama.

---

## 4. Publish aturan Firestore (WAJIB)

1. **Firebase Console → Firestore Database → Rules.**
2. Hapus semua isi lama, lalu tempel seluruh isi `firestore.rules` dari zip.
3. Klik **Publish**.
4. Jika muncul error merah saat Publish, salin pesan error-nya dan kirimkan untuk diperbaiki.

Tanpa langkah ini, pesanan, menu, dan stok tidak bisa disimpan. Pesan yang muncul biasanya "Anda bukan pemilik cafe ini" atau "Pesanan gagal dikirim".

---

## 5. Pastikan login Email/Password aktif

**Firebase Console → Authentication → Sign-in method → Email/Password** harus **Enabled**. Biasanya sudah aktif sejak versi lama.

---

## 6. Tunggu GitHub Pages lalu muat ulang

1. Di repo, buka tab **Actions**. Tunggu sampai proses "pages build and deployment" bertanda centang hijau, biasanya 1–2 menit.
2. Buka https://cafelle.github.io/Cafelle/ lalu tekan **Ctrl + Shift + R** untuk muat ulang tanpa cache.
   Di HP, tutup tab lalu buka lagi. Bisa juga dengan menghapus cache browser.
3. Di bagian bawah layar harus muncul tombol **Cek Keramaian | Kasir**.

---

## 7. Pengaturan awal setiap cafe (oleh pemilik)

1. Buka jendela **Kasir** (tombol bawah, atau langsung ke `…/Cafelle/#kasir`).
2. **Masuk** dengan akun barista pemilik cafe. Login Kasir **terpisah** dari login di Cek Keramaian, jadi perlu masuk sekali lagi.
3. Tab **Pengaturan**:
   - Isi **Nomor WhatsApp** cafe (contoh `081234567890`), lalu klik Simpan.
   - **Upload gambar QRIS** statis cafe, lalu scan dari HP untuk memastikan masih terbaca.
   - Minimal salah satu harus diisi. Jika keduanya kosong, pelanggan tidak bisa memesan.
4. Tab **Menu → + Tambah menu**. Isi nama, kategori (Coffee, Non Coffee, Fresh, Main Course, Snack, dll.), harga, deskripsi, foto, **stok**, diskon (opsional), dan Best Seller (opsional).

---

## 8. Uji coba (10 menit, pakai 2 HP/browser)

| No | Lakukan | Hasil yang benar |
|---|---|---|
| 1 | Pelanggan: Cek Keramaian → **Pesan menu** → tambah 2 item → Buat pesanan (QRIS) | Muncul QRIS + "Menunggu pembayaran" |
| 2 | Lihat stok menu itu di Kasir → Menu | Stok **berkurang 2** |
| 3 | Kasir: tab Pesanan → **Tandai lunas** | Di HP pelanggan muncul centang hijau **"Pembayaran berhasil"** |
| 4 | Kasir: **Terima & proses** → **Selesai** | Status di "Pesanan saya" ikut berubah |
| 5 | Buat pesanan lagi, lalu kasir **Batalkan** (klik 2×) | Stok **kembali** seperti semula |
| 6 | Pesan sampai stok 0 | Menu tampil abu-abu, label **HABIS**, tombol pesan mati |
| 7 | Kasir: Menu → **Isi stok** | Menu bisa dipesan lagi |
| 8 | Pesan via **WhatsApp** | Chat WA terbuka berisi nama, menu, total, catatan, kode pesanan |
| 9 | Kasir: tab **Riwayat** | Ada jumlah transaksi, pendapatan, menu terlaris |

---

## 9. Masalah umum

| Gejala | Penyebab & solusi |
|---|---|
| Tampilan masih versi lama | Cache browser. Tekan Ctrl+Shift+R, atau tunggu GitHub Pages selesai (tab Actions). |
| "Anda bukan pemilik cafe ini" saat menyimpan menu | Rules belum di-Publish (langkah 4), atau login Kasir memakai akun lain. |
| "Pesanan gagal dikirim" | Rules belum di-Publish, atau koneksi terputus. Buka console browser (F12) untuk melihat pesan error. |
| Tab Pesanan: "Pesanan tidak bisa dimuat" | Rules belum di-Publish. Jika di console ada link "create index", klik link itu lalu tunggu beberapa menit. |
| Tombol QRIS/WhatsApp abu-abu untuk pelanggan | Nomor WA atau QRIS belum diisi di tab Pengaturan. |
| Label "Terlaris hari ini" tidak muncul | Label ini dihitung oleh jendela Kasir. Buka Kasir dan proses minimal satu pesanan. |
| Gagal mendaftarkan cafe | Satu akun maksimal 3 cafe. Hapus cafe lama atau pakai akun lain. |
| Gambar ilustrasi hilang | Folder `img/` terhapus. Kembalikan dari cadangan (langkah 2). |

---

## 10. Batasan yang perlu diketahui

- **QRIS statis:** website tidak bisa tahu sendiri bahwa pelanggan sudah membayar. Kasir melihat notifikasi uang masuk di aplikasi bank/merchant, lalu menekan **Tandai lunas**. Konfirmasi otomatis butuh payment gateway (Midtrans/Xendit) + server.
- **Pelanggan tanpa login:** pesanan iseng bisa masuk dan mengunci stok. Kasir cukup membatalkannya dan stok kembali otomatis.
- **Satu pesanan maksimal 15 jenis menu** (batas pemeriksaan Firestore). Jumlah per menu bebas sesuai stok.
- **Foto disimpan di Firestore** dalam bentuk terkompres (sekitar 100 KB per foto menu), karena Firebase Storage sekarang mewajibkan paket berbayar (Blaze).
- Disarankan: batasi API key di **Google Cloud Console → APIs & Services → Credentials** agar hanya berlaku untuk `cafelle.github.io/*`.

---

## 11. Belum dikerjakan

- Fitur 4: deteksi keramaian otomatis dari pesanan aktif
- Fitur 5: rating & ulasan per cafe
- Fitur 6: galeri foto cafe
