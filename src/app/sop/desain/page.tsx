import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { FormWizard } from "@/components/forms/form-wizard";
import { MedfoStudioHeader } from "@/components/forms/medfo-studio-header";
import { PortalShell } from "@/components/layout/portal-shell";
import { DESAIN_FORM_CONFIG } from "@/modules/forms/configs/desain";
import { getDynamicOptionsForForm } from "@/modules/tickets/service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Request Desain (DSN) · MEDFO",
  description:
    "Formulir pengajuan request desain ke Departemen MEDFO E-BIO PENS lengkap dengan format, platform publikasi, dan tautan referensi.",
};

export default async function RequestDesainPage() {
  const dynamicOptions = await getDynamicOptionsForForm(DESAIN_FORM_CONFIG);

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

        <MedfoStudioHeader
          active="desain"
          prefix="DSN"
          title={DESAIN_FORM_CONFIG.title}
          subtitle={DESAIN_FORM_CONFIG.subtitle}
        />

        <FormWizard
          config={DESAIN_FORM_CONFIG}
          dynamicOptions={dynamicOptions}
          submitEndpoint="/api/tickets/desain"
        />
      </div>
    </PortalShell>
  );
}
