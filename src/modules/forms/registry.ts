import { SURAT_FORM_CONFIG } from "./configs/surat";
import type { ServiceFormConfig } from "./types";

const FORM_REGISTRY: Partial<Record<ServiceFormConfig["service"], ServiceFormConfig>> = {
  surat: SURAT_FORM_CONFIG,
};

export function getServiceFormConfig(
  service: ServiceFormConfig["service"],
): ServiceFormConfig | null {
  return FORM_REGISTRY[service] ?? null;
}

export { SURAT_FORM_CONFIG };
