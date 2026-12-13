# AGENTS.md — Portal E-BIO v2

Panduan kerja dan aturan baku untuk engineer, desainer, maupun AI agent yang mengembangkan **Portal E-BIO v2** (portal layanan terpadu **E-BIO PENS**: URL Shortener + Layanan SOP).

Baca [`PRD.md`](./PRD.md) dan [`RINGKASAN.md`](./RINGKASAN.md) terlebih dahulu sebelum melakukan perubahan apa pun. `RINGKASAN.md` berfungsi sebagai acuan data dan alur sistem lama, bukan cetakan visual yang harus ditiru.

---

## 1. Stack Teknis

- **Framework:** Next.js (App Router) + TypeScript
- **Styling & UI:** Tailwind CSS, shadcn/ui, Framer Motion
- **Database, Auth & Storage:** Supabase (PostgreSQL, Google Auth, Private Storage)
- **ORM & Validasi:** Drizzle ORM + Zod (server-side validation wajib untuk semua input)
- **Deployment:** Vercel
- **Bahasa:**
  - **UI & copy pengguna:** Bahasa Indonesia (ramah, rapi, spesifik, tidak birokratis).
  - **Kode, tipe, schema, dan komentar:** Bahasa Inggris.

---

## 2. Prinsip Kerja

1. **Bertahap & terverifikasi:** Kerjakan satu tahap atau sub-tahap sekali. Setelah selesai, ringkas apa yang dibuat, keputusan penting, dan hal yang masih perlu konfirmasi.
2. **REVIEW GATE WAJIB (Database):** Sebelum menjalankan migrasi database ke Supabase atau mengubah struktur tabel inti, **wajib tampilkan rancangan skema (tabel, kolom, relasi, indeks, dan kebijakan RLS) dan tunggu persetujuan pengguna terlebih dahulu**. Mulai hari rilis pertama, migrasi destruktif memakai pola expand/contract dan wajib didahului backup.
3. **Batas kebebasan:**
   - **Tetap (jangan diubah tanpa persetujuan):** Tujuan produk, data yang dikumpulkan, alur tiket, keamanan, privasi data, dan stack utama.
   - **Bebas berkreasi:** Desain visual, struktur halaman, copywriting, animasi, urutan field, komponen UI, dan arsitektur internal.
4. **Ide tambahan transparan:** Jika ada ide fitur tambahan yang menyelesaikan masalah nyata, catat dulu di [`DECISIONS.md`](./DECISIONS.md) (apa, kenapa, biaya kompleksitas). Jangan menambah fitur diam-diam.
5. **Sederhana & mudah dirawat:** Selalu pilih solusi paling sederhana yang bisa dirawat pengurus non-teknis.
6. **Zero hardcode untuk konten operasional:** Semua konten yang sering berubah — departemen, jenis surat, CP per layanan, katalog barang, ID grup/topik Telegram, saklar persetujuan peminjaman, aturan retensi data, daftar admin, domain diblokir, dan slug dicadangkan — wajib tersimpan di database dan bisa diubah lewat admin panel.
7. **Keamanan & kerahasiaan:** Jangan pernah menulis secret, API key, token, atau connection string asli ke kode maupun chat. Gunakan environment variable dan selalu perbarui `.env.example`.
8. **Validasi server-side:** Semua endpoint, server action, dan form wajib divalidasi di server memakai Zod. Jangan pernah mengandalkan validasi klien saja.
9. **Mobile-first:** Uji tata letak di lebar layar `360px`. Mayoritas peminta mengakses portal dari ponsel.
10. **State lengkap & manusiawi:** Setiap layar wajib memiliki loading state, empty state, dan error state yang jelas, ramah, dan membantu dalam Bahasa Indonesia.

---

## 3. Aturan Visual & Anti AI-Slop

- **Identitas warna:** Berakar pada warna resmi logo E-BIO PENS — Biru Navy E-BIO (`#104A7B`) dan Kuning Emas E-BIO (`#F2CA13`), dengan aksen semantik yang selaras dari pita logo (merah `#CE1F49`, hijau `#61BD54`).
- **Dilarang keras:**
  - Gradien ungu-biru generik atau efek glassmorphism berlebihan di mana-mana.
  - Hero standar berisi judul besar + 3 kartu ikon yang identik.
  - Emoji dekoratif di setiap judul atau tombol.
  - Copy klise/kosong seperti _"Solusi inovatif untuk masa depan"_. Tulis teks yang langsung menjelaskan aksi dan konteks E-BIO.
  - Placeholder dummy seperti `"John Doe"` atau `"Lorem ipsum"`.
- **Wajib diterapkan:**
  - Pasangan tipografi heading + body yang dipilih dengan alasan yang terdokumentasi di `DECISIONS.md`.
  - Ritme layout, kontras, dan hierarki yang disengaja.
  - Mikro-interaksi fungsional (progress wizard, konfirmasi tiket, salin shortlink), bukan animasi dekoratif kosong.

### Prinsip Minimalis Teks

- Tampilkan hanya teks yang dibutuhkan untuk menyelesaikan tugas di layar itu. Jika sebuah teks dihapus dan pengguna tetap bisa menyelesaikan tugasnya tanpa salah, hapus teks itu.
- Dilarang: kalimat pengantar di bawah judul, tagline, deskripsi layanan, blok 'catatan', 'tips', atau 'info', estimasi menit baca atau waktu pengerjaan, badge dekoratif, penjelasan fitur yang sudah jelas dari labelnya, dan kalimat penutup basa-basi.
- Maksimal satu kalimat pendek (di bawah 12 kata) per judul atau seksi, hanya bila benar-benar perlu.
- Teks fungsional TETAP ADA: label field, pesan error yang menunjukkan cara memperbaiki, peringatan yang mencegah kesalahan nyata (mis. deadline kurang dari 3 hari kerja), petunjuk format singkat (mis. `00.00`), kode tiket dan langkah berikutnya di halaman sukses, serta informasi privasi yang wajib.
- Placeholder bukan pengganti label. Jangan menghapus label demi minimalis.
- Jangan mengganti teks yang dihapus dengan ikon atau dekorasi.
- Gaya: kalimat aktif, kata kerja di depan ('Kirim', 'Lacak'), tanpa kata sifat promosi.

---

## 4. Aturan Keamanan Supabase & Postgres

- Aktifkan **Row Level Security (RLS)** di setiap tabel pada skema `public`.
- Gunakan klausa `TO authenticated` / `TO anon` (jangan gunakan `auth.role()` yang sudah deprecated).
- Jangan pernah gunakan `user_metadata` untuk otorisasi admin; verifikasi admin dilakukan melalui tabel `admins` (whitelist email) pada layer server/policy.
- Jangan pernah membocorkan `SUPABASE_SERVICE_ROLE_KEY` ke client bundle (`NEXT_PUBLIC_*`).
- Foto bukti inventaris disimpan di bucket **privat** dan hanya diakses melalui signed URL untuk admin.
- Data klik shortlink menyimpan `ip_hash` (bukan IP mentah), dan halaman pelacakan publik `/lacak/[kode]` tidak boleh membocorkan kontak pribadi peminta.

---

## 5. Catatan Arsitektur & Keandalan Produksi

Pastikan setiap perubahan di masa mendatang tetap mematuhi pola yang sudah terverifikasi di produksi:

- **Singleton DB Pool & Supavisor (`src/db/index.ts`):** `postgres@4.x` memakai `prepare: false`, **`max_pipeline: 1`, `scheduler: false`** (WAJIB untuk Supavisor Transaction Pooler port `6543` agar tidak deadlock pada query paralel — lihat `DEC-020`), `query_timeout: 15`, dan wajib di-cache pada `globalThis` di mode dev maupun produksi (`DEC-018`). Gunakan single SQL batch upsert (seperti `setSettingValuesBatch`) atau single atomic CTE (seperti `recordLinkClick`) untuk operasi multi-tulis.
- **Caching Dinamis + Instant Invalidation (`src/lib/settings.ts`):** Pembacaan `public.settings` dikonsolidasi ke 1 query `unstable_cache` (tag `portal-settings`) dan halaman form `/sop/{surat,desain,konsul}` memakai ISR `revalidate = 300`. Setiap mutasi pengaturan admin wajib memanggil `invalidateSettingsCache()`.
- **Auth Guard Eksplisit (`src/lib/auth/admin.ts`, `src/proxy.ts`):** Seluruh halaman & API admin wajib memakai `requireAdminPage()` / `requireAdminApi()` di sisi server **sebelum** menjalankan query data (jangan hanya mengandalkan RLS). `src/proxy.ts` memakai `getClaims()` lokal agar navigasi cepat.
- **Kesiapan Ganti Domain:** Jangan pernah meng-hardcode domain (`ebio.my.id` atau `vercel.app`) di UI maupun pesan; selalu baca dari `NEXT_PUBLIC_APP_URL`.
- **Verifikasi Wajib Sebelum Push:** Jalankan `npm run format`, `npm run typecheck`, `npm run lint`, `npm run test`, dan `npm run build` hingga semua exit code `0`.

## 6. Dokumen Hidup yang Wajib Dipelihara

Setiap perubahan signifikan selesai, perbarui dokumen berikut bila relevan:

- [`DECISIONS.md`](./DECISIONS.md) — Catatan keputusan arsitektur, database, visual, dan usulan fitur beserta alasannya.
- [`HANDOVER.md`](./HANDOVER.md) — Panduan operasional non-teknis untuk serah terima ke pengurus E-BIO berikutnya.
- `.env.example` — Daftar lengkap seluruh environment variable yang dibutuhkan (tanpa nilai asli).

---

## 7. Aturan Pemanfaatan MCP untuk Desain UI & Verifikasi Visual

MCP desain/komponen (`shadcn`, `21st`, `magicui`, `figma_figma`) dan subagent `browser` (Chrome DevTools) dapat dimanfaatkan sebagai alat bantu dengan syarat ketat:

1. **Patuh Anti AI-Slop & Palet Resmi:** Jangan pernah menelan mentah-mentah gaya template, gradien generik, glassmorphism, atau efek dekoratif berlebih dari hasil MCP. Seluruh komponen wajib disesuaikan ke token warna resmi E-BIO (`DEC-002` & `DEC-010`).
2. **Jaga Stack Tetap Ringan:** Tetap gunakan Tailwind CSS v4 + shadcn/ui + Framer Motion tanpa menambah library UI berat di luar kebutuhan.
3. **Verifikasi Visual Wajib:** Setiap selesai membangun atau memodifikasi halaman UI baru, uji tampilan secara nyata di lebar mobile **`360px`** dan desktop (`1280px`) sebelum melapor selesai.
4. **Isolasi Profil Chrome Pengujian:** Uji browser memakai profil Chrome khusus pengujian tanpa akun login (misalnya `--user-data-dir` sementara terisolasi). Jangan meminta pengguna mengizinkan remote debugging pada profil utamanya.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
