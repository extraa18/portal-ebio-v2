# PRD + Prompt Agent: Portal E-BIO v2

Dokumen ini punya dua bagian: **PRD** (apa yang dibangun dan kenapa) dan **Prompt per tahap** (untuk Antigravity). Tempel PRD ke repo sebagai `PRD.md`, lalu pakai prompt satu per satu.

---

# BAGIAN A: PRD

## 1. Ringkasan

Portal terpadu E-BIO PENS yang menggabungkan **URL Shortener** dan **layanan SOP** (Surat, Request Desain, Konsul Desain, Inventaris) dalam satu situs. Pengganti `ebio.rf.gd` dan `sopebio.rf.gd`.

**Masalah utama yang diselesaikan:**

1. Pesan WhatsApp ke CP acak, tidak berformat, susah dibaca dan dilacak.
2. Tidak ada database. Chat adalah satu-satunya arsip, jadi permintaan mudah hilang.
3. Tampilan kaku, form panjang, terasa 'biasa saja'.
4. Hosting gratis rf.gd segera habis.

**Prinsip produk:**

- Peminta cukup isi form sekali, CP menerima pesan rapi, data tetap tersimpan.
- Pengurus berikutnya yang tidak teknis bisa mengelola tanpa menyentuh kode.
- Terlihat punya karakter, bukan template AI.

## 2. Pengguna

| Peran | Siapa | Kebutuhan utama |
| --- | --- | --- |
| **Peminta** | Pengurus departemen, panitia kegiatan | Mengajukan layanan cepat dari HP, tahu statusnya, tidak perlu akun |
| **CP / Operator** | Sekre, anggota MEDFO, PJ inventaris | Menerima permintaan terbaca jelas, tahu siapa yang menangani, ubah status |
| **Admin** | Kadep Medfo / pengurus teknis | Atur CP, daftar departemen, jenis surat, katalog barang tanpa coding |
| **Pengunjung shortlink** | Publik | Redirect cepat |

## 3. Ruang lingkup

### Wajib (v1)

- Shortener dengan dashboard, statistik klik, QR code.
- Form Permintaan Surat, Request Desain, Konsul Desain.
- Kode tiket + halaman pelacakan status publik.
- Notifikasi **Telegram** ke grup CP + tombol `wa.me` dengan pesan terformat.
- Inventaris: katalog, pinjam, kembali (foto bukti), riwayat.
- Admin panel (login Google, whitelist email).

### Setelah v1 (nice to have)

- Pengingat otomatis barang belum kembali.
- Rotasi / jadwal piket CP.
- Ekspor rekap ke Google Sheets / CSV.
- Dark mode penuh, PWA (bisa di-install di HP).

### Di luar lingkup

- Login untuk peminta.
- Pembayaran, chat realtime, aplikasi native.
- WhatsApp API tidak resmi (risiko blokir nomor).

## 4. Fitur per modul

### 4.1 Shortener

- Input URL tujuan + alias opsional (alfanumerik dan tanda hubung). Cek ketersediaan alias saat mengetik.
- Alias otomatis acak jika dikosongkan.
- Daftar slug yang dicadangkan (`admin`, `sop`, `api`, dst.) tidak boleh dipakai.
- Dashboard (admin): daftar tautan, edit tujuan, nonaktifkan, hapus, cari.
- Statistik: total klik, klik per hari, perangkat, sumber (referrer). IP tidak disimpan mentah (hash saja).
- QR code otomatis hitam-putih standar (kontras maksimal), bisa diunduh PNG/SVG.
- Perlindungan penyalahgunaan: rate limit per IP, tolak URL tujuan ke domain yang diblokir, validasi skema `http/https`.
- Opsional: tanggal kedaluwarsa tautan.

### 4.2 Engine Form SOP (dipakai Surat, Request Desain, Konsul)

Semua form dibuat dari **definisi field berbasis konfigurasi**, bukan HTML tulis tangan, supaya mudah diubah di tengah jalan.

- Wizard bertahap (2 sampai 4 langkah) dengan progress dan simpan draft di browser.
- Ingat data terakhir (departemen, nama PJ, kontak) di `localStorage`.
- Validasi: format nomor HP, NRP, deadline tidak boleh di masa lalu, peringatan jika deadline terlalu mepet (kurang dari 3 hari kerja).
- Setelah submit: halaman sukses berisi kode tiket, ringkasan, tombol **Kirim ke WA CP**, **Salin pesan**, dan **Lacak status**.

**Field mengikuti `RINGKASAN.md`** (departemen, jenis surat, nama kegiatan, dst.). Agent boleh menyusun ulang urutan, mengelompokkan, atau mengganti tipe input (mis. tile, segmented control, date picker) asal data yang terkumpul setara atau lebih baik.

### 4.3 Tiket dan Pesan Terformat

- Kode tiket: `SRT-0142`, `DSN-0031`, `KSL-0009`, `INV-0075` (prefix per layanan, nomor urut).
- Status: `Baru`, `Diproses`, `Selesai`, `Ditolak`, `Dibatalkan`. Tiap perubahan dicatat (siapa, kapan).
- Pesan dibuat dari **template per layanan** dengan urutan field tetap, label tebal, tanggal manusiawi (`Sab, 20 Des 2026`), emoji hanya sebagai penanda seksi.
- Pelacakan publik: `/lacak/SRT-0142` menampilkan status dan riwayat singkat (tanpa data sensitif).
- Jika data berisi kontak pribadi, halaman publik hanya menampilkan ringkasan.

### 4.4 Notifikasi Telegram

- Semua tiket masuk ke satu grup Telegram CP yang mengaktifkan Topics. Bot mengirim ke topik sesuai layanan (Surat, Desain, Konsul, Inventaris). ID grup dan topik disimpan per layanan di pengaturan, jadi grup bisa dipecah kelak tanpa mengubah kode.
- Pesan berisi ringkasan terformat + tombol inline: **Ambil** (claim), **Selesai**, **Buka di admin**.
- Saat CP menekan **Ambil**, pesan diperbarui menampilkan nama penangani dan status menjadi `Diproses`.
- Gagal kirim tidak boleh menggagalkan submit. Tiket tetap tersimpan dan ada antrean coba ulang.

### 4.5 Inventaris

- Katalog barang: nama, kategori, stok total, foto, kondisi.
- Peminjaman multi-barang dengan jumlah. Stok tersedia terhitung otomatis.
- Cegah peminjaman melebihi stok pada rentang tanggal yang sama. Peminjaman tidak butuh approval: langsung berstatus Dipinjam, dan PJ inventaris bisa membatalkannya dari admin (status Dibatalkan). Pengaturan 'Peminjaman butuh persetujuan' disediakan, default mati.
- Pengembalian: pilih pinjaman aktif, data terisi otomatis, upload foto bukti (dikompres di browser, tanpa penolakan karena ukuran), catatan kondisi.
- Riwayat transaksi dengan filter. Foto disimpan di storage privat, tampil lewat tautan bertanda tangan untuk admin.
- Pengingat: barang melewati tanggal kembali dikirim ke Telegram.

### 4.6 Admin Panel

- Login Google, hanya email dalam whitelist.
- Daftar semua tiket: filter layanan, status, departemen, rentang tanggal, pencarian.
- Detail tiket: semua data, ubah status, catatan internal, tombol balas via WA.
- **Pengaturan yang bisa diubah tanpa coding:** daftar departemen, jenis surat, kontak CP per layanan, ID grup dan topik Telegram, saklar persetujuan peminjaman, masa simpan data, daftar admin, template pesan (opsional), katalog barang, slug yang dicadangkan.
- Rekap: jumlah tiket per bulan, rata-rata waktu selesai, barang paling sering dipinjam.

## 5. Model data (usulan, agent boleh menyempurnakan)

```text
settings        key, value(jsonb)            -- departemen, jenis surat, CP, dsb.
admins          email, name, role
tickets         id, code, service, status, payload(jsonb), requester_name,
                requester_contact, department, assigned_to, created_at, updated_at
ticket_events   id, ticket_id, type, actor, note, created_at
links           id, slug, target_url, created_by, expires_at, active, created_at
link_clicks     id, link_id, clicked_at, device, referrer, ip_hash
inventory_items id, name, category, stock_total, photo_url, condition, active
loans           id, ticket_id, borrower_name, purpose, borrow_date, due_date,
                returned_at, return_photo_url, note, status
loan_items      id, loan_id, item_id, qty
```

Catatan: `payload` bertipe JSON agar menambah/mengubah field form tidak perlu migrasi database. Validasi tetap ketat di sisi server dengan Zod.

## 6. Kebutuhan non-fungsional

- **Mobile-first.** Mayoritas peminta membuka dari HP. Uji di lebar 360px.
- **Cepat.** Redirect shortlink di bawah 200 ms. Halaman form tidak memuat library berat tanpa alasan.
- **Aman.** Validasi server, rate limit, proteksi spam (honeypot atau Turnstile), RLS di Supabase, tidak ada secret di kode.
- **Mudah dirawat.** Satu repo, satu bahasa, layanan terkelola, tanpa server yang harus diurus.
- **Aksesibel.** Kontras cukup, bisa dipakai keyboard, label form jelas, ukuran tap nyaman.
- **Bahasa UI:** Indonesia, nada ramah tapi rapi, bukan kaku birokratis.

## 7. Arah visual dan 'anti AI slop'

**Identitas:** biru dan kuning E-BIO, logo organisasi yang sudah ada. Selebihnya **bebas berkreasi**.

**Hindari (ciri khas tampilan generik AI):**

- Gradien ungu-biru, kartu kaca (glassmorphism) di semua tempat.
- Hero dengan judul besar + tiga kartu ikon yang sama.
- Emoji di setiap judul dan tombol.
- Copy kosong seperti 'Solusi inovatif untuk masa depan'. Tulis teks yang spesifik dan berguna.
- Font default tanpa pertimbangan, bayangan dan sudut membulat seragam di semua elemen.
- Placeholder dan data dummy bergaya 'John Doe'.

**Dorong:**

- Tipografi yang punya karakter (pasangan heading dan body yang disengaja).
- Komposisi dan ritme layout yang tidak simetris sempurna, grid yang terasa dirancang.
- Mikro-interaksi yang bermakna (progress wizard, konfirmasi tiket, transisi antar langkah), bukan animasi dekoratif.
- Ilustrasi atau elemen grafis ringan yang konsisten dengan identitas E-BIO.
- Empty state, loading state, dan error state yang ditulis dan didesain, bukan default.
- Keputusan desain yang bisa dijelaskan alasannya.

## 8. Kebebasan agent

| Kategori | Aturan |
| --- | --- |
| **Tetap (jangan diubah tanpa tanya)** | Tujuan produk, data yang harus terkumpul, alur tiket, privasi data, keamanan, stack utama |
| **Bebas** | Desain visual, struktur halaman, copywriting, animasi, urutan field, komponen UI, nama internal, struktur folder |
| **Boleh diusulkan** | Fitur tambahan yang menyelesaikan masalah nyata. Catat di `DECISIONS.md` beserta alasan, jangan diam-diam menambah kompleksitas |

Jika ada dua pendekatan yang sama bagusnya, pilih yang lebih sederhana dan mudah dirawat.

## 9. Serah terima dan perawatan

- Semua akun (domain, Vercel, Supabase, Telegram bot, GitHub) atas nama **organisasi** dengan email organisasi, bukan pribadi.
- Semua konten yang sering berubah ada di admin panel, bukan di kode.
- `HANDOVER.md` berisi daftar akun, cara perpanjang domain, cara tambah admin, dan apa yang dilakukan jika sesuatu rusak.
- `AGENTS.md` / rules proyek tetap di repo supaya pengurus berikutnya bisa melanjutkan dengan agent AI.
- Halaman status sederhana atau tombol 'lapor masalah' langsung ke Telegram admin.

## 10. Metrik keberhasilan

- 100% permintaan tersimpan sebagai tiket (tidak ada yang hilang di chat).
- CP bisa memahami isi permintaan dalam sekali baca tanpa bertanya ulang.
- Waktu isi form rata-rata di bawah 2 menit untuk pengguna ulang.
- Pengurus baru bisa menambah departemen atau CP tanpa membuka kode.

## 11. Keputusan dan hal yang masih terbuka

| Topik | Keputusan |
| --- | --- |
| Grup Telegram | Satu grup dengan Topics aktif, satu topik per layanan |
| Approval peminjaman | Tidak ada. Saklar 'Peminjaman butuh persetujuan' tersedia, default mati |
| Domain | `ebio.my.id`, cadangan `ebiopens.my.id`; shortlink di akar domain |
| Retensi data | Lihat bagian 13 |
| Kontak peminta di halaman pelacakan | Tidak ditampilkan |

Masih terbuka: ketersediaan `ebio.my.id` di registrar belum dicek.

## 12. Domain

- Domain utama `ebio.my.id`. Cadangan `ebiopens.my.id` atau `ebio-pens.my.id`.
- Tanpa nama kabinet atau tahun, karena kepengurusan berganti tiap periode sedangkan domain harus bertahan.
- Satu domain untuk portal dan shortlink (`ebio.my.id/webinar`). Slug halaman portal seperti `admin`, `sop`, `lacak`, dan `api` dicadangkan.
- Didaftarkan atas nama organisasi dengan email organisasi, auto-renew aktif, dan tanggal jatuh tempo dicatat di `HANDOVER.md`.
- Subdomain kampus (`ebio.pens.ac.id`) boleh ditanyakan sebagai alias tambahan, bukan satu-satunya alamat.

## 13. Retensi data

| Data | Masa simpan | Tindakan setelahnya |
| --- | --- | --- |
| Isi tiket (kegiatan, jenis, status) | 2 tahun | Dihapus |
| Kontak pribadi di tiket (nama PJ, NRP, HP) | 6 bulan setelah tiket selesai | Dianonimkan |
| Foto bukti inventaris | 3 bulan setelah dikembalikan | Dihapus |
| Data klik mentah shortlink | 12 bulan | Diringkas jadi agregat harian |
| Tautan shortlink | Permanen sampai dihapus manual | Poster dan publikasi tercetak tetap bisa dibuka |
| Riwayat status tiket | Mengikuti masa simpan tiketnya | Dihapus bersama tiket |

Pembersihan berjalan lewat cron harian, dan semua angka di atas bisa diubah di admin panel. Tiket yang sudah dianonimkan tetap masuk rekap (jumlah per bulan, waktu penyelesaian). Admin punya tombol 'Tahan data' untuk tiket yang perlu diarsipkan lebih lama, misalnya surat resmi.

---

# BAGIAN B: PROMPT PER TAHAP

Cara pakai: jalankan berurutan, **review hasilnya sebelum lanjut**, commit ke GitHub setiap tahap selesai. Ubah apa pun sesuai selera. Prompt ini sengaja memberi ruang, bukan skrip kaku.

## Prompt 0: Aturan proyek (taruh di rules / `AGENTS.md`)

```text
Kamu adalah engineer sekaligus desainer untuk Portal E-BIO v2, portal layanan
Organisasi E-BIO PENS (shortener + layanan SOP). Baca PRD.md dan RINGKASAN.md
sebelum mulai. RINGKASAN.md menjelaskan sistem lama sebagai acuan, bukan cetakan
yang harus ditiru.

Stack: Next.js (App Router) + TypeScript, Tailwind, shadcn/ui, Framer Motion,
Supabase (Postgres, Auth, Storage), Drizzle ORM, Zod, deploy ke Vercel.
Bahasa UI: Indonesia. Bahasa kode dan komentar: Inggris.

Prinsip kerja:
1. Kerjakan satu tahap sekali. Setelah selesai, ringkas apa yang dibuat,
   keputusan penting, dan apa yang belum beres.
2. Kamu bebas berkreasi di desain, copywriting, struktur halaman, dan animasi.
   Bagian yang tetap: data yang dikumpulkan, alur tiket, keamanan, privasi.
3. Jika punya ide fitur tambahan yang menyelesaikan masalah nyata, catat di
   DECISIONS.md (apa, kenapa, biaya kompleksitas). Jangan menambah diam-diam.
4. Pilih solusi paling sederhana yang bisa dirawat orang non-teknis.
5. Semua konten yang sering berubah (departemen, jenis surat, CP, katalog barang)
   harus bisa diubah dari admin panel, bukan hardcode.
6. Jangan pernah menulis secret ke kode atau chat. Gunakan environment variable
   dan sediakan .env.example.
7. Validasi di server (Zod) untuk semua input. Jangan hanya mengandalkan klien.
8. Mobile-first, uji di lebar 360px.
9. Tulis pesan error dan empty state yang berguna, dalam bahasa Indonesia yang
   ramah.

Anti AI-slop (wajib dipatuhi):
- Tidak ada gradien ungu-biru generik, glassmorphism berlebihan, atau hero
  dengan tiga kartu ikon identik.
- Tidak ada emoji dekoratif di setiap judul atau tombol.
- Tidak ada copy kosong seperti 'solusi inovatif'. Teks harus spesifik.
- Tipografi dipilih dengan alasan. Layout punya ritme dan hierarki yang sengaja.
- Setiap keputusan visual harus bisa dijelaskan alasannya.
- Identitas: biru dan kuning E-BIO. Selebihnya kamu yang tentukan.

Buat dan pelihara: DECISIONS.md (keputusan + alasan), HANDOVER.md
(serah terima untuk pengurus berikutnya).
```

## Prompt 1: Fondasi dan identitas visual

```text
Tahap 1: fondasi.

1. Buat project Next.js + TypeScript + Tailwind + shadcn/ui, konfigurasi ESLint
   dan Prettier.
2. Hubungkan Supabase. Buat skema database sesuai PRD bagian 5 memakai Drizzle
   (boleh kamu perbaiki kalau ada yang lebih baik, jelaskan di DECISIONS.md).
   Aktifkan Row Level Security. Data publik hanya yang memang perlu publik.
3. Siapkan auth Google dengan whitelist email admin (tabel admins).
4. Bangun design system kecil: pilih 2 font (heading + body) beserta alasannya,
   skala warna dari biru dan kuning E-BIO, spacing, radius, bayangan, dan gaya
   tombol, input, kartu, badge status. Tampilkan semuanya di halaman /dev/styleguide.
5. Buat layout dasar (header, footer, navigasi mobile) dan landing page hub
   layanan. Landing harus terasa punya karakter E-BIO, bukan template. Eksplorasi
   dulu 2 arah visual singkat, pilih satu, dan tulis alasannya.
6. Deploy ke Vercel dan pastikan berjalan.

Selesai bila: situs live, login admin berfungsi, styleguide ada, skema database
terpasang. Ringkas keputusan penting.
```

## Prompt 2: Shortener

```text
Tahap 2: modul shortener (lihat PRD 4.1).

- Halaman pembuatan tautan di beranda atau /pendekkan: URL tujuan, alias opsional,
  cek ketersediaan alias real-time, alias acak jika kosong.
- Route redirect di akar domain (ebio.my.id/[slug], slug halaman portal dicadangkan) yang cepat. Catat
  klik secara asinkron supaya redirect tidak melambat. Simpan ip_hash, bukan IP.
- Tolak slug yang dicadangkan, URL non-http(s), dan domain pada daftar blokir.
  Terapkan rate limit.
- Hasil pembuatan: tampilkan tautan pendek, tombol salin, dan QR code hitam-putih
  standar yang bisa diunduh (PNG dan SVG).
- Dashboard admin: daftar tautan, cari, edit tujuan, nonaktifkan, hapus, detail
  statistik (klik per hari, perangkat, referrer) dengan grafik yang rapi.
- Pikirkan momen 'berhasil membuat tautan'. Itu bagian yang paling sering dilihat
  orang, jadi buat memuaskan tanpa berlebihan.

Selesai bila: alur pembuatan sampai redirect sampai statistik berjalan di
produksi. Tulis tes untuk validasi alias dan redirect.
```

## Prompt 3: Engine form, tiket, dan Permintaan Surat

```text
Tahap 3: engine form + tiket + layanan Surat (lihat PRD 4.2 dan 4.3).

1. Rancang engine form berbasis konfigurasi: definisi field (tipe, label, aturan
   validasi, kelompok langkah) dalam satu tempat, dipakai untuk render form,
   validasi Zod di server, dan penyusunan pesan. Layanan baru atau field baru
   harus bisa ditambah dengan mengubah konfigurasi saja.
2. Wizard bertahap dengan progress, simpan draft, ingat data terakhir, validasi
   pintar (HP, NRP, deadline).
3. Implementasikan Permintaan Surat berdasarkan field di RINGKASAN.md. Kamu boleh
   menyusun ulang dan mengganti komponen input, asal datanya setara atau lebih
   baik. Daftar departemen dan jenis surat diambil dari settings (editable admin).
4. Generator kode tiket (SRT-0001 dst.) yang aman dari balapan data.
5. Template pesan WhatsApp: rapi, urutan tetap, label tebal, tanggal manusiawi,
   kelompok seksi yang jelas. Tampilkan pratinjau pesan di halaman sukses.
6. Halaman sukses: kode tiket, ringkasan, tombol Kirim ke WA CP (wa.me dengan
   pesan terformat dan nomor CP dari settings), Salin pesan, Lacak status.
7. Halaman /lacak/[kode] yang publik tapi tidak membocorkan data pribadi.
8. Proteksi spam (honeypot atau Turnstile) dan rate limit.

Catat di DECISIONS.md bagaimana kamu menangani pesan WA yang terlalu panjang
(batas panjang URL wa.me).

Selesai bila: satu surat bisa diajukan dari HP, tersimpan sebagai tiket, pesan WA
terbaca jelas, dan bisa dilacak. Tulis tes untuk template pesan.
```

## Prompt 4: Bot Telegram dan notifikasi

```text
Tahap 4: notifikasi Telegram (lihat PRD 4.4).

- Buat bot via webhook (Next.js route handler). Token dan ID grup dari env /
  settings, jangan hardcode.
- Semua tiket baru dikirim ke satu grup CP (Topics aktif), ke topik sesuai layanan, dengan pesan terformat
  (HTML parse mode, perhatikan escaping karakter).
- Inline button: Ambil, Selesai, Buka di admin. Saat Ambil ditekan, edit pesan
  menampilkan nama penangani dan ubah status ke Diproses. Verifikasi bahwa yang
  menekan adalah anggota yang sah.
- Kegagalan kirim tidak boleh menggagalkan submit. Buat antrean coba ulang
  sederhana dan log kegagalan.
- Verifikasi secret webhook Telegram.
- Tambahkan perintah /status SRT-0142 dan /bantuan.

Selesai bila: tiket dari Tahap 3 muncul di grup Telegram, tombol Ambil dan
Selesai mengubah status di database. Dokumentasikan cara membuat bot dan
menghubungkan grup di HANDOVER.md.
```

## Prompt 5: Request Desain dan Konsul Desain (MEDFO)

```text
Tahap 5: layanan MEDFO.

Gunakan engine form dari Tahap 3.
- Request Desain: field dari RINGKASAN.md 2.3. Pikirkan UX yang lebih baik untuk
  jenis desain dan platform publikasi (pilihan, bukan teks bebas), dan link
  referensi (boleh lebih dari satu). Peringatkan jika tanggal publikasi terlalu
  dekat untuk waktu pengerjaan wajar.
- Konsul Desain: form ringkas, ramah, dengan link Drive opsional.
- Prefix tiket DSN dan KSL, template pesan masing-masing, notifikasi ke grup
  MEDFO.
- Halaman dua layanan ini boleh punya suasana visual sendiri yang lebih
  ekspresif (MEDFO adalah departemen kreatif), selama tetap satu keluarga dengan
  design system.

Selesai bila: kedua layanan jalan end-to-end sampai Telegram dan admin.
```

## Prompt 6: Inventaris

```text
Tahap 6: inventaris (lihat PRD 4.5).

- Katalog barang di admin (nama, kategori, stok, foto, kondisi) dan tampilan
  katalog publik yang enak dijelajahi.
- Peminjaman multi-barang dengan jumlah. Hitung stok tersedia berdasarkan
  rentang tanggal dan cegah overbooking (tangani race condition di database).
- Pengembalian: pilih pinjaman aktif, auto-fill, upload foto bukti. Kompres
  gambar di browser sebelum upload (tidak ada penolakan karena ukuran). Simpan
  di Supabase Storage privat.
- Riwayat transaksi dengan filter, status jelas (Dipinjam, Dikembalikan, Terlambat).
- Cron harian: kirim pengingat ke Telegram untuk barang lewat jatuh tempo.
- Tiket INV untuk setiap peminjaman agar seragam dengan layanan lain. Peminjaman tanpa approval: langsung berstatus Dipinjam, dengan saklar 'butuh persetujuan' di settings (default mati) dan status Dibatalkan oleh admin.

Pertimbangkan: apakah alur pinjam sebaiknya menampilkan barang sebagai kartu
visual dengan tombol tambah, bukan textarea teks bebas seperti sistem lama?

Selesai bila: siklus pinjam, kembali, dan pengingat terlambat berjalan.
```

## Prompt 7: Admin panel

```text
Tahap 7: admin panel (lihat PRD 4.6).

- Dashboard ringkasan: tiket baru, sedang diproses, barang terlambat, tautan
  terpopuler.
- Daftar tiket dengan filter, pencarian, dan aksi cepat. Detail tiket dengan
  riwayat event, catatan internal, ubah status, tombol balas via WA.
- Halaman Pengaturan: departemen, jenis surat, CP per layanan, grup dan topik Telegram, saklar persetujuan peminjaman, masa simpan data,
  admin, slug dicadangkan, daftar domain diblokir. Semuanya bisa diubah tanpa
  deploy ulang.
- Rekap bulanan dan ekspor CSV. Tambahkan cron harian untuk retensi data sesuai PRD bagian 13 (anonimkan kontak, hapus foto, ringkas klik), dengan angka yang bisa diubah di Pengaturan dan tombol 'Tahan data' per tiket.
- Admin dipakai oleh orang non-teknis. Utamakan kejelasan, label yang manusiawi,
  dan konfirmasi sebelum aksi destruktif. Desainnya boleh lebih tenang dari sisi
  publik, tapi tetap punya karakter.

Selesai bila: pengurus baru bisa menambah departemen, mengganti CP, dan menambah
admin tanpa menyentuh kode.
```

## Prompt 8: Polish, keamanan, serah terima

```text
Tahap 8: finalisasi.

1. Audit keamanan: RLS, validasi server, rate limit, header keamanan, tidak ada
   secret bocor, akses storage.
2. Audit mobile (360px), aksesibilitas (kontras, keyboard, label), performa
   (Lighthouse), dan semua state: loading, kosong, error.
3. Audit AI-slop: telusuri seluruh UI dan teks, temukan bagian yang terasa
   generik atau template, perbaiki. Laporkan apa yang kamu ubah.
4. Tambahkan metadata dan OG image per halaman, favicon, PWA dasar.
5. Tulis HANDOVER.md untuk pengurus non-teknis: daftar akun dan pemiliknya, cara
   perpanjang domain, cara tambah admin, cara ganti CP, cara menghubungkan ulang
   bot Telegram, dan apa yang dilakukan jika situs error. Tulis seperti panduan,
   bukan dokumentasi teknis.
6. Rapikan README, .env.example, dan AGENTS.md agar pengurus berikutnya bisa
   melanjutkan dengan agent AI.

Selesai bila: checklist di HANDOVER.md bisa diikuti orang yang belum pernah
melihat kodenya.
```

## Prompt tambahan (pakai kapan saja)

**Saat ingin mengubah arah di tengah jalan:**

```text
Aku ingin mengubah [X]. Sebelum mengerjakan, jelaskan dampaknya ke bagian lain
(database, pesan, admin), lalu usulkan cara paling kecil untuk mengubahnya.
Perbarui PRD.md dan DECISIONS.md setelah selesai.
```

**Saat tampilan terasa generik:**

```text
Tampilan [halaman] terasa generik. Jangan perbaiki detailnya dulu. Usulkan 3 arah
visual yang berbeda secara konsep (bukan hanya beda warna), jelaskan masing-masing
singkat, lalu aku pilih.
```
