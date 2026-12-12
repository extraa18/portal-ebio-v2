import Image from "next/image";
import Link from "next/link";

function getFooterHostLabel(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (raw) {
    try {
      return new URL(raw).host;
    } catch {
      // Fallback below
    }
  }
  return "Portal E-BIO PENS";
}

export function SiteFooter() {
  const hostLabel = getFooterHostLabel();

  return (
    <footer className="border-gold-400 bg-navy-900 border-t-4 text-white">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-12">
        <div className="grid gap-8 md:grid-cols-12">
          {/* Brand Column */}
          <div className="space-y-4 md:col-span-5">
            <div className="flex items-center gap-3">
              <Image
                src="/assets/logo ebio/logo ebio-white_logo ebio.png"
                alt="Logo E-BIO PENS"
                width={32}
                height={36}
                loading="lazy"
                className="h-9 w-8 object-contain"
              />
              <div>
                <p className="font-heading text-lg font-bold tracking-tight text-white">
                  Portal E-BIO PENS
                </p>
                <p className="text-navy-200 text-xs">EEPIS Bidikmisi Organization</p>
              </div>
            </div>
            <p className="text-navy-100/90 max-w-sm text-sm leading-relaxed">
              Satu pintu untuk mengajukan surat, meminta dan mengonsultasikan desain MEDFO, meminjam
              inventaris organisasi, serta memendekkan tautan kegiatan.
            </p>
            {/* Partner Marks */}
            <div className="flex items-center gap-4 pt-1">
              <Image
                src="/assets/logo pens/Logo_PENS white.png"
                alt="Logo PENS"
                width={48}
                height={24}
                loading="lazy"
                className="h-6 w-12 object-contain opacity-90"
              />
              <span className="h-4 w-px bg-white/20" aria-hidden="true" />
              <Image
                src="/assets/logo km pens/Lambang KM PENS_Putih.png"
                alt="Logo KM PENS"
                width={28}
                height={28}
                loading="lazy"
                className="size-7 object-contain opacity-90"
              />
            </div>
          </div>

          {/* Services Column */}
          <div className="space-y-3 md:col-span-4">
            <h2 className="text-gold-400 font-mono text-xs font-semibold tracking-wider uppercase">
              Layanan Portal
            </h2>
            <ul className="text-navy-100 space-y-2 text-sm">
              <li>
                <Link href="/sop/surat" className="hover:text-gold-400 transition-colors">
                  Permintaan Surat (SRT)
                </Link>
              </li>
              <li>
                <Link href="/sop/desain" className="hover:text-gold-400 transition-colors">
                  Request Desain MEDFO (DSN)
                </Link>
              </li>
              <li>
                <Link href="/sop/konsul" className="hover:text-gold-400 transition-colors">
                  Konsul Desain MEDFO (KSL)
                </Link>
              </li>
              <li>
                <Link href="/sop/inventaris" className="hover:text-gold-400 transition-colors">
                  Inventaris E-BIO (INV)
                </Link>
              </li>
              <li>
                <Link href="/pendekkan" className="hover:text-gold-400 transition-colors">
                  Pemendek Tautan &amp; QR Code
                </Link>
              </li>
            </ul>
          </div>

          {/* Access & Governance Column */}
          <div className="space-y-3 md:col-span-3">
            <h2 className="text-gold-400 font-mono text-xs font-semibold tracking-wider uppercase">
              Akses &amp; Pengelolaan
            </h2>
            <ul className="text-navy-100 space-y-2 text-sm">
              <li>
                <Link href="/#lacak" className="hover:text-gold-400 transition-colors">
                  Lacak Status Tiket
                </Link>
              </li>
              <li>
                <Link href="/admin" className="hover:text-gold-400 transition-colors">
                  Admin Panel Pengurus
                </Link>
              </li>
              <li>
                <Link href="/privasi" className="hover:text-gold-400 transition-colors">
                  Kebijakan Privasi
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="text-navy-200 mt-10 flex flex-col gap-2 border-t border-white/15 pt-6 text-xs sm:flex-row sm:items-center sm:justify-between">
          <p>Dikelola oleh Departemen Media &amp; Informasi — E-BIO PENS.</p>
          <p className="text-navy-200/80 font-mono text-[11px]">{hostLabel}</p>
        </div>
      </div>
    </footer>
  );
}
