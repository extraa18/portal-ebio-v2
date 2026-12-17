# DECISIONS.md — Catatan Keputusan Portal E-BIO v2

Dokumen ini mencatat seluruh keputusan arsitektur, database, desain visual, keamanan, serta usulan fitur tambahan selama pengembangan **Portal E-BIO v2**. Setiap keputusan menjelaskan **apa yang dipilih**, **alasannya**, dan **konsekuensinya**.

---

## Daftar Keputusan

### DEC-001 — Stack Teknis & Strategi Hosting

- **Tanggal:** 2026-12-12
- **Tahap:** Tahap 0 (Inisialisasi)
- **Status:** Ditetapkan (sesuai PRD)
- **Keputusan:** Menggunakan Next.js (App Router) + TypeScript, Tailwind CSS, shadcn/ui, Framer Motion, Supabase (Postgres, Auth, Storage), Drizzle ORM, Zod, dan deploy ke Vercel.
- **Alasan:**
  - Satu repositori, satu bahasa (TypeScript), dan layanan terkelola tanpa server yang perlu di-maintenance manual oleh pengurus organisasi.
  - Drizzle ORM menjaga definisi skema tetap type-safe dan mudah diaudit sebelum migrasi ke Supabase.
  - Zod dipakai bersama untuk validasi server-side dan definisi form berbasis konfigurasi.
- **Catatan lingkungan lokal:** Node `v24.21.0`, npm `11.19.0`, Git `2.53.0`, Supabase CLI `3.5.0`. Package manager default proyek disarankan `npm` (terpasang bawaan dan minim hambatan untuk pengurus baru).

---

### DEC-002 — Ekstraksi Warna Resmi dari Logo E-BIO PENS

- **Tanggal:** 2026-12-12
- **Tahap:** Tahap 0 (Inisialisasi)
- **Status:** Dasar Identitas (akan dikembangkan menjadi skala penuh di Tahap 1)
- **Keputusan:** Mengambil warna inti langsung dari aset resmi `public/assets/logo ebio/logo ebio_logo ebio.png`, bukan warna biru/kuning default Tailwind:
  - **E-BIO Navy (Primary):** `#104A7B`
  - **E-BIO Gold (Accent):** `#F2CA13`
  - **Ribbon Crimson (Danger / Overdue):** `#CE1F49` (aksen merah asli di ujung pita logo)
  - **Ribbon Green (Success / Completed):** `#61BD54` (aksen hijau asli di ujung pita logo)
  - **Wordmark Ink (Neutral Gelap):** `#131313`
- **Alasan:**
  - Menghindari kesan "biru Tailwind generik" (`#2563eb`) yang seragam dengan template AI.
  - Seluruh warna semantik (sukses, peringatan, bahaya) tetap berada dalam satu keluarga visual dengan logo asli E-BIO, PENS, dan KM PENS.
- **Tindak lanjut (Tahap 1):** Menyusun skala warna aksesibel (memenuhi rasio kontras WCAG AA, terutama penyesuaian teks di atas kuning `#F2CA13` dengan tinta gelap `#131313` / navy tua) dan memilih pasangan tipografi heading + body.

---

### DEC-003 — Keputusan Produk yang Sudah Dikunci dari PRD

- **Tanggal:** 2026-12-12
- **Tahap:** Tahap 0 (Inisialisasi)
- **Status:** Ditetapkan (sesuai PRD Bagian 11–13)
- **Ringkasan:**
  1. **Domain & Shortlink:** Target domain utama `ebio.my.id` (cadangan `ebiopens.my.id`) tanpa nama kabinet/tahun. Shortlink berada di akar domain (`/[slug]`) dengan daftar slug dicadangkan (`admin`, `sop`, `lacak`, `pendekkan`, `inventaris`, `api`, `dev`, dll.) yang dapat dikelola dari admin panel.
  2. **Notifikasi Telegram:** Satu grup Telegram CP dengan fitur **Topics** aktif; ID grup dan ID topik disimpan per layanan di tabel `settings` sehingga fleksibel bila kelak dipisah per grup.
  3. **Alur Peminjaman Inventaris:** Default tanpa approval (langsung `Dipinjam`, admin dapat membatalkan ke `Dibatalkan`), disertai saklar `Peminjaman butuh persetujuan` di `settings` (default `false`).
  4. **Privasi Pelacakan Publik (`/lacak/[kode]`):** Hanya menampilkan status, layanan, ringkasan non-sensitif, dan riwayat singkat; kontak pribadi (nomor HP, NRP, detail sensitif) tidak pernah ditampilkan di halaman publik.
  5. **Retensi Data Otomatis:** Cron harian mengikuti aturan default PRD Bagian 13 (tiket 2 tahun dihapus, kontak pribadi dianonimkan 6 bulan setelah selesai, foto inventaris 3 bulan setelah kembali, klik mentah 12 bulan diringkas harian, shortlink permanen), dapat diubah dari admin panel, serta tersedia flag **`Tahan data`** (`retain_permanently`) per tiket.

---

### DEC-004 — Protokol Review Gate Database

- **Tanggal:** 2026-12-12
- **Tahap:** Tahap 0 (Inisialisasi)
- **Status:** Aktif
- **Keputusan:** Setiap pembuatan atau perubahan tabel inti di Supabase wajib melalui tahap review rancangan skema (tabel, tipe kolom, constraint, indeks, dan kebijakan RLS) dan mendapat persetujuan pengguna sebelum migrasi dijalankan.
- **Alasan:** Menjaga kesepakatan model data sejak awal, mencegah revisi migrasi yang merusak data produksi, dan memastikan kebijakan RLS sesuai prinsip _least privilege_.

---

### DEC-005 — Penyempurnaan Skema Database dari Draft PRD Bagian 5

- **Tanggal:** 2026-12-12
- **Tahap:** Tahap 1A (Review Gate)
- **Status:** Disetujui (dengan penyesuaian `telegram_notifications_new_ticket_uidx` di Tahap 1B)
- **Keputusan:** Memperluas draft 9 tabel di PRD Bagian 5 menjadi **13 tabel** di `src/db/schema.ts` dengan tambahan kolom, constraint, dan indeks agar 100% kebutuhan PRD Bagian 4, 5, 6, 11, dan 13 terpenuhi tanpa migrasi ulang di tahap berikutnya:
  1. **Primary key `bigint generated always as identity` & tipe standar Postgres:** Menggunakan `bigint identity` (standar SQL, berurutan, mencegah fragmentasi indeks UUIDv4), `timestamptz` untuk seluruh timestamp, `text` dengan `CHECK` constraint, serta `pgEnum` eksplisit untuk status/peran.
  2. **Tabel baru `ticket_counters`:** Menyimpan counter nomor urut per layanan (`SRT`, `DSN`, `KSL`, `INV`). Di-increment secara atomik lewat `UPDATE ... RETURNING` di dalam transaksi pembuatan tiket sehingga aman dari _race condition_ saat beberapa panitia submit bersamaan.
  3. **Tabel baru `telegram_notifications`:** Berfungsi ganda sebagai _outbox + retry queue_ (mendukung `FOR UPDATE SKIP LOCKED` agar gagal kirim Telegram tidak menggagalkan submit tiket, PRD 4.4) sekaligus menyimpan `chat_id`, `thread_id`, dan `message_id` yang dibutuhkan untuk mengedit pesan inline button (**Ambil** / **Selesai**) serta melacak pengiriman pengingat jatuh tempo dan laporan masalah. Dilengkapi partial unique index `telegram_notifications_new_ticket_uidx` pada `(ticket_id) WHERE notification_type = 'new_ticket' AND ticket_id IS NOT NULL` untuk mencegah duplikasi notifikasi tiket baru.
  4. **Tabel baru `link_daily_stats` + kolom `links.click_count`:** Memenuhi PRD Bagian 13 (_data klik mentah 12 bulan diringkas menjadi agregat harian_). `link_daily_stats` menyimpan agregat per hari (`total_clicks`, `unique_visitors`, breakdown perangkat & referrer), sementara `links.click_count` menjaga total klik seumur hidup tetap cepat dibaca tanpa `COUNT(*)` penuh.
  5. **Kolom retensi & privasi pada `tickets` dan `loans`:**
     - `tickets`: `title` (ringkasan aman publik untuk `/lacak/[kode]` tanpa membocorkan PII `payload`), `due_date`, `assigned_name`, `retain_permanently` (fitur **"Tahan data"**), `completed_at` (jangkar hitung 6 bulan anonimisasi), `contact_anonymized_at` (penanda idempoten cron).
     - `tickets.requester_name` / `requester_contact` dan `loans.borrower_name` / `borrower_contact` dibuat nullable agar dapat dianonimkan bersih saat usia 6 bulan setelah selesai.
     - `loans`: `return_photo_path` (path objek Storage privat, bukan URL publik permanen), `return_photo_deleted_at` (pelacak retensi foto 3 bulan), `return_condition_note` (terpisah dari catatan peminjaman), `last_overdue_reminded_at` (mencegah spam pengingat harian), `status` termasuk `'pending_approval'` untuk mendukung saklar approval opsional (default mati). Status **"Terlambat"** dihitung dinamis (`status = 'borrowed' AND due_date < CURRENT_DATE`) agar selalu akurat tanpa menunggu cron.
  6. **Audit trail publik vs internal (`ticket_events`):** Menambahkan `from_status`, `to_status`, `actor_type`, `actor_admin_id`, dan flag `is_public` agar catatan internal admin tidak pernah bocor ke halaman pelacakan publik `/lacak/[kode]`.
  7. **Kolom opsional `admins.telegram_user_id` & `active`:** Mendukung verifikasi penekan inline button Telegram (PRD 4.4) serta soft-deactivation pengurus lama tanpa memutus riwayat tiket lama.
  8. **Katalog inventaris (`inventory_items.storage_location` & `description`):** Menampung informasi lokasi penyimpanan (seperti `Box 1`, `Box 2`, `Box 3` pada Google Sheets lama di `RINGKASAN.md`) dan mencegah penghapusan paksa barang yang punya riwayat pinjam (`ON DELETE RESTRICT` di `loan_items.item_id`).
  9. **Normalisasi slug shortlink lowercase:** Memaksa `links.slug` lowercase (`^[a-z0-9]+(?:-[a-z0-9]+)*$`) agar tautan di poster cetak tidak membingungkan antara huruf besar dan kecil.

---

### DEC-006 — Rate Limiting Berbasis PostgreSQL (`rate_limits`) Tanpa Layanan Eksternal Tambahan

- **Tanggal:** 2026-12-12
- **Tahap:** Tahap 1A (Review Gate)
- **Status:** Disetujui
- **Keputusan:** Menambahkan tabel ringan `rate_limits (key, count, reset_at)` di Supabase Postgres sebagai mekanisme rate limiting untuk shortener dan form publik, alih-alih menambah akun Upstash Redis terpisah.
- **Alasan:**
  - Sesuai Prinsip #5 (_pilih solusi paling sederhana yang bisa dirawat pengurus non-teknis_): mengurangi jumlah akun pihak ketiga yang harus dikelola dan diserahterimakan di `HANDOVER.md`.
  - Di Vercel serverless, `Map` in-memory tidak konsisten antar instance, sedangkan `INSERT ... ON CONFLICT DO UPDATE` di Postgres bekerja konsisten di semua instance dan baris kedaluwarsa dibersihkan bersama cron harian.
- **Biaya kompleksitas:** Sangat rendah (1 tabel 3 kolom, nol akun tambahan). Bila trafik kelak melonjak ekstrem, abstraksi helper rate-limiter tetap mudah diganti ke Redis tanpa mengubah route handler.

---

### DEC-007 — Strategi Row Level Security (RLS) Least-Privilege & Koneksi Pooler

- **Tanggal:** 2026-12-12
- **Tahap:** Tahap 1A (Review Gate)
- **Status:** Disetujui
- **Keputusan:**
  - Mengaktifkan RLS pada seluruh 13 tabel di skema `public` (`src/db/rls.sql`).
  - Memisahkan helper otorisasi `private.is_admin()` dan `private.is_super_admin()` di skema `private` (tidak terekspos PostgREST) dengan pengecekan langsung ke `auth.users` + `public.admins (active = true)`, tanpa mempercayai `user_metadata` dan tanpa menggunakan `auth.role()` yang deprecated.
  - Menerapkan kebijakan **deny-by-default untuk `anon`** pada semua tabel yang memiliki data sensitif atau kolom PII (`tickets`, `ticket_events`, `loans`, `loan_items`, `settings`, `links`, `link_clicks`, `admins`, `telegram_notifications`, `ticket_counters`, `rate_limits`). Hanya katalog `inventory_items` aktif (`active = true`) yang dibuka read-only publik via Data API. Seluruh akses publik lainnya (`/lacak/[kode]`, redirect `/[slug]`, daftar departemen/jenis surat, riwayat inventaris publik) dilayani lewat Next.js server dengan proyeksi kolom yang aman.
  - Menggunakan `DATABASE_URL` (Supabase Transaction Pooler port `6543`, `prepare: false`) untuk runtime serverless Vercel dan `DIRECT_URL` (port `5432`) khusus untuk migrasi Drizzle & seed.
- **Alasan:** Mencegah kebocoran data PII (nomor HP, NRP, `ip_hash`, ID grup Telegram, foto bukti privat) melalui Supabase Publishable Key sekaligus mencegah kehabisan koneksi Postgres di Vercel serverless.

---

### DEC-008 — Pengaturan Default Dinamis & Slug Dicadangkan

- **Tanggal:** 2026-12-12
- **Tahap:** Tahap 1A (Inisialisasi Seed)
- **Status:** Ditetapkan (draft seed di `src/db/defaults.ts` & `src/db/seed.ts`)
- **Keputusan:** Menyimpan seluruh daftar dinamis (`departments`, `letter_types`, `design_types`, `publication_channels`, `service_contacts`, `support_contact`, `telegram_routing`, `inventory_policy`, `retention_policy`, `reserved_slugs`, `blocked_domains`, `message_templates`) di tabel `settings` dengan seed idempoten (`onConflictDoNothing`), serta tetap mempertahankan konstanta `SYSTEM_RESERVED_SLUGS` sebagai lantai pengaman di kode agar rute sistem seperti `/admin` atau `/api` tidak bisa tertimpa meski dihapus tidak sengaja di Admin Panel.
- **Alasan:** Memenuhi Prinsip #6 (pengurus non-teknis bebas mengubah semua konten operasional tanpa coding) tanpa mengorbankan stabilitas rute sistem.

---

### DEC-009 — Guardrail Implementasi Privasi, Retensi, Antrean Telegram & Otorisasi Server

- **Tanggal:** 2026-12-12
- **Tahap:** Tahap 1B (Hasil Review Skema)
- **Status:** Ditetapkan (wajib diterapkan pada Tahap 3, 4, 6, dan 7)
- **Keputusan:**
  1. **Label netral `ticket_events.actor_name` untuk peminta:** Saat `actor_type = 'requester'`, kolom `actor_name` wajib diisi label netral `"Peminta"` (bukan nama asli peminta) agar PII tidak bocor di `/lacak/[kode]` maupun tertinggal pasca-anonimisasi 6 bulan.
  2. **Konsistensi `tickets.completed_at` & sapu bersih PII di cron retensi (Tahap 7):**
     - `tickets.completed_at` wajib diisi pada semua status terminal (`selesai`, `ditolak`, `dibatalkan`).
     - Cron anonimisasi 6 bulan juga menyapu seluruh field PII di dalam JSONB `tickets.payload` (ditandai eksplisit pada definisi konfigurasi form Tahap 3) serta `loans.borrower_name` dan `loans.borrower_contact`.
     - Cleanup foto bukti inventaris (3 bulan) wajib tetap menghormati `tickets.retain_permanently = true`.
  3. **Recovery worker Telegram stale (Tahap 4):** Worker antrean `telegram_notifications` wajib mengembalikan baris berstatus `'processing'` yang stale (> 5 menit) ke `'pending'` (selama `attempts < max_attempts`) agar crash serverless tidak membuat notifikasi macet permanen.
  4. **Guard otorisasi eksplisit di server:** Seluruh Route Handler dan Server Action Drizzle wajib menjalankan guard otorisasi eksplisit (`requireAdmin()` / `requireSuperAdmin()` via `supabase.auth.getUser()` + verifikasi tabel `admins`), tidak hanya mengandalkan RLS PostgREST.

---

### DEC-010 — Design System Portal E-BIO v2 (Tipografi, Skala Warna & Token)

- **Tanggal:** 2026-12-12
- **Tahap:** Tahap 1B (Identitas Visual)
- **Status:** Ditetapkan
- **Keputusan:**
  1. **Pasangan Tipografi (`next/font/google`, self-hosted):**
     - **Heading:** `Bricolage Grotesque` (600, 700, 800) — geometris hangat berkarakter editorial yang langsung membedakan portal dari template SaaS/AI generik, sekaligus tetap tegas dan cocok untuk organisasi mahasiswa politeknik teknik (PENS).
     - **Body & UI:** `Plus Jakarta Sans` (400, 500, 600, 700) — dirancang studio tipografi Indonesia (Tokotype), sangat terbaca di layar ponsel `360px` untuk teks Bahasa Indonesia yang ramah dan padat.
     - **Monospace (Kode Tiket, Slug, NRP):** `JetBrains Mono` (500, 600) — membuat kode tiket (`SRT-0142`), shortlink (`ebio.my.id/webinar`), dan NRP cepat dipindai serta mudah disalin.
  2. **Skala Warna dari Logo Resmi E-BIO (`DEC-002`) & Kontras WCAG AA:**
     - **Latar kertas hangat (`#F8F7F4`)** + permukaan kartu `#FFFFFF` dengan border terstruktur `#DCD9D0` (border kontrol input `#8C8980` agar memenuhi WCAG 1.4.11 non-text contrast `>= 3:1`).
     - **Primary Navy (`#104A7B`, anchor gelap `#092A47`):** Rasio kontras dengan putih `#FFFFFF` adalah `9,05:1` (AAA) untuk `#104A7B` dan `14,87:1` (AAA) untuk `#092A47`.
     - **Brand Gold (`#F2CA13`):** Selalu dipasangkan dengan tinta gelap `#131313` (kontras `11,71:1`, AAA) atau `#092A47` (kontras `9,65:1`, AAA), tidak pernah memakai teks putih di atas kuning. Di latar terang `#FFFFFF`, shade aksesibel `#6B5200` (`7,01:1`, AAA) dipakai untuk teks normal, sedangkan `#A17C00` (`3,89:1`) hanya dipakai untuk elemen besar/ikon non-teks (ditinjau ulang di R8).
     - **Warna semantik dari ujung pita logo:** Hijau Daun (`#61BD54` → `#1D5E15` di atas `#ECF8EA`) untuk `Selesai`/`Dikembalikan`, Merah Crimson (`#CE1F49` → `#9B1435` di atas `#FDF0F3`) untuk `Ditolak`/`Terlambat`, Navy tint untuk `Diproses`, Gold tint untuk `Menunggu`/`Peringatan`, dan Warm Slate untuk `Baru`/`Dibatalkan`. Setiap badge status selalu menyertakan ikon + label (tidak mengandalkan warna saja).
  3. **Radius & Elevasi Terukur:** Radius dibedakan berdasarkan peran (`6px` kode tiket, `10px` tombol/input, `16px` kartu, `9999px` badge status) dan elevasi berbasis border tipis tanpa glassmorphism berlebihan maupun bayangan neon.

---

### DEC-011 — Eksplorasi 2 Arah Visual Landing Page & Pilihan Final

- **Tanggal:** 2026-12-12
- **Tahap:** Tahap 1B (Identitas Visual)
- **Status:** Ditetapkan
- **Dua arah konsep yang dieksplorasi:**
  1. **Arah A — "Meja Layanan Editorial" (Editorial Civic Utility):**
     - _Konsep:_ Terinspirasi dari papan dan meja layanan kampus politeknik yang rapi, hangat, dan langsung fungsional. Latar kertas hangat `#F8F7F4`, grid asimetris 12-kolom dengan hero yang langsung menyematkan **pelacakan cepat kode tiket** + pintasan **pendekkan tautan**, bento layanan 4 modul dengan ritme asimetris (`7+5` lalu `5+7`) yang memajang prefix tiket monospaced (`SRT`, `DSN`, `KSL`, `INV`), penanggung jawab, dan persiapan sebelum mengisi form, serta alur 3 langkah editorial bernomor monospaced (bukan tiga kartu ikon identik).
     - _Kelebihan:_ Sangat nyaman dibaca di layar HP `360px` saat kondisi buru-buru (termasuk di luar ruangan), menyatu alami dengan halaman form dan admin panel, dan ringan dirawat tanpa ketergantungan foto latar berat.
  2. **Arah B — "Poster Studio Kreatif" (Dark Navy Magazine Hub):**
     - _Konsep:_ Laman hub bernuansa biru dongker gelap penuh (`#092A47`) dengan blok kuning kontras ekstrem, tipografi display raksasa bergaya poster publikasi, dan direktori layanan full-width.
     - _Kelebihan:_ Sangat ekspresif dan mencolok untuk materi kampanye kreatif.
     - _Kelemahan:_ Terlalu dramatis untuk transaksi rutin (surat/inventaris), kurang nyaman dibaca lama di layar HP di luar ruangan, dan menimbulkan lompatan visual keras menuju halaman form yang terang.
- **Keputusan Final:** Memilih **Arah A ("Meja Layanan Editorial")** dengan panel jangkar _Deep Navy `#092A47` + Gold `#F2CA13`_ agar karakter E-BIO tetap kuat tanpa mengorbankan kecepatan pindai. Nuansa ekspresif Arah B akan dimanfaatkan secara proporsional khusus untuk modul kreatif MEDFO di Tahap 5.

---

### DEC-012 — Arsitektur Modul URL Shortener (Rate Limit, Redirect 307 + `after()`, & QR E-BIO)

- **Tanggal:** 2026-12-12
- **Tahap:** Tahap 2 (Modul URL Shortener)
- **Status:** Ditetapkan
- **Keputusan:**
  1. **Rate limiter reusable berbasis Postgres (`src/lib/rate-limit.ts`):** Memakai upsert atomik `INSERT ... ON CONFLICT DO UPDATE` pada tabel `rate_limits` (`DEC-006`) berdasarkan `ip_hash` (salted SHA-256 dengan `IP_HASH_SALT`):
     - `shortener:create`: maksimal `15` tautan / `5` menit per `ip_hash`.
     - `shortener:check`: maksimal `60` pengecekan / `1` menit per `ip_hash`.
       Helper yang sama akan dipakai ulang pada form SOP di Tahap 3 tanpa menambah akun layanan pihak ketiga.
  2. **Redirect sementara 307 (`Cache-Control: no-store`) + pencatatan klik asinkron via `after()`:**
     - Rute akar `/[slug]` (`force-dynamic`) melakukan lookup slug lowercase dan mengembalikan HTTP **307 Temporary Redirect** (bukan 301) sehingga perubahan URL tujuan, toggle nonaktif, dan tanggal kedaluwarsa langsung berlaku tanpa tertahan cache permanen browser.
     - Pencatatan `link_clicks` (berisi `ip_hash`, `device`, `referrer` ter-normalisasi) dan increment `links.click_count` dijalankan di dalam Next.js `after()` agar tidak menahan waktu respons redirect (< 200 ms).
  3. **Gaya & kontras QR Code (`src/modules/shortener/qr.ts` — diperbarui 2026-12-12):**
     - Memakai modul **hitam klasik `#000000`** di atas latar putih murni `#FFFFFF` (rasio kontras maksimal `21:1`), error correction level **`Q` (25%)**, dan quiet zone `margin: 3`.
     - Dipilih warna hitam polos standar atas permintaan pengguna agar paling netral dipasang di poster dengan warna desain apa pun dan paling cepat dipindai di segala kondisi pencahayaan. Tersedia unduhan **PNG 1024px** dan **SVG vektor**.
  4. **Penyederhanaan Hero Beranda (2026-12-12):** Menghapus baris eyebrow `"E-BIO PENS · Meja Layanan Operasional"` dan strip metrik teknis `"TARGET REDIRECT < 200 ms | FORMAT QR PNG & SVG"` pada kartu Shortener di beranda agar tampilan hero lebih ringkas dan fokus langsung ke aksi pengguna.
  5. **Analitik gabungan tanpa bloat library chart:** Halaman `/admin/shortener/[id]` menggabungkan `link_daily_stats` (hasil rollup pasca-12 bulan) + `link_clicks` mentah dalam zona waktu `Asia/Jakarta` (WIB), divisualisasikan memakai grafik batang SVG ringan + opsi tabel semantik aksesibel.

---

### DEC-013 — Engine Form Berbasis Konfigurasi, Generator Tiket Atomik & Batas Panjang URL `wa.me`

- **Tanggal:** 2026-12-12
- **Tahap:** Tahap 3 (Engine Form, Tiket & Permintaan Surat)
- **Status:** Ditetapkan
- **Keputusan:**
  1. **Satu konfigurasi untuk semua (Config-Driven Form Engine — `src/modules/forms/`):**
     - Setiap layanan SOP didefinisikan lewat satu objek `ServiceFormConfig` (diawali `SURAT_FORM_CONFIG` di `src/modules/forms/configs/surat.ts`). Konfigurasi tunggal ini sekaligus mengendalikan rendering wizard bertahap (`FormWizard`), validasi Zod + aturan domain di klien & server (`validateFormSubmission`), penandaan field PII eksplisit (`isPii: true` untuk cron anonimisasi 6 bulan Tahap 7 sesuai `DEC-009`), whitelist ringkasan publik `/lacak/[kode]` (`publicSummary: true`), dan penyusunan pesan WhatsApp terformat (`formatWhatsAppMessage`).
     - Pilihan dinamis seperti `departments` dan `letter_types` diambil langsung dari tabel `public.settings` setiap request (`force-dynamic`) dan diverifikasi ulang terhadap daftar aktif di sisi server.
     - Penyimpanan draft otomatis (`ebio_draft_<service>_v1`) dan pengingat identitas peminta terakhir (`ebio_requester_profile_v1`) memakai `localStorage` via `useSyncExternalStore` agar bebas _hydration mismatch_ dan patuh aturan React 19 tanpa `setState` sinkron di `useEffect`.
  2. **Generator kode tiket anti-_race-condition_ (`src/modules/tickets/service.ts`):**
     - Nomor urut (`SRT-0001`, dst.) dihasilkan lewat satu transaksi Postgres (`db.transaction`) yang menjalankan `INSERT ... ON CONFLICT (service) DO UPDATE SET last_number = last_number + 1 RETURNING prefix, last_number` pada `ticket_counters`, kemudian menyisipkan baris `tickets` dan baris awal `ticket_events` (`actor_type = 'requester'`, `actor_name = 'Peminta'` sesuai `DEC-009`) secara atomik.
  3. **Penanganan batas panjang URL `wa.me` & CP belum diisi (`src/modules/tickets/message-template.ts`):**
     - Sebagian browser ponsel dan aplikasi WhatsApp memotong parameter `?text=` di atas ~1.800–2.000 karakter URL-encoded. Oleh karena itu diterapkan ambang aman `MAX_WA_ENCODED_TEXT_LENGTH = 1600`: bila `encodeURIComponent(fullMessage)` melampaui ambang ini, tombol **Kirim ke WA CP** otomatis memakai `compactMessage` (judul, departemen, deadline, + tautan `/lacak/[kode]`) sambil memberi catatan ramah bahwa versi lengkap tetap bisa disalin sekali klik lewat tombol **Salin Pesan**.
     - Jika nomor WhatsApp CP layanan pada `settings.service_contacts` belum diisi pengurus, tombol WA secara aman membuka `https://wa.me/?text=...` (pemilih kontak WhatsApp dengan isi pesan siap kirim) disertai banner penjelasan singkat.
     - **Tanpa emoji 4-byte pada tautan `wa.me`:** Emoji Unicode 4-byte (`📌`, `📅`, `👤`, `📝`, `🔎`) kerap rusak menjadi karakter `` (`U+FFFD`) saat melewati redirect `wa.me` ke WhatsApp Desktop Windows. Oleh karena itu judul seksi pesan WhatsApp memakai huruf tebal murni (`*Detail Pengajuan*`, `*Jadwal & Lokasi*`, dst.) dengan bullet BMP (`•`) agar selalu tampil bersih di Windows, Android, iOS, maupun WhatsApp Web.
  4. **Proteksi anti-spam berlapis tanpa mengorbankan UX peminta:**
     - Endpoint publik (`POST /api/tickets/*`, `POST /api/inventory/loans`, `POST /api/inventory/returns`, `POST /api/shortener/create`) menggabungkan rate limiter Postgres per `ip_hash`, kuota global per jam, dan _honeypot_ tersembunyi (`_hp`). Hook Cloudflare Turnstile dihapus sepenuhnya pada perbaikan Fase 2 (`F-13`, Keputusan D1) agar tidak mematikan form ketika variabel lingkungan diisi tanpa widget klien.
  5. **Pelacakan publik bebas PII (`/lacak/[kode]`):**
     - Fungsi `getPublicTicketByCode()` hanya memilih kolom non-PII, hanya memunculkan field bertanda `publicSummary: true` (dan menolak `isPii: true`), serta hanya mengembalikan baris `ticket_events` dengan `is_public = true`.

---

### DEC-014 — Integrasi Bot Telegram Opsional, Outbox + Retry Queue & Verifikasi Anggota Grup CP

- **Tanggal:** 2026-12-12
- **Tahap:** Tahap 4 (Bot Telegram & Notifikasi)
- **Status:** Ditetapkan
- **Keputusan:**
  1. **Telegram sebagai akselerator opsional berdampingan dengan WhatsApp:**
     - Setiap layanan (`surat`, `desain`, `konsul`, `inventaris`) memiliki saklar `enabled` di `settings.telegram_routing` (default mati). Jika dimatikan, pengajuan tetap tersimpan 100% di database dan tetap menyediakan tombol **Kirim ke WA CP** & **Salin Pesan** serta pengelolaan lewat Admin Panel.
  2. **Pola Outbox + Retry Queue non-blocking (`src/modules/telegram/queue.ts`):**
     - Saat tiket dibuat (`createServiceTicket`), sistem memasukkan 1 baris `pending` ke `telegram_notifications` (dilindungi unique index `telegram_notifications_new_ticket_uidx`), lalu mengeksekusi pengiriman pertama secara asinkron di Next.js `after()` agar kegagalan API Telegram tidak pernah menggagalkan submit form.
     - Worker antrean (`processTelegramRetryQueue`, dipanggil lewat `/api/cron/telegram-retry` maupun tombol manual di `/admin/telegram`) terlebih dahulu memulihkan baris `processing` yang macet > 5 menit (`DEC-009`), lalu mengklaim baris jatuh tempo secara atomik dengan `FOR UPDATE SKIP LOCKED` dan menerapkan backoff progresif (1m → 5m → 15m → 30m → 60m, maks 5 percobaan).
  3. **Keamanan Webhook & Verifikasi Penekan Tombol Inline (`src/modules/telegram/webhook.ts`):**
     - `POST /api/telegram/webhook` memverifikasi header `X-Telegram-Bot-Api-Secret-Token` terhadap `TELEGRAM_WEBHOOK_SECRET` secara _constant-time_ (`crypto.timingSafeEqual`).
     - Aksi tombol **Ambil** (`ticket:claim:<id>`) dan **Selesai** (`ticket:complete:<id>`) hanya diproses bila: (a) berasal dari `chat_id` grup CP resmi yang terdaftar di `settings.telegram_routing`, dan (b) status penekan di grup tersebut terverifikasi sebagai `creator` / `administrator` / `member` lewat `getChatMember` (bukan bot / orang luar).
     - Perubahan status dilakukan secara atomik di dalam transaksi Postgres (`completed_at` terisi saat `Selesai` sesuai `DEC-009`), menulis `ticket_events` (`actor_type = 'telegram_cp'`), lalu memanggil `editMessageText` agar seluruh CP melihat siapa yang menangani tiket.
  4. **Fitur bantu `/id` & Halaman Pengaturan `/admin/telegram` (Usulan disetujui pengguna):**
     - Menambahkan perintah `/id` agar pengurus non-teknis dapat menyalin `Chat ID` grup dan `Thread ID` topik langsung dari Telegram tanpa bot pihak ketiga, serta halaman `/admin/telegram` berisi tombol **Pasang Webhook Otomatis**, **Cek Koneksi Bot**, **Kirim Pesan Uji**, dan **Proses Antrean** (kompleksitas rendah, dampak perawatan jangka panjang tinggi).
  5. **Pengaman URL tombol Telegram di lokal:**
     - Tombol inline bertipe `url` (`Buka di Admin`, `Lacak Publik`) hanya disertakan jika URL menggunakan `https://` publik non-localhost agar pengujian dari lingkungan lokal tidak ditolak Telegram dengan galat `BUTTON_URL_INVALID`.

---

### DEC-015 — Modul Kreatif MEDFO (Request Desain `DSN` & Konsul Desain `KSL`)

- **Tanggal:** 2026-12-12
- **Tahap:** Tahap 5 (Request Desain & Konsul Desain — MEDFO)
- **Status:** Ditetapkan
- **Keputusan:**
  1. **Suasana Visual "Studio Kreatif MEDFO" yang Tetap Satu Keluarga Design System (`DEC-011`):**
     - Halaman `/sop/desain` dan `/sop/konsul` menggunakan header `MedfoStudioHeader` bernuansa _Deep Navy `#092A47`_ dengan pola _artboard dot-grid_ halus, pita atas _E-BIO Gold `#F2CA13`_, emblem resmi Departemen MEDFO (`public/assets/medfo 1.png`), dan switcher cepat 1 klik antara **Request Desain (`DSN`)** ↔ **Konsul Desain (`KSL`)**. Area formulir tetap di atas permukaan terang `#FFFFFF` demi keterbacaan di HP `360px` tanpa glassmorphism berlebihan maupun gradien generik.
  2. **Penggantian Input Teks Bebas dengan Pilihan Dinamis + Multi-Referensi:**
     - `jenisDesain` dan `dipublikasiDi` memakai komponen `multi-tiles` berbasis `settings.design_types` & `settings.publication_channels` (diverifikasi ulang terhadap opsi aktif di server), bukan teks bebas seperti sistem lama.
     - `referensiDesain` memakai `url-list` (maksimal 10 tautan valid `http/https`, mendukung tombol `Enter`, dan otomatis menangkap URL yang masih berada di kotak input saat pengguna langsung klik _Lanjut_).
     - `tanggalPublikasi` menerapkan larangan tanggal lampau dan peringatan non-blocking `< 3` hari kerja.
  3. **Konsul Desain 2 Langkah Ringkas + Pemisahan PII:**
     - Menambahkan pilihan `departemen` (untuk rekap MEDFO) dan langkah 2 singkat berisi `namaPj` & `kontakPj` (otomatis terisi dari memori browser bila sudah pernah mengisi form lain di portal). Seluruh field identitas pribadi ditandai `isPii: true` sehingga 0 data pribadi tampil di `/lacak/DSN-...` maupun `/lacak/KSL-...`.
  4. **Penyatuan Handler Submit SOP (`src/modules/tickets/submit-handler.ts`):**
     - Ketiga endpoint `/api/tickets/surat`, `/api/tickets/desain`, dan `/api/tickets/konsul` memakai satu handler bersama (`handleServiceTicketPost`) agar rate limit Postgres, kuota global, honeypot, validasi Zod, transaksi counter, dan outbox Telegram via `after()` selalu konsisten.

---

### DEC-016 — Modul Inventaris E-BIO: Transaksi Anti-Overbooking, Kompresi Foto Browser & Storage Privat

- **Tanggal:** 2026-12-12
- **Tahap:** Tahap 6 (Modul Inventaris E-BIO)
- **Status:** Ditetapkan
- **Keputusan:**
  1. **Katalog Kartu Visual + Keranjang Jumlah (menggantikan textarea teks bebas):**
     - Di `/sop/inventaris`, peminta memilih rentang `Tanggal Pinjam`–`Tanggal Kembali` terlebih dahulu sehingga setiap kartu barang langsung menampilkan stok tersedia dinamis untuk jadwal tersebut dengan tombol stepper `- [qty] +` yang tidak bisa melebihi sisa stok.
  2. **Pencegahan overbooking anti-_race-condition_ & anti-_deadlock_ (`src/modules/inventory/service.ts`):**
     - Saat peminjaman dikirim, 1 transaksi Postgres mengunci seluruh baris `inventory_items` yang diminta memakai `SELECT ... FOR UPDATE` dalam urutan `ORDER BY id ASC` (mencegah _deadlock_ ketika dua panitia meminjam kombinasi barang yang sama secara bersamaan), lalu menghitung total `qty` dari semua pinjaman aktif (`borrowed`, `pending_approval`) yang rentang tanggalnya saling bersinggungan (`borrow_date <= dueDateBaru AND due_date >= borrowDateBaru`).
     - Jika stok kurang, transaksi langsung _rollback_ dengan pesan galat yang menyebut nama barang dan sisa stok akurat pada tanggal tersebut.
  3. **Kompresi foto bukti otomatis di browser (`src/lib/image-compress.ts`) & Storage privat:**
     - Foto kamera HP berukuran besar otomatis diperkecil ke maks sisi `1440px` dan dikompres JPEG bertahap di browser (`~150–400 KB`) sebelum diunggah ke bucket **privat** Supabase Storage (`inventory-proofs`), sehingga peminta tidak pernah ditolak karena ukuran file terlalu besar.
     - Foto bukti pengembalian hanya bisa dilihat oleh pengurus yang login di `/admin/inventaris` lewat **Signed URL sementara** (`15` menit) dari `/api/admin/inventory/loans/[id]/proof` — tidak pernah tampil di riwayat maupun `/lacak/INV-...`.
  4. **Peminjaman tanpa approval (default) + saklar kebijakan & pengingat terlambat harian:**
     - Default `inventory_policy.requireApproval = false` (langsung berstatus `Dipinjam`, admin tetap bisa membatalkan untuk melepaskan stok). Jika dinyalakan di `/admin/inventaris`, pinjaman masuk sebagai `Menunggu Persetujuan`.
     - Endpoint cron `/api/cron/inventory-overdue` (dilindungi `CRON_SECRET`) mengirim pengingat harian ke topik Telegram `inventaris` dan menandai `last_overdue_reminded_at` agar tidak mengirim duplikat pada hari yang sama.

---

### DEC-017 — Admin Panel Lengkap, Cron Retensi Data & Ekspor CSV Aman

- **Tanggal:** 2026-12-12
- **Tahap:** Tahap 7 (Admin Panel, Pengaturan Dinamis, Rekap CSV & Retensi Data)
- **Status:** Ditetapkan
- **Keputusan:**
  1. **Pemisahan Peran `admin` vs `operator` di Server (`requireAdminApi`):**
     - Pengurus dengan peran `operator` (CP layanan) dapat memantau dashboard, mengelola tiket (ubah status, catatan publik/internal, balas WA), mengelola shortener, dan memproses inventaris.
     - Perubahan pengaturan global (`/api/admin/settings`), manajemen whitelist pengurus (`/api/admin/admins`), dan pemicu manual retensi data (`/api/admin/retention/run`) dikunci dengan `requireAdminApi({ superAdminOnly: true })` serta memiliki proteksi anti-lockout (admin tidak dapat menghapus, menonaktifkan, atau menurunkan peran akunnya sendiri).
  2. **Cron Retensi Data Terpadu (`/api/cron/retention`, dijadwalkan harian lewat `vercel.json`):**
     - Membaca angka hari dinamis dari `settings.retention_policy` (default: 180 hari anonimisasi kontak pasca `completed_at`, 90 hari hapus foto bukti pasca `returned_at`, 365 hari ringkas klik mentah ke `link_daily_stats`, 730 hari hapus tiket lama).
     - Mematuhi `DEC-009`: menyapu semua field `isPii: true` dalam JSONB `tickets.payload` memakai `stripPiiFromPayload()` serta `loans.borrower_name`/`borrower_contact`, dan selalu menghormati saklar **"Tahan Data"** (`tickets.retain_permanently = true`) baik saat anonimisasi kontak, pembersihan foto bukti, maupun penghapusan tiket.
  3. **Ekspor CSV Siap Excel & Bebas Formula Injection (`src/modules/admin/csv.ts`):**
     - Seluruh sel yang diawali karakter formula spreadsheet (`=`, `+`, `-`, `@`, `\t`) diberi awalan petik tunggal `'` dan dibungkus standar RFC 4180 + UTF-8 BOM (`\uFEFF`) agar file rekap tiket & inventaris terbuka rapi langsung di Microsoft Excel tanpa risiko _CSV injection_.
  4. **Jadwal Cron Kompatibel Paket Gratis Vercel Hobby (`vercel.json`):**
     - Menjadwalkan `/api/cron/inventory-overdue` pukul `01:00 UTC` (08:00 WIB) dan `/api/cron/retention` pukul `02:00 UTC` (09:00 WIB) sekali per hari sesuai kuota cron Vercel Hobby, keduanya terproteksi `CRON_SECRET`.

---

### DEC-018 — Optimasi Latensi Produksi (Co-Location Region, Singleton DB Pool, Tag Cache, Auth Dedup & Batch Upsert)

- **Tanggal:** 2026-12-12
- **Tahap:** Optimasi Performa Pasca-Tahap 7
- **Status:** Ditetapkan
- **Akar Masalah Terukur di Produksi:**
  - Benchmark live ke `portal-ebio-v2.vercel.app` menemukan TTFB `2.5–4.1 detik` pada rute dinamis karena kombinasi: (1) Vercel Serverless Function berjalan di default `iad1` (Washington DC, AS) sementara Supabase Postgres berada di `ap-south-1` (Mumbai), (2) `src/db/index.ts` tidak men-cache singleton pool pada `NODE_ENV === "production"` sehingga tiap `getDb()` membuka handshake TCP+TLS baru (~1.150 ms), (3) halaman form `/sop/*` memakai `force-dynamic` dengan query `settings` terpisah, (4) triple auth roundtrip (`proxy.ts` + `admin/layout.tsx` + `page.tsx`), dan (5) belum adanya `loading.tsx` skeleton.
  - Selain itu, simpan pengaturan di `/admin/pengaturan` sempat macet/timeout (> 25 detik) karena `saveAllEditableSettings()` menembakkan 11 query `INSERT ... ON CONFLICT` paralel lewat `Promise.all()` pada tabel yang sama (`public.settings`) melalui Supabase Supavisor Transaction Pooler (`port 6543`, pool `max: 5`).
- **Keputusan Perbaikan:**
  1. **Singleton DB pool di production (`src/db/index.ts`):** Menyimpan `postgresClient` & `drizzleDb` pada `globalThis` juga di mode produksi agar warm Serverless isolate memakai ulang koneksi tanpa TLS handshake berulang.
  2. **Co-location Vercel Region (`vercel.json`):** Menetapkan `"regions": ["bom1"]` (Mumbai — zona `ap-south-1` yang sama dengan Supabase DB) untuk memangkas roundtrip server ↔ database dari ~250 ms menjadi < 10 ms.
  3. **Cache `public.settings` 1 query + ISR untuk halaman form (`src/lib/settings.ts`, `/sop/surat`, `/sop/desain`, `/sop/konsul`):** Membaca seluruh tabel `settings` dalam 1 query yang dibungkus `unstable_cache` (tag `portal-settings`, TTL 300 dtk) + `React.cache()`, dan mengubah 3 halaman form SOP ke ISR (`revalidate = 300`) agar disajikan langsung dari Edge Cache Singapore (`sin1`) + otomatis ter-prefetch Next.js `<Link>`. Setiap simpan di Admin langsung memanggil `revalidateTag("portal-settings", { expire: 0 })` & `revalidatePath("/sop", "layout")` sehingga perubahan admin tetap langsung berlaku instan.
  4. **Deduplikasi Auth Admin (`src/lib/auth/admin.ts`, `src/proxy.ts`):** `proxy.ts` memakai verifikasi JWT lokal `supabase.auth.getClaims()` (0 network roundtrip), `getAuthenticatedAdmin()` dibungkus `React.cache()` (menghilangkan duplikasi antara `layout.tsx` & `page.tsx`), dan lookup whitelist `admins` di-cache dengan tag `portal-admins` (langsung di-invalidate saat mutasi whitelist).
  5. **Respons Navigasi Instan & Gambar Bawah Lipatan:** Menambahkan `loading.tsx` di `/sop` dan `/admin` _(catatan: `loading.tsx` pada `/lacak/[kode]` dihapus permanen pada Fase 2 per `DEC-024` agar HTTP `404` murni terkirim sebelum streaming)_, serta mengganti gambar footer di bawah lipatan menjadi `loading="lazy"` sesuai panduan _Modern Web Guidance_.
  6. **Single SQL Batch Upsert untuk Pengaturan (`setSettingValuesBatch`):** Mengganti 11 query paralel `Promise.all` pada `saveAllEditableSettings()` menjadi 1 statement SQL atomik `INSERT ... VALUES (...11 baris...) ON CONFLICT (key) DO UPDATE` + 1 kali invalidasi cache (`~498 ms` dari lokal / `< 15 ms` di Vercel `bom1`), ditambah umpan balik status inline tepat di samping setiap tombol simpan di `/admin/pengaturan`.

---

### DEC-019 — Hardening Produksi, Keamanan Lanjutan, Aksesibilitas 100%, Anti AI-Slop & Kesiapan Ganti Domain

- **Tanggal:** 2026-12-13
- **Tahap:** Tahap 8 (Finalisasi, Hardening & Serah Terima)
- **Status:** Diperbarui pada Fase 2 (`F-08` `HANDOVER.md` diturunkan ke Draft hingga kolom akun organisasi terisi; fokus keyboard WCAG 2.4.7 ditutup di R8 `F-23`; retry Telegram ditambah retry oportunistik per `DEC-025`)
- **Keputusan & Perbaikan Terverifikasi:**
  1. **Penguncian `/dev/styleguide` & Halaman Transparansi `/privasi`:**
     - `/dev/styleguide` dikunci dengan `requireAdminPage()` + `robots: noindex/nofollow` dan tautannya dipindahkan dari footer publik ke tombol kecil **Design System** di `/admin/pengaturan`.
     - Menambahkan halaman statis publik `/privasi` (Kebijakan Privasi & Retensi Data, termasuk pengungkapan scope minimal Google OAuth khusus pengurus) dan memasukkan `"privasi"` ke `SYSTEM_RESERVED_SLUGS` untuk memenuhi syarat penerbitan **Google Auth Platform Production** sekaligus transparansi PRD Bagian 13.
  2. **Header Keamanan & Isolasi Sesi (`next.config.ts`, `src/app/auth/signout/route.ts`):**
     - Menambahkan header `Content-Security-Policy: frame-ancestors 'none'; object-src 'none'; base-uri 'self'`, `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, serta `Clear-Site-Data: "cookies", "cache"` pada `POST /auth/signout` (memilih tanpa `"storage"` agar draft form publik di `localStorage` tidak terhapus jika pengurus memakai perangkat pribadi).
     - Menambahkan `images.remotePatterns` untuk `https://*.supabase.co/storage/v1/object/public/**`.
  3. **Ketahanan Jangka Panjang & Nol-Maintenance di Paket Gratis:**
     - **Perbaikan bug rollup 12 bulan (`src/modules/admin/retention.ts`):** Memformat `stat_date` langsung di SQL via `to_char(..., 'YYYY-MM-DD')` agar tidak pernah rusak bila driver Postgres mengembalikan objek `Date` JS.
     - **Auto-retry Telegram gratis (`src/app/api/cron/inventory-overdue/route.ts`):** Menggabungkan `processTelegramRetryQueue({ limit: 25 })` secara terisolasi (`try/catch` terpisah) ke dalam cron harian yang sudah terdaftar di `vercel.json`, sehingga antrean Telegram gagal otomatis pulih tanpa melebihi kuota 2 cron Vercel Hobby.
     - **Single-CTE pencatatan klik & cache lookup per-slug (`src/modules/shortener/service.ts`):** Mengganti penulisan klik 2-koneksi paralel menjadi 1 statement SQL atomik (`WITH inserted AS (INSERT ...) UPDATE ...`) serta menambahkan `unstable_cache` 60 detik per slug (`shortlink:<slug>`) pada `findLinkBySlug()` dengan invalidasi instan (`revalidateTag(..., { expire: 0 })`) pada setiap create/edit/toggle/delete dan revival objek `Date` agar lonjakan ratusan klik serentak hanya menyentuh DB 1 kali untuk lookup tanpa memengaruhi akurasi kedaluwarsa maupun statistik klik.
     - **Dual-channel keep-alive Supabase Free Tier (`src/app/api/cron/retention/route.ts`):** Selain query Postgres harian pada cron 08:00 & 09:00 WIB, cron retensi juga mengirim 1 ping ringan ke Supabase PostgREST API (`settings` limit 1) setiap pagi agar proyek Supabase Free Tier tidak pernah terkena _auto-pause_ 7 hari saat libur semester panjang.
     - **Jaring pengaman error & pemantauan:** Menambahkan `src/app/error.tsx`, `src/app/(admin-panel)/admin/error.tsx`, `src/app/global-error.tsx` berbahasa Indonesia, endpoint `GET /api/health` (`select 1`, `Cache-Control: no-store`), urutan `await requireAdminPage()` sebelum fetch KPI di `/admin`, serta `try/catch` pada `decodeURIComponent` di `/[slug]`.
  4. **Audit Anti AI-Slop, Kesiapan Ganti Domain & Aksesibilitas 100% (Chrome 360px + Lighthouse):**
     - Menghapus 5 badge `"Aktif"` berulang di Beranda (diganti informasi layanan konkret: estimasi waktu, aturan H-3, stok real-time), menghapus rujukan sistem lama `sopebio.rf.gd` dan label tahap pengembangan (`Tahap 4`, `Tahap 6`) dari UI produksi, serta mengganti seluruh hardcode `ebio.my.id` di tampilan publik agar selalu mengikuti `NEXT_PUBLIC_APP_URL` secara otomatis saat domain berganti di tengah periode.
     - Memperbaiki seluruh temuan Lighthouse A11y pada form SOP & Inventaris: menghapus `opacity-75` pada indikator langkah `FormWizard` (`3.8:1 → >5.8:1`), menggelapkan label kategori placeholder foto inventaris (`2.02:1 → 9.1:1`), serta menyamakan seluruh judul seksi utama Inventaris menjadi `<h2>` (`h1 → h2 → h3` tanpa lompatan level).
  5. **PWA Dasar & Open Graph (`src/app/manifest.ts`, `src/app/opengraph-image.tsx`, `src/app/layout.tsx`):**
     - Menambahkan Web App Manifest (`Portal E-BIO PENS`, tema `#104A7B`, kanvas `#F8F7F4`), dynamic OG image `1200×630` berbasis identitas visual resmi E-BIO (tanpa gradien generik), serta `metadataBase` dinamis mengikuti `NEXT_PUBLIC_APP_URL`.

---

### DEC-020 — Nonaktifkan Query Pipelining `postgres@4.x` (`max_pipeline: 1`, `scheduler: false`) untuk Supabase Supavisor

- **Tanggal:** 2026-12-13
- **Tahap:** Perbaikan Kritis Produksi (Stabilisasi Pooler Supabase)
- **Status:** Ditetapkan
- **Akar Masalah Terukur:**
  - Driver `postgres@4.3.0` secara bawaan mengaktifkan fitur baru `max_pipeline: 100` dan `scheduler: true`. Ketika beberapa query paralel berjalan bersamaan lewat **Supabase Supavisor Transaction Pooler (`port 6543`)** (seperti 5 query paralel di Dashboard Admin `/admin` atau beberapa request berbarengan pada warm Serverless isolate), Supavisor mengalami _deadlock_ pada koneksi yang di-pipeline — menyebabkan query macet permanen (> 45 detik) dan meracuni pool hingga `/api/health` sempat mengembalikan `503` serta login/data Admin gagal dimuat.
- **Keputusan Perbaikan (`src/db/index.ts`, `src/db/verify-db.ts`):**
  - Menetapkan `max_pipeline: 1`, `scheduler: false`, `fetch_types: false`, `query_timeout: 15`, `idle_timeout: 10`, dan `max_lifetime: 300` pada seluruh koneksi Transaction Pooler (`prepare: false`).
  - Terverifikasi lewat uji stres 50 query Drizzle paralel (4 dashboard serentak + 25 lookup admin) dengan 0 hang, 0 deadlock, dan seluruh tipe data/enum/JSONB terbaca utuh.

---

### DEC-021 — Sinkronisasi Tunggal Status Inventaris (`INV` ↔ `loans`), Matriks Transisi Tiket & Penjaga Retensi Tiket Dibuka Kembali

- **Tanggal:** 2026-12-13
- **Tahap:** Fase 2 Perbaikan — Tahap R3 (`F-09`)
- **Status:** Ditetapkan (disetujui pemilik produk)
- **Akar Masalah:**
  - Mengubah status tiket `INV-*` melalui `/admin/tiket/[id]` atau tombol inline Telegram `Ambil`/`Selesai` tidak memperbarui tabel `loans`, sehingga stok dan status peminjaman menyimpang dari status tiket.
  - Perubahan status tiket non-inventaris belum memiliki matriks transisi yang sah (`selesai -> baru` lolos) dan menghapus `completed_at` menjadi `null` saat dibuka kembali.
- **Keputusan:**
  1. **Opsi (a) — Single Source of Truth Inventaris & Pemetaan 1-to-1 (`src/modules/tickets/status.ts`):**
     - Status tiket `INV-*` **hanya** boleh berubah melalui alur Inventaris (`/admin/inventaris` & pengembalian publik `/sop/inventaris`). `PATCH /api/admin/tickets/[id]` menolak perubahan `status` untuk `service = 'inventaris'` dengan HTTP `400` (catatan internal/publik, ambil alih, dan `Tahan Data` tetap diizinkan).
     - Seluruh mutasi inventaris menegakkan tabel pemetaan kanonik tunggal berikut melalui `getTicketStatusForLoanStatus()`:

       | `loans.status`     | `tickets.status` (`INV-*`) | Keterangan                                                    |
       | ------------------ | -------------------------- | ------------------------------------------------------------- |
       | `pending_approval` | `baru`                     | Menunggu persetujuan PJ Inventaris (`requireApproval = true`) |
       | `borrowed`         | `diproses`                 | Barang sedang dipinjam aktif                                  |
       | `returned`         | `selesai`                  | Barang telah dikembalikan & stok dilepas                      |
       | `cancelled`        | `dibatalkan`               | Peminjaman dibatalkan & stok dilepas                          |

  2. **Telegram Khusus `INV-*` (`src/modules/telegram/formatter.ts`, `queue.ts`, `webhook.ts`):**
     - Tombol inline `✋ Ambil` dan `✅ Selesai` disembunyikan untuk tiket `INV-*`.
     - Saat `requireApproval` aktif (`status = 'baru'`), pesan & tombol Telegram menyertakan tautan langsung ke layar persetujuan `/admin/inventaris?tab=loans&status=pending_approval`.
     - Callback lama Telegram (`ticket:claim:*` atau `ticket:complete:*` untuk tiket `INV-*`) tidak boleh gagal diam-diam: webhook menjawab dengan alert singkat yang mengarahkan pengurus ke **Admin > Inventaris** dan menyegarkan tombol pesan tanpa mengubah status DB.
  3. **Matriks Transisi Status Tiket Non-Inventaris & Pelestarian `completed_at` (`src/modules/tickets/status.ts`, `src/modules/admin/service.ts`):**
     - `baru` → `diproses`, `selesai`, `ditolak`, `dibatalkan`
     - `diproses` → `selesai`, `ditolak`, `dibatalkan` _(tidak kembali ke `baru`)_
     - `selesai` → `diproses` _(re-open terbatas non-INV; `completed_at` dipertahankan)_
     - `ditolak` → `diproses` _(re-open terbatas non-INV; `completed_at` dipertahankan)_
     - `dibatalkan` → _(terminal murni — tidak dapat diubah lagi)_
     - `completed_at` diisi saat masuk status terminal (`selesai`, `ditolak`, `dibatalkan`) dan **tidak pernah dihapus (`null`)** saat tiket dibuka kembali ke `diproses`.
  4. **Penjaga Status Terminal pada Cron Retensi (`src/modules/admin/retention.ts`):**
     - Karena `completed_at` tetap tersimpan saat tiket dibuka kembali ke `diproses`, seluruh langkah retensi tiket & foto (anonimisasi kontak, hapus foto bukti pengembalian, dan hapus tiket kedaluwarsa) **wajib** menyaring `tickets.status IN ('selesai', 'ditolak', 'dibatalkan')` (serta `loans.status = 'returned'` untuk foto bukti) agar tiket yang sedang dibuka kembali tidak pernah diproses retensi.

---

### DEC-022 — Urutan Header Ekstraksi IP Klien Anti-Spoofing (`src/lib/ip.ts`)

- **Tanggal:** 2026-12-13
- **Tahap:** Fase 2 Perbaikan — Tahap R5a (`F-16`)
- **Status:** Ditetapkan
- **Akar Masalah:**
  - Sebelumnya `extractClientIp()` mengambil entri paling kiri `x-forwarded-for` lebih dulu dan membaca `cf-connecting-ip`. Pada lingkungan non-Cloudflare atau proxy yang menambahkan IP di kanan, klien dapat menyisipkan header palsu (`X-Forwarded-For` atau `CF-Connecting-IP`) untuk melewati rate limit per-IP.
- **Keputusan:**
  - Urutan ekstraksi IP klien di `src/lib/ip.ts` ditetapkan secara ketat sebagai berikut:
    1. **`x-vercel-forwarded-for`** (prioritas utama): ditimpa langsung oleh Vercel Edge Network pada setiap request produksi sehingga tidak dapat dipalsukan oleh klien.
    2. **`x-real-ip`** (cadangan 1): ditimpa oleh Vercel maupun reverse proxy satu hop (mis. Nginx pada VPS fallback sesuai D5).
    3. **Entri paling kanan `x-forwarded-for`** (cadangan 2, lokal/dev/proxy standar): pada reverse proxy yang menambahkan alamat peer di akhir daftar, entri paling kanan berasal dari proxy terpercaya, bukan nilai palsu yang disisipkan klien di kiri.
    4. **`127.0.0.1`** (fallback aman lokal).
  - **`cf-connecting-ip` dihapus sengaja:** Portal E-BIO di-hosting langsung di Vercel tanpa Cloudflare Proxy di depannya. Membaca header Cloudflare tanpa jaminan trafik wajib melewati Cloudflare justru membuka celah _header spoofing_. Jika di masa depan portal dipindahkan ke belakang Cloudflare Proxy (dengan origin terkunci ke rentang IP Cloudflare), barulah `cf-connecting-ip` boleh diaktifkan kembali lewat keputusan arsitektur baru.

---

### DEC-023 — Kalibrasi Rate Limit & Lockout Per-IP untuk CGNAT Seluler & Wi-Fi Kampus PENS

- **Tanggal:** 2026-12-13
- **Tahap:** Fase 2 Perbaikan — Tahap R5b (`F-03` & `F-15`)
- **Status:** Ditetapkan
- **Akar Masalah:**
  - Mayoritas mahasiswa PENS mengakses Portal E-BIO melalui jaringan **Wi-Fi kampus** (satu atau beberapa alamat IP NAT publik bersama) atau paket data seluler Indonesia di belakang **Carrier-Grade NAT (CGNAT)** sehingga puluhan mahasiswa berbagi `ip_hash` yang sama.
  - Lockout per-IP yang terlalu ketat (5 gagal / 15 menit pada pengembalian inventaris, atau satu counter tunggal ketat pada `/lacak/*`) berisiko membuat salah ketik satu pengguna memblokir seluruh panitia lain di gedung yang sama.
- **Keputusan:**
  1. **Pengembalian Inventaris (`POST /api/inventory/returns`, `F-03`):**
     - Lockout **per-tiket** tetap ketat **5 gagal / 15 menit** (`sop:return:fail:ticket`) agar brute-force 4 digit terakhir WA pada satu tiket tidak mungkin dilakukan.
     - Lockout **per-IP** dilonggarkan menjadi **30 gagal / 15 menit** (`sop:return:fail:ip`) dan batas umum `sop:return` menjadi `45 / 10 menit`, sehingga kesalahan ketik beberapa pengguna di Wi-Fi kampus / CGNAT tidak saling mengunci, sementara pemindaian massal lintas-tiket dari satu IP tetap terhenti.
  2. **Pelacakan Publik (`/lacak/*`, `F-15`):**
     - Counter dipisah menjadi dua bucket pada `src/proxy.ts` + server `/lacak`: **`public:track:not_found`** (**30 gagal / 5 menit / IP**) dan **`public:track:ok`** (**60 berhasil / 5 menit / IP**).
     - Batas `not_found` ditetapkan 30/5 menit (dinaikkan dari 10/5 menit pada pra-R6) karena ruang token 8 karakter berjumlah $31^8 \approx 8{,}53 \times 10^{11}$ kombinasi sehingga 30 tebakan per 5 menit tidak menimbulkan risiko brute-force nyata, sementara batas 10 terlalu mudah habis bila beberapa mahasiswa di IP Wi-Fi kampus bersama sama-sama salah tempel kode. Respons `429` menampilkan pesan ramah beserta lama tunggu (`Retry-After`).

---

### DEC-024 — Token Pelacakan Publik (`public_token`), HTTP 404 Murni (Hapus `loading.tsx`), & Rotasi Token Admin

- **Tanggal:** 2026-12-13
- **Tahap:** Fase 2 Perbaikan — Tahap R5b (`F-15` / Keputusan D3)
- **Status:** Ditetapkan
- **Akar Masalah:**
  1. Kode tiket berurutan (`SRT-0001`, `SRT-0002`, ...) dapat ditebak oleh pengunjung anonim untuk mengenumerasi judul kegiatan, departemen, dan progres seluruh tiket publik.
  2. Keberadaan `src/app/lacak/[kode]/loading.tsx` di Next.js App Router membungkus segmen rute dalam `<Suspense>`, memaksa server mengirim header HTTP **`200`** (streaming skeleton) sebelum `page.tsx` sempat memanggil `notFound()`. Akibatnya respons "tidak ditemukan" tetap mengembalikan status HTTP `200` (soft-404) alih-alih `404` murni.
  3. Riwayat publik inventaris (`GET /api/inventory/history`) sebelumnya menampilkan kolom `purpose` (keperluan proker) serta tautan langsung `/lacak/INV-XXXX`.
- **Keputusan:**
  1. **Skema & Token Kriptografis:** Menambah kolom `tickets.public_token` (`text NOT NULL`, indeks unik `tickets_public_token_uidx`, constraint format `^[abcdefghjkmnpqrstuvwxyz23456789]{8}$`). Token 8 karakter dibuat via `crypto.randomBytes` dengan _rejection sampling_ tanpa modulo bias ($31^8 \approx 8{,}53 \times 10^{11}$ kombinasi) memakai alfabet tanpa karakter rancu (`0/o/1/l/i`). Format tautan publik menjadi `/lacak/SRT-0142-k7m2x9q4`.
  2. **Hapus `src/app/lacak/[kode]/loading.tsx` & Respons 404 HTML Statis Langsung dari `src/proxy.ts`:** `loading.tsx` dihapus permanen pada segmen `/lacak/[kode]` agar Next.js menuntaskan pencarian sebelum mengirim status HTTP dan mengembalikan **HTTP `404` murni**. Seluruh permintaan `/lacak/*` yang kode/tokennya tidak valid dibalas langsung oleh `src/proxy.ts` menggunakan `new NextResponse(TRACK_NOT_FOUND_DOCUMENT_HTML, { status: 404 })` tanpa `NextResponse.rewrite`, berbagi satu sumber HTML (`src/components/lacak/track-not-found-html.ts`) dengan `TrackNotFoundView` (`src/app/lacak/not-found.tsx`). Dengan begitu isi respons 404 tidak pernah bergantung pada path yang diminta (`<script>`, unicode, path 2.000 karakter, maupun perbandingan tiket ada vs tidak ada dengan panjang string sama semuanya menghasilkan SHA-256 tunggal tanpa payload RSC `__next_f` dan tanpa memantulkan input).
  3. **Header Privasi & Metadata Generik:** Seluruh respons `/lacak/*` (200, 404, maupun 429) membawa `Cache-Control: no-store, private`, `Referrer-Policy: no-referrer`, dan `X-Robots-Tag: noindex, nofollow`. Metadata halaman memakai judul generik `"Lacak Status Tiket"` dan `robots: noindex, nofollow`.
  4. **Immutability Trigger & Rotasi Admin Penuh:** Trigger `BEFORE UPDATE` (`private.guard_ticket_public_token_change`) pada `public.tickets` menolak perubahan `public_token` langsung (`SQLSTATE 42501`), kecuali melalui transaksi `rotateTicketPublicToken` (`POST /api/admin/tickets/[id]/rotate-token`, khusus peran `admin` penuh) yang menyetel `ebio.allow_public_token_rotate = 'on'` secara transaction-local dan mencatat event internal tanpa menulis token ke catatan maupun log.
  5. **Penempatan Token & Privasi Riwayat Publik:** Token hanya muncul di layar sukses peminta, pesan WA, pesan Telegram grup CP (`link_preview_options: { is_disabled: true }`), dan halaman detail/tombol salin admin — tidak pernah di ekspor CSV, API publik inventaris, log konsol, atau kunci cache. Kolom `purpose` dan tautan `/lacak` dihapus dari `PublicLoanView` & tab Riwayat publik inventaris.

---

### DEC-025 — Retry Oportunistik Antrean Telegram di `after()` pada Paket Vercel Hobby

- **Tanggal:** 2026-12-13
- **Tahap:** Fase 2 Perbaikan — Tahap R6 (`F-37`)
- **Status:** Ditetapkan
- **Akar Masalah:**
  - Paket Vercel Hobby membatasi Cron Jobs ke frekuensi maksimal 1×/hari (`vercel.json`), sehingga bila terjadi gangguan singkat Telegram API pada pukul `08:05 WIB`, notifikasi yang masuk antrean `pending` dengan backoff `1m–60m` baru akan dicoba ulang hampir 24 jam kemudian oleh cron pagi berikutnya.
- **Keputusan:**
  - Setiap pengajuan tiket baru (`POST /api/tickets/{surat,desain,konsul}` dan `POST /api/inventory/loans`) menjalankan `processTelegramOpportunisticAfterSubmit()` di dalam Next.js `after()` — tereksekusi **setelah** respons HTTP dikirim ke peminta sehingga tidak menambah latensi pengguna.
  - Fungsi tersebut mengirim notifikasi tiket baru terlebih dahulu, lalu mengambil _lease_ atomik **15 detik** di `public.rate_limits` (`telegram:opportunistic:drain:global`) agar ledakan pengajuan serentak tidak memicu beberapa penyapuan antrean paralel ganda. Setiap putaran drain dibatasi tegas maksimal **5 baris** (`OPPORTUNISTIC_DRAIN_LIMIT = 5`) dan **5 detik** waktu dinding (`OPPORTUNISTIC_TIME_BUDGET_MS = 5000`, sehingga durasi _lease_ 15 detik selalu lebih panjang dari batas waktu drain). Pengambilan baris antrean tetap menggunakan `FOR UPDATE SKIP LOCKED` (aman untuk Supavisor Transaction Pooler port `6543`, tanpa memakai session advisory lock); bila batas waktu 5 detik tercapai di tengah putaran, sisa baris yang telanjur diklaim langsung dilepas kembali ke status `pending` (tidak tertahan di `processing`). Cron harian `08:00 WIB` tetap berfungsi sebagai jaring pengaman saat portal sepi.

---

### DEC-026 — Verifikasi Keanggotaan Grup Telegram Secara Real-Time (`getChatMember`) Tanpa Cache & Fail-Closed

- **Tanggal:** 2026-12-13
- **Tahap:** Fase 2 Perbaikan — Penguatan R6 (`F-35`)
- **Status:** Ditetapkan
- **Keputusan:**
  1. **Tanpa Cache (`getChatMember` langsung tiap permintaan):** Setiap perintah `/status` & `/id` di grup CP resmi maupun penekanan tombol `Ambil`/`Selesai` diverifikasi langsung ke Telegram Bot API (`getChatMember`) tanpa menyimpan cache lokal. Alasan: volume perintah/tombol grup CP sangat rendah (puluhan per hari) sehingga tidak membebani kuota Telegram, sementara ketiadaan cache memastikan anggota yang baru dikeluarkan (_kicked_/_left_) saat pergantian pengurus langsung kehilangan akses seketika tanpa jendela celah cache basi.
  2. **Ketat _Fail-Closed_ (`verifyActiveGroupMember`):** Apabila panggilan `getChatMember` ke Telegram gagal karena gangguan jaringan, timeout (8 detik), HTTP `4xx`/`5xx`/`429`, respons `null`/malformed, atau mengembalikan status selain `creator`, `administrator`, atau `member` (termasuk `left`, `kicked`, `restricted`), sistem **selalu menolak** permintaan: perintah grup menerima balasan penolakan seragam yang sama persis dengan DM non-admin (tanpa membocorkan keberadaan tiket) dan callback tombol tidak mengubah status tiket.

---

### DEC-027 — Penghapusan Setting Mati `support_contact` & Aturan Deterministik Target Alert Kuota 70% (`F-44`)

- **Tanggal:** 2026-12-13
- **Tahap:** Fase 2 Perbaikan — Tahap R8b (`F-44` & D7)
- **Status:** Ditetapkan
- **Akar Masalah:**
  - Setting `support_contact` (`name`, `whatsapp`) tampil di `/admin/pengaturan`, tetapi fitur "Lapor Masalah" tidak pernah dibangun di UI publik sehingga menjadi konfigurasi mati yang membingungkan pengurus.
- **Keputusan:**
  1. **Tanpa Migrasi DB / Perubahan Enum:** Kunci `support_contact` dihapus dari UI `/admin/pengaturan`, `DEFAULT_SETTINGS` (`src/db/defaults.ts`), `EditablePortalSettings`, dan allowlist `GET /api/admin/export/config` (yang diturunkan dari `DEFAULT_SETTINGS`). Baris lama di tabel `public.settings` (bila ada di DB dev/prod) diabaikan aman dan tidak ikut diekspor.
  2. **Aturan Target Alert Kuota Global 70% (`src/lib/quota-alert.ts`):** Notifikasi Telegram saat kuota global mencapai 70% selalu dikirim ke **grup layanan `surat`** bila aktif (`enabled = true` & `chatId` terisi). Jika grup `surat` dinonaktifkan atau kosong, sistem memilih **grup aktif dengan urutan layanan terkecil** sesuai urutan kanonik `["surat", "desain", "konsul", "inventaris"]`. Jika seluruh grup tidak aktif, alert dilewati tanpa error.

---

### DEC-028 — Prinsip Minimalis Teks (D7), TTL Penyimpanan Browser (`F-41`), Pengungkapan `/privasi` (`F-42`) & Strict `NEXT_PUBLIC_APP_URL` (`F-56`)

- **Tanggal:** 2026-12-13
- **Tahap:** Fase 2 Perbaikan — Tahap R8b (`D7`, `F-41`, `F-42`, `F-56`)
- **Status:** Ditetapkan (disetujui pemilik produk)
- **Keputusan:**
  1. **Prinsip Minimalis Teks (D7) & Aturan Profil Chrome Uji (`AGENTS.md` §3 & §7):** Menghapus teks dekoratif (paragraf pengantar, blok cara kerja, tips 3 bullet shortener, estimasi menit, eyebrow berulang) di halaman publik dan admin sambil menjaga ketat: label semua field, tautan `/privasi` di footer & 1 baris privasi (`< 12` kata) pada langkah yang meminta kontak/NRP, keterangan 3–6 kata + peringatan H-3 di kartu layanan beranda, instruksi _"Simpan kode INV dan 4 digit terakhir WA untuk pengembalian"_ di layar sukses inventaris, serta petunjuk pengaturan admin berisiko. Seluruh guard diuji otomatis di `src/components/f-d7-minimalist-guards.test.ts`.
  2. **TTL Penyimpanan Browser & Tombol Hapus (`F-41`):** `src/lib/requester-storage.ts` + `src/lib/submission-cache.ts` membatasi profil PJ di `localStorage` **30 hari**, draft formulir **24 jam**, dan ringkasan konfirmasi `sessionStorage` **2 jam** (`F-24`). Tombol **"Hapus data tersimpan"** pada tiap form membersihkan ketiganya sekaligus.
  3. **Transparansi `/privasi` (`F-42`):** Mencantumkan lokasi penyimpanan luar Indonesia (Supabase `ap-south-1` & Vercel), ringkasan masa simpan retensi yang **dibaca langsung dari pengaturan aktif `retention_policy`** (`getRetentionPolicy()`, ISR 300s + `revalidatePath("/privasi")` instan saat admin menyimpan pengaturan), log permintaan Vercel untuk `/lacak/[kode]-[token]`, pesan Telegram yang sudah terkirim tidak ikut terhapus otomatis, `localStorage`/`sessionStorage`, dan cara mengajukan koreksi/penghapusan lewat CP layanan.
  4. **Zero Hardcoded Domain & Isolasi File Sumber (`F-56`):** Memindahkan `public/assets/logo ebio/logo ebio.ai` ke `design-source/logo ebio.ai` (tidak ikut build/publik) dan menyatukan pembacaan domain lewat `src/lib/app-url.ts`: di **Production** (`NODE_ENV=production` non-Preview) menggagalkan build/runtime bila `NEXT_PUBLIC_APP_URL` kosong/tidak valid; di **Vercel Preview** (`VERCEL_ENV=preview`) otomatis fallback ke `https://${VERCEL_URL}` bila `NEXT_PUBLIC_APP_URL` kosong; di **Development/Test** fallback ke `http://localhost:3000`.

---

### DEC-029 — Isolasi Catatan Pengembalian & Teks Bebas `ticket_events` + Anonimisasi 180 Hari (D8, D9 / `NEW-03`)

- **Tanggal:** 2026-12-16
- **Tahap:** Perbaikan Audit Ulang — R10 (`NEW-03`, Keputusan D8 & D9)
- **Status:** Ditetapkan (disetujui di Review Gate 1 — Opsi 1A)
- **Keputusan:**
  1. **D8 — Catatan kondisi pengembalian tidak pernah tampil publik:** `completeInventoryReturn()` hanya menyimpan catatan kondisi pada `loans.return_condition_note` (untuk pengurus di `/admin/inventaris`) dan mencatat kalimat netral (`"Barang telah dikembalikan beserta foto bukti."`) pada event `ticket_events` publik (`isPublic: true`).
  2. **D9 — Teks bebas peminta/admin tidak mencemari linimasa publik:** Seluruh `params.note` bebas pada `adminUpdateLoanStatus()` (`approve`, `mark_returned`, `cancel`) disimpan sebagai event `internal_note` (`isPublic: false`) terpisah dari event sistem netral publik (`isPublic: true`).
  3. **Anonimisasi 180 Hari pada `ticket_events.note` & `loans.return_condition_note`:** Cron retensi Step 1a ikut menganonimkan `loans.return_condition_note` serta `ticket_events.note` untuk seluruh tiket non-`retain_permanently` berstatus terminal > 180 hari (mencakup `internal_note` non-rotasi token, event `requester` non-`created`, dan event `status_changed` inventaris non-standar).

---

### DEC-030 — Penyimpanan Minimum Non-PII `sessionStorage` TTL 30 Menit (D10 / `NEW-07`)

- **Tanggal:** 2026-12-16
- **Tahap:** Perbaikan Audit Ulang — R10 (`NEW-07`, Keputusan D10)
- **Status:** Ditetapkan
- **Keputusan:**
  - `src/lib/submission-cache.ts` (versi 2) tidak lagi menyimpan payload pengajuan lengkap, NRP, nama/WA peminta, maupun `fullMessage` berisi PII di `sessionStorage`.
  - Data yang disimpan di `sessionStorage` dibatasi ketat hanya pada: kode tiket, jalur lacak (`/lacak/...`), nama & nomor WA CP layanan, serta pesan WhatsApp ringkas non-PII dengan TTL **30 menit** (`1.800.000 ms`, dipersingkat dari 2 jam).
  - Tombol **"Salin pesan lengkap"** hanya membaca `fullMessage` dari memori React selama halaman sukses belum dimuat ulang (hilang aman setelah reload/tutup tab).

---

### DEC-031 — Re-encode Gambar di Server (`sharp`) & Dukungan Unggahan HEIC iPhone di Browser (`heic2any`) (`NEW-06`)

- **Tanggal:** 2026-12-16
- **Tahap:** Perbaikan Audit Ulang — R10 (`NEW-06`)
- **Status:** Ditetapkan (disetujui di Review Gate 2)
- **Keputusan:**
  1. **Server (`src/modules/inventory/storage.ts`):** Memasang dependensi `sharp` untuk mendekode piksel secara ketat (`failOn: "error"`), menolak file polyglot/korup/terpotong (seperti JPEG+ZIP/HTML), menerapkan auto-orientasi `.rotate()`, membatasi sisi panjang maks `1600px`, serta melakukan re-encode bersih tanpa `.withMetadata()` agar seluruh metadata EXIF/XMP/GPS/ICC pada JPEG, PNG, maupun WebP hilang total.
  2. **Browser (`src/lib/image-compress.ts`, `inventory-portal.tsx`, `inventory-manager.tsx`):** Memperluas atribut `accept` agar mencakup `.heic`/`.heif` (`image/heic`, `image/heif`) dan menambahkan fallback lazy-load `import("heic2any")` di browser ketika dekoder `<img>` bawaan gagal membaca berkas HEIC/HEIF dari iPhone sebelum dikompresi ke JPEG.

---

### DEC-032 — Penguncian `/admin/pengaturan` & `/admin/telegram` Khusus Admin Penuh + Pengetatan RLS (D11 / `NEW-10`)

- **Tanggal:** 2026-12-16
- **Tahap:** Perbaikan Audit Ulang — R10 (`D11` / `NEW-10`)
- **Status:** Ditetapkan (disetujui di Review Gate 3)
- **Keputusan:**
  1. **UI & GET API Khusus Admin Penuh:** Halaman `/admin/pengaturan` dan `/admin/telegram` dijaga `requireAdminPage({ superAdminOnly: true })` (mengarahkan `operator` ke `/akses-ditolak?reason=admin_only`), tautannya disembunyikan di `AdminNavBar` dan `/admin` bagi `operator`, serta `GET /api/admin/admins`, `GET /api/admin/settings`, dan `GET /api/admin/telegram/routing` diperketat menjadi `requireAdminApi({ superAdminOnly: true })`.
  2. **Pengetatan RLS Postgres (`src/db/rls.sql`):** Seluruh mutasi tabel `tickets` dan penghapusan foto bukti `inventory-proofs` dijalankan khusus lewat server (Drizzle / `service_role`). Grant tulis `UPDATE`/`DELETE` dan policy `tickets_update_admin` + `tickets_delete_super_admin` pada `public.tickets` serta policy `inventory_proofs_admin_delete` pada `storage.objects` dihapus. Policy `SELECT` pada `public.admins`, `public.settings`, dan `public.telegram_notifications` diperketat dari `private.is_admin()` menjadi `private.is_super_admin()`.

---

### DEC-033 — Minimisasi Data Ekspor CSV: Tanpa Kontak/NRP untuk Semua Peran & `Catatan Kondisi` Khusus Admin Penuh (D12)

- **Tanggal:** 2026-12-17
- **Tahap:** Pra-R11 (Keputusan D12 — dikoreksi demi prinsip minimisasi data)
- **Status:** Ditetapkan
- **Alasan (Koreksi Prinsip Minimisasi Data):**
  - Ekspor CSV (`GET /api/admin/export/tickets` dan `GET /api/admin/export/loans`) sebelumnya memang tidak pernah memuat nomor WA/kontak maupun NRP peminta. Menambahkan kolom kontak/NRP untuk admin penuh justru memperluas permukaan paparan PII secara tidak perlu (karena salinan CSV mudah diunduh, dibagikan, atau tersimpan lama di perangkat lokal pengurus).
  - Oleh karena itu, prinsip yang dikunci adalah **tidak ada peran mana pun** (`operator` maupun `admin` penuh) yang memperoleh kolom kontak/WA atau NRP di ekspor CSV; `queryAdminTickets` tidak pernah mengambil kolom `payload` untuk keperluan daftar maupun ekspor.
- **Keputusan:**
  1. **`GET /api/admin/export/tickets`:** Baik `operator` maupun `admin` penuh menerima tepat 11 kolom operasional (`Kode Tiket`, `Layanan`, `Status`, `Departemen`, `Judul / Kegiatan`, `Penanggung Jawab`, `Penangani CP`, `Batas Tanggal`, `Tahan Data`, `Tanggal Masuk (UTC)`, `Tanggal Selesai (UTC)`) — **nol** kolom WA, kontak, NRP PJ, maupun NRP Ketupel.
  2. **`GET /api/admin/export/loans`:** Tidak memuat kolom kontak/WA peminjam bagi peran mana pun. Kolom teks bebas `Catatan Kondisi` (`loans.return_condition_note`, selaras D8) dibatasi **khusus `admin` penuh** (10 kolom, menampilkan `(dianonimkan)` bila tiket/pinjaman telah melewati retensi 180 hari); `operator` menerima 9 kolom operasional tanpa `Catatan Kondisi`.

---

## Ringkasan Status Seluruh Tahap

- **Tahap 1A–1B:** Inisialisasi, skema 13 tabel + RLS, Google OAuth + whitelist, Design System & Beranda — **Selesai**
- **Tahap 2:** Modul URL Shortener, redirect `/[slug]`, QR hitam-putih, rate limiter Postgres — **Selesai**
- **Tahap 3:** Engine form dinamis, Permintaan Surat (`SRT`) & pelacakan bebas PII `/lacak/[kode]` — **Selesai**
- **Tahap 4:** Integrasi Bot Telegram opsional, outbox/retry queue, tombol inline `Ambil`/`Selesai` — **Selesai**
- **Tahap 5:** Modul Kreatif MEDFO — Request Desain (`DSN`) & Konsul Desain (`KSL`) — **Selesai**
- **Tahap 6:** Modul Inventaris E-BIO — katalog visual, anti-overbooking `FOR UPDATE`, kompresi foto & storage privat — **Selesai**
- **Tahap 7:** Admin Panel lengkap, pengaturan tanpa coding, rekap CSV aman & cron retensi data + optimasi latensi (`DEC-018`) — **Selesai**
- **Tahap 8:** Audit awal, hardening, PWA/OG — **Selesai (ditindaklanjuti perbaikan Fase 2 R1–R10; `HANDOVER.md` berstatus Draft hingga akun organisasi & uji pulih diisi manusia)**
- **Fase 2 Perbaikan (R1–R10):** Harness tes & CI Linux (`R1`), Akses & input (`R2`), Inventaris (`R3`), Retensi & privasi (`R4`), Anti-penyalahgunaan & token pelacakan (`R5a`–`R5b`), Telegram (`R6`), Filter SQL/CSV & isolasi catatan (`R7b`), Ketahanan, backup, pemantauan & serah terima (`R7`), UX, A11y, optimasi ikon & kontras (`R8`), Polish Minimalis D7 (`R8b`), Audit Ulang Independen (`R9`), serta Penutupan Seluruh 13 Temuan Baru `NEW-01`–`NEW-13`, `F-28`, & `D11` disertai uji mutasi (`R10`) — **Selesai**

---

## Ringkasan Status 56 Temuan Audit (`F-01` s.d. `F-56`) & Temuan R9 (`NEW-01`–`NEW-13`) — Pasca-R10

Salinan lengkap beserta bukti berada di `audit/status-temuan.md` (lokal, tidak di-commit). Ringkasan status & keputusan eksplisit per 2026-12-16 (seluruh R1–R10 selesai):

| ID       | Tingkat | Status                                                                            | Commit / Rencana / Keputusan Eksplisit                                                                                                                                                                                           |
| -------- | :-----: | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **F-01** | Kritis  | Ditutup                                                                           | `e45d3de` (`getSafeRedirectPath`)                                                                                                                                                                                                |
| **F-02** | Kritis  | Ditutup                                                                           | `4dca787` (`superAdminOnly` + scanner route admin)                                                                                                                                                                               |
| **F-03** | Kritis  | Ditutup                                                                           | `ad528ca`, `22fa42f` (verifikasi D2, `FOR UPDATE`, lockout 5/tiket & 30/IP)                                                                                                                                                      |
| **F-04** | Kritis  | Ditutup                                                                           | `d7818f3`, `543a931` (re-encode `sharp` tolak polyglot & hapus EXIF/XMP/GPS JPEG/WebP, HEIC browser `heic2any`, batas 2 MB/3 MB)                                                                                                 |
| **F-05** | Kritis  | Ditutup                                                                           | `888d737` (pinjaman `overdue` tetap menahan stok)                                                                                                                                                                                |
| **F-06** | Kritis  | Ditutup                                                                           | `b4f546c` (Step 4 terminal + `completed_at` + guard pinjaman aktif, D6)                                                                                                                                                          |
| **F-07** | Kritis  | Ditutup (kode & runbook); uji pulih manusia                                       | `1971b2d`, `42398d6` (GitHub Actions `pg_dump` AES-256 Session Pooler IPv4, peran `ebio_backup_ro`, repo Private, Storage export, allowlist)                                                                                     |
| **F-08** | Kritis  | Ditutup (dok & panduan); isi akun manusia                                         | `69ad3a1` (`HANDOVER.md` berstatus Draft, tanda `[TINDAKAN MANUSIA]`, panduan pindah repo akun resmi E-BIO D4)                                                                                                                   |
| **F-09** | Tinggi  | Ditutup                                                                           | `50f7c6c` (Opsi a `DEC-021`, matriks transisi, guard retensi)                                                                                                                                                                    |
| **F-10** | Tinggi  | Ditutup                                                                           | `f4766c6` (anonimisasi & purge `telegram_notifications` > 180 hari)                                                                                                                                                              |
| **F-11** | Tinggi  | Ditutup                                                                           | `3c53018`, `45cb20c` (`isPii`/`publicSummary` wajib boolean + `loans.note` + D8/D9 isolasi `return_condition_note` & anonimisasi `ticket_events.note` 180 hari)                                                                  |
| **F-12** | Tinggi  | Ditutup                                                                           | `bd137c9`, `f6a9188`, `52dd511` (hapus foto pra-purge + rekonsiliasi paginasi offset 3 pengaman + validasi/rollback `PATCH items/[id]`)                                                                                          |
| **F-13** | Tinggi  | Ditutup                                                                           | `59192bb`, `cead043` (hapus Turnstile D1 + honeypot `_hp` tolak semua tipe non-kosong/non-`undefined`)                                                                                                                           |
| **F-14** | Tinggi  | Ditutup                                                                           | `3c03a85` (validasi URL/IP/FQDN/subdomain + `SYSTEM_RESERVED_SLUGS`)                                                                                                                                                             |
| **F-15** | Tinggi  | Ditutup                                                                           | `85f55c0`, `3872953`, `e7869f2`, `cb0ed1d` (`public_token` D3, 404 murni, fail-closed 503 HTML proxy, 30/5m & 60/5m, rotasi + sinkron outbox pending)                                                                            |
| **F-16** | Tinggi  | Ditutup (terbukti di Preview Vercel lewat uji manusia)                            | `d6190d4`, `bb61060`, `acaddd6`, `656cddd`, `62bfd92` (IP `x-vercel-forwarded-for`, kuota global, alert 70%, pacing, Telegram `429`; **terbukti di Preview Vercel lewat uji manusia: spoof header tetap 429, uji dua IP lulus**) |
| **F-17** | Tinggi  | Ditutup                                                                           | `87ea3c7`, `cead043` (potong HTML Telegram & teks aman surrogate-safe, batch overdue, escape markdown WA & newline -> spasi kolom satu baris)                                                                                    |
| **F-18** | Tinggi  | Ditutup                                                                           | `93137bf` (tolak callback grup `enabled=false` & lintas-layanan)                                                                                                                                                                 |
| **F-19** | Tinggi  | Ditutup                                                                           | `93b9a1c`, `bffe6f1` (isolasi catatan internal dari event sistem publik, hapus `else if`, tes matriks 84 kombinasi)                                                                                                              |
| **F-20** | Tinggi  | Ditutup                                                                           | `49f44c0` (filter SQL admin sebelum `LIMIT`, paginasi, batas CSV 5.000 + header & baris/UI peringatan terpotong)                                                                                                                 |
| **F-21** | Tinggi  | Ditutup                                                                           | `94a6621` (`FOR UPDATE` cegah 0-admin) + `0e1841d` (panduan pemulihan darurat 0-admin di `HANDOVER.md`)                                                                                                                          |
| **F-22** | Tinggi  | Ditutup (kode & panduan); pasang monitor manusia                                  | `d915be2`, `3bb5848` (tolak `CRON_SECRET`/`IP_HASH_SALT` kosong/placeholder via `503` terisolasi, `/api/health` tetap `200`, Healthchecks)                                                                                       |
| **F-23** | Tinggi  | Ditutup                                                                           | `8f3e9e7` (kembalikan ring & outline `focus-visible` WCAG 2.4.7 pada `Button`, tile radio/checkbox/upload, & scanner otomatis)                                                                                                   |
| **F-24** | Tinggi  | Ditutup                                                                           | `c90f779`, `6109815`, `052a216`, `f7a6be6` (konfirmasi `sessionStorage` minimum non-PII D10 TTL 30 menit + salin pesan lengkap hanya dari memori + tombol `Buat pengajuan baru`)                                                 |
| **F-25** | Tinggi  | Ditutup                                                                           | `0e1841d` (lengkapi prosedur Ganti Domain 8 langkah, Transfer Bot 2FA/revoke, & offboarding grup CP di `HANDOVER.md`)                                                                                                            |
| **F-26** | Tinggi  | Ditutup (fondasi & CI)                                                            | `90819d7` s.d. R8b (harness Postgres+RLS, suite unit + integrasi + HTTP nyata + scanner CI Linux hijau)                                                                                                                          |
| **F-27** | Sedang  | Ditutup                                                                           | `c88c977` (`getPgErrorCode` dari `DrizzleQueryError.cause`)                                                                                                                                                                      |
| **F-28** | Sedang  | Ditutup                                                                           | `66b5b01` (tolak `POST /auth/signout` lintas-origin via `Origin` dan `Sec-Fetch-Site` -> `403`)                                                                                                                                  |
| **F-29** | Sedang  | Ditutup                                                                           | `b7a42c9`, `abfc8c2` ($O(1)$ `countWorkingDaysBetween` + 5.000-pair test)                                                                                                                                                        |
| **F-30** | Sedang  | Ditutup                                                                           | `78b75d7` (validasi kalender Gregorian + `safeDecodeURIComponent`)                                                                                                                                                               |
| **F-31** | Sedang  | Ditutup                                                                           | `78e488c` (tolak NUL/kontrol + strip BiDi override)                                                                                                                                                                              |
| **F-32** | Sedang  | Ditutup                                                                           | `50742eb` (sanitasi CSV setelah normalisasi spasi/CR/LF/zero-width)                                                                                                                                                              |
| **F-33** | Sedang  | Ditutup                                                                           | `7bf1ed0` (tolak IDN homograph / punycode `xn--` bawaan)                                                                                                                                                                         |
| **F-34** | Sedang  | Sebagian ditutup (`49f44c0`); dicatat di `HANDOVER.md` (pra-LPJ semester pertama) | Batas `23:59:59.999` selesai di `49f44c0`; sisa filter dini hari WIB dicatat di `HANDOVER.md` §3.9 (_kerjakan sebelum LPJ semester pertama_)                                                                                     |
| **F-35** | Sedang  | Ditutup                                                                           | `12250db`, `0b8db51`, `cb20eb9` (`/status` & `/id` grup CP aktif, `/id` onboarding admin grup via `getChatMember` fail-closed, DM `/id` diri sendiri, UI/API `telegram_user_id`)                                                 |
| **F-36** | Sedang  | Ditutup                                                                           | `97bc1c8` (stale recovery hormati `max_attempts` + manual retry tolak baris `sent`/`processing`)                                                                                                                                 |
| **F-37** | Sedang  | Ditutup                                                                           | `1bcbef6`, `ecb23e0` (retry oportunistik `after()` maks 5 baris & 5 detik, lease 15 detik, lepas `pending` saat terpotong, `DEC-025`)                                                                                            |
| **F-38** | Sedang  | Ditutup                                                                           | `9ee2b69`, `1fc940c` (guard urutan `editMessageText` + migrasi 100% `logSafeError` + redaksi URI Postgres/`IP_HASH_SALT`/`CRON_SECRET`/JWT/Bearer + tes pemindai repo)                                                           |
| **F-39** | Sedang  | Ditutup                                                                           | `4f1f0fe`, `920dc94` (`dryRun` + saklar bawaan AKTIF `dryRunOnly` + laporan admin)                                                                                                                                               |
| **F-40** | Sedang  | Ditutup                                                                           | `14a7f53` (breakdown perangkat/referrer + jangkar tengah malam WIB)                                                                                                                                                              |
| **F-41** | Sedang  | Ditutup                                                                           | `052a216`, `f7a6be6` (TTL profil PJ 30 hari, draft form 24 jam, konfirmasi `sessionStorage` non-PII 30 menit D10 + tombol `Hapus data tersimpan` di semua form)                                                                  |
| **F-42** | Sedang  | Ditutup (teks `/privasi`); tombol hapus mandiri pasca-rilis                       | `bbf4c84`, `b115bb3` (`/privasi` dinamis membaca `retention_policy` aktif + ISR revalidate, Supabase `ap-south-1` & Vercel, log Vercel, Telegram, `localStorage`/`sessionStorage`, CP)                                           |
| **F-43** | Sedang  | Sebagian ditutup (`d915be2`); sisa ditunda pasca-rilis                            | Fallback `IP_HASH_SALT` statis dihapus di R7 (`F-22`); filter bot & agregasi SQL `getLinkAnalytics` pasca-rilis                                                                                                                  |
| **F-44** | Sedang  | Ditutup                                                                           | `e66f0fd`, `056cf5b` (hapus `support_contact` dari UI/`DEFAULT_SETTINGS`/export tanpa migrasi; alert kuota deterministik `DEC-027`)                                                                                              |
| **F-45** | Sedang  | Ditutup                                                                           | `2fe441b` (debounce 350ms + `AbortController` + validasi tahun 4 digit tanggal inventaris, & dukungan tombol Back `popstate` pada wizard)                                                                                        |
| **F-46** | Sedang  | Ditutup                                                                           | `054019d` (`.gitattributes` LF + `.prettierignore` `audit/` & Google HTML)                                                                                                                                                       |
| **F-47** | Sedang  | Ditutup                                                                           | `2635dfa` (kompres `src/app/icon.png` ke `96×96` `2,9 KiB`, pisah `apple-icon.png` & `/icon-192.png`/`/icon-512.png` di manifest)                                                                                                |
| **F-48** | Sedang  | Ditutup (Keputusan D5)                                                            | `69ad3a1` (terima risiko Vercel Hobby non-komersial + rencana cadangan hosting VPS/Node di `HANDOVER.md` §2.2)                                                                                                                   |
| **F-49** | Sedang  | Ditutup                                                                           | `4847565`, `f9b8dd5`, `bf26d4c` (pisah DB dev/prod, panduan zero-to-admin + OAuth di `README.md`, `seed-runner.ts` + tes paritas)                                                                                                |
| **F-50** | Sedang  | Ditutup                                                                           | `fefeabd` (koreksi lokasi `Tahan Data`, catatan layar HP 360px, glosarium, hapus `PRD Bagian 11` & duplikat `DEC-009`–`DEC-011`)                                                                                                 |
| **F-51** | Rendah  | Ditunda (pasca-rilis)                                                             | 9 handler `catch`, NRP berspasi, `AbortController`, `htmlFor`, `email_confirmed_at`                                                                                                                                              |
| **F-52** | Rendah  | Ditunda (pasca-rilis)                                                             | Coercion `Boolean("false")` pada payload API manual                                                                                                                                                                              |
| **F-53** | Rendah  | Ditutup                                                                           | `1a028d2` (tampilkan `Label Kegiatan` shortener, hapus `priority` logo kecil, `poweredByHeader: false`, terjemah micro-label Inggris)                                                                                            |
| **F-54** | Rendah  | Ditunda (pasca-rilis)                                                             | Nama field `serverEnvSchema` di chunk klien (0 nilai secret bocor)                                                                                                                                                               |
| **F-55** | Rendah  | Ditutup                                                                           | `fefeabd`, `509d506`, `a379a89` (rasio kontras akurat di `DEC-010` & `/dev/styleguide`, penjaga otomatis larangan `text-gold-600` teks)                                                                                          |
| **F-56** | Rendah  | Ditutup                                                                           | `bf26d4c`, `b8b6485`, `c355cb8` (pindah `logo ebio.ai` ke `design-source/`, `app-url.ts` strict Production + Preview fallback `VERCEL_URL` + dev localhost, tes pemindai)                                                        |

### Ringkasan Penutupan 13 Temuan Audit Ulang (`NEW-01` s.d. `NEW-13`) — R10

| ID         |  Commit   | Ringkasan Penutupan & Bukti Mutasi                                                                                                    |
| ---------- | :-------: | ------------------------------------------------------------------------------------------------------------------------------------- |
| **NEW-01** | `cb20eb9` | `/id` onboarding admin grup (`getChatMember` fail-closed), `/id` DM diri sendiri, UI/API `telegram_user_id` super-admin-only          |
| **NEW-02** | `629e2fa` | Pre-check `db:migrate` bahasa Indonesia, `db:verify` wajib cek trigger `guard_ticket_public_token_change`, job CI DB kosong, dok      |
| **NEW-03** | `45cb20c` | D8/D9 (`DEC-029`): catatan kondisi pengembalian tak pernah publik, split catatan internal, anonimisasi 180h `ticket_events`, tes HTTP |
| **NEW-04** | `fc783d6` | Alert gagal `backup-db.yml` dibangun dengan `jq` + `curl --data-binary @file` (tanpa token di argv), terbukti via server echo lokal   |
| **NEW-05** | `1fc940c` | 100% `console.error` mentah diganti `logSafeError`, perluas redaksi URI Postgres/`IP_HASH_SALT`/`CRON_SECRET`/JWT/Bearer + pemindai   |
| **NEW-06** | `543a931` | Re-encode server `sharp` (tolak polyglot, strip EXIF/XMP/GPS JPEG & WebP) + konversi HEIC iPhone di browser `heic2any` (`DEC-031`)    |
| **NEW-07** | `f7a6be6` | D10 (`DEC-030`): `sessionStorage` hanya kode tiket, jalur lacak, WA CP, & pesan ringkas non-PII (TTL 30m); pesan lengkap memori saja  |
| **NEW-08** | `cb0ed1d` | `src/proxy.ts` DB `try/catch` fail-closed ke HTML `503` statis generik; pesan `503` konfigurasi tanpa nama env (log server saja)      |
| **NEW-09** | `e7869f2` | `rotate-token` perbarui token pada `telegram_notifications` `pending`, cek peran di service, & `try/catch` route handler              |
| **NEW-10** | `483a2d9` | D11 (`DEC-032`): `/admin/pengaturan`, `/admin/telegram`, GET API terkait khusus admin penuh + pengetatan RLS & grant `tickets`/proof  |
| **NEW-11** | `cead043` | Tolak `_hp` semua tipe non-kosong/non-`undefined`; escape markdown WA, newline -> spasi kolom satu baris, pemotongan surrogate-safe   |
| **NEW-12** | `52dd511` | `PATCH items/[id]` validasi & cek item sebelum unggah + rollback; rekonsiliasi paginasi offset + laporan jelas saat DB refs kosong    |
| **NEW-13** | `636ff44` | Paritas penuh `env.ts` ↔ `.env.example` ↔ `src/` (+ tes paritas), koreksi `HANDOVER.md`/`README.md`, `Cache-Control: no-store` proof  |

---

## Usulan Fitur Tambahan (Menunggu Pertimbangan)

_Belum ada usulan tambahan di luar PRD. Setiap usulan baru akan dicatat di sini beserta alasan dan estimasi biaya kompleksitasnya sebelum dikerjakan._
