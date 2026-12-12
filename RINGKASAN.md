# Ringkasan Analisis Web Referensi E-BIO

Dokumen ini merangkum struktur, arsitektur, tampilan visual, daftar form, dan alur interaksi dari dua situs referensi milik **E-BIO PENS** sebagai acuan pengembangan sistem baru:

1. **E-BIO URL Shortener** — `https://ebio.rf.gd/?i=1`
2. **SOP E-BIO (Pusat Layanan Operasional)** — `https://sopebio.rf.gd/?i=1`

---

## Ringkasan Perbandingan Kedua Situs

| Aspek | `ebio.rf.gd` (URL Shortener) | `sopebio.rf.gd` (SOP E-BIO) |
|---|---|---|
| **Tujuan** | Utilitas pemendek tautan (URL shortener) | Portal layanan operasional internal (surat, desain, inventaris) |
| **Akses** | Publik (tanpa login) | Publik di sisi frontend (tanpa halaman login/admin yang terekspos) |
| **Pola Routing** | Single-page (`POST` ke URL yang sama) | PHP front-controller via query param (`index.php?p=<route>`) |
| **CSS & UI** | Tailwind CSS `3.4.17` (Play CDN) + CSS custom animasi | Tailwind CSS `3.4.17` (Play CDN) + inline CSS per halaman |
| **Font & Ikon** | Google Fonts `Inter` | Google Fonts `Poppins`, Emoji Unicode (`home`), inline SVG, Font Awesome `6.4.0` (`inventory`) |
| **Proteksi Form** | Validasi HTML5 (`type="url"`, `pattern`) | `PHPSESSID`, hidden `csrf_token`, security headers (`X-Frame-Options: DENY`, `nosniff`, `no-store`) |

---

## Peta Navigasi & Alur Submit

```mermaid
flowchart TD
    A["ebio.rf.gd<br/>E-BIO URL Shortener"] -->|POST url & custom_code| A1["Render Hasil Shortlink / Error"]

    B["sopebio.rf.gd?p=home<br/>Portal Layanan Operasional"] --> C["?p=sekre<br/>Permintaan Surat"]
    B --> D["?p=medfo-req<br/>Request Desain"]
    B --> E["?p=medfo-konsul<br/>Konsul Desain"]
    B --> F["?p=inventory<br/>Inventaris E-BIO"]
    B --> G["WhatsApp Admin Support<br/>(External Link)"]

    C -->|"POST ?p=submit<br/>(form_type: Permintaan Surat)"| S1["Handler Submit Umum"]
    D -->|"POST ?p=submit<br/>(form_type: Permintaan Desain)"| S1
    E -->|"POST ?p=submit<br/>(form_type: Konsultasi Desain)"| S1
    F -->|"POST ?p=submit-inventory<br/>(multipart/form-data)"| S2["Handler Transaksi Inventaris"]
    F -.->|"Cek Daftar Barang"| H["Google Sheets<br/>Rekap Barang E-BIO"]
```

---

## 1. `ebio.rf.gd` — E-BIO URL Shortener

- **URL:** `https://ebio.rf.gd/?i=1`
- **Judul Halaman:** `E-BIO URL Shortener`
- **Layout:** Single-column, terpusat vertikal, tanpa navbar, sidebar, maupun tabel.

### Gaya Visual
- **Background:** Gradien diagonal 6 warna beranimasi (`linear-gradient(45deg, #00aaff, #ffeb3b, #ff9800, #1e88e5, #1976d2, #1565c0)`, `background-size: 600% 600%`, animasi `15s ease infinite`).
- **Header Banner:** Glassmorphic pill/box (`rgba(255,255,255,0.2)`, `backdrop-filter: blur(10px)`, `border-radius: 16px`, `max-w-xl`) memuat gabungan logo organisasi (`/logo.png`: PENS, KM PENS, E-BIO, Kabinet Arkawisesa, MEDFO).
- **Card Utama:** Putih solid (`max-w-xl bg-white rounded-2xl shadow-xl p-8`).

### Struktur & Komponen Halaman
1. **Header Banner:** Logo gabungan organisasi (tanpa menu navigasi).
2. **Hero / Intro:** Heading `<h2>` *"Buat Tautan yang Mudah Dibagikan"* + 2 paragraf pengantar dari Departemen Media dan Informasi E-BIO PENS Kabinet Arkawisesa.
3. **Card Form Utama (`<form method="POST">`):**
   - `<h1>` *"E-BIO URL Shortener"*.
   - Slot tampilan hasil shortlink atau pesan error server-side tepat di atas form.
   - Daftar input:

| Label / Fungsi | `name` | Tipe | Wajib | Validasi / Placeholder |
|---|---|---|---|---|
| URL Tujuan | `url` | `url` | Ya | Placeholder: `Masukkan URL lengkap (https://...)` |
| Custom Alias | `custom_code` | `text` | Tidak | `pattern="[a-zA-Z0-9]+"` (*Hanya huruf dan angka tanpa spasi*); placeholder: `Custom shortlink (opsional)` |

   - **Submit Button:** Tombol biru full-width (`bg-blue-600`): **Buat Shortlink**.
4. **Footer:** Copyright `© 2025 E-BIO URL Shortener`.

---

## 2. `sopebio.rf.gd` — Portal Layanan Operasional (SOP E-BIO)

### Pola Arsitektur Bersama
- **Routing GET:** `?p=home`, `?p=sekre`, `?p=medfo-req`, `?p=medfo-konsul`, `?p=inventory`.
- **Endpoint POST:**
  - `index.php?p=submit` — menangani form `sekre`, `medfo-req`, dan `medfo-konsul` menggunakan pembeda hidden input `form_type`.
  - `index.php?p=submit-inventory` — menangani peminjaman & pengembalian inventaris (`enctype="multipart/form-data"`).
- **Aset Visual (`public/asset/`):** `EBIO_logo.webp`, `logo_MEDFO.webp`, `senyum.webp`, `kaga.webp`.
- **Upload Inventaris:** Disimpan di `public/uploads/INV_<timestamp>_<rand>.jpg`.
- **Identitas Warna Dominan:** Biru tua (`blue-900` / `blue-600`), kuning aksen (`yellow-400`), latar gelap (`slate-900`) atau terang (`slate-50` / `slate-100`), dan hijau (`green-500`) untuk status/aksi pengembalian.

---

### 2.1 Home / Portal Hub (`?p=home`)
- **Judul Halaman:** `E-BIO STANDART OPERATION PROCEDURE`
- **Layout:** Link-hub bergaya mobile-first — 1 card putih terpusat (`max-w-sm rounded-3xl shadow-2xl`) di atas background biru dongker (`bg-slate-900`).
- **Struktur di Dalam Card:**
  1. **Header Branding:** Logo `EBIO_logo.webp`, `<h1>` **SOP E-BIO**, subtitle *"Pusat Layanan Operasional"*.
  2. **Menu Utama (4 Kartu Tautan Vertikal dengan panah `→`):**
     - `📝 SOP SEKRE` → `index.php?p=sekre` (kartu biru muda)
     - `🎨 REQUEST DESAIN` → `index.php?p=medfo-req` (kartu kuning highlight)
     - `💬 KONSUL DESAIN` → `index.php?p=medfo-konsul` (kartu putih berborder)
     - `📦 INVENTARIS E-BIO` → `index.php?p=inventory` (kartu hijau muda)
  3. **Area Support & Footer (`bg-slate-50`):**
     - Teks *"Mengalami kendala teknis?"*
     - Tombol **Hubungi Admin Support** → `https://wa.me/6289601692660`
     - Divider dan copyright `© 2026 E-BIO`.

---

### 2.2 SOP Sekre — Permintaan Surat (`?p=sekre`)
- **Judul Halaman:** `SOP Sekre - E-BIO`
- **Layout & Visual:** Background `bg-slate-100`, card putih terpusat `max-w-3xl rounded-2xl shadow-xl` dengan aksen garis atas kuning (`border-t-8 border-yellow-400`). Header berisi tombol kembali `<` (`?p=home`), logo `EBIO_logo.webp`, ikon dokumen, dan heading **Permintaan Surat**.
- **Endpoint Form:** `POST index.php?p=submit` (hidden: `csrf_token`, `form_type="Permintaan Surat"`).
- **Komponen Khusus:** Pilihan radio bergaya *selectable tile/card* (grid 2–3 kolom, highlight biru saat dipilih).

#### Daftar Field
| No | Label | `name` | Tipe | Wajib | Opsi / Keterangan |
|---|---|---|---|---|---|
| 1 | Departemen | `departemen` | `radio` (tile 3 kolom) | Ya | `BPH`, `PENGMAS`, `HUMAS`, `PSDM`, `KESMA`, `MEDFO` |
| 2 | Jenis Surat | `jenisSurat` | `radio` (tile 2–3 kolom) | Ya | `Undangan`, `Peminjaman`, `Sertifikat`, `Pemberitahuan`, `Surat Izin`, `Pengantar Proposal` |
| 3 | Nama Kegiatan | `namaKegiatan` | `text` | Ya | Placeholder: `Contoh: Webinar Nasional` |
| 4 | Ditujukan Kepada | `ditujukanUntuk` | `text` | Ya | Placeholder: `Contoh: Ketua Jurusan Teknologi Rekayasa Internet` |
| 5 | Tanggal Acara | *(date)* | `date` | Ya | Grid 2 kolom bersama waktu & tempat |
| 6 | Jam Mulai Acara | *(time)* | `time` | Ya | Hint: isi `"00.00"` jika tidak diperlukan |
| 7 | Jam Selesai Acara | *(time)* | `time` | Ya | Hint: isi `"00.00"` jika tidak diperlukan |
| 8 | Tempat | *(text)* | `text` | Ya | Placeholder: `Gedung/Online` |
| 9 | Penanggung Jawab / NRP | *(text)* | `text` | Ya | Grid 2 kolom bersama Ketua Pelaksana |
| 10 | Ketua Pelaksana / NRP | *(text)* | `text` | Ya | Grid 2 kolom |
| 11 | Deadline Surat Diperlukan | *(date)* | `date` | Ya | Full-width |
| 12 | Keterangan Tambahan (Opsional) | *(textarea)* | `textarea` | Tidak | Placeholder: `Catatan khusus...` |

- **Submit Button:** Full-width biru — **KIRIM PERMINTAAN SURAT**.

---

### 2.3 Request Desain (`?p=medfo-req`)
- **Judul Halaman:** `Request Desain - E-BIO`
- **Layout & Visual:**
  - Background foto full-bleed fixed (`senyum.webp`) + overlay gelap blur (`bg-slate-900/60 backdrop-blur-sm`).
  - Card glassmorphic lebar (`max-w-4xl bg-white/50 backdrop-blur-md rounded-3xl border-t-8 border-yellow-400`).
  - Header box putih solid di dalam card: tombol kembali `<` (`?p=home`), logo `logo_MEDFO.webp`, ikon palet kuning, heading **REQUEST DESAIN**.
  - Input semi-transparan dengan efek blur dan focus ring kuning.
- **Endpoint Form:** `POST index.php?p=submit` (hidden: `csrf_token`, `form_type="Permintaan Desain ke Departemen MEDFO"`).

#### Daftar Field (Grid 2 Kolom + 2 Field Full-Width)
| Posisi | Label | `name` | Tipe | Wajib | Keterangan / Placeholder |
|---|---|---|---|---|---|
| Kiri 1 | Nama Kegiatan | `namaKegiatan` | `text` | Ya | — |
| Kiri 2 | Tema Kegiatan | `temaKegiatan` | `text` | Ya | — |
| Kiri 3 | Tagline Kegiatan | `taglineKegiatan` | `text` | Ya | — |
| Kiri 4 | Penanggung Jawab / NRP | `penanggungJawab` | `text` | Ya | — |
| Kiri 5 | Ketua Pelaksana / NRP | `ketuaPelaksana` | `text` | Ya | — |
| Kiri 6 | Contact Person | `contactPerson` | `tel` | Ya | — |
| Kanan 1 | Tujuan Kegiatan | `tujuanKegiatan` | `text` | Ya | — |
| Kanan 2 | Waktu Publikasi | `tanggalPublikasi` | `date` | Ya | — |
| Kanan 3 | Jenis Desain | `jenisDesain` | `text` | Ya | Placeholder: `Feed/Story/Dll` |
| Kanan 4 | Dipublikasi Di | `dipublikasiDi` | `text` | Ya | Placeholder: `Instagram/Whatsapp` |
| Bawah 1 | Link Referensi Desain | `catatan` | `text` | Ya | Full-width |
| Bawah 2 | Caption | `caption` | `textarea` | Tidak | Hint: *"Isi '-' jika belum ada"* |

- **Submit Button:** Full-width kuning (`bg-yellow-400`) — **KIRIM REQUEST**.

---

### 2.4 Konsul Desain (`?p=medfo-konsul`)
- **Judul Halaman:** `Konsul Desain - E-BIO`
- **Layout & Visual:**
  - Background foto full-bleed fixed (`kaga.webp`) + overlay gelap blur tipis (`bg-slate-900/60 backdrop-blur-[2px]`).
  - Card putih solid kompak (`max-w-md rounded-3xl border-t-8 border-yellow-400`).
  - Header: tombol kembali bulat `←` (`?p=home`), logo `logo_MEDFO.webp`, ikon chat biru, heading **KONSUL DESAIN**.
- **Endpoint Form:** `POST index.php?p=submit` (hidden: `csrf_token`, `form_type="Konsultasi Desain ke Departemen MEDFO"`).

#### Daftar Field (1 Kolom)
| No | Label | `name` | Tipe | Wajib | Keterangan / Placeholder |
|---|---|---|---|---|---|
| 1 | Nama Kegiatan | `namaKegiatan` | `text` | Ya | `autofocus` |
| 2 | Tema Kegiatan | `temaKegiatan` | `text` | Ya | — |
| 3 | Tujuan Konsul | `tujuanKegiatan` | `textarea` | Ya | Placeholder: `Diskusi konsep...` |
| 4 | Link Drive (Opsional) | `linkDesain` | `text` | Tidak | Placeholder: `https://...` |

- **Submit Button:** Full-width biru (`bg-blue-600`) — **MULAI DISKUSI**.

---

### 2.5 Inventaris E-BIO (`?p=inventory`)
Halaman paling interaktif dengan 2 mode transaksi dinamis dan riwayat transaksi langsung.

- **Judul Halaman:** `Inventaris E-BIO`
- **Layout & Visual:**
  - **Sticky Top Navbar (`bg-blue-900`):** Kiri menampilkan `EBIO_logo.webp` + judul **INVENTARIS E-BIO**; kanan menampilkan tombol pill **Home** (`?p=home`).
  - **Body (`bg-slate-50`, `max-w-4xl`):** Dua card putih bertumpuk — **Form Transaksi Barang** dan **Riwayat Transaksi**.

#### Card 1: Form Transaksi Barang
- **Endpoint Form:** `POST index.php?p=submit-inventory` (`enctype="multipart/form-data"`, hidden `csrf_token`).
- **Mode Switcher (`jenis_transaksi`):** Dua kartu radio (`PEMINJAMAN` = `PINJAM` bertema kuning vs `PENGEMBALIAN` = `KEMBALI` bertema hijau) yang mengubah tampilan form secara dinamis via JavaScript (`toggleForm()`):

| Bagian UI | Mode `PEMINJAMAN` (Default) | Mode `PENGEMBALIAN` |
|---|---|---|
| **Info Daftar Dipinjam** | Tampil (box kuning scrollable `max-h-40`: nama barang, PJ, badge tanggal `dd/mm`) | Disembunyikan |
| **Link Rekap Barang** | Tampil (*"Cek Daftar Barang di sini"* → `intip.in/DATABARANGEBIO` / Google Sheets Rekap Barang E-BIO) | Disembunyikan |
| **Dropdown Pilih Pinjaman** | Disembunyikan | Tampil (box hijau `<select name="id_peminjaman_lama">`; memilih opsi akan auto-fill field PJ, keperluan, & barang via `isiOtomatis()`) |
| **Field PJ, Keperluan, Barang** | Editable (`bg-white`) | Terkunci (`readonly`, background abu-abu) |
| **Label Tanggal** | `TANGGAL PEMINJAMAN` | `TANGGAL PENGEMBALIAN` |
| **Upload Bukti Foto** | Disembunyikan | Tampil & **wajib** (`png`/`jpeg`/`webp`, maks. 1 MB) |
| **Tombol Submit** | Biru tua — **AJUKAN PEMINJAMAN** | Hijau — **KONFIRMASI PENGEMBALIAN** |

#### Daftar Field Inventaris
| Label | `name` | Tipe | Wajib | Catatan |
|---|---|---|---|---|
| Jenis Transaksi | `jenis_transaksi` | `radio` | Ya | `PINJAM` / `KEMBALI` |
| Pilih Data Pengembalian | `id_peminjaman_lama` | `select` | Saat `KEMBALI` | Tiap `<option>` membawa `data-pj`, `data-barang`, `data-keperluan` |
| Nama Penanggung Jawab | `nama_pj` | `text` | Ya | `readonly` saat `KEMBALI` |
| Tanggal Peminjaman / Pengembalian | `tanggal` | `date` | Ya | Label menyesuaikan mode |
| Keperluan Proker | `keperluan` | `text` | Ya | Placeholder `Contoh: Rapat Pleno...`; `readonly` saat `KEMBALI` |
| Nama Barang & Jumlah | `barang` | `textarea` | Ya | Placeholder `Detail barang...`; `readonly` saat `KEMBALI` |
| Keterangan (Opsional) | `keterangan` | `textarea` | Tidak | Placeholder `Detail kondisi barang dll...` |
| Bukti Foto Barang (Max 1MB) | `foto_barang` | `file` | Saat `KEMBALI` | `image/png, image/jpeg, image/webp` |

#### Card 2: Riwayat Transaksi
- Header: **Riwayat Transaksi** + badge **Terbaru**.
- Tabel responsif 5 kolom (menampilkan 5 transaksi terbaru):
  1. **STATUS:** Badge pill hijau (`DIKEMBALIKAN`) atau kuning (`DIPINJAM`).
  2. **TANGGAL:** Format `dd/mm/yy`.
  3. **PJ & KEPERLUAN:** Nama PJ (tebal) + nama proker/keperluan di bawahnya.
  4. **BARANG:** Rincian barang & jumlah.
  5. **BUKTI:** Ikon gambar menuju file foto bukti pengembalian (`public/uploads/...`), atau `-` jika masih berstatus dipinjam.

---

## Catatan Acuan untuk Pengembangan Versi Baru

Jika nanti membangun sistem serupa (terpisah maupun digabung dalam satu portal terpadu), entitas/modul inti yang perlu disiapkan adalah:

1. **Modul Shortlink:** Input URL + custom alias unik, validasi alfanumerik, redirect slug, dan (opsional) manajemen/statistik klik.
2. **Modul Permintaan Surat (Sekre):** Pengajuan surat terstruktur berdasarkan departemen & jenis surat dengan metadata jadwal kegiatan & deadline.
3. **Modul Layanan MEDFO:** Terdiri dari dua alur terpisah — **Request Desain** (detail lengkap + tanggal publikasi + referensi + caption) dan **Konsul Desain** (form ringkas + link Drive opsional).
4. **Modul Inventaris:** Siklus pinjam → kembalikan berbasis transaksi aktif (daftar barang sedang dipinjam, auto-fill pengembalian berdasarkan ID pinjaman aktif, upload bukti foto, katalog barang, dan tabel riwayat status).
5. **Notifikasi / Integrasi Layanan:** Endpoint submit form dapat dihubungkan ke database + notifikasi (misalnya WhatsApp/Telegram/Email) serta tombol bantuan cepat (Admin Support).
