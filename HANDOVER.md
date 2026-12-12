# HANDOVER.md — Panduan Serah Terima Portal E-BIO v2

> **Status dokumen:** Tahap 7 selesai (seluruh fitur operasional & Admin Panel lengkap — Ringkasan KPI, Manajemen Tiket, Inventaris, Shortener, Bot Telegram, Rekap & Ekspor CSV, Pengaturan Tanpa Coding, serta Cron Retensi Data — sudah aktif). Tahap 8 akan menyelesaikan audit final & polish serah terima.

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

Semua pengaturan harian pengurus dapat dilakukan langsung dari **Admin Panel** tanpa menyentuh kode:

1. **Cara masuk ke Admin Panel:**
   - Buka alamat `/admin` (atau klik tombol **Admin** di pojok kanan atas portal).
   - Klik **Masuk dengan Akun Google** lalu pilih email Google yang sudah terdaftar di whitelist pengurus.
   - Jika muncul halaman **Akun belum terdaftar sebagai pengurus**, hubungi Kadep MEDFO / Admin aktif untuk menambahkan email Anda ke daftar admin, lalu klik **Coba Akun Google Lain**.
   - Setelah selesai bekerja di perangkat bersama, selalu klik tombol **Keluar** di pojok kanan atas Admin Panel.
2. **Cara menambah atau menghapus Admin baru saat ganti kepengurusan:**
   - Buka **Admin Panel → Pengaturan** (`/admin/pengaturan`) lalu pilih tab **Whitelist Admin** _(khusus akun berstatus Admin Penuh)_.
   - Masukkan email Google pengurus baru, nama tampilan, dan pilih peran (**Admin Penuh** untuk pengurus inti/Kadep MEDFO yang boleh mengubah pengaturan, atau **Operator / CP** untuk staf yang menangani tiket). Klik **Tambah**.
   - Untuk pengurus periode sebelumnya yang sudah demisioner, klik **Nonaktifkan** atau **Hapus** lalu konfirmasi. _(Sistem mencegah Anda menghapus akun sendiri agar tidak terkunci keluar.)_
3. **Cara mengubah daftar Departemen, Jenis Surat, Jenis Desain & Platform Publikasi:**
   - Buka **Admin Panel → Pengaturan** → tab **Pilihan Form**.
   - Ketik nama pilihan baru lalu klik **Tambah**, atau klik **Nonaktifkan / Hapus** pada pilihan lama, kemudian klik **Simpan Semua Pilihan Form**. Perubahan langsung tampil di formulir publik tanpa perlu deploy ulang.
4. **Cara mengganti nomor WhatsApp CP & kalimat salam tiap layanan:**
   - Buka **Admin Panel → Pengaturan** → tab **Kontak CP**.
   - Perbarui **Nama Tampilan CP**, **Nomor WhatsApp CP** (format `628...` atau `08...`), dan **Kalimat Pembuka Pesan** untuk Sekretaris, Request Desain, Konsul Desain, Inventaris, maupun Admin Support, lalu klik **Simpan Kontak & Pesan**.
5. **Cara memperbarui katalog barang Inventaris & memantau pinjaman:**
   - Buka **Admin Panel → Inventaris** (`/admin/inventaris`).
   - Di tab **Katalog Barang**, klik **Tambah Barang** untuk memasukkan perlengkapan baru (nama, kategori, stok, lokasi rak/box, kondisi, dan foto opsional) atau klik **Edit / Hapus / Nonaktifkan** pada barang yang ada. _(Barang yang sudah pernah dipinjam tidak dapat dihapus permanen agar riwayat tetap utuh — cukup klik **Nonaktifkan**.)_
   - Di tab **Peminjaman & Bukti**, pantau daftar barang yang sedang dipinjam atau **Terlambat**, klik **Lihat Foto Bukti** untuk memeriksa foto pengembalian privat, atau klik **Tandai Dikembalikan / Batalkan** bila diperlukan.
   - Di tab **Kebijakan Pinjam**, aktifkan/matikan saklar **Peminjaman butuh persetujuan** dan atur batas maksimal hari pinjam tanpa menyentuh kode.
6. **Cara mengatur masa simpan data (retensi), menahan arsip tiket penting, & unduh rekap LPJ:**
   - Buka **Admin Panel → Pengaturan** → tab **Shortener & Retensi** untuk mengubah angka hari pembersihan otomatis (tiket lama, anonimisasi kontak, hapus foto bukti, ringkas klik shortlink), menambah **Slug Dicadangkan**, atau memblokir domain spam.
   - Untuk melindungi tiket tertentu agar tidak pernah dihapus/dianonimkan (misalnya arsip surat resmi), buka **Admin Panel → Tiket** → klik tiketnya → centang **Tahan Data**.
   - Untuk laporan bulanan & LPJ, buka **Admin Panel → Rekap & CSV** (`/admin/rekap`) lalu klik **Unduh Rekap Tiket (CSV)** atau **Unduh Rekap Inventaris (CSV)**.

---

## 4. Pengaturan Bot & Grup Telegram

Telegram bersifat **opsional per layanan** (bisa dinyalakan atau dimatikan kapan saja dari `/admin/telegram`). Jika sedang dimatikan, portal tetap berjalan normal lewat tombol WhatsApp dan Admin Panel.

### 4.1 Membuat Bot Baru di `@BotFather` (Sekali Saja per Organisasi)

1. Buka aplikasi Telegram, cari **`@BotFather`** _(pastikan ada centang biru resmi Telegram)_.
2. Ketuk **Start**, lalu kirim perintah `/newbot`.
3. Masukkan **Nama Tampilan Bot** (bebas pakai spasi), contoh: `Portal E-BIO PENS`.
4. Masukkan **Username Bot** _(tanpa spasi, wajib diakhiri `bot`)_, contoh: `ebio_pens_bot`.
5. Salin **HTTP API Token** yang diberikan `@BotFather` _(rahasia, jangan dibagikan ke grup publik)_.
   - **Saat serah terima kabinet:** Di `@BotFather`, kirim `/mybots` → pilih bot → **Transfer Ownership** ke akun Telegram pengurus inti periode baru.

### 4.2 Menyiapkan Grup Telegram CP dengan Topics

1. Buat 1 grup Telegram khusus CP Portal E-BIO (atau pakai grup CP yang sudah ada).
2. Buka profil grup → **Edit** → aktifkan saklar **Topics / Topik** → **Simpan**.
3. Tambahkan bot (`@username_bot`) ke dalam grup, lalu buka **Administrators / Admin** → jadikan bot sebagai **Admin grup** _(izin default sudah cukup untuk mengirim & mengedit pesan di setiap topik)_.
4. Buat 4 topik di dalam grup: `Permintaan Surat`, `Request Desain`, `Konsul Desain`, dan `Inventaris`.

### 4.3 Menghubungkan Bot ke Portal (1 Klik lewat Admin Panel)

1. Masukkan 2 variabel lingkungan di dashboard **Vercel → Settings → Environment Variables** (dan `.env.local` bila menjalankan lokal):
   - `TELEGRAM_BOT_TOKEN` = token dari `@BotFather`
   - `TELEGRAM_WEBHOOK_SECRET` = kata sandi acak 32 karakter (hanya dipakai server)
   - Lakukan **Redeploy** sekali di Vercel agar variabel baru terbaca.
2. Login ke **Admin Panel** di alamat produksi (`https://portal-ebio-v2.vercel.app/admin/telegram`).
3. Klik **Cek Koneksi Bot** untuk memastikan token benar, lalu klik **Pasang Webhook Otomatis** _(Telegram mewajibkan URL HTTPS produksi, bukan localhost)_.
4. Masuk ke masing-masing topik di grup Telegram lalu ketik perintah `/id`. Bot akan membalas angka **Chat ID** (contoh `-1002345678901`) dan **Thread ID** (contoh `4`).
5. Salin angka tersebut ke kolom layanan terkait di `/admin/telegram`, centang **Aktifkan notifikasi Telegram**, klik **Kirim Pesan Uji**, lalu klik **Simpan Pengaturan Routing**.

### 4.4 Cara Pakai Sehari-hari di Grup Telegram

- **Tombol `Ambil`:** Tekan saat kamu mulai mengerjakan pengajuan. Status tiket otomatis berubah menjadi **Diproses**, pesan diperbarui menampilkan namamu, dan halaman `/lacak/[KODE]` langsung menampilkan _"Ditangani oleh [Namamu]"_.
- **Tombol `Selesai`:** Tekan saat surat/desain/pinjaman sudah beres. Status otomatis berubah menjadi **Selesai**.
- **Tombol `Buka di Admin`:** Pintasan menuju Admin Panel.
- **Perintah `/status SRT-0001`:** Mengecek status terkini dan penangani sebuah tiket kapan saja.
- **Perintah `/id` & `/bantuan`:** Melihat ID grup/topik atau menampilkan daftar perintah bot.
- **Jika ada pesan gagal terkirim:** Data tiket tetap aman di database. Buka `/admin/telegram` lalu klik **Proses Antrean Sekarang** atau tombol **Coba Lagi** pada baris yang gagal.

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
