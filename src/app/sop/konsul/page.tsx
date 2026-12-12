import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { FormWizard } from "@/components/forms/form-wizard";
import { MedfoStudioHeader } from "@/components/forms/medfo-studio-header";
import { PortalShell } from "@/components/layout/portal-shell";
import { KONSUL_FORM_CONFIG } from "@/modules/forms/configs/konsul";
import { getDynamicOptionsForForm } from "@/modules/tickets/service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Konsul Desain (KSL) · MEDFO",
  description:
    "Formulir ringkas konsultasi konsep desain dan review visual bersama Departemen MEDFO E-BIO PENS.",
};

export default async function KonsulDesainPage() {
  const dynamicOptions = await getDynamicOptionsForForm(KONSUL_FORM_CONFIG);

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
          active="konsul"
          prefix="KSL"
          title={KONSUL_FORM_CONFIG.title}
          subtitle={KONSUL_FORM_CONFIG.subtitle}
        />

        <FormWizard
          config={KONSUL_FORM_CONFIG}
          dynamicOptions={dynamicOptions}
          submitEndpoint="/api/tickets/konsul"
        />
      </div>
    </PortalShell>
  );
}
