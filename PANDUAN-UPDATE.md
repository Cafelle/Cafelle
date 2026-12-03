# Panduan Update CAFELLE

Panduan ini menjelaskan cara memasang versi baru CAFELLE: kasir, menu, transaksi, stok otomatis, best seller, diskon, keramaian otomatis, rating & ulasan, serta galeri foto.

---

## 1. Isi zip

```
Cafelle/
├── index.html          ← satu alamat, dua jendela (Cek Keramaian & Kasir)
├── README.md
├── img/                hero.svg (gambar rumah), ground.svg, empty.svg
├── firestore.rules     ← aturan keamanan database (WAJIB di-Publish ulang)
├── PANDUAN-UPDATE.md   ← file ini
├── PANDUAN-PEMBAYARAN.md ← BARU: memasang QRIS otomatis (Midtrans + Vercel)
├── package.json        BARU: untuk server pembayaran (Vercel)
├── api/                BARU: server pembayaran (qris.js, midtrans-notify.js, _*.js)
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
    ├── order-ui.js     BARU: pemesanan oleh pelanggan + halaman cafe
    ├── crowd.js        BARU: keramaian otomatis (Fitur 4)
    ├── crowd-state.js  BARU: rumus keramaian (dipakai tampilan & kasir)
    ├── camera.js       BARU: Mode Kamera, HP sebagai penghitung pengunjung
    ├── reviews.js      BARU: rating & ulasan (Fitur 5)
    ├── gallery.js      BARU: galeri foto cafe (Fitur 6)
    ├── payment.js      BARU: QRIS otomatis
    └── payment-config.js BARU: alamat server pembayaran (kosong = fitur mati)
```

Zip ini sudah **lengkap**, termasuk folder `img/` (gambar rumah cafe, bukit, dan cangkir) serta `README.md`, sama persis dengan yang ada di repo GitHub. **Jangan hapus folder `img/`** dari repo.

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

Cek hasilnya. Di repo harus ada `index.html`, `css/style.css`, **18 file** di folder `js/`, dan folder `img/` yang lama.

**Cara alternatif jika upload di github.com macet:** buka `https://github.dev/Cafelle/Cafelle`, klik kanan folder `js` → **Upload…** untuk file js, klik kanan folder `css` → **Upload…** untuk `style.css`, klik kanan area kosong di bawah `README.md` → **Upload…** untuk file utama, lalu ikon **Source Control** → isi pesan → **Commit & Push**. Jika muncul *"Unable to create file index.html"*, upload ulang file itu sekali lagi (file lama sudah terhapus, jadi upload kedua berhasil).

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
2. **Masuk** dengan akun barista pemilik cafe (atau **Daftar** akun baru). Jendela Cek Keramaian untuk pengunjung **tidak punya login**; semua urusan pemilik ada di Kasir.
   - Belum punya cafe? Tekan **+ Daftarkan cafe** (maks. 3 cafe per akun).
   - **Pengaturan → Data cafe:** *Perbarui jumlah pengunjung*, *+ Daftarkan cafe lain*, dan *Hapus cafe* (di dalam Perbarui jumlah).
3. Tab **Pengaturan**:
   - Isi **Nomor WhatsApp** cafe (contoh `081234567890`), lalu klik Simpan.
   - **Upload gambar QRIS** statis cafe, lalu scan dari HP untuk memastikan masih terbaca.
   - Minimal salah satu harus diisi. Jika keduanya kosong, pelanggan tidak bisa memesan.
4. Tab **Menu → + Tambah menu**. Isi nama, kategori (Coffee, Non Coffee, Fresh, Main Course, Snack, dll.), harga, deskripsi, foto, **stok**, diskon (opsional), dan Best Seller (opsional).
5. Tab **Pengaturan → Galeri foto cafe**. Pilih jenis foto (Suasana, Tempat duduk, atau Eksterior), lalu klik **Upload foto**. Foto pertama otomatis menjadi **sampul** kartu cafe. Maksimal 12 foto.
6. *(Opsional)* **Mode Kamera:** di HP lama yang dipasang di sudut tinggi menghadap area duduk (dengan charger terpasang), buka website, login di jendela Kasir, lalu buka **Pengaturan → Mode Kamera**. Isi nama area (mis. Indoor), lalu tekan **Mulai kamera** dan izinkan kamera. Biarkan layar menyala dan halaman tetap terbuka.
7. Tab **Pengaturan → Status keramaian**. Biarkan **Otomatis**, atau pilih Sepi, Sedang, Ramai, atau Penuh secara manual (berlaku 4 jam).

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
| 9 | Kasir: tab **Riwayat** | Ada jumlah transaksi, pendapatan, menu terlaris, ulasan pelanggan |
| 10 | Buka Kasir, buat beberapa pesanan aktif | Label keramaian di kartu cafe berubah (Sepi → Sedang → Ramai → Penuh) |
| 11 | Pengaturan → Status keramaian → **Penuh** | Label utama di pojok kanan atas kartu menjadi **Penuh**, dengan keterangan "diatur pemilik" |
| 12 | Pesanan ditandai **Selesai** → pelanggan buka "Pesanan saya" | Muncul form **bintang + ulasan**. Setelah dikirim, rating di kartu cafe ikut berubah |
| 13 | Kirim ulasan kedua untuk pesanan yang sama | Tidak bisa: hanya muncul "Terima kasih atas ulasan Anda" |
| 14 | Klik foto sampul di kartu cafe | Halaman cafe terbuka dengan galeri foto, rating, dan ulasan |
| 15 | Pengaturan → Mode Kamera → **Uji tanpa kamera** → kirim 25 (kapasitas 30) | Label utama kartu menjadi **Ramai** dengan keterangan "kamera · 25 orang terdeteksi" |
| 16 | HP kamera: **Mulai kamera**, lalu beberapa orang lewat atau duduk di depan kamera | Angka "… orang" di pratinjau berubah, dan label kartu ikut berubah dalam ±30 detik |
| 17 | Tekan **Berhenti**, lalu tunggu 3 menit | Data kamera diabaikan dan label kembali ke pesanan aktif atau angka barista |
| 18 | Saat kamera menyala, lihat angka besar di kartu cafe | Angka "… orang dari … kursi · **dari kamera**" berubah sendiri tanpa barista mengetik |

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
| Label keramaian "data lama" | Jendela Kasir / HP kamera tidak mengirim data lebih dari 3 menit. Status otomatis hanya dihitung saat Kasir atau HP kamera terbuka. |
| Mode Kamera: "Izin kamera ditolak" | Di Chrome HP: ikon gembok di alamat → Izin → Kamera → Izinkan, lalu tekan Mulai kamera lagi. Website harus dibuka lewat alamat **https://cafelle.github.io/...** |
| Mode Kamera: "Pendeteksi gagal dimuat" | Pendeteksi orang diunduh dari internet saat pertama mulai. Pastikan HP terhubung internet, lalu coba lagi |
| Mode Kamera berhenti menghitung | Layar HP mati atau pindah aplikasi. Matikan "layar mati otomatis" di pengaturan HP, atau biarkan halaman tetap terbuka (halaman sudah meminta layar tetap menyala) |
| Rating tidak muncul / "Belum ada ulasan" | Ulasan hanya bisa diberikan untuk pesanan berstatus **Selesai**. Rating di daftar cafe diperbarui tiap 5 menit. |

---

## 10. Batasan yang perlu diketahui

- **QRIS statis (QRIS cafe):** website tidak bisa tahu sendiri bahwa pelanggan sudah membayar. Kasir melihat notifikasi uang masuk di aplikasi bank/merchant, lalu menekan **Tandai lunas**. Untuk lunas otomatis, pasang **QRIS otomatis**; lihat `PANDUAN-PEMBAYARAN.md`.
- **Pelanggan tanpa login:** pesanan iseng bisa masuk dan mengunci stok. Kasir cukup membatalkannya dan stok kembali otomatis.
- **Satu pesanan maksimal 15 jenis menu** (batas pemeriksaan Firestore). Jumlah per menu bebas sesuai stok.
- **Foto disimpan di Firestore** dalam bentuk terkompres (sekitar 100 KB per foto menu), karena Firebase Storage sekarang mewajibkan paket berbayar (Blaze).
- Disarankan: batasi API key di **Google Cloud Console → APIs & Services → Credentials** agar hanya berlaku untuk `cafelle.github.io/*`.

---

## 11. Cara kerja fitur 4–6 (ringkas)

- **Pengunjung tanpa login:** jendela Cek Keramaian hanya untuk melihat keramaian, memesan, dan memberi ulasan. Daftarkan cafe, ubah jumlah pengunjung, dan hapus cafe dipindah ke jendela **Kasir** (wajib login). Data dan aturan Firestore tidak berubah.

- **Satu label utama:** urutan sumbernya: **status manual pemilik** → **kamera** (data kurang dari 3 menit) → **pesanan aktif** (Kasir memperbarui kurang dari 3 menit lalu) → **jumlah orang dari barista**.
- **Pembaruan otomatis ≤ 1 menit:** HP kamera dan jendela Kasir mengirim ulang data paling lambat tiap ±1 menit walau angkanya tidak berubah; halaman pengunjung menerima perubahan langsung dan mengecek ulang tiap 30 detik.
- **Jumlah pengunjung otomatis:** HP kamera mengisi sendiri angka "… orang dari … kursi" (total semua area kamera yang aktif) dan mencatat riwayat per jam tiap 15 menit. Tombol **Perbarui jumlah pengunjung** (Kasir → Pengaturan → Data cafe) tetap bisa dipakai untuk koreksi; angka koreksi bertahan sampai kiriman kamera berikutnya. Tombol filter (Sepi, Sedang, Ramai, Penuh, Data lama) dan urutan kartu ikut label ini.
- **Keramaian otomatis:** pesanan aktif (Baru/Diproses, maks. 4 jam terakhir) × 2 orang dibandingkan kapasitas kursi. Di bawah 40% Sepi (hijau), di bawah 70% Sedang (kuning), di bawah 90% Ramai (oranye), selebihnya Penuh (merah). Dihitung jendela Kasir setiap ada perubahan pesanan dan tiap 30 detik (dikirim ulang paling lambat tiap ±1 menit). Angka 2 orang per pesanan bisa diubah di `js/crowd.js` (`PEOPLE_PER_ORDER`).
- **Mode Kamera:** HP mendeteksi orang memakai TensorFlow.js (model COCO-SSD) yang berjalan di HP itu sendiri. **Gambar tidak dikirim atau disimpan**; yang dikirim hanya jumlah orang per area. Beberapa HP (mis. Indoor & Outdoor) dijumlahkan. Hasilnya perkiraan: orang yang tertutup, membelakangi kamera, atau di area gelap bisa tidak terhitung. Pasang pemberitahuan di cafe bahwa ada kamera penghitung pengunjung.
- **Rating:** 1 pesanan selesai = 1 ulasan (dijaga aturan Firestore). Pemilik bisa menghapus ulasan yang tidak pantas di tab Riwayat.
- **Foto:** foto galeri dikompres maks. ±250 KB, sampul kartu ±20–40 KB, foto menu ±100–150 KB. Semua disimpan di Firestore (tanpa Firebase Storage berbayar).

## 12. Belum dikerjakan (opsional)

- (Pembayaran QRIS otomatis sudah tersedia; ikuti `PANDUAN-PEMBAYARAN.md` untuk memasangnya.)
