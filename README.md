# Portal E-BIO v2

Portal layanan operasional dan pemendek tautan resmi **Organisasi E-BIO PENS** (_EEPIS Bidikmisi Organization_), dibangun sebagai pengganti terpadu `ebio.rf.gd` dan `sopebio.rf.gd`.

## Stack Teknis

- **Framework:** Next.js 16 (App Router) + TypeScript
- **UI & Animasi:** Tailwind CSS v4, shadcn/ui, Framer Motion, Lucide Icons
- **Database, Auth & Storage:** Supabase (PostgreSQL + RLS, Google OAuth, Private Storage)
- **ORM & Validasi:** Drizzle ORM + Zod (server-side validation)
- **Testing:** Vitest

## Dokumen Proyek

- [`PRD.md`](./PRD.md) — Spesifikasi produk dan tahapan pengembangan
- [`RINGKASAN.md`](./RINGKASAN.md) — Acuan data dan alur sistem lama
- [`AGENTS.md`](./AGENTS.md) — Aturan kerja proyek, keamanan, dan anti AI-slop
- [`DECISIONS.md`](./DECISIONS.md) — Catatan keputusan arsitektur, database, dan visual
- [`HANDOVER.md`](./HANDOVER.md) — Panduan serah terima non-teknis untuk pengurus berikutnya

## Menjalankan di Lokal

1. Salin `.env.example` menjadi `.env.local` lalu lengkapi kredensial Supabase dan database.
2. Instal dependensi dan jalankan migrasi + RLS + seed:
   ```bash
   npm install
   npm run db:migrate
   npm run db:rls
   npm run db:seed
   npm run db:verify
   ```
3. Jalankan server pengembangan:
   ```bash
   npm run dev
   ```
4. Verifikasi kualitas kode & tes:
   ```bash
   npm run typecheck
   npm run lint
   npm run test
   npm run build
   ```
