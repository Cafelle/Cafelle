# Panduan Pemasangan CAFELLE

Website: **https://cafelle.github.io/Cafelle/** · Repo: **github.com/Cafelle/Cafelle**
Database: Firebase (proyek **mau-ngecafe-cek-keramaian-dulu**) · Server pembayaran: Vercel (**cafelle-bayar**)

---

## 1. Isi paket

```
Cafelle/
├── index.html            Halaman website (pembuka, Cek Keramaian, Kasir)
├── firestore.rules       Aturan keamanan database (WAJIB di-publish di Firebase)
├── package.json          Kebutuhan server pembayaran (dipakai Vercel)
├── README.md
├── PANDUAN-PEMASANGAN.md File ini
├── img/                  Gambar rumah cafe, bukit, cangkir
├── css/style.css         Tampilan
├── api/                  Server pembayaran QRIS otomatis (Vercel)
│   ├── qris.js, midtrans-notify.js
│   └── _handlers.js, _midtrans.js, _firebase.js
└── js/
    ├── config.js         Konfigurasi Firebase (sudah terisi)
    ├── payment-config.js Alamat server pembayaran (sudah terisi)
    ├── firebase.js, auth.js, profile.js, utils.js, views.js, app.js
    ├── cafes.js, crowd.js, crowd-state.js, camera.js
    ├── kasir.js, kasir-orders.js, menu.js, image.js, gallery.js
    └── orders.js, order-ui.js, payment.js, reviews.js
```

Paket ini **tidak berisi kunci rahasia**. Kunci Midtrans dan kunci Firebase hanya disimpan di Vercel.

---

## 2. Unggah ke GitHub

1. Ekstrak **Cafelle-lengkap.zip**. Hasilnya folder `Cafelle`.
2. Buka **https://vscode.dev/github/Cafelle/Cafelle** lalu masuk dengan akun GitHub.
3. Kalau muncul "uncommitted changes from a previous edit session", pilih **Continue Without Syncing**, buka **Source Control → ⋯ → Changes → Discard All Changes**, lalu klik **⟳** di bilah bawah untuk mengambil versi terbaru.
4. Unggah file (klik kanan pada panel Explorer → **Upload...**):
   - Folder utama: `index.html`, `firestore.rules`, `package.json`, `README.md`, `PANDUAN-PEMASANGAN.md`
   - Folder `css`, `img`, `js`, `api`: klik kanan foldernya → **Upload...** → pilih semua file di folder yang sama dari hasil ekstrak (Ctrl+A).
   - Folder yang belum ada (misalnya `api`): klik kanan area kosong → **New Folder...** → ketik namanya → lalu Upload ke dalamnya.
   - Pilih **Replace** bila ditanya.
5. File lama yang sudah tidak dipakai boleh dihapus dari repo: `PANDUAN-UPDATE.md` dan `PANDUAN-PEMBAYARAN.md` (klik kanan → **Delete**).
6. Buka **Source Control**, tulis pesan (mis. `CAFELLE versi rapi`), klik **Commit & Push**.
7. Pastikan GitHub Pages aktif: repo → **Settings → Pages → Build and deployment → Source: Deploy from a branch → main / (root)**.
8. Tunggu 1–3 menit (cek tanda ✓ hijau di tab **Actions**), lalu buka website dan tekan **Ctrl+F5**.

---

## 3. Pengaturan Firebase

Buka **https://console.firebase.google.com** → proyek **Mau Ngecafe Cek Keramaian Dulu**.

1. **Authentication → Sign-in method**: pastikan **Email/Password** = *Enabled*. (Anonymous **tidak** diperlukan.)
2. **Authentication → Settings → Authorized domains**: pastikan **cafelle.github.io** ada di daftar. Bila belum, klik **Add domain**.
3. **Firestore Database → Rules**: hapus semua isi editor, tempel seluruh isi `firestore.rules`, klik **Publish**. **Wajib** setiap kali `firestore.rules` berubah.
4. `js/config.js` sudah berisi konfigurasi proyek ini, tidak perlu diubah.

**Struktur database** (dibuat otomatis oleh website):

| Koleksi | Isi |
|---|---|
| `cafes/{id}` | data cafe, jumlah pengunjung, status keramaian, kamera, foto sampul |
| `cafes/{id}/history` | riwayat jumlah pengunjung |
| `cafes/{id}/menu` | menu, harga, diskon, stok, best seller |
| `cafes/{id}/orders` | pesanan (`buyerUid` terisi bila dipesan akun Pembeli) |
| `cafes/{id}/reviews` | rating & ulasan (ID = ID akun penulis) |
| `cafes/{id}/photos`, `assets` | galeri foto, QRIS cafe, statistik best seller |
| `owners/{uid}` | daftar cafe milik akun kasir (maks. 3) |
| `users/{uid}` | peran akun pengunjung: `tamu` atau `pembeli` |

---

## 4. Server pembayaran QRIS otomatis (Midtrans + Vercel)

Bagian ini **sudah terpasang** (`cafelle-bayar.vercel.app`). Setiap kali Anda *Commit & Push* ke GitHub, Vercel memperbarui server secara otomatis. Lakukan langkah di bawah hanya bila memasang ulang dari awal.

⚠️ Kunci rahasia hanya ditempel di Vercel. Jangan unggah ke GitHub, jangan kirim lewat chat, dan tutupi nilainya bila membuat tangkapan layar.

1. **Midtrans** (https://dashboard.midtrans.com) → pilih lingkungan **Sandbox** → **Settings → Access Keys → General Credentials**:
   - **Generate server key**: isi nama, **Core API: Write**, produk lain *None*, **No expiry** → **Generate** → salin kuncinya.
   - Salin juga **Signature Secret Key** (ikon mata).
   - **IP Whitelist** biarkan kosong.
2. **Firebase** → ⚙ **Project settings → Service accounts → Generate new private key** → simpan file `.json` di tempat aman (bukan di folder repo).
3. **Vercel** (https://vercel.com, masuk dengan GitHub, paket Hobby untuk uji coba) → **Add New → Project** → impor repo **Cafelle** → nama proyek huruf kecil (mis. `cafelle-bayar`) → **Application Preset: Other** → **Environment Variables**:

   | Key | Value |
   |---|---|
   | `MIDTRANS_SERVER_KEY` | Server Key Midtrans |
   | `MIDTRANS_SIGNATURE_KEY` | Signature Secret Key |
   | `MIDTRANS_PRODUCTION` | `false` |
   | `FIREBASE_SERVICE_ACCOUNT` | seluruh isi file `.json` Firebase |
   | `ALLOWED_ORIGIN` | `https://cafelle.github.io` |

   Klik **Deploy**.
4. Cek: buka `https://cafelle-bayar.vercel.app/api/qris` → harus tampil `"siap":true`.
5. `js/payment-config.js` berisi alamat server. Bila alamat Vercel Anda berbeda, ganti di file itu. Kosongkan (`""`) untuk mematikan QRIS otomatis.

**Uang sungguhan (Production)**: lengkapi pendaftaran usaha di Midtrans dan tunggu QRIS diaktifkan. Setelah itu, di Vercel ganti kedua kunci dengan kunci **Production**, ubah `MIDTRANS_PRODUCTION` menjadi `true`, lalu **Redeploy**. Uang masuk ke akun Midtrans lalu dicairkan ke rekening bank, dengan potongan biaya per transaksi. Untuk penggunaan komersial, Vercel sebaiknya memakai paket **Pro**.

---

## 5. Cara memakai

**Halaman pembuka**: menampilkan penjelasan singkat CAFELLE dan pilihan **Masuk sebagai**:

| Pilihan | Bisa |
|---|---|
| 👋 **Tamu** (akun email) | melihat keramaian, menu, dan ulasan; **memberi rating/ulasan**; tidak bisa memesan |
| 🧾 **Pembeli → Pesan tanpa login** | **memesan & membayar**; tidak bisa memberi rating |
| 🧾 **Pembeli → Masuk / daftar akun** | memesan, membayar, **dan** memberi rating/ulasan |
| 🧑‍🍳 **Kasir** | jendela Kasir: daftar cafe (maks. 3 per akun), pesanan, menu, riwayat, pengaturan |

- Ulasan dapat dibaca semua orang, tetapi hanya bisa diubah atau dihapus oleh penulisnya. Pemilik cafe boleh menghapus ulasan yang tidak pantas.
- **Pesanan saya** hanya tampil untuk akun yang memesan, atau di HP yang dipakai untuk "Pesan tanpa login".
- Akun Tamu bisa diubah menjadi Pembeli lewat **Jadikan Pembeli**.

**Kasir → Pengaturan**: data cafe (perbarui jumlah, daftarkan cafe lain, hapus cafe), status keramaian manual/otomatis, **Mode Kamera** (HP sebagai penghitung pengunjung), galeri foto, nomor WhatsApp, dan gambar QRIS cafe.

---

## 6. Uji coba setelah pemasangan

Gunakan jendela **InPrivate/Incognito** agar tampil seperti pengunjung baru.

1. Halaman pembuka tampil, lengkap dengan gambar rumah dan tiga pilihan masuk.
2. **Tamu → Daftar** → buka cafe: tidak ada tombol *+ Tambah*. Tulis ulasan, lalu ulasan itu muncul di *Lihat ulasan*.
3. **Keluar → Pembeli → Pesan tanpa login** → pesan menu (berhasil). Kotak ulasan meminta Anda masuk.
4. **Keluar → Pembeli → Masuk / daftar akun** → pesan menu → bayar dengan **QRIS otomatis**: salin link QR, tempel di https://simulator.sandbox.midtrans.com/v2/qris/index, lalu tekan **Pay**. Layar berubah sendiri menjadi *Pembayaran berhasil*.
5. **Kasir** (`…/Cafelle/#kasir`) → pesanan tampil → **Terima & proses → Selesai**. Pembeli bisa mengulas dari *Pesanan saya*.
6. Masuk dengan akun Pembeli lain di HP yang sama: *Pesanan saya* kosong, dan ulasan orang lain tidak bisa diubah.
7. **Kasir → Pengaturan → Mode Kamera → Mulai kamera** di HP → dalam ±1 menit kartu cafe menampilkan jumlah dari kamera.

---

## 7. Masalah umum

| Gejala | Solusi |
|---|---|
| Tampilan belum berubah | Tunggu ✓ hijau di tab **Actions** GitHub, lalu tekan **Ctrl+F5** atau buka di jendela InPrivate. |
| "Ulasan tidak bisa disimpan" / "Pesanan ditolak" / data tidak tersimpan | `firestore.rules` terbaru belum di-**Publish** di Firebase. |
| Tidak bisa masuk / daftar | Pastikan Email/Password aktif dan `cafelle.github.io` ada di *Authorized domains*. |
| "Email ini sudah terdaftar" | Pilih **Masuk**, bukan Daftar. |
| Pilihan "QRIS otomatis" tidak muncul | `js/payment-config.js` kosong atau alamatnya salah. |
| "QRIS otomatis gagal dibuat" | Buka `…vercel.app/api/qris`. Bila `"siap": false`, lengkapi Environment Variables di Vercel lalu **Redeploy**. |
| Sudah bayar di simulator tetapi layar tidak berubah | Vercel → proyek → **Logs** → baris `/api/midtrans-notify`. Kode 403 berarti Signature Secret Key salah. |
| Upload di github.com macet "Processing" | Pakai **vscode.dev** seperti langkah 2. |
| Link 404 | Periksa ejaan alamat: **cafelle**.github.io/**Cafelle**/ |

---

Dibuat oleh **AL-GIFARI SYAWAL** (NIM 250209501002) dan **MAJEEDAH MAHYUDDIN** (NIM 250209500023).
