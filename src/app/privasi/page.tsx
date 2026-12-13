import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { PortalShell } from "@/components/layout/portal-shell";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Kebijakan Privasi",
  description:
    "Kebijakan privasi, penggunaan autentikasi Google khusus pengurus, perlindungan data pribadi, dan retensi data otomatis Portal E-BIO PENS.",
};

export default function PrivacyPolicyPage() {
  return (
    <PortalShell>
      <div className="mx-auto max-w-3xl space-y-8 px-4 py-10 sm:px-6 sm:py-14">
        <div className="space-y-4">
          <Link
            href="/"
            className="text-navy-700 hover:text-navy-900 inline-flex items-center gap-1.5 text-sm font-semibold hover:underline"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Kembali ke Beranda</span>
          </Link>

          <div className="space-y-2">
            <div className="border-navy-200 bg-navy-50 text-navy-800 inline-flex items-center gap-2 rounded-md border px-2.5 py-1 font-mono text-xs font-semibold">
              <ShieldCheck className="size-3.5" aria-hidden="true" />
              <span>PRIVASI &amp; RETENSI DATA</span>
            </div>
            <h1 className="font-heading text-navy-900 text-3xl font-extrabold tracking-tight sm:text-4xl">
              Kebijakan Privasi Portal E-BIO PENS
            </h1>
            <p className="text-foreground-muted text-sm leading-relaxed">
              Dikelola oleh Organisasi E-BIO (EEPIS Bidikmisi Organization) Politeknik Elektronika
              Negeri Surabaya. Terakhir diperbarui: Desember 2026.
            </p>
          </div>
        </div>

        <Card>
          <CardContent className="text-foreground space-y-8 p-6 text-sm leading-relaxed sm:p-8">
            <section className="space-y-2.5">
              <h2 className="font-heading text-navy-900 text-lg font-bold">
                1. Ruang Lingkup Layanan
              </h2>
              <p>
                Portal E-BIO PENS menyediakan layanan operasional organisasi meliputi pengajuan
                Permintaan Surat (Sekretaris), Request &amp; Konsul Desain (MEDFO), peminjaman dan
                pengembalian Inventaris E-BIO, pelacakan status tiket, serta pemendek tautan resmi
                kegiatan.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="font-heading text-navy-900 text-lg font-bold">
                2. Data yang Dikumpulkan dan Tujuannya
              </h2>
              <ul className="list-disc space-y-2 pl-5">
                <li>
                  <strong>Formulir Layanan SOP &amp; Inventaris:</strong> Nama penanggung jawab,
                  NRP, nomor WhatsApp, departemen, detail kegiatan, serta foto bukti pengembalian
                  barang. Data ini hanya dipakai oleh pengurus/CP layanan terkait untuk memproses
                  permohonan dan melakukan koordinasi.
                </li>
                <li>
                  <strong>Pemendek Tautan:</strong> Saat tautan pendek dikunjungi, sistem mencatat
                  waktu klik, kategori perangkat (ponsel/desktop/tablet), domain perujuk, dan hash
                  satu arah alamat IP (<em>salted SHA-256</em>) guna menghitung statistik agregat
                  serta mencegah penyalahgunaan. Portal tidak menyimpan alamat IP mentah.
                </li>
                <li>
                  <strong>Masuk dengan Google (Khusus Pengurus / Admin):</strong> Fitur masuk dengan
                  akun Google hanya diperuntukkan bagi pengurus E-BIO yang terdaftar pada daftar
                  akses (<em>whitelist</em>). Portal hanya membaca <strong>alamat email</strong> dan{" "}
                  <strong>nama profil dasar</strong> untuk memverifikasi izin akses ke Admin Panel.
                  Portal tidak meminta akses ke Google Drive, Gmail, Kalender, maupun data Google
                  lainnya, serta tidak pernah menjual atau membagikan data akun kepada pihak ketiga.
                </li>
              </ul>
            </section>

            <section className="space-y-2.5">
              <h2 className="font-heading text-navy-900 text-lg font-bold">
                3. Perlindungan Data Pribadi pada Halaman Publik
              </h2>
              <p>
                Halaman pelacakan tiket (<code className="font-mono">/lacak/[kode]-[token]</code>)
                memerlukan kode lacak lengkap dengan token acak 8 karakter yang diberikan saat
                pengajuan — kode tiket pendek saja tidak dapat digunakan untuk menebak atau membuka
                tiket orang lain. Halaman pelacakan hanya menampilkan nomor tiket, jenis layanan,
                departemen, tenggat waktu, status progres, dan catatan publik dari pengurus. Nama
                peminta, NRP, nomor WhatsApp, catatan internal pengurus, serta foto bukti
                pengembalian inventaris tidak pernah ditampilkan ke publik.
              </p>
              <p>
                Untuk mencegah kebocoran tautan, halaman pelacakan diproteksi oleh tag{" "}
                <code className="font-mono">noindex, nofollow</code>, header{" "}
                <code className="font-mono">Cache-Control: no-store</code> dan{" "}
                <code className="font-mono">Referrer-Policy: no-referrer</code>, serta pembatasan
                laju (<em>rate limit</em>) khusus percobaan tebakan. Apabila tautan lacak tidak
                sengaja tersebar, Admin Penuh dapat membuat tautan lacak baru melalui Admin Panel
                sehingga tautan lama langsung tidak berlaku.
              </p>
              <p>
                Riwayat publik pada halaman Inventaris hanya menampilkan kode tiket, status,
                departemen, rentang tanggal, dan daftar barang — tanpa nama peminjam, keperluan,
                nomor kontak, maupun tautan lacak bertoken. Foto bukti pengembalian disimpan di
                penyimpanan privat terproteksi dan hanya dapat dilihat oleh pengurus yang telah
                login melalui tautan bertanda tangan yang kedaluwarsa otomatis.
              </p>
              <p>
                <strong>Catatan log akses server:</strong> Seperti situs web pada umumnya, alamat
                jalur HTTP yang diakses (termasuk jalur{" "}
                <code className="font-mono">/lacak/...</code>) dapat tercatat sementara pada log
                akses infrastruktur hosting (Vercel) sesuai masa simpan log platform. Mohon simpan
                tautan lacak secara pribadi, tidak membagikannya ke forum publik, dan hubungi
                pengurus untuk merotasi tautan apabila diperlukan.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="font-heading text-navy-900 text-lg font-bold">
                4. Masa Simpan &amp; Pembersihan Data Otomatis
              </h2>
              <p>
                Untuk menjaga privasi anggota dan efisiensi penyimpanan, portal menjalankan
                pembersihan data otomatis setiap hari sesuai aturan retensi berikut (dapat ditinjau
                pengurus):
              </p>
              <ul className="list-disc space-y-1.5 pl-5">
                <li>
                  <strong>Kontak &amp; identitas pribadi pada tiket selesai:</strong> Dianonimkan
                  otomatis setelah <strong>180 hari (6 bulan)</strong> sejak tiket selesai.
                </li>
                <li>
                  <strong>Foto bukti pengembalian inventaris:</strong> Dihapus permanen dari
                  penyimpanan setelah <strong>90 hari (3 bulan)</strong> sejak barang dikembalikan.
                </li>
                <li>
                  <strong>Catatan klik mentah shortener:</strong> Diringkas menjadi statistik harian
                  agregat dan dihapus setelah <strong>365 hari (12 bulan)</strong>.
                </li>
                <li>
                  <strong>Arsip tiket lama:</strong> Dihapus otomatis setelah{" "}
                  <strong>730 hari (2 tahun)</strong>, kecuali ditandai khusus sebagai arsip penting
                  organisasi oleh pengurus.
                </li>
              </ul>
            </section>

            <section className="space-y-2.5">
              <h2 className="font-heading text-navy-900 text-lg font-bold">
                5. Permintaan Koreksi atau Penghapusan Data
              </h2>
              <p>
                Jika Anda pernah mengajukan layanan di Portal E-BIO PENS dan ingin meminta perbaikan
                atau penghapusan data pribadi lebih awal dari jadwal retensi otomatis, silakan
                hubungi Departemen Media &amp; Informasi (MEDFO) atau Sekretaris E-BIO PENS melalui
                kanal resmi organisasi.
              </p>
            </section>
          </CardContent>
        </Card>
      </div>
    </PortalShell>
  );
}
