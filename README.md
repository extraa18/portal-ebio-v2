# Portal E-BIO PENS

Portal layanan operasional dan pemendek tautan resmi **Organisasi E-BIO PENS** (_EEPIS Bidikmisi Organization_). Menyatukan **URL Shortener + QR Code**, **Permintaan Surat (`SRT`)**, **Request Desain (`DSN`)**, **Konsul Desain (`KSL`)**, **Inventaris E-BIO (`INV`)**, pelacakan status publik bebas PII (`/lacak/[kode]`), integrasi opsional **Bot Telegram**, dan **Admin Panel tanpa coding** dalam satu aplikasi terpadu.

## Stack Teknis

- **Framework:** Next.js 16 (App Router, Turbopack, `src/proxy.ts`) + React 19 + TypeScript
- **Styling & UI:** Tailwind CSS v4, shadcn/ui, Framer Motion, Lucide Icons
- **Database, Auth & Storage:** Supabase (PostgreSQL + RLS penuh pada 13 tabel, Google OAuth + whitelist `admins`, Storage publik katalog & privat bukti pengembalian)
- **ORM & Validasi:** Drizzle ORM (`postgres.js`, `prepare: false` untuk Supavisor port 6543) + Zod (server-side validation pada seluruh input)
- **Testing & Kualitas:** Vitest, ESLint, Prettier, TypeScript strict mode
- **Hosting & Cron:** Vercel (region `bom1` Mumbai — sezona dengan Supabase `ap-south-1` — + 2 cron harian di `vercel.json`)

## Dokumen Penting

| Dokumen                          | Kegunaan                                                                                                                                           |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`HANDOVER.md`](./HANDOVER.md)   | **Panduan serah terima non-teknis** untuk pengurus E-BIO (operasional harian, ganti CP/admin, ganti domain 5 menit, bot Telegram, troubleshooting) |
| [`AGENTS.md`](./AGENTS.md)       | Aturan kerja, arsitektur, keamanan, dan anti AI-slop untuk developer & AI agent berikutnya                                                         |
| [`DECISIONS.md`](./DECISIONS.md) | Log keputusan arsitektur, database, visual, performa, dan audit (`DEC-001` s/d `DEC-026`)                                                          |
| [`PRD.md`](./PRD.md)             | Spesifikasi produk dan tahapan pembangunan                                                                                                         |
| [`RINGKASAN.md`](./RINGKASAN.md) | Referensi data dan alur sistem lama (`ebio.rf.gd` & `sopebio.rf.gd`)                                                                               |
| [`.env.example`](./.env.example) | Daftar seluruh environment variable yang dibutuhkan (tanpa secret asli)                                                                            |

## Menjalankan dari Nol Hingga Admin Pertama Bisa Login

Ikuti langkah berurutan ini pada mesin bersih (selalu gunakan proyek **Supabase Development**, bukan produksi):

1. **Siapkan proyek Supabase & Storage bucket:**
   - Buat proyek Supabase (region `ap-south-1` Mumbai), lalu buat 2 bucket di menu **Storage**:
     - `inventory-catalog` (Public, batas 2 MB)
     - `inventory-return-proofs` (Private, batas 3 MB)
2. **Prasyarat Supabase Auth & Google OAuth (wajib agar tombol login `/admin` berfungsi):**
   - **Supabase → Authentication → Providers → Email:** **MATIKAN** pendaftaran Email/Password (portal hanya mengizinkan login Google OAuth + whitelist `public.admins`).
   - **Google Cloud Console → Google Auth Platform → Clients:** buat **OAuth 2.0 Client ID** bertipe _Web application_, lalu masukkan **Authorized redirect URI**:
     ```
     https://<PROJECT_REF_SUPABASE>.supabase.co/auth/v1/callback
     ```
     Pastikan pada menu **Audience**, status disetel ke **In production** (atau tambahkan email penguji pada _Test users_ khusus proyek dev).
   - **Supabase → Authentication → Providers → Google:** aktifkan provider Google, lalu tempel **Client ID** dan **Client Secret** dari Google Cloud Console.
   - **Supabase → Authentication → URL Configuration:**
     - **Site URL:** `http://localhost:3000` (untuk lokal) atau URL domain produksi.
     - **Redirect URLs:** tambahkan `http://localhost:3000/auth/callback` (dan `https://<domain-produksi>/auth/callback` saat deploy).
3. **Buat `.env.local` dari `.env.example`:**
   - Salin `.env.example` menjadi `.env.local`, lalu isi seluruh kredensial Supabase dev (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL` port `6543`, `DIRECT_URL` port `5432`).
   - **Buat secret acak asli** untuk `IP_HASH_SALT` dan `CRON_SECRET` (mis. `openssl rand -hex 32`) — kode menolak nilai kosong atau placeholder contoh.
   - **WAJIB ganti `SEED_INITIAL_ADMIN_EMAIL`** dari `ebio.pens@example.com` menjadi **alamat email Google asli milikmu** (dan isi `SEED_INITIAL_ADMIN_NAME`). Jika dibiarkan nilai contoh, `db:seed` tidak akan membuat akun admin pertama (`0` admin) dan menampilkan peringatan.
4. **Instal dependensi dan inisialisasi database + admin pertama:**
   ```bash
   npm install
   npm run db:migrate
   npm run db:rls
   npm run db:seed
   npm run db:verify
   ```
   Pastikan output `npm run db:seed` menampilkan `active super-admins: 1` (bukan `0`), dan `npm run db:verify` lulus pada seluruh 13 tabel RLS, trigger penjaga `guard_ticket_public_token_change`, serta 2 bucket Storage.
   > **Urutan wajib go-live & catatan migrasi `0001_add_ticket_public_token.sql`:** Selalu jalankan berurutan `npm run db:migrate` → `npm run db:rls` → `npm run db:seed` → `npm run db:verify` (`db:verify` otomatis gagal jika trigger `guard_ticket_public_token_change` dari `db:rls` belum terpasang). Migrasi `0001` menambahkan `public_token text NOT NULL` secara langsung; skrip pre-check akan menghentikan `db:migrate` jika tabel `public.tickets` sudah memiliki baris tanpa kolom `public_token`. Jika kamu ragu apakah data tersebut penting, **wajib buat pencadangan (`pg_dump` / backup) terlebih dahulu**. Perintah `TRUNCATE public.tickets CASCADE;` **HANYA** boleh dijalankan pada database pengembangan/uji yang berisi data uji coba (bukan data produksi).
5. **Jalankan server pengembangan & uji login admin pertama:**
   ```bash
   npm run dev
   ```
   Buka `http://localhost:3000/admin` → klik **Masuk dengan Akun Google** memakai email yang kamu isi di `SEED_INITIAL_ADMIN_EMAIL` → pastikan langsung masuk ke Dashboard Admin berstatus **Admin Penuh**.
6. **Verifikasi penuh sebelum commit/push:**
   ```bash
   npm run format:check
   npm run typecheck
   npm run lint
   npm run test
   npm run test:integration
   npm run build
   ```

## Memisahkan Database Development dari Produksi

Jangan pernah mengarahkan `.env.local` ke proyek Supabase produksi agar uji lokal, migrasi, atau skrip seed tidak mengubah data nyata.

1. **Buat proyek Supabase kedua** khusus development/staging (misalnya `ebio-portal-dev`, region `ap-south-1` Mumbai). Di paket gratis Supabase, satu akun dapat memiliki hingga 2 proyek aktif.
2. **Buat dua bucket Storage** di proyek development:
   - `inventory-catalog` (Public, batas 2 MB)
   - `inventory-return-proofs` (Private, batas 3 MB)
3. **Isi `.env.local` hanya dengan kredensial proyek development** (dari _Project Settings → Database_ dan _API_):
   - `NEXT_PUBLIC_APP_URL=http://localhost:3000`
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` milik proyek dev
   - `DATABASE_URL` (Transaction Pooler port `6543`) dan `DIRECT_URL` (Direct/Session port `5432`) milik proyek dev
   - `IP_HASH_SALT` dan `CRON_SECRET` acak berbeda dari produksi (misalnya lewat `openssl rand -hex 32`)
   - Kosongkan `TELEGRAM_BOT_TOKEN` atau gunakan bot & grup uji terpisah agar notifikasi dev tidak masuk ke grup CP asli
4. **Inisialisasi skema, RLS, dan data awal di proyek development:**
   ```bash
   npm run db:migrate
   npm run db:rls
   npm run db:seed
   npm run db:verify
   ```
   Seluruh skrip ini idempoten dan aman dijalankan ulang tanpa menimpa pengaturan yang sudah diubah di admin dev.
5. **Konfigurasi Google OAuth lokal (opsional jika menguji login admin):** tambahkan `http://localhost:3000/auth/callback` pada _Authentication → URL Configuration → Redirect URLs_ di proyek Supabase dev.
6. **Catatan tes otomatis:** `npm run test:integration` selalu membuat database PostgreSQL sementara lokal/CI (`TEST_DATABASE_URL`) dan tidak pernah membaca atau mengubah database di `.env.local`.

## Daftar Skrip `package.json`

- `npm run dev` — Menjalankan server pengembangan lokal (`http://localhost:3000`).
- `npm run build` / `npm run start` — Membangun dan menjalankan bundle produksi.
- `npm run typecheck` — Pemeriksaan tipe TypeScript (`tsc --noEmit`).
- `npm run lint` — Pemeriksaan ESLint.
- `npm run format` — Merapikan seluruh file dengan Prettier.
- `npm run test` — Menjalankan seluruh unit test Vitest (`src/**/*.test.ts`).
- `npm run db:migrate` — Menerapkan migrasi skema Drizzle ke database (`DIRECT_URL`).
- `npm run db:rls` — Menerapkan seluruh kebijakan RLS, trigger, dan storage policies (`src/db/rls.sql`).
- `npm run db:seed` — Mengisi nilai bawaan tabel `settings`, counter tiket, dan admin awal (idempoten).
- `npm run db:verify` — Menguji koneksi pooler, 13 tabel + 35 policy RLS, isolasi anon, dan bucket storage.

## Pemantauan & Cron Otomatis

- **Health Check:** `GET /api/health` memverifikasi respons aplikasi dan koneksi database (`Cache-Control: no-store`).
- **Cron Harian (`vercel.json`, terproteksi `CRON_SECRET`):**
  - `01:00 UTC` (08:00 WIB) → `/api/cron/inventory-overdue` (pengingat pinjaman inventaris terlambat + pemulihan antrean Telegram gagal).
  - `02:00 UTC` (09:00 WIB) → `/api/cron/retention` (anonimisasi kontak 180 hari, hapus foto bukti 90 hari, rollup klik 365 hari, hapus tiket lama 730 hari dengan menghormati saklar _Tahan Data_, dan bersihkan `rate_limits`).
