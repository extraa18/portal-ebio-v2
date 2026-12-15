import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PortalShell } from "@/components/layout/portal-shell";
import { Card, CardContent } from "@/components/ui/card";
import { getRetentionPolicy } from "@/modules/admin/retention";
import { formatRetentionDays } from "./retention-format";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Kebijakan Privasi",
  description:
    "Kebijakan privasi, lokasi penyimpanan data, autentikasi Google khusus pengurus, Telegram, penyimpanan browser, dan retensi otomatis Portal E-BIO PENS.",
};

export default async function PrivacyPolicyPage() {
  const retention = await getRetentionPolicy();
  const telegramPurgeDays = Math.min(retention.contactAnonymizeAfterDays, 180);

  return (
    <PortalShell>
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 sm:py-12">
        <div className="space-y-3">
          <Link
            href="/"
            className="text-navy-700 hover:text-navy-900 inline-flex items-center gap-1.5 text-sm font-semibold hover:underline"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Kembali ke Beranda</span>
          </Link>

          <div className="space-y-1.5">
            <h1 className="font-heading text-navy-900 text-3xl font-extrabold tracking-tight sm:text-4xl">
              Kebijakan Privasi Portal E-BIO PENS
            </h1>
            <p className="text-foreground-muted text-sm leading-relaxed">
              Dikelola oleh Organisasi E-BIO (EEPIS Bidikmisi Organization) PENS. Diperbarui:
              Desember 2026.
            </p>
          </div>
        </div>

        <Card>
          <CardContent className="text-foreground space-y-7 p-6 text-sm leading-relaxed sm:p-8">
            <section className="space-y-2.5">
              <h2 className="font-heading text-navy-900 text-lg font-bold">
                1. Data yang Dikumpulkan dan Tujuannya
              </h2>
              <ul className="list-disc space-y-2 pl-5">
                <li>
                  <strong>Formulir Layanan SOP &amp; Inventaris:</strong> Nama penanggung jawab,
                  NRP, nomor WhatsApp, departemen, detail kegiatan, serta foto bukti pengembalian
                  barang. Data hanya dipakai oleh pengurus/CP layanan terkait untuk memproses
                  permohonan dan koordinasi.
                </li>
                <li>
                  <strong>Pemendek Tautan:</strong> Saat tautan pendek dikunjungi, sistem mencatat
                  waktu klik, kategori perangkat, domain perujuk, dan hash satu arah alamat IP (
                  <em>salted SHA-256</em>) untuk statistik agregat dan anti-penyalahgunaan. Alamat
                  IP mentah tidak disimpan.
                </li>
                <li>
                  <strong>Masuk dengan Google (Khusus Pengurus):</strong> Hanya untuk pengurus E-BIO
                  yang terdaftar di daftar akses admin. Portal hanya membaca{" "}
                  <strong>alamat email</strong> dan <strong>nama profil dasar</strong> untuk
                  verifikasi izin Admin Panel; tidak meminta akses Google Drive, Gmail, Kalender,
                  maupun membagikan data ke pihak ketiga.
                </li>
              </ul>
            </section>

            <section className="space-y-2.5">
              <h2 className="font-heading text-navy-900 text-lg font-bold">
                2. Lokasi Penyimpanan &amp; Pemrosesan Data
              </h2>
              <p>
                Database dan penyimpanan berkas privat Portal E-BIO di-hosting di{" "}
                <strong>Supabase (region ap-south-1 / Mumbai)</strong> dan aplikasi web dijalankan
                pada infrastruktur <strong>Vercel</strong>. Kedua penyedia layanan infrastruktur ini
                berada <strong>di luar Indonesia</strong>.
              </p>
            </section>

            <section className="space-y-2.5">
              <h2 className="font-heading text-navy-900 text-lg font-bold">
                3. Pelacakan Publik, Log Permintaan Vercel &amp; Telegram
              </h2>
              <p>
                Halaman pelacakan (<code className="font-mono">/lacak/[kode]-[token]</code>)
                memerlukan kode tiket lengkap dengan token acak 8 karakter, diproteksi{" "}
                <code className="font-mono">noindex, nofollow</code>,{" "}
                <code className="font-mono">Cache-Control: no-store</code>, dan{" "}
                <code className="font-mono">Referrer-Policy: no-referrer</code>. Nama peminta, NRP,
                nomor WhatsApp, catatan internal pengurus, dan foto bukti pengembalian tidak pernah
                ditampilkan di halaman publik maupun riwayat inventaris.
              </p>
              <p>
                <strong>Log permintaan Vercel:</strong> Jalur URL yang diakses (termasuk token pada{" "}
                <code className="font-mono">/lacak/[kode]-[token]</code>) tercatat sementara pada
                log permintaan infrastruktur Vercel sesuai masa simpan log platform. Simpan tautan
                lacak secara pribadi dan hubungi admin untuk membuat tautan lacak baru bila tautan
                sempat tersebar.
              </p>
              <p>
                <strong>Notifikasi Telegram grup CP:</strong> Bila integrasi Telegram aktif,
                ringkasan pengajuan dan tautan lacak dikirim ke grup Telegram pengurus/CP layanan
                terkait agar cepat ditangani. Baris antrean notifikasi di database ikut dibersihkan
                saat retensi berjalan, namun{" "}
                <strong>
                  pesan Telegram yang sudah terkirim ke grup CP tidak ikut terhapus otomatis
                </strong>{" "}
                oleh sistem.
              </p>
            </section>

            <section className="space-y-2.5">
              <h2 className="font-heading text-navy-900 text-lg font-bold">
                4. Penyimpanan di Browser (localStorage &amp; sessionStorage)
              </h2>
              <ul className="list-disc space-y-1.5 pl-5">
                <li>
                  <strong>
                    <code className="font-mono">localStorage</code> (profil PJ):
                  </strong>{" "}
                  Menyimpan departemen, nama, NRP, dan nomor WhatsApp terakhir selama maksimal{" "}
                  <strong>30 hari</strong> agar pengajuan berikutnya lebih cepat.
                </li>
                <li>
                  <strong>
                    <code className="font-mono">localStorage</code> (draft formulir &amp; riwayat
                    shortlink):
                  </strong>{" "}
                  Draft formulir tersimpan otomatis maksimal <strong>24 jam</strong>; riwayat tautan
                  pendek tersimpan lokal di perangkat Anda.
                </li>
                <li>
                  <strong>
                    <code className="font-mono">sessionStorage</code> (ringkasan konfirmasi):
                  </strong>{" "}
                  Menyimpan kode tiket, tautan lacak, nomor WA CP, dan pesan WhatsApp singkat tanpa
                  data pribadi (non-PII) selama maksimal <strong>30 menit</strong> (atau hingga tab
                  ditutup) agar tidak hilang bila halaman tidak sengaja dimuat ulang.
                </li>
              </ul>
              <p>
                Jika menggunakan komputer bersama, klik tombol <strong>Hapus data tersimpan</strong>{" "}
                yang tersedia di setiap formulir untuk menghapus profil, draft, dan ringkasan
                konfirmasi sekaligus.
              </p>
            </section>

            <section className="space-y-2.5">
              <h2 className="font-heading text-navy-900 text-lg font-bold">
                5. Ringkasan Masa Simpan &amp; Retensi Otomatis
              </h2>
              <p className="text-foreground-muted text-xs">
                Angka di bawah dibaca langsung dari pengaturan retensi portal aktif.
              </p>
              <ul className="list-disc space-y-1.5 pl-5">
                <li>
                  <strong>Kontak &amp; identitas pribadi pada tiket selesai:</strong> Dianonimkan
                  otomatis setelah{" "}
                  <strong>{formatRetentionDays(retention.contactAnonymizeAfterDays)}</strong> sejak
                  tiket selesai.
                </li>
                <li>
                  <strong>Foto bukti pengembalian inventaris:</strong> Dihapus permanen dari
                  penyimpanan privat setelah{" "}
                  <strong>{formatRetentionDays(retention.returnPhotoRetentionDays)}</strong> sejak
                  barang dikembalikan.
                </li>
                <li>
                  <strong>Antrean notifikasi Telegram di database:</strong> Dianonimkan saat tiket
                  dianonimkan dan dihapus setelah{" "}
                  <strong>{formatRetentionDays(telegramPurgeDays)}</strong>.
                </li>
                <li>
                  <strong>Catatan klik mentah pemendek tautan:</strong> Diringkas menjadi statistik
                  harian agregat dan dihapus setelah{" "}
                  <strong>{formatRetentionDays(retention.rawClickRetentionDays)}</strong>.
                </li>
                <li>
                  <strong>Arsip tiket lama:</strong> Dihapus otomatis setelah{" "}
                  <strong>{formatRetentionDays(retention.ticketRetentionDays)}</strong> sejak
                  selesai, kecuali ditandai khusus sebagai arsip permanen organisasi oleh pengurus.
                </li>
              </ul>
            </section>

            <section className="space-y-2.5">
              <h2 className="font-heading text-navy-900 text-lg font-bold">
                6. Permintaan Koreksi atau Penghapusan Data lewat CP
              </h2>
              <p>
                Untuk meminta koreksi atau penghapusan data pribadi sebelum jadwal retensi otomatis,
                hubungi <strong>CP layanan terkait</strong> (Sekretaris E-BIO untuk Surat,
                Departemen MEDFO untuk Desain/Konsul, atau PJ Inventaris untuk Peminjaman) melalui
                WhatsApp resmi organisasi dengan menyertakan <strong>kode tiket</strong> dan nomor
                WhatsApp yang dipakai saat pengajuan.
              </p>
            </section>
          </CardContent>
        </Card>
      </div>
    </PortalShell>
  );
}
