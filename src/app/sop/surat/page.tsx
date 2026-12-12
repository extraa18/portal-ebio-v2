import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FileText, ShieldCheck } from "lucide-react";
import { FormWizard } from "@/components/forms/form-wizard";
import { PortalShell } from "@/components/layout/portal-shell";
import { SURAT_FORM_CONFIG } from "@/modules/forms/configs/surat";
import { getDynamicOptionsForForm } from "@/modules/tickets/service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Permintaan Surat (SRT)",
  description:
    "Formulir pengajuan surat resmi Organisasi E-BIO PENS ke Sekretaris — tersimpan sebagai tiket bernomor dengan pelacakan publik.",
};

export default async function PermintaanSuratPage() {
  const dynamicOptions = await getDynamicOptionsForForm(SURAT_FORM_CONFIG);

  return (
    <PortalShell>
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 sm:py-12">
        <Link
          href="/"
          className="text-foreground-muted hover:text-navy-700 inline-flex items-center gap-1.5 text-sm font-medium transition-colors"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>Kembali ke Beranda</span>
        </Link>

        {/* Service Header */}
        <header className="border-border bg-surface border-l-navy-700 rounded-2xl border border-l-4 p-5 shadow-[var(--shadow-card)] sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="border-navy-200 bg-navy-50 text-navy-700 flex size-11 shrink-0 items-center justify-center rounded-xl border">
                <FileText className="size-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-navy-700 font-mono text-xs font-semibold tracking-wider uppercase">
                  {SURAT_FORM_CONFIG.unit}
                </p>
                <h1 className="font-heading text-navy-900 text-2xl font-extrabold tracking-tight sm:text-3xl">
                  {SURAT_FORM_CONFIG.title}
                </h1>
              </div>
            </div>
            <span className="border-navy-200 bg-navy-50 text-navy-900 rounded-md border px-2.5 py-1 font-mono text-xs font-bold">
              {SURAT_FORM_CONFIG.prefix}
            </span>
          </div>

          <p className="text-foreground-muted mt-3 text-sm leading-relaxed">
            {SURAT_FORM_CONFIG.subtitle}
          </p>

          <p className="text-foreground-muted mt-3 inline-flex items-center gap-1.5 text-xs font-medium">
            <ShieldCheck className="text-navy-700 size-3.5 shrink-0" aria-hidden="true" />
            <span>
              Nomor WhatsApp &amp; NRP hanya terlihat oleh pengurus berwenang — tidak pernah tampil
              di pelacakan publik.
            </span>
          </p>
        </header>

        {/* Multi-Step Config-Driven Form Wizard */}
        <FormWizard
          config={SURAT_FORM_CONFIG}
          dynamicOptions={dynamicOptions}
          submitEndpoint="/api/tickets/surat"
        />
      </div>
    </PortalShell>
  );
}
