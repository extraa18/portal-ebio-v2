# HANDOVER.md — Panduan Serah Terima Portal E-BIO v2

> **Status dokumen:** Tahap 3 selesai (URL Shortener publik `/pendekkan`, Admin Shortener `/admin/shortener`, Formulir Permintaan Surat `/sop/surat`, dan Pelacakan Tiket Publik `/lacak/[kode]` sudah aktif). Dokumen ini akan terus dilengkapi di setiap tahap sampai menjadi panduan serah terima lengkap untuk pengurus E-BIO periode berikutnya.

Panduan ini ditulis untuk **pengurus non-teknis** (Kadep MEDFO, Sekretaris, PJ Inventaris, dan BPH E-BIO PENS) agar dapat menjalankan, memperbarui, dan merawat Portal E-BIO v2 tanpa perlu menyentuh kode program.

---

## 1. Ringkasan Portal

Portal E-BIO v2 menyatukan seluruh layanan digital E-BIO PENS di satu alamat (menggantikan `ebio.rf.gd` dan `sopebio.rf.gd`):

- **Pemendek Tautan (Shortener):** Membuat tautan pendek + QR code siap unduh untuk publikasi.
- **Permintaan Surat (Sekre):** Pengajuan surat resmi dengan kode tiket (`SRT-...`).
- **Request & Konsul Desain (MEDFO):** Pengajuan desain (`DSN-...`) dan konsultasi konsep (`KSL-...`).
- **Inventaris E-BIO:** Katalog barang, peminjaman, pengembalian dengan foto bukti (`INV-...`).
- **Pelacakan Tiket Publik:** Peminta bisa mengecek progres tiket tanpa login lewat `/lacak/[KODE]`.
- **Admin Panel:** Pengaturan konten operasional tanpa coding (login pakai akun Google yang terdaftar).

---

## 2. Daftar Akun Organisasi & Kepemilikan

> **Penting:** Semua akun wajib didaftarkan menggunakan **email resmi organisasi E-BIO**, bukan email pribadi pengurus. Jangan menuliskan password atau kunci rahasia di dokumen ini.

| Layanan                         | Fungsi                                  | Email Akun Organisasi                              | Pemegang Akses Saat Ini | Catatan / Jatuh Tempo                                   |
| ------------------------------- | --------------------------------------- | -------------------------------------------------- | ----------------------- | ------------------------------------------------------- |
| **Domain (`ebio.my.id`)**       | Alamat utama situs & shortlink          | _(isi saat pembelian domain)_                      | _(isi nama & jabatan)_  | Aktifkan auto-renew; catat tanggal jatuh tempo di sini  |
| **GitHub**                      | Penyimpanan kode sumber                 | `github.com/extraa18/portal-ebio-v2` _(sementara)_ | _(isi nama & jabatan)_  | Transfer ke akun/org resmi E-BIO saat serah terima      |
| **Vercel**                      | Hosting website (deployment otomatis)   | _(isi akun org)_                                   | _(isi nama & jabatan)_  | Terhubung ke repo GitHub & domain                       |
| **Supabase**                    | Database, login admin, penyimpanan foto | _(isi akun org)_                                   | _(isi nama & jabatan)_  | Project produksi Portal E-BIO v2                        |
| **Google Cloud Console**        | Login Google untuk Admin Panel          | _(isi akun org)_                                   | _(isi nama & jabatan)_  | OAuth Client untuk Supabase Auth                        |
| **Telegram Bot (`@BotFather`)** | Pengirim notifikasi tiket ke grup CP    | _(isi pemilik bot)_                                | _(isi nama & jabatan)_  | Pastikan transfer ownership bot saat pergantian kabinet |

---

## 3. Pengelolaan Harian (Tanpa Coding)

Bagian ini akan diisi langkah demi langkah setelah Admin Panel (Tahap 7) selesai dibangun:

1. **Cara masuk ke Admin Panel:**
   - Buka alamat `/admin` (atau klik tombol **Admin** di pojok kanan atas portal).
   - Klik **Masuk dengan Akun Google** lalu pilih email Google yang sudah terdaftar di whitelist pengurus.
   - Jika muncul halaman **Akun belum terdaftar sebagai pengurus**, hubungi Kadep MEDFO / Admin aktif untuk menambahkan email Anda ke daftar admin, lalu klik **Coba Akun Google Lain**.
   - Setelah selesai bekerja di perangkat bersama, selalu klik tombol **Keluar** di pojok kanan atas Admin Panel.
2. **Cara menambah atau menghapus Admin baru saat ganti kepengurusan** _(menyusul Tahap 7)_
3. **Cara mengubah daftar Departemen & Jenis Surat** _(menyusul Tahap 7)_
4. **Cara mengganti nomor WhatsApp CP tiap layanan** _(menyusul Tahap 7)_
5. **Cara memperbarui katalog barang Inventaris** _(menyusul Tahap 6)_
6. **Cara mengatur masa simpan data (retensi) & menahan data tiket penting** _(menyusul Tahap 7)_

---

## 4. Pengaturan Bot & Grup Telegram

_(Akan dilengkapi secara rinci pada Tahap 4)_

- Cara membuat bot baru di `@BotFather` (bila perlu membuat ulang).
- Cara menambahkan bot ke grup Telegram CP dengan fitur **Topics** aktif.
- Cara menyalin ID grup dan ID masing-masing topik (Surat, Desain, Konsul, Inventaris) ke halaman Pengaturan Admin.
- Cara memakai tombol **Ambil** / **Selesai** dan perintah `/status` serta `/bantuan`.

---

## 5. Perawatan Domain & Layanan

- **Perpanjangan domain:** Cek status auto-renew minimal 1 bulan sebelum tanggal jatuh tempo.
- **Konfigurasi rahasia (Environment Variables):** Daftar lengkap seluruh variabel yang dibutuhkan di Vercel & pengembangan lokal selalu tercatat di file `.env.example` (jangan pernah menyimpan kunci asli di repositori).
- **Pengecekan batas paket gratis (Free Tier):**
  - **Supabase:** Proyek free tier bisa _paused_ otomatis jika tidak ada aktivitas selama 7 hari (pantau email notifikasi organisasi).
  - **Vercel:** Pantau kuota bandwidth & eksekusi di dashboard Vercel bila ada event besar (seperti open recruitment / webinar nasional).

---

## 6. Apa yang Dilakukan Jika Terjadi Masalah?

_(Panduan troubleshooting praktis untuk pengurus non-teknis akan dilengkapi di Tahap 8)_

- Situs tidak bisa dibuka / error 500 → cek status Vercel & Supabase.
- Admin tidak bisa login → pastikan email Google persis sama dengan daftar di menu Admin.
- Notifikasi Telegram tidak masuk → cek apakah bot masih jadi anggota grup dan ID topik di Pengaturan sudah benar (data tiket tetap aman tersimpan di Admin Panel).
- Melanjutkan pengembangan dengan AI agent → arahkan AI agent membaca `AGENTS.md`, `PRD.md`, dan `DECISIONS.md` yang sudah ada di repositori ini.

---

## 7. Checklist Serah Terima Kepengurusan Baru

- [ ] Email utama organisasi sudah berpindah akses & 2FA diperbarui ke pengurus baru.
- [ ] Daftar admin di Admin Panel diperbarui (tambah pengurus baru, hapus pengurus lama).
- [ ] Nomor WhatsApp CP di Pengaturan diperbarui untuk Sekre, MEDFO, dan Inventaris.
- [ ] Anggota grup Telegram CP diperbarui dan kepemilikan bot di `@BotFather` sudah ditransfer.
- [ ] Katalog barang inventaris sudah sesuai hasil stock opname pergantian periode.
- [ ] Tanggal jatuh tempo domain dan akses Vercel/Supabase/GitHub sudah dicatat di Bagian 2.
