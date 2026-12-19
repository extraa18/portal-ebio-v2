# HANDOVER.md — Panduan Serah Terima Portal E-BIO PENS

> **Status dokumen:** **Draft** _(Belum Final — `[TINDAKAN MANUSIA]` dokumen ini **tidak boleh** diubah menjadi Final sebelum seluruh kolom akun organisasi pada Bagian 2 terisi penuh, repositori dipindahkan ke akun GitHub resmi E-BIO, dan prosedur pemulihan backup telah diuji satu kali pada proyek kosong)._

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

## 2. Daftar Akun Organisasi & Kepemilikan (`[TINDAKAN MANUSIA]`)

> **Aturan emas serah terima:** Semua akun di bawah wajib terdaftar menggunakan **email resmi organisasi E-BIO**, bukan email pribadi pengurus. Jangan pernah menuliskan kata sandi, token bot, atau API key asli di file ini maupun di grup chat umum. Isi seluruh baris bertanda `[TINDAKAN MANUSIA]` di arsip privat BPH sebelum rilis resmi.

| Layanan                         | Fungsi                                             | Email / Akun Organisasi                                                                       | Pemegang Akses Saat Ini           | Jatuh Tempo / Catatan Penting                                   |
| ------------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------- | --------------------------------- | --------------------------------------------------------------- |
| **Email Utama E-BIO**           | Induk seluruh akun layanan                         | `[TINDAKAN MANUSIA]` _(isi email org E-BIO)_                                                  | `[TINDAKAN MANUSIA]` _(nama/jab)_ | Aktifkan 2FA & simpan kode pemulihan di arsip BPH               |
| **Domain Custom** _(opsional)_  | Alamat utama situs & shortlink (mis. `ebio.my.id`) | `[TINDAKAN MANUSIA]` _(isi akun registrar)_                                                   | `[TINDAKAN MANUSIA]` _(nama/jab)_ | Catat tanggal jatuh tempo; nyalakan _auto-renew_                |
| **GitHub**                      | Penyimpanan kode sumber portal                     | `github.com/extraa18/portal-ebio-v2` — `[TINDAKAN MANUSIA]` _(pindahkan ke akun resmi E-BIO)_ | `[TINDAKAN MANUSIA]` _(nama/jab)_ | Gunakan akun GitHub resmi E-BIO (bukan GitHub Org; lihat §2.1)  |
| **Vercel**                      | Hosting website & cron harian                      | `[TINDAKAN MANUSIA]` _(isi akun Vercel org)_                                                  | `[TINDAKAN MANUSIA]` _(nama/jab)_ | Region server `bom1` (Mumbai), selaras dengan Supabase          |
| **Supabase**                    | Database, login Google, penyimpanan foto           | `[TINDAKAN MANUSIA]` _(isi akun Supabase org)_                                                | `[TINDAKAN MANUSIA]` _(nama/jab)_ | Project produksi Portal E-BIO (`ap-south-1` Mumbai)             |
| **Google Cloud Console**        | Layanan tombol "Masuk dengan Google"               | `[TINDAKAN MANUSIA]` _(isi akun Google org)_                                                  | `[TINDAKAN MANUSIA]` _(nama/jab)_ | Pastikan **Audience** berstatus **In production**               |
| **Telegram Bot (`@BotFather`)** | Pengirim notifikasi tiket & tombol Ambil/Selesai   | `[TINDAKAN MANUSIA]` _(isi akun Telegram pemilik bot)_                                        | `[TINDAKAN MANUSIA]` _(nama/jab)_ | Wajib **Transfer Ownership** di `@BotFather` saat ganti kabinet |
| **Pemantau Uptime & Cron**      | Peringatan saat situs mati / cron berhenti         | `[TINDAKAN MANUSIA]` _(akun UptimeRobot & Healthchecks.io)_                                   | `[TINDAKAN MANUSIA]` _(nama/jab)_ | Lihat panduan setup gratis di Bagian 6.1                        |

### 2.1 Memindahkan Repositori ke Akun GitHub Resmi E-BIO (`[TINDAKAN MANUSIA]` — Keputusan D4)

Saat ini repositori masih berada di akun pribadi pengembang awal (`github.com/extraa18/portal-ebio-v2`). Sebelum rilis resmi, pindahkan kepemilikan ke **akun GitHub personal resmi milik organisasi E-BIO** (terdaftar dengan email resmi E-BIO) — **bukan** ke _GitHub Organization_, karena paket **Vercel Hobby** gratis tidak mendukung _native Git auto-deploy_ dari repositori _GitHub Organization_.

1. **Buat / siapkan akun GitHub resmi E-BIO** memakai email resmi organisasi E-BIO, lalu aktifkan **2FA** dan simpan _recovery codes_ di arsip privat BPH.
2. **Transfer repositori dari akun lama (`extraa18`):**
   - Buka `https://github.com/extraa18/portal-ebio-v2/settings` → gulir ke **Danger Zone** → klik **Transfer ownership**.
   - Masukkan username akun GitHub resmi E-BIO sebagai pemilik baru dan konfirmasi.
   - Login ke email resmi E-BIO dan klik tautan persetujuan transfer dari GitHub (berlaku 24 jam).
3. **Pastikan visibilitas WAJIB Private & proteksi branch:**
   - Buka **Settings → General → Danger Zone → Change repository visibility** dan pastikan repositori **WAJIB berstatus Private** (tidak boleh _Public_, karena repositori menyimpan workflow cadangan database terenkripsi di GitHub Actions Artifacts serta dokumentasi internal organisasi).
   - Buka **Settings → Branches** di repo baru → lindungi branch `main` (aktifkan _Require a pull request before merging_ dan wajibkan check `CI` hijau).
   - Isi ulang GitHub Actions Secrets untuk backup mingguan (`SUPABASE_BACKUP_DB_URL`, `BACKUP_ENCRYPTION_PASSPHRASE`, dll. — lihat Bagian 3.9).
4. **Hubungkan ulang ke akun Vercel resmi E-BIO:**
   - Login ke **Vercel** memakai akun resmi E-BIO (terhubung ke akun GitHub resmi E-BIO) → **Add New Project** → impor `portal-ebio-v2` dari akun GitHub resmi E-BIO.
   - Salin seluruh **Environment Variables** produksi (tanpa menyalin dari proyek dev), pastikan region `bom1`, lalu klik **Deploy** dan verifikasi `/api/health`.
   - Setelah situs produksi di akun Vercel resmi E-BIO berjalan normal, hapus proyek lama di akun pribadi pengembang agar tidak ada dua cron ganda yang berjalan bersamaan.

### 2.2 Risiko Paket Vercel Hobby & Rencana Cadangan Hosting (Keputusan D5)

Portal E-BIO saat ini berjalan di paket gratis **Vercel Hobby** dengan catatan operasional dan rencana cadangan berikut:

- **Batasan Syarat Penggunaan (Non-Komersial):** Paket Vercel Hobby diperuntukkan bagi penggunaan _Personal / Non-Commercial_. **Dilarang keras** memakai portal ini untuk transaksi komersial, penjualan merchandise, pendaftaran tiket berbayar, atau menyematkan tautan/integrasi _payment gateway_.
- **Rencana Cadangan (_Fallback Hosting_):** Aplikasi ini dibangun di atas Next.js standar dan PostgreSQL (Supabase) tanpa penguncian fitur berbayar Vercel selain 2 jadwal cron di `vercel.json`. Apabila suatu saat Vercel mengetatkan batas Hobby atau organisasi memutuskan pindah hosting, migrasi dapat diselesaikan dalam 1–2 jam tanpa mengubah kode maupun isi database:
  1. **Opsi A — Server / VPS Kampus PENS (atau VPS Linux murah):** Instal Node.js 24, `git clone` repositori resmi, salin seluruh Environment Variables (kecuali cron Vercel), jalankan `npm ci && npm run build`, lalu jalankan `npm run start` di belakang reverse proxy Nginx/Caddy dengan HTTPS Let's Encrypt dan process manager (`systemd` / PM2). Tambahkan 2 jadwal `crontab` Linux (`0 1 * * *` dan `0 2 * * *` UTC) yang memanggil `/api/cron/inventory-overdue` dan `/api/cron/retention` memakai header `Authorization: Bearer $CRON_SECRET`. _(Pastikan reverse proxy menimpa header `x-real-ip` dengan IP klien asli.)_
  2. **Opsi B — Hosting Node.js / Container Alternatif (Render / Railway / Fly.io):** Deploy cabang `main` langsung sebagai layanan web Node.js dengan `npm run build` dan `npm run start`, lalu jadwalkan 2 panggilan cron harian dari layanan cron gratis (mis. GitHub Actions cron atau cron-job.org) memakai `CRON_SECRET`.

---

## 3. Pengelolaan Sehari-hari (100% Tanpa Coding)

### 3.1 Masuk & Keluar dari Admin Panel (Termasuk Tampilan Layar HP `360px`)

1. Buka `/admin` (di layar laptop/desktop, klik tombol **Admin** di pojok kanan atas portal; **di layar HP sempit `360px`**, tombol **Admin** berada di dalam ikon menu garis tiga **`☰`** di pojok kanan atas, atau langsung ketik alamat `/admin` di browser).
2. Klik **Masuk dengan Akun Google**, lalu pilih email Google kamu yang sudah didaftarkan oleh pengurus inti.
3. Jika muncul layar **"Akun belum terdaftar sebagai pengurus"**, berarti email tersebut belum ada di daftar _Whitelist Admin_ — minta Kadep MEDFO / Admin Penuh menambahkannya terlebih dahulu.
4. **Catatan tampilan Admin Panel di layar HP (`360px`):** Untuk menjaga tata letak tetap ringkas, badge peran (**Admin / Operator**) dan teks sebagian tombol navigasi atas disembunyikan di layar HP; kamu tetap bisa menggeser baris tab menu ke samping untuk membuka semua halaman (**Tiket**, **Inventaris**, **Shortener**, **Telegram**, **Rekap**, **Pengaturan**), serta mengecek peran akunmu lewat halaman **Pengaturan** (hanya **Admin Penuh** yang tombol simpannya aktif).
5. Jika menggunakan laptop bersama/sekretariat, selalu klik **Keluar** (ikon panah keluar di pojok kanan atas) setelah selesai bekerja.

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
2. Ubah **Nama Tampilan CP**, **Nomor WhatsApp CP** (format `0812...` atau `62812...` keduanya otomatis dirapikan sistem), dan **Kalimat Pembuka Pesan** untuk masing-masing layanan (Surat, Request Desain, Konsul Desain, serta Inventaris).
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
5. **Melindungi arsip penting:** Jika sebuah tiket (misalnya surat resmi/inventaris bernilai tinggi) tidak boleh pernah dihapus atau dianonimkan oleh pembersihan otomatis, aktifkan kotak centang **Tahan Data (kecualikan dari retensi otomatis)** yang terletak di **bagian atas detail tiket** (tepat di bawah kartu header biru, sejajar dengan tombol _Balas via WA_ dan _Ambil Alih Tiket_).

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

### 3.9 Cadangan Data (Backup) & Prosedur Pemulihan Bencana

> **Penting:** Paket gratis Supabase **tidak** menyediakan cadangan otomatis harian (_automated backup / PITR_). Portal ini dilengkapi dua lapis cadangan gratis: **(1) Backup Database Mingguan Terenkripsi** lewat GitHub Actions, dan **(2) Ekspor Manual 1-Klik** (JSON Pengaturan & Shortlink + CSV Tiket & Inventaris) dari Admin Panel.

#### A. Menyalakan Backup Mingguan Otomatis di GitHub (`[TINDAKAN MANUSIA]`)

> **Syarat keamanan wajib:** Repositori GitHub Portal E-BIO **WAJIB berstatus Private** sebelum mengaktifkan backup otomatis agar artefak terenkripsi tidak dapat diunduh pihak luar.

Workflow [`.github/workflows/backup-db.yml`](.github/workflows/backup-db.yml) berjalan otomatis setiap **Senin pukul 02:00 WIB** (dan dapat dipicu manual kapan saja lewat tab **Actions → Weekly Encrypted Database Backup → Run workflow**).

1. **Buat Peran Database Khusus Baca-Saja (_Read-Only Backup Role_ `ebio_backup_ro`):**
   Agar secret backup di GitHub **tidak bisa mengubah atau menghapus data** meskipun suatu saat bocor, jalankan SQL berikut sekali saja di **Supabase Dashboard → SQL Editor** (ganti `<PASSWORD_ACAK_MIN_24_KARAKTER>` dengan kata sandi acak kuat):
   ```sql
   CREATE ROLE ebio_backup_ro LOGIN PASSWORD '<PASSWORD_ACAK_MIN_24_KARAKTER>';
   GRANT USAGE ON SCHEMA public TO ebio_backup_ro;
   GRANT SELECT ON ALL TABLES IN SCHEMA public TO ebio_backup_ro;
   GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO ebio_backup_ro;
   ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO ebio_backup_ro;
   -- Izinkan peran baca-saja membaca baris tabel yang dilindungi RLS saat pg_dump
   DO $$
   DECLARE tbl text;
   BEGIN
     FOR tbl IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
       EXECUTE format('DROP POLICY IF EXISTS backup_ro_select ON public.%I', tbl);
       EXECUTE format('CREATE POLICY backup_ro_select ON public.%I FOR SELECT TO ebio_backup_ro USING (true)', tbl);
     END LOOP;
   END $$;
   ```
   _(Catatan: peran `ebio_backup_ro` hanya punya izin `SELECT` dan ditolak untuk `INSERT`/`UPDATE`/`DELETE`/`DROP`.)_
2. **Isi 4 Secret di GitHub Repository → Settings → Secrets and variables → Actions → New repository secret:**
   - `SUPABASE_BACKUP_DB_URL` — Wajib memakai **Supabase Session Pooler (IPv4, port `5432`)**, bukan Direct URI (`db.*.supabase.co` yang IPv6-only sehingga gagal di GitHub Actions IPv4) dan bukan Transaction Pooler (`port 6543` yang tidak kompatibel dengan `pg_dump`). Format:
     `postgresql://ebio_backup_ro.<PROJECT_REF>:<PASSWORD_BACKUP_RO>@aws-0-ap-south-1.pooler.supabase.com:5432/postgres?sslmode=require`
   - `BACKUP_ENCRYPTION_PASSPHRASE` — Frasa sandi acak minimal 24 karakter (`openssl rand -base64 32`) untuk mengenkripsi file cadangan. **Wajib disimpan di pengelola kata sandi organisasi** (mis. Bitwarden / Proton Pass / KeePassXC resmi E-BIO yang dipegang minimal 2 pengurus inti BPH) — **jangan pernah** menuliskannya di chat WhatsApp, file repo, atau `HANDOVER.md`.
   - `BACKUP_ALERT_TELEGRAM_BOT_TOKEN` _(opsional, sangat disarankan)_ — Token bot Telegram untuk mengirim peringatan jika backup mingguan gagal.
   - `BACKUP_ALERT_TELEGRAM_CHAT_ID` _(opsional, sangat disarankan)_ — Chat ID admin/grup yang menerima peringatan gagal backup.

Hasil cadangan tersimpan otomatis sebagai **Artifact terenkripsi (`.dump.enc` + `.sha256`)** pada halaman workflow GitHub Actions selama **90 hari**.

#### B. Cadangan Manual Bulanan & Ekspor Foto Katalog dari Storage (`[TINDAKAN MANUSIA]`)

1. Setiap bulan (atau sebelum mengubah banyak pengaturan), login sebagai **Admin Penuh**, buka **Admin Panel → Rekap & CSV** (`/admin/rekap`) atau **Pengaturan → tab Shortener & Retensi**, lalu unduh:
   - **Cadangkan Pengaturan & Shortlink (JSON)** — menyimpan hanya pengaturan allowlist portal (kontak CP, departemen, opsi form, routing Telegram, kebijakan retensi) dan daftar shortlink, **tanpa** token, kata sandi, kunci API, maupun PII tiket.
   - **Unduh Rekap Tiket (CSV)** dan **Unduh Rekap Inventaris (CSV)**. _(Catatan `F-34`: kerjakan penyesuaian filter tanggal UI/recap WIB pukul `00:00–06:59` sebelum penarikan LPJ semester pertama agar angka rekap per tanggal dini hari 100% selaras antara layar admin dan CSV.)_
2. **Langkah Mengekspor Foto Katalog Inventaris dari Storage (`inventory-catalog`):**
   Karena `pg_dump` hanya mencadangkan tabel database (bukan file gambar di Supabase Storage), lakukan ekspor foto katalog setiap selesai _stock opname_ atau minimal sekali per semester:
   - **Cara Non-Teknis (Supabase Dashboard):** Buka **Supabase Dashboard → Storage → bucket `inventory-catalog`** → pilih seluruh file foto barang (atau folder per kategori) → klik **Download** → unggah seluruh file beserta nama file aslinya ke folder Google Drive resmi E-BIO (`Arsip Portal E-BIO / Cadangan Foto Katalog / YYYY-MM`).
   - **Cara Massal (jika barang > 20, via Supabase CLI):** Jalankan dari komputer pengurus teknis yang sudah login Supabase CLI:
     ```bash
     supabase storage cp -r ss:///inventory-catalog ./cadangan-foto-katalog --experimental
     ```
     Lalu kompres folder `./cadangan-foto-katalog` menjadi `.zip` dan simpan di Google Drive resmi E-BIO. _(Foto bukti pengembalian di bucket privat `inventory-return-proofs` sengaja tidak dicadangkan jangka panjang karena mengikuti kebijakan hapus otomatis 90 hari di `/privasi`.)_

#### C. Prosedur Pemulihan Lengkap ke Proyek Supabase Baru (Non-Teknis)

> **Aturan Wajib (`[TINDAKAN MANUSIA]`):** Cadangan yang belum pernah diuji pulih dianggap **belum ada**. Prosedur di bawah **WAJIB DICOBA minimal 1× sebelum rilis resmi dan 1× setiap pergantian periode (Sertijab)** pada proyek Supabase kosong/dev (bukan produksi).

1. **Siapkan proyek Supabase kosong baru** (region `ap-south-1` Mumbai), lalu buat 2 bucket Storage di menu **Storage**:
   - `inventory-catalog` (Public, batas 2 MB)
   - `inventory-return-proofs` (Private, batas 3 MB)
2. **Unduh file backup terenkripsi terbaru:** Buka **GitHub → Actions → Weekly Encrypted Database Backup** → pilih run hijau terbaru → unduh artifact `ebio-db-backup-...` lalu ekstrak file `.dump.enc` dan `.sha256`.
3. **Verifikasi keutuhan & dekripsi file backup** (di komputer yang memiliki `openssl` dan `pg_restore` / PostgreSQL client):
   ```bash
   sha256sum -c ebio-public-*.dump.enc.sha256
   openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 \
     -in ebio-public-YYYY-MM-DD_HHMMSSZ.dump.enc \
     -out ebio-restore.dump
   ```
   Masukkan `BACKUP_ENCRYPTION_PASSPHRASE` dari arsip BPH saat diminta.
4. **Pulihkan tabel & isi database (`pg_restore`)** menggunakan alamat koneksi **Direct (port `5432`)** proyek Supabase baru:
   ```bash
   pg_restore --clean --if-exists --no-owner --no-privileges \
     --dbname="postgresql://postgres:<PASSWORD>@db.<PROJECT_REF_BARU>.supabase.co:5432/postgres" \
     ebio-restore.dump
   ```
   Hapus file sementara `ebio-restore.dump` dari komputer setelah selesai.
5. **Pasang ulang kebijakan keamanan RLS & Storage (`db:rls`):** Arahkan `DIRECT_URL` / `DATABASE_URL` sementara ke proyek baru, lalu jalankan:
   ```bash
   npm run db:rls
   npm run db:verify
   ```
   Pastikan `db:verify` menampilkan 13 tabel dengan RLS aktif, 0 kebocoran `anon`, dan bucket Storage terdeteksi.
6. **Pulihkan foto katalog & Google OAuth:**
   - Unggah kembali salinan foto barang dari Google Drive E-BIO ke bucket `inventory-catalog` dengan nama file yang sama.
   - Aktifkan kembali provider **Google OAuth** dan **Redirect URLs** di **Supabase → Authentication**.
   - Perbarui `NEXT_PUBLIC_SUPABASE_URL`, kunci API, `DATABASE_URL`, dan `DIRECT_URL` di **Vercel → Environment Variables** lalu **Redeploy**.
7. **Verifikasi akhir:** Buka `/api/health` (`ok: true`), uji 1 shortlink lama, login ke `/admin`, dan cek daftar tiket serta katalog inventaris.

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
4. Masuk ke setiap topik di grup Telegram menggunakan akun **Admin Grup Telegram** dan kirim perintah `/id` (tetap berfungsi walau grup belum tersimpan atau baru di-upgrade ke supergroup). Bot akan membalas **Chat ID** (contoh `-1002345678901`) dan **Thread ID** (contoh `4`).
5. Salin angka tersebut ke kolom layanan terkait di `/admin/telegram`, centang **Aktifkan notifikasi Telegram**, klik **Kirim Pesan Uji**, lalu klik **Simpan Pengaturan Routing**.
6. _(Opsional — cek `/status` lewat pesan pribadi/DM bot)_: Minta pengurus mengirim `/id` langsung ke bot lewat DM untuk mendapatkan **ID Telegram pribadi**, lalu Admin Penuh menyimpannya di **Admin Panel → Pengaturan → Whitelist Admin** (kolom **ID Telegram**).

### 4.3 Transfer Kepemilikan Bot, Rotasi Token, & Pergantian Anggota Grup CP (`[TINDAKAN MANUSIA]`)

Lakukan seluruh langkah berikut **berurutan** setiap kali pergantian periode / pengurus CP:

1. **Prasyarat Wajib Sebelum Transfer di `@BotFather`:**
   - Akun Telegram penerima (pengurus inti periode baru) **wajib sudah mengaktifkan verifikasi dua langkah (2FA / Cloud Password) minimal 7 hari sebelumnya** (aturan keamanan resmi Telegram; jika belum 7 hari, tombol transfer akan ditolak).
   - Akun Telegram penerima **wajib pernah mengirim `/start`** (atau setidaknya 1 pesan) langsung ke bot Portal E-BIO agar muncul di daftar kandidat transfer `@BotFather`.
2. **Transfer Kepemilikan Bot:**
   - Pengurus lama membuka **`@BotFather`** → kirim `/mybots` → pilih bot Portal E-BIO → **Transfer Ownership** → **Choose Recipient** → masukkan username Telegram pengurus inti baru → konfirmasi dengan 2FA.
3. **Rotasi Token Bot (Disarankan Saat Pergantian Kabinet):**
   - Setelah kepemilikan berpindah, pengurus baru membuka `@BotFather` → `/mybots` → pilih bot → **API Token** → **Revoke current token** untuk mendapatkan token baru (memutus salinan token lama yang mungkin tersimpan di perangkat pengurus demisioner).
   - Salin token baru ke **Vercel → Settings → Environment Variables → `TELEGRAM_BOT_TOKEN`** → **Redeploy** → buka `/admin/telegram` lalu klik **Cek Koneksi Bot** dan **Pasang Webhook Otomatis**.
4. **Keluarkan Pengurus Lama dari Grup Telegram CP (WAJIB — Jangan Terlewat!):**
   - Menghapus email pengurus lama dari _Whitelist Admin_ **tidak otomatis** mencabut akses tombol `Ambil`/`Selesai` di Telegram, karena verifikasi tombol menggunakan keanggotaan grup CP secara _real-time_ (`getChatMember`). Selain itu, seluruh anggota grup Telegram CP dapat melihat semua tautan pelacakan bertoken di topik grup.
   - Buka **Info Grup CP → Anggota**, keluarkan segera seluruh akun Telegram pengurus yang sudah tidak bertugas / demisioner. Begitu dikeluarkan, akses perintah `/status`, `/id`, dan tombol `Ambil`/`Selesai` langsung terblokir seketika.
   - Jika ada tiket aktif yang bersifat sensitif, buka `/admin/tiket/[id]` sebagai **Admin Penuh** lalu tekan **Buat tautan lacak baru** untuk merotasi tokennya.

---

## 5. Panduan Ganti Domain di Tengah Kepengurusan (`[TINDAKAN MANUSIA]`)

Jika portal awalnya memakai alamat bawaan `portal-ebio-v2.vercel.app` lalu organisasi membeli atau mengganti domain resmi (misalnya `ebio.my.id`), **tidak perlu mengubah kode program**, namun seluruh 8 langkah di bawah wajib dilakukan tuntas agar tidak terjadi redirect loop, gagal login, atau tautan/QR rusak:

1. **Sambungkan Domain Utama & `www.` di Vercel:**
   - Buka **Vercel → Project Portal E-BIO → Settings → Domains** → klik **Add** → tambahkan **kedua** alamat: domain utama (`ebio.my.id`) dan versi `www.` (`www.ebio.my.id`).
   - Atur `ebio.my.id` sebagai domain kanonik utama dan pastikan `www.ebio.my.id` diarahkan (_Redirect 308_) otomatis ke `https://ebio.my.id`.
   - Ikuti catatan DNS (`A` record / `CNAME`) di penyedia domain (Niagahoster / DomaiNesia / Cloudflare / dll.), tunggu hingga status kedua domain di Vercel hijau (**Valid Configuration** & SSL aktif).
   - **Pertahankan domain lama (`portal-ebio-v2.vercel.app` atau domain periode sebelumnya) tetap aktif me-redirect** ke domain baru agar tautan di pesan WA lama, pesan Telegram lama, dan QR Code yang sudah tercetak tidak mati mendadak.
2. **Blokir Domain Lama di Pengaturan Shortener (Cegah Redirect Loop):**
   - Buka **Admin Panel → Pengaturan → tab Shortener & Retensi**, tambahkan nama domain lama (mis. `portal-ebio-v2.vercel.app`) ke daftar **Domain Tujuan Diblokir** lalu simpan. Ini mencegah pengguna membuat shortlink di domain baru yang mengarah kembali ke domain lama sehingga memicu lingkaran pengalihan (_redirect loop_).
3. **Perbarui `NEXT_PUBLIC_APP_URL` & Redeploy Tanpa Build Cache:**
   - Buka **Vercel → Settings → Environment Variables** → ubah `NEXT_PUBLIC_APP_URL` menjadi `https://ebio.my.id` _(tanpa garis miring `/` di akhir)_.
   - Buka tab **Deployments** → klik menu titik tiga pada deploy produksi terbaru → klik **Redeploy** dan **hapus centang _Use existing Build Cache_** agar seluruh halaman statis, shortlink, QR Code, dan metadata OG terbangun ulang bersih memakai domain baru.
4. **Tambahkan Domain Baru di Supabase Auth (Pertahankan Callback Cadangan Sementara):**
   - Buka **Supabase Dashboard → Authentication → URL Configuration**.
   - Ubah **Site URL** menjadi `https://ebio.my.id`.
   - Di **Redirect URLs**, tambahkan `https://ebio.my.id/auth/callback` dan `https://ebio.my.id/**` → klik **Save**. **Jangan langsung menghapus** URL callback domain lama selama masa transisi 1–2 minggu sebagai cadangan apabila perlu rollback cepat; hapus URL lama setelah domain baru terbukti stabil.
5. **Perbarui Google Auth Platform & Verifikasi Search Console (DNS TXT):**
   - Verifikasi kepemilikan domain baru di **Google Search Console** menggunakan metode **Domain Property (DNS TXT record)** lebih dulu (lebih tahan lama daripada file HTML satu halaman).
   - Buka **Google Cloud Console → Google Auth Platform → Branding** → perbarui **Application home page** (`https://ebio.my.id`), **Privacy policy link** (`https://ebio.my.id/privasi`), dan tambahkan `ebio.my.id` ke **Authorized domains** (pertahankan domain lama sementara sebagai cadangan hingga stabil) → **Save**.
6. **Hubungkan Ulang Webhook Telegram & Cek Antrean Lama:**
   - Login ke `https://ebio.my.id/admin/telegram` → klik **Pasang Webhook Otomatis** sekali saja agar callback tombol `Ambil`/`Selesai` masuk ke domain baru.
   - _(Catatan antrean Telegram)_: Pesan yang sudah masuk antrean `pending` di database _sebelum_ penggantian domain akan tetap membawa URL domain lama di isi pesannya. Pastikan domain lama masih aktif me-redirect ke domain baru agar tautan di pesan tersebut tetap bisa dibuka.
7. **Dampak Cookie, Login Ulang, & `localStorage` Pengunjung:**
   - Cookie sesi login terikat pada nama domain, sehingga seluruh pengurus harus **login ulang** di `https://ebio.my.id/admin`.
   - Data profil isi-otomatis peminta (`localStorage` nama/NRP/WA) juga terikat pada domain browser; pengunjung cukup mengisi ulang sekali di domain baru.
8. **Audit QR Code Tercetak:**
   - Seluruh QR Code shortlink yang sudah tercetak di poster, banner, atau tempelan sekretariat mengarah permanen ke domain lama yang tertulis di dalamnya. Selama domain lama masih aktif dan me-redirect ke domain baru, QR tersebut tetap jalan. Jika domain lama akan berhenti diperpanjang, **cetak ulang seluruh QR Code** dari `/admin/shortener` paling lambat 30 hari sebelum domain lama habis.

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

### 6.1 Pemantauan Uptime & Cron Gratis (`[TINDAKAN MANUSIA]`)

Agar pengurus langsung mendapat peringatan bila situs mati, database Supabase tertidur, atau cron harian berhenti bekerja (misalnya karena `CRON_SECRET` terhapus atau masih berisi teks contoh), pasang dua pemantau gratis berikut menggunakan **email resmi organisasi E-BIO**:

1. **Pemantau Uptime Situs (`/api/health`) — UptimeRobot Free / Better Stack Free:**
   - Buat akun gratis di [UptimeRobot](https://uptimerobot.com/) atau [Better Stack](https://betterstack.com/) memakai email resmi E-BIO.
   - Tambah monitor **HTTP(S)** baru ke alamat `https://<DOMAIN_PORTAL>/api/health` dengan interval **5 menit** (status sehat: `HTTP 200` + kata kunci `"connected"`).
   - Sambungkan kanal notifikasi ke **Email resmi E-BIO** dan **Telegram pengurus/grup admin** (gunakan integrasi Telegram/webhook bawaan UptimeRobot), lalu kirim 1 notifikasi uji untuk memastikan pesan masuk.
2. **Pemantau Cron Harian (_Dead-Man's Switch_) — Healthchecks.io Free:**
   - Buat akun gratis di [Healthchecks.io](https://healthchecks.io/) memakai email resmi E-BIO.
   - Buat **2 Check terpisah** dengan periode **1 hari (24 jam)** dan _grace time_ **2 jam**:
     - `Portal E-BIO — Cron Pengingat Inventaris (08:00 WIB)` → salin URL ping `https://hc-ping.com/<uuid-1>`.
     - `Portal E-BIO — Cron Retensi & Keep-Alive (09:00 WIB)` → salin URL ping `https://hc-ping.com/<uuid-2>`.
   - Tambahkan kedua URL tersebut di **Vercel → Settings → Environment Variables** sebagai:
     - `HEALTHCHECK_OVERDUE_PING_URL=https://hc-ping.com/<uuid-1>`
     - `HEALTHCHECK_RETENTION_PING_URL=https://hc-ping.com/<uuid-2>`
       lalu klik **Redeploy**.
   - Di Healthchecks.io, hubungkan integrasi **Telegram** + **Email E-BIO**. Jika salah satu cron gagal (`401`/`500`) atau tidak berjalan > 26 jam, Healthchecks.io otomatis mengirim peringatan sebelum Supabase mencapai batas tidur 7 hari.
3. **Aturan Rahasia Server (`CRON_SECRET` & `IP_HASH_SALT`):** Sistem secara otomatis menolak `CRON_SECRET` dan `IP_HASH_SALT` yang kosong, kurang dari 16 karakter, atau masih berisi teks placeholder contoh (`.env.example`). Selalu buat nilainya dengan `openssl rand -hex 32` sebelum menyimpannya di Vercel.

### Pengurus baru tidak bisa login ke Admin Panel

- **Muncul halaman "Akun belum terdaftar sebagai pengurus":** Email Google yang dipilih belum ditambahkan di **Admin Panel → Pengaturan → Whitelist Admin**, atau status akunnya masih _Nonaktif_. Pastikan ejaan email persis sama.
- **Muncul peringatan Google "Access blocked / App has not completed verification":** Buka **Google Cloud Console → Google Auth Platform → Audience** dan pastikan statusnya **In production** (bukan _Testing_).
- **Setelah pilih akun Google malah kembali ke halaman login:** Pastikan URL domain aktif sudah terdaftar di **Supabase → Authentication → URL Configuration → Redirect URLs** (`https://<domain>/auth/callback`).

### Pemulihan Darurat Jika Terkunci Keluar (0 Admin Aktif)

Sistem sudah dilengkapi kunci database untuk mencegah 2 admin terakhir saling menonaktifkan secara bersamaan. Namun apabila dalam keadaan darurat tidak ada satu pun akun **Admin Penuh** yang bisa masuk (misalnya pemilik email terakhir lupa akses Google-nya):

1. Login ke **Supabase Dashboard** menggunakan akun organisasi E-BIO (lihat Bagian 2).
2. Buka menu **Table Editor → tabel `admins`** (di skema `public`).
3. Klik **Insert row** (atau klik baris email pengurus yang sudah ada untuk mengeditnya):
   - `email`: isi email Google pengurus inti yang aktif (huruf kecil semua, tanpa spasi).
   - `name`: nama pengurus.
   - `role`: pilih **`admin`** (bukan `operator`).
   - `active`: centang **`true`**.
4. Klik **Save**. Tunggu maksimal 30 detik (atau langsung coba login di `/admin`), akun tersebut langsung dapat masuk sebagai **Admin Penuh** untuk merapikan kembali daftar Whitelist Admin.

### Notifikasi Telegram tidak masuk ke grup CP

1. Tenang — **semua tiket tetap tersimpan aman di Admin Panel** (`/admin/tiket`) dan tombol WhatsApp tetap bekerja.
2. Buka `/admin/telegram`:
   - Pastikan saklar **Aktifkan notifikasi Telegram** untuk layanan tersebut dalam posisi menyala.
   - Klik **Cek Koneksi Bot** (pastikan token & webhook hijau). Jika webhook merah/kosong, klik **Pasang Webhook Otomatis**.
   - Pastikan bot belum terkeluarkan dari grup CP dan masih berstatus **Admin Grup**.
   - Jika grup baru saja di-upgrade ke Supergroup/Topics, minta **Admin Grup Telegram** mengirim ulang `/id` di tiap topik dan perbarui angka Chat ID / Thread ID yang berubah.
   - Untuk mengirim ulang pesan yang sempat gagal, klik **Proses Antrean Sekarang** (sistem juga otomatis mencoba ulang setiap pagi lewat cron harian).

### Tombol Simpan di Pengaturan tidak aktif atau gagal

- Cek badge peran di pojok kanan atas Admin Panel: hanya peran **Admin Penuh** yang boleh menyimpan pengaturan portal (peran **Operator / CP** hanya bisa melihat).
- Jika muncul pesan merah di samping tombol simpan, baca petunjuknya (biasanya format nomor WhatsApp CP kurang dari 8 digit atau ada kolom wajib yang kosong).

### Membersihkan data uji coba sebelum rilis periode baru

- **Pembersihan data transaksi uji sekaligus (aman, default dry-run):**
  1. Cek terlebih dahulu jumlah data uji yang akan dihapus (tidak mengubah apa pun):
     ```bash
     npm run db:clean-test-data
     ```
     Output menampilkan target `host:port/nama_db` **dan `Project ref`** (tanpa username lengkap maupun kata sandi), jumlah baris pada 7 tabel transaksi (`tickets`, `loans`, `loan_items`, `ticket_events`, `telegram_notifications`, `link_clicks`, `rate_limits`), jumlah objek di bucket Storage privat `inventory-proofs`, counter yang akan direset (`ticket_counters`), dan data yang dipertahankan.
  2. Eksekusi penghapusan **hanya** dengan mencantumkan `--write`, `--confirm-host=<host>`, **dan** `--confirm-ref=<ref>` yang keduanya persis cocok dengan `DATABASE_URL`:
     ```bash
     npm run db:clean-test-data -- --write --confirm-host=<host-database> --confirm-ref=<project-ref>
     ```
     > **Peringatan penting:** host pooler Supabase (`*.pooler.supabase.com`) dipakai bersama oleh banyak proyek di region yang sama, sehingga **`project ref` adalah pembeda sebenarnya** antara proyek dev dan Production. Bila `project ref` tidak dapat dideteksi dari `DATABASE_URL`, mode `--write` otomatis ditolak.
     > Skrip akan menghapus 7 tabel transaksi tersebut dalam satu transaksi, mereset `ticket_counters` ke `0`, mengosongkan objek di bucket `inventory-proofs`, mencetak ringkasan **Sebelum vs Sesudah**, lalu menjalankan `npm run db:verify` secara otomatis.
  3. **Yang tetap utuh (tidak dihapus):** `inventory_items` (seluruh katalog termasuk barang nonaktif seperti `Tripod`), `settings` (termasuk `telegram_routing` dan data seed), `admins`, serta `links` & `link_daily_stats`.
- Barang contoh bertanda `(Sampel)` di katalog inventaris dapat langsung dihapus atau diedit dari **Admin Panel → Inventaris → Katalog Barang** (cukup klik tombol hapus/edit pada barang tersebut).
- Tautan pendek uji coba dapat dihapus langsung dari **Admin Panel → Shortener**.

---

## 7. Sebelum Rilis Resmi (Checklist Go-Live)

Wajib selesaikan seluruh daftar ini sebelum membuka portal produksi untuk anggota/panitia E-BIO PENS:

- [ ] **Hapus seluruh data uji & reset counter:** Jalankan `npm run db:clean-test-data` (dry-run) untuk meninjau target `host:port/nama_db`, `project ref`, dan jumlah baris, lalu eksekusi `npm run db:clean-test-data -- --write --confirm-host=<host> --confirm-ref=<ref>` untuk membersihkan 7 tabel transaksi uji (`tickets`, `loans`, `loan_items`, `ticket_events`, `telegram_notifications`, `link_clicks`, `rate_limits`), mengosongkan foto bukti uji di bucket `inventory-proofs`, mereset `ticket_counters` ke `0`, serta menjalankan `db:verify` otomatis. Hapus tautan pendek uji lewat **Admin Panel → Shortener**.
- [ ] **Hapus barang sampel inventaris:** Hapus barang contoh bertanda `(Sampel)` di `/admin/inventaris` dan masukkan katalog barang asli beserta stok dan foto hasil _stock opname_.
- [ ] **Cek Whitelist Admin:** Periksa `/admin/pengaturan` → tab **Whitelist Admin**; pastikan hanya email pengurus aktif yang terdaftar, peran `Admin Penuh` vs `Operator / CP` tepat, dan akun uji sudah dihapus.
- [ ] **Terapkan skema, RLS, seed, & verifikasi di produksi secara berurutan:** Jalankan tepat sesuai urutan `npm run db:migrate` → `npm run db:rls` → `npm run db:seed` → `npm run db:verify` terhadap database produksi kosong (pastikan 13 tabel RLS aktif, trigger `guard_ticket_public_token_change` terpasang, 0 kebocoran `anon`, dan 2 bucket Storage sesuai). Jika tabel `public.tickets` masih berisi data uji dari versi pra-`public_token`, `db:migrate` akan berhenti otomatis: **wajib buat pencadangan (`pg_dump` / backup) terlebih dahulu bila ada keraguan**, dan hanya jalankan `TRUNCATE public.tickets CASCADE;` untuk data uji coba (jangan pernah pada data produksi nyata).
- [ ] **Pasang backup berkala & pemantau uptime:** Siapkan jadwal backup/ekspor rutin yang **sudah pernah diuji pemulihannya** di proyek kosong, serta pasang pemantau gratis (mis. UptimeRobot / Cron-job.org) ke `GET /api/health` dengan notifikasi ke Telegram pengurus.
- [ ] **Tinjau dry-run lalu matikan Mode Laporan Saja:** Buka `/admin/pengaturan` → tab **Shortener & Retensi**, jalankan dan baca hasil **Simulasi Dry-Run Retensi** terlebih dahulu. Setelah angka dan daftar arsip _Tahan Data_ dipastikan aman, matikan saklar **Mode Laporan Saja (Dry-Run Only)** (dan pastikan `RETENTION_DRY_RUN_ONLY` di Vercel tidak disetel `true`).

### 7.0 Checklist Konfigurasi Vercel Production, OAuth, Webhook & Diagnosis Cepat

#### A. Daftar Environment Variables di Vercel Production (Nama Saja — Tanpa Nilai)

- **Wajib — `NEXT_PUBLIC_*` (tertanam saat `next build`; setiap perubahan WAJIB Redeploy tanpa Build Cache):**
  - `NEXT_PUBLIC_APP_URL` — URL kanonik produksi (`https://<domain-prod>` tanpa `/` di akhir); satu-satunya penentu domain pada tautan lacak, shortlink/QR, WA, Telegram, webhook, dan metadata OG.
  - `NEXT_PUBLIC_SUPABASE_URL` — URL proyek Supabase target.
  - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — Publishable (`anon`) key Supabase target.
- **Wajib — Server-Only (JANGAN pernah diberi awalan `NEXT_PUBLIC_`):**
  - `DATABASE_URL` — URI PostgreSQL Supabase **Transaction Pooler (port `6543`, `?pgbouncer=true`)**.
  - `SUPABASE_SERVICE_ROLE_KEY` — Kunci `service_role` untuk Storage (`inventory-proofs` & `inventory-catalog`).
  - `IP_HASH_SALT` — String acak min. 16 karakter (disarankan `openssl rand -hex 32`), bukan placeholder.
  - `CRON_SECRET` — String acak min. 16 karakter (disarankan `openssl rand -hex 32`), bukan placeholder.
- **Wajib hanya bila Bot Telegram diaktifkan — Server-Only:**
  - `TELEGRAM_BOT_TOKEN` — Token dari `@BotFather`.
  - `TELEGRAM_WEBHOOK_SECRET` — Token rahasia acak (karakter `[A-Za-z0-9_-]`, disarankan 32+ karakter) untuk header `X-Telegram-Bot-Api-Secret-Token`.
- **Opsional — Server-Only (boleh kosong):**
  - `RETENTION_DRY_RUN_ONLY` _(setel `true` untuk mengunci keras mode dry-run, disarankan selama uji dengan DB dev)_
  - `HEALTHCHECK_RETENTION_PING_URL`, `HEALTHCHECK_OVERDUE_PING_URL`
  - `TELEGRAM_GROUP_PACE_PER_MINUTE` _(bawaan `18`)_
  - `GLOBAL_TICKETS_PER_HOUR_LIMIT` _(`120`)_, `GLOBAL_UPLOADS_PER_HOUR_LIMIT` _(`60`)_, `GLOBAL_SHORTENER_PER_HOUR_LIMIT` _(`120`)_
- **Tidak perlu di Vercel runtime (khusus CLI lokal / dashboard Supabase):** `DIRECT_URL` (khusus `db:migrate`/`db:rls`/`db:seed`/`db:verify`), `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `SEED_INITIAL_ADMIN_EMAIL`, `SEED_INITIAL_ADMIN_NAME`.

#### B. Supabase Auth URL Configuration (Production)

Di **Supabase Dashboard → Authentication → URL Configuration**:

- **Site URL:** `https://<DOMAIN_PRODUCTION>` _(persis sama dengan `NEXT_PUBLIC_APP_URL`, tanpa `/` di akhir)_.
- **Redirect URLs:** wajib cantumkan `https://<DOMAIN_PRODUCTION>/auth/callback` _(opsional tambahkan `https://<DOMAIN_PRODUCTION>/**`)_.

#### C. Syarat Bot & Pemasangan Webhook Telegram di Production

- **Syarat bot:** jadikan bot **Admin Grup** pada grup CP bertopik (**Topics** aktif); **Privacy Mode** bawaan (`Enabled`) sudah cukup karena bot hanya memproses perintah `/` (`/id`, `/status`, `/bantuan`) dan klik tombol inline (`allowed_updates: ["message", "callback_query"]`); pastikan `TELEGRAM_BOT_TOKEN` & `TELEGRAM_WEBHOOK_SECRET` sudah terpasang lalu Redeploy.
- **Langkah:** Login sebagai **Admin Penuh** ke `https://<DOMAIN_PRODUCTION>/admin/telegram` → klik **Cek Koneksi Bot** → klik **Pasang Webhook Otomatis** (mendaftarkan `https://<DOMAIN_PRODUCTION>/api/telegram/webhook`) → kirim `/id` di tiap topik grup sebagai Admin Grup Telegram → simpan routing & klik **Kirim Pesan Uji**.

#### D. Diagnosis Cepat Bila Variabel Production Kosong / Placeholder

| Variabel Kosong / Placeholder                                       | Fitur yang Gagal & Gejala Terlihat                                                                                                                                                                               |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_APP_URL`                                               | **`next build` gagal** (`getAppUrl()` melempar error di Production). Bila nilainya masih domain lama sebelum Redeploy, seluruh shortlink/QR, link lacak WA/Telegram, dan target webhook mengarah ke domain lama. |
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Login Google di `/admin/login` gagal (_"Konfigurasi Supabase Auth belum lengkap"_), `/admin/*` menolak sesi, dan seluruh akses Storage gagal.                                                                    |
| `DATABASE_URL`                                                      | `GET /api/health` → `503 {"database":"unreachable"}`; `/lacak/*` → HTML statis `503`; form, shortener, dan `/admin` gagal koneksi DB.                                                                            |
| `SUPABASE_SERVICE_ROLE_KEY`                                         | Unggah foto bukti/katalog, buka foto bukti (`GET .../proof`), dan hapus foto di cron retensi gagal (`500`); fitur non-Storage tetap jalan.                                                                       |
| `IP_HASH_SALT`                                                      | Pengajuan tiket, pinjaman/pengembalian, shortener, dan rate limit `/lacak` gagal **HTTP `503` `SERVER_CONFIG_ERROR`** generik (penyebab detail tercatat di Vercel Function Logs); `/api/health` tetap `200`.     |
| `CRON_SECRET`                                                       | Semua `/api/cron/*` mengembalikan **HTTP `503` `SERVER_CONFIG_ERROR`** (detail di Vercel Logs); jadwal harian tidak berjalan.                                                                                    |
| `TELEGRAM_BOT_TOKEN`                                                | Web tetap normal; notifikasi Telegram tidak terkirim; aksi di `/admin/telegram` mengembalikan `400`.                                                                                                             |
| `TELEGRAM_WEBHOOK_SECRET`                                           | **Pasang Webhook Otomatis** ditolak (`400`); semua panggilan masuk `POST /api/telegram/webhook` dibalas **`401 Unauthorized webhook`** sehingga tombol `Ambil`/`Selesai` dan `/id`/`/status` tidak merespons.    |

### 7.1 Panduan Uji Vercel Preview (Menggunakan Proyek Supabase Dev)

Sebelum menggabungkan perbaikan ke produksi, jalankan uji langsung pada URL **Vercel Preview** (dari branch `fix/audit-fase2`) dengan memastikan seluruh **Preview Environment Variables** di Vercel menunjuk **khusus ke proyek Supabase Dev** (bukan produksi) dan bot Telegram dev (atau kosong).

#### Daftar Variabel Lingkungan di Vercel Preview (Nama Saja — Tanpa Nilai)

Di **Vercel → Project → Settings → Environment Variables**, pastikan lingkup **Preview** memiliki variabel berikut (semua menunjuk ke proyek **Supabase Dev**):

- **Wajib diisi pada Preview:**
  - `DATABASE_URL`
  - `DIRECT_URL`
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
  - `SUPABASE_SERVICE_ROLE_KEY`
  - `IP_HASH_SALT` _(string acak min. 32 karakter khusus Preview/Dev)_
  - `CRON_SECRET` _(string acak min. 32 karakter khusus Preview/Dev)_
- **Otomatis / Opsional pada Preview:**
  - `NEXT_PUBLIC_APP_URL` — **opsional di Preview**: saat `VERCEL_ENV=preview` dan variabel ini dikosongkan, `src/lib/app-url.ts` otomatis memakai fallback **`https://${VERCEL_URL}`** sehingga build Preview tidak pernah gagal pada URL branch dinamis. Sebaliknya, pada lingkungan **Production**, `NEXT_PUBLIC_APP_URL` **tetap wajib diisi** (build Production gagal bila kosong), dan pada lingkungan **Development/Test** lokal fallback-nya adalah `http://localhost:3000`.
  - `RETENTION_DRY_RUN_ONLY` _(opsional; disarankan `true` di Preview agar cron/uji tidak menghapus data uji)_
  - `TELEGRAM_BOT_TOKEN` & `TELEGRAM_WEBHOOK_SECRET` _(opsional; kosongkan di Preview atau gunakan bot dev terpisah — jangan pernah isi token bot produksi)_
  - `HEALTHCHECK_RETENTION_PING_URL` & `HEALTHCHECK_OVERDUE_PING_URL` _(opsional; kosongkan di Preview)_

#### Membuat Protection Bypass for Automation (Untuk Uji Header `curl` di Preview)

Deployment Vercel Preview secara bawaan dilindungi oleh **Vercel Deployment Protection**, sehingga permintaan `curl` tanpa autentikasi akan dibalas halaman login Vercel (`401`/`403`) sebelum menyentuh aplikasi. Agar uji header di bawah bisa menembus proteksi Preview **tanpa mematikan Deployment Protection secara global**:

1. Buka **Vercel Dashboard → Project `portal-ebio-v2` → Settings → Deployment Protection**.
2. Gulir ke bagian **Protection Bypass for Automation**, lalu klik **Add Secret** (atau salin secret yang sudah ada).
3. Simpan secret 32 karakter tersebut sementara di variabel shell terminal uji (atau pengelola kata sandi organisasi) — **jangan pernah** menuliskannya ke repo Git maupun log publik.
4. Sertakan header `-H "x-vercel-protection-bypass: $PREVIEW_BYPASS"` pada seluruh perintah `curl` uji Preview di bawah ini. _(Setelah selesai uji, secret dapat dihapus atau dirotasi ulang dari menu yang sama. Jangan gunakan bypass ini untuk mendaftarkan webhook Telegram ke Preview — pengujian Telegram tetap memakai tunnel lokal pada §7.2.)_

#### Membuka Preview Branch untuk Uji Terbatas Pengguna

Jika beberapa pengurus/penguji perlu mencoba portal langsung dari HP/laptop mereka memakai URL Preview branch (tanpa akun Vercel dan **tidak perlu membuat proyek staging terpisah atau menambah variabel environment baru**):

1. **Pastikan database Supabase dev sudah siap:** Jalankan `npm run db:migrate`, `npm run db:rls`, dan `npm run db:verify` terhadap proyek **Supabase dev** sebelum tautan dibagikan (agar skema, trigger penjaga `public_token`, dan kebijakan RLS terbaru aktif).
2. **Ganti nomor WhatsApp CP dengan nomor uji:** Masuk sebagai Admin Penuh di `<PREVIEW_URL>/admin/pengaturan` (database dev), lalu ubah seluruh **Nomor WhatsApp CP** ke nomor uji sebelum membagikan tautan agar klik tombol WhatsApp dari penguji tidak masuk ke nomor CP asli.
3. **Buka akses sementara lalu kunci kembali:** Di **Vercel Dashboard → Project `portal-ebio-v2` → Settings → Deployment Protection**, matikan sementara **Vercel Authentication** selama sesi uji terbatas berlangsung, lalu bagikan tautan Preview ke penguji. **Segera nyalakan kembali Vercel Authentication** begitu sesi uji selesai.
4. **Jangan melakukan `git push` ke branch selama sesi uji berlangsung** agar Vercel tidak memicu redeploy yang memutus sesi penguji atau mengubah versi yang sedang diuji.

#### Langkah Uji Header, 404, dan Rate Limit di Preview

Ganti `<PREVIEW_URL>` dengan URL deploy Preview Anda (dari dasbor Vercel branch `fix/audit-fase2`; **jangan pernah** menuliskan URL Preview maupun skrip uji lokal seperti `preview-test-7-1.mjs` ke repo Git) dan setel `PREVIEW_BYPASS` dari langkah **Protection Bypass for Automation** di atas sehingga **Deployment Protection tidak perlu dimatikan**:

1. **Siapkan 1 tiket uji di Preview:** Ajukan 1 Permintaan Surat di `<PREVIEW_URL>/sop/surat`, lalu catat kode pendek (mis. `SRT-0001`) dan kode lacak lengkap bertoken (mis. `SRT-0001-k7m2x9q4`).
2. **Verifikasi header halaman lacak sah (`200`) & ketiadaan `x-powered-by`:**
   ```bash
   export PREVIEW_BYPASS="<SECRET_BYPASS_VERCEL>"
   curl -i -s -H "x-vercel-protection-bypass: $PREVIEW_BYPASS" "<PREVIEW_URL>/lacak/SRT-0001-<TOKEN_ASLI>" | head -n 30
   ```
   Pastikan:
   - Status **`HTTP/2 200`**.
   - Header mengandung **`cache-control: no-store, private`**, **`referrer-policy: no-referrer`**, dan **`x-robots-tag: noindex, nofollow`**.
   - **Tidak ada header `x-powered-by`** (cek juga pada beranda & `/api/health`: `curl -sI -H "x-vercel-protection-bypass: $PREVIEW_BYPASS" "<PREVIEW_URL>/api/health" | grep -i x-powered-by` harus kosong).
   - Di HTML, `<title>` generik (`Lacak Status Tiket | Portal E-BIO PENS`) dan tidak memuat nama/NRP/nomor WA peminta.
3. **Verifikasi `404` HTML statis murni & keseragaman body (termasuk `<script>`, unicode, path panjang, & panjang string sama):**
   ```bash
   curl -i -s -H "x-vercel-protection-bypass: $PREVIEW_BYPASS" "<PREVIEW_URL>/lacak/SRT-0001" | head -n 25
   curl -s -H "x-vercel-protection-bypass: $PREVIEW_BYPASS" -o /tmp/r1.html -w "status=%{http_code} size=%{size_download}\n" "<PREVIEW_URL>/lacak/SRT-0001-abcdefgh"
   curl -s -H "x-vercel-protection-bypass: $PREVIEW_BYPASS" -o /tmp/r2.html -w "status=%{http_code} size=%{size_download}\n" "<PREVIEW_URL>/lacak/SRT-9999-abcdefgh"
   curl -s -H "x-vercel-protection-bypass: $PREVIEW_BYPASS" -o /tmp/r3.html -w "status=%{http_code} size=%{size_download}\n" "<PREVIEW_URL>/lacak/%3Cscript%3Ealert(1)%3C%2Fscript%3E"
   curl -s -H "x-vercel-protection-bypass: $PREVIEW_BYPASS" -o /tmp/r4.html -w "status=%{http_code} size=%{size_download}\n" "<PREVIEW_URL>/lacak/$(python3 -c 'print("a"*2000)')"
   sha256sum /tmp/r1.html /tmp/r2.html /tmp/r3.html /tmp/r4.html
   ```
   Pastikan seluruhnya mengembalikan **`status=404`** (bukan `200`), membawa header `no-store` / `no-referrer` / `noindex`, **tidak ada header `x-powered-by`**, tidak memantulkan input apa pun, dan **nilai `sha256sum` keempat berkas 100% identik** (termasuk perbandingan tiket ada + token salah vs tiket tidak ada + token salah berpanjang string sama).
4. **Verifikasi rate limit `/lacak` tidak bisa di-bypass dengan memalsukan `X-Forwarded-For`:**
   Kirim 31 permintaan tebakan salah dari laptop/koneksi yang sama sambil mengganti-ganti nilai `X-Forwarded-For`:
   ```bash
   for i in $(seq 1 31); do
     code=$(curl -s -o /dev/null -w "%{http_code}" -H "x-vercel-protection-bypass: $PREVIEW_BYPASS" -H "X-Forwarded-For: 203.0.113.$i" "<PREVIEW_URL>/lacak/SRT-0001-abcdefgh")
     echo "req #$i (fake XFF 203.0.113.$i) -> HTTP $code"
   done
   ```
   Pastikan permintaan `#1`–`#30` (atau lebih cepat jika sudah ada percobaan gagal sebelumnya dalam 5 menit) mengembalikan `404`, dan **permintaan ke-31 mengembalikan `429`** (membuktikan Vercel menggunakan IP asli dari `x-vercel-forwarded-for`, bukan `X-Forwarded-For` palsu klien). Periksa juga isi respons `429` menampilkan pesan ramah beserta lama tunggu dan header `retry-after`.
5. **Verifikasi `x-vercel-forwarded-for` ditimpa oleh Edge Vercel (tidak bisa dipalsukan klien):**
   Saat laptop masih dalam jendela `429` dari langkah 4, kirim permintaan dengan header `x-vercel-forwarded-for` palsu:
   ```bash
   curl -i -s -H "x-vercel-protection-bypass: $PREVIEW_BYPASS" -H "x-vercel-forwarded-for: 198.51.100.77" "<PREVIEW_URL>/lacak/SRT-0001-abcdefgh" | head -n 25
   ```
   Respons **wajib tetap `429`** (membuktikan Vercel Edge menimpa `x-vercel-forwarded-for` kiriman klien dengan IP koneksi asli).
6. **Verifikasi isolasi per IP dari dua jaringan berbeda (laptop terkunci, HP seluler tidak):**
   Saat laptop (Wi-Fi/ISP #1) masih menerima **`429`** pada `/lacak/...`:
   - Buka `<PREVIEW_URL>/lacak/SRT-0001-<TOKEN_ASLI>` (atau uji lewat terminal/browser dengan secret bypass) dari **HP yang memakai data seluler (matikan Wi-Fi)** agar berasal dari IP publik berbeda.
   - Pastikan HP seluler tetap mendapatkan **HTTP `200`** untuk kode lacak sah (dan `404`, bukan `429`, bila mencoba 1 tebakan salah), sedangkan laptop pada saat yang sama tetap menerima **`429`** hingga jendela 5 menit berakhir.
7. **Verifikasi batas `POST /api/tickets/surat` dengan `X-Forwarded-For` palsu (`10` permintaan / 10 menit per IP):**
   Kirim 11 permintaan berulang sambil memutar `X-Forwarded-For` palsu (memakai payload `{}` agar permintaan `#1`–`#10` berhenti di validasi `400` tanpa membuat tiket sampah di DB Dev, sementara batas IP tetap terhitung sebelum validasi):
   ```bash
   for i in $(seq 1 11); do
     code=$(curl -s -o /dev/null -w "%{http_code}" -X POST \
       -H "Content-Type: application/json" \
       -H "x-vercel-protection-bypass: $PREVIEW_BYPASS" \
       -H "X-Forwarded-For: 198.51.100.$i" \
       -d '{}' \
       "<PREVIEW_URL>/api/tickets/surat")
     echo "POST surat #$i (fake XFF 198.51.100.$i) -> HTTP $code"
   done
   ```
   Pastikan permintaan `#1`–`#10` (atau lebih cepat jika sudah ada kiriman surat sebelumnya dalam 10 menit) mengembalikan **`400`**, dan **permintaan ke-11 mengembalikan `429`** beserta header `retry-after` dan tanpa header `x-powered-by`.

### 7.2 Panduan Uji Bot Telegram Dev (Tunnel Lokal & 9 Skenario Langsung)

> **Aturan keamanan uji:** Gunakan **bot Telegram dev** (`@BotFather` terpisah), **grup uji terpisah**, dan **proyek Supabase Dev** di `.env.local`. **Jangan pernah** mendaftarkan webhook dari lingkungan lokal ke bot produksi atau grup CP asli.

#### Mengapa Menggunakan Tunnel Lokal (Catatan Proteksi Preview Vercel)

Secara bawaan, deployment **Vercel Preview** mengaktifkan **Vercel Authentication / Deployment Protection** sehingga setiap request tanpa cookie sesi Vercel dibalas `401`/`403` (halaman login Vercel). Server Telegram (`api.telegram.org`) tidak dapat melewati proteksi login tersebut saat mengirim `POST /api/telegram/webhook`, sehingga webhook ke URL Preview akan selalu gagal terkirim (_pending update error_). Oleh karena itu, pengujian webhook bot dev secara langsung dilakukan melalui **Cloudflare Tunnel (`cloudflared`)** ke server lokal, dan webhook **tidak boleh** didaftarkan ke URL Preview yang terproteksi.

#### Menjalankan Tunnel Lokal (`cloudflared`) di Windows

1. Pastikan `.env.local` mengarah ke **Supabase Dev** dan berisi `TELEGRAM_BOT_TOKEN` (bot dev) serta `TELEGRAM_WEBHOOK_SECRET` (acak min. 32 karakter).
2. **Catatan Windows (penting):** Jika sebelumnya server `npm run start` atau `cloudflared` masih berjalan, tekan **`Ctrl+C`** pada kedua jendela PowerShell sebelum mengedit kode atau menjalankan `npm run build` agar folder `.next` tidak terkunci (`EBUSY`/`EPERM`).
3. **PowerShell #1 — Jalankan Cloudflare Quick Tunnel:**
   ```powershell
   cloudflared tunnel --url http://localhost:3000
   ```
   Salin alamat HTTPS sementara yang muncul (mis. `https://xxxx-yyyy.trycloudflare.com`), lalu tempel ke `NEXT_PUBLIC_APP_URL` di `.env.local` (dan daftarkan `https://xxxx-yyyy.trycloudflare.com/auth/callback` di Supabase Dev → Authentication → Redirect URLs bila login lewat URL tunnel).
4. **PowerShell #2 — Bangun & Jalankan Server Produksi Lokal:**
   ```powershell
   npm run build
   npm run start
   ```
5. Buka `<URL_TUNNEL>/admin/telegram` sebagai **Admin Penuh**, klik **Cek Koneksi Bot**, lalu klik **Pasang Webhook Otomatis** sekali saja (khusus untuk bot dev). Setelah seluruh skenario selesai, matikan kedua jendela dengan `Ctrl+C` dan kembalikan `NEXT_PUBLIC_APP_URL=http://localhost:3000`.

#### 9 Skenario Uji Telegram Langsung (`[TINDAKAN MANUSIA]`)

|  No   | Skenario                                    | Langkah Uji                                                                                                                                                                                                                                                                     | Hasil Wajib                                                                                                                                                                                                                                                                                                                                 |
| :---: | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1** | **Tiket baru ke topik benar**               | Aktifkan routing Surat/Desain/Konsul ke topik masing-masing di grup uji → ajukan 1 tiket Surat di `<URL_TUNNEL>/sop/surat`.                                                                                                                                                     | Pesan masuk tepat ke grup & topik (`message_thread_id`) yang dipilih, menampilkan kode `SRT-...`, tombol `Ambil`/`Selesai`, serta tautan lacak bertoken tanpa pratinjau link.                                                                                                                                                               |
| **2** | **Tombol `Ambil` & `Selesai`**              | Sebagai anggota aktif grup uji, tekan tombol **Ambil** lalu **Selesai** pada pesan tiket di atas.                                                                                                                                                                               | Status berubah `Baru → Diproses → Selesai`; pesan Telegram otomatis ter-edit menampilkan nama CP; halaman `/lacak/[KODE]-[TOKEN]` menampilkan progres terbaru; tombol aksi hilang setelah `Selesai`.                                                                                                                                        |
| **3** | **Pesan panjang berisi `< > &`**            | Ajukan **Request Desain** dengan teks brief ±6.000 karakter yang memuat `<script>alert(1)</script> & <b>uji</b>`.                                                                                                                                                               | Pengajuan & pengiriman Telegram tetap sukses (`<= 4.096` karakter); teks terpotong rapi tanpa memutus tag HTML atau entitas (`&amp;`, `&lt;`); tombol inline tetap valid dan dapat ditekan.                                                                                                                                                 |
| **4** | **`INV-*` tanpa tombol & alert pesan lama** | Ajukan 1 peminjaman inventaris (`INV-*`). Ulangi juga saat `requireApproval` aktif. Bila ada pesan `INV-*` versi lama yang masih bertombol `Ambil`/`Selesai`, tekan tombolnya.                                                                                                  | Pesan `INV-*` baru tidak memiliki tombol `Ambil`/`Selesai` (hanya tombol tautan ke `/admin/inventaris` & halaman lacak; saat `requireApproval` aktif langsung mengarah ke tab persetujuan). Menekan tombol pada pesan `INV-*` lama memunculkan pop-up alert singkat yang mengarahkan ke **Admin → Inventaris** tanpa mengubah status di DB. |
| **5** | **`/status` dari DM non-admin (seragam)**   | Dari akun Telegram pribadi yang **tidak** terdaftar `telegram_user_id`-nya di tabel `admins`, kirim `/status <KODE-TOKEN-ASLI>`, `/status SRT-9999-abcdefgh`, dan `/id` lewat DM bot.                                                                                           | Ketiganya menerima pesan penolakan yang **100% identik** tanpa membocorkan apakah kode tiket ada atau tidak, dan tanpa menampilkan Chat ID.                                                                                                                                                                                                 |
| **6** | **`/status` & `/id` di grup CP resmi**      | Di dalam topik grup uji resmi (sebagai anggota aktif), kirim `/status <KODE-TOKEN-ASLI>` dan `/id`. Ulangi lewat DM dari akun admin aktif yang `telegram_user_id`-nya sudah terdaftar di `public.admins`.                                                                       | `/status` membalas ringkasan status tiket & tautan lacak tanpa PII (tanpa nama/NRP/nomor WA); `/id` membalas Chat ID grup dan Thread ID topik.                                                                                                                                                                                              |
| **7** | **Pengingat `overdue` terpecah**            | Siapkan minimal 9 pinjaman uji berstatus `borrowed` dengan `due_date < hari ini WIB` di database dev, lalu panggil `POST <URL_TUNNEL>/api/cron/inventory-overdue` dengan header `Authorization: Bearer <CRON_SECRET>`.                                                          | Bot mengirim pengingat yang otomatis terpecah menjadi beberapa pesan (maks. 8 pinjaman per pesan), seluruhnya terkirim sukses tanpa error `message is too long`.                                                                                                                                                                            |
| **8** | **Simulasi outage lalu pulih**              | Sementara ganti `TELEGRAM_BOT_TOKEN` dev ke token salah (atau blokir jaringan ke Telegram), restart server, ajukan 1 tiket uji. Pulihkan token asli, restart server, tunggu melewati `next_retry_at` (atau mundurkan `next_retry_at` di DB dev), lalu ajukan 1 tiket uji kedua. | Saat outage, pengajuan web tetap sukses (`201`) dan antrean berstatus `pending`. Setelah pulih dan tiket kedua diajukan, notifikasi tiket pertama ikut terkirim otomatis lewat retry oportunistik `after()` tanpa memperlambat respons tiket kedua dan tanpa pesan ganda.                                                                   |
| **9** | **Retry pada baris `sent` ditolak**         | Pada `/admin/telegram`, pastikan baris yang sudah `sent` tidak memiliki tombol kirim ulang; jika diuji langsung ke `POST /api/admin/telegram/action` dengan `{"action":"retry_single","notificationId":<id_sent>}` menggunakan sesi admin.                                      | Server menolak dengan HTTP `409` dan pesan Telegram **tidak** dikirim ulang.                                                                                                                                                                                                                                                                |

---

## 8. Checklist Serah Terima Kepengurusan Baru

Gunakan daftar ini saat rapat serah terima jabatan (Sertijab) kabinet baru:

- [ ] Akses email resmi organisasi E-BIO sudah diserahkan dan verifikasi 2 langkah (2FA) diperbarui ke pengurus inti baru.
- [ ] Akun **Vercel**, **Supabase**, **GitHub**, **Google Cloud Console**, dan **Registrar Domain** bisa dibuka oleh pengurus baru.
- [ ] Daftar **Whitelist Admin** di `/admin/pengaturan` sudah diperbarui (pengurus baru ditambahkan, pengurus demisioner dinonaktifkan/dihapus).
- [ ] **Nomor WhatsApp CP** dan kalimat salam untuk Sekretaris, Request Desain, Konsul Desain, serta Inventaris di `/admin/pengaturan` sudah diperbarui.
- [ ] Daftar **Departemen** & pilihan form di `/admin/pengaturan` sudah sesuai struktur kabinet baru.
- [ ] Kepemilikan bot Telegram di **`@BotFather`** sudah di-transfer ke pengurus baru, dan anggota grup Telegram CP sudah diperbarui.
- [ ] Katalog barang di `/admin/inventaris` sudah dicocokkan dengan hasil _stock opname_ pergantian periode (barang sampel dihapus, foto & jumlah stok diperbarui).
- [ ] Tanggal jatuh tempo domain sudah dicatat di Bagian 2 dan dipasang pengingat kalender organisasi.
- [ ] Dilakukan 1 kali tes cepat: buka `/api/health` (hasil `ok: true`), login ke `/admin`, dan buat 1 shortlink tes di `/pendekkan`.

---

## 9. Melanjutkan Pengembangan dengan AI Agent

Jika di periode berikutnya pengurus ingin menambah layanan baru, mengubah desain, atau memperbaiki bug menggunakan AI coding agent (seperti Antigravity, Cursor, atau Claude Code), cukup buka repositori ini dan berikan instruksi pembuka berikut:

> _"Baca `AGENTS.md`, `PRD.md`, `DECISIONS.md`, dan `HANDOVER.md` terlebih dahulu sebelum menyentuh kode. Ikuti seluruh aturan keamanan RLS, validasi Zod di server, desain palet resmi E-BIO (anti AI-slop), dan review gate database sebelum mengubah skema."_

---

## 10. Glosarium Istilah Teknis

Panduan singkat arti istilah teknis yang sering muncul di dashboard layanan atau dokumen ini:

| Istilah                              | Arti Sederhana untuk Pengurus                                                                                                                                                                                                         |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Admin Penuh vs Operator / CP**     | Dua tingkat izin di `/admin`. **Admin Penuh** (BPH/Kadep) bisa mengubah pengaturan portal, whitelist pengurus, routing Telegram, dan ekspor cadangan JSON. **Operator / CP** hanya mengelola tiket, inventaris, shortener, dan rekap. |
| **Artifact (GitHub Actions)**        | File hasil kerja otomatis (misalnya file cadangan database terenkripsi `.dump.enc`) yang disimpan sementara di halaman GitHub Actions untuk diunduh pengurus.                                                                         |
| **Cron Job**                         | Jadwal kerja otomatis harian/mingguan yang dijalankan server tanpa perlu diklik manual (misalnya pengingat inventaris jam 08:00 WIB & pembersihan retensi jam 09:00 WIB).                                                             |
| **Dry-Run (Mode Laporan Saja)**      | Mode simulasi aman: sistem hanya menghitung dan melaporkan berapa data yang _akan_ diproses, tanpa menghapus atau mengubah data sungguhan.                                                                                            |
| **Environment Variable (Env)**       | Variabel pengaturan rahasia di dashboard Vercel (seperti kata sandi database, token bot Telegram, `CRON_SECRET`, `NEXT_PUBLIC_APP_URL`) yang disimpan terpisah dari kode program.                                                     |
| **Google OAuth / Sign-In**           | Mekanisme tombol "Masuk dengan Google" agar pengurus tidak perlu membuat password baru. Status **In production** di Google Cloud wajib aktif supaya tidak memblokir pengurus baru.                                                    |
| **`localStorage`**                   | Memori kecil di dalam browser pengguna sendiri (bukan di server) yang dipakai untuk mengingat nama/NRP/nomor WA terakhir agar tidak perlu mengetik ulang saat mengisi form.                                                           |
| **`pg_dump` / `pg_restore`**         | Perintah resmi PostgreSQL untuk menyalin seluruh isi database menjadi satu file cadangan (`pg_dump`) dan mengembalikannya ke database baru (`pg_restore`).                                                                            |
| **Pooler / Supavisor (`port 6543`)** | Perantara koneksi database di Supabase agar ratusan pengunjung bersamaan tidak menghabiskan batas koneksi database. Koneksi langsung (**Direct `port 5432`**) hanya dipakai untuk migrasi dan backup.                                 |
| **Redirect Loop**                    | Kesalahan saat alamat A mengarah ke alamat B dan alamat B kembali mengarah ke alamat A terus-menerus sehingga browser menolak membuka halaman.                                                                                        |
| **Retensi Data**                     | Aturan batas lama penyimpanan data pribadi (kontak 180 hari, foto 90 hari, arsip tiket 730 hari) agar privasi mahasiswa terjaga dan kuota gratis tidak penuh.                                                                         |
| **RLS (Row Level Security)**         | Kunci keamanan langsung di dalam database Supabase yang memastikan pengunjung umum tanpa login tidak dapat membaca data sensitif (tiket, daftar pengurus, pinjaman).                                                                  |
| **Shortlink & Slug**                 | Tautan pendek buatan portal (mis. `ebio.my.id/webinar`). Bagian akhir setelah garis miring (`webinar`) disebut **slug**.                                                                                                              |
| **Token Lacak (`public_token`)**     | Kode acak 8 huruf/angka di belakang kode tiket (mis. `SRT-0142-k7m2x9q4`) yang berfungsi sebagai kunci rahasia agar orang asing tidak bisa menebak halaman lacak tiket lain.                                                          |
| **Tunnel (`cloudflared`)**           | Saluran HTTPS sementara dari komputer lokal pengembang ke internet yang hanya dipakai saat menguji bot Telegram dev secara lokal.                                                                                                     |
| **Vercel Deployment Protection**     | Fitur pengaman bawaan Vercel yang mengunci alamat Preview dengan halaman login Vercel (sehingga webhook Telegram tidak bisa menembus URL Preview).                                                                                    |
| **Webhook**                          | Alamat URL di portal (`/api/telegram/webhook`) yang dipanggil otomatis oleh server Telegram setiap kali pengurus menekan tombol `Ambil`/`Selesai` atau mengetik `/status` di grup CP.                                                 |
| **Whitelist Admin**                  | Daftar email Google pengurus resmi di tabel `admins` (diatur di `/admin/pengaturan`) yang diizinkan masuk ke Admin Panel.                                                                                                             |
