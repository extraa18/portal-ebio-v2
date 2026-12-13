# HANDOVER.md — Panduan Serah Terima Portal E-BIO PENS

> **Status dokumen:** Final (Tahap 8 selesai — seluruh fitur, audit keamanan, optimasi performa, dan uji 360px/desktop telah diverifikasi dan siap dipakai penuh oleh kepengurusan E-BIO PENS).

Panduan ini ditulis khusus untuk **pengurus non-teknis** (Kadep MEDFO, Sekretaris, PJ Inventaris, dan BPH E-BIO PENS) agar dapat mengoperasikan, memperbarui isi portal, mengganti domain, hingga melakukan serah terima ke kabinet berikutnya **tanpa perlu menyentuh kode program**.

---

## 1. Peta Layanan Portal E-BIO

Portal E-BIO menyatukan layanan pemendek tautan dan seluruh layanan SOP E-BIO PENS di satu alamat:

| Halaman                  | Alamat (Path)           | Siapa yang Memakai  | Fungsi Utama                                                                                        |
| ------------------------ | ----------------------- | ------------------- | --------------------------------------------------------------------------------------------------- |
| **Beranda Hub**          | `/`                     | Umum / Panitia      | Pintu masuk seluruh layanan + kotak **Lacak Tiket** cepat                                           |
| **Pemendek Tautan**      | `/pendekkan`            | Umum / Panitia      | Buat shortlink langsung di akar domain + QR Code PNG/SVG                                            |
| **Permintaan Surat**     | `/sop/surat`            | Pengurus / Panitia  | Ajukan surat ke Sekretaris (kode `SRT-...`)                                                         |
| **Request Desain**       | `/sop/desain`           | Pengurus / Panitia  | Ajukan brief desain ke MEDFO (kode `DSN-...`)                                                       |
| **Konsul Desain**        | `/sop/konsul`           | Pengurus / Panitia  | Jadwalkan konsultasi konsep/draft desain MEDFO (kode `KSL-...`)                                     |
| **Inventaris E-BIO**     | `/sop/inventaris`       | Pengurus / Panitia  | Cek stok per tanggal, pinjam barang, unggah foto pengembalian (`INV-...`)                           |
| **Pelacakan Publik**     | `/lacak/[KODE]-[TOKEN]` | Umum / Panitia      | Cek progres tiket tanpa login memakai kode bertoken acak 8 karakter (tanpa membocorkan nama/NRP/WA) |
| **Kebijakan Privasi**    | `/privasi`              | Umum / Google OAuth | Penjelasan privasi data, Google Sign-In admin, dan retensi otomatis                                 |
| **Admin Panel**          | `/admin`                | Khusus Pengurus     | Dashboard KPI, kelola tiket, inventaris, shortener, Telegram, rekap CSV, pengaturan                 |
| **Cek Kesehatan Server** | `/api/health`           | Pengurus / Pantauan | Cek cepat apakah server portal & database Supabase sedang sehat                                     |

---

## 2. Daftar Akun Organisasi & Kepemilikan

> **Aturan emas serah terima:** Semua akun di bawah wajib terdaftar menggunakan **email resmi organisasi E-BIO**, bukan email pribadi pengurus. Jangan pernah menuliskan kata sandi, token bot, atau API key asli di file ini maupun di grup chat umum.

| Layanan                         | Fungsi                                             | Email / Akun Organisasi                                                   | Pemegang Akses Saat Ini | Jatuh Tempo / Catatan Penting                                   |
| ------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------- | ----------------------- | --------------------------------------------------------------- |
| **Email Utama E-BIO**           | Induk seluruh akun layanan                         | _(isi email org E-BIO)_                                                   | _(isi nama & jabatan)_  | Aktifkan 2FA & simpan kode pemulihan di arsip BPH               |
| **Domain Custom** _(opsional)_  | Alamat utama situs & shortlink (mis. `ebio.my.id`) | _(isi akun registrar)_                                                    | _(isi nama & jabatan)_  | Catat tanggal jatuh tempo; nyalakan _auto-renew_                |
| **GitHub**                      | Penyimpanan kode sumber portal                     | `github.com/extraa18/portal-ebio-v2` _(pindahkan ke org E-BIO saat siap)_ | _(isi nama & jabatan)_  | Setiap `push` ke branch `main` otomatis tayang di Vercel        |
| **Vercel**                      | Hosting website & cron harian                      | _(isi akun Vercel org)_                                                   | _(isi nama & jabatan)_  | Region server `bom1` (Mumbai), selaras dengan Supabase          |
| **Supabase**                    | Database, login Google, penyimpanan foto           | _(isi akun Supabase org)_                                                 | _(isi nama & jabatan)_  | Project produksi Portal E-BIO (`ap-south-1` Mumbai)             |
| **Google Cloud Console**        | Layanan tombol "Masuk dengan Google"               | _(isi akun Google org)_                                                   | _(isi nama & jabatan)_  | Pastikan **Audience** berstatus **In production**               |
| **Telegram Bot (`@BotFather`)** | Pengirim notifikasi tiket & tombol Ambil/Selesai   | _(isi akun Telegram pemilik bot)_                                         | _(isi nama & jabatan)_  | Wajib **Transfer Ownership** di `@BotFather` saat ganti kabinet |

---

## 3. Pengelolaan Sehari-hari (100% Tanpa Coding)

### 3.1 Masuk & Keluar dari Admin Panel

1. Buka `/admin` (atau klik tombol **Admin** di pojok kanan atas portal).
2. Klik **Masuk dengan Akun Google**, lalu pilih email Google kamu yang sudah didaftarkan oleh pengurus inti.
3. Jika muncul layar **"Akun belum terdaftar sebagai pengurus"**, berarti email tersebut belum ada di daftar _Whitelist Admin_ — minta Kadep MEDFO / Admin Penuh menambahkannya terlebih dahulu.
4. Jika menggunakan laptop bersama/sekretariat, selalu klik **Keluar** di pojok kanan atas setelah selesai bekerja.

### 3.2 Menambah atau Menghapus Pengurus (Whitelist Admin)

1. Login sebagai **Admin Penuh**, buka **Admin Panel → Pengaturan** (`/admin/pengaturan`), lalu klik tab **Whitelist Admin**.
2. Isi **Email Google pengurus baru**, **Nama Pengurus**, dan pilih peran:
   - **Admin Penuh:** Cocok untuk BPH / Kadep MEDFO — bisa mengubah pengaturan portal, kontak CP, dan daftar pengurus.
   - **Operator / CP:** Cocok untuk Sekretaris, staf MEDFO, atau PJ Inventaris — bisa mengelola tiket, inventaris, shortener, dan rekap, tanpa risiko mengubah pengaturan inti secara tidak sengaja.
3. Klik **Tambah**. Begitu muncul di daftar, pengurus baru dapat langsung login tanpa menunggu atau restart server.
4. Saat pergantian periode, klik **Nonaktifkan** atau **Hapus** pada email pengurus lama. _(Sistem mencegah kamu menghapus akunmu sendiri agar tidak terkunci keluar.)_

### 3.3 Mengubah Pilihan Form (Departemen, Jenis Surat, Jenis Desain, Platform)

1. Buka **Admin Panel → Pengaturan** → tab **Pilihan Form**.
2. Ketik nama pilihan baru lalu klik **Tambah**, atau klik **Nonaktifkan / Hapus** untuk menyembunyikan pilihan lama.
3. Klik **Simpan Semua Pilihan Form**. Perubahan langsung tampil di formulir publik dalam hitungan detik.

### 3.4 Mengganti Nomor WhatsApp CP & Kalimat Pembuka Pesan

1. Buka **Admin Panel → Pengaturan** → tab **Kontak CP**.
2. Ubah **Nama Tampilan CP**, **Nomor WhatsApp CP** (format `0812...` atau `62812...` keduanya otomatis dirapikan sistem), dan **Kalimat Pembuka Pesan** untuk masing-masing layanan (Surat, Request Desain, Konsul Desain, Inventaris, serta Admin Support).
3. Klik **Simpan Kontak & Pesan** dan pastikan muncul tulisan hijau konfirmasi tepat di samping tombol simpan.

### 3.5 Menangani Tiket Masuk, Catatan Publik, & Tombol "Tahan Data"

1. Buka **Admin Panel → Tiket** (`/admin/tiket`). Kamu bisa memfilter berdasarkan layanan, status, departemen, tanggal, atau kata kunci.
2. Klik salah satu tiket untuk membuka detail lengkapnya (termasuk nama PJ, NRP, dan tombol **Balas via WhatsApp**).
3. Ubah status tiket (**Baru → Diproses → Selesai / Ditolak / Dibatalkan**), lalu tulis catatan:
   - Centang **Tampilkan di halaman pelacakan publik** jika ingin peminta membaca catatan tersebut di halaman lacak bertoken `/lacak/[KODE]-[TOKEN]` (misalnya: _"Surat sudah jadi, silakan ambil di sekretariat"_).
   - Jangan centang jika catatan hanya untuk internal pengurus.
4. **Menyalin atau merotasi tautan lacak publik (termasuk saat pergantian CP):**
   - Gunakan tombol **Salin Tautan Lacak** di header detail tiket untuk mengirimkan ulang tautan pelacakan lengkap kepada peminta bila hilang.
   - Jika tautan lacak tidak sengaja tersebar, atau **saat ada anggota CP yang berganti / keluar dari kepengurusan** dan masih memegang tautan tiket aktif yang sensitif, **Admin Penuh** dapat membuka detail tiket terkait lalu menekan tombol **Buat tautan lacak baru** dan mengonfirmasi. Tautan lama langsung tidak dapat dibuka lagi, tautan baru langsung aktif (kirimkan ulang ke peminta lewat tombol **Salin Tautan Lacak** / **Balas via WA** bila tiket masih berjalan), dan aktivitas dicatat otomatis di riwayat internal tanpa menyimpan isi token.
   - _(Catatan visibilitas grup Telegram CP)_: Seluruh anggota yang tergabung di **grup Telegram CP resmi** dapat melihat semua tautan pelacakan bertoken yang dikirim bot ke topik grup tersebut. Oleh karena itu, setiap kali anggota CP berganti atau demisioner, **segera keluarkan akun Telegram yang bersangkutan dari grup CP**, lalu lakukan rotasi tautan melalui **Buat tautan lacak baru** pada tiket aktif yang bersifat sensitif.
   - _(Catatan log akses hosting)_: Permintaan HTTP ke `/lacak/[KODE]-[TOKEN]` dapat tercatat sementara pada log akses platform Vercel sesuai masa simpan log Vercel. Hindari menempelkan tautan lacak ke grup publik; bila terlanjur tersebar, segera lakukan rotasi tautan melalui Admin Panel.
5. **Melindungi arsip penting:** Jika sebuah tiket (misalnya surat resmi/inventaris bernilai tinggi) tidak boleh pernah dihapus atau dianonimkan oleh pembersihan otomatis, aktifkan saklar **Tahan Data (Kecualikan dari Retensi)** di bagian bawah detail tiket.

### 3.6 Mengelola Katalog Inventaris & Foto Bukti Pengembalian

1. Buka **Admin Panel → Inventaris** (`/admin/inventaris`).
2. **Tab Katalog Barang:** Tambah barang baru (nama, kategori, total stok, lokasi rak/box, kondisi, dan foto opsional—foto otomatis dikompres di browser sebelum diunggah), edit stok, atau nonaktifkan barang rusak. _(Barang yang sudah pernah dipinjam tidak bisa dihapus permanen demi keutuhan riwayat; cukup klik **Nonaktifkan**.)_
3. **Tab Peminjaman & Bukti:** Pantau barang yang sedang dipinjam maupun yang berstatus **Terlambat**. Klik **Lihat Foto Bukti** untuk memeriksa foto pengembalian privat dari peminjam, atau klik **Tandai Dikembalikan / Batalkan** bila perlu.
4. **Tab Kebijakan Pinjam:** Atur apakah peminjaman langsung aktif (bawaan) atau butuh persetujuan PJ dulu, serta batas maksimal lama peminjaman.

### 3.7 Mengunduh Rekap Bulanan & LPJ (CSV Siap Excel)

1. Buka **Admin Panel → Rekap & CSV** (`/admin/rekap`).
2. Lihat grafik jumlah tiket 6 bulan terakhir, rata-rata waktu penyelesaian, departemen teraktif, dan barang paling sering dipinjam.
3. Klik **Unduh Rekap Tiket (CSV)** atau **Unduh Rekap Inventaris (CSV)** — file sudah berformat UTF-8 BOM agar kolom langsung rapi saat dibuka di Microsoft Excel maupun Google Sheets.

### 3.8 Mengatur Shortener & Masa Simpan Data (Retensi Otomatis)

1. Buka **Admin Panel → Pengaturan** → tab **Shortener & Retensi**.
2. Kamu bisa menambah **Slug Dicadangkan** (alias yang dilarang dipakai publik) dan **Domain Tujuan Diblokir** (mencegah tautan phishing/rantai redirect).
3. Atur durasi retensi otomatis (bawaan: anonimkan kontak setelah **180 hari**, hapus foto bukti setelah **90 hari**, ringkas klik mentah setelah **365 hari**, hapus arsip tiket setelah **730 hari**), lalu klik **Simpan Pengaturan Retensi & Shortener**.
4. **Saklar pengaman "Mode Laporan Saja (Dry-Run Only)" (bawaan AKTIF):**
   - Secara bawaan, saklar **Mode Laporan Saja / Dry-Run Only** berada dalam posisi **aktif (tercentang)**. Selama aktif, cron retensi harian (pukul 09:00 WIB) dan rekonsiliasi foto Storage **hanya menghitung dan menyimpan laporan** tanpa mengubah atau menghapus data maupun foto apa pun.
   - Hasil laporan dry-run terbaru (baik dari cron harian maupun tombol **Simulasi Dry-Run Retensi**) langsung tampil di kotak **Laporan Retensi Terakhir** pada tab **Shortener & Retensi**.
   - **Cara mematikan Mode Laporan Saja (mengaktifkan penghapusan otomatis):**
     1. Login sebagai **Admin Penuh**, buka **Admin Panel → Pengaturan → tab Shortener & Retensi**.
     2. Klik **Simulasi Dry-Run Retensi** dan periksa terlebih dahulu jumlah tiket, kontak, foto bukti, dan objek Storage yatim yang akan diproses di kotak laporan. Pastikan tiket penting sudah ditandai **Tahan Data**.
     3. Jika angka sudah sesuai, **hapus centang** pada kotak **Mode Laporan Saja / Dry-Run Only**, lalu klik **Simpan Pengaturan Retensi & Shortener**.
     4. _(Khusus jika kotak centang terkunci)_: periksa dashboard **Vercel → Settings → Environment Variables** dan pastikan variabel `RETENTION_DRY_RUN_ONLY` tidak bernilai `true` (hapus variabel tersebut atau ubah ke `false`, lalu **Redeploy**).
   - Untuk kembali mengamankan sistem sewaktu-waktu (misalnya menjelang audit atau serah terima kabinet), cukup centang kembali **Mode Laporan Saja / Dry-Run Only** lalu klik simpan.

---

## 4. Pengaturan & Perawatan Bot Telegram

Notifikasi Telegram bersifat **opsional per layanan**. Jika sedang dimatikan atau Telegram bermasalah, portal tetap berjalan 100% normal lewat formulir web, tombol WhatsApp, dan Admin Panel.

### 4.1 Membuat Bot & Grup CP (Sekali Saja per Organisasi)

1. Di Telegram, cari **`@BotFather`** (pastikan bercentang biru resmi) → kirim `/newbot` → ikuti petunjuk untuk memberi nama & username bot (akhiran `bot`) → simpan **HTTP API Token**.
2. Buat 1 grup Telegram khusus CP Portal E-BIO → buka **Edit Grup** → nyalakan fitur **Topics / Topik**.
3. Masukkan bot ke grup dan jadikan bot sebagai **Admin Grup** (izin bawaan sudah cukup).
4. Buat 4 topik: `Permintaan Surat`, `Request Desain`, `Konsul Desain`, dan `Inventaris`.

### 4.2 Menghubungkan Bot ke Portal

1. Pastikan 2 variabel berikut terisi di **Vercel → Settings → Environment Variables** lalu redeploy bila baru diubah:
   - `TELEGRAM_BOT_TOKEN` (token dari `@BotFather`)
   - `TELEGRAM_WEBHOOK_SECRET` (kata sandi acak minimal 32 karakter)
2. Buka `/admin/telegram` di situs produksi.
3. Klik **Cek Koneksi Bot** lalu klik **Pasang Webhook Otomatis**.
4. Masuk ke setiap topik di grup Telegram dan kirim perintah `/id`. Bot akan membalas **Chat ID** (contoh `-1002345678901`) dan **Thread ID** (contoh `4`).
5. Salin angka tersebut ke kolom layanan terkait di `/admin/telegram`, centang **Aktifkan notifikasi Telegram**, klik **Kirim Pesan Uji**, lalu klik **Simpan Pengaturan Routing**.

### 4.3 Transfer Kepemilikan Bot & Pergantian Anggota Grup CP

1. Pengurus lama membuka `@BotFather` di Telegram → kirim `/mybots`.
2. Pilih bot Portal E-BIO → klik **Transfer Ownership** → masukkan username Telegram pengurus inti periode baru.
3. **Keluarkan anggota CP lama dari grup Telegram CP:** Karena setiap pesan notifikasi tiket di grup CP memuat tautan pelacakan bertoken, seluruh anggota aktif grup Telegram CP dapat melihat semua tautan pelacakan di topik grup. Segera keluarkan anggota yang sudah tidak bertugas dari grup CP, dan gunakan tombol **Buat tautan lacak baru** (khusus Admin Penuh di `/admin/tiket/[id]`) untuk merotasi tautan tiket aktif yang sensitif apabila diperlukan.

---

## 5. Panduan Ganti Domain di Tengah Kepengurusan (5 Menit)

Jika portal awalnya memakai alamat bawaan `portal-ebio-v2.vercel.app` lalu suatu saat organisasi membeli domain resmi (misalnya `ebio.my.id`), **tidak perlu mengubah satu baris kode pun**. Ikuti 5 langkah berurutan ini:

1. **Sambungkan Domain di Vercel:**
   - Buka dashboard **Vercel → Project Portal E-BIO → Settings → Domains** → klik **Add** → masukkan domain baru (mis. `ebio.my.id`).
   - Ikuti catatan DNS (`A` record / `CNAME`) yang ditampilkan Vercel di dashboard penyedia domain (Niagahoster / DomaiNesia / Cloudflare / dll.), tunggu hingga status di Vercel hijau (**Valid Configuration** & SSL aktif).
2. **Perbarui `NEXT_PUBLIC_APP_URL` di Vercel:**
   - Buka **Vercel → Settings → Environment Variables**.
   - Ubah nilai `NEXT_PUBLIC_APP_URL` menjadi `https://ebio.my.id` _(tanpa garis miring `/` di akhir)_.
   - Buka tab **Deployments** → klik menu titik tiga pada deploy terbaru → klik **Redeploy** agar seluruh shortlink, QR code, dan metadata OG otomatis memakai domain baru.
3. **Tambahkan Domain Baru di Supabase Auth:**
   - Buka **Supabase Dashboard → Authentication → URL Configuration**.
   - Ubah **Site URL** menjadi `https://ebio.my.id`.
   - Di **Redirect URLs**, tambahkan `https://ebio.my.id/auth/callback` dan `https://ebio.my.id/**` → klik **Save**.
4. **Perbarui Domain di Google Auth Platform & Search Console:**
   - Buka **Google Cloud Console → Google Auth Platform → Branding**.
   - Perbarui **Application home page** (`https://ebio.my.id`), **Privacy policy link** (`https://ebio.my.id/privasi`), dan tambahkan `ebio.my.id` di **Authorized domains** → **Save**.
   - Daftarkan `https://ebio.my.id` di **Google Search Console** agar kepemilikan domain baru terverifikasi.
5. **Hubungkan Ulang Webhook Telegram (1 Klik):**
   - Login ke `https://ebio.my.id/admin/telegram` → klik tombol **Pasang Webhook Otomatis** sekali saja agar Telegram mengirim callback tombol `Ambil`/`Selesai` ke domain baru.

> **Pengingat perpanjangan domain:** Catat tanggal jatuh tempo domain di Bagian 2 dokumen ini dan pasang pengingat kalender organisasi **30 hari sebelum habis masa aktif**.

---

## 6. Apa yang Dilakukan Jika Terjadi Masalah? (Troubleshooting)

### Situs tidak bisa dibuka, lambat, atau muncul pesan "Halaman mengalami gangguan"

1. Buka alamat `/api/health` di browser (contoh: `https://portal-ebio-v2.vercel.app/api/health`).
   - Jika muncul `{"ok": true, "database": "connected"}` → server dan database sehat; cukup muat ulang halaman (Ctrl+Shift+R) atau cek koneksi internet.
   - Jika muncul `"database": "unreachable"` atau status `503` → kemungkinan **Supabase Free Tier** sedang tidur (_Paused_) atau gangguan sementara.
2. Buka **Supabase Dashboard** pakai email organisasi:
   - Jika ada tombol **Restore project** (karena libur panjang dan cron sempat tidak jalan), klik **Restore project** dan tunggu 2–3 menit — seluruh data utuh kembali.
   - _(Catatan: Selama `CRON_SECRET` terisi di Vercel, cron harian pukul 08:00 & 09:00 WIB otomatis menjaga Supabase tetap aktif 365 hari setahun.)_
3. Jika halaman `/api/health` sendiri tidak bisa diakses, buka **Vercel Dashboard → Deployments** dan cek apakah ada pemberitahuan batas kuota gratis atau gangguan layanan di `vercel-status.com`.

### Pengurus baru tidak bisa login ke Admin Panel

- **Muncul halaman "Akun belum terdaftar sebagai pengurus":** Email Google yang dipilih belum ditambahkan di **Admin Panel → Pengaturan → Whitelist Admin**, atau status akunnya masih _Nonaktif_. Pastikan ejaan email persis sama.
- **Muncul peringatan Google "Access blocked / App has not completed verification":** Buka **Google Cloud Console → Google Auth Platform → Audience** dan pastikan statusnya **In production** (bukan _Testing_).
- **Setelah pilih akun Google malah kembali ke halaman login:** Pastikan URL domain aktif sudah terdaftar di **Supabase → Authentication → URL Configuration → Redirect URLs** (`https://<domain>/auth/callback`).

### Notifikasi Telegram tidak masuk ke grup CP

1. Tenang — **semua tiket tetap tersimpan aman di Admin Panel** (`/admin/tiket`) dan tombol WhatsApp tetap bekerja.
2. Buka `/admin/telegram`:
   - Pastikan saklar **Aktifkan notifikasi Telegram** untuk layanan tersebut dalam posisi menyala.
   - Klik **Cek Koneksi Bot** (pastikan token & webhook hijau). Jika webhook merah/kosong, klik **Pasang Webhook Otomatis**.
   - Pastikan bot belum terkeluarkan dari grup CP dan masih berstatus **Admin Grup**.
   - Jika grup baru saja di-upgrade ke Supergroup/Topics, kirim ulang `/id` di tiap topik dan perbarui angka Chat ID / Thread ID yang berubah.
   - Untuk mengirim ulang pesan yang sempat gagal, klik **Proses Antrean Sekarang** (sistem juga otomatis mencoba ulang setiap pagi lewat cron harian).

### Tombol Simpan di Pengaturan tidak aktif atau gagal

- Cek badge peran di pojok kanan atas Admin Panel: hanya peran **Admin Penuh** yang boleh menyimpan pengaturan portal (peran **Operator / CP** hanya bisa melihat).
- Jika muncul pesan merah di samping tombol simpan, baca petunjuknya (biasanya format nomor WhatsApp CP kurang dari 8 digit atau ada kolom wajib yang kosong).

### Membersihkan data uji coba sebelum rilis periode baru

- Barang contoh bertanda `(Sampel)` di katalog inventaris dapat langsung dihapus atau diedit dari **Admin Panel → Inventaris → Katalog Barang** (cukup klik tombol hapus/edit pada barang tersebut).
- Tautan pendek uji coba dapat dihapus langsung dari **Admin Panel → Shortener**.

---

## 7. Sebelum Rilis Resmi (Checklist Go-Live)

Wajib selesaikan seluruh daftar ini sebelum membuka portal produksi untuk anggota/panitia E-BIO PENS:

- [ ] **Hapus seluruh data uji:** Pastikan tidak ada tiket uji, peminjaman uji, klik uji, foto bukti uji, maupun tautan pendek uji yang tersisa di database & Storage produksi.
- [ ] **Reset `ticket_counters`:** Kembalikan `last_number` pada tabel `public.ticket_counters` ke `0` untuk keempat layanan (`surat`, `desain`, `konsul`, `inventaris`) agar nomor tiket resmi dimulai dari `0001`.
- [ ] **Hapus barang sampel inventaris:** Hapus barang contoh bertanda `(Sampel)` di `/admin/inventaris` dan masukkan katalog barang asli beserta stok dan foto hasil _stock opname_.
- [ ] **Cek Whitelist Admin:** Periksa `/admin/pengaturan` → tab **Whitelist Admin**; pastikan hanya email pengurus aktif yang terdaftar, peran `Admin Penuh` vs `Operator / CP` tepat, dan akun uji sudah dihapus.
- [ ] **Terapkan skema & RLS di produksi:** Jalankan `npm run db:migrate`, `npm run db:rls`, dan `npm run db:verify` terhadap database produksi (pastikan 13 tabel RLS aktif, 0 kebocoran `anon`, dan bucket Storage sesuai).
- [ ] **Pasang backup berkala & pemantau uptime:** Siapkan jadwal backup/ekspor rutin yang **sudah pernah diuji pemulihannya** di proyek kosong, serta pasang pemantau gratis (mis. UptimeRobot / Cron-job.org) ke `GET /api/health` dengan notifikasi ke Telegram pengurus.
- [ ] **Tinjau dry-run lalu matikan Mode Laporan Saja:** Buka `/admin/pengaturan` → tab **Shortener & Retensi**, jalankan dan baca hasil **Simulasi Dry-Run Retensi** terlebih dahulu. Setelah angka dan daftar arsip _Tahan Data_ dipastikan aman, matikan saklar **Mode Laporan Saja (Dry-Run Only)** (dan pastikan `RETENTION_DRY_RUN_ONLY` di Vercel tidak disetel `true`).

### 7.1 Panduan Uji Vercel Preview (Menggunakan Proyek Supabase Dev)

Sebelum menggabungkan perbaikan ke produksi, jalankan uji langsung pada URL **Vercel Preview** (dari branch `fix/audit-fase2`) dengan memastikan seluruh **Preview Environment Variables** di Vercel menunjuk **khusus ke proyek Supabase Dev** (bukan produksi) dan bot Telegram dev (atau kosong). Ganti `<PREVIEW_URL>` dengan URL deploy Preview (mis. `https://portal-ebio-v2-git-fix-audit-fase2-....vercel.app`):

1. **Siapkan 1 tiket uji di Preview:** Ajukan 1 Permintaan Surat di `<PREVIEW_URL>/sop/surat`, lalu catat kode pendek (mis. `SRT-0001`) dan kode lacak lengkap bertoken (mis. `SRT-0001-k7m2x9q4`).
2. **Verifikasi header & halaman lacak sah (`200`):**
   ```bash
   curl -i -s "<PREVIEW_URL>/lacak/SRT-0001-<TOKEN_ASLI>" | head -n 30
   ```
   Pastikan:
   - Status **`HTTP/2 200`**.
   - Header mengandung **`cache-control: no-store, private`**, **`referrer-policy: no-referrer`**, dan **`x-robots-tag: noindex, nofollow`**.
   - Di HTML, `<title>` generik (`Lacak Status Tiket | Portal E-BIO PENS`) dan tidak memuat nama/NRP/nomor WA peminta.
3. **Verifikasi `404` murni & keseragaman body (kode pendek vs tidak ada vs token salah):**
   ```bash
   curl -i -s "<PREVIEW_URL>/lacak/SRT-0001" | head -n 20
   curl -s -o /tmp/r1.html -w "status=%{http_code} size=%{size_download}\n" "<PREVIEW_URL>/lacak/SRT-0001"
   curl -s -o /tmp/r2.html -w "status=%{http_code} size=%{size_download}\n" "<PREVIEW_URL>/lacak/SRT-9999"
   curl -s -o /tmp/r3.html -w "status=%{http_code} size=%{size_download}\n" "<PREVIEW_URL>/lacak/SRT-0001-abcdefgh"
   sha256sum /tmp/r1.html /tmp/r2.html /tmp/r3.html
   ```
   Pastikan ketiganya mengembalikan **`status=404`** (bukan `200`), memiliki header `no-store` / `no-referrer` / `noindex`, dan **nilai `sha256sum` ketiganya 100% identik**.
4. **Verifikasi rate limit tidak bisa di-bypass dengan memalsukan `X-Forwarded-For`:**
   Kirim 31 permintaan tebakan salah dari koneksi yang sama sambil mengganti-ganti nilai `X-Forwarded-For`:
   ```bash
   for i in $(seq 1 31); do
     code=$(curl -s -o /dev/null -w "%{http_code}" -H "X-Forwarded-For: 203.0.113.$i" "<PREVIEW_URL>/lacak/SRT-0001-abcdefgh")
     echo "req #$i (fake XFF 203.0.113.$i) -> HTTP $code"
   done
   ```
   Pastikan permintaan `#1`–`#30` (atau lebih cepat jika sudah ada percobaan gagal sebelumnya dalam 5 menit) mengembalikan `404`, dan **permintaan ke-31 mengembalikan `429`** (membuktikan Vercel menggunakan IP asli dari `x-vercel-forwarded-for`, bukan `X-Forwarded-For` palsu klien). Periksa juga isi respons `429` menampilkan pesan ramah beserta lama tunggu dan header `retry-after`.
5. **Verifikasi `x-vercel-forwarded-for` ditimpa oleh Edge Vercel (tidak bisa dipalsukan klien):**
   Ulangi setelah jendela 5 menit (atau langsung saat masih terkena `429` dengan mencoba mengirim header palsu):
   ```bash
   curl -i -s -H "x-vercel-forwarded-for: 198.51.100.77" "<PREVIEW_URL>/lacak/SRT-0001-abcdefgh" | head -n 25
   ```
   Jika masih dalam jendela lockout dari langkah 4, respons **wajib tetap `429`** (membuktikan Vercel Edge menimpa `x-vercel-forwarded-for` kiriman klien dengan IP koneksi asli). Jika diuji dari awal dengan loop 31 kali sambil mengganti `x-vercel-forwarded-for: 198.51.100.$i`, permintaan ke-31 tetap harus terkena **`429`**.

---

## 8. Checklist Serah Terima Kepengurusan Baru

Gunakan daftar ini saat rapat serah terima jabatan (Sertijab) kabinet baru:

- [ ] Akses email resmi organisasi E-BIO sudah diserahkan dan verifikasi 2 langkah (2FA) diperbarui ke pengurus inti baru.
- [ ] Akun **Vercel**, **Supabase**, **GitHub**, **Google Cloud Console**, dan **Registrar Domain** bisa dibuka oleh pengurus baru.
- [ ] Daftar **Whitelist Admin** di `/admin/pengaturan` sudah diperbarui (pengurus baru ditambahkan, pengurus demisioner dinonaktifkan/dihapus).
- [ ] **Nomor WhatsApp CP** dan kalimat salam untuk Sekretaris, Request Desain, Konsul Desain, Inventaris, serta Admin Support di `/admin/pengaturan` sudah diperbarui.
- [ ] Daftar **Departemen** & pilihan form di `/admin/pengaturan` sudah sesuai struktur kabinet baru.
- [ ] Kepemilikan bot Telegram di **`@BotFather`** sudah di-transfer ke pengurus baru, dan anggota grup Telegram CP sudah diperbarui.
- [ ] Katalog barang di `/admin/inventaris` sudah dicocokkan dengan hasil _stock opname_ pergantian periode (barang sampel dihapus, foto & jumlah stok diperbarui).
- [ ] Tanggal jatuh tempo domain sudah dicatat di Bagian 2 dan dipasang pengingat kalender organisasi.
- [ ] Dilakukan 1 kali tes cepat: buka `/api/health` (hasil `ok: true`), login ke `/admin`, dan buat 1 shortlink tes di `/pendekkan`.

---

## 9. Melanjutkan Pengembangan dengan AI Agent

Jika di periode berikutnya pengurus ingin menambah layanan baru, mengubah desain, atau memperbaiki bug menggunakan AI coding agent (seperti Antigravity, Cursor, atau Claude Code), cukup buka repositori ini dan berikan instruksi pembuka berikut:

> _"Baca `AGENTS.md`, `PRD.md`, `DECISIONS.md`, dan `HANDOVER.md` terlebih dahulu sebelum menyentuh kode. Ikuti seluruh aturan keamanan RLS, validasi Zod di server, desain palet resmi E-BIO (anti AI-slop), dan review gate database sebelum mengubah skema."_
